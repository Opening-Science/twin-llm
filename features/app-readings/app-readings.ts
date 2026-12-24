import { isValidUcum } from "@open-twin/fhir-r4";
import { z } from "zod";

import type { AppendInput } from "@/packages/audit/append";
import { type Measure, MEASURES } from "@/packages/personal-data/wearable-measure-codes";
import type { ObservationDraft } from "@/packages/personal-data/types";

/**
 * Apple Health readings from the paired iPhone, passed on by the Mac app
 * (docs/mac-app.md, "Readings from the phone"). They are the person's own
 * data, stored on the Mac in one standing dataset that shows in Customize ·
 * Data like an import and can be deleted there. Only the Mac app's server
 * answers, and only for a person's own data: a demo install collects
 * nothing. The launch key, the auth-off guard and the vault gate stand in
 * front of it.
 *
 * Nothing about a reading is logged, echoed or audited: a refusal names no
 * field, and the audit row holds counts only.
 */

export const MAX_READINGS = 2_000;
/** About 1 MB of JSON: the phone's frame limit. */
export const MAX_BODY_BYTES = 1_048_576;

const reading = z
  .object({
    code: z.string().min(1).max(64).nullable(),
    codeSystem: z.string().min(1).max(200).nullable(),
    display: z.string().min(1).max(200),
    value: z.number().finite(),
    unit: z.string().min(1).max(32),
    effectiveAt: z.string().datetime({ offset: true }),
    effectivePrecision: z.enum(["instant", "day"]),
    sourceRef: z
      .string()
      .min(14)
      .max(200)
      .regex(/^apple-health:[\x21-\x7e]+$/),
  })
  .strict();

const readingsBody = z
  .object({
    batch: z.string().uuid(),
    start: z.literal(true).optional(),
    observations: z.array(reading).max(MAX_READINGS),
  })
  .strict();

export type ReadingRow = z.infer<typeof reading>;

export type ReadingsBatch = Readonly<{
  start: boolean;
  observations: readonly ReadingRow[];
}>;

/** The batch in a request body, or null for anything else. */
export const parseReadingsBody = (body: unknown): ReadingsBatch | null => {
  const parsed = readingsBody.safeParse(body);
  if (!parsed.success) return null;
  return { start: parsed.data.start === true, observations: parsed.data.observations };
};

const MEASURE_LIST: readonly Measure[] = Object.values(MEASURES);

/** The measure a reading is, matched on code and unit (or name and unit when uncoded). */
export const measureOf = (row: ReadingRow): Measure | null =>
  MEASURE_LIST.find((measure) =>
    measure.code === null
      ? row.code === null && row.display === measure.display && row.unit === measure.unit
      : row.codeSystem === measure.codeSystem &&
        row.code === measure.code &&
        row.unit === measure.unit,
  ) ?? null;

/**
 * The rows to store, in the measure's own code and name, and how many were
 * skipped because they are no measure this site stores.
 */
export const draftsOf = (
  rows: readonly ReadingRow[],
): Readonly<{ drafts: readonly ObservationDraft[]; skipped: number }> => {
  const drafts = rows.flatMap((row): ObservationDraft[] => {
    const measure = measureOf(row);
    if (measure === null) return [];
    return [
      {
        codeSystem: measure.codeSystem,
        code: measure.code,
        display: measure.display,
        value: row.value,
        unit: measure.unit,
        unitUcum: isValidUcum(measure.unit),
        effectiveAt: new Date(row.effectiveAt),
        effectivePrecision: row.effectivePrecision,
        sourceRef: row.sourceRef,
        note: null,
      },
    ];
  });
  return { drafts, skipped: rows.length - drafts.length };
};

export type ReadingCounts = Readonly<{
  stored: number;
  replaced: number;
  unchanged: number;
  skipped: number;
}>;

