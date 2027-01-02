import {
  createHash,
  createHmac,
  generateKeyPairSync,
  randomBytes,
  sign,
} from "node:crypto";

/**
 * A synthetic passkey for tests: makes the same answers a browser does, with
 * a key of its own and a PRF that is an HMAC under a secret it never shows.
 * Never use outside tests.
 */

const b64 = (bytes: Buffer | string): string => Buffer.from(bytes).toString("base64url");
const sha256 = (bytes: Buffer | string): Buffer =>
  createHash("sha256").update(bytes).digest();

export type AnswerOptions = Readonly<{
  origin?: string;
  rpId?: string;
  verified?: boolean;
  type?: string;
  extra?: Readonly<Record<string, unknown>>;
}>;

const ORIGIN = "http://localhost:3000";

const clientData = (
  type: string,
  challenge: string,
  { origin = ORIGIN, extra = {} }: AnswerOptions,
): string =>
  b64(JSON.stringify({ type, challenge, origin, crossOrigin: false, ...extra }));

const authData = ({ rpId = "localhost", verified = true }: AnswerOptions): Buffer =>
  Buffer.concat([
    sha256(rpId),
    Buffer.from([verified ? 0x05 : 0x01]),
    Buffer.from([0, 0, 0, 0]),
  ]);

export const syntheticPasskey = () => {
  const { privateKey, publicKey } = generateKeyPairSync("ec", {
    namedCurve: "prime256v1",
  });
  const prfSecret = randomBytes(32);
  const credentialId = b64(randomBytes(20));
  const prf = (input: string): string =>
    createHmac("sha256", prfSecret)
      .update(Buffer.from(input, "base64url"))
      .digest("base64url");
  return {
    credentialId,
    prf,
    create: (challenge: string, prfInput: string, options: AnswerOptions = {}) => ({
      credentialId,
      publicKey: b64(publicKey.export({ format: "der", type: "spki" })),
      algorithm: -7 as const,
      clientDataJSON: clientData(options.type ?? "webauthn.create", challenge, options),
      authenticatorData: b64(authData(options)),
      prf: prf(prfInput),
    }),
    get: (challenge: string, prfInput: string, options: AnswerOptions = {}) => {
      const clientDataJSON = clientData(
        options.type ?? "webauthn.get",
        challenge,
        options,
      );
      const data = authData(options);
      return {
        credentialId,
        clientDataJSON,
        authenticatorData: b64(data),
        signature: b64(
          sign(
            "sha256",
            Buffer.concat([data, sha256(Buffer.from(clientDataJSON, "base64url"))]),
            privateKey,
          ),
        ),
        prf: prf(prfInput),
      };
    },
  };
};
