import { createHash } from "node:crypto";

import { describe, expect, test } from "bun:test";

import { generateText } from "ai";

import {
  CHAT_IMAGES_REFUSED,
  IMAGE_ONLY_INSTRUCTION,
  IMAGE_ONLY_NOT_SEEN_INSTRUCTION,
  IMAGE_TOO_LARGE_SENTENCE,
  IMAGE_TYPE_SENTENCE,
  IMAGES_NOT_LOCAL_SENTENCE,
  IMAGES_ONLY_NOW_SENTENCE,
  MAX_CHAT_IMAGE_BYTES,
  TOO_MANY_IMAGES_SENTENCE,
} from "@/infrastructure/chat-images";

import {
  CHAT_IMAGES_AUDIT_TOOL,
  chatImagesEvent,
  checkChatImages,
  modelMessagesOf,
  sniffImageType,
} from "./chat-images";
import { chatRequestSchema, incognitoChatRequestSchema } from "./chat-request";
import { ollamaChatModel } from "./ollama-chat-model";

/**
 * Images in a chat question: the request shape, the server's checks, the
 * audit row and the messages a model gets. Made-up bytes only: each "image"
 * is a file signature followed by zeros.
 */

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(24),
]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(24)]);
const WEBP = Buffer.concat([
  Buffer.from("RIFF"),
  Buffer.from([0x10, 0, 0, 0]),
  Buffer.from("WEBP"),
  Buffer.alloc(16),
]);
const GIF = Buffer.concat([Buffer.from("GIF89a"), Buffer.alloc(24)]);

const image = (bytes: Buffer, mediaType: string) => ({
  mediaType,
  data: bytes.toString("base64"),
});

const LOCAL = { chatIsLocal: true };
const question = (images: readonly ReturnType<typeof image>[]) => [
  { role: "user" as const, content: "What does this show?", images },
];

const refusalOf = (check: ReturnType<typeof checkChatImages>): string | null =>
  check.ok ? null : check.refusal.error;

describe("the request shape", () => {
  const body = (messages: unknown) => ({ modelId: "m", turnId: "t", messages });

  test("a message may carry images; the incognito body takes them too", () => {
    const messages = question([image(PNG, "image/png")]);
    expect(chatRequestSchema.safeParse(body(messages)).success).toBe(true);
    expect(incognitoChatRequestSchema.safeParse({ modelId: "m", messages }).success).toBe(
      true,
    );
  });

  test("a stray field on an image is not accepted", () => {
    const messages = [
      {
        role: "user",
        content: "Hi",
        images: [{ ...image(PNG, "image/png"), name: "scan.png" }],
      },
    ];
    expect(chatRequestSchema.safeParse(body(messages)).success).toBe(false);
  });

  test("a wrong type or a fifth image still parses, so the refusal can say which", () => {
    const five = Array.from({ length: 5 }, () => image(PNG, "image/png"));
    expect(chatRequestSchema.safeParse(body(question(five))).success).toBe(true);
    expect(
      chatRequestSchema.safeParse(body(question([image(GIF, "image/gif")]))).success,
    ).toBe(true);
  });
});

