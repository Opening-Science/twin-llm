import { describe, expect, test } from "bun:test";

import type { ObservationDraft } from "@/packages/personal-data/types";

import {
  type AppReadingsDeps,
  createAppReadingsRoutes,
  draftsOf,
  MAX_READINGS,
  parseReadingsBody,
  type ReadingRow,
  readingsStoredEvent,
} from "./app-readings";

const LOINC = "http://loinc.org";
const BATCH = "0b7e3f6a-2c4d-4e1f-9a8b-1c2d3e4f5a6b";

const steps = (overrides: Partial<ReadingRow> = {}): ReadingRow => ({
  code: "41950-7",
  codeSystem: LOINC,
  display: "Steps",
  value: 8421,
  unit: "{steps}/d",
  effectiveAt: "2026-12-23T00:00:00Z",
  effectivePrecision: "day",
  sourceRef: "apple-health:steps:2026-12-23",
  ...overrides,
});

const sleep: ReadingRow = {
  code: "93832-4",
  codeSystem: LOINC,
  display: "Sleep",
  value: 431,
  unit: "min",
  effectiveAt: "2026-12-23T07:10:00Z",
  effectivePrecision: "day",
  sourceRef: "apple-health:sleep:2026-12-23",
};

const post = (value: unknown) =>
  new Request("http://127.0.0.1:3000/api/app/readings", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof value === "string" ? value : JSON.stringify(value),
  });

const fakes = (
  options: { appMode?: boolean; dataMode?: string; removed?: boolean; fail?: Error } = {},
) => {
  const writes: { drafts: readonly ObservationDraft[]; start: boolean }[] = [];
  const audits: unknown[] = [];
  const logs: string[] = [];
  let hasDataset = options.removed !== true;
  const deps: AppReadingsDeps = {
    appMode: () => options.appMode ?? true,
    dataMode: () => options.dataMode ?? "personal",
    actorId: async () => "local-actor",
    userIdOf: async () => "user-1",
    write: async (_userId, drafts, start) => {
      if (options.fail) throw options.fail;
      writes.push({ drafts, start });
      if (!hasDataset && !start) return "removed";
      hasDataset = true;
      return { stored: drafts.length, replaced: 0, unchanged: 0 };
    },
    appendAudit: async (input) => {
      audits.push(input);
    },
    logError: (message, detail) => {
      logs.push(`${message} ${detail}`);
    },
  };
  return { writes, audits, logs, routes: createAppReadingsRoutes(deps) };
};

describe("the readings body", () => {
  test("takes the phone's batch, with start only when true and a Z time", () => {
    expect(parseReadingsBody({ batch: BATCH, observations: [steps()] })).toEqual({
      start: false,
      observations: [steps()],
    });
    expect(
      parseReadingsBody({ batch: BATCH, start: true, observations: [] })?.start,
    ).toBe(true);
  });

  test("refuses anything else", () => {
    const bad = [
      null,
      "text",
      { batch: "not-a-uuid", observations: [] },
      { batch: BATCH, start: false, observations: [] },
      { batch: BATCH, observations: [], extra: 1 },
      { batch: BATCH, observations: [{ ...steps(), extra: 1 }] },
      { batch: BATCH, observations: [steps({ value: Number.NaN })] },
      { batch: BATCH, observations: [steps({ effectiveAt: "yesterday" })] },
      { batch: BATCH, observations: [steps({ effectivePrecision: "month" as "day" })] },
      { batch: BATCH, observations: [steps({ sourceRef: "row 12" })] },
      {
        batch: BATCH,
        observations: Array.from({ length: MAX_READINGS + 1 }, () => steps()),
      },
    ];
    for (const body of bad) expect(parseReadingsBody(body)).toBeNull();
  });
});

