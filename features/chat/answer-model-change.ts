import type { AnswerStatus } from "@/infrastructure/answer-state";

/**
 * "Change model" on a saved answer: before `POST /api/chat` answers, the
 * turn's stored answer row moves to the model the person picked, so the
 * column keeps its place and the thread reads it back under the new model.
 * No new column and no schema change: the row's answerer and the name its
 * header shows are rewritten, and the start that follows resets everything
 * else, as "Try again" does. A factory, so the route wires the database and
 * tests pass fakes.
 *
 * Only an answer that did not finish may move: a finished one stays as
 * stored, and one still marked as writing may still be being written. The
 * new model must not already answer the same turn. Asking again once moved
 * changes nothing, so a retry after a dropped request is safe.
 */

export type ModelChangeRow = Readonly<{
  turnId: string;
  ownerId: string;
  modelId: string;
  status: AnswerStatus;
  /** The models the turn's other answers came from. */
  otherModelIds: readonly string[];
  /** How many answers the turn has, this one included. */
  answers: number;
}>;

export type ModelChangeDeps = Readonly<{
  findRow: (answerId: string) => Promise<ModelChangeRow | null>;
  findAppUserId: (actorId: string) => Promise<string | null>;
  moveRow: (
    answerId: string,
    model: Readonly<{ modelId: string; modelName: string }>,
  ) => Promise<void>;
}>;

export type ModelChange = Readonly<{
  turnId: string;
  answerId: string;
  modelId: string;
  /** The name the column shows beside `answers` answers, as a new turn names it. */
  nameFor: (answers: number) => string;
}>;

export type ModelChangeOutcome =
  Readonly<{ ok: true }> | Readonly<{ ok: false; status: number; error: string }>;

export const CHANGE_MISSING = "That turn hasn't been started for this model.";
export const CHANGE_NOT_YOURS = "That turn isn't yours to answer.";
export const CHANGE_FINISHED =
  "That answer has already finished, so it stays with its model. Reload the thread to read it.";
export const CHANGE_STILL_WRITING =
  "That model is still writing its answer. Reload the thread to read it.";
export const CHANGE_TAKEN =
  "That model has already answered this question. Pick another one.";
export const CHANGE_NOT_STORED =
  "We couldn't move that answer to the new model just now. Try again in a moment.";

const refused = (status: number, error: string): ModelChangeOutcome => ({
  ok: false,
  status,
  error,
});

export const createAnswerModelChange =
  (deps: ModelChangeDeps) =>
  async (actorId: string, change: ModelChange): Promise<ModelChangeOutcome> => {
    const row = await deps.findRow(change.answerId);
    if (row === null || row.turnId !== change.turnId) return refused(400, CHANGE_MISSING);
    const appUserId = await deps.findAppUserId(actorId);
    if (appUserId === null || appUserId !== row.ownerId) {
      return refused(403, CHANGE_NOT_YOURS);
    }
    if (row.modelId === change.modelId) return { ok: true };
    if (row.status === "COMPLETE") return refused(409, CHANGE_FINISHED);
    if (row.status === "STREAMING") return refused(409, CHANGE_STILL_WRITING);
    if (row.otherModelIds.includes(change.modelId)) return refused(409, CHANGE_TAKEN);
    try {
      await deps.moveRow(change.answerId, {
        modelId: change.modelId,
        modelName: change.nameFor(row.answers),
      });
    } catch {
      return refused(503, CHANGE_NOT_STORED);
    }
    return { ok: true };
  };
