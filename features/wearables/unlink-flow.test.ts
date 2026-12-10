import { describe, expect, test } from "bun:test";

import { unlinkWearable } from "./unlink-flow";

describe("Unlink forgets personal browser memory", () => {
  test("an Unlink the server accepted forgets", async () => {
    let forgotten = 0;
    expect(
      await unlinkWearable({
        request: async () => ({ ok: true }),
        forget: () => void forgotten++,
      }),
    ).toBe(true);
    expect(forgotten).toBe(1);
  });

  test("a refused or failed Unlink forgets nothing", async () => {
    let forgotten = 0;
    const forget = () => void forgotten++;
    expect(await unlinkWearable({ request: async () => ({ ok: false }), forget })).toBe(
      false,
    );
    expect(
      await unlinkWearable({
        request: () => Promise.reject(new Error("offline")),
        forget,
      }),
    ).toBe(false);
    expect(forgotten).toBe(0);
  });
});
