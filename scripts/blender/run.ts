/**
 * Host CLI for the headless Blender pipeline (scripts/blender/*.py).
 *
 * Usage (from the repo root; needs Blender 5.2.x, found through BLENDER_BIN or PATH):
 *   bun run blender:fit-atlas                         # every rigged demo body × atlas
 *   bun run blender:fit-atlas --body anny-adult-f --atlas hra-f --render-dir <dir> [--stretch]
 *   bun run blender:fit-skeleton [--render-dir <dir>] # the s0859 ribcage placed with HRA female
 *   bun run blender:cleanup                           # the damaged-ANNY demo
 *   bun run blender:cleanup --in <glb> --out-dir <dir> [--lods 0.5,0.25] [--voxel 0.005]
 *   bun run blender:self-check                        # both scripts on tiny synthetic meshes
 *
 * Without Blender it prints why and exits 0, so CI (which has none) skips.
 * Inputs for the fit are the pinned anatomy files, checked by SHA-256 before
 * Blender starts; outputs go to the gitignored data/anatomy/fitted/. The
 * cleanup refuses anything under data/vitronic/: it is tested on synthetic
 * ANNY only.
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { isAtlasId } from "../../packages/anatomy/manifest";
import { DEMO_BODIES, isDemoBodyId } from "../../packages/anatomy/demo-bodies";
import { resolveAnatomyDir } from "../../packages/anatomy/paths";
import { S0859_ATTRIBUTION } from "../../packages/anatomy/skeletons";
import {
  blenderArgs,
  findOnPath,
  isSupportedBlender,
  parseBlenderVersion,
  resolveBlenderBin,
} from "./blender-bin";
import {
  fitArgs,
  fitJobs,
  fittedDir,
  isPersonalDataPath,
  skeletonFitArgs,
  skeletonFitJob,
} from "./fit-plan";
import {
  endTable,
  jointTable,
  missedTargets,
  parseFitReport,
  stretchSummary,
  type LabelledReport,
} from "./fit-report";
import { parseSkeletonReport, type SkeletonReportRow } from "./skeleton-report";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..", "..");

const valueOf = (argv: readonly string[], flag: string): string | null => {
  const i = argv.indexOf(flag);
  return i >= 0 ? (argv[i + 1] ?? null) : null;
};

const pinMismatch = (
  input: Readonly<{ path: string; sha256: string; bytes?: number }>,
): string | null => {
  if (!existsSync(input.path))
    return `${input.path} is missing. Run bun run anatomy:fetch.`;
  const bytes = readFileSync(input.path);
  const sha = createHash("sha256").update(bytes).digest("hex");
  return sha === input.sha256
    ? null
    : `${input.path} does not match its pin (SHA-256 ${sha}). Run bun run anatomy:fetch.`;
};

const runBlender = (bin: string, script: string, args: readonly string[]): number => {
  const result = spawnSync(bin, blenderArgs(join(here, script), args), {
    cwd: root,
    stdio: ["ignore", "inherit", "inherit"],
  });
  return result.status ?? 1;
};

const fitAtlas = async (
  bin: string,
  argv: readonly string[],
  anatomyDir: string,
): Promise<number> => {
  const bodyArg = valueOf(argv, "--body");
  const atlasArg = valueOf(argv, "--atlas");
  const bodies = bodyArg === null ? undefined : isDemoBodyId(bodyArg) ? [bodyArg] : null;
  const atlases = atlasArg === null ? undefined : isAtlasId(atlasArg) ? [atlasArg] : null;
  if (bodies === null || atlases === null) {
    console.error(
      `Unknown ${bodies === null ? `body ${bodyArg}` : `atlas ${atlasArg}`}.`,
    );
    return 2;
  }
  const jobs = fitJobs(anatomyDir, bodies, atlases);
  const inputs = new Map(
    jobs.flatMap((job) => [job.atlas, job.body]).map((i) => [i.path, i]),
  );
  const problems = [...inputs.values()]
    .map(pinMismatch)
    .filter((problem): problem is string => problem !== null);
  if (problems.length > 0) {
    for (const problem of problems) console.error(problem);
    return 1;
  }
  const renderArg = valueOf(argv, "--render-dir");
  const options = {
    renderDir: renderArg ? resolve(renderArg) : null,
    stretch: argv.includes("--stretch"),
  };
  const done: LabelledReport[] = [];
  for (const job of jobs) {
    console.log(`Fitting ${job.atlasId} to ${job.bodyId}…`);
    const status = runBlender(bin, "fit_atlas.py", fitArgs(job, options));
    if (status !== 0) {
      console.error(
        `fit_atlas.py failed for ${job.bodyId} × ${job.atlasId} (exit ${status}).`,
      );
      return status;
    }
    const report = parseFitReport(readFileSync(job.report, "utf8"));
    if (!report) {
      console.error(`${job.report} is not a fit report this script understands.`);
      return 1;
    }
    done.push({ body: DEMO_BODIES[job.bodyId].name, atlas: job.atlasId, report });
  }
  const summaryPath = join(fittedDir(anatomyDir), "fit-report.json");
  await mkdir(dirname(summaryPath), { recursive: true });
  await writeFile(
    summaryPath,
    `${JSON.stringify(
      done.map(({ body, atlas, report }) => ({
        bodyName: body,
        atlasId: atlas,
        ...report,
      })),
      null,
      2,
    )}\n`,
  );
  console.log(`\n${jointTable(done)}\n\n${endTable(done)}\n`);
  for (const { body, atlas, report } of done) {
    console.log(
      report.stretchLimbs
        ? `${body} × ${atlas}: stretch ${stretchSummary(report)}.`
        : `${body} × ${atlas}: bones keep their length, so knees can stand off ANNY's.`,
    );
    for (const note of report.notes) console.log(`  ${note}`);
    // Without --stretch a knee miss is the expected cost, not a failure.
    for (const row of report.stretchLimbs ? missedTargets(report) : []) {
      console.warn(
        `  ${row.joint} is ${row.afterDistanceM} m from the body's joint after the fit.`,
      );
    }
  }
  console.log(
    `\nWrote ${summaryPath}. The fitted files carry the atlases' CC BY 4.0 attribution (docs/anatomy.md).`,
  );
  console.log(
    "bun run anatomy:quantise-fitted makes the copies the viewer shows behind Fit atlas to body.",
  );
  return 0;
};

const cm = (row: SkeletonReportRow): string =>
  `${row.part} ${row.distanceCm.toFixed(1)} cm (${row.offsetCm.map((v) => v.toFixed(1)).join(", ")})`;

/**
 * The s0859 skeleton placed with HRA female (`fit_skeleton.py`): checks the
 * pinned build, HRA female and the rigged female body, runs Blender into a
 * scratch dir and moves the two copies and the report into place only when
 * it succeeds, so a present copy is a whole one.
 */
