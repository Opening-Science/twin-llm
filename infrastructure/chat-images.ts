import { z } from "zod";

/**
 * Images attached to a chat question: the limits, the request shape and the
 * fixed sentences, shared by the prompt bar and the chat routes. Pure and
 * browser-safe; the server's checks of the bytes are in
 * `features/chat/chat-images.ts`.
 *
 * Images can be personal data. Only the question being sent may carry them,
 * only a chat model on this machine gets them, and only one that lists the
 * `vision` capability (`modelCanSee`). Nothing keeps their bytes: a saved
 * thread stores how many there were, and later turns send a placeholder line
 * in their place.
 */

export const CHAT_IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;

export type ChatImageType = (typeof CHAT_IMAGE_TYPES)[number];

/** At most this many images go with one question. */
export const MAX_CHAT_IMAGES = 4;

/** A picked file larger than this is refused before it is read (20 MB). */
export const MAX_PICKED_IMAGE_BYTES = 20 * 1024 * 1024;

/** The server refuses an image larger than this once decoded (5 MB). */
export const MAX_CHAT_IMAGE_BYTES = 5 * 1024 * 1024;

/** The browser scales an image down to at most this many pixels on its long side. */
export const MAX_IMAGE_EDGE = 1568;

/** The JPEG quality the browser re-encodes at. */
export const IMAGE_JPEG_QUALITY = 0.85;

/** Base64 characters of the largest image the server accepts. */
export const MAX_CHAT_IMAGE_BASE64 = Math.ceil(MAX_CHAT_IMAGE_BYTES / 3) * 4;

/** One image as the request carries it: its media type and its bytes in base64. */
export type ChatImage = Readonly<{ mediaType: ChatImageType; data: string }>;

/**
 * The request shape, loose on purpose: a wrong type, too many images or an
 * image too large still parse, so the server can refuse them with a sentence
 * that says which (`checkChatImages`) rather than "didn't look right". The
 * bounds here only stop a body far beyond anything the browser sends.
 */
export const chatImageSchema = z
  .object({
    mediaType: z.string().min(1).max(100),
    data: z
      .string()
      .min(1)
      .max(MAX_CHAT_IMAGE_BASE64 * 2),
  })
  .strict();

export const chatImagesSchema = z.array(chatImageSchema).max(MAX_CHAT_IMAGES * 2);

export const isChatImageType = (value: string): value is ChatImageType =>
  (CHAT_IMAGE_TYPES as readonly string[]).includes(value);

/** Refusal code for images the chat will not send; its sentence says why. */
export const CHAT_IMAGES_REFUSED = "CHAT_IMAGES_REFUSED" as const;

export const IMAGES_NOT_LOCAL_SENTENCE =
  "Images can only go to a model running on this computer, so this model was not asked.";
export const TOO_MANY_IMAGES_SENTENCE = `You can attach up to ${String(MAX_CHAT_IMAGES)} images to one question.`;
export const IMAGE_TYPE_SENTENCE = "Only PNG, JPEG and WebP images can be sent.";
export const IMAGE_TOO_LARGE_SENTENCE =
  "One of the images is too large to send. Try a smaller one.";
export const IMAGES_ONLY_NOW_SENTENCE =
  "Images can only go with the question you are sending now.";

/** Every sentence a `CHAT_IMAGES_REFUSED` may carry; the browser shows no other. */
export const CHAT_IMAGE_SENTENCES: readonly string[] = [
  IMAGES_NOT_LOCAL_SENTENCE,
  TOO_MANY_IMAGES_SENTENCE,
  IMAGE_TYPE_SENTENCE,
  IMAGE_TOO_LARGE_SENTENCE,
  IMAGES_ONLY_NOW_SENTENCE,
];

/** The muted note in a column whose model got the words only. */
export const IMAGES_NOT_SEEN_NOTE =
  "This model can't see images, so it got your words only.";

/** What a saved turn shows where its images were: "1 image, not kept". */
export const imagesNotKeptLabel = (count: number): string =>
  count === 1 ? "1 image, not kept" : `${String(count)} images, not kept`;

/** The line an earlier turn's images become in the history a model is sent. */
export const imagePlaceholderLine = (count: number): string =>
  count === 1
    ? "[An image was shared here and is not kept.]"
    : `[${String(count)} images were shared here and are not kept.]`;

/**
 * What a model that can see is sent in place of a question when the person
 * attached images and typed nothing. It asks only what the picture shows: a
 * picture with no question is not a request to judge someone's health.
 */
export const IMAGE_ONLY_INSTRUCTION =
  "(Image only, no question typed. Say what the image shows. Don't judge health or give advice.)";

/**
 * What a model that cannot see is sent when the question was images only:
 * it was given no image, so it is asked to say so rather than guess.
 */
export const IMAGE_ONLY_NOT_SEEN_INSTRUCTION =
  "(I shared an image with no question typed, but you were not sent it because you can't see images. Say so briefly.)";

/** The thread title a question with images and no words gives a new thread. */
export const imageOnlyTitle = (count: number): string =>
  count === 1 ? "Question about an image" : "Question about images";
