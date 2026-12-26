import "server-only";

import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

import { DEMO_SUBJECT_WHERE } from "@/packages/query-tools/synthetic-display";

import { database } from "./database";
import { DEMO_ARCHIVE_PATH, DEMO_LOAD_ARGS, loadDemoIfMissing } from "./demo-first-start";
import { isAppMode, serverEnv, syntheaEnv } from "./env";

/**
 * The first-start load with its real reads (demo-first-start.ts). The child
 * gets PATH, HOME, the database and the data mode only; it never runs in the
 * Mac app, so it never sees a launch key.
 *
 * Its paths are marked `turbopackIgnore`: `instrumentation.ts` loads this
 * file, and a path the build cannot follow there copies the whole checkout
 * into the standalone server, past `STANDALONE_NEVER` (docs/mac-app.md).
 */
export const startDemoFirstStart = (): void => {
  const env = serverEnv();
  void loadDemoIfMissing({
    facts: async () => ({
      dataMode: env.DATA_MODE,
      appMode: isAppMode(env),
      demoPeople:
        env.DATA_MODE === "synthetic"
          ? await database()
              .subject.count({ where: DEMO_SUBJECT_WHERE })
              .catch(() => null)
          : 0,
      archiveOnDisk: existsSync(
        join(/* turbopackIgnore: true */ process.cwd(), DEMO_ARCHIVE_PATH),
      ),
    }),
    runLoad: () =>
      new Promise((resolve) => {
        const child = spawn(/* turbopackIgnore: true */ "bun", [...DEMO_LOAD_ARGS], {
          cwd: /* turbopackIgnore: true */ process.cwd(),
          env: {
            PATH: syntheaEnv(env).childPath,
            HOME: homedir(),
            DATABASE_URL: env.DATABASE_URL,
            DATA_MODE: "synthetic",
            // Never "production", which refuses the local, no-sign-in settings
            // demo:load runs its loads with (scripts/synthea/demo-load.ts).
            NODE_ENV: "development",
          },
          stdio: "ignore",
        });
        child.on("error", () => resolve(127));
        child.on("close", (code) => resolve(code ?? 1));
      }),
    log: (line) => console.warn(line),
  });
};
