import { imagePlaceholderLine } from "@/infrastructure/chat-images";
import { splitThinking } from "@/infrastructure/think-block";

import type { HistoryMessage } from "./answer-stream";
import { isWithheld } from "./answer-text";
import type { AnswerState, TurnState } from "./conversation";
import { DEFAULT_UNCHECKED_ANSWERS, type UncheckedAnswers } from "./unchecked-answers";

/**
 * What one answer column sends as its history (SPEC 8.4): every earlier
 * prompt in order (a skill turn reads back as `/<skill> <prompt>`), each
 * followed by this model's own answer only when that answer finished and
 * has text; then the current prompt. Another model's answer never appears;
 * a failed, stopped or withheld answer leaves its prompt alone. An answer
 * that looked nothing up is withheld unless answers without a source are shown
 * (`unchecked-answers.ts`); a declined one always is.
 *
 * Images (`infrastructure/chat-images.ts`) go only with the current prompt,
 * and only while this tab still holds them. An earlier prompt that had
 * images, or the current one after a reload, carries a placeholder line in
 * their place ("[An image was shared here and is not kept.]"); a prompt of
 * images only is then that line alone. A current prompt of images only that
 * still has them goes with no words; the server gives the model an
 * instruction in their place (`IMAGE_ONLY_INSTRUCTION`).
 */

/** The chat route's limits: 1–100 messages, each 1–32,000 characters. */
const MAX_MESSAGES = 100;
const MAX_CONTENT = 32_000;

const promptOf = (turn: TurnState): string =>
  turn.skill ? `/${turn.skill} ${turn.prompt}` : turn.prompt;

/** The prompt with the placeholder line for images it no longer holds, which always fits. */
const withPlaceholder = (prompt: string, imageCount: number | undefined): string => {
  if (imageCount === undefined || imageCount <= 0) return prompt;
  const line = imagePlaceholderLine(imageCount);
  // A prompt of images only reads back as the line alone.
  if (prompt.trim() === "") return line;
  return `${prompt.slice(0, MAX_CONTENT - line.length - 2)}\n\n${line}`;
};

const keptAnswer = (
  answer: AnswerState | undefined,
  unchecked: UncheckedAnswers,
): string | null => {
  if (answer === undefined || answer.status !== "COMPLETE") return null;
  if (answer.stopped === true || isWithheld(answer.document, unchecked)) return null;
  const text = splitThinking(answer.text).text.trim();
  return text === "" ? null : text;
};

const clip = (content: string): string => content.slice(0, MAX_CONTENT);

export const modelHistory = (
  earlier: readonly TurnState[],
  current: TurnState,
  modelId: string,
  unchecked: UncheckedAnswers = DEFAULT_UNCHECKED_ANSWERS,
): HistoryMessage[] => {
  const past = earlier.flatMap((turn): HistoryMessage[] => {
    const prompt = withPlaceholder(promptOf(turn).trim(), turn.imageCount);
    if (prompt === "") return [];
    const answer = keptAnswer(
      turn.answers.find((each) => each.modelId === modelId),
      unchecked,
    );
    return answer === null
      ? [{ role: "user", content: clip(prompt) }]
      : [
          { role: "user", content: clip(prompt) },
          { role: "assistant", content: clip(answer) },
        ];
  });
  const images = current.images ?? [];
  const messages: HistoryMessage[] = [
    ...past,
    images.length > 0
      ? { role: "user", content: clip(current.prompt), images }
      : {
          role: "user",
          content: clip(withPlaceholder(current.prompt, current.imageCount)),
        },
  ];
  const kept = messages.slice(-MAX_MESSAGES);
  // The window must start on a prompt, never on an answer.
  return kept[0]?.role === "assistant" ? kept.slice(1) : kept;
};

/** The history for an answer of `turnId`, from the turns before it. */
export const historyForTurn = (
  turns: readonly TurnState[],
  turnId: string,
  modelId: string,
  unchecked: UncheckedAnswers = DEFAULT_UNCHECKED_ANSWERS,
): HistoryMessage[] => {
  const index = turns.findIndex((turn) => turn.id === turnId);
  const current = turns[index];
  return current === undefined
    ? []
    : modelHistory(turns.slice(0, index), current, modelId, unchecked);
};
