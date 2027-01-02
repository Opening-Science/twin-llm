import { describe, expect, test } from "bun:test";

import { newChannelKey, openFromDevice, sealForDevice } from "./vault-device-channel";

const KEY = Buffer.alloc(32, 1).toString("base64url");
const CONTEXT = {
  id: "0123456789abcdef",
  challenge: Buffer.alloc(32, 2).toString("base64url"),
  port: 3000,
};
const SECRET = Buffer.alloc(32, 3);

describe("the app's channel to this server", () => {
  test("opens with the same key, entry, challenge, port and direction only", () => {
    const sealed = sealForDevice(KEY, CONTEXT, "to-server", SECRET);
    expect(openFromDevice(KEY, CONTEXT, "to-server", sealed)).toEqual(SECRET);
    expect(openFromDevice(newChannelKey(), CONTEXT, "to-server", sealed)).toBe(null);
    expect(openFromDevice(KEY, CONTEXT, "to-app", sealed)).toBe(null);
    for (const other of [
      { ...CONTEXT, port: 3001 },
      { ...CONTEXT, id: "fedcba9876543210" },
      { ...CONTEXT, challenge: Buffer.alloc(32, 9).toString("base64url") },
    ]) {
      expect(openFromDevice(KEY, other, "to-server", sealed)).toBe(null);
    }
  });

  test("changed or cut bytes do not open", () => {
    const sealed = sealForDevice(KEY, CONTEXT, "to-server", SECRET);
    const bytes = Buffer.from(sealed.data, "base64url");
    bytes.writeUInt8(bytes.readUInt8(0) ^ 1, 0);
    expect(
      openFromDevice(KEY, CONTEXT, "to-server", {
        ...sealed,
        data: bytes.toString("base64url"),
      }),
    ).toBe(null);
    expect(openFromDevice(KEY, CONTEXT, "to-server", { iv: "AAAA", data: "AAAA" })).toBe(
      null,
    );
  });

  // The app chats check their own code against these bytes.
  test("a fixed example, for the apps to compare with", () => {
    const sealed = sealForDevice(KEY, CONTEXT, "to-server", SECRET, Buffer.alloc(12, 4));
    expect(sealed).toMatchInlineSnapshot(`
      {
        "data": "lJpa2zE4NMGXUGAVOz2N6CDoZkbKBxpYlGbzRsxz3CDxEzPXW278M0UMAdHo1fp7",
        "iv": "BAQEBAQEBAQEBAQE",
      }
    `);
  });
});
