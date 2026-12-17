import { randomBytes } from "node:crypto";

import { describe, expect, test } from "bun:test";
import { type Bundle, type BundleEntry, type Observation, type Patient } from "fhir/r4";

import { sealedCipher, sealNullableJson } from "@/infrastructure/field-cipher";

import {
  historyWindowWhere,
  mergeSnapshotBundles,
  openHistoryRows,
  type HistorySnapshot,
} from "./snapshot-history";

// Synthetic readings only: made-up values for a made-up person.
const LOINC = "http://loinc.org";
const HEART = { coding: [{ system: LOINC, code: "8867-4" }] };
const STEPS = { coding: [{ system: LOINC, code: "55423-8" }] };

const reading = (
  code: typeof HEART,
  at: string,
  value: number,
  id = `${code.coding[0]?.code}-${at}-${value}`,
): BundleEntry => {
  const resource: Observation = {
    resourceType: "Observation",
    id,
    status: "final",
    code,
    effectiveDateTime: at,
    valueQuantity: { value },
  };
  return { fullUrl: `urn:uuid:${id}`, resource };
};

const patient = (birthDate: string): BundleEntry => {
  const resource: Patient = { resourceType: "Patient", id: "person", birthDate };
  return { fullUrl: "urn:uuid:person", resource };
};

const bundle = (entry: BundleEntry[], timestamp = "2026-01-01T00:00:00Z"): Bundle => ({
  resourceType: "Bundle",
  type: "collection",
  timestamp,
  entry,
});

const snapshot = (
  id: string,
  syncedAt: string,
  window: readonly [string, string],
  entries: BundleEntry[],
): HistorySnapshot => ({
  id,
  syncedAt: new Date(syncedAt),
  startDate: window[0],
  endDate: window[1],
  bundle: bundle(entries, syncedAt),
});

const observationOf = (entry: BundleEntry | undefined): Observation | null =>
  entry?.resource?.resourceType === "Observation"
    ? (entry.resource as Observation)
    : null;

const observationEntry = (resource: Observation): BundleEntry => ({ resource });

const values = (merged: Bundle | null) =>
  (merged?.entry ?? []).map((entry) => {
    const observation = observationOf(entry);
    return observation
      ? `${observation.code.coding?.[0]?.code} ${observation.effectiveDateTime} ${observation.valueQuantity?.value}`
      : `${entry.resource?.resourceType}`;
  });

