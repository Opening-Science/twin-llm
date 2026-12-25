"use client";

import { AnimatePresence, motion, useIsPresent } from "motion/react";
import { Focus } from "lucide-react";
import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";

import { useReducedMotion } from "@/infrastructure/ui-kit/use-reduced-motion";
import { ATLASES, DEFAULT_ATLAS_ID } from "@/packages/anatomy/manifest";
import { type PopulationContext } from "@/packages/biomarkers/population";
import {
  dayAfter,
  dayBefore,
  localClock,
  localDayBounds,
} from "@/packages/query-tools/replay/local-time";
import { type ReplayKey } from "@/packages/query-tools/replay/replay-day";

import { ANATOMY_CHANGES_NOTE } from "../anatomy/anatomy-copy";
import {
  ReplayProvider,
  useReplayActions,
  useReplaySnapshot,
} from "../replay/replay-provider";
import { TwinDayTools } from "../twin-day-tools";
import { TwinWorkspacePanel, TwinWorkspaceReplay } from "../twin-hero-stage";
import { YOUR_DAY, YOUR_DAY_COPY } from "../twin-page-copy";
import { YourDayChart } from "./charts/your-day-chart";
import { ACTIVITY_CHART_ID } from "./charts/activity-chart";
import { YourDayActivityChart } from "./charts/your-day-activity-chart";
import { YourDayChartPicker } from "./charts/your-day-chart-picker";
import { useSavedPanels } from "./charts/use-saved-panels";
import {
  browserChartStorage,
  createChartMemory,
  type ChartDigest,
  type ChartMemory,
  type ChartStorage,
} from "./charts/your-day-chart-memory";
import {
  dayChartIds,
  dayPointCount,
  SLEEP_CHART_ID,
  type YourDayChartDefinition,
  type YourDayChartId,
} from "./charts/your-day-charts";
import { YourDayDatePicker } from "./your-day-date-picker";
import { type TimeSelection } from "./time-selection";
import { buildPickerCatalog } from "./charts/your-day-picker-catalog";
import { YourDayReplay } from "./replay/your-day-replay";
import {
  particleSourceOptions,
  retainParticleSources,
  type ParticleSelection,
} from "./replay/your-day-particle-model";
import {
  ReplayOrganEffectsCaption,
  YourDayVitalsPanel,
} from "./replay/your-day-vitals-panel";
import {
  type PickDay,
  type PickerCatalog,
  rangeDayCharts,
  type RangeCardsView,
  type RangeMetric,
} from "./range/range-metrics";
import { vitalSeriesForChart, type VitalSeries } from "./replay/your-day-vitals";
import {
  type TimelineEvent,
  type YourDayReplayData,
} from "./replay/your-day-replay-events";
import { type RangeTimeline, type YourDayDemo } from "./data/your-day-replay-demo";
import { type YourDayKit } from "./data/your-day-kit";
import {
  ClockHeartCard,
  ClockStagesCard,
  ClockStepsCard,
  RemoveChartButton,
} from "./kit/your-day-kit-cards";
import { PairCard, ScoreCard } from "../shared/kit-day-cards";
import { ChartPulse, ChartPulseScope } from "./chart-pulse";
import { drawnGlowCueLists, drawnOrganCueLists } from "./drawn-cues";
import { YOUR_TEN_DAYS_COPY } from "../twin-page-copy";
import { fillRows } from "./your-day-grid";
import {
  chartsForOrgan,
  mapsToOrgan,
  organForChart,
  yourDayOrgan,
} from "./your-day-organs";
import { YOUR_DAY_ORGAN_ATLAS } from "./your-day-atlas";
import { type YourDayOrgan } from "./your-day-viewer";

// Both HRA donors (female and male) carry the same credit and licence.
const atlas = ATLASES[YOUR_DAY_ORGAN_ATLAS];
const TEN = YOUR_TEN_DAYS_COPY;
const ORGAN = YOUR_DAY_COPY.organView;
const DEFAULT_PARTICLE_SELECTION: ParticleSelection = {};
const NO_POPULATION: PopulationContext = {};
/** Picker charts drawn as kit cards (#984); the others keep Berk's chart. */
const KIT_CHARTS: ReadonlySet<YourDayChartId> = new Set([
  "heart_rate",
  "steps",
  "resting_heart_rate",
  "hrv_rmssd",
]);

