import { ATLASES, type AtlasId, DEFAULT_ATLAS_ID } from "@/packages/anatomy/manifest";

import {
  KIOSK_CREDIT_BODYPARTS3D,
  KIOSK_CREDIT_CHANGES,
  KIOSK_CREDIT_HRA,
  KIOSK_CREDIT_LICENCE,
} from "../kiosk/kiosk-copy";

/** The maker in one short line, and where they publish the models and their terms. */
const MAKERS = {
  bodyparts3d: {
    short: "BodyParts3D © DBCLS",
    href: "https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html",
    full: KIOSK_CREDIT_BODYPARTS3D,
  },
  hra: {
    short: "Human Reference Atlas",
    href: "https://humanatlas.io/",
    full: KIOSK_CREDIT_HRA,
  },
} as const;

/**
 * The atlas a card's twin draws, for its credit; null while none has loaded
 * and where only the body's surface shows: a person's scan, the walking body,
 * and the closing card with reduced motion, which skips the organs.
 */
export const recapCreditAtlas = ({
  view,
  sweep,
  scan,
  reduced,
  bodyAtlas,
  viewerReady,
}: Readonly<{
  view: "body" | "organs";
  sweep: "down" | "up" | undefined;
  scan: boolean;
  reduced: boolean;
  /** The body view's atlas, once loaded. */
  bodyAtlas: AtlasId | null;
  /** Whether the organs view, which draws BodyParts3D alone, has drawn. */
  viewerReady: boolean;
}>): AtlasId | null => {
  if (view === "organs") return viewerReady ? DEFAULT_ATLAS_ID : null;
  if (sweep === undefined || scan || (sweep === "up" && reduced)) return null;
  return bodyAtlas;
};

/**
 * The credit on a Recap card: the maker, the licence and that the models were
 * changed, as CC BY 4.0 asks, each with its link. One line in the card's
 * bottom margin (`.recap-credit`), so it takes no room from the twin.
 */
export const RecapAnatomyCredit = ({ atlasId }: Readonly<{ atlasId: AtlasId }>) => {
  const maker = MAKERS[ATLASES[atlasId].scheme];
  return (
    <p className="recap-credit">
      {"Anatomy: "}
      <a href={maker.href} title={maker.full} target="_blank" rel="noreferrer">
        {maker.short}
      </a>
      {", "}
      <a href={ATLASES[atlasId].licenceUrl} target="_blank" rel="noreferrer">
        CC BY 4.0
      </a>
      {", adapted"}
    </p>
  );
};

/** On a saved picture, which has no links: the full credit, the licence's address in words. */
export const pictureAnatomyCredit = (atlasId: AtlasId): string =>
  `Anatomy: ${MAKERS[ATLASES[atlasId].scheme].full}, ${KIOSK_CREDIT_LICENCE}; ${KIOSK_CREDIT_CHANGES}.`;
