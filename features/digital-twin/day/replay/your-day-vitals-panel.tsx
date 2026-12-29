"use client";

import { useDeferredValue, useId, useMemo, useState, type ReactNode } from "react";

import { formatNumber } from "@/infrastructure/format-measure";
import { cn } from "@/infrastructure/ui";
import { localClock } from "@/packages/query-tools/replay/local-time";

import { type GlucoseStatus } from "../../anatomy/glucose-flow";
import {
  useReplayGlowCues,
  useReplayOrganCues,
  useReplayOrganCueSets,
  useReplaySnapshot,
} from "../../replay/replay-provider";
import { type AtlasOrganCue } from "../../replay/replay-organ-cues";
import { type YourDayChartId } from "../charts/your-day-charts";
import { PARTICLE_KINDS, type ParticleKind } from "../charts/your-day-particle-sources";
import { type YourDayCameraRequest } from "../your-day-camera";
import { TwinHeroDayViewer } from "../../twin-hero-stage";
import { YOUR_DAY_COPY } from "../../twin-page-copy";
import { type YourDayOrgan } from "../your-day-viewer";
import {
  availableVitalSeries,
  vitalReadingAt,
  type VitalSeries,
} from "./your-day-vitals";
import {
  labParticleReadings,
  replayParticleReading,
  selectedParticleSource,
  type ParticleSelection,
  type ParticleSourceChart,
  type ParticleSourceOptions,
  type ReplayParticleModel,
} from "./your-day-particle-model";

const LABEL = { heart: "Heart rate", blood: "Blood glucose", sensor: "Sensor glucose" };

function VitalReadout({
  group,
  options,
  selected,
  onSelect,
  cursorMs,
  zone,
}: Readonly<{
  group: "heart" | "glucose";
  options: readonly VitalSeries[];
  selected: VitalSeries | undefined;
  onSelect?: (id: string) => void;
  cursorMs: number;
  zone: string;
}>) {
  const id = useId();
  const state = vitalReadingAt(selected, cursorMs);
  const label = group === "heart" ? "Heart rate" : "Glucose";
  const at =
    state.state === "unavailable"
      ? null
      : localClock(new Date(state.reading.at), zone).time;
  const source =
    state.state === "unavailable" ? selected?.source : state.reading.source.name;
  return (
    <div className="min-w-0">
      <p className="text-sm font-medium">{selected ? LABEL[selected.metric] : label}</p>
      {onSelect && options.length > 1 && (
        <div className="mt-1">
          <label htmlFor={id} className="sr-only">
            {label} animation source
          </label>
          <select
            id={id}
            className="bg-card border-input w-full rounded-md border px-1 py-1 text-xs"
            value={selected?.id ?? ""}
            onChange={(event) => onSelect(event.target.value)}
          >
            {options.map((option, index) => (
              <option key={option.id} value={option.id}>
                {LABEL[option.metric]} · {option.source}
                {options.some(
                  (entry) =>
                    entry.id !== option.id &&
                    entry.metric === option.metric &&
                    entry.source === option.source,
                )
                  ? ` (${index + 1})`
                  : ""}
              </option>
            ))}
          </select>
        </div>
      )}
      <p className="mt-1 text-sm tabular-nums">
        {state.state === "available"
          ? `${formatNumber(state.reading.value, Number.isInteger(state.reading.value) ? 0 : 1)} ${group === "heart" ? "bpm" : "mg/dL"}`
          : "No current reading"}
      </p>
      <p className="text-muted-foreground text-xs">
        {state.state === "stale"
          ? `Last recorded at ${at}`
          : state.state === "available"
            ? `${source} · ${at}`
            : state.text}
      </p>
    </div>
  );
}

