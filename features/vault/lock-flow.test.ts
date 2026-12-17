import { describe, expect, test } from "bun:test";

import { forgetWhenLocked, lockVault } from "./lock-flow";

describe("locking forgets personal browser memory", () => {
  test("a lock the server accepted forgets", async () => {
    let forgotten = 0;
    const ok = await lockVault({
      post: async () => ({ ok: true }),
      forget: () => void forgotten++,
    });
    expect(ok).toBe(true);
    expect(forgotten).toBe(1);
  });

  test("a refused lock keeps the choice, as the data is still open", async () => {
    let forgotten = 0;
    const ok = await lockVault({
      post: async () => ({ ok: false }),
      forget: () => void forgotten++,
    });
    expect(ok).toBe(false);
    expect(forgotten).toBe(0);
  });

  test("an idle lock forgets when the shell is next drawn locked", () => {
    let forgotten = 0;
    forgetWhenLocked({ unlocked: false, forget: () => void forgotten++ });
    forgetWhenLocked({ unlocked: true, forget: () => void forgotten++ });
    expect(forgotten).toBe(1);
  });
});
