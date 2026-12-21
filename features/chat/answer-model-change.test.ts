import { describe, expect, test } from "bun:test";

import {
  CHANGE_FINISHED,
  CHANGE_MISSING,
  CHANGE_NOT_STORED,
  CHANGE_NOT_YOURS,
  CHANGE_STILL_WRITING,
  CHANGE_TAKEN,
  createAnswerModelChange,
  MOVABLE,
  type ModelChangeDeps,
  type ModelChangeRow,
} from "./answer-model-change";

/** Synthetic ids only; no person's data. */

const ROW: ModelChangeRow = {
  turnId: "turn-synthetic-1",
  ownerId: "user-synthetic-1",
  modelId: "qwen3:4b",
  status: "FAILED",
  otherModelIds: ["agent:sleep"],
  answers: 2,
};

const CHANGE = {
  turnId: "turn-synthetic-1",
  answerId: "answer-synthetic-1",
  modelId: "llama3:8b",
  nameFor: (answers: number) => `Llama 3 8B (${String(answers)})`,
};

const setup = (
  row: ModelChangeRow | null = ROW,
  failMove = false,
  changedSince = false,
) => {
  const moves: unknown[] = [];
  const deps: ModelChangeDeps = {
    findRow: (answerId) => Promise.resolve(answerId === CHANGE.answerId ? row : null),
    findAppUserId: (actorId) =>
      Promise.resolve(actorId === "actor-synthetic-1" ? "user-synthetic-1" : null),
    moveRow: (answerId, model, movable) => {
      if (failMove) return Promise.reject(new Error("unique"));
      if (changedSince || row === null || !movable.includes(row.status)) {
        return Promise.resolve(false);
      }
      moves.push({ answerId, ...model });
      return Promise.resolve(true);
    },
  };
  return { change: createAnswerModelChange(deps), moves };
};

describe("Change model on a saved answer", () => {
  test("moves a failed, refused or stopped row to the new model, named for its turn", async () => {
    for (const status of ["FAILED", "REFUSED", "STOPPED"] as const) {
      const { change, moves } = setup({ ...ROW, status });
      expect(await change("actor-synthetic-1", CHANGE)).toEqual({ ok: true });
      expect(moves).toEqual([
        {
          answerId: "answer-synthetic-1",
          modelId: "llama3:8b",
          modelName: "Llama 3 8B (2)",
        },
      ]);
    }
  });

  test("a row already on the new model changes nothing, so asking again is safe", async () => {
    const { change, moves } = setup({
      ...ROW,
      modelId: "llama3:8b",
      status: "STREAMING",
    });
    expect(await change("actor-synthetic-1", CHANGE)).toEqual({ ok: true });
    expect(moves).toEqual([]);
  });

  test("refuses a row it cannot find, one in another turn, or someone else's", async () => {
    expect(await setup(null).change("actor-synthetic-1", CHANGE)).toEqual({
      ok: false,
      status: 400,
      error: CHANGE_MISSING,
    });
    expect(
      await setup({ ...ROW, turnId: "turn-synthetic-2" }).change(
        "actor-synthetic-1",
        CHANGE,
      ),
    ).toMatchObject({ ok: false, status: 400 });
    expect(await setup().change("actor-synthetic-2", CHANGE)).toEqual({
      ok: false,
      status: 403,
      error: CHANGE_NOT_YOURS,
    });
  });

  test("keeps a finished answer, and one still being written, on its model", async () => {
    const finished = setup({ ...ROW, status: "COMPLETE" });
    expect(await finished.change("actor-synthetic-1", CHANGE)).toEqual({
      ok: false,
      status: 409,
      error: CHANGE_FINISHED,
    });
    const writing = setup({ ...ROW, status: "STREAMING" });
    expect(await writing.change("actor-synthetic-1", CHANGE)).toEqual({
      ok: false,
      status: 409,
      error: CHANGE_STILL_WRITING,
    });
    expect([...finished.moves, ...writing.moves]).toEqual([]);
  });

  test("refuses a model another column of the turn already answers with", async () => {
    const { change, moves } = setup();
    expect(
      await change("actor-synthetic-1", { ...CHANGE, modelId: "agent:sleep" }),
    ).toEqual({ ok: false, status: 409, error: CHANGE_TAKEN });
    expect(moves).toEqual([]);
  });

  test("a move the database turns away is a plain sentence", async () => {
    expect(await setup(ROW, true).change("actor-synthetic-1", CHANGE)).toEqual({
      ok: false,
      status: 503,
      error: CHANGE_NOT_STORED,
    });
  });

  test("an answer that starts writing again before the move stays where it is", async () => {
    const { change, moves } = setup(ROW, false, true);
    expect(await change("actor-synthetic-1", CHANGE)).toEqual({
      ok: false,
      status: 409,
      error: CHANGE_STILL_WRITING,
    });
    expect(moves).toEqual([]);
  });

  test("only an answer that did not finish and is not writing may move", () => {
    expect([...MOVABLE].sort()).toEqual(["FAILED", "REFUSED", "STOPPED"]);
  });
});
