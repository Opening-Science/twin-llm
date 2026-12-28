import { ANNY_CODE_LICENCE_URL, ANNY_PAPER_URL } from "@/packages/anatomy/demo-bodies";
import { ATLASES, type AtlasId, DEFAULT_ATLAS_ID } from "@/packages/anatomy/manifest";

import {
  DEMO_BODY_BAKED_BY,
  demoBodyCredit,
  KIOSK_CREDIT_BODYPARTS3D,
  KIOSK_CREDIT_CHANGES,
  KIOSK_CREDIT_HRA,
  KIOSK_CREDIT_LICENCE,
} from "../kiosk/kiosk-copy";
import { type DemoBake, NOTHING_SHOWN, type TwinShown } from "../kiosk/twin-shown";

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
 * What a card's twin draws, for its credits: each shows while its model does
 * (#1283). The body view says what it draws. Until its twin has loaded, the
 * still of the static demo body stands in for it, and is credited too; the
 * closing card and a person's scan have no still.
 */
export const recapShown = ({
  view,
  still,
  twin,
  viewerReady,
}: Readonly<{
  view: "body" | "organs";
  /** Whether the card has the demo body's still under its twin. */
  still: boolean;
  /** What the body view draws now. */
  twin: TwinShown;
  /** Whether the organs view, which draws BodyParts3D alone, has drawn. */
  viewerReady: boolean;
}>): TwinShown => {
  if (view === "organs")
    return viewerReady ? { body: null, organs: DEFAULT_ATLAS_ID } : NOTHING_SHOWN;
  if (twin.body === null && twin.organs === null)
    return still ? { body: "static", organs: null } : NOTHING_SHOWN;
  return twin;
};

/**
 * The synthetic body's credit on a Recap card: the maker, who baked it and
 * its licence, short enough for one line on a 320 px phone. The full words,
 * CC0 shapes included, are its title and on a saved picture.
 */
export const RecapBodyCredit = ({ bake }: Readonly<{ bake: DemoBake }>) => (
  <p>
    {"Body: "}
    <a
      href={ANNY_PAPER_URL}
      title={demoBodyCredit(bake)}
      target="_blank"
      rel="noreferrer"
    >
      ANNY (NAVER)
    </a>
    {` · ${DEMO_BODY_BAKED_BY[bake]} · `}
    <a href={ANNY_CODE_LICENCE_URL} target="_blank" rel="noreferrer">
      Apache-2.0
    </a>
  </p>
);

/**
 * The anatomy's credit on a Recap card: that the models were changed, as
 * CC BY 4.0 asks, the maker and the licence. The change comes first and the
 * line fits a 320 px phone, so no width cuts it off (#1291).
 */
export const RecapAnatomyCredit = ({ atlasId }: Readonly<{ atlasId: AtlasId }>) => {
  const maker = MAKERS[ATLASES[atlasId].scheme];
  return (
    <p>
      {"Adapted from "}
      <a href={maker.href} title={maker.full} target="_blank" rel="noreferrer">
        {maker.short}
      </a>
      {", "}
      <a href={ATLASES[atlasId].licenceUrl} target="_blank" rel="noreferrer">
        CC BY 4.0
      </a>
    </p>
  );
};

/**
 * A card's credits, in its bottom margin (`.recap-credit`): one line, or two
 * on a card that sweeps (`lines`), where both show on the way. The room is
 * the card's, not the moment's, so nothing moves.
 */
export const RecapCredits = ({
  shown,
  lines,
}: Readonly<{ shown: TwinShown; lines: 1 | 2 }>) => (
  <div className="recap-credit" data-lines={lines}>
    {shown.body === null ? null : <RecapBodyCredit bake={shown.body} />}
    {shown.organs === null ? null : <RecapAnatomyCredit atlasId={shown.organs} />}
  </div>
);

/** On a saved picture, which has no links: the full credit, the licence's address in words. */
export const pictureAnatomyCredit = (atlasId: AtlasId): string =>
  `Anatomy: ${MAKERS[ATLASES[atlasId].scheme].full}; ${KIOSK_CREDIT_CHANGES}. ${KIOSK_CREDIT_LICENCE}.`;

/**
 * The credit on the closing card's saved picture: the organs' while they
 * show, else the body's. That card always draws the static demo body, never
 * a person's scan (recap-cards.tsx).
 */
export const pictureCredit = (organs: AtlasId | null): string =>
  organs === null ? demoBodyCredit("static") : pictureAnatomyCredit(organs);
