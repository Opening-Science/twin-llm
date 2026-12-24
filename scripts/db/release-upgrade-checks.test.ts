import { describe, expect, test } from "bun:test";

import { readProblems, upgradeProblems } from "./release-upgrade-checks";

const table = (rows: number) => ({ rows, plain: 0, digest: "d" });
const READ = { stored: 8, listed: 8, empty: 0, observations: 12, unreadable: [] };

describe("upgradeProblems", () => {
  test("the same rows after the upgrade, and new or empty tables, are fine", () => {
    expect(
      upgradeProblems(
        { a: table(3), b: table(0) },
        { a: { rows: 3, plain: 0, digest: "changed by a new column" }, c: table(0) },
      ),
    ).toEqual([]);
  });

  test("a lost table or a changed count is named", () => {
    expect(upgradeProblems({ a: table(3), b: table(2) }, { a: table(1) })).toEqual([
      "a: 3 row(s) before, 1 after",
      "b: gone after the upgrade",
    ]);
  });

  test("a release that stored nothing proves nothing", () => {
    expect(upgradeProblems({ a: table(0) }, { a: table(0) })).toEqual([
      "the release stored nothing to upgrade",
    ]);
  });
});

describe("readProblems", () => {
  test("everything listed and read is fine", () => {
    expect(readProblems(READ)).toEqual([]);
  });

  test("each way of failing to read is named", () => {
    expect(
      readProblems({
        stored: 8,
        listed: 7,
        empty: 1,
        observations: 0,
        unreadable: ["Turn"],
      }),
    ).toEqual([
      "Turn: the current client cannot read it",
      "the app lists 7 dataset(s) of 8 stored",
      "1 dataset(s) list no rows",
      "the app reads no observations",
    ]);
  });
});
