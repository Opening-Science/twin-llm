import { describe, expect, test } from "bun:test";

import { SWEEP_SECONDS } from "../anatomy/sweep-step";
import { createCaptureWait, SWEEP_SETTLE_MS, twinSettled } from "./recap-twin-capture";

const still = () => "data:image/png;base64,synthetic";

describe("the closing card's twin is saved only once it has stopped moving", () => {
  test("not while the sweep holds or runs; once it has run and settled", () => {
    const sweep = { sweeping: true, reduced: false };
    expect(twinSettled({ ...sweep, swept: false, ended: false })).toBe(false);
    expect(twinSettled({ ...sweep, swept: true, ended: false })).toBe(false);
    expect(twinSettled({ ...sweep, swept: true, ended: true })).toBe(true);
  });

  test("at once with reduced motion, or with no sweep (a scan)", () => {
    expect(
      twinSettled({ sweeping: true, reduced: true, swept: false, ended: false }),
    ).toBe(true);
    expect(
      twinSettled({ sweeping: false, reduced: false, swept: false, ended: false }),
    ).toBe(true);
  });

  test("the settle time covers the whole sweep", () => {
    expect(SWEEP_SETTLE_MS).toBeGreaterThan(SWEEP_SECONDS * 1000);
  });
});

describe("Save waits for the finished twin", () => {
  test("a finished twin is used at once", async () => {
    const wait = createCaptureWait();
    wait.set(still);
    expect(await wait.next(10)).toBe(still);
  });

  test("a Save during the sweep gets the twin once the sweep has ended", async () => {
    const wait = createCaptureWait();
    const saved = wait.next(1000);
    wait.set(null);
    setTimeout(() => wait.set(still), 20);
    expect(await saved).toBe(still);
  });

  test("never hangs: no twin in time saves the card without one", async () => {
    const wait = createCaptureWait();
    expect(await wait.next(20)).toBeNull();
    // A late twin still serves the next Save.
    wait.set(still);
    expect(await wait.next(10)).toBe(still);
  });

  test("a twin that is gone again is waited for anew", async () => {
    const wait = createCaptureWait();
    wait.set(still);
    wait.set(null);
    expect(await wait.next(20)).toBeNull();
  });
});
