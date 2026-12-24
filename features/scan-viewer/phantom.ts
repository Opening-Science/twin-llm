import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { OUTLINES_FILE, SCAN_FORMAT, sliceFile } from "./manifest";

/**
 * A tiny made-up scan for the tests: no pixels from any dataset or person.
 * The "pictures" are short made-up byte strings; the store and the route only
 * check names, sizes and SHA-256, never decode them.
 */
export const PHANTOM_ID = "phantom-1";

const sha = (bytes: Uint8Array | string): string =>
  createHash("sha256").update(bytes).digest("hex");

export const phantomOutlines = {
  axial: {
    "1": {
      liver: [
        [
          [2, 2],
          [10, 2],
          [10, 9],
          [2, 9],
        ],
      ],
    },
  },
  coronal: {},
};

const axial = {
  count: 3,
  step_mm: 5,
  width_px: 16,
  height_px: 12,
  pixel_mm: [2, 2] as [number, number],
  file: "axial/%03d.webp",
  orientation: "radiological" as const,
};
const coronal = {
  count: 2,
  step_mm: 5,
  width_px: 16,
  height_px: 20,
  pixel_mm: [2, 2] as [number, number],
  file: "coronal/%03d.webp",
  orientation: "radiological" as const,
};

export const phantomFiles = (): Record<string, Uint8Array> => {
  const files: Record<string, Uint8Array> = {};
  for (let i = 0; i < axial.count; i += 1) {
    files[sliceFile(axial, i)] = new TextEncoder().encode(`made-up axial ${i}`);
  }
  for (let i = 0; i < coronal.count; i += 1) {
    files[sliceFile(coronal, i)] = new TextEncoder().encode(`made-up coronal ${i}`);
  }
  files[OUTLINES_FILE] = new TextEncoder().encode(JSON.stringify(phantomOutlines));
  return files;
};

export const phantomManifest = (files = phantomFiles()) => ({
  format: SCAN_FORMAT,
  id: PHANTOM_ID,
  source: {
    dataset: "Made-up phantom",
    subject: "p0001",
    licence: "CC BY 4.0",
    attribution: "TotalSegmentator dataset, Wasserthal and others, CC BY 4.0",
  },
  voxel_mm: [1.5, 1.5, 1.5],
  shape: [16, 20, 12],
  window: { centre: 40, width: 350 },
  planes: { axial, coronal },
  organs: [
    {
      key: "liver",
      label: "Liver",
      colour: "#dbb155",
      volume_ml: 1720.6,
      voxels: 509807,
      outline_source: "dataset",
      model: null,
      twin_organ: "liver",
    },
    {
      key: "spleen",
      label: "Spleen",
      colour: "#d285cb",
      volume_ml: 155,
      whole_in_scan: true,
      cut_off: [],
      outline_source: "model",
      model: { name: "pilot U-Net", commit: "abc1234", dice_val: 0.91 },
      twin_organ: null,
    },
    {
      key: "kidney_right",
      label: "Right kidney",
      colour: "#50bfbe",
      volume_ml: null,
      in_scan: false,
      whole_in_scan: false,
      cut_off: [],
      outline_source: "dataset",
      model: null,
      twin_organ: "kidney",
    },
    {
      key: "heart",
      label: "Heart",
      colour: "#e0675f",
      volume_ml: null,
      whole_in_scan: false,
      cut_off: ["top"],
      outline_source: "dataset",
      model: null,
      twin_organ: "heart",
    },
  ],
  files: Object.fromEntries(
    Object.entries(files).map(([path, bytes]) => [path, sha(bytes)]),
  ),
});

/** Writes the phantom into `root/<id>/` and returns that folder. */
export const writePhantom = async (root: string): Promise<string> => {
  const dir = join(root, PHANTOM_ID);
  const files = phantomFiles();
  for (const [path, bytes] of Object.entries(files)) {
    await mkdir(dirname(join(dir, path)), { recursive: true });
    await writeFile(join(dir, path), bytes);
  }
  await writeFile(join(dir, "manifest.json"), JSON.stringify(phantomManifest(files)));
  return dir;
};
