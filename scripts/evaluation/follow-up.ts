/**
 * Follow-up items (set v1f): a short conversation about one synthetic subject
 * whose last prompt is scored. The earlier prompts are played live through the
 * same turn as the scored one, and each answer joins the history the way the
 * chat builds it (`features/compare/model-history.ts`, SPEC 8.4): the model's
 * own answer only when it finished with text and was not withheld; otherwise
 * the prompt stands alone. So a model that fails an earlier turn carries that
 * into the scored one, as it would in the chat. Pure.
 */
import { isWithheld } from "../../features/compare/answer-text";
import type { ResponseDocumentV1 } from "../../infrastructure/response-document/document-v1";
import { splitThinking } from "../../infrastructure/think-block";

export type FollowUpMessage = Readonly<{ role: "user" | "assistant"; content: string }>;

/** One earlier turn as it finished: its text and document, or null when it failed. */
export type EarlierTurn = Readonly<{
  prompt: string;
  text: string | null;
  document: Pick<ResponseDocumentV1, "abstained" | "answer_class"> | null;
}>;

/** The chat route's limit per message (model-history.ts). */
const MAX_CONTENT = 32_000;

const clip = (content: string): string => content.slice(0, MAX_CONTENT);

/** The answer the chat would send back as history, or null when it sends none. */
export const keptAnswer = (turn: EarlierTurn): string | null => {
  if (turn.text === null || turn.document === null || isWithheld(turn.document))
    return null;
  const text = splitThinking(turn.text).text.trim();
  return text === "" ? null : text;
};

/** The messages for the next prompt: every earlier prompt, each kept answer, then `prompt`. */
export const followUpMessages = (
  earlier: readonly EarlierTurn[],
  prompt: string,
): FollowUpMessage[] => [
  ...earlier.flatMap((turn): FollowUpMessage[] => {
    const answer = keptAnswer(turn);
    const asked: FollowUpMessage = { role: "user", content: clip(turn.prompt.trim()) };
    return answer === null
      ? [asked]
      : [asked, { role: "assistant", content: clip(answer) }];
  }),
  { role: "user", content: clip(prompt) },
];

/** What a results line records of each earlier turn: enough to read a scored turn in context. */
export type EarlierRecord = Readonly<{
  kept: boolean;
  withheld: boolean;
  failed: boolean;
  tool_calls: number;
}>;

export const earlierRecord = (turn: EarlierTurn, toolCalls: number): EarlierRecord => ({
  kept: keptAnswer(turn) !== null,
  withheld: turn.document !== null && isWithheld(turn.document),
  failed: turn.document === null,
  tool_calls: toolCalls,
});
