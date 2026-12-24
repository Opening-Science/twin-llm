import { describe, expect, test } from "bun:test";

import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { SkillForm } from "./skill-form";
import type { UserSkillRow } from "./user-skill";

const SKILL: UserSkillRow = {
  id: "ckskill1",
  name: "sleep-notes",
  description: "Notes on sleep.",
  instructions: "Read the sleep readings and say what changed.",
  sources: [],
  tools: [],
  providers: [],
  views: [],
};

const saveButton = (html: string) =>
  html.match(/<button type="submit"[^>]*>(?:Save changes|Saving…)<\/button>/)?.[0] ?? "";

describe("your own skill's page while its delete can be undone", () => {
  test("Save during Undo is locked, so a save can't close the page and finish the delete", () => {
    const locked = renderToStaticMarkup(
      createElement(SkillForm, { skill: SKILL, locked: true }),
    );
    expect(saveButton(locked)).toContain('disabled=""');
    const open = renderToStaticMarkup(createElement(SkillForm, { skill: SKILL }));
    expect(saveButton(open)).not.toContain('disabled=""');
  });
});
