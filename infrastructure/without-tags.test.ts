import { describe, expect, test } from "bun:test";

import { withoutTags } from "./without-tags";

describe("withoutTags", () => {
  test("keeps the text and drops the tags", () => {
    expect(withoutTags('<p>Boundaries: <a href="x">geoBoundaries</a></p>')).toBe(
      "Boundaries: geoBoundaries",
    );
  });

  test("drops nested and repeated tags", () => {
    expect(withoutTags("a<<b>i>b<br/><br/>c")).toBe("ai>bc");
  });

  test("leaves text with no tags as it is, entities included", () => {
    expect(withoutTags("p &lt; 0.05")).toBe("p &lt; 0.05");
  });
});
