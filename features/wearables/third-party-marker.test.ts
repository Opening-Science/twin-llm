// Vendor scores leave the WHOOP and Oura builders tagged as third-party markers,
// and nothing else does (#1055). Synthetic data only.
import { describe, expect, test } from "bun:test";

import { SYSTEMS } from "@open-twin/fhir-core";
import { OURA_MEASUREMENTS, type OuraTypedData } from "@open-twin/provider-oura";
import { WHOOP_MEASUREMENTS } from "@open-twin/provider-whoop";
import type { Bundle, Observation } from "fhir/r4";

import { buildOuraFhirBundle } from "@/infrastructure/open-twin-adapters/oura";
import {
  buildWhoopFhirBundle,
  carriesVendorScore,
  THIRD_PARTY_MARKER_TAG,
  VENDOR_SCORE_CODES,
  withThirdPartyMarkers,
} from "@/infrastructure/open-twin-adapters/whoop";

import { SYNTHETIC_WHOOP_PAYLOAD } from "@/features/whoop/fixtures/synthetic-sync-payload";

const SYNTHETIC_SUBJECT = "synthetic-wearer-1";
const OPTIONS = { subjectKey: SYNTHETIC_SUBJECT, timestamp: "2026-01-05T00:00:00Z" };

const observations = (bundle: Bundle): Observation[] =>
  (bundle.entry ?? [])
    .map((e) => e.resource)
    .filter((r): r is Observation => r?.resourceType === "Observation");

const isMarked = (o: Observation): boolean =>
  (o.meta?.tag ?? []).some(
    (t) =>
      t.system === THIRD_PARTY_MARKER_TAG.system &&
      t.code === THIRD_PARTY_MARKER_TAG.code,
  );

const vendorCode = (o: Observation): string =>
  (o.code.coding ?? []).find(
    (c) => c.system === SYSTEMS.WHOOP || c.system === SYSTEMS.OURA,
  )?.code ??
  (o.code.coding ?? [])[0]?.code ??
  "";

/** One made-up Oura readiness day, with its 0–100 contributors. */
const SYNTHETIC_READINESS: OuraTypedData = {
  type: "daily_readiness",
  data: {
    next_token: null,
    data: [
      {
        id: "readiness-synthetic-1",
        day: "2026-01-02",
        timestamp: "2026-01-02T00:00:00+00:00",
        score: 81,
        contributors: { hrv_balance: 74, resting_heart_rate: 90 },
        temperature_deviation: 0.1,
      },
    ],
  },
} as OuraTypedData;

describe("third-party markers", () => {
  test("every score open-twin declares for WHOOP and Oura is on the list", () => {
    const missing = [WHOOP_MEASUREMENTS, OURA_MEASUREMENTS].flatMap((set) =>
      set.declarations
        .filter((d) => d.unit === "{score}")
        .filter((d) => {
          const listed = VENDOR_SCORE_CODES[d.coding.system] ?? [];
          const parent =
            d.location.kind === "component" ? d.location.parent.code : undefined;
          return !listed.includes(d.coding.code) && !(parent && listed.includes(parent));
        })
        .map((d) => d.key),
    );
    expect(missing).toEqual([]);
  });

  test("WHOOP: recovery, day strain, sleep performance and workouts are marked, the rest not", () => {
    const all = observations(buildWhoopFhirBundle(SYNTHETIC_WHOOP_PAYLOAD, OPTIONS));
    expect(new Set(all.filter(isMarked).map(vendorCode))).toEqual(
      new Set(["recovery-score", "day-strain", "sleep-performance", "workout"]),
    );
    const unmarked = all.filter((o) => !isMarked(o)).map(vendorCode);
    expect(unmarked).toContain("hrv-rmssd");
    expect(unmarked).toContain("recovery-resting-heart-rate");
  });

  test("Oura: the readiness score is marked; a vendor reading with no score is not", () => {
    const all = observations(
      buildOuraFhirBundle(
        [SYNTHETIC_READINESS],
        { types: ["daily_readiness"], start_date: "2026-01-01", end_date: "2026-01-04" },
        OPTIONS,
      ),
    );
    const readiness = all.filter((o) => vendorCode(o) === "readiness-score");
    expect(readiness).toHaveLength(1);
    expect(readiness.every(isMarked)).toBe(true);
    expect(all.filter((o) => !carriesVendorScore(o)).some(isMarked)).toBe(false);
  });

  test("keeps the connector tag and adds the marker only once", () => {
    const once = buildWhoopFhirBundle(SYNTHETIC_WHOOP_PAYLOAD, OPTIONS);
    const twice = withThirdPartyMarkers(once);
    expect(twice).toEqual(once);
    const recovery = observations(once).find((o) => vendorCode(o) === "recovery-score");
    expect(recovery?.meta?.tag?.map((t) => t.code)).toEqual([
      "whoop",
      "third-party-marker",
    ]);
  });
});
