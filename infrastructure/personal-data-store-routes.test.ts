import { describe, expect, test } from "bun:test";

import { IMPORT_KINDS, isChatListedKind } from "@/packages/personal-data/types";

import { personalTable } from "./personal-columns";
import { CHAT_LISTED_KINDS, GENOME_TOOL_KINDS } from "./personal-data-store";

describe("GPX routes stay out of the chat", () => {
  test("the imported-data tools never list a GPX dataset", () => {
    expect(CHAT_LISTED_KINDS).not.toContain("gpx");
    expect(isChatListedKind("gpx")).toBe(false);
    // Every other non-genome kind is still listed.
    expect(CHAT_LISTED_KINDS).toEqual(
      IMPORT_KINDS.filter((kind) => kind !== "gpx" && kind !== "vcf"),
    );
  });

  test("the genome tool never names a GPX dataset back either", () => {
    expect(GENOME_TOOL_KINDS).not.toContain("gpx");
    expect(GENOME_TOOL_KINDS).toContain("vcf");
  });

  test("a route's points, distance and place in the file are sealed at rest", () => {
    expect(personalTable("personal_routes").sealed).toEqual([
      "distance_m",
      "points",
      "source_ref",
    ]);
  });
});
