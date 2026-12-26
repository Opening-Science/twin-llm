"use client";

import { useEffect, useId, useState, useSyncExternalStore } from "react";

import { buttonClassName } from "@/infrastructure/ui-kit/button";

import {
  APP_EVENT,
  browserScreenFacts,
  DISPLAY_SETTINGS_HREF,
  type ModeOffer,
  modeOffer,
  readDisplaySettingsAnswer,
} from "./app-bridge";
import {
  MODE_APPLE_NOTE,
  MODE_CANNOT_SEE,
  MODE_HIDE_STEPS,
  MODE_LIKELY,
  MODE_MAYBE,
  MODE_NOT_LISTED,
  MODE_NOT_OPENED,
  MODE_OPEN_SETTINGS,
  MODE_OPENED,
  MODE_SHOW_STEPS,
  MODE_STEPS,
  MODE_STEPS_SETTINGS,
  MODE_SWITCH_BACK,
} from "./scan-viewer-copy";

type Answer = "none" | "opened" | "not-opened";

const NO_OFFER: ModeOffer = { kind: "none" };
let browserOffer: ModeOffer | null = null;
// The screen facts do not change while the page is open: read them once, on the client only.
const readOffer = (): ModeOffer => (browserOffer ??= modeOffer(browserScreenFacts()));
const noSubscription = () => () => {};
const serverOffer = (): ModeOffer => NO_OFFER;

/**
 * Offers the screen's medical imaging mode (Medical Imaging, DICOM-350 nits)
 * where the screen may have it. It never claims the mode is on: neither the
 * page nor the app can read the preset. Inside the Mac app it links to Display
 * settings; in a Mac browser it shows the steps; elsewhere it shows nothing.
 */
export const ScreenModeBar = ({
  initialOffer,
  bare = false,
}: {
  initialOffer?: ModeOffer;
  /** Drawn as a group of View, which is already a card: a rule above, no frame. */
  bare?: boolean;
}) => {
  const detected = useSyncExternalStore(noSubscription, readOffer, serverOffer);
  const offer = initialOffer ?? detected;
  const [stepsOpen, setStepsOpen] = useState(false);
  const [answer, setAnswer] = useState<Answer>("none");
  const [used, setUsed] = useState(false);
  const stepsId = useId();

  useEffect(() => {
    if (offer.kind !== "app") return;
    const onAnswer = (event: Event) => {
      const parsed = readDisplaySettingsAnswer((event as CustomEvent<unknown>).detail);
      if (parsed) setAnswer(parsed.opened ? "opened" : "not-opened");
    };
    window.addEventListener(APP_EVENT, onAnswer);
    return () => window.removeEventListener(APP_EVENT, onAnswer);
  }, [offer.kind]);

  if (offer.kind === "none") return null;

  return (
    <section
      aria-label="Medical imaging mode"
      className={
        bare
          ? "twin-view-group flex flex-col gap-3 py-3 text-sm"
          : "surface flex flex-col gap-3 p-4 text-sm"
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-medium">{offer.likely ? MODE_LIKELY : MODE_MAYBE}</p>
        <div className="flex flex-wrap gap-2">
          {offer.kind === "app" && (
            // A plain same-window link: the app acts only on a clicked link in its main frame.
            <a
              href={DISPLAY_SETTINGS_HREF}
              onClick={() => setUsed(true)}
              className={buttonClassName({ variant: "primary", size: "sm" })}
            >
              {MODE_OPEN_SETTINGS}
            </a>
          )}
          <button
            type="button"
            aria-expanded={stepsOpen}
            aria-controls={stepsId}
            onClick={() => {
              setStepsOpen((open) => !open);
              setUsed(true);
            }}
            className={buttonClassName({ variant: "secondary", size: "sm" })}
          >
            {stepsOpen ? MODE_HIDE_STEPS : MODE_SHOW_STEPS}
          </button>
        </div>
      </div>

      {answer === "opened" && <p role="status">{MODE_OPENED}</p>}
      {answer === "not-opened" && (
        <div role="status" className="flex flex-col gap-1">
          <p>{MODE_NOT_OPENED}</p>
          <ol className="list-decimal pl-5">
            {MODE_STEPS_SETTINGS.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>
      )}

      <div id={stepsId} hidden={!stepsOpen} className="flex flex-col gap-2">
        <ol className="list-decimal pl-5">
          {MODE_STEPS.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <p>{MODE_NOT_LISTED}</p>
      </div>

      {(used || answer !== "none") && <p className="font-medium">{MODE_SWITCH_BACK}</p>}
      <p className="text-muted-foreground text-xs">
        {MODE_CANNOT_SEE} {MODE_APPLE_NOTE}
      </p>
    </section>
  );
};
