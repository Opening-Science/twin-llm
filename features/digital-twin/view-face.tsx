"use client";

import { type ReactNode, type Ref, useEffect, useRef } from "react";

import { Button } from "@/infrastructure/ui-kit/button";

import { ENTER_ENVIRONMENT, EXIT_ENVIRONMENT } from "./environment/environment-copy";
import { CHAMBERS_TOGGLE } from "./live/live-copy";
import { LiveVitalsControl } from "./live/live-vitals-control";
import { DANCE_TEMPOS } from "./motion/dance";
import { MOTION_LABEL, TEMPO_LABEL, tempoOption } from "./motion/motion-copy";
import {
  VIEW_ANATOMY,
  VIEW_BACK,
  VIEW_LIVE,
  VIEW_MOVEMENT,
  VIEW_RESET,
  VIEW_TITLE,
  VIEW_TURN,
  VIEW_ZOOM,
} from "./view-face-copy";
import { PRESSED, type ViewToolbarProps } from "./view-toolbar";

/** The toolbar's props without its handlers that read refs, which come in on their own. */
export type ViewFaceToolbar = Omit<
  ViewToolbarProps,
  "environmentRef" | "onReset" | "onZoom" | "onLiveInteract"
>;

/**
 * View, the side panel's second face (redesign step 2): every control of the old "View
 * controls" fold and the anatomy controls that are not notices, in place of the panel's
 * tabs while it is open. It is fed the same props the toolbar got, so no logic moves:
 * Berk's beat, synced vessels and particles stay behind Live, the clips behind Movement.
 * It never opens by itself; ‹ and Escape turn the panel back, and focus goes to ‹ on open
 * (the caller returns it to the View button on close).
 */
export const ViewFace = ({
  id,
  onClose,
  toolbar,
  onReset,
  onZoom,
  onLiveInteract,
  anatomy,
  environmentRef,
}: Readonly<{
  id: string;
  onClose: () => void;
  toolbar: ViewFaceToolbar;
  onReset: () => void;
  onZoom: (direction: "in" | "out") => void;
  onLiveInteract?: () => void;
  /** The anatomy controls' View part (AnatomyControls part="view"), if anatomy is offered. */
  anatomy?: ReactNode;
  environmentRef?: Ref<HTMLButtonElement>;
}>) => {
  const back = useRef<HTMLButtonElement>(null);
  const face = useRef<HTMLElement>(null);
  useEffect(() => {
    // Opened at the foot of the panel, View scrolls into the panel's sight first; focus
    // then goes to ‹ without a second jump.
    face.current?.scrollIntoView({ block: "nearest" });
    back.current?.focus({ preventScroll: true });
  }, []);
  // Escape anywhere inside View turns the panel back (a listener: the section is not a control).
  useEffect(() => {
    const node = face.current;
    if (!node) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      onClose();
    };
    node.addEventListener("keydown", onKey);
    return () => node.removeEventListener("keydown", onKey);
  }, [onClose]);
  const {
    autoRotate,
    onToggleRotate,
    landmarks,
    liveVitals,
    heartChambers,
    motion,
    environment,
  } = toolbar;
  const live = liveVitals !== undefined || heartChambers !== undefined;
  return (
    <section id={id} aria-label={VIEW_TITLE} ref={face} className="twin-view-face">
      <div className="flex items-center gap-1">
        <Button
          ref={back}
          size="sm"
          variant="ghost"
          aria-label={VIEW_BACK}
          onClick={onClose}
          className="px-2"
        >
          ‹
        </Button>
        <h3 className="text-sm font-medium">{VIEW_TITLE}</h3>
      </div>

      <div className="twin-view-face-row">
        <span className="text-muted-foreground text-xs">{VIEW_ZOOM}</span>
        <Button
          size="sm"
          variant="ghost"
          aria-label="Zoom in"
          onClick={() => onZoom("in")}
        >
          +
        </Button>
        <Button
          size="sm"
          variant="ghost"
          aria-label="Zoom out"
          onClick={() => onZoom("out")}
        >
          −
        </Button>
      </div>
      <label className="twin-view-face-row text-xs">
        <input
          type="checkbox"
          role="switch"
          checked={autoRotate}
          onChange={onToggleRotate}
        />
        {VIEW_TURN}
      </label>
      <div className="twin-view-face-row">
        <Button size="sm" variant="secondary" onClick={onReset}>
          {VIEW_RESET}
        </Button>
        {landmarks ? (
          <Button
            size="sm"
            variant="ghost"
            aria-pressed={landmarks.shown}
            onClick={landmarks.onToggle}
            className={`${PRESSED} aria-pressed:border`}
          >
            Landmarks
          </Button>
        ) : null}
      </div>

      {live ? (
        <details className="twin-view-face-section">
          <summary>{VIEW_LIVE}</summary>
          <div className="twin-view-face-body">
            {liveVitals ? (
              <LiveVitalsControl model={liveVitals} onInteract={onLiveInteract} />
            ) : null}
            {heartChambers ? (
              <Button
                size="sm"
                variant="ghost"
                aria-pressed={heartChambers.on}
                onClick={heartChambers.onToggle}
                className={`${PRESSED} aria-pressed:border`}
              >
                {CHAMBERS_TOGGLE}
              </Button>
            ) : null}
          </div>
        </details>
      ) : null}

      {motion ? (
        <details className="twin-view-face-section">
          <summary>{VIEW_MOVEMENT}</summary>
          <div className="twin-view-face-body">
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
                  className={`${PRESSED} aria-pressed:border`}
                >
                  {MOTION_LABEL[clip]}
                </Button>
              ))}
            </div>
            {motion.unavailable ? (
              <p className="text-muted-foreground text-xs">{motion.unavailable}</p>
            ) : null}
            {motion.clip === "dance" ? (
              <label className="text-muted-foreground flex items-center gap-1 text-xs">
                {TEMPO_LABEL}
                <select
                  value={motion.tempo}
                  onChange={(event) => motion.onTempo(Number(event.target.value))}
                  className="border-input bg-background text-foreground rounded-md border px-1 py-0.5 text-xs"
                >
                  {DANCE_TEMPOS.map((bpm) => (
                    <option key={bpm} value={bpm}>
                      {tempoOption(bpm)}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
          </div>
        </details>
      ) : null}

      {anatomy ? (
        <details className="twin-view-face-section">
          <summary>{VIEW_ANATOMY}</summary>
          <div className="twin-view-face-body">{anatomy}</div>
        </details>
      ) : null}

      {environment ? (
        <div className="twin-view-face-row">
          <Button
            size="sm"
            variant="secondary"
            ref={environmentRef}
            onClick={environment.onToggle}
          >
            {environment.active ? EXIT_ENVIRONMENT : ENTER_ENVIRONMENT}
          </Button>
        </div>
      ) : null}
    </section>
  );
};