const fitSkeleton = async (
  bin: string,
  argv: readonly string[],
  anatomyDir: string,
): Promise<number> => {
  const job = skeletonFitJob(anatomyDir);
  const problems = [
    pinMismatch(job.skeleton)?.replace(
      "Run bun run anatomy:fetch.",
      "Copy the pinned open-anatomy build there (bun run anatomy:fetch --skeleton s0859 checks it).",
    ) ?? null,
    pinMismatch(job.atlas),
    pinMismatch(job.body),
  ].filter((problem): problem is string => problem !== null);
  if (problems.length > 0) {
    for (const problem of problems) console.error(problem);
    return 1;
  }
  const renderArg = valueOf(argv, "--render-dir");
  const hraFitted = pinMismatch(job.hraFitted) === null;
  await rm(job.scratch, { recursive: true, force: true });
  await mkdir(job.scratch, { recursive: true });
  console.log("Placing the s0859 skeleton with HRA female…");
  const status = runBlender(
    bin,
    "fit_skeleton.py",
    skeletonFitArgs(job, { renderDir: renderArg ? resolve(renderArg) : null, hraFitted }),
  );
  if (status !== 0) {
    console.error(`fit_skeleton.py failed (exit ${status}); nothing was installed.`);
    await rm(job.scratch, { recursive: true, force: true });
    return status;
  }
  for (const out of [job.outAtlas, job.outFitted, job.report]) {
    await rename(join(job.scratch, basename(out)), out);
  }
  await rm(job.scratch, { recursive: true, force: true });
  const report = parseSkeletonReport(readFileSync(job.report, "utf8"));
  if (!report) {
    console.error(`${job.report} is not a skeleton report this script understands.`);
    return 1;
  }
  console.log(
    `\nScale ${report.scale} into HRA female's frame, RMS ${report.rmsCm} cm over ${report.landmarks.length} landmarks:`,
  );
  for (const row of report.landmarks) console.log(`  ${cm(row)}`);
  console.log("Not fitted, for reference:");
  for (const row of report.notFitted) console.log(`  ${cm(row)}`);
  if (report.lateral) {
    const { factor, before, after } = report.lateral;
    const pct = (share: number): string => `${(share * 100).toFixed(1)} %`;
    console.log(
      `Ribcage stretched sideways ×${factor} (Peter, 16 Dec 2026): lung points outside the ribs ${pct(before.outsideShare)} → ${pct(after.outsideShare)}, 99th percentile ${before.p99Mm} → ${after.p99Mm} mm.`,
    );
  }
  console.log(
    `On ${job.body.path.split("/").pop()}: height scale ${report.fitted.heightScale}, trunk shift ${report.fitted.trunkShiftM.join(", ")} m.`,
  );
  if (!hraFitted) {
    console.log(
      "Blender's fit of HRA female to this body is not here, so the placed copy was not measured against it (bun run blender:fit-atlas --body anny-adult-f --atlas hra-f).",
    );
  }
  console.log(
    `\nWrote ${job.outAtlas}, ${job.outFitted} and ${job.report}. Credit: ${S0859_ATTRIBUTION}`,
  );
  return 0;
};

