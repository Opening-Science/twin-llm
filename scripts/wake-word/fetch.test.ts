import { describe, expect, test } from "bun:test";

import { isHuggingFaceHost } from "./fetch";

describe("wake-word:fetch", () => {
  test("follows redirects to Hugging Face's own hosts only", () => {
    expect(isHuggingFaceHost("huggingface.co")).toBe(true);
    expect(isHuggingFaceHost("cdn-lfs.huggingface.co")).toBe(true);
    expect(isHuggingFaceHost("cas-bridge.xethub.hf.co")).toBe(true);
    expect(isHuggingFaceHost("huggingface.co.example.org")).toBe(false);
    expect(isHuggingFaceHost("evilhf.co")).toBe(false);
  });
});
