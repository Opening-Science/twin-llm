import { type PinnedFile } from "./pinned-files";

/**
 * The anatomy manifest a standalone build writes for the Mac app
 * (docs/mac-app.md, "Anatomy files"): every pinned file, and how the app gets
 * it. Which files ship inside the app is a build setting, so a licence
 * decision changes a setting, not code. Pure.
 *
 * - bundled: inside the app; its launcher copies it into the anatomy dir.
 * - fetch: the launcher downloads it from `url` and checks size and SHA-256.
 * - unavailable: made or copied here only, or held back until its licence
 *   is settled; the app goes without it.
 */
export type Delivery = "bundled" | "fetch" | "unavailable";

export type ManifestFile = Readonly<{
  id: string;
  name: string;
  fileName: string;
  url: string | null;
  sha256: string;
  bytes: number;
  sizeIsCap: boolean;
  redirectHosts: readonly string[];
  attribution: string;
  licenceUrl: string | null;
  delivery: Delivery;
}>;

export type AnatomyManifest = Readonly<{ version: 1; files: readonly ManifestFile[] }>;

/**
 * Held back from the app until their licence is settled (docs/anatomy.md):
 * BodyParts3D's written relicence confirmation is pending, and the glucose
 * particles are baked along its vessels. The peripheral nerves are CC BY-SA
 * 4.0 (Z-Anatomy) and stay out of the apps until their licence is decided,
 * though they now have a download. The website is not affected.
 */
export const LICENCE_PENDING: readonly string[] = [
  "bodyparts3d",
  "glucose-particles",
  "nerves.hra-f",
  "nerves.hra-m",
];

/** The ids in a comma list such as `TWINLLM_ANATOMY_BUNDLED=hra-f,hra-m`. */
export const parseIdList = (value: string | undefined): readonly string[] =>
  (value ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter((id) => id !== "");

export const deliveryOf = (
  pin: PinnedFile,
  bundled: ReadonlySet<string>,
  withheld: ReadonlySet<string>,
): Delivery =>
  bundled.has(pin.id)
    ? "bundled"
    : withheld.has(pin.id) || pin.url === null
      ? "unavailable"
      : "fetch";

/**
 * `bundledIds` ship inside the app; `withheldIds` (by default the licence-
 * pending files) are neither shipped nor downloaded, unless also bundled.
 * Throws on an id that names no pinned file, so a typo never ships quietly.
 */
export const anatomyManifest = (
  pins: readonly PinnedFile[],
  bundledIds: readonly string[],
  withheldIds: readonly string[] = LICENCE_PENDING,
): AnatomyManifest => {
  const known = new Set(pins.map(({ id }) => id));
  for (const [setting, ids] of [
    ["TWINLLM_ANATOMY_BUNDLED", bundledIds],
    ["TWINLLM_ANATOMY_WITHHELD", withheldIds],
  ] as const) {
    const unknown = ids.filter((id) => !known.has(id));
    if (unknown.length > 0) {
      throw new Error(
        `${setting} names no anatomy file: ${unknown.join(", ")}. Known: ${[...known].join(", ")}.`,
      );
    }
  }
  const bundled = new Set(bundledIds);
  const withheld = new Set(withheldIds);
  return {
    version: 1,
    files: pins.map((pin) => ({
      id: pin.id,
      name: pin.name,
      fileName: pin.fileName,
      url: pin.url,
      sha256: pin.sha256,
      bytes: pin.bytes,
      sizeIsCap: pin.sizeIsCap === true,
      redirectHosts: pin.redirectHosts ?? [],
      attribution: pin.attribution,
      licenceUrl: pin.licenceUrl,
      delivery: deliveryOf(pin, bundled, withheld),
    })),
  };
};
