import { describe, expect, test } from "bun:test";
import { join } from "node:path";

/**
 * Scans of people never go into git (#614, docs/vitronic-reference-scans.md).
 * A mesh or point cloud in the tree, sealed or not, is refused outright; the synthetic mesh the
 * tests need is built in code (`packages/vitronic/tiny-glb.ts`), so none is
 * allowed here. BodyLoop measurement exports are refused under any name that
 * says what they are.
 *
 * One exception (#1030): the Twin Recap's own objects, made in Blender by us
 * with no scan or person data. A GLB may sit directly in
 * `public/recap/objects/` only when `manifest.json` there lists its name, its
 * SHA-256 and its origin: either made from nothing outside, or built from a
 * stated outside source, in which case the entry names that source and its
 * licence (and NOTICE and PROVENANCE.md credit it). Anything unlisted, changed
 * since it was listed, named like a scan or vague about its origin still
 * fails, and every other format stays refused there.
 */
const REPO = join(import.meta.dir, "../..");

const SCAN_EXTENSIONS = [
  "glb",
  "glb.enc",
  "gltf",
  "ply",
  "obj",
  "stl",
  "fbx",
  "usdz",
  "e57",
  "pcd",
  "las",
  "laz",
] as const;

const SCAN_FILE = new RegExp(
  `\\.(${SCAN_EXTENSIONS.map((extension) => extension.replace(".", "\\.")).join("|")})$`,
  "i",
);
const MEASUREMENT_EXPORT = /(^|\/)(measurements|viatar[-_]?\d*|bodyloop[^/]*)\.json$/i;

export const OWN_OBJECTS_DIR = "public/recap/objects/";
export const OWN_OBJECT_ORIGIN = "made in Blender by us, no scan or person data";
export const OUTSIDE_SOURCE_ORIGIN =
  "made in Blender by us from the stated outside source, no scan or person data";
const SCAN_LIKE_NAME =
  /scan|avatar|viatar|bodyloop|vitronic|lidar|person|subject|patient|body/i;

export type ManifestEntry = Readonly<{
  name: string;
  sha256: string;
  origin: string;
  source?: string;
  licence?: string;
}>;

export type ObjectManifest = Readonly<{ files: readonly ManifestEntry[] }>;

const stated = (value: string | undefined): boolean =>
  value !== undefined && value.trim() !== "";

/** What is wrong with an entry's stated origin, if anything. */
const originIssue = (entry: ManifestEntry): string | undefined => {
  if (entry.origin === OWN_OBJECT_ORIGIN)
    return entry.source === undefined && entry.licence === undefined
      ? undefined
      : "own object names an outside source";
  if (entry.origin === OUTSIDE_SOURCE_ORIGIN)
    return stated(entry.source) && stated(entry.licence)
      ? undefined
      : "outside source without its source and licence";
  return "origin not stated";
};

/**
 * Which tracked meshes break the rule: every mesh outside the Recap objects
 * folder, and inside it any file that is not a listed, unchanged, honestly
 * named GLB.
 */
export const meshIssues = (
  files: readonly string[],
  manifest: ObjectManifest,
  sha256Of: (file: string) => string,
): readonly string[] =>
  files
    .filter((file) => SCAN_FILE.test(file))
    .flatMap((file) => {
      const name = file.slice(OWN_OBJECTS_DIR.length);
      const own =
        file.startsWith(OWN_OBJECTS_DIR) && !name.includes("/") && /\.glb$/i.test(name);
      if (!own) return [`${file}: meshes are refused here`];
      if (SCAN_LIKE_NAME.test(name)) return [`${file}: named like a scan`];
      const entry = manifest.files.find((listed) => listed.name === name);
      if (entry === undefined) return [`${file}: not in the manifest`];
      const issue = originIssue(entry);
      if (issue !== undefined) return [`${file}: ${issue}`];
      return sha256Of(file) === entry.sha256 ? [] : [`${file}: hash does not match`];
    });

const sha256OfFile = (file: string): string =>
  new Bun.CryptoHasher("sha256")
    .update(Bun.spawnSync(["git", "show", `:${file}`], { cwd: REPO }).stdout)
    .digest("hex");

const tracked = (): string[] =>
  Bun.spawnSync(["git", "ls-files", "-z"], { cwd: REPO })
    .stdout.toString()
    .split("\0")
    .filter((file) => file !== "");

