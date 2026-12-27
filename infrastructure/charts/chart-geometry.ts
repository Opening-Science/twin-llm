/**
 * Axis and tooltip arithmetic for the Data page and Lab charts. Pure, so the tests
 * pin the numbers and the charts stay thin components.
 *
 * The charts draw at their real pixel width (measured), not a fixed viewBox
 * scaled down, so axis text stays readable on a phone.
 */

/** A step of 1, 2, 2.5 or 5 times a power of ten, at least `raw`. */
const niceStep = (raw: number): number => {
  if (!(raw > 0)) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  return [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((step) => step >= raw)!;
};

/**
 * About `count` evenly spaced round ticks covering [min, max], starting at or
 * below `min` and ending at or above `max`. A flat range gets a band around
 * its one value so the line is not drawn on the frame.
 */
export const niceTicks = (min: number, max: number, count = 4): readonly number[] => {
  const low = min === max ? min - Math.max(1, Math.abs(min) * 0.1) : min;
  const high = min === max ? max + Math.max(1, Math.abs(max) * 0.1) : max;
  const step = niceStep((high - low) / count);
  const first = Math.floor(low / step) * step;
  const last = Math.ceil(high / step) * step;
  const n = Math.round((last - first) / step);
  // Multiply rather than add, so 0.1 + 0.2 never drifts into a tick label.
  return Array.from({ length: n + 1 }, (_, i) =>
    Number((first + i * step).toPrecision(12)),
  );
};

/** Ticks from zero for counts, whole steps only (at least 0 to 4). */
export const countTicks = (max: number, count = 4): readonly number[] => {
  const top = Math.max(count, max);
  const raw = niceStep(top / count);
  // 2.5 is a round step for a measurement, not for a count of people.
  const step = Number.isInteger(raw) ? raw : Math.ceil(raw);
  return Array.from({ length: Math.ceil(top / step) + 1 }, (_, i) => i * step);
};

/** Decimals a tick label needs for its step (0 for whole steps). */
export const tickDecimals = (ticks: readonly number[]): number => {
  if (ticks.length < 2) return 0;
  const step = Math.abs(ticks[1]! - ticks[0]!);
  return step >= 1 ? 0 : Math.min(4, Math.ceil(-Math.log10(step) - 1e-9));
};

/** The index of the value nearest `target` (first one on a tie); -1 when empty. */
export const nearestIndex = (values: readonly number[], target: number): number =>
  values.reduce(
    (best, value, index) =>
      best === -1 || Math.abs(value - target) < Math.abs(values[best]! - target)
        ? index
        : best,
    -1,
  );

/** Every `step`-th index, always including the last, so labels never collide. */
export const labelIndexes = (count: number, maxLabels: number): readonly number[] => {
  if (count <= 0) return [];
  const step = Math.max(1, Math.ceil(count / Math.max(1, maxLabels)));
  const picked = Array.from({ length: count }, (_, i) => i).filter((i) => i % step === 0);
  const last = count - 1;
  // Drop a label that would sit right beside the last one.
  const trimmed = picked.filter((i) => i === last || last - i >= step);
  return trimmed.includes(last) ? trimmed : [...trimmed, last];
};

/**
 * Estimated width in pixels of `label` in the mono face at `fontPx`: 0.62 em a
 * character, on the generous side for figures, dashes and commas (the face is
 * Semi Mono, so a wide letter such as "m" can run a little over).
 */
export const monoLabelWidth = (label: string, fontPx: number): number =>
  [...label].length * 0.62 * fontPx;

/**
 * The band labels under a column chart that fit side by side, each set in the
 * mono face at `fontPx` with at least `minGap` px between neighbours. The first
 * label is set from its centre to the right and the last from its centre to the
 * left, as the chart draws them; the others are centred. Takes every label if
 * they fit, else every second, third and so on, always keeping the first and the
 * last when the two fit together.
 */
export const fitBandLabels = (
  centres: readonly number[],
  labels: readonly string[],
  fontPx: number,
  minGap = 12,
): readonly number[] => {
  const count = Math.min(centres.length, labels.length);
  if (count === 0) return [];
  const last = count - 1;
  const span = (i: number): readonly [number, number] => {
    const width = monoLabelWidth(labels[i]!, fontPx);
    const centre = centres[i]!;
    if (i === 0) return [centre, centre + width];
    if (i === last) return [centre - width, centre];
    return [centre - width / 2, centre + width / 2];
  };
  const fits = (picked: readonly number[]): boolean =>
    picked.every((i, k) => k === 0 || span(i)[0] - span(picked[k - 1]!)[1] >= minGap);
  for (let step = 1; step < count; step += 1) {
    const picked: number[] = [];
    for (let i = 0; i < count; i += step) picked.push(i);
    if (picked[picked.length - 1] !== last) picked.push(last);
    // A label crowding the last one gives way to it.
    while (picked.length > 2 && !fits(picked.slice(-2))) picked.splice(-2, 1);
    if (fits(picked)) return picked;
  }
  return count > 1 && fits([0, last]) ? [0, last] : [0];
};

/**
 * A stepped line, one step per value: across its slot of width `slot` at `ys[i]`,
 * then straight down or up to the next. For ranked values, where a slope
 * between two ranks would suggest values that do not exist.
 */
export const stepPath = (ys: readonly number[], left: number, slot: number): string =>
  ys
    .map((y, index) => {
      const x = left + index * slot;
      const start = index === 0 ? `M${x.toFixed(1)},${y.toFixed(1)}` : `V${y.toFixed(1)}`;
      return `${start} H${(x + slot).toFixed(1)}`;
    })
    .join(" ");

/** A label cut to `max` characters with an ellipsis. */
export const truncateLabel = (label: string, max: number): string =>
  label.length <= max ? label : `${label.slice(0, Math.max(1, max - 1))}…`;

/**
 * Rough width of one character as a share of the font size, by its shape:
 * capitals and wide letters take more room than lower case, narrow letters
 * and punctuation less. On the generous side, so an estimate never runs past
 * the space it was given; no font is measured.
 */
const charWidth = (char: string): number => {
  if ("iljtfI.,:;'|!()[] ".includes(char)) return 0.34;
  if ("mwMW".includes(char)) return 0.9;
  if (/[A-Z]/.test(char)) return 0.72;
  if (/[0-9]/.test(char)) return 0.62;
  if (char === "_" || char === "-" || char === "…") return 0.6;
  return 0.58;
};

/** Estimated width in pixels of `label` set at `fontPx`. */
export const labelWidth = (label: string, fontPx: number): number =>
  [...label].reduce((sum, char) => sum + charWidth(char) * fontPx, 0);

/**
 * A label cut from its end, with an ellipsis, until its estimated width fits
 * `widthPx` at `fontPx`. A label set right-aligned against a column grows to
 * the left, so one that does not fit would lose its start too.
 */
export const fitLabel = (label: string, widthPx: number, fontPx: number): string => {
  if (labelWidth(label, fontPx) <= widthPx) return label;
  const chars = [...label];
  for (let keep = chars.length - 1; keep > 1; keep -= 1) {
    const cut = `${chars.slice(0, keep).join("")}…`;
    if (labelWidth(cut, fontPx) <= widthPx) return cut;
  }
  return `${chars[0] ?? ""}…`;
};

/**
 * 1 January of every year inside [start, end], so a year label sits where that
 * year begins; a span inside one year gets its start instead.
 */
export const yearTickTimes = (start: number, end: number): readonly number[] => {
  const first = new Date(start).getUTCFullYear();
  const last = new Date(end).getUTCFullYear();
  const inside = Array.from({ length: last - first + 1 }, (_, i) =>
    Date.UTC(first + i, 0, 1),
  ).filter((time) => time >= start && time <= end);
  return inside.length > 0 ? inside : [start];
};

/** [min, max] by reduce, so a long series never hits the argument-count limit. */
export const extent = (values: readonly number[]): readonly [number, number] =>
  values.reduce<[number, number]>(
    ([low, high], value) => [Math.min(low, value), Math.max(high, value)],
    [Infinity, -Infinity],
  );

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const DAY_MS = 86_400_000;

export type TimeTick = Readonly<{ time: number; label: string }>;

/** Month starts inside [start, end], every `step` months, UTC. */
const monthStarts = (start: number, end: number, step: number): readonly number[] => {
  const from = new Date(start);
  const first = from.getUTCFullYear() * 12 + from.getUTCMonth();
  const last = new Date(end).getUTCFullYear() * 12 + new Date(end).getUTCMonth();
  return Array.from({ length: last - first + 1 }, (_, i) => first + i)
    .filter((month) => month % step === 0)
    .map((month) => Date.UTC(Math.floor(month / 12), month % 12, 1))
    .filter((time) => time >= start && time <= end);
};

/**
 * Ticks for a calendar axis that always says where in time it is. Over about
 * two years: one per January, labelled with the year ("2018"). Over about
 * eleven months: quarter starts with month and year ("Mar 2021"). Shorter:
 * a handful of UTC midnights as day and month ("3 Nov").
 */
export const dateAxisTicks = (start: number, end: number): readonly TimeTick[] => {
  const span = end - start;
  if (span > 730 * DAY_MS) {
    return yearTickTimes(start, end).map((time) => ({
      time,
      label: String(new Date(time).getUTCFullYear()),
    }));
  }
  if (span > 335 * DAY_MS) {
    return monthStarts(start, end, 3).map((time) => {
      const date = new Date(time);
      return {
        time,
        label: `${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`,
      };
    });
  }
  const days = Math.max(1, Math.floor(span / DAY_MS));
  const step = Math.max(1, Math.ceil(days / 5)) * DAY_MS;
  const first = Math.ceil(start / DAY_MS) * DAY_MS;
  const count = Math.max(0, Math.floor((end - first) / step) + 1);
  const times = Array.from({ length: count }, (_, i) => first + i * step);
  return (times.length > 0 ? times : [start]).map((time) => {
    const date = new Date(time);
    return { time, label: `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]}` };
  });
};

/**
 * The time ticks whose labels fit side by side in `plotWidth`: every
 * `labelIndexes` step, the last always kept. Room per label is about 7 px a
 * character plus a gap, so "2018" needs 48 px and "Mar 2021" 76; that still
 * leaves a gap at the 13 px chart axis size.
 */
export const fitTimeTicks = (
  ticks: readonly TimeTick[],
  plotWidth: number,
): readonly TimeTick[] => {
  const longest = ticks.reduce((most, tick) => Math.max(most, tick.label.length), 0);
  const room = longest * 7 + 20;
  return labelIndexes(ticks.length, Math.floor(plotWidth / room)).map((i) => ticks[i]!);
};

/** x for a time: proportional to time inside [start, end]; a zero span centres. */
export const timeScale =
  (start: number, end: number, left: number, width: number) =>
  (time: number): number =>
    end === start ? left + width / 2 : left + ((time - start) / (end - start)) * width;