function AnimatedChartCard({
  children,
  chartId,
  reducedMotion,
  className = "",
  spans,
}: Readonly<{
  children: ReactNode;
  /** The chart the card shows: its dot pulses while the chart animates the Atlas. */
  chartId?: string;
  reducedMotion: boolean;
  className?: string;
  /** Columns in Your Day's kit grid at two and at three across (`your-day-grid.ts`). */
  spans?: Readonly<{ two: number; three: number }>;
}>) {
  const isPresent = useIsPresent();
  return (
    <motion.div
      className={`twin-replay-chart-cell grid min-h-0 min-w-0 ${className}`}
      inert={!isPresent}
      style={
        spans
          ? ({ "--two": spans.two, "--three": spans.three } as CSSProperties)
          : undefined
      }
      layout={reducedMotion ? false : "position"}
      initial={reducedMotion ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reducedMotion ? undefined : { opacity: 0, y: -8 }}
      transition={{ duration: reducedMotion ? 0 : 0.2, ease: "easeOut" }}
    >
      {chartId === undefined ? (
        children
      ) : (
        <ChartPulse id={chartId}>{children}</ChartPulse>
      )}
    </motion.div>
  );
}

/**
 * One timeline over several days: each loaded day's events, in order. A
 * night belongs to both days it touches, so overlapping events of the same
 * kind and name join into one.
 */
function mergeReplays(
  days: readonly (readonly TimelineEvent[])[],
  notice: string | null,
  selection: ReplayKey,
): YourDayReplayData {
  const events: TimelineEvent[] = [];
  for (const event of days
    .flat()
    .sort((a, b) => a.start - b.start || a.id.localeCompare(b.id))) {
    const same = events.findLast(
      (one) => one.kind === event.kind && one.label === event.label,
    );
    if (same && same.end > same.start && event.start <= same.end) {
      events[events.indexOf(same)] = { ...same, end: Math.max(same.end, event.end) };
    } else {
      events.push(event);
    }
  }
  return {
    selection,
    notice,
    events,
    phases: [],
  };
}

/**
 * The local day under the replay cursor, for a replay over several days.
 * What it renders changes only when the day does, not on every frame. It
 * asks for the day and the ones either side, so readings are there as play
 * reaches them.
 */
function FollowReplayDay({
  zone,
  onDay,
  render,
}: Readonly<{
  zone: string;
  onDay?: (day: string) => void;
  render: (day: string, pickDay: PickDay) => ReactNode;
}>) {
  const { cursorMs } = useReplaySnapshot();
  const { seek } = useReplayActions();
  // A drag across days redraws the range's cards behind the thumb, not before it.
  const day = useDeferredValue(localClock(new Date(cursorMs), zone).day);
  useEffect(() => {
    onDay?.(day);
    onDay?.(dayAfter(day));
    // A lab's last result may be from the day before.
    onDay?.(dayBefore(day));
  }, [day, onDay]);
  return useMemo(
    () =>
      render(day, (next, at) => {
        // A reading's own time, when it falls on the day picked; else the day's start.
        const atMs = at === undefined ? Number.NaN : Date.parse(at);
        seek(
          Number.isFinite(atMs) && localClock(new Date(atMs), zone).day === next
            ? atMs
            : localDayBounds(next, zone).start.getTime(),
        );
      }),
    [day, render, seek, zone],
  );
}