describe("checkChatImages", () => {
  test("a request without images passes with none, wherever the model runs", () => {
    const check = checkChatImages([{ role: "user", content: "Hi" }], {
      chatIsLocal: false,
    });
    expect(check).toEqual({ ok: true, images: [] });
  });

  test("PNG, JPEG and WebP pass with their size and SHA-256", () => {
    const check = checkChatImages(
      question([
        image(PNG, "image/png"),
        image(JPEG, "image/jpeg"),
        image(WEBP, "image/webp"),
      ]),
      LOCAL,
    );
    expect(check.ok).toBe(true);
    if (!check.ok) return;
    expect(check.images.map((each) => [each.mediaType, each.bytes, each.sha256])).toEqual(
      [
        ["image/png", PNG.length, createHash("sha256").update(PNG).digest("hex")],
        ["image/jpeg", JPEG.length, createHash("sha256").update(JPEG).digest("hex")],
        ["image/webp", WEBP.length, createHash("sha256").update(WEBP).digest("hex")],
      ],
    );
  });

  test("the type is read from the first bytes, not taken from the label", () => {
    expect(sniffImageType(GIF)).toBeNull();
    expect(refusalOf(checkChatImages(question([image(GIF, "image/gif")]), LOCAL))).toBe(
      IMAGE_TYPE_SENTENCE,
    );
    // A GIF labelled as a PNG, and a JPEG labelled as a WebP.
    expect(refusalOf(checkChatImages(question([image(GIF, "image/png")]), LOCAL))).toBe(
      IMAGE_TYPE_SENTENCE,
    );
    expect(refusalOf(checkChatImages(question([image(JPEG, "image/webp")]), LOCAL))).toBe(
      IMAGE_TYPE_SENTENCE,
    );
    expect(
      refusalOf(
        checkChatImages(
          question([{ mediaType: "image/png", data: "not base64!" }]),
          LOCAL,
        ),
      ),
    ).toBe(IMAGE_TYPE_SENTENCE);
  });

  test("at most four images", () => {
    const four = Array.from({ length: 4 }, () => image(PNG, "image/png"));
    expect(checkChatImages(question(four), LOCAL).ok).toBe(true);
    expect(
      refusalOf(checkChatImages(question([...four, image(PNG, "image/png")]), LOCAL)),
    ).toBe(TOO_MANY_IMAGES_SENTENCE);
  });

  test("at most 5 MB each, decoded", () => {
    const fits = Buffer.concat([JPEG, Buffer.alloc(MAX_CHAT_IMAGE_BYTES - JPEG.length)]);
    const over = Buffer.concat([fits, Buffer.alloc(1)]);
    expect(checkChatImages(question([image(fits, "image/jpeg")]), LOCAL).ok).toBe(true);
    expect(refusalOf(checkChatImages(question([image(over, "image/jpeg")]), LOCAL))).toBe(
      IMAGE_TOO_LARGE_SENTENCE,
    );
  });

  test("only the last message, a question, may carry images", () => {
    const earlier = [
      { role: "user" as const, content: "First", images: [image(PNG, "image/png")] },
      { role: "assistant" as const, content: "Answer" },
      { role: "user" as const, content: "Second" },
    ];
    expect(refusalOf(checkChatImages(earlier, LOCAL))).toBe(IMAGES_ONLY_NOW_SENTENCE);
    const onAnswer = [
      { role: "user" as const, content: "First" },
      {
        role: "assistant" as const,
        content: "Answer",
        images: [image(PNG, "image/png")],
      },
    ];
    expect(refusalOf(checkChatImages(onAnswer, LOCAL))).toBe(IMAGES_ONLY_NOW_SENTENCE);
  });

  test("images go only to a model on this machine", () => {
    const check = checkChatImages(question([image(PNG, "image/png")]), {
      chatIsLocal: false,
    });
    expect(check).toEqual({
      ok: false,
      refusal: { code: CHAT_IMAGES_REFUSED, error: IMAGES_NOT_LOCAL_SENTENCE },
    });
  });
});

describe("the audit row", () => {
  test("records count, types, sizes and hashes, never the bytes", () => {
    const check = checkChatImages(
      question([image(PNG, "image/png"), image(JPEG, "image/jpeg")]),
      LOCAL,
    );
    if (!check.ok) throw new Error("expected the images to pass");
    const event = chatImagesEvent(check.images, {
      actor: "synthetic-actor",
      sessionId: "turn-1",
      modelId: "medgemma2:26b",
    });
    expect(event).toEqual({
      actor: "synthetic-actor",
      sessionId: "turn-1",
      subjectRef: null,
      tool: CHAT_IMAGES_AUDIT_TOOL,
      args: {
        modelId: "medgemma2:26b",
        images: [
          {
            mediaType: "image/png",
            bytes: PNG.length,
            sha256: createHash("sha256").update(PNG).digest("hex"),
          },
          {
            mediaType: "image/jpeg",
            bytes: JPEG.length,
            sha256: createHash("sha256").update(JPEG).digest("hex"),
          },
        ],
      },
      result: { sent: 2 },
      rowCount: 2,
    });
    const written = JSON.stringify(event);
    expect(written).not.toContain(PNG.toString("base64"));
    expect(written).not.toContain(JPEG.toString("base64"));
  });
});

