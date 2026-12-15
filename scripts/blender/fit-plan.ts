/**
 * Which atlas fits to run, on which pinned files, and where they write. Pure.
 *
 * Inputs are only the pinned anatomy files (packages/anatomy/manifest.ts and
 * rigged-bodies.ts), checked against their SHA-256 before Blender starts.
 * Outputs go to `data/anatomy/fitted/`, inside the gitignored anatomy dir:
 * they are derived from the CC BY 4.0 atlases and are never committed.
 */
import { basename, join } from "node:path";

import { ATLASES, ATLAS_IDS, type AtlasId } from "../../packages/anatomy/manifest";
import { DEMO_BODY_IDS, type DemoBodyId } from "../../packages/anatomy/demo-bodies";
import { FITTED_DIR_NAME } from "../../packages/anatomy/paths";
import { FITTED_ATLASES } from "../../packages/anatomy/fitted-atlases";
import { RIGGED_BODIES } from "../../packages/anatomy/rigged-bodies";
import {
  S0859_PIN,
  SKELETON_ATLAS,
  skeletonFileName,
  skeletonReportName,
  skeletonVersion,
  type SkeletonFrame,
} from "../../packages/anatomy/skeletons";

export { FITTED_DIR_NAME };

export type PinnedInput = Readonly<{ path: string; sha256: string; bytes: number }>;

export type FitJob = Readonly<{
  bodyId: DemoBodyId;
  atlasId: AtlasId;
  scheme: "bodyparts3d" | "hra";
  atlas: PinnedInput;
  body: PinnedInput;
  out: string;
  report: string;
  /** File stem for renders: `<stem>.before.png`, `<stem>.after.png`. */
  renderName: string;
}>;

export const fittedDir = (anatomyDir: string): string =>
  join(anatomyDir, FITTED_DIR_NAME);

export const fitJobs = (
  anatomyDir: string,
  bodies: readonly DemoBodyId[] = DEMO_BODY_IDS,
  atlases: readonly AtlasId[] = ATLAS_IDS,
): FitJob[] =>
  bodies.flatMap((bodyId) =>
    atlases.map((atlasId) => {
      const atlas = ATLASES[atlasId];
      const body = RIGGED_BODIES[bodyId];
      const stem = `${bodyId}.${atlasId}`;
      return {
        bodyId,
        atlasId,
        scheme: atlas.scheme,
        atlas: {
          path: join(anatomyDir, atlas.fileName),
          sha256: atlas.sha256,
          bytes: atlas.bytes,
        },
        body: {
          path: join(anatomyDir, body.fileName),
          sha256: body.sha256,
          bytes: body.bytes,
        },
        out: join(fittedDir(anatomyDir), `${stem}.fitted.glb`),
        report: join(fittedDir(anatomyDir), `${stem}.report.json`),
        renderName: stem,
      };
    }),
  );

/** The arguments `fit_atlas.py` takes for one job. */
export const fitArgs = (
  job: FitJob,
  options: Readonly<{ renderDir: string | null; stretch: boolean }>,
): string[] => [
  "--atlas",
  job.atlas.path,
  "--scheme",
  job.scheme,
  "--body",
  job.body.path,
  "--out",
  job.out,
  "--report",
  job.report,
  ...(options.renderDir
    ? ["--render-dir", options.renderDir, "--render-name", job.renderName]
    : []),
  ...(options.stretch ? ["--stretch"] : []),
];

/**
 * Never feed a person's scan to these scripts from here: BodyLoop data lives
 * under data/vitronic/ and stays there. True when a path points inside it.
 */
export const isPersonalDataPath = (absolutePath: string): boolean =>
  /(^|[\\/])data[\\/]vitronic([\\/]|$)/.test(absolutePath);

/**
 * The s0859 skeleton's fit (`fit_skeleton.py`): the pinned build, HRA female
 * and the rigged female body in; two placed copies and a report out, named
 * after the build's pin (packages/anatomy/skeletons.ts). Blender writes them
 * to `scratch` first; they move into place only when it succeeds.
 */
export type SkeletonFitJob = Readonly<{
  skeleton: Readonly<{ path: string; sha256: string }>;
  atlas: PinnedInput;
  body: PinnedInput;
  /** Blender's own fit of HRA female to the body, measured against when present. */
  hraFitted: Readonly<{ path: string; sha256: string }>;
  scratch: string;
  outAtlas: string;
  outFitted: string;
  report: string;
}>;

export const skeletonFitJob = (anatomyDir: string): SkeletonFitJob => {
  const atlas = ATLASES[SKELETON_ATLAS];
  const bodyId = "anny-adult-f" satisfies SkeletonFrame & DemoBodyId;
  const body = RIGGED_BODIES[bodyId];
  const hra = FITTED_ATLASES[bodyId][SKELETON_ATLAS];
  const dir = fittedDir(anatomyDir);
  return {
    skeleton: { path: join(anatomyDir, S0859_PIN.fileName), sha256: S0859_PIN.sha256 },
    atlas: {
      path: join(anatomyDir, atlas.fileName),
      sha256: atlas.sha256,
      bytes: atlas.bytes,
    },
    body: {
      path: join(anatomyDir, body.fileName),
      sha256: body.sha256,
      bytes: body.bytes,
    },
    hraFitted: { path: join(dir, hra.sourceFileName), sha256: hra.sourceSha256 },
    scratch: join(dir, `.s0859-${skeletonVersion()}.partial`),
    outAtlas: join(dir, skeletonFileName("hra-f")),
    outFitted: join(dir, skeletonFileName(bodyId)),
    report: join(dir, skeletonReportName()),
  };
};

/** The arguments `fit_skeleton.py` takes, writing into the job's scratch dir. */
export const skeletonFitArgs = (
  job: SkeletonFitJob,
  options: Readonly<{ renderDir: string | null; hraFitted: boolean }>,
): string[] => [
  "--skeleton",
  job.skeleton.path,
  "--atlas",
  job.atlas.path,
  "--body",
  job.body.path,
  "--out-atlas",
  join(job.scratch, basename(job.outAtlas)),
  "--out-fitted",
  join(job.scratch, basename(job.outFitted)),
  "--report",
  join(job.scratch, basename(job.report)),
  ...(options.hraFitted ? ["--hra-fitted", job.hraFitted.path] : []),
  ...(options.renderDir
    ? ["--render-dir", options.renderDir, "--render-name", `s0859-${skeletonVersion()}`]
    : []),
];
