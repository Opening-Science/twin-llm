import { type AtlasGroup, type PartView } from "@/packages/anatomy/highlight";
import {
  ORGAN_GROUPS,
  TWIN_FOCUS_ORGANS,
  type TwinFocusOrgan,
} from "@/packages/anatomy/twin-focus";

import { organsViewOn } from "./anatomy/anatomy-state";
import { DEMO_SUBJECT_ID } from "./demo-subject";
import { YOUR_TWIN_PATH } from "./digital-twin-paths";
import { pickTarget, type Picked } from "./environment/pick-part";

/**
 * The Body page's own address for one organ, `/digital-twin?focus=liver`: it
 * opens Organs with that organ lit and its card open, as a tap on it would.
 * With `subject=demo`, Recap's and Replay's word for it, it opens on the demo
 * body instead of the person the page would show. Read once on opening; after
 * that the viewer is the person's.
 *
 * `/digital-twin?focus=heart&view=ct-reference` opens the CT reference view on
 * that organ instead. Only the female demo body has that view, so it opens there.
 */
export type TwinLink = Readonly<
  | { organ: TwinFocusOrgan; demo: boolean; ct: false }
  | { organ: CtFocusOrgan; demo: true; ct: true }
>;

/** The organs the CT reference view can turn the camera to. */
export const CT_FOCUS_ORGANS = ["heart"] as const satisfies readonly TwinFocusOrgan[];
export type CtFocusOrgan = (typeof CT_FOCUS_ORGANS)[number];

const CT_VIEW = "ct-reference";

export const twinCtHref = (organ: CtFocusOrgan): string =>
  `${YOUR_TWIN_PATH}?${new URLSearchParams({ focus: organ, view: CT_VIEW }).toString()}`;

export const twinOrganHref = (organ: TwinFocusOrgan, { demo = false } = {}): string =>
  `${YOUR_TWIN_PATH}?${new URLSearchParams({
    focus: organ,
    ...(demo ? { subject: DEMO_SUBJECT_ID } : {}),
  }).toString()}`;

/** The address a link was read from, whichever kind it is. */
export const twinLinkHref = (link: TwinLink): string =>
  link.ct ? twinCtHref(link.organ) : twinOrganHref(link.organ, link);

type Param = string | readonly string[] | undefined;

/**
 * The organ an address names, and whether on the demo body. Null for none, an
 * unknown one or several, so Body opens as usual; also for any other subject,
 * which this page cannot open yet: an organ never lights on someone else's body.
 * An unknown view opens Body too. An organ the CT reference cannot turn to opens
 * in the atlas on the demo body.
 */
export const twinLink = ({
  focus,
  subject,
  view,
}: Readonly<{ focus?: Param; subject?: Param; view?: Param }>): TwinLink | null => {
  const organ = TWIN_FOCUS_ORGANS.find((each) => each === focus);
  if (organ === undefined) return null;
  if (subject !== undefined && subject !== DEMO_SUBJECT_ID) return null;
  if (view === undefined) return { organ, demo: subject !== undefined, ct: false };
  if (view !== CT_VIEW) return null;
  const ctOrgan = CT_FOCUS_ORGANS.find((each) => each === organ);
  return ctOrgan === undefined
    ? { organ, demo: true, ct: false }
    : { organ: ctOrgan, demo: true, ct: true };
};

/**
 * What a tap on the organ would have picked on a loaded HRA atlas: the organ's
 * own group (the whole brain, not the chiasm). Null when no such part is
 * loaded, as while the atlas shown before still answers, or on BodyParts3D,
 * whose systems would light other organs (its kidneys are not in the system
 * HRA files them under). No ray met it, so there is no point for a dot.
 */
export const organPick = (
  organ: TwinFocusOrgan,
  parts: readonly PartView[],
  groups: readonly AtlasGroup[],
): Picked | null => {
  const part = ORGAN_GROUPS[organ]
    .map((group) => parts.find((each) => each.group === group))
    .find((each) => each !== undefined);
  return part
    ? {
        target: pickTarget({ ...part, ontologyId: null }, groups),
        heart: false,
        point: null,
      }
    : null;
};

/** Whether the person did something else while the link waited; each start is what the link itself sets. */
export const linkTaken = (
  now: Readonly<{
    /** A part is picked, or something is lit or chosen to be. */
    lit: boolean;
    viewOpen: boolean;
    tab: string | null;
    query: string;
    /** The body walks, dances or follows a day. */
    moving: boolean;
    /** The take-apart slider was moved. */
    apart: boolean;
    /** An atlas without single organs was chosen by hand. */
    otherAtlasChosen: boolean;
  }>,
): boolean =>
  now.lit ||
  now.viewOpen ||
  now.tab !== "parts" ||
  now.query !== "" ||
  now.moving ||
  now.apart ||
  now.otherAtlasChosen;

/**
 * What to do with a linked organ now. It waits until the body is settled, turns
 * to an atlas that has single organs, and opens once the organ is loaded, as a
 * card closes when the body or the atlas changes. It is dropped where no such
 * atlas is installed, and once the person has gone elsewhere, so a slow load
 * never takes the view from them.
 */
export const linkStep = ({
  settled,
  organAtlas,
  loaded,
  targetDepth,
  ctShown,
  taken,
}: Readonly<{
  /** The person, the body's sex and the installed atlases are known. */
  settled: boolean;
  /** The atlas shown has single organs, another one here does, or none does. */
  organAtlas: "shown" | "here" | "missing";
  /** The linked organ is in the atlas loaded now. */
  loaded: boolean;
  targetDepth: number;
  ctShown: boolean;
  /** The person did something else meanwhile. */
  taken: boolean;
}>): "wait" | "atlas" | "open" | "drop" => {
  if (taken || !organsViewOn(targetDepth, ctShown)) return "drop";
  if (!settled) return "wait";
  if (organAtlas === "missing") return "drop";
  if (organAtlas === "here") return "atlas";
  return loaded ? "open" : "wait";
};

/**
 * What to do with a link to the CT reference view now. It waits until it is known
 * who is shown and what is installed, turns to the female demo body, opens the view
 * and, once the build has loaded, turns the camera to the organ. Without the build
 * it goes to the atlas instead. It is dropped once the person has gone elsewhere.
 */
export const ctLinkStep = ({
  settled,
  installed,
  female,
  opened,
  shown,
  loaded,
  failed,
  taken,
}: Readonly<{
  /** The person, the body's sex and the installed files are known. */
  settled: boolean;
  /** The CT build is here. */
  installed: boolean;
  /** The female body is the one shown. */
  female: boolean;
  /** The link has opened the view. */
  opened: boolean;
  /** The view is on screen, whoever opened it. */
  shown: boolean;
  /** The organ is there to turn to. */
  loaded: boolean;
  failed: boolean;
  /** The person did something else meanwhile. */
  taken: boolean;
}>): "wait" | "atlas" | "female" | "open" | "focus" | "drop" => {
  // Opened or closed by hand, the view is the person's.
  if (taken || shown !== opened || (opened && failed)) return "drop";
  if (opened) return loaded ? "focus" : "wait";
  if (!settled) return "wait";
  if (!installed) return "atlas";
  return female ? "open" : "female";
};
