import { expect, test } from "bun:test";

import { recapLink } from "./recap-link";

test("a Recap address adds the period and card after the subject, never a second ?", () => {
  expect(recapLink("/digital-twin/recap", { period: "7d", card: "heart" })).toBe(
    "/digital-twin/recap?period=7d&card=heart",
  );
  expect(
    recapLink("/digital-twin/recap?subject=synthetic-b", { period: "7d", card: "heart" }),
  ).toBe("/digital-twin/recap?subject=synthetic-b&period=7d&card=heart");
  expect(recapLink("/digital-twin/recap?subject=synthetic-b", { period: "30d" })).toBe(
    "/digital-twin/recap?subject=synthetic-b&period=30d",
  );
});
