"use client";

import { AnimatePresence, motion, useIsPresent } from "motion/react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";

import { useReducedMotion } from "@/infrastructure/ui-kit/use-reduced-motion";
import { ATLASES, DEFAULT_ATLAS_ID } from "@/packages/anatomy/manifest";

import { ANATOMY_CHANGES_NOTE } from "../anatomy/anatomy-copy";
import { ReplayProvider } from "../replay/replay-provider";
import { YOUR_DAY_COPY } from "../twin-page-copy";
import { YourDayChart } from "./charts/your-day-chart";
import { YourDayChartPicker } from "./charts/your-day-chart-picker";
import {
  browserChartStorage,
  createChartMemory,
  type ChartDigest,
  type ChartMemory,
  type ChartStorage,
} from "./charts/your-day-chart-memory";
import {
  dayPointCount,
  MAX_YOUR_DAY_CHARTS,
  SLEEP_CHART_ID,
  type YourDayChartId,
} from "./charts/your-day-charts";
import { YourDayDatePicker } from "./your-day-date-picker";
import { buildPickerCatalog } from "./charts/your-day-picker-catalog";
import { YourDayReplay, YourDayReplayClock } from "./replay/your-day-replay";
import {
  particleSourceOptions,
  retainParticleSources,
  type ParticleSelection,
} from "./replay/your-day-particle-model";
import { YourDayVitalsPanel } from "./replay/your-day-vitals-panel";
import { vitalSeriesForChart } from "./replay/your-day-vitals";
import { type YourDayDemo } from "./data/your-day-replay-demo";
import { type YourDayKit } from "./data/your-day-kit";
import { YourDayCalendar } from "./kit/your-day-calendar";
import {
  ClockHeartCard,
  ClockStepsCard,
  RemoveChartButton,
} from "./kit/your-day-kit-cards";
import { DateChip, YourDayPhone } from "./kit/your-day-phone";
import { PairCard, ScoreCard, StagesCard } from "../shared/kit-day-cards";
import { YOUR_TEN_DAYS_COPY } from "../twin-page-copy";
import { yourDayChartFocus, type YourDayCameraRequest } from "./your-day-camera";
import { fitRowToScreen } from "./your-day-fit";
import { fillRows } from "./your-day-grid";

const atlas = ATLASES[DEFAULT_ATLAS_ID];
const TEN = YOUR_TEN_DAYS_COPY;
/** Picker charts drawn as kit cards (#984); the others keep Berk's chart. */
const KIT_CHARTS: ReadonlySet<YourDayChartId> = new Set([
  "heart_rate",
  "steps",
  "resting_heart_rate",
  "hrv_rmssd",
]);

