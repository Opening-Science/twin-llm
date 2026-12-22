import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

import { unstable_doesMiddlewareMatch } from "next/dist/experimental/testing/server/middleware-testing-utils.js";

import { config } from "./proxy";

/**
 * What the proxy leaves out is answered without the Mac app's launch key
 * (docs/mac-app.md), so it must hold nothing but public files: Next's own,
 * the site icon and the folders of `public/`. These tests fail when a page,
 * a route or a public folder lands where that stops being true.
 */

const ROOT = import.meta.dir;
const proxied = (url: string): boolean => unstable_doesMiddlewareMatch({ config, url });

/** Paths under app/ that may skip the proxy, and why. */
const SKIP_ALLOWED: Readonly<Record<string, string>> = {
  "/favicon.ico": "the site icon, a static file",
};

/** The layouts that read data, each checking the key before any read, as a second guard. */
// The layouts that read data. The root layout reads none, and is drawn
// while the site is built, where the server's settings are not read.
const GATED_LAYOUTS: string[] = [
  "app/(shell)/layout.tsx",
  "app/(shell)/t/[threadId]/layout.tsx",
];

const filesUnder = (dir: string): readonly string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? filesUnder(join(dir, entry.name)) : [join(dir, entry.name)],
  );

const appFiles = filesUnder(join(ROOT, "app")).map((file) =>
  relative(ROOT, file).split(sep).join("/"),
);

const ROUTE_FILE = /\/(page|route)\.(tsx?|jsx?)$/;
/** Metadata files Next serves at their own path. */
const METADATA_FILE =
  /\/(favicon|icon\d*|apple-icon\d*|opengraph-image\d*|twitter-image\d*|sitemap|robots|manifest)\.[a-z]+$/;
const METADATA_PATH: Readonly<Record<string, string>> = {
  sitemap: "sitemap.xml",
  robots: "robots.txt",
  manifest: "manifest.webmanifest",
};

/**
 * The URL path of a file under app/, groups and slots dropped, and each
 * dynamic segment filled with a value that ends like a file, as `/docs/x.csv`.
 */
const urlPath = (file: string): string => {
  const parts = file.split("/").slice(1);
  const name = parts.pop() ?? "";
  const dirs = parts
    .filter((part) => !/^\(.*\)$/.test(part) && !part.startsWith("@"))
    .map((part) => (part.startsWith("[") ? "x.csv" : part));
  if (ROUTE_FILE.test(`/${name}`)) return `/${dirs.join("/")}`;
  const [stem = "", ext = ""] = name.split(".");
  const served = /^(ts|tsx|js|jsx)$/.test(ext) ? (METADATA_PATH[stem] ?? stem) : name;
  return `/${[...dirs, served].join("/")}`;
};

describe("what the proxy, and so the launch key, leaves out", () => {
  test("a path's ending does not decide it", () => {
    expect(proxied("/docs/x.csv")).toBe(true);
    expect(proxied("/t/abc.zip")).toBe(true);
    expect(proxied("/docs/images/x.svg")).toBe(true);
    expect(proxied("/api/x.csv")).toBe(true);
    expect(proxied("/_next/static/chunks/x.js")).toBe(false);
    expect(proxied("/fonts/x.woff2")).toBe(false);
  });

  test("every page and route under app/ passes the proxy, whatever fills its segments", () => {
    const skipped = appFiles
      .filter((file) => ROUTE_FILE.test(file) || METADATA_FILE.test(file))
      .map(urlPath)
      .filter((path) => !path.startsWith("/api/gbd/imports"))
      .filter((path) => !proxied(path) && !(path in SKIP_ALLOWED));
    expect(skipped).toEqual([]);
  });

  test("the folders it leaves out are exactly those of public/", () => {
    for (const entry of readdirSync(join(ROOT, "public"))) {
      expect(proxied(`/${entry}/x.png`)).toBe(false);
    }
    expect(proxied("/brandx/x.png")).toBe(true);
    expect(proxied("/favicon.ico")).toBe(false);
    expect(appFiles).toContain("app/favicon.ico");
  });

  test.each(GATED_LAYOUTS)("%s checks the key before it reads anything", (file) => {
    const source = readFileSync(join(ROOT, file), "utf8");
    const body = source.slice(source.indexOf("export default"));
    const gate = body.indexOf("await launchCookieRefused()");
    expect(gate).toBeGreaterThan(-1);
    expect(body.indexOf("await ")).toBe(gate);
  });
});
