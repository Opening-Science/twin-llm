import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";

import { fromBase64Url, toBase64Url } from "./vault-crypto";

/**
 * How an app on this computer hands its unlock secret to this server without
 * showing it to whatever else may sit on the port.
 *
 * When the app is added, from an unlocked page, the server gives it a channel
 * key and keeps the same key in the owner-only key file. To unlock, the app
 * asks for a challenge and sends its secret sealed under that key; the
 * unlock token comes back sealed the same way. Another user's program on the
 * port has no channel key: it can neither read the secret nor the token, nor
 * make an answer the app accepts. Both directions name the port the app
 * called, so passing a request on to the real server on another port fails.
 *
 * AES-256-GCM under a key of its own per challenge and direction (HKDF).
 */

export const CHANNEL_KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;

export type Direction = "to-server" | "to-app";

export type Sealed = Readonly<{ iv: string; data: string }>;

export type ChannelContext = Readonly<{
  /** The entry in the key file. */
  id: string;
  /** The server's one-time challenge for this unlock. */
  challenge: string;
  /** The port the app called, and the one this server listens on. */
  port: number;
}>;

const label = (context: ChannelContext, direction: Direction): string =>
  `twinllm.vault.device.v1|${direction}|${context.id}|${context.challenge}|${context.port}`;

const keyFor = (
  channelKey: string,
  context: ChannelContext,
  direction: Direction,
): Buffer =>
  Buffer.from(
    hkdfSync(
      "sha256",
      fromBase64Url(channelKey),
      fromBase64Url(context.challenge),
      label(context, direction),
      32,
    ),
  );

export const newChannelKey = (): string => toBase64Url(randomBytes(CHANNEL_KEY_BYTES));

export const sealForDevice = (
  channelKey: string,
  context: ChannelContext,
  direction: Direction,
  plain: Buffer,
  iv: Buffer = randomBytes(IV_BYTES),
): Sealed => {
  const cipher = createCipheriv(
    "aes-256-gcm",
    keyFor(channelKey, context, direction),
    iv,
    { authTagLength: TAG_BYTES },
  );
  cipher.setAAD(Buffer.from(label(context, direction), "utf8"));
  const data = Buffer.concat([cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
  return { iv: toBase64Url(iv), data: toBase64Url(data) };
};

/** The bytes, or null when the key, the context or the bytes are not right. */
export const openFromDevice = (
  channelKey: string,
  context: ChannelContext,
  direction: Direction,
  sealed: Sealed,
): Buffer | null => {
  const iv = fromBase64Url(sealed.iv);
  const bytes = fromBase64Url(sealed.data);
  if (iv.length !== IV_BYTES || bytes.length <= TAG_BYTES) return null;
  try {
    const decipher = createDecipheriv(
      "aes-256-gcm",
      keyFor(channelKey, context, direction),
      iv,
      { authTagLength: TAG_BYTES },
    );
    decipher.setAAD(Buffer.from(label(context, direction), "utf8"));
    decipher.setAuthTag(bytes.subarray(bytes.length - TAG_BYTES));
    return Buffer.concat([
      decipher.update(bytes.subarray(0, bytes.length - TAG_BYTES)),
      decipher.final(),
    ]);
  } catch {
    return null;
  }
};