describe("mergeSnapshotBundles", () => {
  test("a single snapshot reads exactly as stored", () => {
    const only = snapshot(
      "a",
      "2026-03-10T08:00:00Z",
      ["2026-03-01", "2026-03-10"],
      [
        patient("1990-01-01"),
        reading(HEART, "2026-03-02T08:00:00Z", 61),
        reading(HEART, "2026-03-02T09:00:00Z", 64),
        reading(STEPS, "2026-03-03", 4200),
      ],
    );
    expect(mergeSnapshotBundles([only])).toBe(only.bundle as Bundle);
  });

  test("no snapshots, or none with a bundle, gives null", () => {
    expect(mergeSnapshotBundles([])).toBeNull();
    expect(
      mergeSnapshotBundles([
        {
          id: "a",
          syncedAt: new Date("2026-03-10T08:00:00Z"),
          startDate: "2026-03-01",
          endDate: "2026-03-10",
          bundle: null,
        },
      ]),
    ).toBeNull();
  });

  test("on an overlapping day the newest snapshot wins that metric, all its readings kept", () => {
    const older = snapshot(
      "old",
      "2026-03-05T08:00:00Z",
      ["2026-03-01", "2026-03-05"],
      [
        reading(HEART, "2026-03-04T08:00:00Z", 60),
        reading(HEART, "2026-03-05T08:00:00Z", 62),
        reading(HEART, "2026-03-05T09:00:00Z", 63),
      ],
    );
    const newer = snapshot(
      "new",
      "2026-03-08T08:00:00Z",
      ["2026-03-05", "2026-03-08"],
      [
        reading(HEART, "2026-03-05T08:00:00Z", 70),
        reading(HEART, "2026-03-05T10:00:00Z", 71),
        reading(HEART, "2026-03-06T08:00:00Z", 72),
      ],
    );
    expect(values(mergeSnapshotBundles([older, newer]))).toEqual([
      "8867-4 2026-03-04T08:00:00Z 60",
      "8867-4 2026-03-05T08:00:00Z 70",
      "8867-4 2026-03-05T10:00:00Z 71",
      "8867-4 2026-03-06T08:00:00Z 72",
    ]);
  });

  test("an older snapshot still fills a metric the newer one lacks that day", () => {
    const older = snapshot(
      "old",
      "2026-03-05T08:00:00Z",
      ["2026-03-01", "2026-03-05"],
      [reading(STEPS, "2026-03-05", 3000), reading(HEART, "2026-03-05T08:00:00Z", 62)],
    );
    const newer = snapshot(
      "new",
      "2026-03-06T08:00:00Z",
      ["2026-03-05", "2026-03-06"],
      [reading(STEPS, "2026-03-05", 9000)],
    );
    expect(values(mergeSnapshotBundles([older, newer]))).toEqual([
      "8867-4 2026-03-05T08:00:00Z 62",
      "55423-8 2026-03-05 9000",
    ]);
  });

  test("gaps stay gaps: windows that do not touch are both kept, nothing filled between", () => {
    const january = snapshot(
      "jan",
      "2026-01-31T08:00:00Z",
      ["2026-01-01", "2026-01-31"],
      [reading(STEPS, "2026-01-10", 5000)],
    );
    const march = snapshot(
      "mar",
      "2026-03-31T08:00:00Z",
      ["2026-03-01", "2026-03-31"],
      [reading(STEPS, "2026-03-10", 7000)],
    );
    expect(values(mergeSnapshotBundles([march, january]))).toEqual([
      "55423-8 2026-01-10 5000",
      "55423-8 2026-03-10 7000",
    ]);
  });

  test("the result does not depend on the order the snapshots come in", () => {
    const a = snapshot(
      "a",
      "2026-03-01T08:00:00Z",
      ["2026-02-20", "2026-03-01"],
      [reading(STEPS, "2026-02-25", 1000), reading(STEPS, "2026-03-01", 1100)],
    );
    const b = snapshot(
      "b",
      "2026-03-03T08:00:00Z",
      ["2026-02-28", "2026-03-03"],
      [reading(STEPS, "2026-03-01", 2100), reading(STEPS, "2026-03-02", 2200)],
    );
    const c = snapshot(
      "c",
      "2026-03-05T08:00:00Z",
      ["2026-03-02", "2026-03-05"],
      [reading(STEPS, "2026-03-02", 3200), reading(STEPS, "2026-03-04", 3400)],
    );
    const expected = [
      "55423-8 2026-02-25 1000",
      "55423-8 2026-03-01 2100",
      "55423-8 2026-03-02 3200",
      "55423-8 2026-03-04 3400",
    ];
    for (const order of [
      [a, b, c],
      [c, b, a],
      [b, a, c],
    ]) {
      expect(values(mergeSnapshotBundles(order))).toEqual(expected);
    }
  });

  test("two snapshots synced at the same moment are ordered by id, not by input", () => {
    const at = "2026-03-05T08:00:00Z";
    const x = snapshot(
      "x",
      at,
      ["2026-03-05", "2026-03-05"],
      [reading(STEPS, "2026-03-05", 1)],
    );
    const y = snapshot(
      "y",
      at,
      ["2026-03-05", "2026-03-05"],
      [reading(STEPS, "2026-03-05", 2)],
    );
    expect(values(mergeSnapshotBundles([x, y]))).toEqual(["55423-8 2026-03-05 2"]);
    expect(values(mergeSnapshotBundles([y, x]))).toEqual(["55423-8 2026-03-05 2"]);
  });

  test("anything not dated, such as the Patient with a birth date, comes from the newest only", () => {
    const older = snapshot(
      "old",
      "2026-01-31T08:00:00Z",
      ["2026-01-01", "2026-01-31"],
      [
        patient("1980-01-01"),
        observationEntry({ resourceType: "Observation", status: "final", code: HEART }),
        reading(STEPS, "2026-01-10", 5000),
      ],
    );
    const newer = snapshot(
      "new",
      "2026-03-31T08:00:00Z",
      ["2026-03-01", "2026-03-31"],
      [patient("1990-06-15"), reading(STEPS, "2026-03-10", 7000)],
    );
    const merged = mergeSnapshotBundles([older, newer]);
    expect(values(merged)).toEqual([
      "55423-8 2026-01-10 5000",
      "Patient",
      "55423-8 2026-03-10 7000",
    ]);
    const people = (merged?.entry ?? []).flatMap(({ resource }) =>
      resource?.resourceType === "Patient" ? [(resource as Patient).birthDate] : [],
    );
    expect(people).toEqual(["1990-06-15"]);
    expect(merged?.timestamp).toBe("2026-03-31T08:00:00Z");
  });

  test("an edge-of-window sliver goes to the snapshot whose window covers that day", () => {
    // The newer window starts on 5 March local time; one reading before local
    // midnight lands on 4 March in UTC, a day the older window holds in full.
    const older = snapshot(
      "old",
      "2026-03-05T08:00:00Z",
      ["2026-03-01", "2026-03-04"],
      [
        reading(HEART, "2026-03-04T08:00:00Z", 60),
        reading(HEART, "2026-03-04T23:30:00Z", 61),
      ],
    );
    const newer = snapshot(
      "new",
      "2026-03-08T08:00:00Z",
      ["2026-03-05", "2026-03-08"],
      [
        reading(HEART, "2026-03-04T23:30:00Z", 99),
        reading(HEART, "2026-03-05T08:00:00Z", 70),
      ],
    );
    expect(values(mergeSnapshotBundles([older, newer]))).toEqual([
      "8867-4 2026-03-04T08:00:00Z 60",
      "8867-4 2026-03-04T23:30:00Z 61",
      "8867-4 2026-03-05T08:00:00Z 70",
    ]);
  });

  test("sleep periods are keyed by their start, so one night synced twice shows once", () => {
    const night = (value: number): BundleEntry =>
      observationEntry({
        resourceType: "Observation",
        status: "final",
        code: { coding: [{ system: LOINC, code: "93832-4" }] },
        effectivePeriod: {
          start: "2026-03-04T23:00:00+01:00",
          end: "2026-03-05T07:00:00+01:00",
        },
        valueQuantity: { value },
      });
    const older = snapshot(
      "old",
      "2026-03-05T08:00:00Z",
      ["2026-03-01", "2026-03-05"],
      [night(420)],
    );
    const newer = snapshot(
      "new",
      "2026-03-06T08:00:00Z",
      ["2026-03-04", "2026-03-06"],
      [night(480)],
    );
    const merged = mergeSnapshotBundles([older, newer]);
    expect(merged?.entry).toHaveLength(1);
    const [only] = merged?.entry ?? [];
    expect(observationOf(only)?.valueQuantity?.value).toBe(480);
  });
});