describe("the messages a model gets", () => {
  const messages = [
    { role: "user" as const, content: "First", images: [image(PNG, "image/png")] },
    { role: "assistant" as const, content: "Answer" },
    { role: "user" as const, content: "What does this show?", images: [] },
  ];
  const sent = [{ mediaType: "image/jpeg" as const, data: JPEG.toString("base64") }];

  test("a model that can see gets the last question as text and image file parts", () => {
    expect(modelMessagesOf(messages, sent)).toEqual([
      { role: "user", content: "First" },
      { role: "assistant", content: "Answer" },
      {
        role: "user",
        content: [
          { type: "text", text: "What does this show?" },
          { type: "file", data: JPEG.toString("base64"), mediaType: "image/jpeg" },
        ],
      },
    ]);
  });

  test("any other model gets the words only, whatever the messages carry", () => {
    expect(modelMessagesOf(messages)).toEqual([
      { role: "user", content: "First" },
      { role: "assistant", content: "Answer" },
      { role: "user", content: "What does this show?" },
    ]);
  });

  test("the image reaches Ollama's /api/chat as a base64 image on the question", async () => {
    const bodies: unknown[] = [];
    const fetchFn: typeof fetch = Object.assign(
      async (_input: RequestInfo | URL, init?: RequestInit) => {
        bodies.push(JSON.parse(typeof init?.body === "string" ? init.body : "null"));
        return new Response(
          JSON.stringify({
            model: "medgemma2:26b",
            created_at: "2026-12-20T00:00:00Z",
            message: { role: "assistant", content: "A synthetic picture." },
            done: true,
            done_reason: "stop",
            prompt_eval_count: 1,
            eval_count: 1,
          }),
          { headers: { "content-type": "application/json" } },
        );
      },
      { preconnect: fetch.preconnect },
    );
    await generateText({
      model: ollamaChatModel("medgemma2:26b", {
        baseUrl: "http://127.0.0.1:11434/v1",
        numCtx: 16_384,
        fetch: fetchFn,
      }),
      messages: modelMessagesOf(messages, sent),
    });
    expect(bodies[0]).toMatchObject({
      messages: [
        { role: "user", content: "First" },
        { role: "assistant", content: "Answer" },
        {
          role: "user",
          content: "What does this show?",
          images: [JPEG.toString("base64")],
        },
      ],
    });
    // The earlier question's image is not sent again.
    expect(JSON.stringify(bodies[0])).not.toContain(PNG.toString("base64"));
  });
});

describe("a question of images only", () => {
  const ONLY = [
    {
      role: "user" as const,
      content: "",
      images: [{ mediaType: "image/jpeg", data: JPEG.toString("base64") }],
    },
  ];
  const body = (messages: unknown) => ({ modelId: "m", turnId: "t", messages });

  test("the request may have no words on the last question, only with images", () => {
    expect(chatRequestSchema.safeParse(body(ONLY)).success).toBe(true);
    expect(
      incognitoChatRequestSchema.safeParse({ modelId: "m", messages: ONLY }).success,
    ).toBe(true);
    expect(
      chatRequestSchema.safeParse(body([{ role: "user", content: "" }])).success,
    ).toBe(false);
    expect(
      chatRequestSchema.safeParse(
        body([
          ...ONLY,
          { role: "assistant", content: "Answer" },
          { role: "user", content: "Next" },
        ]),
      ).success,
    ).toBe(false);
    expect(
      chatRequestSchema.safeParse(
        body([{ role: "assistant", content: "", images: ONLY[0]?.images }]),
      ).success,
    ).toBe(false);
  });

  test("a picture with no question asks what it shows, not about health", () => {
    expect(IMAGE_ONLY_INSTRUCTION).toBe(
      "(Image only, no question typed. Say what the image shows. Don't judge health or give advice.)",
    );
    expect(IMAGE_ONLY_INSTRUCTION).not.toMatch(/my health|may matter/i);
  });

  test("a model that can see gets the fixed instruction with the image", () => {
    const sent = [{ mediaType: "image/jpeg" as const, data: JPEG.toString("base64") }];
    expect(modelMessagesOf(ONLY, sent)).toEqual([
      {
        role: "user",
        content: [
          { type: "text", text: IMAGE_ONLY_INSTRUCTION },
          { type: "file", data: JPEG.toString("base64"), mediaType: "image/jpeg" },
        ],
      },
    ]);
  });

  test("a model that cannot see is told it was not sent the image", () => {
    expect(modelMessagesOf(ONLY)).toEqual([
      { role: "user", content: IMAGE_ONLY_NOT_SEEN_INSTRUCTION },
    ]);
  });
});
