import { describe, expect, test } from "bun:test";

import { syntheticPasskey } from "@/tests/support/synthetic-passkey";

import {
  askPasskey,
  bytesOf,
  createPasskey,
  insideAnApp,
  type Credentials,
  textOf,
} from "./passkey-browser";

const CHALLENGE = "c3ludGhldGljLWNoYWxsZW5nZQ";
const INPUT = Buffer.alloc(32, 7).toString("base64url");

type Prf = Readonly<{ enabled?: boolean; results?: unknown }> | undefined;

/** A fake of the browser's own API around a synthetic passkey. */
const fakeBrowser = (
  prf: (output: ArrayBuffer) => Prf,
  failure?: string,
): Readonly<{ credentials: Credentials; asked: unknown[] }> => {
  const passkey = syntheticPasskey();
  const asked: unknown[] = [];
  const buffer = (text: string) => bytesOf(text).buffer;
  const answer = (options: unknown, response: object, secret: string) => {
    asked.push(options);
    if (failure !== undefined) throw new DOMException("synthetic", failure);
    return {
      rawId: buffer(passkey.credentialId),
      response,
      getClientExtensionResults: () => ({ prf: prf(buffer(secret)) }),
    } as unknown as Credential;
  };
  return {
    asked,
    credentials: {
      create: async (options) => {
        const made = passkey.create(CHALLENGE, INPUT);
        const response = {
          clientDataJSON: buffer(made.clientDataJSON),
          getAuthenticatorData: () => buffer(made.authenticatorData),
          getPublicKey: () => buffer(made.publicKey),
          getPublicKeyAlgorithm: () => made.algorithm,
        };
        return answer(options, response, made.prf);
      },
      get: async (options) => {
        const made = passkey.get(CHALLENGE, INPUT);
        const response = {
          clientDataJSON: buffer(made.clientDataJSON),
          authenticatorData: buffer(made.authenticatorData),
          signature: buffer(made.signature),
        };
        return answer(options, response, made.prf);
      },
    },
  };
};

const withOutput = (output: ArrayBuffer): Prf => ({
  enabled: true,
  results: { first: output },
});
const ask = { challenge: CHALLENGE, prfInput: INPUT, known: ["AAAA"], name: "Synthetic" };

describe("bytes and text", () => {
  test("base64url without padding, both ways", () => {
    const bytes = Uint8Array.from({ length: 256 }, (_, index) => index);
    expect(textOf(bytes)).toBe(Buffer.from(bytes).toString("base64url"));
    expect([...bytesOf(textOf(bytes))]).toEqual([...bytes]);
  });
});

describe("making a passkey", () => {
  test("asks this computer only, always checks the person, and names no one", async () => {
    const browser = fakeBrowser(withOutput);
    const made = await createPasskey(browser.credentials, ask);
    expect(made).toMatchObject({ kind: "created", passkey: { algorithm: -7 } });
    expect(browser.asked[0]).toMatchObject({
      publicKey: {
        rp: { id: "localhost", name: "TwinLLM" },
        user: { name: "Synthetic", displayName: "Synthetic" },
        attestation: "none",
        authenticatorSelection: {
          authenticatorAttachment: "platform",
          residentKey: "required",
          userVerification: "required",
        },
        excludeCredentials: [{ type: "public-key" }],
      },
    });
  });

  test("a browser that gives the secret only on first use needs a second touch", async () => {
    const made = await createPasskey(
      fakeBrowser(() => ({ enabled: true })).credentials,
      ask,
    );
    expect(made).toMatchObject({ kind: "created", prf: null });
  });

  test("without PRF nothing is set up, and the page knows a passkey stays behind", async () => {
    for (const prf of [undefined, { enabled: false }]) {
      const made = await createPasskey(fakeBrowser(() => prf).credentials, ask);
      expect(made).toEqual({ kind: "left-behind" });
    }
  });

  test("cancelled, already there, or not able", async () => {
    for (const [name, kind] of [
      ["NotAllowedError", "cancelled"],
      ["InvalidStateError", "exists"],
      ["NotSupportedError", "unsupported"],
    ] as const) {
      const { credentials } = fakeBrowser(withOutput, name);
      expect(await createPasskey(credentials, ask)).toEqual({ kind });
    }
  });
});

describe("where the page runs", () => {
  test("an app's own window is told from a browser", () => {
    const mac =
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko)";
    expect(insideAnApp(mac)).toBe(true);
    expect(insideAnApp(`${mac} Version/26.0 Safari/605.1.15`)).toBe(false);
    expect(insideAnApp("Mozilla/5.0 (X11) Gecko/20100101 Firefox/140.0")).toBe(false);
  });
});

describe("asking a passkey", () => {
  const question = { challenge: CHALLENGE, prfInput: INPUT, credentialIds: ["AAAA"] };

  test("gives the signed answer and the secret, with the person checked", async () => {
    const browser = fakeBrowser(withOutput);
    const answer = await askPasskey(browser.credentials, question);
    if (answer.kind !== "answered") throw new Error("not answered");
    expect(bytesOf(answer.reply.prf)).toHaveLength(32);
    expect(browser.asked[0]).toMatchObject({
      publicKey: {
        rpId: "localhost",
        userVerification: "required",
        // No transport but this computer, so no phone is offered.
        allowCredentials: [{ type: "public-key", transports: ["internal"] }],
      },
    });
  });

  test("no secret or no touch: the passphrase is the way in", async () => {
    const without = fakeBrowser(() => undefined).credentials;
    expect(await askPasskey(without, question)).toEqual({ kind: "unsupported" });
    const stopped = fakeBrowser(withOutput, "NotAllowedError").credentials;
    expect(await askPasskey(stopped, question)).toEqual({ kind: "cancelled" });
  });
});
