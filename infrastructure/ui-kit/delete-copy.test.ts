import { describe, expect, test } from "bun:test";

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { deleteCopy, deleteLocksSave, deleteView } from "./delete-copy";
import { createSoftDelete, type SoftDeletePhase } from "./soft-delete";

const ROOT = join(import.meta.dir, "..", "..");

describe("deleting a note or skill with five seconds of Undo", () => {
  test("the words: Undo first, the result only once confirmed", () => {
    expect(deleteCopy("note")).toEqual({
      label: "Delete note",
      pending: "This note will be deleted.",
      done: "Note deleted.",
      failed: "This note could not be deleted. Try again.",
    });
    expect(deleteCopy("skill").done).toBe("Skill deleted.");
  });

  test("the item stays in view until the server has confirmed", () => {
    const views = (["shown", "pending", "deleting", "failed"] as const).map(deleteView);
    expect(views).toEqual(["item", "item", "deleting", "item"]);
    expect(deleteView("deleted")).toBe("deleted");
  });

  test("nothing is sent before the window ends, and nothing after Undo", async () => {
    const seen: SoftDeletePhase[] = [];
    const item = createSoftDelete((phase) => seen.push(phase));
    let calls = 0;
    const commit = async () => {
      calls += 1;
      return null;
    };
    item.act();
    expect(calls).toBe(0);
    item.undo();
    item.expire(commit);
    expect(calls).toBe(0);
    expect(deleteView(item.phase())).toBe("item");
    item.act();
    item.expire(commit);
    item.undo();
    await Promise.resolve();
    await Promise.resolve();
    expect(calls).toBe(1);
    expect(item.phase()).toBe("deleted");
  });

  test("a failed delete keeps the item, with the reason", async () => {
    const item = createSoftDelete(() => undefined);
    item.act();
    item.expire(async () => deleteCopy("note").failed);
    await Promise.resolve();
    await Promise.resolve();
    expect(deleteView(item.phase())).toBe("item");
  });

  test("notes and skills use the Undo button, not an instant form delete", () => {
    const note = readFileSync(join(ROOT, "features/memory/note-editor.tsx"), "utf8");
    const skill = readFileSync(
      join(ROOT, "features/skills/own-skill-editor.tsx"),
      "utf8",
    );
    for (const source of [note, skill]) {
      expect(source).toContain("<UndoButton");
      expect(source).toContain("useSoftDelete(");
    }
    expect(note).not.toContain("formAction={removeNote}");
  });

  test("Save during Undo: from the press until the end, saving waits", () => {
    const item = createSoftDelete(() => undefined);
    expect(deleteLocksSave(item.phase())).toBe(false);
    item.act();
    expect(deleteLocksSave(item.phase())).toBe(true);
    item.undo();
    expect(deleteLocksSave(item.phase())).toBe(false);
    expect(deleteLocksSave("deleting")).toBe(true);
    expect(deleteLocksSave("failed")).toBe(false);
  });
});