describe("which readings are stored", () => {
  test("the five measures the phone sends, in the measure's own name", () => {
    const rows: ReadingRow[] = [
      sleep,
      steps(),
      {
        ...steps(),
        code: "40443-4",
        unit: "/min",
        display: "Resting HR",
        value: 52,
        sourceRef: "apple-health:A1",
      },
      {
        ...steps(),
        code: "80404-7",
        unit: "ms",
        display: "HRV",
        value: 48,
        sourceRef: "apple-health:A2",
      },
      {
        ...steps(),
        code: "29463-7",
        unit: "kg",
        display: "Weight",
        value: 71.4,
        sourceRef: "apple-health:A3",
      },
    ];
    const { drafts, skipped } = draftsOf(rows);
    expect(skipped).toBe(0);
    expect(drafts.map((draft) => [draft.code, draft.display, draft.unit])).toEqual([
      ["93832-4", "Sleep duration", "min"],
      ["41950-7", "Steps in 24 hours", "{steps}/d"],
      ["40443-4", "Resting heart rate", "/min"],
      ["80404-7", "Heart rate variability (SDNN)", "ms"],
      ["29463-7", "Body weight", "kg"],
    ]);
    expect(drafts.every((draft) => draft.unitUcum && draft.note === null)).toBe(true);
    expect(drafts[0]?.effectiveAt.toISOString()).toBe("2026-12-23T07:10:00.000Z");
  });

  test("skips a reading in another unit or with an unknown code", () => {
    const { drafts, skipped } = draftsOf([
      steps({ unit: "{steps}" }),
      steps({ code: "99999-9" }),
      steps({ codeSystem: "http://example.org" }),
      steps(),
    ]);
    expect(drafts).toHaveLength(1);
    expect(skipped).toBe(3);
  });
});

describe("POST /api/app/readings", () => {
  test("stores a batch and answers with all four counts", async () => {
    const { routes, writes, audits } = fakes();
    const response = await routes.POST(
      post({ batch: BATCH, observations: [steps(), sleep, steps({ unit: "kg" })] }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.json()).toEqual({
      stored: 2,
      replaced: 0,
      unchanged: 0,
      skipped: 1,
    });
    expect(writes).toHaveLength(1);
    expect(writes[0]?.start).toBe(false);
    expect(audits).toEqual([
      readingsStoredEvent("local-actor", 3, {
        stored: 2,
        replaced: 0,
        unchanged: 0,
        skipped: 1,
      }),
    ]);
  });

  test("a deleted dataset answers 409 removed until a first share starts it again", async () => {
    const { routes } = fakes({ removed: true });
    const refused = await routes.POST(post({ batch: BATCH, observations: [steps()] }));
    expect(refused.status).toBe(409);
    expect(await refused.json()).toEqual({ reason: "removed" });
    const started = await routes.POST(
      post({ batch: BATCH, start: true, observations: [] }),
    );
    expect(started.status).toBe(200);
    expect(await started.json()).toEqual({
      stored: 0,
      replaced: 0,
      unchanged: 0,
      skipped: 0,
    });
  });

  test("answers only in the Mac app, and only for a person's own data", async () => {
    const outside = fakes({ appMode: false });
    expect(
      (await outside.routes.POST(post({ batch: BATCH, observations: [] }))).status,
    ).toBe(404);
    const demo = fakes({ dataMode: "synthetic" });
    expect(
      (await demo.routes.POST(post({ batch: BATCH, observations: [steps()] }))).status,
    ).toBe(404);
    expect(demo.writes).toHaveLength(0);
  });

  test("a bad body is 400 and names nothing", async () => {
    const { routes, writes } = fakes();
    for (const body of ["{", JSON.stringify({ batch: BATCH }), "x".repeat(1_100_000)]) {
      const response = await routes.POST(post(body));
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ reason: "bad-body" });
    }
    expect(writes).toHaveLength(0);
  });

  test("a failed write is 500, logged by error name only", async () => {
    const error = new Error("sealed value 8421 for apple-health:steps:2026-12-23");
    error.name = "WriteError";
    const { routes, logs } = fakes({ fail: error });
    const response = await routes.POST(post({ batch: BATCH, observations: [steps()] }));
    expect(response.status).toBe(500);
    expect(logs).toEqual(["[app-readings] storing a batch failed WriteError"]);
  });

  test("the audit row holds counts, never a value, code, date or reference", () => {
    const text = JSON.stringify(
      readingsStoredEvent("local-actor", 2, {
        stored: 1,
        replaced: 1,
        unchanged: 0,
        skipped: 0,
      }),
    );
    for (const secret of ["8421", "41950-7", "2026-12-23", "apple-health", BATCH]) {
      expect(text).not.toContain(secret);
    }
  });
});
