import { CATEGORY_TOKEN } from "@/infrastructure/charts/category-token";
import {
  barsWithLine,
  hypnogram,
  type SleepStage,
  STAGE_LANES,
} from "@/infrastructure/charts/kit/kit-geometry";

import { RECAP_COPY as COPY } from "./recap-copy";
import { type Bars, type RecapCard } from "./recap-model";
import { maskNumbers } from "./recap-steps";

/**
 * The chart a saved card draws in its middle: the same chart the card shows
 * on screen, from the same numbers. Cards with no chart on screen (the
 * intro, the guess, what moved, next steps) save their words alone; the walk
 * keeps its route and the closing card its poster. Pure, so what each card
 * saves, and what "Hide numbers" takes off it, is tested.
 */

type BarCategory = "sleep" | "heart" | "hrv" | "steps";

type BarChart = Readonly<{
  category: BarCategory;
  label: string;
  hero: string | null;
  values: readonly (number | null)[];
  letters: readonly string[];
  average: number | null;
}>;

type Stat = Readonly<{ label: string; value: string; unit: string }>;

export type ShareChart =
  | Readonly<{ kind: "dots"; nights: readonly (boolean | null)[] }>
  | Readonly<{
      kind: "stages";
      label: string;
      spans: readonly Readonly<{ stage: SleepStage; start: number; end: number }>[];
      bed: string;
      wake: string;
      /** Each lane's total, written; null when numbers are hidden. */
      totals: Readonly<Record<SleepStage, string>> | null;
    }>
  | Readonly<{
      kind: "heart";
      now: Stat;
      before: Stat | null;
      trendLabel: string;
      trend: readonly (number | null)[];
    }>
  | Readonly<{ kind: "bars"; bars: BarChart }>
  | Readonly<{
      kind: "bedtimes";
      label: string;
      /** What the bars show: one per night, taller is later. */
      caption: string;
      usual: Stat;
      last: Stat;
      values: readonly (number | null)[];
      floor: number;
    }>
  | Readonly<{ kind: "receipts"; charts: readonly BarChart[] }>;

const LANE_WORDS: Readonly<Record<SleepStage, string>> = {
  awake: "Awake",
  rem: "REM",
  core: "Core",
  deep: "Deep",
};

const barsOf = (
  category: BarCategory,
  label: string,
  hero: string | null,
  bars: Bars,
  mask: (text: string) => string,
): BarChart => ({
  category,
  label: mask(label),
  hero,
  values: bars.values,
  // Day letters can be dates ("1", "8"), so they hide with the numbers.
  letters: bars.letters.map(mask),
  average: bars.average,
});

/** The chart a card saves with, or null for a card that saves its words alone. */
export const shareChartOf = (
  card: RecapCard,
  hidden: boolean,
  duration: (minutes: number) => string,
): ShareChart | null => {
  const mask = (text: string) => (hidden ? maskNumbers(text) : text);
  switch (card.kind) {
    case "headline":
      return card.nights.length > 0 ? { kind: "dots", nights: card.nights } : null;
    case "sleep": {
      const stages = card.stages;
      if (!stages || stages.spans.length === 0) return null;
      return {
        kind: "stages",
        label: COPY.lastNight,
        spans: stages.spans,
        bed: mask(stages.bed),
        wake: mask(stages.wake),
        totals: hidden
          ? null
          : (Object.fromEntries(
              STAGE_LANES.map((lane) => [
                lane,
                duration(Math.round(stages.minutes[lane] ?? 0)),
              ]),
            ) as Record<SleepStage, string>),
      };
    }
    case "heart":
      return {
        kind: "heart",
        now: {
          label: COPY.restingLabel,
          value: mask(String(card.resting.now)),
          unit: "bpm",
        },
        before:
          card.resting.before === null
            ? null
            : {
                label: COPY.beforeLabel,
                value: mask(String(card.resting.before)),
                unit: "bpm",
              },
        trendLabel: COPY.hrvTrend,
        trend: card.hrvSeries,
      };
    case "activity":
      return { kind: "bars", bars: barsOf("steps", card.caption, null, card.bars, mask) };
    case "rhythm":
      return {
        kind: "bedtimes",
        label: COPY.bedtimes,
        caption: COPY.bedtimesNote(
          card.bedtimes.length,
          card.bedtimes.some((value) => value === null),
        ),
        usual: { label: COPY.usualBed, value: mask(card.usual), unit: "" },
        last: { label: COPY.lastBed, value: mask(card.last), unit: "" },
        values: card.bedtimes,
        floor: card.floor,
      };
    case "receipts":
      return card.receipts.length === 0
        ? null
        : {
            kind: "receipts",
            charts: card.receipts
              .slice(0, 4)
              .map((receipt) =>
                barsOf(
                  receipt.category,
                  receipt.label,
                  mask([receipt.hero, receipt.unit].filter(Boolean).join(" ")),
                  receipt.bars,
                  mask,
                ),
              ),
          };
    default:
      return null;
  }
};

