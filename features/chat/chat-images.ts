import { createHash } from "node:crypto";

import type { ModelMessage } from "ai";

import {
  CHAT_IMAGES_REFUSED,
  type ChatImage,
  type ChatImageType,
  IMAGE_ONLY_INSTRUCTION,
  IMAGE_ONLY_NOT_SEEN_INSTRUCTION,
  IMAGE_TOO_LARGE_SENTENCE,
  IMAGE_TYPE_SENTENCE,
  IMAGES_NOT_LOCAL_SENTENCE,
  IMAGES_ONLY_NOW_SENTENCE,
  isChatImageType,
  MAX_CHAT_IMAGE_BYTES,
  MAX_CHAT_IMAGES,
  TOO_MANY_IMAGES_SENTENCE,
} from "@/infrastructure/chat-images";
import type { AppendInput } from "@/packages/audit/append";

/**
 * The server's half of images in a chat question (`infrastructure/chat-images.ts`
 * has the limits and sentences): the checks before any model is called, the
 * audit row, and the model messages with the images as parts.
 *
 * A request is refused, before anything else runs, when an image sits on any
 * message but the last, when there are more than four, when an image's first
 * bytes are not the PNG, JPEG or WebP it claims, when one decodes to more than
 * 5 MB, or when the chat model does not run on this machine. The bytes never
 * reach a log line, the audit chain or the database: the `chat.images` row
 * records the count, and its digested arguments the media types, sizes and a
 * SHA-256 of each image.
 */

export type ImageRefusal = Readonly<{ code: typeof CHAT_IMAGES_REFUSED; error: string }>;

const refusal = (error: string): ImageRefusal => ({ code: CHAT_IMAGES_REFUSED, error });

const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

/** The decoded bytes, or null when `data` is not plain base64. */
const decode = (data: string): Buffer | null =>
  data.length % 4 === 0 && BASE64.test(data) ? Buffer.from(data, "base64") : null;

const startsWith = (bytes: Buffer, prefix: readonly number[], at = 0): boolean =>
  prefix.every((byte, index) => bytes[at + index] === byte);

const ascii = (text: string): number[] => [...text].map((char) => char.charCodeAt(0));

/** The image type the bytes start like, or null for anything else. */
export const sniffImageType = (bytes: Buffer): ChatImageType | null => {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    return "image/png";
  }
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(bytes, ascii("RIFF")) && startsWith(bytes, ascii("WEBP"), 8)) {
    return "image/webp";
  }
  return null;
};

type RequestMessage = Readonly<{
  role: "user" | "assistant";
  content: string;
  images?: readonly Readonly<{ mediaType: string; data: string }>[];
}>;

/** One image as checked: its bytes are not kept past the request. */
export type CheckedImage = ChatImage & Readonly<{ bytes: number; sha256: string }>;

export type ImageCheck =
  | Readonly<{ ok: true; images: readonly CheckedImage[] }>
  | Readonly<{ ok: false; refusal: ImageRefusal }>;

/**
 * The question's images, checked, or the refusal. A request without images
 * passes with none, wherever the chat model runs.
 */
export const checkChatImages = (
  messages: readonly RequestMessage[],
  where: Readonly<{ chatIsLocal: boolean }>,
): ImageCheck => {
  const earlier = messages.slice(0, -1);
  if (earlier.some((message) => (message.images?.length ?? 0) > 0)) {
    return { ok: false, refusal: refusal(IMAGES_ONLY_NOW_SENTENCE) };
  }
  const last = messages.at(-1);
  const sent = last?.images ?? [];
  if (sent.length === 0) return { ok: true, images: [] };
  if (last?.role !== "user") {
    return { ok: false, refusal: refusal(IMAGES_ONLY_NOW_SENTENCE) };
  }
  if (sent.length > MAX_CHAT_IMAGES) {
    return { ok: false, refusal: refusal(TOO_MANY_IMAGES_SENTENCE) };
  }
  if (!where.chatIsLocal) {
    return { ok: false, refusal: refusal(IMAGES_NOT_LOCAL_SENTENCE) };
  }
  const checked: CheckedImage[] = [];
  for (const image of sent) {
    const bytes = decode(image.data);
    if (bytes === null || !isChatImageType(image.mediaType)) {
      return { ok: false, refusal: refusal(IMAGE_TYPE_SENTENCE) };
    }
    if (bytes.length > MAX_CHAT_IMAGE_BYTES) {
      return { ok: false, refusal: refusal(IMAGE_TOO_LARGE_SENTENCE) };
    }
    if (sniffImageType(bytes) !== image.mediaType) {
      return { ok: false, refusal: refusal(IMAGE_TYPE_SENTENCE) };
    }
    checked.push({
      mediaType: image.mediaType,
      data: image.data,
      bytes: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
    });
  }
  return { ok: true, images: checked };
};

export const CHAT_IMAGES_AUDIT_TOOL = "chat.images";

/**
 * The audit row written before a model that can see is sent a question's
 * images: how many (`rowCount`), and in its digested arguments each one's
 * media type, size in bytes and SHA-256. Never the bytes.
 */
export const chatImagesEvent = (
  images: readonly CheckedImage[],
  call: Readonly<{ actor: string; sessionId: string; modelId: string }>,
): AppendInput => ({
  actor: call.actor,
  sessionId: call.sessionId,
  subjectRef: null,
  tool: CHAT_IMAGES_AUDIT_TOOL,
  args: {
    modelId: call.modelId,
    images: images.map((image) => ({
      mediaType: image.mediaType,
      bytes: image.bytes,
      sha256: image.sha256,
    })),
  },
  result: { sent: images.length },
  rowCount: images.length,
});

/**
 * The messages `streamText` gets: text only, except that the last message,
 * when `images` are given, carries them as file parts (base64, image media
 * type) after its text; the Ollama provider sends those as its `images`. Any
 * `images` field a message came with is dropped here, so a model that cannot
 * see gets the words only. A last question with no words (images only, the
 * one message the request schema lets be empty) gets `IMAGE_ONLY_INSTRUCTION`
 * when its images are sent, else `IMAGE_ONLY_NOT_SEEN_INSTRUCTION`.
 */
export const modelMessagesOf = (
  messages: readonly RequestMessage[],
  images: readonly ChatImage[] = [],
): ModelMessage[] =>
  messages.map((message, index): ModelMessage => {
    const last = index === messages.length - 1;
    if (message.role === "assistant") {
      return { role: "assistant", content: message.content };
    }
    // A question of images only gets a fixed instruction in place of its words.
    const imageOnly =
      last &&
      message.content.trim() === "" &&
      ((message.images?.length ?? 0) > 0 || images.length > 0);
    if (!last || images.length === 0) {
      return {
        role: "user",
        content: imageOnly ? IMAGE_ONLY_NOT_SEEN_INSTRUCTION : message.content,
      };
    }
    return {
      role: "user",
      content: [
        { type: "text", text: imageOnly ? IMAGE_ONLY_INSTRUCTION : message.content },
        // AI SDK 7: an image is a file part with an image media type.
        ...images.map((image) => ({
          type: "file" as const,
          data: image.data,
          mediaType: image.mediaType,
        })),
      ],
    };
  });
