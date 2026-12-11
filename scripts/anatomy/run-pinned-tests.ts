/**
 * `bun run test:pinned`: the tests that need pinned files (#1009). Run after
 * `bun run anatomy:fetch` with PINNED_FETCH_ARGS. Fails unless every one of
 * them passes; a skipped test counts as a failure. The tests CI cannot run
 * are named as warnings.
 */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

import { checkLiveDbRun, parseBunTestSummary } from "../db/live-db-tests";
import { EXPECTED_PINNED_TESTS, NOT_IN_CI, PINNED_TESTS } from "./pinned-tests";

const inActions = process.env.GITHUB_ACTIONS === "true";
for (const [file, reason] of Object.entries(NOT_IN_CI)) {
  console.warn(
    inActions
      ? `::warning file=${file}::Not run in CI: ${reason}`
      : `test:pinned: ${file} is not run in CI: ${reason}`,
  );
}

const child = spawn(
  process.execPath,
  ["test", ...PINNED_TESTS.map((entry) => `./${entry.file}`)],
  {
    cwd: fileURLToPath(new URL("../..", import.meta.url)),
    stdio: ["ignore", "pipe", "pipe"],
  },
);

const output: string[] = [];
child.stdout.on("data", (chunk: Buffer) => {
  process.stdout.write(chunk);
  output.push(chunk.toString("utf8"));
});
child.stderr.on("data", (chunk: Buffer) => {
  process.stderr.write(chunk);
  output.push(chunk.toString("utf8"));
});

const exitCode = await new Promise<number>((resolve) => {
  child.on("close", (code) => resolve(code ?? 1));
});

const problems = checkLiveDbRun(
  parseBunTestSummary(output.join("")),
  exitCode,
  EXPECTED_PINNED_TESTS,
);
if (problems.length > 0) {
  console.error(
    `test:pinned FAIL: ${problems.join("; ")} (are the pinned files fetched? bun run anatomy:fetch)`,
  );
  process.exit(1);
}
console.log(`test:pinned OK: ${EXPECTED_PINNED_TESTS} pass, 0 skip, 0 fail`);
