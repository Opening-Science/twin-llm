import { createHash } from "node:crypto";
import { readdir, readFile, stat } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";

import { isFilePath, parseManifest, SCAN_ID, type ScanManifest } from "./manifest";

/**
 * Reads the prepared open-data scans from one folder (SCAN_VIEWER_DIR, or
 * data/scans). Only folders with a valid `manifest.json` count, only files the
 * manifest lists are read, and a file is handed out only when its SHA-256
 * matches the manifest. Nothing here is personal: open data only.
 */

export const DEFAULT_SCAN_DIR = "data/scans";
/** The whole folder stays small; one file is far smaller still. */
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const MAX_MANIFEST_BYTES = 256 * 1024;

export const resolveScanDir = (configured: string | null, cwd: string): string =>
  configured === null
    ? join(cwd, DEFAULT_SCAN_DIR)
    : isAbsolute(configured)
      ? configured
      : resolve(cwd, configured);

export type ScanEntry =
  | Readonly<{ id: string; ok: true; manifest: ScanManifest }>
  | Readonly<{ id: string; ok: false; reason: string }>;

export type ScanList =
  | Readonly<{ state: "missing" }>
  | Readonly<{ state: "ready"; scans: readonly ScanEntry[] }>;

export const readManifest = async (dir: string, id: string): Promise<ScanEntry> => {
  if (!SCAN_ID.test(id)) return { id, ok: false, reason: "not a scan folder name" };
  let text: string;
  try {
    const path = join(dir, id, "manifest.json");
    const info = await stat(path);
    if (!info.isFile() || info.size > MAX_MANIFEST_BYTES) {
      return { id, ok: false, reason: "manifest.json is missing or too large" };
    }
    text = await readFile(path, "utf8");
  } catch {
    return { id, ok: false, reason: "manifest.json is missing" };
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { id, ok: false, reason: "manifest.json is not valid JSON" };
  }
  const parsed = parseManifest(json);
  if (!parsed.ok) return { id, ok: false, reason: parsed.reason };
  if (parsed.manifest.id !== id) {
    return { id, ok: false, reason: "manifest id does not match its folder" };
  }
  return { id, ok: true, manifest: parsed.manifest };
};

export const listScans = async (dir: string): Promise<ScanList> => {
  let names: string[];
  try {
    const entries = await readdir(dir, { withFileTypes: true });
    names = entries
      .filter((entry) => entry.isDirectory() && SCAN_ID.test(entry.name))
      .map((entry) => entry.name)
      .sort();
  } catch {
    return { state: "missing" };
  }
  const scans = await Promise.all(names.map((name) => readManifest(dir, name)));
  // A folder without a manifest is not a scan; a broken manifest is shown as broken.
  const kept = scans.filter(
    (scan) => scan.ok || scan.reason !== "manifest.json is missing",
  );
  return kept.length === 0 ? { state: "missing" } : { state: "ready", scans: kept };
};

export type ScanFile =
  | Readonly<{ state: "ok"; bytes: Uint8Array<ArrayBuffer>; sha256: string }>
  | Readonly<{ state: "not-found" }>
  | Readonly<{ state: "mismatch" }>;

/** Checked files, keyed by path, size and change time, so a slice is hashed once. */
const checked = new Map<string, string>();

export const readScanFile = async (
  dir: string,
  id: string,
  path: string,
): Promise<ScanFile> => {
  if (!SCAN_ID.test(id) || !isFilePath(path)) return { state: "not-found" };
  const entry = await readManifest(dir, id);
  if (!entry.ok) return { state: "not-found" };
  const expected = entry.manifest.files[path];
  if (expected === undefined) return { state: "not-found" };
  const full = join(dir, id, path);
  try {
    const info = await stat(full);
    if (!info.isFile()) return { state: "not-found" };
    if (info.size > MAX_FILE_BYTES) return { state: "mismatch" };
    const key = `${full}\0${info.size}\0${info.mtimeMs}`;
    const bytes = new Uint8Array(await readFile(full));
    const sha256 = checked.get(key) ?? createHash("sha256").update(bytes).digest("hex");
    if (sha256 !== expected) return { state: "mismatch" };
    checked.set(key, sha256);
    return { state: "ok", bytes, sha256 };
  } catch {
    return { state: "not-found" };
  }
};
