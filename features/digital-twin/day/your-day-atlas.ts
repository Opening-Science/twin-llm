import { ATLASES, DEFAULT_ATLAS_ID, type AtlasId } from "@/packages/anatomy/manifest";

import { type AnatomyLoad } from "../anatomy/anatomy-state";
import { atlasForBody, atlasSexNote, type BodySex } from "../anatomy/atlas-sex";

/**
 * Your Day's organ atlas for a body whose sex is male or not known (a scan),
 * and the fallback when the female one cannot load.
 */
export const YOUR_DAY_ORGAN_ATLAS = "hra-m" satisfies AtlasId;

/** Whether this atlas has HRA organ groups to pick, frame and light. */
export const isOrganAtlas = (id: AtlasId): boolean => ATLASES[id].scheme === "hra";

/**
 * The atlases Your Day tries, in order. The organ view picks as Your Twin does
 * (`atlasForBody`): HRA female for a female body, HRA male otherwise. The
 * organ ids, halo systems, vessel particles and camera framing all read the
 * loaded atlas, so they work on either HRA. If HRA female fails to load the
 * female body falls back to HRA male, and the viewer says so; BodyParts3D is
 * the last resort for any body, as before. Twin Recap keeps BodyParts3D alone.
 */
export const yourDayAtlasChain = (
  sex: BodySex | null,
  organView: boolean,
): readonly AtlasId[] =>
  organView
    ? [
        ...new Set<AtlasId>([
          atlasForBody(sex, YOUR_DAY_ORGAN_ATLAS, null),
          YOUR_DAY_ORGAN_ATLAS,
          DEFAULT_ATLAS_ID,
        ]),
      ]
    : [DEFAULT_ATLAS_ID];

/** The first atlas in `chain` that has not failed; the last one once all have. */
export const yourDayAtlas = (
  chain: readonly AtlasId[],
  failed: ReadonlySet<AtlasId>,
): AtlasId => chain.find((id) => !failed.has(id)) ?? chain.at(-1) ?? DEFAULT_ATLAS_ID;

/** Nothing failed yet: the chain starts at the body's own atlas. */
export const NO_FAILED_ATLASES: ReadonlySet<AtlasId> = new Set();

/**
 * Whether a Try again loads the atlases again: one failed (a failure is
 * otherwise kept until the page reloads), or the vessels found no place for
 * the particles. A retry clears the failures, so the chain starts again at
 * the body's own atlas (#1069).
 */
export const yourDayAtlasNeedsRetry = ({
  failed,
  status,
  vesselsPlaced,
}: Readonly<{
  failed: ReadonlySet<AtlasId>;
  status: AnatomyLoad["kind"];
  vesselsPlaced: boolean;
}>): boolean => failed.size > 0 || status === "error" || !vesselsPlaced;

/**
 * What the stage hears: "failed" only when every atlas failed to load, the
 * one case a Try again can mend; no WebGL or a lost context is "unavailable".
 */
export const yourDayAvailability = ({
  webgl,
  contextLost,
  status,
  drawnHere,
}: Readonly<{
  webgl: boolean;
  contextLost: boolean;
  status: AnatomyLoad["kind"];
  /** The first frame is drawn, for the current camera handoff. */
  drawnHere: boolean;
}>): "loading" | "ready" | "unavailable" | "failed" =>
  !webgl || contextLost
    ? "unavailable"
    : status === "error"
      ? "failed"
      : status === "ready" && drawnHere
        ? "ready"
        : "loading";

/** Your Twin's note when the atlas donor and the body differ, from what failed here. */
export const yourDayAtlasNote = (
  sex: BodySex | null,
  atlasId: AtlasId,
  failed: ReadonlySet<AtlasId>,
): string | null =>
  atlasSexNote(sex, atlasId, {
    bodyparts3d: !failed.has("bodyparts3d"),
    "hra-f": !failed.has("hra-f"),
    "hra-m": !failed.has("hra-m"),
  });
