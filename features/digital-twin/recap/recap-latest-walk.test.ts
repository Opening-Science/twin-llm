import { describe, expect, test } from "bun:test";

import { RECAP_COPY } from "./recap-copy";

const NBSP = "\u00a0";

describe("the latest walk's line on Where you moved", () => {
  test("keeps each number with its unit, so a line never breaks between them", () => {
    expect(RECAP_COPY.latestWalk("3.4", "38 min")).toBe(
      `Latest walk: 3.4${NBSP}km · 38${NBSP}min`,
    );
    expect(RECAP_COPY.latestWalk("6.2", "1 h 12 min")).toBe(
      `Latest walk: 6.2${NBSP}km · 1${NBSP}h${NBSP}12${NBSP}min`,
    );
  });

  test("without a time, only the distance", () => {
    expect(RECAP_COPY.latestWalk("2.0", null)).toBe(`Latest walk: 2.0${NBSP}km`);
  });
});
