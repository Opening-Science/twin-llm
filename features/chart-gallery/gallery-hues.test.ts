import { describe, expect, test } from "bun:test";

import { CATEGORY_TOKEN } from "@/infrastructure/charts/category-token";

import { HUES } from "./gallery-screen";

// The colour check on /lab/design prints each hue's token name beside its
// colour. The name has to be the one the category really draws in.
describe("gallery colour check", () => {
  test.each(HUES.map((hue) => [hue.category, hue.token] as const))(
    "%s is labelled with its own token (%s)",
    (category, token) => {
      expect(token.split(" ")[0]).toBe(CATEGORY_TOKEN[category]);
    },
  );
});