export function YourDayVitalsPanel({
  series,
  particleOptions,
  particleSelection,
  onParticleSource,
  reducedMotion,
  personal,
  cameraRequest,
  day,
  children,
  organ,
  onOrgan,
  onClearOrgan,
  onOrganAtlas,
  onApart,
}: Readonly<{
  series: ReadonlyMap<YourDayChartId, VitalSeries>;
  particleOptions: ParticleSourceOptions;
  particleSelection: ParticleSelection;
  onParticleSource: (kind: ParticleKind, id: YourDayChartId) => void;
  reducedMotion: boolean;
  personal: boolean;
  cameraRequest?: YourDayCameraRequest;
  /**
   * The day the series belong to, when the replay runs over several days;
   * a lab's last result then carries over from earlier days.
   */
  day?: string;
  children?: ReactNode;
  organ: YourDayOrgan | null;
  onOrgan: (organ: YourDayOrgan) => void;
  onClearOrgan: () => void;
  onOrganAtlas: (groups: ReadonlySet<string>) => void;
  onApart?: (apart: boolean) => void;
}>) {
  const { cursorMs: liveCursorMs, selection, status } = useReplaySnapshot();
  const playing = status === "playing";
  // The thumb and clock follow the pointer; the 3D effects can trail a drag.
  const cursorMs = useDeferredValue(liveCursorMs);
  const glowCues = useReplayGlowCues();
  const organCues = useReplayOrganCues();
  const labDay = day ?? selection.day;
  const carryLabs = day !== undefined;
  const [heartId, setHeart] = useState("");
  const [particleStatus, setParticleStatus] = useState<GlucoseStatus>("idle");
  const [retry, setRetry] = useState(0);
  const hearts = useMemo(() => availableVitalSeries(series.values(), "heart"), [series]);
  const heart = hearts.find(({ id }) => id === heartId) ?? hearts[0];
  const hr = vitalReadingAt(heart, cursorMs);
  const groups = useMemo(
    () =>
      PARTICLE_KINDS.map((kind) => {
        const options = particleOptions[kind];
        const chart = selectedParticleSource(kind, options, particleSelection);
        return {
          kind,
          options,
          chart,
          vitals: chart ? series.get(chart.id) : undefined,
          labs:
            chart && kind !== "glucose"
              ? labParticleReadings(chart, labDay, carryLabs)
              : [],
        };
      }),
    [particleOptions, particleSelection, labDay, carryLabs, series],
  );
  const particles = useMemo(() => {
    const models: ReplayParticleModel[] = [];
    for (const { kind, chart, vitals, labs } of groups) {
      // Over a range, a day without readings keeps its layer at zero, so
      // seeking across days never tears down and rebuilds the particles.
      if (chart && (carryLabs || vitals?.readings.length || labs.length)) {
        const { density } = replayParticleReading(chart, vitals, labs, cursorMs);
        const { style, origin, glow, speed } = chart.particleSource;
        models.push({ kind, density, ...style, ...(origin && { origin, glow, speed }) });
      }
    }
    return models;
  }, [groups, carryLabs, cursorMs]);
  const sourceControls = groups.filter(
    ({ kind, options, chart }) =>
      options.length > 1 ||
      (options.length === 1 && !chart) ||
      (personal && kind === "glucose" && chart),
  );

  const visibleSourceControls = playing ? sourceControls : [];
  const hasParticleNotice = playing && particles.length > 0 && particleStatus === "error";
  return (
    <>
      <section
        aria-label={YOUR_DAY_COPY.viewerRegion}
        className="surface min-w-0 p-2 empty:hidden"
      >
        <TwinHeroDayViewer
          organ={organ}
          onOrgan={onOrgan}
          onClearOrgan={onClearOrgan}
          onOrganAtlas={onOrganAtlas}
          onApart={onApart}
          playing={playing}
          glowCues={glowCues}
          organCues={organCues}
          reducedMotion={reducedMotion}
          bpm={hr.state === "available" ? hr.reading.value : null}
          particles={particles}
          particleRetry={retry}
          onParticleStatus={setParticleStatus}
          showVitals={heart !== undefined || particles.length > 0}
          cameraRequest={cameraRequest}
        />
      </section>
      {(personal ||
        visibleSourceControls.length > 0 ||
        hasParticleNotice ||
        children) && (
        <div className="surface min-w-0 space-y-2 p-2">
          {children}
          {personal && (
            <section aria-label="Replay vitals" className="space-y-2 px-2 pb-2">
              <p className="text-eyebrow">Personal readings</p>
              <div className="grid gap-2 @min-[20rem]:grid-cols-2">
                <VitalReadout
                  group="heart"
                  options={hearts}
                  selected={heart}
                  onSelect={setHeart}
                  cursorMs={cursorMs}
                  zone={selection.time_zone}
                />
              </div>
            </section>
          )}
          {visibleSourceControls.length > 0 && (
            <section aria-label="Replay particle sources" className="space-y-2 px-2 pb-2">
              {visibleSourceControls.map(({ kind, options, chart, vitals }) => (
                <div key={kind}>
                  <ParticleSourcePicker
                    options={options}
                    chart={chart}
                    onSelect={(id) => onParticleSource(kind, id)}
                  />
                  {kind === "glucose" && chart && (
                    <VitalReadout
                      group="glucose"
                      options={[]}
                      selected={vitals}
                      cursorMs={cursorMs}
                      zone={selection.time_zone}
                    />
                  )}
                </div>
              ))}
            </section>
          )}
          {/* Particles not fetched is a setup step for us, not news for a visitor:
          the body simply shows no particles (docs/anatomy.md names the fetch). */}
          {hasParticleNotice && (
            <p role="status" className="text-muted-foreground text-xs">
              Could not load the particles.{" "}
              <button
                type="button"
                className="underline"
                onClick={() => setRetry((value) => value + 1)}
              >
                Try again
              </button>
            </p>
          )}
        </div>
      )}
    </>
  );
}

/** The caption's lines for the effects showing together, each once. */
function organEffectLines(cues: readonly AtlasOrganCue[], zone: string) {
  // Ripples of one sample time are one line naming every chart sampled then.
  const samples = new Map<number, string[]>();
  for (const { effect, at, label } of cues) {
    if (effect !== "ripple" || at === undefined) continue;
    const names = samples.get(at) ?? [];
    if (!names.includes(label)) names.push(label);
    samples.set(at, names);
  }
  return [
    ...[...samples].map(([at, names]) =>
      YOUR_DAY_COPY.organEffects.ripple(localClock(new Date(at), zone).time, names),
    ),
    ...new Set(
      cues.filter(({ effect }) => effect !== "ripple").map(({ label }) => label),
    ),
  ];
}

