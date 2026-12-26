"use client";

import { ChevronRight } from "lucide-react";
import { type ReactNode, type Ref, useEffect, useId, useRef } from "react";

import { Button } from "@/infrastructure/ui-kit/button";
import { Switch } from "@/infrastructure/ui-kit/switch";

import { OVERLAYS_PANEL } from "./body-twin-copy";
import { ENTER_ENVIRONMENT, EXIT_ENVIRONMENT } from "./environment/environment-copy";
import { CHAMBERS_TOGGLE } from "./live/live-copy";
import { LiveVitalsControl } from "./live/live-vitals-control";
import { DANCE_TEMPOS } from "./motion/dance";
import { MOTION_LABEL, TEMPO_LABEL, tempoOption } from "./motion/motion-copy";
import {
  liveState,
  movementState,
  VIEW_ANATOMY,
  VIEW_BACK,
  VIEW_ESCAPE_KEY,
  VIEW_LANDMARKS,
  VIEW_LIVE,
  VIEW_MOVEMENT,
  VIEW_RESET,
  VIEW_RESET_KEY,
  VIEW_TITLE,
  VIEW_TURN,
  VIEW_ZOOM,
} from "./view-face-copy";
import { resetKeyShown, type ViewPlacement } from "./view-keys";
import { PRESSED, type ViewToolbarProps } from "./view-toolbar";

/** The toolbar's props without its handlers that read refs, which come in on their own. */
export type ViewFaceToolbar = Omit<
  ViewToolbarProps,
  "environmentRef" | "onReset" | "onZoom" | "onLiveInteract"
>;

export type ViewSection = "live" | "movement" | "anatomy";
type Section = ViewSection;

/** A key shown beside a row on a desktop (Esc, R); hidden on a phone, which has none. */
const Key = ({ children }: Readonly<{ children: string }>) => (
  <kbd className="twin-view-key" aria-hidden="true">
    {children}
  </kbd>
);

/**
 * View, the side panel's second face (redesign step 2, drawings 6-view-open and
 * phone/3-view-phone): one row per control, the name on the left and the control on the
 * right, in place of the panel while it is open. It is fed the same props the toolbar got,
 * so no logic moves: Berk's beat, synced vessels and particles stay behind Live, the clips
 * behind Movement. It never opens by itself; ‹ and Escape turn the panel back.
 *
 * `placement`: in the phone's bottom "sheet", which has its own heading and close button,
 * the ‹ row goes and Back to the start is a whole button with no key; beside a panel, the R
 * shows only where that key works (resetKeyShown).
 */
