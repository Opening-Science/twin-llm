import { AGENT_ID_PREFIX } from "@/infrastructure/agents";
import {
  AUTO_MODEL_ID,
  findCatalogRow,
  turnModelName,
} from "@/infrastructure/model-catalog";

import {
  type ModeContext,
  plainModelRows,
  rowOnModel,
  rowRunsHere,
  specialistModel,
  specialistModelChoices,
  specialistOf,
} from "./chat-modes";
import type { AnswerState, PickedModel, TurnState } from "./conversation";

/**
 * "Change model" on an answer that did not finish (SPEC 2.7): the models
 * the column may move to, with the column's own one first chosen. A plain
 * model's column lists every plain model the catalog offers; a specialist's
 * lists the same models as the one it runs on, as the Compare picker does,
 * and keeps the specialist and its tools. Auto picks its own model, so it
 * offers none. A model another column of the turn already answers with, or
 * one an incognito chat cannot run here, stays listed and cannot be chosen.
 * What the new model may be sent (images, tools) is the server's rule, from
 * the same catalog flags as any answer.
 */

export const CHANGE_MODEL = "Change model";
export const ASK_ANOTHER_MODEL = "Ask another model";
export const ASK = "Ask";
export const ALREADY_ANSWERING = "already answering";
export const NOT_ON_THIS_MACHINE = "not on this computer";
export const NOT_OFFERED_NOW = "not offered now";

export type ModelChoice = Readonly<{
  /** The id the column would send: a plain model, a specialist or a pair. */
  id: string;
  name: string;
  /** Why it cannot be chosen, as a short note after its name; null when it can. */
  note: string | null;
  /** Whether it can read an attached image, as the catalog says. */
  readsImages: boolean;
}>;

export type ModelChoices = Readonly<{
  /** The column's own id, chosen when the picker opens. */
  current: string;
  /** The select's label. */
  label: string;
  choices: readonly ModelChoice[];
}>;

/** Whether a column's answer may be run again on another model: one that did not finish. */
export const mayChangeModel = (answer: AnswerState): boolean =>
  answer.status === "FAILED" && answer.lost !== true;

const noteOf = (
  id: string,
  current: string,
  taken: readonly string[],
  runsHere: boolean,
): string | null =>
  id !== current && taken.includes(id)
    ? ALREADY_ANSWERING
    : runsHere
      ? null
      : NOT_ON_THIS_MACHINE;

/**
 * The choices for one column, or null when it offers none (no catalog yet,
 * Auto, or a specialist the catalog no longer lists). `turnModelIds` are the
 * ids every column of the turn answers with, this one included.
 */
export const modelChoicesFor = (
  modelId: string,
  modelName: string,
  turnModelIds: readonly string[],
  context: ModeContext,
): ModelChoices | null => {
  if (modelId === AUTO_MODEL_ID) return null;
  const specialist = findCatalogRow(specialistOf(modelId), context.catalog);
  if (specialist?.agent !== undefined) {
    const own = specialistModel(modelId, context);
    return {
      current: modelId,
      label: `Model for ${specialist.name}`,
      choices: specialistModelChoices(modelId, context).map((choice) => {
        const id = choice.id === own ? modelId : rowOnModel(modelId, choice.id, context);
        return {
          id,
          name: choice.name,
          note: noteOf(id, modelId, turnModelIds, choice.reason === null),
          readsImages: choice.readsImages,
        };
      }),
    };
  }
  if (modelId.startsWith(AGENT_ID_PREFIX)) return null;
  const rows = plainModelRows(context.catalog).map((row) => ({
    id: row.id,
    name: row.name,
    note: noteOf(row.id, modelId, turnModelIds, rowRunsHere(row.id, context)),
    readsImages: row.vision === true,
  }));
  const listed = rows.some((row) => row.id === modelId);
  return {
    current: modelId,
    label: "Model",
    choices: listed
      ? rows
      : [
          { id: modelId, name: modelName, note: NOT_OFFERED_NOW, readsImages: false },
          ...rows,
        ],
  };
};

/**
 * The model a column moves to, with the name its header then shows, named
 * as a new turn would name it beside `answers` columns; null when the
 * catalog does not offer it.
 */
export const changedModel = (
  id: string,
  context: ModeContext,
  prompt: string,
  answers: number,
): PickedModel | null => {
  const row = findCatalogRow(id, context.catalog);
  return row === null
    ? null
    : {
        id,
        name: turnModelName({ id, name: row.name }, context.catalog, prompt, answers),
      };
};

/**
 * A column's choices on screen: only for an answer that did not finish, in
 * a turn this tab streams (not one still being written or a scheduled one),
 * once the catalog has come.
 */
export const columnModelChoices = (
  turn: TurnState,
  answer: AnswerState,
  context: ModeContext | null,
): ModelChoices | null =>
  context === null ||
  turn.provisional === true ||
  turn.scheduled === true ||
  !mayChangeModel(answer)
    ? null
    : modelChoicesFor(
        answer.modelId,
        answer.modelName,
        turn.answers.map((each) => each.modelId),
        context,
      );
