import { describe, expect, test } from "bun:test";

import {
  ALL_KNOWLEDGE_SOURCES,
  KNOWLEDGE_SOURCE_GROUPS,
} from "@/infrastructure/knowledge-sources";

import { usableSourceGroups } from "./usable-sources";

describe("the sources step lists only what this machine can use", () => {
  test("with everything usable, every group and source is listed", () => {
    const { groups, hidden } = usableSourceGroups(() => true);
    expect(groups.map((group) => group.id)).toEqual(
      KNOWLEDGE_SOURCE_GROUPS.map((group) => group.id),
    );
    expect(hidden).toBe(0);
  });

  test("an unusable source is left out and counted; a group with none is left out", () => {
    const [first, second] = KNOWLEDGE_SOURCE_GROUPS;
    const keep = new Set(second!.sources.slice(0, 1).map((source) => source.id));
    const { groups, hidden } = usableSourceGroups((id) => keep.has(id));
    expect(groups.map((group) => group.id)).toEqual([second!.id]);
    expect(groups[0]!.sources.map((source) => source.id)).toEqual([...keep]);
    expect(groups.some((group) => group.id === first!.id)).toBe(false);
    expect(hidden).toBe(ALL_KNOWLEDGE_SOURCES.length - 1);
  });

  test("with nothing usable, nothing is listed", () => {
    expect(usableSourceGroups(() => false).groups).toEqual([]);
  });
});
