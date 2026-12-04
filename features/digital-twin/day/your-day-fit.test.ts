import { expect, test } from "bun:test";

import { fitRowHeight, MIN_ROW_PX } from "./your-day-fit";

test("the row takes what the screen leaves above and below it", () => {
  expect(fitRowHeight({ viewport: 871, above: 210, below: 280 })).toBe(381);
  expect(fitRowHeight({ viewport: 691, above: 210, below: 280.5 })).toBe(200);
});

test("on a very short screen the row keeps a usable height and the page scrolls", () => {
  expect(fitRowHeight({ viewport: 500, above: 210, below: 280 })).toBe(MIN_ROW_PX);
});
