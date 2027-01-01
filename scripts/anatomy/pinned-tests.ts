/**
 * Tests that check pinned files and skip when the files are not installed
 * (#1009). Plain `bun test` stays green without them, so CI runs these on
 * their own, after `anatomy:fetch`, through `bun run test:pinned`.
 *
 * As with test:live-db, a run passes only when exactly EXPECTED_PINNED_TESTS
 * tests pass and none is skipped or failed. Adding a test to one of these
 * files means raising its count here.
 */

export type PinnedTest = { readonly file: string; readonly tests: number };

export const PINNED_TESTS: readonly PinnedTest[] = [
  // The pinned glucose effect (#948).
  { file: "features/digital-twin/anatomy/glucose-flow.test.ts", tests: 9 },
  // The s0859 ribcage's place in HRA female's frame.
  { file: "features/digital-twin/anatomy/ribcage-placement.test.ts", tests: 1 },
  // Every pinned atlas (#162).
  { file: "features/digital-twin/anatomy/selectable-parts.test.ts", tests: 5 },
  // The male and female HRA atlases (#693).
  { file: "packages/anatomy/atlas-groups.test.ts", tests: 11 },
  // BodyParts3D's vessels baked as fitted to HRA female.
  { file: "scripts/anatomy/bake-fitted-vessels.test.ts", tests: 2 },
  // The heart, vessels and female skeleton as files of their own.
  { file: "scripts/anatomy/export-layers.test.ts", tests: 7 },
];

export const EXPECTED_PINNED_TESTS = PINNED_TESTS.reduce(
  (sum, entry) => sum + entry.tests,
  0,
);

/** What CI fetches before the run: `bun run anatomy:fetch <these args>`. */
export const PINNED_FETCH_ARGS: readonly string[] = [
  "--atlas",
  "bodyparts3d",
  "--atlas",
  "hra-f",
  "--atlas",
  "hra-m",
  "--effect",
  "glucose-particles",
  "--skeleton",
  "s0859",
];

/**
 * Tests that skip in CI and cannot be made to run there, and why. The run
 * names each one as a warning, so the skip is never silent.
 */
export const NOT_IN_CI: Readonly<Record<string, string>> = {
  "features/compare/thread-pdf.test.ts":
    "the brand fonts are licensed and only installed by `bun run fonts:install` on a machine with the licence (#690)",
  "scripts/evaluation/code-sandbox.escape.test.ts":
    "needs bubblewrap, a systemd user session and prlimit, which CI runners lack; run it on the eval host (#374)",
};
