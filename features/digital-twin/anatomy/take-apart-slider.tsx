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
  TAKE_APART_NECK_NOTE,
  TAKE_APART_RESET,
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
export const takeApartCredit = (source: TakeApartSource, female: boolean): string => {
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
 * The take-apart slider (#935), under the two views when the organs show: a
 * native range input, so arrows, Page Up and Down, Home and End and screen
 * readers work as they do everywhere, with its three stops named under it.
 */
export const TakeApartSlider = ({
  store,
  female,
  reducedMotion,
  onInteract,
}: Readonly<{
  store: TakeApartStore;
  female: boolean;
  reducedMotion: boolean;
  onInteract: () => void;
}>) => {
  const id = useId();
  const range = useRef<HTMLInputElement>(null);
  const whole = useRef<HTMLDivElement>(null);
  const state = useTakeApart(store);
  // The slider with its stop names, shown whole (take-apart-reveal.ts).
  const reveal = (fallback: HTMLElement) => revealBesideStage(whole.current ?? fallback);
  // The stage widening or narrowing moves the panel: the slider in use comes back into view.
  const { wide } = state;
  useEffect(() => {
    if (document.activeElement !== range.current) return;
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => {
        if (whole.current) revealBesideStage(whole.current);
      });
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [wide]);
  const { t, status, count, hovered, sources } = state;
  // Her own ribcage is drawn only when its placed copy loaded: the text follows what is drawn.
  const ribcage = sources.includes("s0859");
  const set = (value: number) => {
    store.set({ t: takeApartValue(value, reducedMotion) });
    onInteract();
  };
  // A stop or Reset is a whole move: the stage follows at once.
  const jump = (value: number) => {
    set(value);
    store.set({ wide: store.get().t > 0 });
  };
  // React's onChange is every step of a drag; the native change event is its
  // end (or a key), when the stage may widen or narrow.
  useEffect(() => {
    const input = range.current;
    if (!input) return;
    const settle = () => store.set({ wide: store.get().t > 0 });
    input.addEventListener("change", settle);
    return () => input.removeEventListener("change", settle);
  }, [store]);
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
    <div ref={whole} className="mt-2 space-y-1">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-xs font-medium">
          {TAKE_APART}
        </label>
        {t > 0 ? (
          <button type="button" className="chip" onClick={() => jump(0)}>
            {TAKE_APART_RESET}
          </button>
        ) : null}
      </div>
      <input
        ref={range}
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
        className="text-muted-foreground grid grid-cols-3 text-[11px]"
        aria-hidden="true"
      >
        {(Object.keys(STOPS) as StopName[]).map((stop, index) => (
          <button
            key={stop}
            type="button"
            tabIndex={-1}
            className={`hover:text-foreground ${["justify-self-start", "justify-self-center", "justify-self-end"][index] ?? ""}`}
            onClick={() => jump(STOPS[stop])}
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
      {t > 0 && status === "ready" ? (
        <div className="text-muted-foreground space-y-1 text-xs leading-snug">
          {female ? (
            <p>{ribcage ? TAKE_APART_MIXED_BONES : TAKE_APART_MIXED_BONES_NO_RIBCAGE}</p>
          ) : null}
          {/* The vessel tree is BodyParts3D's on both bodies. */}
          <p>{TAKE_APART_NECK_NOTE}</p>
          <details>
            <summary className="hover:text-foreground cursor-pointer">
              {TAKE_APART_SOURCES}
            </summary>
            <ul className="mt-1 space-y-1">
              {sources.map((source) => (
                <li key={source}>
                  {takeApartSourceRole(source, female, ribcage)}:{" "}
                  {takeApartCredit(source, female)}
                </li>
              ))}
            </ul>
          </details>
        </div>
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
