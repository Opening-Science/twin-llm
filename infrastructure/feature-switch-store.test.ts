import { describe, expect, test } from "bun:test";

import type { AppendInput } from "@/packages/audit/append";

import {
  changeFeatureChoice,
  featureAllowed,
  featureAllowedOnceRead,
  type FeatureStorePorts,
  loadFeatureChoices,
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

  test("usage statistics waits for a yes: nobody, no row and no choice are all off", async () => {
    const asked = (userId: string | null, row: StoredFeatureRow | null) =>
      featureAllowed(userId, "usage-statistics", {
        ...ports(row),
        limits: () => ({ localOnly: false, appMode: false }),
      });
    expect(await asked(null, null)).toBe(false);
    expect(await asked("u1", null)).toBe(false);
    expect(await asked("u1", { featureChoices: ["kiosk:off"] })).toBe(false);
    expect(await asked("u1", { featureChoices: ["usage-statistics:on"] })).toBe(true);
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

describe("one switch changed on Settings", () => {
  const change = async (
    row: StoredFeatureRow | null | Error,
    id: string,
    on: boolean,
    audit: () => Promise<unknown> = async () => undefined,
  ) => {
    const stored: string[][] = [];
    const given = ports(row);
    const result = await changeFeatureChoice(
      { actor: "local", userId: "u1", id, on },
      {
        audit,
        store: async (...written) => {
          stored.push(written[1]);
        },
        findRow: given.findRow,
        logError: given.logError,
      },
    );
    return { result, stored, errors: given.errors };
  };

  test("is saved on top of what is stored now, and nothing else moves", async () => {
    const { result, stored } = await change(
      { featureChoices: ["kiosk:off"] },
      "suggested-questions",
      false,
    );
    expect(result).toEqual({ ok: true });
    expect(stored).toEqual([["suggested-questions:off", "kiosk:off"]]);
    expect((await change(null, "suggested-questions", true)).stored).toEqual([
      ["suggested-questions:on"],
    ]);
  });

  test("choices that cannot be read are not written over", async () => {
    const { result, stored, errors } = await change(
      new RangeError("database down"),
      "suggested-questions",
      false,
    );
    expect(result.ok).toBe(false);
    expect(stored).toEqual([]);
    expect(errors).toEqual(["[features] could not read feature choices RangeError"]);
  });

  test("no audit row, nothing stored", async () => {
    const { result, stored } = await change(null, "suggested-questions", false, () =>
      Promise.reject(new Error("audit down")),
    );
    expect(result.ok).toBe(false);
    expect(stored).toEqual([]);
  });

  test("a switch that is unknown, not shown yet or held elsewhere is refused", async () => {
    for (const id of ["gone", "kiosk", "guidelines"]) {
      const { result, stored } = await change(null, id, false);
      expect([id, result.ok]).toEqual([id, false]);
      expect(stored).toEqual([]);
    }
  });

  test("the pages read the choices, and a failed read is not a guess", async () => {
    const off = ports({ featureChoices: ["suggested-questions:off"] });
    expect(await loadFeatureChoices("u1", off.findRow)).toEqual({
      "suggested-questions": false,
    });
    expect(await loadFeatureChoices("u1", ports(null).findRow)).toEqual({});
    expect(loadFeatureChoices("u1", ports(new Error("down")).findRow)).rejects.toThrow(
      "down",
    );
  });
});
