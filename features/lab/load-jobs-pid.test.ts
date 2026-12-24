import { expect, test } from "bun:test";

import { parsePid } from "./load-jobs";

test("a pid file is read only as a plain process id", () => {
  expect(parsePid("4242\n")).toBe(4242);
  expect(parsePid(" 17 ")).toBe(17);
  // Missing, empty, not a number, or a process no runner can be.
  for (const text of [null, "", "abc", "-5", "4.2", "0", "1", "12345678901", "42 43"]) {
    expect(parsePid(text)).toBeNull();
  }
});
