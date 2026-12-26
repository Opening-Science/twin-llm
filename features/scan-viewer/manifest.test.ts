import { describe, expect, test } from "bun:test";

import {
  formatVolume,
  isFilePath,
  onlyMeasured,
  outlinesAt,
  outlinesSchema,
  parseManifest,
  polygonPoints,
  shownPlanes,
  sliceFile,
} from "./manifest";
import { phantomManifest, phantomOutlines } from "./phantom";

describe("scan-viewer/1 manifest", () => {
  test("accepts the made-up phantom", () => {
    const result = parseManifest(phantomManifest());
    expect(result.ok).toBe(true);
    if (result.ok) expect(shownPlanes(result.manifest)).toEqual(["axial", "coronal"]);
  });

  test("refuses another format, a missing slice and a file outside the folder", () => {
    expect(parseManifest({ ...phantomManifest(), format: "scan-viewer/2" }).ok).toBe(
      false,
    );

    const m = phantomManifest();
    const { ["axial/001.webp"]: _gone, ...rest } = m.files;
    const missing = parseManifest({ ...m, files: rest });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.reason).toContain("axial/001.webp");

    const escape = parseManifest({
      ...m,
      files: { ...m.files, "../secret.json": "a".repeat(64) },
    });
    expect(escape.ok).toBe(false);
  });

  test("refuses an organ listed twice and a plane that is not radiological", () => {
    const m = phantomManifest();
    expect(parseManifest({ ...m, organs: [m.organs[0], m.organs[0]] }).ok).toBe(false);
    expect(
      parseManifest({
        ...m,
        planes: {
          ...m.planes,
          axial: { ...m.planes.axial, orientation: "neurological" },
        },
      }).ok,
    ).toBe(false);
  });

  test("names slices from the pattern, zero-padded", () => {
    expect(sliceFile({ file: "axial/%03d.webp" }, 7)).toBe("axial/007.webp");
    expect(sliceFile({ file: "coronal/c%04d.webp" }, 12)).toBe("coronal/c0012.webp");
  });

  test("keeps file paths to one plain sub-folder", () => {
    expect(isFilePath("axial/000.webp")).toBe(true);
    expect(isFilePath("outlines.json")).toBe(true);
    expect(isFilePath("../x.webp")).toBe(false);
    expect(isFilePath("a/b/c.webp")).toBe(false);
    expect(isFilePath("/etc/passwd")).toBe(false);
    expect(isFilePath("axial/..")).toBe(false);
  });

  test("reads one slice's outlines and draws them as SVG points", () => {
    const outlines = outlinesSchema.parse(phantomOutlines);
    expect(Object.keys(outlinesAt(outlines, "axial", 1))).toEqual(["liver"]);
    expect(outlinesAt(outlines, "axial", 0)).toEqual({});
    expect(outlinesAt(null, "coronal", 0)).toEqual({});
    expect(
      polygonPoints([
        [1.234, 2],
        [3, 4.56],
        [5, 6],
      ]),
    ).toBe("1.2,2 3,4.6 5,6");
  });

  test("shows volumes in whole millilitres", () => {
    expect(formatVolume(1720.6)).toBe("1,721 ml");
    expect(formatVolume(155)).toBe("155 ml");
  });
});

describe("biggest slice", () => {
  test("finds where an organ's outline covers the most area", async () => {
    const { biggestSlice } = await import("./scan-view-state");
    const outlines = outlinesSchema.parse({
      axial: {
        "0": {
          liver: [
            [
              [0, 0],
              [2, 0],
              [2, 2],
            ],
          ],
        },
        "4": {
          liver: [
            [
              [0, 0],
              [8, 0],
              [8, 8],
              [0, 8],
            ],
          ],
        },
      },
    });
    expect(biggestSlice(outlines, "axial", "liver")).toBe(4);
    expect(biggestSlice(outlines, "axial", "spleen")).toBeNull();
    expect(biggestSlice(outlines, "coronal", "liver")).toBeNull();
  });
});

describe("prepared-pictures note", () => {
  test("names the spacing of the shown slices", async () => {
    const { preparedNote } = await import("./scan-viewer-copy");
    expect(preparedNote([6, 4.5])).toContain("about every 5 to 6 mm");
    expect(preparedNote([5, 5])).toContain("about every 5 mm");
    expect(preparedNote([6])).toContain("not the original scan");
  });
});

describe("title and the one measured organ", () => {
  test("takes an optional title, and refuses an empty or overlong one", () => {
    const titled = parseManifest({ ...phantomManifest(), title: "Abdominal scan" });
    expect(titled.ok && titled.manifest.title).toBe("Abdominal scan");
    const plain = parseManifest(phantomManifest());
    expect(plain.ok && plain.manifest.title).toBeUndefined();
    expect(parseManifest({ ...phantomManifest(), title: "" }).ok).toBe(false);
    expect(parseManifest({ ...phantomManifest(), title: "x".repeat(61) }).ok).toBe(false);
  });

  test("names the organ when exactly one is measured, else none", () => {
    const parsed = parseManifest(phantomManifest());
    if (!parsed.ok) throw new Error(parsed.reason);
    const organs = parsed.manifest.organs;
    // Liver and spleen are measured in the phantom: two, so none is named.
    expect(onlyMeasured(organs)).toBeNull();
    expect(onlyMeasured(organs.filter((o) => o.key !== "spleen"))?.label).toBe("Liver");
    expect(onlyMeasured([])).toBeNull();
  });
});