export function YourDayLayout({
  children,
  initialDate,
  demoDays,
  demoIdentity,
  initialChartIds,
  personal = false,
  kit,
  timeSelection,
  onSelectionChange,
  renderRange,
  rangeTools,
  rangeChartIds,
  rangeMetrics,
  rangeTimeline,
  onDayNeeded,
  notice,
  busy = false,
  population = NO_POPULATION,
  chartStorage = browserChartStorage,
  chartDigest,
}: Readonly<{
  children?: ReactNode;
  /** The day shown when no `selection` is given. */
  initialDate: string;
  demoDays: readonly YourDayDemo[];
  demoIdentity: Pick<YourDayDemo["selection"], "subject_ref" | "time_zone">;
  initialChartIds?: readonly YourDayChartId[];
  personal?: boolean;
  kit?: Readonly<Record<string, YourDayKit>>;
  /** A day, or a range the replay plays through; with `onSelectionChange`, owned by the caller. */
  timeSelection?: TimeSelection;
  onSelectionChange?: (next: TimeSelection) => void;
  /**
   * A range's cards for the side panel, given the day under the replay cursor
   * and a way to move the replay to a day.
   */
  renderRange?: (day: string, pickDay: PickDay, view: RangeCardsView) => ReactNode;
  /**
   * The range's own "Add biomarkers", beside the date picker, given the
   * single day's picker list so the range offers the same biomarkers.
   */
  rangeTools?: (dayCatalog: PickerCatalog) => ReactNode;
  /** The measures picked for the range; glucose, LDL and CRP among them drive the particles. */
  rangeChartIds?: readonly YourDayChartId[];
  /** Every measure the range has; a selected organ shows those mapped to it. */
  rangeMetrics?: readonly RangeMetric[];
  /**
   * Every day's timeline events, sent with the page, so the whole range's
   * track is drawn at once; a day's readings still load as the replay nears it.
   */
  rangeTimeline?: RangeTimeline;
  /** The replay reached a day of the range whose readings are not loaded yet. */
  onDayNeeded?: (day: string) => void;
  /** A problem with the URL, said once above the charts. */
  notice?: ReactNode;
  /** A new day or range is on its way from the server. */
  busy?: boolean;
  /**
   * What a published range may depend on (sex, age), for the organ effects'
   * range positions. Without a fact, a range that needs it gives no position.
   */
  population?: PopulationContext;
  /** Where the chart choice is kept; tests pass a fake (#1019). */
  chartStorage?: () => ChartStorage | null;
  /** How the subject ref is hashed for its key; Web Crypto unless a test stubs it. */
  chartDigest?: ChartDigest;
}>) {
  const [localSelection, setLocalSelection] = useState<TimeSelection>(
    () => timeSelection ?? { mode: "day", day: initialDate },
  );
  const current = onSelectionChange
    ? (timeSelection ?? { mode: "day", day: initialDate })
    : localSelection;
  // A range has no day of its own; the replay moves through its days.
  const date = current.mode === "day" ? current.day : current.start;
  const [organ, setOrgan] = useState<(YourDayOrgan & { focusHeading?: boolean }) | null>(
    null,
  );
  const [atlasGroups, setAtlasGroups] = useState<ReadonlySet<string>>();
  const [apart, setApart] = useState(false);
  const catalog = useMemo(
    () =>
      buildPickerCatalog(
        demoDays.map(({ chartData }) => chartData.day),
        undefined,
        demoDays.flatMap(({ observations }) => observations ?? []),
        {
          sleepChart: kit !== undefined,
          activity: demoDays.flatMap(({ chartData }) => chartData.activity ?? []),
        },
      ),
    [demoDays, kit],
  );
  const chartById = useMemo(
    () => new Map(catalog.charts.map((chart) => [chart.id, chart])),
    [catalog],
  );
  // Null until a pick: a new day then opens on its own charts. The page keeps
  // this state across days, so picks stay and show on the days that have them.
  const [picked, setPicked] = useState<readonly YourDayChartId[] | null>(() =>
    initialChartIds ? [...new Set(initialChartIds)] : null,
  );
  const [particleSelection, setParticleSelection] = useState<ParticleSelection>(
    DEFAULT_PARTICLE_SELECTION,
  );
  const [organParticleSelections, setOrganParticleSelections] = useState<
    Readonly<Partial<Record<string, ParticleSelection>>>
  >({});
  const chartIds = useMemo(
    () =>
      dayChartIds(
        picked,
        // Activity is opt-in: a day opens on its other charts.
        [...chartById.keys()].filter((id) => picked || id !== ACTIVITY_CHART_ID),
      ),
    [picked, chartById],
  );
  const optionsFor = (ids: readonly YourDayChartId[]) =>
    particleSourceOptions(ids.flatMap((id) => chartById.get(id) ?? []));
  const setChartIds = (next: (ids: readonly YourDayChartId[]) => YourDayChartId[]) => {
    const nextIds = next(picked ?? chartIds);
    setPicked(nextIds);
    setParticleSelection((selection) =>
      retainParticleSources(selection, optionsFor(nextIds)),
    );
  };
  // The person's own choice, per subject, once the page is in the browser (#1019).
  // The key is a hash of the subject ref, so it is found once in the browser;
  // a pick made before then is kept and saved, not loaded over.
  const memory = useRef<ChartMemory | null>(null);
  const subjectRef = demoIdentity.subject_ref;
  const knownIds = useMemo(() => new Set(chartById.keys()), [chartById]);
  // Stable per catalogue, so the memory is not rebuilt on every render; a
  // restored choice keeps the particles in step, as `setChartIds` does.
  const restoreCharts = useCallback(
    (ids: readonly YourDayChartId[]) => {
      setPicked(ids);
      setParticleSelection((selection) =>
        retainParticleSources(
          selection,
          particleSourceOptions(ids.flatMap((id) => chartById.get(id) ?? [])),
        ),
      );
    },
    [chartById],
  );
  useEffect(() => {
    const current = createChartMemory({
      subjectRef,
      known: knownIds,
      storage: chartStorage,
      onRestore: restoreCharts,
      digest: chartDigest,
    });
    memory.current = current;
    return () => {
      current.dispose();
      if (memory.current === current) memory.current = null;
    };
  }, [subjectRef, knownIds, chartStorage, chartDigest, restoreCharts]);
  // Apply and Remove are saved once the new picks are on the page, so the save
  // sees the picks the updater produced, not the ones this render read.
  const chosen = useRef(false);
  const chooseCharts = (next: (ids: readonly YourDayChartId[]) => YourDayChartId[]) => {
    chosen.current = true;
    setChartIds(next);
  };
  useEffect(() => {
    if (!chosen.current || !picked) return;
    chosen.current = false;
    memory.current?.choose(picked);
  }, [picked]);
  const today = kit?.[date];
  const savedPanels = useSavedPanels({
    subjectRef,
    storage: chartStorage,
    digest: chartDigest,
  });
  const picker = !organ && (
    <YourDayChartPicker
      catalog={catalog}
      active={chartIds}
      onApply={(ids) =>
        // Picks for charts this day lacks were never shown, so never dropped.
        chooseCharts((all) => [...ids, ...all.filter((id) => !chartById.has(id))])
      }
      panels={{
        list: savedPanels.panels,
        onSave: savedPanels.save,
        onRemove: savedPanels.remove,
        // A panel replaces the picks, the ones this day lacks too (#944).
        onUse: (panel) => chooseCharts(() => [...panel.charts]),
      }}
    />
  );
  const removeChart = (gone: YourDayChartId) => {
    chooseCharts((ids) => ids.filter((chartId) => chartId !== gone));
    chartsTitle.current?.focus({ preventScroll: true });
  };
  const kitDay =
    demoDays.find(({ selection: one }) => one.day === date)?.chartData ?? null;
  const visibleChartIds = organ
    ? chartsForOrgan(organ.id, catalog.charts, kitDay).map(({ id }) => id)
    : chartIds;
  const organEmpty = organ !== null && visibleChartIds.length === 0;
  // With an organ selected, a range shows every measure mapped to it with a reading.
  const organId = organ?.id;
  const visibleRangeMetrics = useMemo(
    () =>
      organId
        ? (rangeMetrics ?? []).filter(
            ({ organs, values }) =>
              mapsToOrgan(organs, organId) && values.some((value) => value !== null),
          )
        : (rangeChartIds ?? []).flatMap(
            (id) => rangeMetrics?.find((metric) => metric.id === id) ?? [],
          ),
    [organId, rangeMetrics, rangeChartIds],
  );
  const visibleRangeIds = visibleRangeMetrics.map(({ id }) => id);
  // A range's particles follow its own cards, as a day's follow its charts.
  const particleOptions =
    current.mode === "range"
      ? particleSourceOptions(rangeDayCharts(visibleRangeMetrics, catalog.charts))
      : optionsFor(visibleChartIds);
  const scopedParticleSelection = organ
    ? (organParticleSelections[organ.id] ?? DEFAULT_PARTICLE_SELECTION)
    : particleSelection;
  const kitCells = visibleChartIds.flatMap((id) =>
    id === SLEEP_CHART_ID ? ["stages", "score"] : [id],
  );
  // A row's spare column goes to a card with a curve to draw, not one with a
  // single reading and a large "No data".
  const canWiden = (index: number) => {
    const chart = chartById.get(kitCells[index] as YourDayChartId);
    return !chart || dayPointCount(chart, kitDay) >= 2;
  };
  const two = fillRows(
    kitCells.map(() => 1),
    2,
    canWiden,
  );
  const three = fillRows(
    kitCells.map((cell) => (cell === "stages" ? 2 : 1)),
    3,
    canWiden,
  );
  const kitSpans = new Map(
    kitCells.map((cell, index) => [cell, { two: two[index]!, three: three[index]! }]),
  );
  /** The kit card for a picker slot drawn from the kit (#984). */
  const kitCard = (id: YourDayChartId, compact: boolean, headerAction?: ReactNode) =>
    id === "heart_rate" ? (
      <ClockHeartCard
        hours={today?.hours ?? null}
        when={TEN.todayWords}
        compact={compact}
        headerAction={headerAction}
      />
    ) : id === "steps" ? (
      <ClockStepsCard
        steps={today?.steps ?? null}
        when={TEN.todayWords}
        compact={compact}
        headerAction={headerAction}
      />
    ) : id === "resting_heart_rate" ? (
      <PairCard
        label={TEN.label.resting}
        headerProvenance
        headerAction={headerAction}
        name="resting heart rate"
        unit="bpm"
        value={today?.resting.value ?? null}
        usual={today?.resting.usual ?? null}
        when={TEN.lastNightWords}
      />
    ) : (
      <PairCard
        label={TEN.label.hrv}
        headerProvenance
        headerAction={headerAction}
        name="HRV"
        unit="ms"
        value={today?.hrv.value ?? null}
        usual={today?.hrv.usual ?? null}
        when={TEN.lastNightWords}
      />
    );
  const reducedMotion = useReducedMotion();
  const chartsTitle = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (organ?.focusHeading) chartsTitle.current?.focus();
  }, [organ]);
  const clearOrgan = () => setOrgan(null);
  // The viewer frames the selected organ, wherever it was chosen.
  // Named as a click on the twin names it: Sleep's `allenbrain` reads "Brain".
  const selectOrgan = useCallback((group: string) => {
    setOrgan({ ...yourDayOrgan(group), focusHeading: true });
  }, []);
  const chartOrganAction = (chart: YourDayChartDefinition) => {
    const id = organForChart(chart, atlasGroups);
    return id ? () => selectOrgan(id) : undefined;
  };
  const showAnatomyButton = (label: string, select: () => void) => (
    <button
      type="button"
      className="quiet-link grid size-8 shrink-0 place-items-center rounded-md"
      aria-label={YOUR_DAY_COPY.chart.focus(label)}
      onClick={select}
    >
      <Focus aria-hidden="true" className="size-4" />
    </button>
  );
  const kitActions = (chart: YourDayChartDefinition, remove?: ReactNode) => {
    const select = chartOrganAction(chart);
    return (
      <>
        {select && showAnatomyButton(chart.label, select)}
        {remove}
      </>
    );
  };
  const rangeView: RangeCardsView = {
    chartIds: visibleRangeIds,
    removable: !organ,
    cardAction: organ
      ? undefined
      : (metric) => {
          const id = metric.organs?.find((group) => atlasGroups?.has(group) ?? true);
          return id ? showAnatomyButton(metric.label, () => selectOrgan(id)) : undefined;
        },
    emptyText: organ ? ORGAN.empty : undefined,
  };
  const data = useMemo(
    () => demoDays.find(({ selection }) => selection.day === date) ?? null,
    [demoDays, date],
  );
  const range = current.mode === "range" ? current : null;
  const selection = range
    ? { ...demoIdentity, day: range.start }
    : (data?.selection ?? { ...demoIdentity, day: date });
  // The picked charts' glow intervals: the day on show, or, in a range, every
  // loaded day of it for the range's picks, all on the range's one clock.
  const rangeStart = range?.start;
  const rangeEnd = range?.end;
  const { subject_ref: subject, time_zone: zone } = demoIdentity;
  // A range's glow and organ effects follow its visible cards, as its particles
  // do, so removing a card (Sleep, Activity, a lab) removes its effects. A card's
  // single-day chart is found as theirs is (a person's own measure by `measure`).
  const rangeCharts = useMemo(
    () => rangeDayCharts(visibleRangeMetrics, catalog.charts),
    [visibleRangeMetrics, catalog],
  );
  // A range card pulses for its single-day charts; a day's cards are their charts.
  const cardCharts = useMemo(
    () =>
      new Map(
        range
          ? visibleRangeMetrics.map((metric) => [
              metric.id,
              rangeDayCharts([metric], catalog.charts).map(({ id }) => id),
            ])
          : [],
      ),
    [range, visibleRangeMetrics, catalog],
  );
  const glowCueLists = useMemo(() => {
    if (rangeStart === undefined || rangeEnd === undefined) {
      return data
        ? chartIds.flatMap((chartId) => {
            const cues = chartById.get(chartId)?.glowCues?.(data.chartData);
            return cues?.length ? [{ chartId, selection: data.selection, cues }] : [];
          })
        : [];
    }
    const key = { subject_ref: subject, time_zone: zone, day: rangeStart };
    const loaded = demoDays.filter(
      ({ selection: one }) => one.day >= rangeStart && one.day <= rangeEnd,
    );
    return rangeCharts.flatMap(({ id: chartId, glowCues }) => {
      const cues = glowCues ? loaded.flatMap(({ chartData }) => glowCues(chartData)) : [];
      return cues.length ? [{ chartId, selection: key, cues }] : [];
    });
  }, [
    data,
    rangeStart,
    rangeEnd,
    chartIds,
    chartById,
    demoDays,
    subject,
    zone,
    rangeCharts,
  ]);
  // The picked charts' organ effects, as their glow: removing a chart removes them.
  const organCueLists = useMemo(() => {
    if (rangeStart === undefined || rangeEnd === undefined) {
      return data
        ? chartIds.flatMap((chartId) => {
            const cues = chartById
              .get(chartId)
              ?.organCues?.(data.chartData, { population });
            return cues?.length ? [{ chartId, selection: data.selection, cues }] : [];
          })
        : [];
    }
    const key = { subject_ref: subject, time_zone: zone, day: rangeStart };
    const loaded = demoDays.filter(
      ({ selection: one }) => one.day >= rangeStart && one.day <= rangeEnd,
    );
    return rangeCharts.flatMap(({ id: chartId, organCues }) => {
      const cues = organCues
        ? loaded.flatMap(({ chartData }) =>
            organCues(chartData, { carry: true, population }),
          )
        : [];
      return cues.length ? [{ chartId, selection: key, cues }] : [];
    });
  }, [
    data,
    rangeStart,
    rangeEnd,
    chartIds,
    chartById,
    demoDays,
    subject,
    zone,
    rangeCharts,
    population,
  ]);
  // What the body on screen draws: the replay's caption and the cards' dots
  // read these too, so they never show an effect that is not drawn.
  const drawnOrgan = useMemo(
    () => drawnOrganCueLists(organCueLists, atlasGroups, apart),
    [organCueLists, atlasGroups, apart],
  );
  const drawnGlow = useMemo(
    () => drawnGlowCueLists(glowCueLists, apart),
    [glowCueLists, apart],
  );
  // Worked out again only when the day changes: FollowReplayDay keeps the rest.
  const seriesFor = (day: string): ReadonlyMap<YourDayChartId, VitalSeries> => {
    const activeDay = demoDays.find((one) => one.selection.day === day)?.chartData.day;
    return new Map(
      activeDay
        ? catalog.charts.flatMap((chart) => {
            const one = vitalSeriesForChart(chart, activeDay, activeDay);
            return one ? [[one.id, one] as const] : [];
          })
        : [],
    );
  };
  const vitalSeries = seriesFor(date);
  const rangeReplay = useMemo(() => {
    if (!range) return null;
    const loaded = demoDays.filter(
      ({ selection: one }) => one.day >= range.start && one.day <= range.end,
    );
    const known = new Set(loaded.map(({ selection: one }) => one.day));
    return mergeReplays(
      [
        ...loaded.map(({ events }) => events),
        ...Object.entries(rangeTimeline ?? {}).flatMap(([day, events]) =>
          day >= range.start && day <= range.end && !known.has(day) ? [events] : [],
        ),
      ],
      loaded.find(({ notice }) => notice !== null)?.notice ?? null,
      { ...demoIdentity, day: range.start },
    );
  }, [range, demoDays, demoIdentity, rangeTimeline]);
  // While the replay has organ effects, the caption keeps its place (`ReplayOrganEffectsCaption`).
  const organEffectsOn = drawnOrgan.length > 0;
  const vitalsFor = (day: string) => (
    <div className="space-y-2 empty:hidden">
      <YourDayVitalsPanel
        key={JSON.stringify(
          range
            ? [selection.subject_ref, range.start, range.end, selection.time_zone]
            : [selection.subject_ref, selection.day, selection.time_zone],
        )}
        series={seriesFor(day)}
        day={range ? day : undefined}
        particleOptions={particleOptions}
        particleSelection={scopedParticleSelection}
        onParticleSource={(kind, id) => {
          if (organ) {
            setOrganParticleSelections((current) => ({
              ...current,
              [organ.id]: { ...current[organ.id], [kind]: id },
            }));
          } else {
            setParticleSelection((selection) => ({ ...selection, [kind]: id }));
          }
        }}
        reducedMotion={reducedMotion}
        personal={personal}
        organ={organ}
        onClearOrgan={clearOrgan}
        onOrganAtlas={setAtlasGroups}
        onApart={setApart}
        onOrgan={setOrgan}
      >
        {children}
      </YourDayVitalsPanel>
    </div>
  );
  return (
    <ReplayProvider
      selection={selection}
      span={range ? { start: range.start, end: range.end } : undefined}
      glowCueLists={drawnGlow}
      organCueLists={drawnOrgan}
    >
      <ChartPulseScope cardCharts={cardCharts}>
        <section aria-label={YOUR_DAY} className="mt-2 space-y-2">
          <TwinDayTools>
            <YourDayDatePicker
              selection={current}
              onSelect={onSelectionChange ?? setLocalSelection}
            />
            {range ? !organ && rangeTools?.(catalog) : picker}
          </TwinDayTools>
          {range ? (
            <FollowReplayDay
              zone={selection.time_zone}
              onDay={onDayNeeded}
              render={(day, pickDay) => (
                <>
                  {vitalsFor(day)}
                  <TwinWorkspacePanel>
                    <ReplayOrganEffectsCaption range reserve={organEffectsOn} />
                    <div
                      className="your-day-range-panel flex min-w-0 flex-col gap-4"
                      aria-busy={busy || undefined}
                    >
                      <h3 ref={chartsTitle} tabIndex={-1} className="sr-only">
                        {YOUR_DAY_COPY.chartsTitle}
                      </h3>
                      {notice}
                      {renderRange?.(day, pickDay, rangeView)}
                    </div>
                  </TwinWorkspacePanel>
                </>
              )}
            />
          ) : (
            vitalsFor(date)
          )}
          {range ? null : (
            <TwinWorkspacePanel>
              <ReplayOrganEffectsCaption range={false} reserve={organEffectsOn} />
              {notice && <div className="flex min-w-0 flex-col gap-4 pb-4">{notice}</div>}
              <section
                aria-labelledby="your-day-charts"
                aria-busy={busy || undefined}
                tabIndex={0}
                className="twin-replay-charts twin-workspace-content your-day-cards @container/charts flex min-w-0 flex-col"
              >
                <h3
                  id="your-day-charts"
                  ref={chartsTitle}
                  tabIndex={-1}
                  className="sr-only"
                >
                  {YOUR_DAY_COPY.chartsTitle}
                </h3>
                {personal && !organ && catalog.charts.length === 0 && (
                  <p role="status" className="text-muted-foreground text-sm">
                    {YOUR_DAY_COPY.personal.noReadings}
                  </p>
                )}
                {/* An organ without readings fills the chart area, in place of the grid. */}
                {organEmpty && (
                  <p
                    role="status"
                    className="surface text-muted-foreground grid min-h-(--your-day-chart-height,16rem) flex-1 place-items-center p-4 text-center text-sm"
                  >
                    {ORGAN.empty}
                  </p>
                )}
                <div
                  hidden={organEmpty}
                  className={`twin-replay-chart-grid your-day-fixed-grid relative grid min-w-0 flex-1 ${
                    kit
                      ? "your-day-grid"
                      : `${visibleChartIds.length > 1 ? "@lg/charts:grid-cols-2" : ""} ${visibleChartIds.length > 2 ? "@min-[42rem]/charts:grid-cols-3" : ""}`
                  }`}
                >
                  <AnimatePresence
                    key={organ?.id ?? "dashboard"}
                    initial={false}
                    mode={reducedMotion ? "sync" : "popLayout"}
                  >
                    {!organ && !kit && visibleChartIds.length === 0 && (
                      <AnimatedChartCard key="empty" reducedMotion={reducedMotion}>
                        <p className="surface text-muted-foreground grid place-items-center p-4 text-center text-sm not-dark:border-transparent">
                          {YOUR_DAY_COPY.chart.empty}
                        </p>
                      </AnimatedChartCard>
                    )}
                    {visibleChartIds.flatMap((id, index) => {
                      const chart = chartById.get(id);
                      if (!chart) return [];
                      const remove = () => removeChart(id);
                      if (id === SLEEP_CHART_ID) {
                        // Last night's stages two wide, then its score (#984).
                        return kit
                          ? [
                              <AnimatedChartCard
                                key="stages"
                                chartId={id}
                                reducedMotion={reducedMotion}
                                spans={kitSpans.get("stages")}
                              >
                                <ClockStagesCard
                                  stages={today?.stages ?? null}
                                  when={TEN.lastNightWords}
                                  fillHeight
                                  headerAction={
                                    organ
                                      ? undefined
                                      : kitActions(
                                          chart,
                                          <RemoveChartButton
                                            label={chart.label}
                                            onRemove={remove}
                                          />,
                                        )
                                  }
                                />
                              </AnimatedChartCard>,
                              <AnimatedChartCard
                                key="score"
                                chartId={id}
                                reducedMotion={reducedMotion}
                                spans={kitSpans.get("score")}
                              >
                                <ScoreCard
                                  headerProvenance
                                  score={today?.score ?? null}
                                  gap={today?.scoreGap ?? null}
                                  when={TEN.lastNightWords}
                                  compact
                                />
                              </AnimatedChartCard>,
                            ]
                          : [];
                      }
                      if (id === ACTIVITY_CHART_ID) {
                        return (
                          <AnimatedChartCard
                            key={id}
                            chartId={id}
                            reducedMotion={reducedMotion}
                            spans={kit ? kitSpans.get(id) : undefined}
                          >
                            <YourDayActivityChart
                              intervals={data?.chartData.activity ?? []}
                              synthetic={!personal}
                              onRemove={remove}
                            />
                          </AnimatedChartCard>
                        );
                      }
                      // An odd last card spans the row where two fit, so no hole is left.
                      const span =
                        index === visibleChartIds.length - 1 && visibleChartIds.length > 1
                          ? `${visibleChartIds.length % 2 === 1 ? "@lg/charts:col-span-2" : ""} ${
                              visibleChartIds.length % 3 === 1
                                ? "@min-[42rem]/charts:col-span-3"
                                : visibleChartIds.length % 3 === 2 &&
                                    visibleChartIds.length > 2
                                  ? "@min-[42rem]/charts:col-span-2"
                                  : "@min-[42rem]/charts:col-span-1"
                            }`
                          : "";
                      if (kit && KIT_CHARTS.has(id)) {
                        return (
                          <AnimatedChartCard
                            key={id}
                            chartId={id}
                            reducedMotion={reducedMotion}
                            spans={kitSpans.get(id)}
                          >
                            {kitCard(
                              id,
                              true,
                              organ
                                ? undefined
                                : kitActions(
                                    chart,
                                    <RemoveChartButton
                                      label={chart.label}
                                      onRemove={remove}
                                    />,
                                  ),
                            )}
                          </AnimatedChartCard>
                        );
                      }
                      return (
                        <AnimatedChartCard
                          key={id}
                          chartId={id}
                          reducedMotion={reducedMotion}
                          className={kit ? undefined : span}
                          spans={kit ? kitSpans.get(id) : undefined}
                        >
                          <YourDayChart
                            chart={chart}
                            data={data?.chartData ?? null}
                            vitalSeries={vitalSeries.get(id)}
                            kitStyle={kit !== undefined}
                            onClick={organ ? undefined : chartOrganAction(chart)}
                            onRemove={organ ? undefined : remove}
                          />
                        </AnimatedChartCard>
                      );
                    })}
                  </AnimatePresence>
                </div>
              </section>
            </TwinWorkspacePanel>
          )}
          <TwinWorkspaceReplay>
            <div className="twin-workspace-content twin-replay-entrance">
              <YourDayReplay data={rangeReplay ?? data} />
              {/* The credits ride with the pinned replay bar, under the timeline. */}
              <p className="text-muted-foreground mt-1.5 px-1 text-[0.6875rem]/4">
                {atlas.attribution} {ATLASES[DEFAULT_ATLAS_ID].attribution}{" "}
                {ANATOMY_CHANGES_NOTE}{" "}
                <a href={atlas.licenceUrl} className="underline">
                  CC BY 4.0
                </a>
                {" · "}
                <a
                  href="https://github.com/Opening-Science/twin-llm/blob/main/docs/glucose-particles.md#attribution"
                  className="underline"
                >
                  Particle credits
                </a>
                {". "}
                {YOUR_DAY_COPY.particlesNote}
              </p>
            </div>
          </TwinWorkspaceReplay>
        </section>
      </ChartPulseScope>
    </ReplayProvider>
  );
}