/** The colours a saved chart draws in, read from the card on screen. */
export type ChartPaint = Readonly<{
  plate: string;
  ink: string;
  soft: string;
  font: string;
  mono: string;
  /** Empty dots, the bars' unlit days. */
  track: string;
  /** The grey of the reference series: averages, earlier values, the steps between stages. */
  reference: string;
  /** The card's own accent, which the night dots light in, as on screen. */
  accent: string;
  series: Readonly<Record<BarCategory, string>>;
  stages: Readonly<Record<SleepStage, string>>;
}>;

/** Reads a saved chart's colours from the card element's own custom properties. */
export const chartPaintOf = (
  read: (name: string, fallback: string) => string,
  base: Readonly<{
    ink: string;
    soft: string;
    font: string;
    mono: string;
    accent: string;
  }>,
): ChartPaint => {
  const series = (category: BarCategory) =>
    read(`--${CATEGORY_TOKEN[category]}`, base.accent);
  return {
    ...base,
    plate: read("--background", "#1d1d1d"),
    track: read("--chart-track", "#323232"),
    reference: read("--chart-5", "#c4c3b9"),
    series: {
      sleep: series("sleep"),
      heart: series("heart"),
      hrv: series("hrv"),
      steps: series("steps"),
    },
    stages: {
      awake: read("--stage-awake", "#8d7dbf"),
      rem: read("--stage-rem", "#aa95e8"),
      core: read("--stage-core", "#c5b6f6"),
      deep: read("--stage-deep", "#e0d8fd"),
    },
  };
};

export type ChartBox = Readonly<{ x: number; y: number; width: number; height: number }>;

/** The height a chart wants at a saved card's width; the card gives it less when short of room. */
export const chartHeight = (chart: ShareChart, width: number): number => {
  switch (chart.kind) {
    case "dots": {
      const perRow = Math.max(
        1,
        Math.floor((width - 80 + DOT_GAP) / (DOT * 2 + DOT_GAP)),
      );
      return 80 + Math.ceil(chart.nights.length / perRow) * (DOT * 2 + DOT_GAP) - DOT_GAP;
    }
    case "stages":
      return 860;
    case "heart":
      return 640;
    case "bars":
      return 800;
    case "bedtimes":
      return 860;
    case "receipts":
      return Math.ceil(chart.charts.length / 2) * 600 + 24;
  }
};

const DOT = 26;
const DOT_GAP = 26;
const PAD = 40;

/** What the painter needs of a canvas: its 2D context. */
type Canvas = Readonly<{ getContext: (id: "2d") => CanvasRenderingContext2D | null }>;