export const ViewFace = ({
  id,
  onClose,
  toolbar,
  onReset,
  onZoom,
  onLiveInteract,
  anatomy,
  overlays,
  environmentRef,
  placement,
  sections,
  onToggleSection,
}: Readonly<{
  /** The open sections, kept by the page while it is open. */
  sections: ReadonlySet<ViewSection>;
  onToggleSection: (section: ViewSection) => void;
  id: string;
  onClose: () => void;
  toolbar: ViewFaceToolbar;
  onReset: () => void;
  onZoom: (direction: "in" | "out") => void;
  onLiveInteract?: () => void;
  /** The anatomy controls' View part (AnatomyControls part="view"), if anatomy is offered. */
  anatomy?: ReactNode;
  /** On a scan with Landmarks on: its overlay tick boxes, at the foot of Anatomy. */
  overlays?: ReactNode;
  environmentRef?: Ref<HTMLButtonElement>;
  /** Where this View is drawn (viewPlacement). */
  placement: ViewPlacement;
}>) => {
  const sheet = placement === "sheet";
  const back = useRef<HTMLButtonElement>(null);
  const face = useRef<HTMLElement>(null);
  const open = sections;
  const ids = useId();
  useEffect(() => {
    if (sheet) return;
    face.current?.scrollIntoView({ block: "nearest" });
    back.current?.focus({ preventScroll: true });
  }, [sheet]);
  // Escape anywhere inside View turns the panel back (a listener: the section is not a control).
  useEffect(() => {
    const node = face.current;
    if (!node || sheet) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      onClose();
    };
    node.addEventListener("keydown", onKey);
    return () => node.removeEventListener("keydown", onKey);
  }, [onClose, sheet]);
  const {
    autoRotate,
    onToggleRotate,
    landmarks,
    liveVitals,
    heartChambers,
    motion,
    environment,
  } = toolbar;
  const toggle = onToggleSection;
  const sectionRow = (
    section: Section,
    title: string,
    state: string | null,
    body: ReactNode,
  ) => {
    const shown = open.has(section);
    const bodyId = `${ids}-${section}`;
    return (
      <div className="twin-view-group">
        <button
          type="button"
          className="twin-view-row twin-view-row-button"
          aria-expanded={shown}
          aria-controls={shown ? bodyId : undefined}
          onClick={() => toggle(section)}
        >
          <span className={shown ? "font-medium" : undefined}>{title}</span>
          <span className="text-muted-foreground flex items-center gap-1">
            {state}
            <ChevronRight
              aria-hidden="true"
              className={`size-4 transition-transform ${shown ? "rotate-90" : ""}`}
            />
          </span>
        </button>
        {shown ? (
          <div id={bodyId} className="twin-view-body">
            {body}
          </div>
        ) : null}
      </div>
    );
  };
  const live = liveVitals !== undefined || heartChambers !== undefined;
  return (
    // Not a named region: the View button and the heading (or the sheet) already say
    // "View", and one name is enough for a screen reader.
    <section id={id} ref={face} className="twin-view-face">
      {sheet ? null : (
        <div className="twin-view-row">
          <span className="flex items-center gap-2">
            <button
              ref={back}
              type="button"
              aria-label={VIEW_BACK}
              onClick={onClose}
              className="twin-view-back"
            >
              <ChevronRight aria-hidden="true" className="size-4 rotate-180" />
            </button>
            <h3 className="text-[0.9375rem] font-semibold">{VIEW_TITLE}</h3>
          </span>
          <Key>{VIEW_ESCAPE_KEY}</Key>
        </div>
      )}

      <div className="twin-view-group twin-view-group-first">
        <div className="twin-view-row">
          <span>{VIEW_ZOOM}</span>
          <span className="flex gap-2">
            <button
              type="button"
              className="twin-view-square"
              aria-label="Zoom out"
              onClick={() => onZoom("out")}
            >
              −
            </button>
            <button
              type="button"
              className="twin-view-square"
              aria-label="Zoom in"
              onClick={() => onZoom("in")}
            >
              +
            </button>
          </span>
        </div>
        <div className="twin-view-row">
          <span aria-hidden="true">{VIEW_TURN}</span>
          <Switch checked={autoRotate} onChange={onToggleRotate} label={VIEW_TURN} />
        </div>
        {landmarks ? (
          <div className="twin-view-row">
            <span aria-hidden="true">{VIEW_LANDMARKS}</span>
            <Switch
              checked={landmarks.shown}
              onChange={landmarks.onToggle}
              label={VIEW_LANDMARKS}
            />
          </div>
        ) : null}
        {sheet ? (
          <Button variant="pill" size="md" className="twin-view-whole" onClick={onReset}>
            {VIEW_RESET}
          </Button>
        ) : (
          <button
            type="button"
            className="twin-view-row twin-view-row-button"
            onClick={onReset}
          >
            <span>{VIEW_RESET}</span>
            {resetKeyShown(placement) ? <Key>{VIEW_RESET_KEY}</Key> : null}
          </button>
        )}
      </div>

      {live
        ? sectionRow(
            "live",
            VIEW_LIVE,
            liveState(liveVitals?.mode ?? null),
            <>
              {liveVitals ? (
                <LiveVitalsControl model={liveVitals} onInteract={onLiveInteract} />
              ) : null}
              {heartChambers ? (
                <div className="twin-view-row">
                  <span aria-hidden="true">{CHAMBERS_TOGGLE}</span>
                  <Switch
                    checked={heartChambers.on}
                    onChange={heartChambers.onToggle}
                    label={CHAMBERS_TOGGLE}
                  />
                </div>
              ) : null}
            </>,
          )
        : null}

      {motion
        ? sectionRow(
            "movement",
            VIEW_MOVEMENT,
            movementState(motion.clip),
            <>
              <div
                role="group"
                aria-label={VIEW_MOVEMENT}
                className="flex flex-wrap gap-1.5"
              >
                {motion.clips.map((clip) => (
                  <Button
                    key={clip}
                    size="sm"
                    variant="ghost"
                    aria-pressed={motion.clip === clip}
                    disabled={motion.unavailable !== null}
                    title={motion.unavailable ?? undefined}
                    onClick={() => motion.onSelect(motion.clip === clip ? null : clip)}
                    className={`${PRESSED} border-input border`}
                  >
                    {MOTION_LABEL[clip]}
                  </Button>
                ))}
              </div>
              {motion.unavailable ? (
                <p className="text-muted-foreground text-xs">{motion.unavailable}</p>
              ) : null}
              {motion.clip === "dance" ? (
                <label className="twin-view-row">
                  <span>{TEMPO_LABEL}</span>
                  <select
                    value={motion.tempo}
                    onChange={(event) => motion.onTempo(Number(event.target.value))}
                    className="border-input bg-background text-foreground rounded-md border px-2 py-1 text-sm"
                  >
                    {DANCE_TEMPOS.map((bpm) => (
                      <option key={bpm} value={bpm}>
                        {tempoOption(bpm)}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
            </>,
          )
        : null}

      {anatomy || overlays
        ? sectionRow(
            "anatomy",
            VIEW_ANATOMY,
            null,
            <>
              {anatomy}
              {overlays ? (
                <div className="twin-view-subgroup">
                  <h4 className="text-muted-foreground text-xs">{OVERLAYS_PANEL}</h4>
                  {overlays}
                </div>
              ) : null}
            </>,
          )
        : null}

      {/* Until the full-screen pull request puts it on the picture, it has its own last row. */}
      {environment ? (
        <div className="twin-view-group">
          <button
            type="button"
            ref={environmentRef}
            className="twin-view-row twin-view-row-button"
            onClick={environment.onToggle}
          >
            <span>{environment.active ? EXIT_ENVIRONMENT : ENTER_ENVIRONMENT}</span>
            <ChevronRight aria-hidden="true" className="text-muted-foreground size-4" />
          </button>
        </div>
      ) : null}
    </section>
  );
};
