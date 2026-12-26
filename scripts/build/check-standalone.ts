/**
 * After `next build`: with TWINLLM_STANDALONE=1, reads what the build copied
 * into `.next/standalone` and fails when it holds anything the server has no
 * use for (docs/mac-app.md). The Mac app carries that folder whole, so a
 * stray one would ship: unpacked synthetic people, a `.env` file, or, in a
 * checkout that has them, a person's own data. `STANDALONE_NEVER` in
 * next.config.ts is not enough alone, because Next does not apply it to
 * `instrumentation.ts`. Names paths only and reads no file's content.
 * Without TWINLLM_STANDALONE=1 it does nothing.
 */
import { existsSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Everything the server needs at the top of the folder; any other name is a stray. */
export const STANDALONE_TOP: ReadonlySet<string> = new Set([
  ".next",
  "anatomy-manifest.json",
  "app",
  "docs",
  "evaluation",
  "features",
  "node_modules",
  "package.json",
  "packages",
  "public",
  "scripts",
  "server.js",
  "skills",
]);

/** Never carried at any depth outside `node_modules` and `.next`. */
const NEVER: readonly RegExp[] = [
  // Runs, cached answers, and the raters' salts and keys (all gitignored).
  /^evaluation\/(?:runs|cache|rater-sets|rater-sheets)(?:\/|$)/,
  /\.test\.tsx?$/,
  /\.(?:pem|key|p12)$/i,
  // Meshes and point clouds may be scans; the Recap's own objects are not.
  /^(?!public\/).*\.(?:glb|gltf|ply|obj|stl|fbx|usdz|e57|pcd|las|laz)(?:\.enc)?$/i,
  /(?:^|\/)\.env(?:\.|$)/,
  /(?:^|\/)\.synthea(?:\/|$)/,
  /(?:^|\/)data\/real(?:\/|$)/,
];

/** Packages the server never loads: the image optimizer's, which is off here. */
const UNUSED_PACKAGES: ReadonlySet<string> = new Set(["sharp", "@img"]);

/** Folders whose own files are third-party or built, so they are not walked. */
const NOT_WALKED: ReadonlySet<string> = new Set(["node_modules", ".next"]);

/** Whether a path of the folder, written with `/`, has no place in it. */
export const isStray = (path: string): boolean => {
  const [top = ""] = path.split("/");
  return !STANDALONE_TOP.has(top) || NEVER.some((pattern) => pattern.test(path));
};

export type Entry = Readonly<{ name: string; isFolder: boolean; isLink: boolean }>;

/**
 * The strays, sorted, each folder named once and not opened. A link is a stray
 * too: what it points at may not be in the folder, or may be anything.
 */
export const strayPaths = (
  list: (path: string) => readonly Entry[],
  path = "",
): readonly string[] =>
  [...list(path)]
    .sort((a, b) => (a.name < b.name ? -1 : 1))
    .flatMap(({ name, isFolder, isLink }) => {
      const child = path === "" ? name : `${path}/${name}`;
      if (isStray(child) || isLink) return [child];
      return isFolder && !(path === "" && NOT_WALKED.has(name))
        ? strayPaths(list, child)
        : [];
    });

const SHOWN = 20;

/** Unused packages that were copied all the same. */
export const strayPackages = (
  list: (path: string) => readonly Entry[],
): readonly string[] =>
  list("")
    .filter(({ name }) => name === "node_modules")
    .flatMap(({ name }) => list(name))
    .filter(({ name }) => UNUSED_PACKAGES.has(name))
    .map(({ name }) => `node_modules/${name}`);

/** The failure in words, or null when the folder holds only what it should. */
export const strayMessage = (strays: readonly string[]): string | null =>
  strays.length === 0
    ? null
    : [
        "The standalone build copied files the server has no use for. Do not ship it.",
        ...strays.slice(0, SHOWN).map((path) => `  ${path}`),
        ...(strays.length > SHOWN
          ? [`  and ${String(strays.length - SHOWN)} more`]
          : []),
        "A path the build cannot follow copies the whole project: mark it with",
        "/* turbopackIgnore: true */ (docs/mac-app.md). Next copies .env and",
        ".env.production by itself: build in a checkout without them.",
      ].join("\n");

export type CheckDeps = Readonly<{
  env: Readonly<Record<string, string | undefined>>;
  root: string;
  exists: (path: string) => boolean;
  list: (path: string) => readonly Entry[];
}>;

/** What is wrong with the standalone folder, or null. */
export const checkStandalone = (deps: CheckDeps): string | null => {
  if (deps.env.TWINLLM_STANDALONE !== "1") return null;
  const folder = join(deps.root, ".next", "standalone");
  if (!deps.exists(join(folder, "server.js"))) {
    return "TWINLLM_STANDALONE=1, but the build wrote no .next/standalone/server.js.";
  }
  const list = (path: string) => deps.list(join(folder, path));
  return strayMessage([...strayPaths(list), ...strayPackages(list)]);
};

export const listFolder = (path: string): readonly Entry[] =>
  readdirSync(path, { withFileTypes: true }).map((entry) => ({
    name: entry.name,
    isFolder: entry.isDirectory(),
    isLink: entry.isSymbolicLink(),
  }));

const isMain = Boolean((import.meta as { main?: boolean }).main);

if (isMain) {
  const problem = checkStandalone({
    env: process.env,
    root: resolve(dirname(fileURLToPath(import.meta.url)), "../.."),
    exists: existsSync,
    list: listFolder,
  });
  if (problem !== null) {
    process.stderr.write(`${problem}\n`);
    process.exitCode = 1;
  }
}
