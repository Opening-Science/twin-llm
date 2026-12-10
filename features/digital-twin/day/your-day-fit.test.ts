import { expect, test } from "bun:test";

import { availableRowHeight } from "./your-day-fit";

test("measures the space the screen leaves for the charts", () => {
  expect(availableRowHeight({ viewport: 871, above: 210, below: 280 })).toBe(381);
  expect(availableRowHeight({ viewport: 821, above: 210, below: 280.5 })).toBe(330);
});

test("reports short windows without imposing a minimum that CSS might disagree with", () => {
  expect(availableRowHeight({ viewport: 480, above: 210, below: 280 })).toBe(0);
  expect(availableRowHeight({ viewport: 750, above: 210, below: 280 })).toBe(260);
});
