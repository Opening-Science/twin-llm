import { DEMO_COHORT_ARCHIVE } from "./local-artefacts";

/**
 * Demo people on a synthetic server's first start, so onboarding always has
 * someone to explore (docs/warehouse.md, "Demo people"). A database set up with only
 * `db:deploy` (a fresh clone, a reset database) has none. When the checked
 * demo archive is already on disk (`setup:local` downloads it), the server
 * loads it once, in the background, with `demo:load --from-archive`, which
 * checks it again before loading. Nothing is downloaded here.
 *
 * Never in personal mode, never in the Mac app (which brings its own), and
 * never when any demo person is there already. Only the demo cohort
 * (synthea-v4-seed2412) is loaded; the evaluation cohort is not touched.
 */

export const DEMO_ARCHIVE_PATH = `${DEMO_COHORT_ARCHIVE.downloadDir}/${DEMO_COHORT_ARCHIVE.archive}`;

export const DEMO_LOAD_ARGS = ["run", "demo:load", "--", "--from-archive"] as const;

export type FirstStartFacts = Readonly<{
  dataMode: "synthetic" | "personal";
  appMode: boolean;
  /** Demo people in the warehouse, or null when they could not be counted. */
  demoPeople: number | null;
  archiveOnDisk: boolean;
}>;

export type FirstStartDecision =
  Readonly<{ load: true }> | Readonly<{ load: false; why: string }>;

/** Whether to load the demo people now. Pure. */
export const firstStartDecision = (facts: FirstStartFacts): FirstStartDecision => {
  if (facts.dataMode !== "synthetic") return { load: false, why: "personal mode" };
  if (facts.appMode) return { load: false, why: "the Mac app loads its own" };
  if (facts.demoPeople === null)
    return { load: false, why: "demo people could not be counted" };
  if (facts.demoPeople > 0) return { load: false, why: "demo people are there" };
  if (!facts.archiveOnDisk)
    return {
      load: false,
      why: `no demo people and no ${DEMO_COHORT_ARCHIVE.archive}; run bun run setup:local to load them`,
    };
  return { load: true };
};

export type FirstStartDeps = Readonly<{
  facts: () => Promise<FirstStartFacts>;
  /** Starts `bun run demo:load -- --from-archive`; resolves with its exit code. */
  runLoad: () => Promise<number>;
  log: (line: string) => void;
}>;

/** Runs once per process from `instrumentation.ts`; never throws. */
export const loadDemoIfMissing = async (deps: FirstStartDeps): Promise<void> => {
  try {
    const decision = firstStartDecision(await deps.facts());
    if (!decision.load) {
      if (decision.why.startsWith("no demo people")) deps.log(`[demo] ${decision.why}`);
      return;
    }
    deps.log("[demo] no demo people yet; loading them from the checked archive");
    const code = await deps.runLoad();
    deps.log(
      code === 0
        ? "[demo] demo people loaded"
        : `[demo] loading the demo people failed (exit ${String(code)}); run bun run demo:load -- --from-archive to see why`,
    );
  } catch (error) {
    deps.log(
      `[demo] first-start check failed (${error instanceof Error ? error.name : "unknown"})`,
    );
  }
};