const cleanup = (bin: string, argv: readonly string[], anatomyDir: string): number => {
  const input = valueOf(argv, "--in");
  if (input === null) {
    // The demo: the static ANNY male, damaged on purpose, then cleaned.
    const demo = DEMO_BODIES["anny-adult-m"];
    const path = join(anatomyDir, demo.fileName);
    const problem = pinMismatch({ path, sha256: demo.sha256, bytes: demo.bytes });
    if (problem) {
      console.error(problem);
      return 1;
    }
    const defaults = [
      ["--out-dir", join(anatomyDir, "cleanup-demo")],
      ["--name", "anny-adult-m.damaged"],
    ].flatMap(([flag, value]) =>
      flag && value && !argv.includes(flag) ? [flag, value] : [],
    );
    return runBlender(bin, "cleanup_mesh.py", [
      "--in",
      path,
      ...defaults,
      "--demo-damage",
      ...argv,
    ]);
  }
  if (isPersonalDataPath(resolve(input))) {
    console.error(
      "The cleanup is not run on BodyLoop data from here; it is tested on synthetic ANNY only.",
    );
    return 2;
  }
  return runBlender(bin, "cleanup_mesh.py", argv);
};

const main = async (): Promise<number> => {
  const [task, ...argv] = process.argv.slice(2);
  const bin = resolveBlenderBin({
    envValue: process.env.BLENDER_BIN,
    which: (command) => findOnPath(command, process.env.PATH, existsSync),
    exists: existsSync,
  });
  if (bin.kind === "missing") {
    console.log(bin.message);
    return 0;
  }
  const versionRun = spawnSync(bin.path, ["--version"], { encoding: "utf8" });
  const version = parseBlenderVersion(versionRun.stdout ?? "");
  if (!isSupportedBlender(version)) {
    console.error(
      `${bin.path} is ${version ? `Blender ${version.major}.${version.minor}.${version.patch}` : "not a Blender this script can read"}; the pipeline needs Blender 5.2.x LTS. Set BLENDER_BIN.`,
    );
    return 1;
  }
  const anatomyDir = resolveAnatomyDir(process.env.ANATOMY_DATA_DIR, root);
  if (task === "fit-atlas") return fitAtlas(bin.path, argv, anatomyDir);
  if (task === "fit-skeleton") return fitSkeleton(bin.path, argv, anatomyDir);
  if (task === "cleanup") return cleanup(bin.path, argv, anatomyDir);
  if (task === "self-check") {
    const fit = runBlender(bin.path, "fit_atlas.py", ["--self-check"]);
    const skeleton = runBlender(bin.path, "fit_skeleton.py", ["--self-check"]);
    const clean = runBlender(bin.path, "cleanup_mesh.py", ["--self-check"]);
    return fit === 0 && skeleton === 0 && clean === 0 ? 0 : 1;
  }
  console.error(
    "Usage: bun scripts/blender/run.ts fit-atlas|fit-skeleton|cleanup|self-check [options]",
  );
  return 2;
};

if ((import.meta as { main?: boolean }).main) {
  process.exit(await main());
}
