"use client";

import { useEffect, useId, useRef, useSyncExternalStore } from "react";

import { DEMO_BODIES } from "@/packages/anatomy/demo-bodies";
import { ATLASES } from "@/packages/anatomy/manifest";
import {
  nearestStop,
  STOPS,
  type StopName,
  TAKE_APART_LAYERS,
} from "@/packages/anatomy/take-apart";

import {
  SKELETON_CREDIT,
  TAKE_APART,
  TAKE_APART_FAILED,
  TAKE_APART_HOVER_HINT,
  TAKE_APART_LAYER_NAMES,
  TAKE_APART_LOADING,
  TAKE_APART_MIXED_BONES,
  TAKE_APART_MIXED_BONES_NO_RIBCAGE,
  TAKE_APART_MIXED_BONES_SCAN,
  TAKE_APART_MIXED_BONES_SCAN_NO_RIBCAGE,
  TAKE_APART_NECK_NOTE,
  TAKE_APART_RESET,
  TAKE_APART_SCAN_SURFACE,
  TAKE_APART_SCAN_SURFACE_MISSING,
  TAKE_APART_SOURCES,
  TAKE_APART_STOP_NAMES,
  takeApartCount,
  takeApartSourceRole,
} from "./anatomy-copy";
import { type TakeApartSource } from "./take-apart-pieces";
import { revealBesideStage } from "./take-apart-reveal";
import { type TakeApartState, type TakeApartStore } from "./take-apart-store";

const useTakeApart = (store: TakeApartStore): TakeApartState =>
  useSyncExternalStore(store.subscribe, store.get, store.get);

/** What a screen reader hears for slider value t: the stop it is at, or the two it is between. */
export const takeApartValueText = (t: number): string => {
  const at = (Object.entries(STOPS) as [StopName, number][]).find(
    ([, v]) => Math.abs(v - t) < 0.02,
  );
  if (at) return TAKE_APART_STOP_NAMES[at[0]];
  return t < STOPS.layers
    ? `Between ${TAKE_APART_STOP_NAMES.body} and ${TAKE_APART_STOP_NAMES.layers}`
    : `Between ${TAKE_APART_STOP_NAMES.layers} and ${TAKE_APART_STOP_NAMES.pieces}`;
};

/** Where the slider goes for a value the person set: with reduced motion, straight to the nearest stop. */
export const takeApartValue = (value: number, reducedMotion: boolean): number =>
  reducedMotion ? STOPS[nearestStop(value)] : Math.min(1, Math.max(0, value));

/** The credit for each source of what is on screen. */
export const takeApartCredit = (
  source: Exclude<TakeApartSource, "scan">,
  female: boolean,
): string => {
  switch (source) {
    case "hra":
      return ATLASES[female ? "hra-f" : "hra-m"].attribution;
    case "bodyparts3d":
      return ATLASES.bodyparts3d.attribution;
    case "s0859":
      return SKELETON_CREDIT;
    case "anny":
      return DEMO_BODIES[female ? "anny-adult-f" : "anny-adult-m"].attribution;
  }
};

/**
 * Whose bones the pieces are, on the female atlas: "her" on the female demo
 * body; neutral with a scan open, whose sex is not known. Null on the male atlas.
 */
export const mixedBonesLine = (
  female: boolean,
  ribcage: boolean,
  scan: boolean,
): string | null => {
  if (!female) return null;
  if (scan)
    return ribcage ? TAKE_APART_MIXED_BONES_SCAN : TAKE_APART_MIXED_BONES_SCAN_NO_RIBCAGE;
  return ribcage ? TAKE_APART_MIXED_BONES : TAKE_APART_MIXED_BONES_NO_RIBCAGE;
};

/**
 * The take-apart slider (#935), under the two views when the organs show: a
 * native range input, so arrows, Page Up and Down, Home and End and screen
 * readers work as they do everywhere, with its three stops named under it.
 */
