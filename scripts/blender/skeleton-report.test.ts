import { describe, expect, test } from "bun:test";

import { skeletonFitArgs, skeletonFitJob } from "./fit-plan";
import { parseSkeletonReport } from "./skeleton-report";

const row = { part: "T5", distanceCm: 0.8, offsetCm: [-0.1, 0.2, 0.8] };
const report = {
  skeletonSha256: "a".repeat(64),
  scale: 0.85,
  shiftM: [0, 0.09, 0.31],
  rmsCm: 1.4,
  landmarks: [row],
  notFitted: [{ ...row, part: "sacrum" }],
  fitted: { heightScale: 1.07, trunkShiftM: [0, 0.03, 0], offsetM: [0.01, -0.06, 0.85] },
  bones: 43,
  triangles: 721_386,
};

describe("parseSkeletonReport", () => {
  test("reads a report fit_skeleton.py writes", () => {
    expect(parseSkeletonReport(JSON.stringify(report))?.rmsCm).toBe(1.4);
  });

  test("refuses anything else", () => {
    expect(parseSkeletonReport("not json")).toBeNull();
    expect(
      parseSkeletonReport(JSON.stringify({ ...report, landmarks: [{}] })),
    ).toBeNull();
    expect(parseSkeletonReport(JSON.stringify({ ...report, fitted: null }))).toBeNull();
  });
});

describe("skeletonFitJob", () => {
  test("reads the pinned build, HRA female and the rigged female body; writes via scratch", () => {
    const job = skeletonFitJob("/a");
    expect(job.skeleton.path).toBe("/a/s0859.reference.glb");
    expect(job.atlas.path).toBe("/a/hra.ao.glb");
    expect(job.body.path).toBe("/a/anny-adult-f.rigged.glb");
    expect(job.outAtlas).toMatch(/^\/a\/fitted\/s0859-[0-9a-f]{16}\.hra-f\.glb$/);
    expect(job.outFitted).toMatch(
      /^\/a\/fitted\/anny-adult-f\.s0859-[0-9a-f]{16}\.fitted\.glb$/,
    );
    const args = skeletonFitArgs(job, { renderDir: null, hraFitted: false });
    expect(args[args.indexOf("--out-atlas") + 1]?.startsWith(job.scratch)).toBe(true);
    expect(args).not.toContain("--hra-fitted");
    expect(skeletonFitArgs(job, { renderDir: null, hraFitted: true })).toContain(
      "--hra-fitted",
    );
  });
});