describe("no scans in git", () => {
  test("git tracks files at all here", () => {
    expect(tracked().length).toBeGreaterThan(100);
  });

  test("no mesh or point cloud is tracked, bar our listed Recap objects", async () => {
    const manifest = (await Bun.file(
      join(REPO, OWN_OBJECTS_DIR, "manifest.json"),
    ).json()) as ObjectManifest;
    expect(meshIssues(tracked(), manifest, sha256OfFile)).toEqual([]);
  });

  describe("the Recap objects exception", () => {
    const listed: ObjectManifest = {
      files: [{ name: "heart.glb", sha256: "abc", origin: OWN_OBJECT_ORIGIN }],
    };
    const hashes = (file: string) => (file.endsWith("heart.glb") ? "abc" : "other");

    test("a listed GLB with its hash passes", () => {
      expect(meshIssues(["public/recap/objects/heart.glb"], listed, hashes)).toEqual([]);
    });

    test("an unlisted GLB fails", () => {
      expect(meshIssues(["public/recap/objects/cup.glb"], listed, hashes)).toEqual([
        "public/recap/objects/cup.glb: not in the manifest",
      ]);
    });

    test("a GLB changed since it was listed fails", () => {
      expect(
        meshIssues(["public/recap/objects/heart.glb"], listed, () => "edited"),
      ).toEqual(["public/recap/objects/heart.glb: hash does not match"]);
    });

    test("a scan-named file fails even when listed", () => {
      const scan: ObjectManifest = {
        files: [{ name: "body_scan.glb", sha256: "other", origin: OWN_OBJECT_ORIGIN }],
      };
      expect(meshIssues(["public/recap/objects/body_scan.glb"], scan, hashes)).toEqual([
        "public/recap/objects/body_scan.glb: named like a scan",
      ]);
    });

    test("a listing without the stated origin fails", () => {
      const vague: ObjectManifest = {
        files: [{ name: "heart.glb", sha256: "abc", origin: "from somewhere" }],
      };
      expect(meshIssues(["public/recap/objects/heart.glb"], vague, hashes)).toEqual([
        "public/recap/objects/heart.glb: origin not stated",
      ]);
    });

    const globe = (fields: Partial<ManifestEntry>): ObjectManifest => ({
      files: [
        {
          name: "globe.glb",
          sha256: "abc",
          origin: OUTSIDE_SOURCE_ORIGIN,
          source: "Natural Earth 1:110m land",
          licence: "public domain",
          ...fields,
        },
      ],
    });
    const globeHash = () => "abc";

    test("an outside-source GLB naming its source and licence passes", () => {
      expect(
        meshIssues(["public/recap/objects/globe.glb"], globe({}), globeHash),
      ).toEqual([]);
    });

    test("an outside-source GLB missing its source or licence fails", () => {
      const missing = [
        globe({ source: undefined }),
        globe({ licence: undefined }),
        globe({ source: " " }),
        globe({ licence: "" }),
      ];
      expect(
        missing.flatMap((manifest) =>
          meshIssues(["public/recap/objects/globe.glb"], manifest, globeHash),
        ),
      ).toEqual(
        missing.map(
          () =>
            "public/recap/objects/globe.glb: outside source without its source and licence",
        ),
      );
    });

    test("an own object that also names an outside source fails", () => {
      expect(
        meshIssues(
          ["public/recap/objects/globe.glb"],
          globe({ origin: OWN_OBJECT_ORIGIN }),
          globeHash,
        ),
      ).toEqual(["public/recap/objects/globe.glb: own object names an outside source"]);
    });

    test("other formats, subfolders and other folders stay refused", () => {
      expect(
        meshIssues(
          [
            "public/recap/objects/heart.ply",
            "public/recap/objects/sub/heart.glb",
            "public/other/heart.glb",
          ],
          listed,
          hashes,
        ),
      ).toEqual([
        "public/recap/objects/heart.ply: meshes are refused here",
        "public/recap/objects/sub/heart.glb: meshes are refused here",
        "public/other/heart.glb: meshes are refused here",
      ]);
    });

    test("git ignores everything there but a GLB directly in the folder", () => {
      const check = (path: string) =>
        Bun.spawnSync(["git", "check-ignore", "-q", "--no-index", path], { cwd: REPO })
          .exitCode;
      expect(check("public/recap/objects/new.glb")).toBe(1);
      expect(check("public/recap/objects/new.ply")).toBe(0);
      expect(check("public/recap/objects/sub/new.glb")).toBe(0);
    });
  });

  test("no BodyLoop measurement export is tracked", () => {
    expect(tracked().filter((file) => MEASUREMENT_EXPORT.test(file))).toEqual([]);
  });

  test("the scanner's data folder stays ignored", () => {
    const ignored = Bun.spawnSync(
      ["git", "check-ignore", "-q", "data/vitronic/any-user/any.glb"],
      { cwd: REPO },
    );
    expect(ignored.exitCode).toBe(0);
  });

  test("every scan format the tree refuses is ignored anywhere, in any case", () => {
    const mixed = (extension: string) =>
      [...extension]
        .map((char, index) => (index % 2 === 0 ? char.toUpperCase() : char))
        .join("");
    const paths = SCAN_EXTENSIONS.flatMap((extension) =>
      [extension, extension.toUpperCase(), mixed(extension)].map(
        (variant) => `elsewhere/scan.${variant}`,
      ),
    );
    const ignored = Bun.spawnSync(["git", "check-ignore", "--", ...paths], { cwd: REPO })
      .stdout.toString()
      .split("\n")
      .filter((line) => line !== "");
    expect(paths.filter((path) => !ignored.includes(path))).toEqual([]);
  });

  test("a sealed mesh is ignored wherever it lands", () => {
    const ignored = Bun.spawnSync(
      ["git", "check-ignore", "-q", "elsewhere/abc.glb.enc"],
      {
        cwd: REPO,
      },
    );
    expect(ignored.exitCode).toBe(0);
  });
});
