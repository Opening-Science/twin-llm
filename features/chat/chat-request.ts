import { z } from "zod";

import { effortSchema } from "@/infrastructure/chat-effort";
import { chatImagesSchema } from "@/infrastructure/chat-images";
import { SKILL_NAME_PATTERN } from "@/infrastructure/skill-gate";
import { uiContextSchema } from "@/infrastructure/ui-context";

/**
 * Body of `POST /api/chat`: one model, one turn, the conversation so far.
 *
 * The browser sends one request per selected model, in parallel, so a model
 * that fails or hangs never takes the others down with it. The turn must
 * already exist (created by `startTurn`). Limits keep a single request to a
 * sane size: at most 100 messages of at most 32,000 characters each.
 *
 * `skill` names the skill the turn was sent with (`/sleep`). The server loads
 * it and enforces it; a name it does not offer is refused.
 *
 * `uiContext` is what the person had on screen as they asked (#47): a closed,
 * size-capped structure with no values (`infrastructure/ui-context.ts`).
 *
 * `effort` (#366) is one of five steps (`infrastructure/chat-effort.ts`); left
 * out, Balanced.
 *
 * A message may carry `images` (base64, `infrastructure/chat-images.ts`), and
 * the last one, the question being sent, may then have no words. The
 * shape is checked here; that only the last message carries them, how many,
 * their type by their first bytes and their size are checked before any
 * model is called (`checkChatImages`), so a refusal can say which.
 *
 * `changesAnswerId` ("Change model") names the turn's stored answer row to
 * move to `modelId` before it is answered (`features/chat/answer-model-change.ts`).
 */
const MAX_MESSAGES = 100;
const MAX_MESSAGE_CHARS = 32_000;
const MAX_MODEL_ID_CHARS = 200;

const conversationMessage = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().max(MAX_MESSAGE_CHARS),
  images: chatImagesSchema.optional(),
});

type ConversationMessage = Readonly<{
  role: "user" | "assistant";
  content: string;
  images?: readonly unknown[];
}>;

/**
 * Every message has words, except that the question being sent (the last
 * message, from the person) may be images only.
 */
export const messagesHaveWords = (messages: readonly ConversationMessage[]): boolean =>
  messages.every(
    (message, index) =>
      message.content !== "" ||
      (index === messages.length - 1 &&
        message.role === "user" &&
        (message.images?.length ?? 0) > 0),
  );

export const chatRequestSchema = z.object({
  modelId: z.string().min(1).max(MAX_MODEL_ID_CHARS),
  turnId: z.string().min(1),
  messages: z
    .array(conversationMessage)
    .min(1)
    .max(MAX_MESSAGES)
    .refine(messagesHaveWords),
  skill: z.string().regex(SKILL_NAME_PATTERN).optional(),
  uiContext: uiContextSchema.optional(),
  effort: effortSchema.optional(),
  changesAnswerId: z.string().min(1).max(MAX_MODEL_ID_CHARS).optional(),
});

export type ChatRequest = Readonly<z.infer<typeof chatRequestSchema>>;

/**
 * Body of `POST /api/chat/incognito`: one model and the conversation so far,
 * held only in the browser. There is no turn id because nothing was written
 * down. Closed (`strict`), so a stray field is refused rather than ignored, and
 * bounded like the saved request.
 */
export const incognitoChatRequestSchema = z
  .object({
    modelId: z.string().min(1).max(MAX_MODEL_ID_CHARS),
    messages: z
      .array(conversationMessage.strict())
      .min(1)
      .max(MAX_MESSAGES)
      .refine(messagesHaveWords),
    skill: z.string().regex(SKILL_NAME_PATTERN).optional(),
    effort: effortSchema.optional(),
  })
  .strict();

export type IncognitoChatRequest = Readonly<z.infer<typeof incognitoChatRequestSchema>>;

/**
 * Body of `POST /api/chat/stop` (#373): the answer to end, by its turn and
 * model, the key of its row. Closed, and it carries no text.
 */
export const stopRequestSchema = z
  .object({
    modelId: z.string().min(1).max(MAX_MODEL_ID_CHARS),
    turnId: z.string().min(1),
  })
  .strict();

export type StopRequest = Readonly<z.infer<typeof stopRequestSchema>>;

/** The prompt this request answers: its last user message, or "" if none. */
export const currentPrompt = (
  messages: readonly Readonly<{ role: "user" | "assistant"; content: string }>[],
): string => messages.findLast((message) => message.role === "user")?.content ?? "";
