import { describe, expect, test } from "bun:test";

import { threadsCookie, threadsShownFromCookie } from "./threads-column";

describe("the threads column", () => {
  test("shows unless someone hid it", () => {
    expect(threadsShownFromCookie(undefined)).toBe(true);
    expect(threadsShownFromCookie("pinned")).toBe(true);
    expect(threadsShownFromCookie("tucked")).toBe(false);
    expect(threadsShownFromCookie("Tucked")).toBe(true);
  });

  test("its cookie keeps its name, holds one word and lasts a year", () => {
    expect(threadsCookie(true)).toBe(
      "twinllm-sidebar=pinned; Path=/; Max-Age=31536000; SameSite=Lax",
    );
    expect(threadsCookie(false)).toBe(
      "twinllm-sidebar=tucked; Path=/; Max-Age=31536000; SameSite=Lax",
    );
  });
});
