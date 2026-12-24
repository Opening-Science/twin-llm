import "server-only";

import { stateOf, statusOf } from "@/infrastructure/answer-state";
import { findAppUserId } from "@/infrastructure/current-user";
import { database } from "@/infrastructure/database";

import { createAnswerModelChange, type ModelChangeRow } from "./answer-model-change";

/**
 * "Change model" bound to the `answers` table: the row by its id, with its
 * turn's owner and the turn's other answerers, and the move itself, which
 * rewrites only the answerer and its column name. The reverse trigger copies
 * the move to `model_responses` by row id, as it does every write.
 */

const findRow = async (answerId: string): Promise<ModelChangeRow | null> => {
  const row = await database().answer.findUnique({
    where: { id: answerId },
    select: {
      exchangeId: true,
      answererRef: true,
      state: true,
      exchange: {
        select: {
          conversation: { select: { ownerId: true } },
          answers: { select: { id: true, answererRef: true } },
        },
      },
    },
  });
  if (row === null) return null;
  const others = row.exchange.answers.filter((each) => each.id !== answerId);
  return {
    turnId: row.exchangeId,
    ownerId: row.exchange.conversation.ownerId,
    modelId: row.answererRef,
    status: statusOf(row.state),
    otherModelIds: others.map((each) => each.answererRef),
    answers: row.exchange.answers.length,
  };
};

export const changeAnswerModel = createAnswerModelChange({
  findRow,
  findAppUserId,
  moveRow: async (answerId, model, movable) => {
    const { count } = await database().answer.updateMany({
      where: { id: answerId, state: { in: movable.map(stateOf) } },
      data: { answererRef: model.modelId, answererLabel: model.modelName },
    });
    return count === 1;
  },
});
