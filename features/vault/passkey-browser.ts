import { type NewPasskey } from "./unlocker-service";

/**
 * The browser's side of the fingerprint unlock (WebAuthn with its PRF
 * extension). The PRF output is the secret that opens the vault's key: it
 * goes to this server once per unlock and is never stored or logged here.
 *
 * Only the computer's own passkey provider is asked (`platform`), and the
 * person is always checked (`required`). The passkey carries no name, e-mail
 * or user id: its user id is random.
 */

/** What is used of `navigator.credentials`, so a test can pass a fake. */
export type Credentials = Pick<CredentialsContainer, "create" | "get">;

const RP = { id: "localhost", name: "TwinLLM" } as const;
const TIMEOUT_MS = 60_000;

export const bytesOf = (text: string): Uint8Array<ArrayBuffer> => {
  const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
};

export const textOf = (bytes: ArrayBuffer | ArrayBufferView): string => {
  const view = ArrayBuffer.isView(bytes)
    ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    : new Uint8Array(bytes);
  const binary = Array.from(view, (byte) => String.fromCharCode(byte)).join("");
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const prfFrom = (
  results: AuthenticationExtensionsClientOutputs,
): Readonly<{ able: boolean; output: string | null }> => {
  const first = results.prf?.results?.first;
  return {
    able: first !== undefined || results.prf?.enabled === true,
    output: first === undefined ? null : textOf(first),
  };
};

/** Cancelled, timed out, or no passkey here: browsers do not say which. */
type Stopped = Readonly<{ kind: "cancelled" | "exists" | "unsupported" }>;

const stoppedBy = (error: unknown): Stopped => {
  const name = error instanceof Error || error instanceof DOMException ? error.name : "";
  return {
    kind:
      name === "InvalidStateError"
        ? "exists"
        : name === "NotSupportedError"
          ? "unsupported"
          : "cancelled",
  };
};

export type CreatedPasskey = Omit<NewPasskey, "name" | "prf">;

export type CreateResult =
  | Readonly<{ kind: "created"; passkey: CreatedPasskey; prf: string | null }>
  /** A passkey was made, but this browser cannot give a secret for it. */
  | Readonly<{ kind: "left-behind" }>
  | Stopped;

const isSupportedAlgorithm = (algorithm: number): algorithm is -7 | -257 =>
  algorithm === -7 || algorithm === -257;

export const createPasskey = async (
  credentials: Credentials,
  ask: Readonly<{
    challenge: string;
    prfInput: string;
    known: readonly string[];
    name: string;
  }>,
): Promise<CreateResult> => {
  try {
    const credential = (await credentials.create({
      publicKey: {
        rp: RP,
        user: {
          id: crypto.getRandomValues(new Uint8Array(16)),
          name: ask.name,
          displayName: ask.name,
        },
        challenge: bytesOf(ask.challenge),
        pubKeyCredParams: [
          { type: "public-key", alg: -7 },
          { type: "public-key", alg: -257 },
        ],
        excludeCredentials: ask.known.map((id) => ({
          type: "public-key",
          id: bytesOf(id),
        })),
        authenticatorSelection: {
          authenticatorAttachment: "platform",
          residentKey: "required",
          userVerification: "required",
        },
        attestation: "none",
        timeout: TIMEOUT_MS,
        extensions: { prf: { eval: { first: bytesOf(ask.prfInput) } } },
      },
    })) as PublicKeyCredential | null;
    if (credential === null) return { kind: "cancelled" };
    const response = credential.response as AuthenticatorAttestationResponse;
    const algorithm = response.getPublicKeyAlgorithm();
    const publicKey = response.getPublicKey();
    const prf = prfFrom(credential.getClientExtensionResults());
    if (!prf.able || publicKey === null || !isSupportedAlgorithm(algorithm)) {
      return { kind: "left-behind" };
    }
    return {
      kind: "created",
      prf: prf.output,
      passkey: {
        credentialId: textOf(credential.rawId),
        publicKey: textOf(publicKey),
        algorithm,
        clientDataJSON: textOf(response.clientDataJSON),
        authenticatorData: textOf(response.getAuthenticatorData()),
      },
    };
  } catch (error) {
    return stoppedBy(error);
  }
};

export type PasskeyReply = Readonly<{
  credentialId: string;
  clientDataJSON: string;
  authenticatorData: string;
  signature: string;
  prf: string;
}>;

export const askPasskey = async (
  credentials: Credentials,
  ask: Readonly<{
    challenge: string;
    prfInput: string;
    credentialIds: readonly string[];
  }>,
): Promise<Readonly<{ kind: "answered"; reply: PasskeyReply }> | Stopped> => {
  try {
    const credential = (await credentials.get({
      publicKey: {
        rpId: RP.id,
        challenge: bytesOf(ask.challenge),
        allowCredentials: ask.credentialIds.map((id) => ({
          type: "public-key",
          id: bytesOf(id),
          // This computer only: no QR code for a phone that has the synced passkey.
          transports: ["internal"],
        })),
        userVerification: "required",
        timeout: TIMEOUT_MS,
        extensions: { prf: { eval: { first: bytesOf(ask.prfInput) } } },
      },
    })) as PublicKeyCredential | null;
    if (credential === null) return { kind: "cancelled" };
    const response = credential.response as AuthenticatorAssertionResponse;
    const prf = prfFrom(credential.getClientExtensionResults()).output;
    if (prf === null) return { kind: "unsupported" };
    return {
      kind: "answered",
      reply: {
        credentialId: textOf(credential.rawId),
        clientDataJSON: textOf(response.clientDataJSON),
        authenticatorData: textOf(response.authenticatorData),
        signature: textOf(response.signature),
        prf,
      },
    };
  } catch (error) {
    return stoppedBy(error);
  }
};

/** An app's own window (WebKit without "Safari/"): it cannot be told to open another address. */
export const insideAnApp = (userAgent: string): boolean =>
  /AppleWebKit\//.test(userAgent) && !/(Safari|Chrome)\//.test(userAgent);

/**
 * Whether to offer it at all. Browsers that can say they lack PRF are not
 * asked to make a passkey that could open nothing; one that cannot say gets
 * the offer, and a plain sentence if it then fails.
 */
export const passkeysSupported = async (): Promise<boolean> => {
  if (typeof window === "undefined" || !("PublicKeyCredential" in window)) return false;
  const api = window.PublicKeyCredential;
  try {
    if (!(await api.isUserVerifyingPlatformAuthenticatorAvailable())) return false;
    if (typeof api.getClientCapabilities !== "function") return true;
    const capabilities = (await api.getClientCapabilities()) as Readonly<
      Record<string, boolean | undefined>
    >;
    return capabilities["extension:prf"] !== false;
  } catch {
    return false;
  }
};
