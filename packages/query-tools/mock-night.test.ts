import { describe, expect, test } from "bun:test";

import { mockNight } from "./mock-night";

describe("mockNight", () => {
  const night = mockNight();

  test("keeps every span, in order, end to end from bedtime to wake", () => {
    expect(night.spans).toHaveLength(12);
    night.spans.forEach((span, index) => {
      expect(span.end).toBeGreaterThan(span.start);
      expect(span.start).toBe(index === 0 ? 0 : night.spans[index - 1]!.end);
    });
    // 23:10 to 06:30 is 440 minutes.
    expect(night.spans.at(-1)?.end).toBe(440);
  });

  test("scores no part past its maximum", () => {
    for (const part of night.score.parts) {
      expect(part.value).toBeLessThanOrEqual(part.max);
    }
  });
});
