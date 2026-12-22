import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { countNewlines, parseTotal } from "./load-jobs";

let dir = "";
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "load-jobs-progress-"));
});
afterAll(async () => {
  await rm(dir, { recursive: true, force: true });
});

test("a total file is read only as a plain whole number above zero", () => {
  expect(parseTotal("650\n")).toBe(650);
  expect(parseTotal(" 3 ")).toBe(3);
  for (const text of [null, "", "0", "-4", "4.5", "abc", "1234567890", "6 50"]) {
    expect(parseTotal(text)).toBeNull();
  }
});

test("result lines are counted as newline bytes, whatever the lines hold", async () => {
  const path = join(dir, "results.jsonl");
  await writeFile(path, '{"a":1}\n{"b":"two\\nlines in a string"}\n{"c":"ünïcödé"}\n');
  expect(await countNewlines(path)).toBe(3);
  // A line still being written has no newline yet, so it is not counted.
  await writeFile(path, '{"a":1}\n{"b":');
  expect(await countNewlines(path)).toBe(1);
});

test("a missing or empty results file counts nothing", async () => {
  expect(await countNewlines(join(dir, "nothing-here.jsonl"))).toBe(0);
  const empty = join(dir, "empty.jsonl");
  await writeFile(empty, "");
  expect(await countNewlines(empty)).toBe(0);
});

test("a large results file is counted across read chunks", async () => {
  const path = join(dir, "big.jsonl");
  await writeFile(path, `${"x".repeat(200)}\n`.repeat(5_000));
  expect(await countNewlines(path)).toBe(5_000);
});