const CAPTION_TEXT = "text-muted-foreground px-2 py-2 text-xs tabular-nums";

function OrganEffectsText({
  lines,
  range,
}: Readonly<{ lines: readonly string[]; range: boolean }>) {
  return (
    <>
      <ul className="space-y-0.5">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      <p className="mt-1">{YOUR_DAY_COPY.organEffects.note(range)}</p>
    </>
  );
}

/**
 * The organ-effects caption for the replay on screen, at the top of the chart
 * column beside the picture (below it on a phone), so it is seen without
 * scrolling and covers nothing drawn. Every caption this replay will show lies
 * unseen in the same grid cell, so the place is as tall as the tallest one at
 * any width, and the cards below do not jump as lines come and go. A replay
 * without organ effects keeps no place; nor does one whose effects are not
 * drawn (`drawnOrganCueLists`), and a long range's place can grow as days load.
 */
export function ReplayOrganEffectsCaption({ range }: Readonly<{ range: boolean }>) {
  const { selection, status } = useReplaySnapshot();
  const cues = useReplayOrganCues();
  const sets = useReplayOrganCueSets();
  const zone = selection.time_zone;
  const places = useMemo(() => {
    // Captions that differ only in their digits (a time, a reading) need the same place.
    const byShape = new Map<string, readonly string[]>();
    for (const set of sets) {
      const lines = organEffectLines(set, zone);
      const shape = lines.join("\n").replace(/\d/g, "0");
      if (lines.length > 0 && !byShape.has(shape)) byShape.set(shape, lines);
    }
    return [...byShape];
  }, [sets, zone]);
  return (
    <div className="grid shrink-0" data-organ-effects-caption="">
      {places.map(([shape, lines]) => (
        <div
          key={shape}
          aria-hidden="true"
          className={cn(CAPTION_TEXT, "invisible [grid-area:1/1]")}
          data-organ-effects-place=""
        >
          <OrganEffectsText lines={lines} range={range} />
        </div>
      ))}
      <div className="min-w-0 [grid-area:1/1]">
        <OrganEffectsCaption
          cues={cues}
          playing={status === "playing"}
          zone={zone}
          range={range}
        />
      </div>
    </div>
  );
}

/**
 * What the organ effects under the cursor show, in words: the gauge's position,
 * and the sweep's "filtering" or "making", which the picture alone cannot say.
 * Polite, so a seek does not interrupt a screen reader, and quiet while the
 * replay plays (a range changes them every few seconds); the lines stay
 * readable.
 */
export function OrganEffectsCaption({
  cues,
  playing,
  zone,
  range,
}: Readonly<{
  cues: readonly AtlasOrganCue[];
  /** While the replay plays the lines change often; they are read out when it stops. */
  playing: boolean;
  zone: string;
  /** A range shows each result for longer (`RANGE_SHOW_MS`). */
  range: boolean;
}>) {
  const lines = organEffectLines(cues, zone);
  // One live region that stays: read out what shows when the replay stops,
  // never at every change while it plays (a range changes it every few seconds).
  const spoken = playing ? "" : lines.join(" ");
  return (
    <>
      {lines.length > 0 && (
        <section aria-label={YOUR_DAY_COPY.organEffects.region} className={CAPTION_TEXT}>
          <OrganEffectsText lines={lines} range={range} />
        </section>
      )}
      <p className="sr-only" aria-live="polite" data-organ-effects-live="">
        {spoken}
      </p>
    </>
  );
}

function ParticleSourcePicker({
  options,
  chart,
  onSelect,
}: Readonly<{
  options: readonly ParticleSourceChart[];
  chart: ParticleSourceChart | undefined;
  onSelect: (id: YourDayChartId) => void;
}>) {
  const id = useId();
  const label = options[0]?.particleSource.label;
  if (!label || (chart && options.length === 1)) return null;
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="text-xs">
        {label} particle source
      </label>
      <select
        id={id}
        className="bg-card border-input ml-2 max-w-full rounded-md border px-1 py-1 text-xs"
        value={chart?.id ?? ""}
        onChange={(event) => {
          const option = options.find(({ id }) => id === event.target.value);
          if (option) onSelect(option.id);
        }}
      >
        <option value="" disabled>
          Choose a visible chart
        </option>
        {options.map((option, index) => {
          const title = `${option.label} · ${option.sources.join(", ")}`;
          const duplicate = options.some(
            (entry) =>
              entry.id !== option.id &&
              entry.label === option.label &&
              entry.sources.join(", ") === option.sources.join(", "),
          );
          return (
            <option key={option.id} value={option.id}>
              {title}
              {duplicate ? ` (${index + 1})` : ""}
            </option>
          );
        })}
      </select>
    </div>
  );
}
