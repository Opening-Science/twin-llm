import { describe, expect, test } from "bun:test";

import type { AppendInput } from "@/packages/audit/append";
import { encodeRoutePoints } from "@/packages/personal-data/route-points";

import { type FieldCipher, sealedCipher, sealJson } from "./field-cipher";
import { PersonalDataLockedError } from "./field-cipher-runtime";
import { readRoutesWith } from "./personal-routes";

/** Made-up walk rows, sealed as the store writes them. */
const cipher = sealedCipher({ keyId: "0123456789abcdef", dataKey: Buffer.alloc(32, 7) });
const row = (id: string, start: string) => ({
  id,
  startedAt: new Date(start),
  endedAt: new Date(Date.parse(start) + 600_000),
  distanceM: cipher.sealText("personal_routes", "distance_m", id, "850"),
  points: sealJson(
    cipher,
    "personal_routes",
    "points",
    id,
    encodeRoutePoints([
      { lat: 47, lon: 8, at: new Date(start) },
      { lat: 47.005, lon: 8, at: new Date(Date.parse(start) + 600_000) },
    ]),
  ),
});
const ROWS = [row("r1", "2026-10-01T08:00:00Z"), row("r2", "2026-10-02T08:00:00Z")];
const FROM = new Date("2026-09-30T00:00:00Z");
const TO = new Date("2026-10-05T00:00:00Z");

const setup = (cipherFor: () => Promise<FieldCipher>, failAudit = false) => {
  const order: string[] = [];
  const audits: AppendInput[] = [];
  const read = readRoutesWith({
    findRows: async () => ROWS,
    cipherFor,
    append: async (input) => {
      if (failAudit) throw new Error("audit down");
      order.push("audit");
      audits.push(input);
    },
  });
  return { read, audits, order };
};

describe("reading imported routes for the Recap", () => {
  test("opens the routes and writes one audit row that only counts them", async () => {
    const { read, audits } = setup(async () => cipher);
    const routes = await read("actor-1", "user-1", null, FROM, TO);
    expect(routes.map((route) => route.distanceM)).toEqual([850, 850]);
    expect(audits).toEqual([
      {
        actor: "actor-1",
        sessionId: "actor-1",
        subjectRef: null,
        tool: "personal.read.twin-recap-routes",
        args: { purpose: "twin-recap-routes" },
        result: { rowCount: 2 },
        rowCount: 2,
      },
    ]);
  });

  test("a locked vault gives no routes instead of failing the page", async () => {
    const { read, audits } = setup(async () => {
      throw new PersonalDataLockedError();
    });
    expect(await read("actor-1", "user-1", null, FROM, TO)).toEqual([]);
    expect(audits).toEqual([]);
  });

  test("a vault that locks during the read gives no routes either", async () => {
    const locking: FieldCipher = {
      ...cipher,
      openText: () => {
        throw new PersonalDataLockedError();
      },
    };
    const { read } = setup(async () => locking);
    expect(await read("actor-1", "user-1", null, FROM, TO)).toEqual([]);
  });

  test("a read whose audit row cannot be written returns nothing", async () => {
    const { read } = setup(async () => cipher, true);
    await expect(read("actor-1", "user-1", null, FROM, TO)).rejects.toThrow("audit down");
  });
});
