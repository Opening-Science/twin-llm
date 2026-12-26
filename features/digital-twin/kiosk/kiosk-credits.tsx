import { kioskAtlasFor } from "./kiosk-atlas";
import { demoBodyCredit, kioskAnatomyCredit } from "./kiosk-copy";
import { type TwinShown } from "./twin-shown";

/**
 * The synthetic body's credit, in the free corner beside its feet while it
 * is drawn. It lies over the stage, so it never moves the beat's card.
 */
export const KioskBodyCredit = ({ shown }: Readonly<{ shown: TwinShown }>) =>
  shown.body === null ? null : (
    <p className="kiosk-body-credit">{demoBodyCredit(shown.body)}</p>
  );

/**
 * The anatomy's credit, above the footer line, while the organs are drawn.
 * Its room is kept from the start, before the atlas has loaded and at the
 * length of the longest credit, so a press before then moves nothing either.
 * The room is drawn by the stylesheet: no hidden words for a screen reader.
 */
export const KioskAnatomyCredit = ({ shown }: Readonly<{ shown: TwinShown }>) => (
  <div className="kiosk-credit" data-room={kioskAnatomyCredit(kioskAtlasFor("male"))}>
    {shown.organs === null ? null : <p>{kioskAnatomyCredit(shown.organs)}</p>}
  </div>
);