describe("historyWindowWhere", () => {
  test("asks for windows that touch the range, padded a day each side", () => {
    expect(
      historyWindowWhere({ from: "2026-03-01", to: "2026-03-31" }, "2026-12-15"),
    ).toEqual({
      startDate: { lte: "2026-04-01" },
      endDate: { gte: "2026-02-28" },
    });
  });

  test("never reaches past five years back", () => {
    expect(
      historyWindowWhere({ from: "2019-01-01", to: "2026-12-15" }, "2026-12-15"),
    ).toEqual({
      startDate: { lte: "2026-12-16" },
      endDate: { gte: "2021-12-15" },
    });
  });
});

describe("openHistoryRows", () => {
  test("opens each row's sealed bundle with its own row id, then merges", () => {
    const cipher = sealedCipher({ keyId: "0123456789abcdef", dataKey: randomBytes(32) });
    const table = "oura_snapshots";
    const seal = (id: string, value: Bundle | null) =>
      sealNullableJson(cipher, table, "fhirBundle", id, value);
    const merged = openHistoryRows(cipher, table, [
      {
        id: "new",
        syncedAt: new Date("2026-03-08T08:00:00Z"),
        startDate: "2026-03-05",
        endDate: "2026-03-08",
        fhirBundle: seal("new", bundle([reading(STEPS, "2026-03-06", 8000)])),
      },
      {
        id: "empty",
        syncedAt: new Date("2026-03-07T08:00:00Z"),
        startDate: "2026-03-01",
        endDate: "2026-03-07",
        fhirBundle: null,
      },
      {
        id: "old",
        syncedAt: new Date("2026-03-05T08:00:00Z"),
        startDate: "2026-03-01",
        endDate: "2026-03-05",
        fhirBundle: seal("old", bundle([reading(STEPS, "2026-03-02", 2000)])),
      },
    ]);
    expect(values(merged)).toEqual([
      "55423-8 2026-03-02 2000",
      "55423-8 2026-03-06 8000",
    ]);
  });

  test("a bundle sealed for another row does not open", () => {
    const cipher = sealedCipher({ keyId: "0123456789abcdef", dataKey: randomBytes(32) });
    const table = "oura_snapshots";
    const sealed = sealNullableJson(cipher, table, "fhirBundle", "other-row", bundle([]));
    expect(() =>
      openHistoryRows(cipher, table, [
        {
          id: "this-row",
          syncedAt: new Date("2026-03-08T08:00:00Z"),
          startDate: "2026-03-05",
          endDate: "2026-03-08",
          fhirBundle: sealed,
        },
      ]),
    ).toThrow();
  });
});
