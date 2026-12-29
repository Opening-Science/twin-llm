import { describe, expect, test } from "bun:test";

import type { AppendInput } from "@/packages/audit/append";

import {
  featureAllowed,
  featureAllowedOnceRead,
  type FeatureStorePorts,
  loadFeatureStores,
  saveFeatureChoices,
} from "./feature-switch-store";
import type { StoredFeatureRow } from "./feature-switches";

const ports = (
  row: StoredFeatureRow | null | Error,
  limits = { localOnly: false, appMode: false },
): FeatureStorePorts & { errors: string[]; reads: string[] } => {
  const errors: string[] = [];
  const reads: string[] = [];
  return {
    errors,
    reads,
    findRow: async (userId) => {
      reads.push(userId);
      if (row instanceof Error) throw row;
      return row;
    },
    limits: () => limits,
    logError: (message, name) => errors.push(`${message} ${name}`),
  };
};

describe("reading a person's feature switches", () => {
  test("no profile row is nothing chosen", async () => {
    const stores = await loadFeatureStores("u1", ports(null));
    expect(stores?.choices).toEqual({});
    expect(stores?.twinNotesOff).toBe(false);
    expect(stores?.liveSources).toEqual([]);
  });

  test("a row is read once, with every store on it", async () => {
    const given = ports({
      featureChoices: ["kiosk:off"],
      liveSources: ["pubmed"],
      twinNotesOff: true,
    });
    const stores = await loadFeatureStores("u1", given);
    expect(given.reads).toEqual(["u1"]);
    expect(stores?.choices).toEqual({ kiosk: false });
    expect(stores?.liveSources).toEqual(["pubmed"]);
    expect(stores?.twinNotesOff).toBe(true);
  });

  test("a failed read is null and logs the error's name only", async () => {
    const given = ports(new TypeError("connection to 10.0.0.7 refused"));
    expect(await loadFeatureStores("u1", given)).toBeNull();
    expect(given.errors).toEqual(["[features] could not read feature choices TypeError"]);
  });
});

describe("the server check", () => {
  test("follows the person's choice", async () => {
    const given = ports({ featureChoices: ["kiosk:off"] });
    expect(await featureAllowed("u1", "kiosk", given)).toBe(false);
    expect(await featureAllowed("u1", "twin-recap", given)).toBe(true);
  });

  test("a signed-out visitor gets the defaults without a read", async () => {
    const given = ports({ featureChoices: ["kiosk:off"] });
    expect(await featureAllowed(null, "kiosk", given)).toBe(true);
    expect(await featureAllowed(null, "pubmed", given)).toBe(false);
    expect(given.reads).toEqual([]);
  });

  test("the stricter check is off when the choices cannot be read", async () => {
    const down = ports(new Error("down"));
    expect(await featureAllowed("u1", "suggested-questions", down)).toBe(true);
    expect(await featureAllowedOnceRead("u1", "suggested-questions", down)).toBe(false);
    expect(down.errors).toHaveLength(2);

    const off = ports({ featureChoices: ["suggested-questions:off"] });
    expect(await featureAllowedOnceRead("u1", "suggested-questions", off)).toBe(false);
    const untouched = ports(null);
    expect(await featureAllowedOnceRead("u1", "suggested-questions", untouched)).toBe(
      true,
    );
    expect(untouched.reads).toEqual(["u1"]);

    const visitor = ports(new Error("down"));
    expect(await featureAllowedOnceRead(null, "suggested-questions", visitor)).toBe(true);
    expect(visitor.reads).toEqual([]);
  });

  test("a failed read keeps personal data and lookups off, the rest as they were", async () => {
    const given = ports(new Error("down"));
    expect(await featureAllowed("u1", "oura", given)).toBe(false);
    expect(await featureAllowed("u1", "wearable-readings", given)).toBe(false);
    expect(await featureAllowed("u1", "usage-statistics", given)).toBe(false);
    expect(await featureAllowed("u1", "dashboard", given)).toBe(true);
  });

  test("the server's own setting wins over a choice", async () => {
    const row = { liveSources: ["pubmed"] };
    expect(await featureAllowed("u1", "pubmed", ports(row))).toBe(true);
    expect(
      await featureAllowed(
        "u1",
        "pubmed",
        ports(row, { localOnly: true, appMode: false }),
      ),
    ).toBe(false);
    expect(
      await featureAllowed("u1", "lab", ports(null, { localOnly: true, appMode: true })),
    ).toBe(false);
  });
});

describe("saving the list of choices", () => {
  test("audit row first, then the column, with the same entries", async () => {
    const writes: string[] = [];
    const events: AppendInput[] = [];
    const result = await saveFeatureChoices(
      { actor: "local", userId: "u1", choices: { lab: false, kiosk: true } },
      {
        audit: async (event) => {
          events.push(event);
          writes.push("audit");
        },
        store: async (userId, featureChoices) => {
          writes.push(`store ${userId} ${featureChoices.join(",")}`);
        },
        logError: () => undefined,
      },
    );
    expect(result).toEqual({ ok: true });
    expect(writes).toEqual(["audit", "store u1 kiosk:on,lab:off"]);
    expect(events[0]?.tool).toBe("settings.set");
    expect(events[0]?.args).toEqual({
      setting: "feature-switches",
      value: ["kiosk:on", "lab:off"],
    });
  });

  test("no audit row, nothing stored", async () => {
    const stored: string[] = [];
    const result = await saveFeatureChoices(
      { actor: "local", userId: "u1", choices: { kiosk: false } },
      {
        audit: async () => {
          throw new Error("audit down");
        },
        store: async () => {
          stored.push("store");
        },
        logError: () => undefined,
      },
    );
    expect(result.ok).toBe(false);
    expect(stored).toEqual([]);
  });

  test("a switch another store holds is never written to the list", async () => {
    const stored: string[][] = [];
    await saveFeatureChoices(
      { actor: "local", userId: "u1", choices: { guidelines: false, kiosk: false } },
      {
        audit: async () => undefined,
        store: async (...written) => {
          stored.push(written[1]);
        },
        logError: () => undefined,
      },
    );
    expect(stored).toEqual([["kiosk:off"]]);
  });
});
