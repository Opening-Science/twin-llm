import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

import type { NextConfig } from "next";

import { dirtyFlag, parseCommit } from "./infrastructure/build-stamp";
import { PROXY_BODY_LIMIT } from "./infrastructure/proxy-body-limit";

/**
 * The open-twin provider packages ship TypeScript sources, so Next compiles
 * them along with the app.
 *
 * There is deliberately no analytics proxy route here: when browser analytics
 * are enabled the PostHog client talks to its own host, so requests to it
 * never carry this app's cookies.
 */
const OPEN_TWIN_SOURCE_PACKAGES = [
  "@open-twin/fhir-core",
  "@open-twin/provider-google-health",
  "@open-twin/provider-oura",
  "@open-twin/provider-whoop",
];

/** Output of a git command, or null outside a checkout or without git. */
const git = (...args: string[]): string | null => {
  try {
    return execFileSync("git", args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return null;
  }
};

/**
 * What the Lab page's Provenance card reports (`buildInfo()` in
 * infrastructure/env.ts): the version, the commit and whether the tree was
 * clean (or unknown when git could not say), as they were when this build was
 * made. Written in at build time, so a running server reports what it was
 * built from; the card compares it with the checkout on disk now to say when
 * a rebuild is needed.
 */
const BUILD_ENV = {
  TWINLLM_APP_VERSION: String(
    (JSON.parse(readFileSync("package.json", "utf8")) as { version?: unknown }).version ??
      "",
  ),
  TWINLLM_BUILD_COMMIT: parseCommit(git("rev-parse", "HEAD")) ?? "",
  TWINLLM_BUILD_DIRTY: dirtyFlag(git("status", "--porcelain")),
};

/**
 * Sent with every response: no page of the app may be shown inside a frame,
 * on another site or on its own, so a page elsewhere cannot lay its own
 * buttons over ours. Nothing in the app frames itself.
 */
export const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
] as const;

const config = {
  transpilePackages: OPEN_TWIN_SOURCE_PACKAGES,
  env: BUILD_ENV,
  headers: async () => [{ source: "/:path*", headers: [...SECURITY_HEADERS] }],
  // In dev mode Next prints every server action with its arguments, so the
  // server's log would hold the questions, notes and answers a person types.
  logging: { serverFunctions: false },
  experimental: {
    // proxy.ts runs on every API route but the GBD upload, and Next buffers a
    // request body for it only up to this size, then passes the route a
    // silently cut body. Imports on Customize · Data take files up to 50 MB
    // plus the multipart envelope (docs/personal-data.md); the route refuses
    // anything larger itself. The GBD upload is left out of the proxy so its
    // body streams unbuffered, up to 1 GB (docs/gbd.md, #434). BodyLoop uploads
    // refuse a body that reaches this limit with a 413 (infrastructure/proxy-body-limit.ts).
    proxyClientMaxBodySize: PROXY_BODY_LIMIT,
  },
} satisfies NextConfig;

/**
 * Paths a standalone build never carries (see `nextConfigFor`). Next applies
 * this list to pages and routes only, not to `instrumentation.ts`, so
 * `scripts/build/check-standalone.ts` also reads what was really copied and
 * fails the build on anything the server has no use for.
 */
export const STANDALONE_NEVER = [
  // Personal data, scans and everything downloaded. The app's packaging puts
  // the anatomy files it ships in place itself.
  "data/**",
  // Unpacked synthetic people, for `demo:load` and the command line.
  ".synthea/**",
  "evaluation/runs/**",
  "evaluation/cache/**",
  "evaluation/rater-sets/**",
  "evaluation/rater-sheets/**",
  ".env*",
  // The made-up test files: the data import routes' trace reaches them, but
  // the app never reads them.
  "tests/**",
  "**/*.test.ts",
  "**/*.test.tsx",
  // The image optimizer's library, with its LGPL binaries: the optimizer is
  // off in this build, so nothing loads it.
  "node_modules/sharp/**",
  "node_modules/@img/**",
] as const;

/**
 * With `TWINLLM_STANDALONE=1` the build also writes `.next/standalone`: a
 * server with only the node_modules it traced, for the Mac app to carry
 * (docs/mac-app.md). Files the app reads at run
 * time that no import names (data/anatomy, the open-twin packages, which are
 * symlinks into .open-twin) are not traced, so the app's packaging copies
 * them. Without the setting nothing changes.
 */
export const nextConfigFor = (
  env: Readonly<Record<string, string | undefined>>,
): NextConfig =>
  env.TWINLLM_STANDALONE === "1"
    ? {
        ...config,
        output: "standalone",
        // Never carried, whatever a page or route traces: data folders, evaluation
        // runs and their answer cache, local settings with secrets, and tests.
        // "next-server" is Next's own server, which it traces apart from the
        // pages and which is where the image optimizer's library comes in.
        outputFileTracingExcludes: {
          "/*": [...STANDALONE_NEVER],
          "next-server": [...STANDALONE_NEVER],
        },
        // The app's bundle is read-only, and Next writes its caches into
        // `.next/cache` inside it: the image optimizer's (every image is
        // local, so it gains nothing) and the page and fetch cache's, which
        // stays in memory instead.
        images: { unoptimized: true },
        experimental: { ...config.experimental, isrFlushToDisk: false },
      }
    : config;

export default nextConfigFor(process.env);