export type AppReadingsDeps = Readonly<{
  appMode: () => boolean;
  /** "personal" or "synthetic": only a person's own install takes readings. */
  dataMode: () => string;
  /** The signed-in actor (`User.clerkId`); in the Mac app, its one local person. */
  actorId: () => Promise<string | null>;
  /** `users.id` of the actor, created on first use. */
  userIdOf: (actorId: string) => Promise<string>;
  /** Stores the batch; "removed" when there is no standing dataset and `start` is false. */
  write: (
    userId: string,
    drafts: readonly ObservationDraft[],
    start: boolean,
  ) => Promise<
    Readonly<{ stored: number; replaced: number; unchanged: number }> | "removed"
  >;
  appendAudit: (input: AppendInput) => Promise<unknown>;
  logError: (message: string, detail: string) => void;
}>;

const NO_STORE = { "cache-control": "no-store" } as const;

const json = (body: unknown, status: number): Response =>
  Response.json(body, { status, headers: NO_STORE });

const notFound = (): Response => new Response("Not found.", { status: 404 });

/** The audit row of one batch: counts only, never a value, code, date or reference. */
export const readingsStoredEvent = (
  actorId: string,
  count: number,
  result: ReadingCounts | Readonly<{ decision: "removed" }>,
): AppendInput => ({
  actor: actorId,
  sessionId: actorId,
  subjectRef: null,
  tool: "app.readings.stored",
  args: { count },
  result,
  rowCount: "stored" in result ? result.stored + result.replaced : 0,
});

/**
 * Batches for one person run one after another, so two first shares
 * arriving together cannot make two datasets, and a resent reading meets
 * the row the batch before it wrote. The Mac app's server is one process.
 */
const queues = new Map<string, Promise<unknown>>();

const oneAtATime = <T>(key: string, run: () => Promise<T>): Promise<T> => {
  const previous = queues.get(key) ?? Promise.resolve();
  const next = previous.then(run, run);
  const settled = next.catch(() => undefined);
  queues.set(key, settled);
  void settled.then(() => {
    if (queues.get(key) === settled) queues.delete(key);
  });
  return next;
};

const errorName = (error: unknown): string =>
  error instanceof Error ? error.name : "unknown";

const readBody = async (request: Request): Promise<unknown> => {
  const text = await request.text().catch(() => null);
  if (text === null || new TextEncoder().encode(text).length > MAX_BODY_BYTES)
    return null;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
};

export const createAppReadingsRoutes = (deps: AppReadingsDeps) => {
  /**
   * 200 `{"stored","replaced","unchanged","skipped"}`; 409 `{"reason":"removed"}`
   * when the person deleted the shared readings (no standing dataset) and the
   * batch is no first share, with nothing stored; 400 `{"reason":"bad-body"}`;
   * 404 outside the Mac app or on a demo install; 401 `{"reason":"sign-in"}`.
   * A locked vault is refused with 423 by the gate before this runs.
   */
  const POST = async (request: Request): Promise<Response> => {
    if (!deps.appMode() || deps.dataMode() !== "personal") return notFound();
    const actorId = await deps.actorId();
    if (actorId === null) return json({ reason: "sign-in" }, 401);
    const batch = parseReadingsBody(await readBody(request));
    if (batch === null) return json({ reason: "bad-body" }, 400);
    const { drafts, skipped } = draftsOf(batch.observations);

    try {
      const userId = await deps.userIdOf(actorId);
      return await oneAtATime(userId, async () => {
        const outcome = await deps.write(userId, drafts, batch.start);
        const result =
          outcome === "removed"
            ? ({ decision: "removed" } as const)
            : { ...outcome, skipped };
        // Stored is stored: a failed audit row is logged, not turned into a retry.
        await deps
          .appendAudit(readingsStoredEvent(actorId, batch.observations.length, result))
          .catch((error: unknown) => {
            deps.logError("[app-readings] batch not audited", errorName(error));
          });
        return outcome === "removed"
          ? json({ reason: "removed" }, 409)
          : json(result, 200);
      });
    } catch (error) {
      deps.logError("[app-readings] storing a batch failed", errorName(error));
      if (error instanceof Error && error.name === "PersonalDataLockedError") {
        return json({ reason: "locked" }, 423);
      }
      return json({ reason: "error" }, 500);
    }
  };

  return { POST };
};