function AnimatedChartCard({
  children,
  reducedMotion,
  className = "",
  spans,
}: Readonly<{
  children: ReactNode;
  reducedMotion: boolean;
  className?: string;
  /** Columns in Your Day's kit grid at two and at three across (`your-day-grid.ts`). */
  spans?: Readonly<{ two: number; three: number }>;
}>) {
  const isPresent = useIsPresent();
  return (
    <motion.div
      className={`grid min-h-0 min-w-0 ${className}`}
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
      {children}
    </motion.div>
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
  chartStorage = browserChartStorage,
  chartDigest,
}: Readonly<{
  children?: ReactNode;
  initialDate: string;
  demoDays: readonly YourDayDemo[];
  demoIdentity: Pick<YourDayDemo["selection"], "subject_ref" | "time_zone">;
  initialChartIds?: readonly YourDayChartId[];
  personal?: boolean;
  /** The demo's kit-card numbers by day (#984); a personal day has none yet. */
  kit?: Readonly<Record<string, YourDayKit>>;
  /** Where the chart choice is kept; tests pass a fake (#1019). */
  chartStorage?: () => ChartStorage | null;
  /** How the subject ref is hashed for its key; Web Crypto unless a test stubs it. */
  chartDigest?: ChartDigest;
}>) {
  const [date, setDate] = useState(initialDate);
  const [cameraRequest, setCameraRequest] = useState<YourDayCameraRequest>();
  const catalog = useMemo(
    () =>
      buildPickerCatalog(
        demoDays.map(({ chartData }) => chartData.day),
        undefined,
        demoDays.flatMap(({ observations }) => observations ?? []),
        { sleepChart: kit !== undefined },
      ),
    [demoDays, kit],
  );
  const chartById = useMemo(
    () => new Map(catalog.charts.map((chart) => [chart.id, chart])),
    [catalog],
  );
  const [{ chartIds, particleSelection }, setCharts] = useState(() => ({
    chartIds: [...new Set(initialChartIds ?? chartById.keys())]
      .filter((id) => chartById.has(id))
      .slice(0, MAX_YOUR_DAY_CHARTS),
    particleSelection: {} as ParticleSelection,
  }));
  const optionsFor = (ids: readonly YourDayChartId[]) =>
    particleSourceOptions(ids.flatMap((id) => chartById.get(id) ?? []));
  const particleOptions = optionsFor(chartIds);
  // Stable per catalogue, so the chart memory below can restore through it.
  const setChartIds = useCallback(
    (next: (ids: readonly YourDayChartId[]) => YourDayChartId[]) =>
      setCharts((current) => ({
        chartIds: next(current.chartIds),
        particleSelection: retainParticleSources(
          current.particleSelection,
          particleSourceOptions(
            current.chartIds.flatMap((id) => chartById.get(id) ?? []),
          ),
        ),
      })),
    [chartById],
  );
  // The person's own choice, per subject, once the page is in the browser (#1019).
  // The key is a hash of the subject ref, so it is found once in the browser;
  // a pick made before then is kept and saved, not loaded over.
  const memory = useRef<ChartMemory | null>(null);
  const subjectRef = demoIdentity.subject_ref;
  const knownIds = useMemo(() => new Set(chartById.keys()), [chartById]);
  useEffect(() => {
    const current = createChartMemory({
      subjectRef,
      known: knownIds,
      storage: chartStorage,
      // Through `setChartIds`, so a restored choice keeps the particles in step.
      onRestore: (ids) => setChartIds(() => ids),
      digest: chartDigest,
    });
    memory.current = current;
    return () => {
      current.dispose();
      if (memory.current === current) memory.current = null;
    };
  }, [subjectRef, knownIds, chartStorage, chartDigest, setChartIds]);
  // Apply and Remove are saved once the new set is on the page, so the save
  // sees the set the updater produced, not the one this render read.
  const chosen = useRef(false);
  const chooseCharts = (next: (ids: readonly YourDayChartId[]) => YourDayChartId[]) => {
    chosen.current = true;
    setChartIds(next);
  };
  useEffect(() => {
    if (!chosen.current) return;
    chosen.current = false;
    memory.current?.choose(chartIds);
  }, [chartIds]);
  const today = kit?.[date];
  const picker = (
    <YourDayChartPicker
      catalog={catalog}
      active={chartIds}
      onApply={(ids) => {
        chooseCharts(() => [...ids]);
        setCameraRequest((request) =>
          request && ids.includes(request.chartId) ? request : undefined,
        );
      }}
    />
  );
  const removeChart = (gone: YourDayChartId) => {
    chooseCharts((ids) => ids.filter((chartId) => chartId !== gone));
    setCameraRequest((request) => (request?.chartId === gone ? undefined : request));
    chartsTitle.current?.focus({ preventScroll: true });
  };
  const kitCells = chartIds.flatMap((id) =>
    id === SLEEP_CHART_ID ? ["stages", "score"] : [id],
  );
  // A row's spare column goes to a card with a curve to draw, not one with a
  // single reading and a large "No data".
  const kitDay =
    demoDays.find(({ selection: one }) => one.day === date)?.chartData ?? null;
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
  const page = useRef<HTMLElement>(null);
  const row = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!row.current || !page.current) return;
    return fitRowToScreen(row.current, page.current);
  }, []);
  const data = demoDays.find(({ selection }) => selection.day === date) ?? null;
  const selection = data?.selection ?? { ...demoIdentity, day: date };
  const activeDay = data?.chartData.day;
  const vitalSeries = new Map(
    activeDay
      ? catalog.charts.flatMap((chart) => {
          const series = vitalSeriesForChart(chart, activeDay, activeDay);
          return series ? [[series.id, series] as const] : [];
        })
      : [],
  );
  return (
    <ReplayProvider selection={selection} story={data}>
      <section
        ref={page}
        aria-labelledby="your-day-title"
        className="@container/replay mt-6 space-y-2"
      >
        <header className="flex flex-wrap items-center justify-between gap-3">
          <YourDayReplayClock data={data} />
          <div className="ml-auto flex max-w-full min-w-0 items-center gap-2">
            {kit ? (
              <DateChip
                day={date}
                calendar={(close) => (
                  <YourDayCalendar
                    days={demoDays.map(({ selection: one }) => ({
                      date: one.day,
                      measured:
                        kit[one.day]?.resting.value != null ||
                        kit[one.day]?.hrv.value != null,
                    }))}
                    selected={date}
                    onSelect={(next) => {
                      setDate(next);
                      close();
                    }}
                  />
                )}
              />
            ) : null}
            {/* The chip is the phone's; wider screens keep Berk's date picker. */}
            <div className={kit ? "max-sm:hidden" : undefined}>
              <YourDayDatePicker
                selected={date}
                onSelect={(next) => {
                  if (!personal) return setDate(next);
                  const url = new URL(window.location.href);
                  // Only the date goes in the URL; the zone stays in its cookie.
                  url.search = new URLSearchParams({ date: next }).toString();
                  window.location.assign(url);
                }}
              />
            </div>
            {/* On a phone with the kit, the picker sits under the rows instead (#984). */}
            <div className={kit ? "max-sm:hidden" : undefined}>{picker}</div>
          </div>
          {personal && catalog.charts.length === 0 && (
            <p role="status" className="text-muted-foreground text-sm">
              {YOUR_DAY_COPY.personal.noReadings}
            </p>
          )}
        </header>
        <div
          ref={row}
          className="your-day-main grid gap-4 @2xl/replay:grid-cols-[minmax(0,1fr)_minmax(0,3fr)]"
        >
          <section
            aria-label={YOUR_DAY_COPY.viewerRegion}
            className="your-day-body surface flex min-w-0 flex-col"
          >
            {children}
            <YourDayVitalsPanel
              key={JSON.stringify([
                selection.subject_ref,
                selection.day,
                selection.time_zone,
              ])}
              series={vitalSeries}
              particleOptions={particleOptions}
              particleSelection={particleSelection}
              onParticleSource={(kind, id) =>
                setCharts((current) => ({
                  ...current,
                  particleSelection: { ...current.particleSelection, [kind]: id },
                }))
              }
              reducedMotion={reducedMotion}
              personal={personal}
              cameraRequest={cameraRequest}
            />
          </section>
          <section
            aria-labelledby="your-day-charts"
            className={`your-day-cards @container/charts flex min-w-0 flex-col ${kit ? "max-sm:hidden" : ""}`}
          >
            <h3 id="your-day-charts" ref={chartsTitle} tabIndex={-1} className="sr-only">
              {YOUR_DAY_COPY.chartsTitle}
            </h3>
            <div
              className={
                kit
                  ? "your-day-grid your-day-fixed-grid relative min-w-0 overflow-x-clip"
                  : `your-day-fixed-grid relative grid min-w-0 overflow-x-clip ${chartIds.length > 1 ? "@lg/charts:grid-cols-2" : ""} ${chartIds.length > 2 ? "@min-[42rem]/charts:grid-cols-3" : ""}`
              }
            >
              <AnimatePresence
                initial={false}
                mode={reducedMotion ? "sync" : "popLayout"}
              >
                {!kit && chartIds.length === 0 && (
                  <AnimatedChartCard key="empty" reducedMotion={reducedMotion}>
                    <p className="surface text-muted-foreground grid place-items-center p-4 text-center text-sm">
                      {YOUR_DAY_COPY.chart.empty}
                    </p>
                  </AnimatedChartCard>
                )}
                {chartIds.flatMap((id, index) => {
                  const chart = chartById.get(id);
                  if (!chart) return [];
                  const region = yourDayChartFocus(chart);
                  const remove = () => removeChart(id);
                  if (id === SLEEP_CHART_ID) {
                    // Last night's stages two wide, then its score (#984).
                    return kit
                      ? [
                          <AnimatedChartCard
                            key="stages"
                            reducedMotion={reducedMotion}
                            spans={kitSpans.get("stages")}
                          >
                            <StagesCard
                              headerProvenance
                              stages={today?.stages ?? null}
                              when={TEN.lastNightWords}
                              fillHeight
                              headerAction={
                                <RemoveChartButton
                                  label={chart.label}
                                  onRemove={remove}
                                />
                              }
                            />
                          </AnimatedChartCard>,
                          <AnimatedChartCard
                            key="score"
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
                  // An odd last card spans the row where two fit, so no hole is left.
                  const span =
                    index === chartIds.length - 1 && chartIds.length > 1
                      ? `${chartIds.length % 2 === 1 ? "@lg/charts:col-span-2" : ""} ${
                          chartIds.length % 3 === 1
                            ? "@min-[42rem]/charts:col-span-3"
                            : chartIds.length % 3 === 2 && chartIds.length > 2
                              ? "@min-[42rem]/charts:col-span-2"
                              : "@min-[42rem]/charts:col-span-1"
                        }`
                      : "";
                  if (kit && KIT_CHARTS.has(id)) {
                    return (
                      <AnimatedChartCard
                        key={id}
                        reducedMotion={reducedMotion}
                        spans={kitSpans.get(id)}
                      >
                        {kitCard(
                          id,
                          true,
                          <RemoveChartButton label={chart.label} onRemove={remove} />,
                        )}
                      </AnimatedChartCard>
                    );
                  }
                  return (
                    <AnimatedChartCard
                      key={id}
                      reducedMotion={reducedMotion}
                      className={kit ? undefined : span}
                      spans={kit ? kitSpans.get(id) : undefined}
                    >
                      <YourDayChart
                        chart={chart}
                        data={data?.chartData ?? null}
                        vitalSeries={vitalSeries.get(id)}
                        selected={cameraRequest?.chartId === id}
                        kitStyle={kit !== undefined}
                        onClick={
                          region
                            ? () =>
                                setCameraRequest((request) =>
                                  request?.chartId === id
                                    ? undefined
                                    : { chartId: id, region },
                                )
                            : undefined
                        }
                        onRemove={remove}
                      />
                    </AnimatedChartCard>
                  );
                })}
              </AnimatePresence>
            </div>
          </section>
        </div>
        {kit ? (
          <div className="your-day-replay-bar">
            <YourDayReplay data={data} />
          </div>
        ) : (
          <YourDayReplay data={data} />
        )}
        {kit ? (
          <YourDayPhone
            today={today}
            kit={kit}
            days={demoDays.map(({ selection: one }) => one.day)}
            chartIds={chartIds}
            chartById={chartById}
            data={data?.chartData ?? null}
            picker={picker}
            card={(id) => {
              const chart = chartById.get(id as YourDayChartId);
              if (!chart) return null;
              return KIT_CHARTS.has(chart.id) ? (
                kitCard(chart.id, false)
              ) : (
                <YourDayChart
                  chart={chart}
                  data={data?.chartData ?? null}
                  vitalSeries={vitalSeries.get(chart.id)}
                  kitStyle
                  onRemove={() => removeChart(chart.id)}
                />
              );
            }}
          />
        ) : null}
        <p className="text-muted-foreground text-xs">
          {atlas.attribution} {ANATOMY_CHANGES_NOTE}{" "}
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
        </p>
        <p className="text-muted-foreground text-xs">{YOUR_DAY_COPY.particlesNote}</p>
      </section>
    </ReplayProvider>
  );
}
