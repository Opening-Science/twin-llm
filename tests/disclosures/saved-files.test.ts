import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

/**
 * Files the browser saves or shares (docs/privacy-design.md 2.5). Each place
 * is listed with where its ledger entry is written, or why it has none, so a
 * new way to save personal data is a decision, not an accident.
 */

const SAVERS: Readonly<Record<string, string>> = {
  "features/app-shell/export-notice.tsx":
    "a thread export: the route writes the export-file entry before it answers with the file",
  "features/digital-twin/recap/recap-save.ts":
    "a Twin Recap picture: savePicture writes the recap-picture entry first",
  "features/digital-twin/recap/recap-story.tsx":
    "a Twin Recap picture: createPictureShare writes the recap-picture entry first",
  "features/lab/download-button.tsx":
    "no entry: the Lab's evaluation tables and simulations, no personal record",
  "features/lab/second-rater.tsx":
    "no entry: a rater's own ratings of evaluation answers, no personal record",
  "features/synthea/synthea-generator.tsx": "no entry: generated synthetic patients",
};

const ROOT = join(import.meta.dir, "../..");
/** A link made in code, a `download` attribute, the share sheet or a save dialog. */
const SAVES =
  /createElement\("a"\)|\.download\s*=[^=]|<(?:a|Link)\b[^>]*\sdownload(?=[\s=>])|^\s+download(?:=.*)?$|navigator\.share\(|showSaveFilePicker\(/m;

const sources = ["app", "features", "infrastructure"].flatMap((dir) =>
  readdirSync(join(ROOT, dir), { recursive: true, withFileTypes: true })
    .filter((item) => item.isFile() && /\.tsx?$/.test(item.name))
    .filter((item) => !/\.test\.tsx?$/.test(item.name))
    .map((item) => relative(ROOT, join(item.parentPath, item.name)).split(sep).join("/")),
);
const read = (file: string): string => readFileSync(join(ROOT, file), "utf8");

describe("every file the browser saves or shares is accounted for", () => {
  test("the list is complete", () => {
    expect(sources.filter((file) => SAVES.test(read(file))).sort()).toEqual(
      Object.keys(SAVERS).sort(),
    );
  });

  test("a recap picture is saved and shared only behind its entry", () => {
    const users = sources.filter((file) => read(file).includes("downloadPicture"));
    expect(users.sort()).toEqual([
      "features/digital-twin/recap/recap-save.ts",
      "features/digital-twin/recap/recap-story.tsx",
    ]);
    const story = read("features/digital-twin/recap/recap-story.tsx").replace(
      /\s+/g,
      " ",
    );
    // Once in the import, once as what savePicture calls.
    expect(story.split("downloadPicture").length - 1).toBe(2);
    expect(story).toContain(
      'savePicture(await draw(), recordAs("save"), downloadPicture)',
    );
    expect(story).toContain('otherPerson: data === "subject",');
    expect(story.split("navigator.share(").length - 1).toBe(1);
    expect(story).toContain(
      'sharePicture(file, recordAs("share"), (one) => navigator.share(',
    );
  });
});
