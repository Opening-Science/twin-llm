import { type AtlasGroup, type PartView } from "@/packages/anatomy/highlight";
import { type AtlasScheme } from "@/packages/anatomy/manifest";
import {
  ORGAN_GROUPS,
  TWIN_FOCUS_ORGANS,
  twinFocus,
  type TwinFocusOrgan,
} from "@/packages/anatomy/twin-focus";

import { organsViewOn } from "./anatomy/anatomy-state";
import { YOUR_TWIN_PATH } from "./digital-twin-paths";
import { pickTarget, type Picked } from "./environment/pick-part";

/**
 * The Body page's own address for one organ, `/digital-twin?focus=liver`: it
 * opens Organs with that organ lit and its card open, as a tap on it would.
 * Read once on opening; after that the viewer is the person's.
 */
export const TWIN_FOCUS_PARAM = "focus";

export const twinOrganHref = (organ: TwinFocusOrgan): string =>
  `${YOUR_TWIN_PATH}?${new URLSearchParams({ [TWIN_FOCUS_PARAM]: organ }).toString()}`;

/** The organ an address names; null for none, an unknown one or several, so Body opens as usual. */
export const linkedOrgan = (
  value: string | readonly string[] | undefined,
): TwinFocusOrgan | null => TWIN_FOCUS_ORGANS.find((organ) => organ === value) ?? null;

/**
 * What a tap on the organ would have picked on the loaded atlas: on HRA the
 * organ's own group (the whole brain, not the chiasm); BodyParts3D is one mesh
 * per system, so there its system. Null when the atlas has no such part. No
 * ray met it, so there is no point for a dot.
 */
export const organPick = (
  organ: TwinFocusOrgan,
  scheme: AtlasScheme,
  parts: readonly PartView[],
  groups: readonly AtlasGroup[],
): Picked | null => {
  const part =
    scheme === "hra"
      ? ORGAN_GROUPS[organ]
          .map((group) => parts.find((each) => each.group === group))
          .find((each) => each !== undefined)
      : parts.find(
          (each) => each.layer === "organs" && each.system === twinFocus(organ).system,
        );
  return part
    ? {
        target: pickTarget({ ...part, ontologyId: null }, groups),
        heart: false,
        point: null,
      }
    : null;
};

/**
 * What to do with a linked organ now. It waits until the body and its atlas are
 * settled, as a card closes when either changes; it is dropped once the person
 * has gone elsewhere, so a slow load never takes the view from them.
 */
export const linkStep = ({
  settled,
  targetDepth,
  ctShown,
  taken,
}: Readonly<{
  /** The person, the body's sex and the atlas for it are known, and the atlas is loaded. */
  settled: boolean;
  targetDepth: number;
  ctShown: boolean;
  /** Something else is picked or lit. */
  taken: boolean;
}>): "wait" | "open" | "drop" => {
  if (taken || !organsViewOn(targetDepth, ctShown)) return "drop";
  return settled ? "open" : "wait";
};