export const TakeApartSlider = ({
  store,
  reducedMotion,
  onInteract,
}: Readonly<{
  store: TakeApartStore;
  reducedMotion: boolean;
  onInteract: () => void;
}>) => {
  const id = useId();
  const whole = useRef<HTMLDivElement>(null);
  const used = useRef(false);
  const state = useTakeApart(store);
  // The slider with its stop names, shown whole (take-apart-reveal.ts).
  const reveal = (fallback: HTMLElement) => {
    used.current = true;
    revealBesideStage(whole.current ?? fallback);
  };
  const { t, status, count, hovered } = state;
  // Back at Whole the default atlas may return: the viewer is rebuilt and the
  // page reflows (it can even scroll to the top) while the slider loses focus.
  // A slider used since the last return comes back clear on each reflow for
  // up to four seconds, until the person scrolls, touches or presses a key.
  const atRest = t === 0;
  useEffect(() => {
    const block = whole.current;
    if (!atRest || !used.current || !block) return;
    used.current = false;
    const watch = new ResizeObserver(() => revealBesideStage(block));
    // The person scrolling, touching or pressing a key ends it at once: it
    // must never fight someone moving away.
    const personal = ["wheel", "touchstart", "keydown", "pointerdown"] as const;
    const end = () => {
      watch.disconnect();
      clearTimeout(timer);
      for (const kind of personal) window.removeEventListener(kind, end, true);
    };
    const timer = setTimeout(end, 4000);
    for (const kind of personal)
      window.addEventListener(kind, end, { capture: true, passive: true });
    watch.observe(document.body);
    return end;
  }, [atRest]);
  const set = (value: number) => {
    store.set({ t: takeApartValue(value, reducedMotion) });
    onInteract();
  };
  const line =
    status === "loading"
      ? TAKE_APART_LOADING
      : status === "error"
        ? TAKE_APART_FAILED
        : t > 0
          ? (hovered ??
            (t >= 0.6
              ? `${takeApartCount(count)}. ${TAKE_APART_HOVER_HINT}`
              : TAKE_APART_HOVER_HINT))
          : null;
  return (
    <div
      ref={whole}
      className="mt-2 space-y-1"
      // A stop name or Reset counts as using the slider too.
      onPointerDownCapture={() => {
        used.current = true;
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-xs font-medium">
          {TAKE_APART}
        </label>
        {t > 0 ? (
          <button type="button" className="chip" onClick={() => set(0)}>
            {TAKE_APART_RESET}
          </button>
        ) : null}
      </div>
      <input
        id={id}
        type="range"
        min={0}
        max={1}
        step={reducedMotion ? 0.5 : 0.01}
        value={t}
        aria-valuetext={takeApartValueText(t)}
        onChange={(event) => set(Number(event.currentTarget.value))}
        // The stage stays pinned at the top while the slider is offered
        // (globals.css): touched, the slider and its stop names move clear
        // of it and of the panel's edge, so the body and the slider are on
        // screen together. Only up and down: the thumb stays under the finger.
        onPointerDown={(event) => reveal(event.currentTarget)}
        onFocus={(event) => reveal(event.currentTarget)}
        className="take-apart-range w-full accent-current"
      />
      <div
        // Three equal columns: "Layers" sits under the middle of the track,
        // whatever the widths of the names either side.
        className="text-muted-foreground text-caption grid grid-cols-3"
        aria-hidden="true"
      >
        {(Object.keys(STOPS) as StopName[]).map((stop, index) => (
          <button
            key={stop}
            type="button"
            tabIndex={-1}
            className={`hover:text-foreground ${["justify-self-start", "justify-self-center", "justify-self-end"][index] ?? ""}`}
            onClick={() => set(STOPS[stop])}
          >
            {TAKE_APART_STOP_NAMES[stop]}
          </button>
        ))}
      </div>
      {line ? (
        <p className="text-muted-foreground text-xs" role="status">
          {line}
        </p>
      ) : null}
    </div>
  );
};

/** Layer names closer than this, centre to centre, would run together. */
export const LAYER_NAME_MIN_GAP_PX = 64;

/** Each layer's name under its figure, over the canvas, while the layers stand apart. */
export const TakeApartLayerNames = ({ store }: Readonly<{ store: TakeApartStore }>) => {
  const { feet } = useTakeApart(store);
  if (!feet) return null;
  // Too close to read apart (a phone): no names rather than names run together.
  const xs = TAKE_APART_LAYERS.map((layer) => feet[layer].x);
  if (xs.slice(1).some((x, i) => x - (xs[i] ?? 0) < LAYER_NAME_MIN_GAP_PX)) return null;
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden="true">
      {TAKE_APART_LAYERS.map((layer) => (
        <span
          key={layer}
          // Over the dark stage in both themes.
          className="absolute -translate-x-1/2 text-xs font-medium text-[color-mix(in_oklab,var(--stage-foreground)_80%,transparent)]"
          style={{ left: feet[layer].x, top: feet[layer].y }}
        >
          {TAKE_APART_LAYER_NAMES[layer]}
        </span>
      ))}
    </div>
  );
};

/** The credit of every source among the pieces on screen; nothing while the body is whole. */
export const TakeApartCredits = ({
  store,
  female,
}: Readonly<{ store: TakeApartStore; female: boolean }>) => {
  const { t, status, sources } = useTakeApart(store);
  if (t === 0 || status !== "ready") return null;
  // Her own ribcage is drawn only when its placed copy loaded: the text follows what is drawn.
  const ribcage = sources.includes("s0859");
  // The open scan's own surface is said in one line (TakeApartNotes), not credited as a source.
  const credited = sources.filter(
    (source): source is Exclude<TakeApartSource, "scan"> => source !== "scan",
  );
  return (
    <ul className="text-muted-foreground mt-1 space-y-1 text-xs leading-snug">
      {credited.map((source) => (
        <li key={source}>
          {takeApartSourceRole(source, female, ribcage)}:{" "}
          {takeApartCredit(source, female)}
        </li>
      ))}
    </ul>
  );
};

/** Whose pieces these are and what is missing: under the slider, never pinned. */
export const TakeApartNotes = ({
  store,
  female,
  credits,
}: Readonly<{
  store: TakeApartStore;
  female: boolean;
  /** With the credits in a fold of their own: only where no Source fold holds them (full screen). */
  credits: boolean;
}>) => {
  const { t, status, sources, surface } = useTakeApart(store);
  if (t === 0 || status !== "ready") return null;
  const mixed = mixedBonesLine(
    female,
    sources.includes("s0859"),
    surface === "scan" || surface === "scan-missing",
  );
  return (
    <div className="text-muted-foreground mt-1 space-y-1 text-xs leading-snug">
      {mixed ? <p>{mixed}</p> : null}
      {surface === "scan" ? <p>{TAKE_APART_SCAN_SURFACE}</p> : null}
      {surface === "scan-missing" ? <p>{TAKE_APART_SCAN_SURFACE_MISSING}</p> : null}
      {/* The vessel tree is BodyParts3D's on both bodies. */}
      <p>{TAKE_APART_NECK_NOTE}</p>
      {credits ? (
        <details>
          <summary className="hover:text-foreground cursor-pointer">
            {TAKE_APART_SOURCES}
          </summary>
          <TakeApartCredits store={store} female={female} />
        </details>
      ) : null}
    </div>
  );
};
