import { describe, expect, test } from "bun:test";

import { isWebsiteOnlyPath } from "./website-only";

describe("the website's own parts (docs/mac-app.md)", () => {
  test("are the Lab and the Synthea generator, and what is under them", () => {
    const only = [
      "/lab",
      "/lab/",
      "/lab/jobs",
      "/synthea",
      "/synthea/docs",
      "/api/synthea/jobs/x",
    ];
    expect(only.filter((path) => !isWebsiteOnlyPath(path))).toEqual([]);
  });

  test("leave every other path alone", () => {
    const shared = [
      "/",
      "/labx",
      "/docs/lab",
      "/api/synthea-x",
      "/customize/data",
      "/t/x",
    ];
    expect(shared.filter(isWebsiteOnlyPath)).toEqual([]);
  });
});
