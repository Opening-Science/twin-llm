import { expect, test } from "bun:test";

import { replayClockClass } from "./replay-clock";

test("one day's clock is five characters wide and set in mono Bold", () => {
  const classes = replayClockClass(false, "text-foreground").split(" ");
  expect(classes).toContain("w-[5ch]");
  expect(classes).toContain("font-mono");
  expect(classes).toContain("font-bold");
  expect(classes).toContain("text-foreground");
});

test("several days' clock keeps mono Bold without the fixed width", () => {
  const classes = replayClockClass(true, "text-chart-1").split(" ");
  expect(classes).not.toContain("w-[5ch]");
  expect(classes).toContain("font-mono");
  expect(classes).toContain("text-chart-1");
});
