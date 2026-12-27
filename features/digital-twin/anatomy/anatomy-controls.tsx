"use client";

import { TakeApartNotes, TakeApartSlider } from "./take-apart-slider";
import { type ApartMissing, type TakeApartStore } from "./take-apart-store";
import { useId, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";

import { litPartsHidden } from "@/packages/anatomy/highlight";
import { S0859_LICENCE_URL } from "@/packages/anatomy/skeletons";
import {
  ATLAS_LAYER_IDS,
  DEPTH_MAX,
  DEPTH_MIN,
  DEPTH_STOPS,
} from "@/packages/anatomy/layers";
import { ATLAS_IDS, ATLASES, type AtlasId } from "@/packages/anatomy/manifest";

import {
  ANATOMY_CHANGES_NOTE,
  ANATOMY_DONOR_NOTE,
  ANATOMY_FIT_FAILED,
  ANATOMY_FITTED_CHANGES_NOTE,
  SKELETON_COVERAGE_NOTE,
  SKELETON_CREDIT,
  VESSELS_CREDIT,
  ANATOMY_LOAD_ERROR,
  ANATOMY_MORE,
  ANATOMY_NOT_IN_ATLAS,
  ANATOMY_NOT_INSTALLED,
  ANATOMY_RETRY,
  ANATOMY_SHORT_NOTE,
  anatomyFitNote,
  anatomyLoading,
  anatomyTypicalNote,
  ATLAS_COVERAGE_NOTE,
  TAKE_APART_COVERAGE_NOTE,
  TAKE_APART_NEEDS_BODYPARTS3D,
  TAKE_APART_NEEDS_HRA,
  ATLAS_OPTION_LABEL,
  depthValueText,
  FIT_ATLAS_TOGGLE,
  HIGHLIGHT_GROUPS,
  HIGHLIGHT_HIDDEN,
  HIGHLIGHT_LABEL,
  HIGHLIGHT_SYSTEMS,
  HIGHLIGHT_SYSTEMS_ONLY,
  LAYER_LABEL,
  SYSTEM_LABEL,
  type AnatomyEnvelope,
  CT_REFERENCE_CREDIT,
  CT_REFERENCE_FAILED,
  CT_REFERENCE_HEART,
  CT_REFERENCE_LABEL,
  CT_REFERENCE_LINK_MISSING,
  CT_REFERENCE_NOTE,
} from "./anatomy-copy";
import {
  type AnatomyAction,
  type AnatomyLoad,
  type AnatomyState,
  atlasShown,
  organsViewOn,
} from "./anatomy-state";
import { ATLAS_LOOKS } from "./atlas-look";
import { atlasSexNote } from "./atlas-sex";
import { highlightOptions, selectedHighlightValue } from "./highlight-options";
import { NerveCredit } from "./nerve-credit";

const STEP_UP = new Set(["ArrowRight", "ArrowUp", "PageUp"]);

export type FittedControl = Readonly<{ available: boolean; shown: boolean }>;

const NOT_FITTED: FittedControl = { available: false, shown: false };

/** The female demo's CT reference view (s0859, option a): a third view beside Body and Organs. */
export type CtControl = Readonly<{
  available: boolean;
  on: boolean;
  onChange: (on: boolean) => void;
  /** Turns the camera to the CT's heart; null until the build has loaded. */
  onHeart: (() => void) | null;
  failed: boolean;
  /** A link asked for this view, which is not here: the atlas shows instead. */
  linkMissing: boolean;
}>;

const NO_CT: CtControl = {
  available: false,
  on: false,
  onChange: () => undefined,
  onHeart: null,
  failed: false,
  linkMissing: false,
};
/** Taking the twin apart (#935): the slider, offered with the Organs view only. */
export type ApartControl = Readonly<{
  available: boolean;
  store: TakeApartStore | null;
  female: boolean;
  /** BodyParts3D's vessels show, so their note about the neck does too. */
  reducedMotion: boolean;
  /** An atlas the pieces need is not installed: one line says so instead of the slider. */
  missing?: ApartMissing;
}>;

const noSubscribe = () => () => undefined;

const NO_APART: ApartControl = {
  available: false,
  store: null,
  female: false,
  reducedMotion: false,
};

const STEP_DOWN = new Set(["ArrowLeft", "ArrowDown", "PageDown"]);

/**
 * Depth slider, stop buttons, layer and organ-system toggles, atlas picker and
 * credits. Presentational only: state and dispatch come from the viewer, which
 * keeps this testable as plain markup.
 */
/** The two views of Your Twin (#985). */
const TWO_STOPS = DEPTH_STOPS.filter(
  (stop) => stop.layer === "scan" || stop.layer === "organs",
);
const TWO_STOP_LABEL = "Body or organs";

/**
 * Which part of the controls to draw (redesign step 2). In the side panel, "top" is what
 * stays pinned (Body | Organs and the take-apart slider, never more than a few lines) and
 * "notes" is the notices, which scroll with the panel and must never hide in a closed menu.
 * "view" is what moves into View's Anatomy section (CT reference, Focus the heart, Fit
 * atlas, layers and systems, highlight, atlas); "all" is everything, as in full screen.
 */
export type AnatomyPart = "all" | "top" | "notes" | "view";

export const AnatomyControls = ({
  state,
  installed,
  dispatch,
  onInteract,
  envelope = "scan",
  posed = false,
  fitted = NOT_FITTED,
  skeletonShown = false,
  vesselsShown = false,
  compact = false,
  twoStop = false,
  ct = NO_CT,
  bodyCredit,
  apart = NO_APART,
  part = "all",
  bare = false,
}: Readonly<{
  /** No frame of its own: drawn as part of the panel that holds it (View). */
  bare?: boolean;
  /** The part to draw; see AnatomyPart. */
  part?: AnatomyPart;
  state: AnatomyState;
  /** null until /api/anatomy/status answers (or if it cannot be reached). */
  installed: Readonly<Record<AtlasId, boolean>> | null;
  dispatch: (action: AnatomyAction) => void;
  onInteract: () => void;
  /** The demo body changes the fit and shape notes; real scans keep theirs. */
  envelope?: AnatomyEnvelope;
  /** The demo body is posed to the atlas's stance: only a rigged body is. */
  posed?: boolean;
  /**
   * "Fit atlas to body": offered only where the Blender-fitted atlas for this
   * body and atlas is made here (`fitted-option.ts`); hidden otherwise.
   */
  fitted?: FittedControl;
  /** The s0859 ribcage is loading or shown with HRA female: its credit joins the atlas's. */
  skeletonShown?: boolean;
  /** BodyParts3D's vessels in this atlas (`fullBodyVesselsOn`): their credit joins too. */
  vesselsShown?: boolean;
  /**
   * The inline panel sized to its content (#985): the long atlas notes fold
   * under "Layers and organ systems" and the credit moves to the panel's
   * Source fold (`AtlasCredit`). Status lines stay in sight either way.
   */
  compact?: boolean;
  /**
   * Your Twin's two views only (#985): Body and Organs as one toggle, with no
   * slider and no Muscle or Skeleton; the move between them is the sweep.
   */
  twoStop?: boolean;
  /** Taking the body apart, under the two views when the organs show. */
  apart?: ApartControl;
  /** The female demo's CT reference view, as a third chip in the two-view toggle. */
  ct?: CtControl;
  /** The demo body's own credit and licences, for full screen; the CT reference replaces the body. */
  bodyCredit?: ReactNode;
}>) => {
  const sliderId = useId();
  const listId = useId();
  const pickerId = useId();
  const highlightId = useId();
  const notInstalled = installed !== null && !installed[state.atlasId];
  const { load } = state;
  const ready = load.kind === "ready" ? load : null;
  // Taken apart, the bones are BodyParts3D's whole skeleton: the atlas's own coverage no longer applies.
  const apartNow = useSyncExternalStore(
    apart.store?.subscribe ?? noSubscribe,
    () => (apart.store?.get().t ?? 0) > 0,
    () => false,
  );
  const atlasCoverage = skeletonShown
    ? SKELETON_COVERAGE_NOTE
    : ATLAS_COVERAGE_NOTE[state.atlasId];
  const apartOffered =
    twoStop && apart.available && apart.store !== null && !(ct.available && ct.on);
  const coverage = apartNow
    ? null
    : atlasCoverage && apartOffered && !apart.missing
      ? `${atlasCoverage} ${TAKE_APART_COVERAGE_NOTE}`
      : atlasCoverage;
  const sexNote = atlasSexNote(state.bodySex, state.atlasId, installed);
  const options = highlightOptions(ready, state);
  const fromOptions = options.filter((option) => option.section === "from");
  const systemOptions = options.filter((option) => option.section === "systems");
  const groupOptions = options.filter((option) => option.section === "groups");
  const highlightNotes = [
    ready && groupOptions.length === 0 ? HIGHLIGHT_SYSTEMS_ONLY : null,
    ready &&
    litPartsHidden(
      state.highlight,
      ready.parts,
      state.layers,
      state.hiddenSystems,
      state.hiddenGroups,
    )
      ? HIGHLIGHT_HIDDEN
      : null,
  ].filter((note) => note !== null);
  // The sheets this atlas draws as glass, each one a part the viewer may hide.
  const faintGroups = ready
    ? ready.groups.filter((group) =>
        ATLAS_LOOKS[state.atlasId].faintGroups.includes(group.key),
      )
    : [];
  const absentLayers = ready
    ? ATLAS_LAYER_IDS.filter((layer) => !ready.presentLayers.includes(layer))
    : [];
  const ctShown = ct.available && ct.on;
  const atlasOn = atlasShown(state, ctShown);
  /** The fit, shape and coverage notes: in the live region, or folded away when compact. */
  const atlasNotes = (
    <>
      {ready && ready.fitOk ? (
        <p>{anatomyFitNote(ready.anchor, envelope, posed)}</p>
      ) : null}
      <p>{anatomyTypicalNote(envelope)}</p>
      {absentLayers.map((layer) => (
        <p key={layer}>
          {LAYER_LABEL[layer]}: {ANATOMY_NOT_IN_ATLAS}
        </p>
      ))}
    </>
  );

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const direction = STEP_UP.has(event.key) ? 1 : STEP_DOWN.has(event.key) ? -1 : 0;
    if (direction === 0) return;
    event.preventDefault();
    dispatch({ type: "step", direction });
    onInteract();
  };

  const inTop = part === "all" || part === "top";
  const inNotes = part === "all" || part === "notes";
  const inView = part === "all" || part === "view";
  // The notes belong to the section drawn over them, so they are no second one.
  const Frame = part === "notes" ? "div" : "section";
  // In View the CT reference is its own chip, beside the layers, not a third stop.
  const ctAsStop = ct.available && part === "all";

  return (
    <Frame
      aria-label={part === "notes" ? undefined : "Reference anatomy"}
      className={
        part === "view" || bare ? undefined : "border-input rounded-md border p-3"
      }
    >
      {twoStop && inTop ? (
        <div
          role="group"
          aria-label={TWO_STOP_LABEL}
          className={`grid gap-1 ${ctAsStop ? "grid-cols-3" : "grid-cols-2"}`}
        >
          {TWO_STOPS.map((stop) => (
            <button
              key={stop.layer}
              type="button"
              className="chip"
              aria-pressed={
                !(ct.available && ct.on) &&
                (stop.layer === "organs") === organsViewOn(state.targetDepth, false)
              }
              disabled={notInstalled}
              onClick={() => {
                ct.onChange(false);
                dispatch({ type: "depth", depth: stop.depth });
                onInteract();
              }}
            >
              {LAYER_LABEL[stop.layer]}
            </button>
          ))}
          {ctAsStop ? (
            <button
              type="button"
              className="chip"
              aria-pressed={ct.on}
              onClick={() => {
                ct.onChange(true);
                onInteract();
              }}
            >
              {CT_REFERENCE_LABEL}
            </button>
          ) : null}
        </div>
      ) : null}
      {twoStop && ct.available && part === "view" ? (
        <button
          type="button"
          className="chip"
          aria-pressed={ct.on}
          onClick={() => {
            ct.onChange(!ct.on);
            onInteract();
          }}
        >
          {CT_REFERENCE_LABEL}
        </button>
      ) : null}
      {inTop && apartOffered && !apart.missing && apart.store ? (
        <TakeApartSlider
          store={apart.store}
          reducedMotion={apart.reducedMotion}
          onInteract={onInteract}
        />
      ) : null}
      {!inNotes || !apartOffered ? null : apart.missing ? (
        <p className="text-muted-foreground mt-2 text-xs">
          {apart.missing === "hra" ? TAKE_APART_NEEDS_HRA : TAKE_APART_NEEDS_BODYPARTS3D}
        </p>
      ) : apart.store ? (
        <TakeApartNotes
          store={apart.store}
          female={apart.female}
          credits={part === "all"}
        />
      ) : null}
      {/* With the other notes, not only in View: a link opens this view without View. */}
      {twoStop && ct.available && ct.on && inNotes ? (
        <p className="text-muted-foreground mt-2 text-xs">
          {ct.failed ? CT_REFERENCE_FAILED : CT_REFERENCE_NOTE}
        </p>
      ) : null}
      {twoStop && ct.available && ct.on && inView && ct.onHeart ? (
        <button type="button" className="chip mt-2" onClick={ct.onHeart}>
          {CT_REFERENCE_HEART}
        </button>
      ) : null}
      {twoStop || !inTop ? null : (
        <>
          <div className="flex items-baseline justify-between gap-3">
            <label htmlFor={sliderId} className="text-muted-foreground text-xs">
              Depth
            </label>
            <span className="text-xs">{depthValueText(state.targetDepth)}</span>
          </div>
          <input
            id={sliderId}
            type="range"
            min={DEPTH_MIN}
            max={DEPTH_MAX}
            step={0.01}
            value={state.targetDepth}
            list={listId}
            aria-valuetext={depthValueText(state.targetDepth)}
            disabled={notInstalled}
            onChange={(event) => {
              dispatch({ type: "depth", depth: Number(event.target.value) });
              onInteract();
            }}
            onPointerUp={() => dispatch({ type: "release" })}
            onKeyDown={onKeyDown}
            className="mt-1 w-full accent-[var(--primary)] disabled:opacity-50"
          />
          <datalist id={listId}>
            {DEPTH_STOPS.map((stop) => (
              <option
                key={stop.layer}
                value={stop.depth}
                label={LAYER_LABEL[stop.layer]}
              />
            ))}
          </datalist>
          <div className="mt-2 grid grid-cols-4 gap-1">
            {DEPTH_STOPS.map((stop) => (
              <button
                key={stop.layer}
                type="button"
                className="chip"
                aria-pressed={Math.abs(state.targetDepth - stop.depth) < 0.02}
                disabled={notInstalled}
                onClick={() => {
                  dispatch({ type: "depth", depth: stop.depth });
                  onInteract();
                }}
              >
                {LAYER_LABEL[stop.layer]}
              </button>
            ))}
          </div>
        </>
      )}

      {fitted.available && inView ? (
        <label className="mt-2 flex items-center gap-1.5 text-xs">
          <input
            type="checkbox"
            checked={state.fitAtlas}
            disabled={notInstalled}
            onChange={(event) => dispatch({ type: "fitAtlas", on: event.target.checked })}
          />
          {FIT_ATLAS_TOGGLE}
        </label>
      ) : null}

      {inNotes ? (
        <div
          aria-live="polite"
          className={`text-muted-foreground space-y-1 text-xs ${part === "notes" ? "" : "mt-2"}`}
        >
          {notInstalled ? <p>{ANATOMY_NOT_INSTALLED}</p> : null}
          {atlasOn && ct.linkMissing ? <p>{CT_REFERENCE_LINK_MISSING}</p> : null}
          {sexNote && !ctShown ? <p className="text-foreground">{sexNote}</p> : null}
          {load.kind === "loading" && !ctShown ? (
            <p>
              {anatomyLoading(null)}
              {/* Visual progress only: a changing number in a live region is announced every step. */}
              {load.percent !== null ? (
                <span aria-hidden="true"> {Math.round(load.percent)}%</span>
              ) : null}
            </p>
          ) : null}
          {load.kind === "error" && !ctShown ? (
            <p>
              {ANATOMY_LOAD_ERROR}{" "}
              <button
                type="button"
                className="underline"
                onClick={() => dispatch({ type: "retry" })}
              >
                {ANATOMY_RETRY}
              </button>
            </p>
          ) : null}
          {atlasOn && ready && !ready.fitOk ? <p>{ANATOMY_FIT_FAILED}</p> : null}
          {compact || !atlasOn ? null : atlasNotes}
          {/* What this atlas lacks stays in sight: it changes what the layers show.
            The CT reference shows no atlas, so its own note says what it holds. */}
          {atlasOn && coverage ? <p>{coverage}</p> : null}
        </div>
      ) : null}

      {inView ? (
        <details className="mt-3" open={part === "view" ? true : undefined}>
          <summary className="text-muted-foreground cursor-pointer text-xs">
            Layers and organ systems
          </summary>
          <div className="mt-2 flex flex-wrap gap-3 text-xs">
            {ATLAS_LAYER_IDS.filter((layer) => !twoStop || layer === "organs").map(
              (layer) => (
                <label key={layer} className="flex items-center gap-1">
                  <input
                    type="checkbox"
                    checked={state.layers[layer]}
                    disabled={notInstalled}
                    onChange={() => dispatch({ type: "toggleLayer", layer })}
                  />
                  {LAYER_LABEL[layer]}
                </label>
              ),
            )}
            {faintGroups.map((group) => (
              <label key={group.key} className="flex items-center gap-1">
                <input
                  type="checkbox"
                  checked={!state.hiddenGroups.includes(group.key)}
                  disabled={notInstalled || !state.layers.organs}
                  onChange={() => dispatch({ type: "toggleGroup", group: group.key })}
                />
                {group.label}
              </label>
            ))}
          </div>
          {ready && ready.systems.length > 0 ? (
            <div
              className="mt-2 flex flex-wrap gap-1"
              role="group"
              aria-label="Organ systems"
            >
              {ready.systems.map((system) => (
                <button
                  key={system}
                  type="button"
                  className="chip"
                  aria-pressed={!state.hiddenSystems.includes(system)}
                  onClick={() => dispatch({ type: "toggleSystem", system })}
                >
                  {SYSTEM_LABEL[system]}
                </button>
              ))}
            </div>
          ) : null}
          {ready ? (
            <>
              <label
                htmlFor={highlightId}
                className="text-muted-foreground mt-3 block text-xs"
              >
                {HIGHLIGHT_LABEL}
              </label>
              <select
                id={highlightId}
                value={selectedHighlightValue(state)}
                onChange={(event) => {
                  const option = options.find(
                    (item) => item.value === event.target.value,
                  );
                  // The row's own option is the current highlight already.
                  if (option && option.section !== "from") {
                    dispatch({ type: "highlight", highlight: option.highlight });
                  }
                }}
                className="border-input text-foreground mt-1 w-full rounded-md border px-2 py-1.5 text-sm"
              >
                <option value={options[0].value}>{options[0].label}</option>
                {fromOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
                <optgroup label={HIGHLIGHT_SYSTEMS}>
                  {systemOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </optgroup>
                {groupOptions.length > 0 ? (
                  <optgroup label={HIGHLIGHT_GROUPS}>
                    {groupOptions.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </optgroup>
                ) : null}
              </select>
              {highlightNotes.length > 0 ? (
                <p className="text-muted-foreground mt-1 text-xs">
                  {highlightNotes.join(" ")}
                </p>
              ) : null}
            </>
          ) : null}
          <label htmlFor={pickerId} className="text-muted-foreground mt-3 block text-xs">
            Reference atlas
          </label>
          <select
            id={pickerId}
            value={state.atlasId}
            onChange={(event) => {
              const next = ATLAS_IDS.find((id) => id === event.target.value);
              if (next) dispatch({ type: "atlas", atlasId: next });
            }}
            className="border-input text-foreground mt-1 w-full rounded-md border px-2 py-1.5 text-sm"
          >
            {ATLAS_IDS.map((id) => (
              <option key={id} value={id} disabled={installed !== null && !installed[id]}>
                {ATLAS_OPTION_LABEL[id]}
                {installed !== null && !installed[id] ? " (not installed)" : ""}
              </option>
            ))}
          </select>
          <p className="text-muted-foreground mt-1 text-xs">{ANATOMY_DONOR_NOTE}</p>
          {compact && atlasOn ? (
            <div className="text-muted-foreground mt-3 space-y-1 text-xs">
              <p>{ANATOMY_SHORT_NOTE}</p>
              <details>
                <summary className="cursor-pointer">{ANATOMY_MORE}</summary>
                <div className="mt-1 space-y-1">{atlasNotes}</div>
              </details>
            </div>
          ) : null}
        </details>
      ) : null}

      {/* Full screen covers the page, so what is on screen is credited here too. */}
      {!compact && inNotes && (atlasOn || ctShown) ? (
        <AtlasCredit
          atlasId={state.atlasId}
          fittedShown={fitted.shown}
          skeletonShown={skeletonShown}
          ctShown={ctShown}
          vesselsShown={vesselsShown}
          load={state.load}
        />
      ) : null}
      {!compact && inNotes && !ctShown ? bodyCredit : null}
    </Frame>
  );
};

/** The atlas credit and licence, as one small caption (#985). */
export const AtlasCredit = ({
  atlasId,
  fittedShown,
  skeletonShown = false,
  ctShown = false,
  vesselsShown = false,
  load,
}: Readonly<{
  atlasId: AtlasId;
  fittedShown: boolean;
  skeletonShown?: boolean;
  /** The CT reference is shown instead of the atlas: its credit alone. */
  ctShown?: boolean;
  /** BodyParts3D's vessels drawn in this atlas (`fullBodyVesselsOn`): its credit too. */
  vesselsShown?: boolean;
  /** The atlas load, so the peripheral nerves' credit shows whenever they do. */
  load?: AnatomyLoad;
}>) => {
  const entry = ATLASES[atlasId];
  if (ctShown) {
    return (
      <p className="text-muted-foreground mt-2 text-[0.6875rem] leading-relaxed">
        {CT_REFERENCE_CREDIT}{" "}
        <a
          href={S0859_LICENCE_URL}
          target="_blank"
          rel="noreferrer"
          className="underline"
        >
          CC BY 4.0
        </a>
      </p>
    );
  }
  return (
    <>
      <p className="text-muted-foreground mt-2 text-[0.6875rem] leading-relaxed">
        {entry.attribution}{" "}
        {fittedShown ? ANATOMY_FITTED_CHANGES_NOTE : ANATOMY_CHANGES_NOTE}{" "}
        {skeletonShown ? `${SKELETON_CREDIT} ` : null}
        {vesselsShown ? `${VESSELS_CREDIT} ` : null}
        <a href={entry.licenceUrl} target="_blank" rel="noreferrer" className="underline">
          CC BY 4.0
        </a>
      </p>
      {load ? <NerveCredit load={load} /> : null}
    </>
  );
};
