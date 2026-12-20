import { describe, expect, test } from "bun:test";

import {
  encodeStarterEvent,
  nextStarterWait,
  parseStarterEvent,
  STARTER_WAIT_COPY,
  STARTER_WAIT_LIMIT_MS,
  STARTER_WAIT_START,
  stepState,
  takeLines,
} from "./starter-progress";
import { STARTER_TIMEOUT_MS } from "./starter-questions";

describe("starter events", () => {
  test("an event survives the line encoding", () => {
    const events = [
      { type: "step", step: "model" },
      { type: "reasoning", delta: "Sleep and HRV.\nThen baselines." },
      { type: "result", result: { questions: ["What is HRV?"], source: "model" } },
    ] as const;
    const { lines, rest } = takeLines(events.map(encodeStarterEvent).join(""));
    expect(rest).toBe("");
    expect(lines.map(parseStarterEvent)).toEqual([...events]);
  });

  test("a line cut between chunks waits for the rest", () => {
    const whole = encodeStarterEvent({ type: "step", step: "writing" });
    const first = takeLines(whole.slice(0, 10));
    expect(first.lines).toEqual([]);
    const second = takeLines(first.rest + whole.slice(10));
    expect(second.lines.map(parseStarterEvent)).toEqual([
      { type: "step", step: "writing" },
    ]);
  });

  test("anything else is dropped, and a result keeps only the server's fixed fields", () => {
    expect(parseStarterEvent("not json")).toBeNull();
    expect(parseStarterEvent('{"type":"step","step":"hacking"}')).toBeNull();
    expect(parseStarterEvent('{"type":"result","result":{"questions":[1]}}')).toBeNull();
    expect(
      parseStarterEvent(
        JSON.stringify({
          type: "result",
          result: {
            questions: ["What is HRV?"],
            source: "fallback",
            notice: { raw: "provider error" },
            timedOut: "yes",
            error: "401 key sk-live",
          },
        }),
      ),
    ).toEqual({
      type: "result",
      result: { questions: ["What is HRV?"], source: "fallback" },
    });
  });
});

describe("the wait the page shows", () => {
  test("steps only move forward, and reasoning means the model is writing", () => {
    const loading = nextStarterWait(STARTER_WAIT_START, { type: "step", step: "model" });
    expect(loading.step).toBe("model");
    expect(nextStarterWait(loading, { type: "step", step: "interest" }).step).toBe(
      "model",
    );
    const thinking = nextStarterWait(loading, { type: "reasoning", delta: "Sleep. " });
    const more = nextStarterWait(thinking, { type: "reasoning", delta: "HRV." });
    expect(more).toEqual({ step: "writing", reasoning: "Sleep. HRV." });
  });

  test("each step reads as done, now or next", () => {
    expect(stepState("interest", "model")).toBe("done");
    expect(stepState("model", "model")).toBe("now");
    expect(stepState("writing", "model")).toBe("next");
  });

  test("the page waits a little longer than the server gives the model", () => {
    expect(STARTER_WAIT_LIMIT_MS).toBeGreaterThan(STARTER_TIMEOUT_MS);
    expect(STARTER_WAIT_COPY.timedOut).toContain("40 seconds");
  });
});