/** Draws a card's chart on its plate, inside `box`. */
export const drawShareChart = (
  canvas: Canvas,
  chart: ShareChart,
  box: ChartBox,
  paint: ChartPaint,
) => {
  const context = canvas.getContext("2d");
  if (!context) return;

  const plate = (box: ChartBox, paint: ChartPaint) => {
    context.fillStyle = paint.plate;
    context.beginPath();
    context.roundRect(box.x, box.y, box.width, box.height, 36);
    context.fill();
  };

  const text = (
    words: string,
    x: number,
    y: number,
    font: string,
    colour: string,
    align: CanvasTextAlign = "left",
  ) => {
    context.font = font;
    context.fillStyle = colour;
    context.textAlign = align;
    context.fillText(words, x, y);
    context.textAlign = "left";
  };

  const drawDots = (
    nights: readonly (boolean | null)[],
    box: ChartBox,
    paint: ChartPaint,
  ) => {
    const inner = box.width - PAD * 2;
    const step = DOT * 2 + DOT_GAP;
    const perRow = Math.max(1, Math.floor((inner + DOT_GAP) / step));
    // Centred in the plate, so the dots sit evenly between its edges.
    const left = box.x + PAD + (inner - (perRow * step - DOT_GAP)) / 2;
    nights.forEach((lit, i) => {
      const x = left + (i % perRow) * step + DOT;
      const y = box.y + PAD + Math.floor(i / perRow) * step + DOT;
      context.beginPath();
      context.arc(x, y, DOT - 2, 0, Math.PI * 2);
      context.lineWidth = 4;
      if (lit === true) {
        context.fillStyle = paint.accent;
        context.fill();
      } else {
        context.setLineDash(lit === null ? [6, 6] : []);
        context.strokeStyle = paint.reference;
        context.stroke();
        context.setLineDash([]);
      }
    });
  };

  const drawStages = (
    chart: Extract<ShareChart, { kind: "stages" }>,
    box: ChartBox,
    paint: ChartPaint,
  ) => {
    text(chart.label, box.x + PAD, box.y + PAD, `400 30px ${paint.font}`, paint.soft);
    const labels = 190;
    const plot = {
      x: box.x + PAD + labels,
      y: box.y + PAD + 64,
      width: box.width - PAD * 2 - labels,
      height: box.height - PAD * 2 - 64 - 56,
    };
    const night = hypnogram(chart.spans, plot, 12);
    for (const lane of STAGE_LANES) {
      const y = plot.y + night.laneY[lane];
      const words = chart.totals ? 0 : night.laneHeight / 2 - 18;
      text(LANE_WORDS[lane], box.x + PAD, y + words, `500 32px ${paint.font}`, paint.ink);
      if (chart.totals) {
        text(
          chart.totals[lane],
          box.x + PAD,
          y + 40,
          `400 26px ${paint.mono}`,
          paint.soft,
        );
      }
    }
    context.strokeStyle = paint.reference;
    context.lineWidth = 2;
    night.blocks.forEach((block, i) => {
      const before = night.blocks[i - 1];
      if (!before) return;
      const x = plot.x + block.x;
      context.beginPath();
      context.moveTo(x, plot.y + before.y + night.laneHeight / 2);
      context.lineTo(x, plot.y + block.y + night.laneHeight / 2);
      context.stroke();
    });
    for (const block of night.blocks) {
      context.fillStyle = paint.stages[block.stage];
      context.beginPath();
      context.roundRect(plot.x + block.x, plot.y + block.y, block.width, block.height, 6);
      context.fill();
    }
    const axisY = plot.y + plot.height + 20;
    text(chart.bed, plot.x, axisY, `400 28px ${paint.mono}`, paint.soft);
    text(
      chart.wake,
      plot.x + plot.width,
      axisY,
      `400 28px ${paint.mono}`,
      paint.soft,
      "right",
    );
  };

  const drawStat = (
    stat: Stat,
    x: number,
    y: number,
    colour: string,
    paint: ChartPaint,
  ) => {
    context.fillStyle = colour;
    context.beginPath();
    context.arc(x + 9, y + 16, 9, 0, Math.PI * 2);
    context.fill();
    text(stat.label, x + 30, y, `400 30px ${paint.mono}`, paint.soft);
    context.font = `700 84px ${paint.mono}`;
    context.fillStyle = colour;
    context.fillText(stat.value, x, y + 50);
    if (stat.unit) {
      const width = context.measureText(stat.value).width;
      text(stat.unit, x + width + 16, y + 92, `400 36px ${paint.mono}`, paint.soft);
    }
  };

  /** A line through the values, broken where a day has none. */
  const drawLine = (
    values: readonly (number | null)[],
    box: ChartBox,
    colour: string,
  ) => {
    const present = values.filter((v): v is number => v !== null && Number.isFinite(v));
    if (present.length < 2) return;
    const low = Math.min(...present);
    const high = Math.max(...present);
    const span = high - low || 1;
    const step = values.length > 1 ? box.width / (values.length - 1) : 0;
    context.strokeStyle = colour;
    context.lineWidth = 5;
    context.lineJoin = "round";
    context.lineCap = "round";
    context.beginPath();
    let open = false;
    values.forEach((value, i) => {
      if (value === null || !Number.isFinite(value)) {
        open = false;
        return;
      }
      const x = box.x + i * step;
      const y = box.y + box.height - ((value - low) / span) * box.height;
      if (open) context.lineTo(x, y);
      else context.moveTo(x, y);
      open = true;
    });
    context.stroke();
  };

  const drawHeart = (
    chart: Extract<ShareChart, { kind: "heart" }>,
    box: ChartBox,
    paint: ChartPaint,
  ) => {
    const half = (box.width - PAD * 2) / 2;
    drawStat(chart.now, box.x + PAD, box.y + PAD, paint.series.heart, paint);
    if (chart.before) {
      drawStat(chart.before, box.x + PAD + half, box.y + PAD, paint.reference, paint);
    }
    const rule = box.y + PAD + 180;
    context.strokeStyle = paint.track;
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(box.x + PAD, rule);
    context.lineTo(box.x + box.width - PAD, rule);
    context.stroke();
    const bottom = box.y + box.height - PAD;
    text(
      chart.trendLabel,
      box.x + PAD,
      (rule + bottom) / 2 - 18,
      `400 30px ${paint.font}`,
      paint.soft,
    );
    drawLine(
      chart.trend,
      {
        x: box.x + PAD + 300,
        y: rule + 40,
        width: box.width - PAD * 2 - 300,
        height: bottom - rule - 80,
      },
      paint.series.hrv,
    );
  };

  const drawBars = (chart: BarChart, box: ChartBox, paint: ChartPaint, small = false) => {
    const pad = small ? 28 : PAD;
    text(
      chart.label,
      box.x + pad,
      box.y + pad,
      `400 ${small ? 26 : 30}px ${paint.font}`,
      paint.soft,
    );
    let top = box.y + pad + (small ? 44 : 56);
    if (chart.hero) {
      text(
        chart.hero,
        box.x + pad,
        top,
        `700 ${small ? 44 : 60}px ${paint.mono}`,
        paint.ink,
      );
      top += small ? 72 : 90;
    }
    const letters =
      chart.letters.some(Boolean) && chart.letters.length === chart.values.length;
    const plot = {
      x: box.x + pad,
      y: top + 12,
      width: box.width - pad * 2,
      height: box.y + box.height - pad - (letters ? 44 : 0) - top - 12,
    };
    const geometry = barsWithLine(
      chart.values,
      chart.average,
      plot,
      small ? 20 : 40,
      small ? 4 : 8,
    );
    context.fillStyle = paint.series[chart.category];
    for (const bar of geometry.bars) {
      if (!bar) continue;
      context.beginPath();
      context.roundRect(
        plot.x + bar.x,
        plot.y + bar.y,
        bar.width,
        bar.height,
        Math.min(6, bar.width / 2),
      );
      context.fill();
    }
    if (geometry.lineY !== null) {
      context.strokeStyle = paint.reference;
      context.lineWidth = 3;
      context.setLineDash([10, 8]);
      context.beginPath();
      context.moveTo(plot.x, plot.y + geometry.lineY);
      context.lineTo(plot.x + plot.width, plot.y + geometry.lineY);
      context.stroke();
      context.setLineDash([]);
    }
    if (letters) {
      // Every label when they fit their slots; else the first and last, so none collide.
      const font = `400 ${small ? 22 : 26}px ${paint.mono}`;
      context.font = font;
      const slot = plot.width / chart.letters.length;
      const fits = chart.letters.every(
        (one) => context.measureText(one).width <= slot - 8,
      );
      chart.letters.forEach((letter, i) => {
        const end = i === 0 || i === chart.letters.length - 1;
        if (!fits && !end) return;
        const align: CanvasTextAlign = fits ? "center" : i === 0 ? "left" : "right";
        const x = fits
          ? plot.x + geometry.centres[i]!
          : i === 0
            ? plot.x
            : plot.x + plot.width;
        text(letter, x, plot.y + plot.height + 14, font, paint.soft, align);
      });
    }
  };

  const drawBedtimes = (
    chart: Extract<ShareChart, { kind: "bedtimes" }>,
    box: ChartBox,
    paint: ChartPaint,
  ) => {
    const half = (box.width - PAD * 2) / 2;
    drawStat(chart.usual, box.x + PAD, box.y + PAD, paint.reference, paint);
    drawStat(chart.last, box.x + PAD + half, box.y + PAD, paint.series.sleep, paint);
    // The caption wraps inside the plate, each sentence on a line of its own; the bars start below its last line.
    context.font = `400 28px ${paint.font}`;
    const captionLines = chart.caption.split(/(?<=\.) /).flatMap((sentence) =>
      sentence.split(" ").reduce<string[]>((lines, word) => {
        const last = lines.at(-1);
        return last !== undefined &&
          context.measureText(`${last} ${word}`).width <= box.width - PAD * 2
          ? [...lines.slice(0, -1), `${last} ${word}`]
          : [...lines, word];
      }, []),
    );
    captionLines.forEach((line, i) => {
      text(
        line,
        box.x + PAD,
        box.y + PAD + 180 + i * 38,
        `400 28px ${paint.font}`,
        paint.soft,
      );
    });
    const top = 180 + captionLines.length * 38 + 32;
    const plot = {
      x: box.x + PAD,
      y: box.y + PAD + top,
      width: box.width - PAD * 2,
      height: box.height - PAD * 2 - top,
    };
    const geometry = barsWithLine(chart.values, null, plot, 40, 8, {
      floor: chart.floor,
    });
    const last = chart.values.findLastIndex((v) => v !== null);
    geometry.bars.forEach((bar, i) => {
      if (!bar) return;
      context.fillStyle = i === last ? paint.series.sleep : paint.reference;
      context.beginPath();
      context.roundRect(
        plot.x + bar.x,
        plot.y + bar.y,
        bar.width,
        bar.height,
        Math.min(6, bar.width / 2),
      );
      context.fill();
    });
  };

  context.save();
  context.textBaseline = "top";
  if (chart.kind === "receipts") {
    const gap = 24;
    const width = (box.width - gap) / 2;
    const rows = Math.ceil(chart.charts.length / 2);
    const height = (box.height - gap * (rows - 1)) / rows;
    chart.charts.forEach((one, i) => {
      const cell = {
        x: box.x + (i % 2) * (width + gap),
        y: box.y + Math.floor(i / 2) * (height + gap),
        width,
        height,
      };
      plate(cell, paint);
      drawBars(one, cell, paint, true);
    });
    context.restore();
    return;
  }
  plate(box, paint);
  if (chart.kind === "dots") drawDots(chart.nights, box, paint);
  if (chart.kind === "stages") drawStages(chart, box, paint);
  if (chart.kind === "heart") drawHeart(chart, box, paint);
  if (chart.kind === "bars") drawBars(chart.bars, box, paint);
  if (chart.kind === "bedtimes") drawBedtimes(chart, box, paint);
  context.restore();
};
