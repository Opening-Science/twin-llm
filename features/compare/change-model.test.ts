import { describe, expect, test } from "bun:test";

import type { CatalogModel } from "@/infrastructure/model-catalog";

import {
  ALREADY_ANSWERING,
  changedModel,
  columnModelChoices,
  mayChangeModel,
  modelChoicesFor,
  NOT_OFFERED_NOW,
  NOT_ON_THIS_MACHINE,
} from "./change-model";
import type { ModeContext } from "./chat-modes";
import type { AnswerState, TurnState } from "./conversation";

/** A synthetic catalog; no person's data. */

const model = (id: string, name: string, extra: Partial<CatalogModel> = {}) => ({
  id,
  name,
  provider: "Ollama",
  providerId: "ollama",
  contextTokens: 32_000,
  ...extra,
});

const SMALL = model("qwen3:4b", "Qwen3 4B");
const LARGE = model("qwen3:8b", "Qwen3 8B", { vision: true });
const PLAIN = model("llama3:8b", "Llama 3 8B", { noTools: true });

const agent = (id: string, name: string, base: CatalogModel): CatalogModel => ({
  ...base,
  id: `agent:${id}`,
  name,
  agent: {
    id,
    name,
    role: "A synthetic role.",
    skill: id,
    baseModelId: base.id,
    baseModelName: base.name,
  },
});

const CATALOG: readonly CatalogModel[] = [
  agent("auto", "Auto", SMALL),
  agent("sleep", "Sleep", LARGE),
  SMALL,
  LARGE,
  PLAIN,
];

const ctx = (over: Partial<ModeContext> = {}): ModeContext => ({
  catalog: CATALOG,
  incognito: false,
  localModelIds: CATALOG.map(({ id }) => id),
  ...over,
});

const answer = (over: Partial<AnswerState> = {}): AnswerState => ({
  id: "answer-synthetic-1",
  modelId: "qwen3:4b",
  modelName: "Qwen3 4B",
  status: "FAILED",
  text: "",
  metrics: null,
  ...over,
});

describe("which answers offer Change model", () => {
  test("one that failed, came back empty, was refused or was stopped", () => {
    expect(mayChangeModel(answer())).toBe(true);
    expect(mayChangeModel(answer({ refusal: "Not here." }))).toBe(true);
    expect(mayChangeModel(answer({ stopped: true }))).toBe(true);
  });

  test("not one that finished, is still writing, or lost its connection", () => {
    expect(mayChangeModel(answer({ status: "COMPLETE" }))).toBe(false);
    expect(mayChangeModel(answer({ status: "STREAMING" }))).toBe(false);
    expect(mayChangeModel(answer({ lost: true }))).toBe(false);
  });

  test("not in a turn still being written or a scheduled one, nor before the catalog", () => {
    const turn: TurnState = {
      id: "turn-synthetic-1",
      prompt: "How did synthetic subject 29bbf012 sleep?",
      answers: [answer()],
    };
    expect(columnModelChoices(turn, answer(), ctx())).not.toBeNull();
    expect(
      columnModelChoices({ ...turn, provisional: true }, answer(), ctx()),
    ).toBeNull();
    expect(columnModelChoices({ ...turn, scheduled: true }, answer(), ctx())).toBeNull();
    expect(columnModelChoices(turn, answer(), null)).toBeNull();
  });
});

describe("the models a column may move to", () => {
  test("a plain model lists every plain model, its own chosen", () => {
    const choices = modelChoicesFor("qwen3:4b", "Qwen3 4B", ["qwen3:4b"], ctx());
    expect(choices?.current).toBe("qwen3:4b");
    expect(choices?.label).toBe("Model");
    expect(choices?.choices).toEqual([
      { id: "qwen3:4b", name: "Qwen3 4B", note: null, readsImages: false },
      { id: "qwen3:8b", name: "Qwen3 8B", note: null, readsImages: true },
      { id: "llama3:8b", name: "Llama 3 8B", note: null, readsImages: false },
    ]);
  });

  test("a model another column answers with cannot be chosen", () => {
    const choices = modelChoicesFor(
      "qwen3:4b",
      "Qwen3 4B",
      ["qwen3:4b", "qwen3:8b"],
      ctx(),
    );
    expect(choices?.choices.find((each) => each.id === "qwen3:8b")?.note).toBe(
      ALREADY_ANSWERING,
    );
  });

  test("an incognito chat greys out a model not on this machine", () => {
    const choices = modelChoicesFor(
      "qwen3:4b",
      "Qwen3 4B",
      ["qwen3:4b"],
      ctx({ incognito: true, localModelIds: ["qwen3:4b"] }),
    );
    expect(choices?.choices.map((each) => each.note)).toEqual([
      null,
      NOT_ON_THIS_MACHINE,
      NOT_ON_THIS_MACHINE,
    ]);
  });

  test("a model the catalog no longer lists stays first, and cannot be chosen again", () => {
    const choices = modelChoicesFor("gone:1b", "Gone 1B", ["gone:1b"], ctx());
    expect(choices?.choices[0]).toEqual({
      id: "gone:1b",
      name: "Gone 1B",
      note: NOT_OFFERED_NOW,
      readsImages: false,
    });
  });

  test("a specialist keeps itself and moves to another base model, as the picker pairs it", () => {
    const choices = modelChoicesFor("agent:sleep", "Sleep", ["agent:sleep"], ctx());
    expect(choices?.current).toBe("agent:sleep");
    expect(choices?.label).toBe("Model for Sleep");
    expect(choices?.choices.map((each) => [each.id, each.name])).toEqual([
      ["agent:sleep@qwen3:4b", "Qwen3 4B"],
      ["agent:sleep", "Qwen3 8B"],
      ["agent:sleep@llama3:8b", "Llama 3 8B"],
    ]);
    const paired = modelChoicesFor(
      "agent:sleep@qwen3:4b",
      "Sleep · Qwen3 4B",
      ["agent:sleep@qwen3:4b"],
      ctx(),
    );
    expect(paired?.current).toBe("agent:sleep@qwen3:4b");
    expect(paired?.choices.map((each) => each.id)).toEqual([
      "agent:sleep@qwen3:4b",
      "agent:sleep",
      "agent:sleep@llama3:8b",
    ]);
  });

  test("Auto, and a specialist no longer offered, offer none", () => {
    expect(
      modelChoicesFor("agent:auto", "Auto → Sleep", ["agent:auto"], ctx()),
    ).toBeNull();
    expect(modelChoicesFor("agent:gone", "Gone", ["agent:gone"], ctx())).toBeNull();
    expect(
      modelChoicesFor("agent:gone@qwen3:4b", "Gone · Qwen3 4B", [], ctx()),
    ).toBeNull();
  });
});

describe("the column's new model", () => {
  test("is named as a new turn names it beside the other columns", () => {
    expect(changedModel("qwen3:8b", ctx(), "A synthetic question.", 2)).toEqual({
      id: "qwen3:8b",
      name: "Qwen3 8B",
    });
    expect(changedModel("agent:sleep", ctx(), "A synthetic question.", 1)?.name).toBe(
      "Sleep",
    );
    expect(changedModel("agent:sleep", ctx(), "A synthetic question.", 2)?.name).toBe(
      "Sleep · Qwen3 8B",
    );
    expect(
      changedModel("agent:sleep@llama3:8b", ctx(), "A synthetic question.", 1)?.name,
    ).toBe("Sleep · Llama 3 8B");
    expect(changedModel("gone:1b", ctx(), "A synthetic question.", 1)).toBeNull();
  });
});
