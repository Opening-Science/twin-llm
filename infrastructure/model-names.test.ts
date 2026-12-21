import { describe, expect, test } from "bun:test";

import { displayModelName, friendlyModelName, huggingFaceModelName } from "./model-names";

describe("friendlyModelName", () => {
  test("our three fine-tunes", () => {
    expect(
      ["twinllm-qwen3-4b-base", "twinllm-qwen3-4b-pilot", "twinllm-qwen3-4b-pilot1"].map(
        friendlyModelName,
      ),
    ).toEqual(["TwinLLM 4B (base)", "TwinLLM 4B (pilot)", "TwinLLM 4B (pilot 1)"]);
  });

  test("the generic twinllm-<base>-<tag> rule", () => {
    expect(friendlyModelName("twinllm-llama3.2-0.6b-sft2")).toBe("TwinLLM 0.6B (sft 2)");
    expect(friendlyModelName("twinllm-qwen3-14b-dpo_round2")).toBe(
      "TwinLLM 14B (dpo round 2)",
    );
    expect(friendlyModelName("twinllm-mistral-pilot")).toBe("TwinLLM mistral (pilot)");
  });

  test("an Ollama tag other than latest joins the tag; a path is read by its last part", () => {
    expect(friendlyModelName("twinllm-qwen3-4b-pilot:latest")).toBe("TwinLLM 4B (pilot)");
    expect(friendlyModelName("twinllm-qwen3-4b-pilot:q8_0")).toBe(
      "TwinLLM 4B (pilot, q8_0)",
    );
    expect(friendlyModelName("opensci/twinllm-qwen3-4b-base")).toBe("TwinLLM 4B (base)");
  });

  test("any other id keeps its own name", () => {
    expect(
      [
        "qwen3:4b",
        "twinllm",
        "twinllm-",
        "twinllm-qwen3",
        "twinllm--base",
        "my-twinllm-a-b",
      ].map(friendlyModelName),
    ).toEqual([null, null, null, null, null, null]);
    expect(displayModelName("qwen3:8b")).toBe("qwen3:8b");
    expect(displayModelName("twinllm-qwen3-4b-base")).toBe("TwinLLM 4B (base)");
  });
});

describe("huggingFaceModelName", () => {
  test("a Hugging Face GGUF reads as its repository and quantisation", () => {
    expect(
      [
        "hf.co/unsloth/Apertus-8B-Instruct-2509-GGUF:Q4_K_M",
        "hf.co/mradermacher/Meditron3-8B-i1-GGUF:i1-Q4_K_M",
        "hf.co/unsloth/Inkling-2-Mini-GGUF:UD-Q4_K_M",
        "hf.co/baichuan-inc/Baichuan-M2-32B-Q4_K_M-GGUF:latest",
      ].map(displayModelName),
    ).toEqual([
      "Apertus-8B-Instruct-2509 (Q4_K_M)",
      "Meditron3-8B (Q4_K_M)",
      "Inkling-2-Mini (Q4_K_M)",
      "Baichuan-M2-32B-Q4_K_M",
    ]);
  });

  test("any other id gets null", () => {
    expect(
      ["qwen3:8b", "hf.co/org/model:Q4", "hf.co/-GGUF"].map(huggingFaceModelName),
    ).toEqual([null, null, null]);
  });
});
