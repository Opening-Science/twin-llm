import {
  formatDate,
  formatMetricValue,
  formatNumber,
  formatUcumUnit,
  isMainSleepKey,
  isoLocalDate,
  metricLabel,
  metricStem,
  roundTo,
  type FormattableMetric,
} from "@/infrastructure/format-measure";
import { type StatusTone } from "@/infrastructure/ui-kit/status-badge";
import {
  metricDay,
  pickedSourceLine,
  provenanceLine,
  sourceOfMetricKey,
  type WearableSourceId,
} from "@/infrastructure/wearable-provenance";
import {
  COMPARABLE_STEMS,
  type HeldBackNote,
  parseSourceRule,
  type SourceRuleNote,
} from "@/infrastructure/wearable-source-rules";
import {
  type Biomarker,
  type ReferenceInterval,
} from "@/packages/biomarkers/anchor-layer";
import { listBiomarkers } from "@/packages/biomarkers/catalogue";
import {
  EXTRA_LABS,
  EXTRA_LAB_SETS,
  extraLabRowId,
  type ExtraLab,
} from "@/packages/biomarkers/extra-labs";
import { type PopulationContext } from "@/packages/biomarkers/population";
import {
  placeValue,
  rangeChoice,
  rangeChoiceOf,
  type RangeChoice,
} from "@/packages/biomarkers/range-choice";
import {
  markerAnatomy,
  regionsAnatomy,
  type MarkerAnatomy,
} from "@/packages/biomarkers/region-anatomy";
import { SYSTEM_IDS } from "@/packages/anatomy/systems";
import {
  VITAL_ANATOMY,
  VITAL_IDS,
  type VitalAnatomy,
  type VitalId,
} from "@/packages/biomarkers/vitals";
import { COHORT_MEASURE_NAMES } from "@/packages/warehouse/cohort-measure-names";

import { SYSTEM_LABEL } from "../anatomy/anatomy-copy";
import {
  D11_NO_POSITION,
  FROM_DEMO_PERSON,
  SOURCE_ON_EVIDENCE,
  SOURCES_AGREE,
  NO_SOURCE_CHOSEN,
  VALUE_HELD_BACK,
  NO_RANGE,
  OTHER_LABS_GROUP,
  POSITION_TEXT,
  publishedRange,
  publishedRangeBy,
  rangeDependsOn,
  RANGE_NOT_CHOSEN,
  recordedIn,
  unitMismatch,
  valueCount,
  VITAL_LABEL,
  VITALS_GROUP,
} from "./biomarker-copy";
import { type LiveRate, type LiveVitals } from "../live/live-rates";
import { type CohortValue } from "./cohort-handler";

/**
 * The Biomarkers tab as plain rows: one per Anchor marker, grouped by Anchor's
 * own system, then the lab values the record holds that Anchor does not list,
 * then the vitals. Values come from a lab source (the synthetic cohort for the
 * Demo) matched by exact LOINC; nothing is converted.
 */
export type LabValue = CohortValue;

export type RowSource =
  | Readonly<{ kind: "marker"; anatomy: MarkerAnatomy }>
  /** A lab value outside Anchor: lit through the same region table as a marker. */
  | Readonly<{ kind: "lab"; anatomy: MarkerAnatomy }>
  | Readonly<{ kind: "vital"; anatomy: VitalAnatomy }>;

export type BiomarkerRow = Readonly<{
  id: string;
  label: string;
  /** The English name when it differs from the label. */
  english: string | null;
  group: string;
  value: string | null;
  details: readonly string[];
  /** Extra words search matches: LOINC code, Anchor id, English name. */
  search: string;
  source: RowSource;
  /**
   * How the wearable sources were resolved for this value (#464), as a
   * status in words; null when one source had it, and for Anchor markers.
   */
  sourceStatus?: Readonly<{ tone: StatusTone; label: string }> | null;
}>;

/** The LOINC display up to its first bracket: "Ferritin [Mass/volume] in …" → "Ferritin". */
export const englishName = (marker: Biomarker): string | null => {
  const english = marker.loincDisplay.split(" [")[0]!.trim();
  return english.toLowerCase() === marker.nameDe.toLowerCase() ? null : english;
};

/** As published: up to two decimals, no trailing zeros. */
const published = (value: number): string => {
  const rounded = roundTo(value, 2);
  return formatNumber(rounded, (String(rounded).split(".")[1] ?? "").length);
};

const withUnit = (number: string, unit: string): string =>
  unit === "%" ? `${number}%` : `${number} ${unit}`;

/** Bounds are inclusive and a missing bound is open, as in intervalPosition. */
export const rangeText = (interval: ReferenceInterval): string | null => {
  const unit = interval.unitUcum ?? "";
  const { low, high } = interval;
  if (low !== null && high !== null)
    return withUnit(`${published(low)}–${published(high)}`, unit);
  if (high !== null) return `≤ ${withUnit(published(high), unit)}`;
  if (low !== null) return `≥ ${withUnit(published(low), unit)}`;
  return null;
};

/** The same range choice `range_position` reports (packages/biomarkers/range-choice.ts). */
const rangeLine = (choice: RangeChoice): string => {
  if (choice.kind === "none") return NO_RANGE;
  const text = choice.kind === "range" ? rangeText(choice.interval) : null;
  return text ? publishedRange(text) : RANGE_NOT_CHOSEN;
};

const positionLine = (
  lab: LabValue,
  interval: ReferenceInterval | null,
): string | null => {
  const day = formatDate(isoLocalDate(new Date(lab.effectiveAt)));
  const placement = placeValue(lab.value, lab.unitUcum, interval);
  if (placement.kind === "position")
    return `${POSITION_TEXT[placement.position]} · ${day}`;
  if (placement.kind === "unit-mismatch") {
    return `${unitMismatch(placement.unit, placement.rangeUnit)} · ${day}`;
  }
  return day;
};

const markerRow = (
  marker: Biomarker,
  lab: LabValue | undefined,
  context: PopulationContext,
): BiomarkerRow => {
  const choice = rangeChoice(marker.id, context);
  const interval = choice.kind === "range" ? choice.interval : null;
  const english = englishName(marker);
  const position = lab ? positionLine(lab, interval) : null;
  return {
    id: `bm:${marker.id}`,
    label: marker.nameDe,
    english,
    group: SYSTEM_LABEL[marker.systemId],
    value: lab ? withUnit(published(lab.value), lab.unitUcum) : null,
    details: [
      rangeLine(choice),
      ...(marker.blocked ? [D11_NO_POSITION] : []),
      ...(position ? [position] : []),
    ],
    search: [marker.id, marker.loincCode, english ?? ""].join(" "),
    source: { kind: "marker", anatomy: markerAnatomy(marker) },
  };
};

const SYSTEM_ORDER: readonly string[] = SYSTEM_IDS;

/** Every Anchor marker, by system then name; `values` null means no lab source. */
export const markerRows = (
  values: readonly LabValue[] | null,
  context: PopulationContext = {},
  markers: readonly Biomarker[] = listBiomarkers(),
): readonly BiomarkerRow[] => {
  const byLoinc = new Map((values ?? []).map((lab) => [lab.loinc, lab]));
  return [...markers]
    .sort(
      (a, b) =>
        SYSTEM_ORDER.indexOf(a.systemId) - SYSTEM_ORDER.indexOf(b.systemId) ||
        a.nameDe.localeCompare(b.nameDe, "de"),
    )
    .map((marker) => markerRow(marker, byLoinc.get(marker.loincCode), context));
};

/** UCUM writes the body-surface note in braces; a reader gets it in words. */
const READABLE_UNIT: Readonly<Record<string, string>> = {
  "mL/min/{1.73_m2}": "mL/min/1.73 m²",
};

const readableUnit = (ucum: string): string => READABLE_UNIT[ucum] ?? ucum;

/**
 * A lab value with a published range reads as an Anchor marker does: range,
 * position, day. Without one it says so, or what the choice of range depends
 * on, and names a unit that is not the code's. How it was measured stands with
 * the day, so that a value has few lines under it.
 */
const extraLabRangeLines = (lab: ExtraLab, reading: LabValue): readonly string[] => {
  const method = lab.method ? [lab.method] : [];
  const choice = rangeChoiceOf(lab.intervals ?? []);
  const interval = choice.kind === "range" ? choice.interval : null;
  const range = interval ? rangeText(interval) : null;
  const position = interval ? positionLine(reading, interval) : null;
  if (interval?.issuer && range && position)
    return [publishedRangeBy(range, interval.issuer), [position, ...method].join(" · ")];
  return [
    choice.kind === "depends" ? rangeDependsOn(choice.on) : NO_RANGE,
    ...(reading.unitUcum === lab.unitUcum
      ? []
      : [recordedIn(readableUnit(reading.unitUcum), readableUnit(lab.unitUcum))]),
    [formatDate(isoLocalDate(new Date(reading.effectiveAt))), ...method].join(" · "),
  ];
};

const extraLabRow = (lab: ExtraLab, reading: LabValue): BiomarkerRow => ({
  id: extraLabRowId(lab),
  label: COHORT_MEASURE_NAMES.get(lab.loincCode) ?? lab.loincDisplay,
  english: null,
  group: OTHER_LABS_GROUP,
  value: withUnit(published(reading.value), readableUnit(reading.unitUcum)),
  details: extraLabRangeLines(lab, reading),
  search: [lab.loincCode, lab.loincDisplay].join(" "),
  source: { kind: "lab", anatomy: regionsAnatomy(lab.regionIds) },
});

/**
 * The lab values a person's record holds that Anchor does not list
 * (`extra-labs.ts`), in the table's order: one row per code with a reading,
 * and none without, since the tab lists Anchor's catalogue, not this table.
 */
export const extraLabRows = (
  values: readonly LabValue[] | null,
  labs: readonly ExtraLab[] = EXTRA_LABS,
): readonly BiomarkerRow[] => {
  const byLoinc = new Map((values ?? []).map((reading) => [reading.loinc, reading]));
  return EXTRA_LAB_SETS.flatMap((set) =>
    labs
      .filter((lab) => lab.set === set)
      .flatMap((lab) => {
        const reading = byLoinc.get(lab.loincCode);
        return reading ? [extraLabRow(lab, reading)] : [];
      }),
  );
};

export type VitalReading = Readonly<{
  vital: VitalId;
  /** The newest reading shown; null when the newest day is held back and none is newer. */
  metric: FormattableMetric | null;
  /** Later sources in the vitals table with a related measure, not compared (#464). */
  alsoRecordedBy: readonly WearableSourceId[];
  /** Why this reading was used over another source's that day (#464). */
  rule: SourceRuleNote | null;
  /** A newer day whose readings disagree and are held back (#464). */
  heldBack: HeldBackNote | null;
}>;

const sortDay = (metric: FormattableMetric): string =>
  metric.date ?? /\d{4}-\d{2}-\d{2}$/.exec(metric.key)?.[0] ?? "";

const newestFirst = (a: FormattableMetric, b: FormattableMetric): number =>
  sortDay(b).localeCompare(sortDay(a)) || a.key.localeCompare(b.key);

const ruleOf = (metric: FormattableMetric): SourceRuleNote | null =>
  "sourceRule" in metric ? parseSourceRule(metric.sourceRule) : null;

/**
 * One reading per vital, newest day first. Where the vital's stems measure the
 * same thing (HRV, resting heart rate, blood oxygen, steps), every source is a
 * candidate: the server has already left one reading per day under the source
 * rules (#464), so the newest is shown with its rule, unless a newer day was
 * held back. Otherwise the first source in the vitals table with data is
 * shown, as before, and the later ones are named as related measures.
 * Only a day's main sleep is read, so a short rest or a nap is never shown as
 * the night, not even on a day without one; the key breaks a remaining tie.
 */
export const latestVitals = (
  recorded: readonly FormattableMetric[],
  heldBack: readonly HeldBackNote[] = [],
): readonly VitalReading[] => {
  const metrics = recorded.filter((metric) => isMainSleepKey(metric.key));
  return VITAL_IDS.flatMap((vital): readonly VitalReading[] => {
    const stems = VITAL_ANATOMY[vital].sources;
    const held =
      [...heldBack]
        .filter((note) =>
          note.keys.some((key) =>
            stems.includes(metricStem(key).replace(/\.unknown$/, "")),
          ),
        )
        .sort((a, b) => (b.day ?? "").localeCompare(a.day ?? ""))[0] ?? null;
    const compared = metrics.filter((metric) => {
      const stem = metricStem(metric.key);
      return stems.includes(stem) && COMPARABLE_STEMS[stem] !== undefined;
    });
    if (compared.length > 0 || held !== null) {
      // The server leaves one reading per day; on unresolved input the table's order breaks a tie.
      const newest =
        [...compared].sort(
          (a, b) =>
            sortDay(b).localeCompare(sortDay(a)) ||
            stems.indexOf(metricStem(a.key)) - stems.indexOf(metricStem(b.key)) ||
            newestFirst(a, b),
        )[0] ?? null;
      const heldIsNewer =
        held !== null && (newest === null || (held.day ?? "") > sortDay(newest));
      return [
        {
          vital,
          metric: heldIsNewer ? null : newest,
          alsoRecordedBy: [],
          rule: heldIsNewer || newest === null ? null : ruleOf(newest),
          heldBack: heldIsNewer ? held : null,
        },
      ];
    }
    const withData = stems
      .map((source) => metrics.filter((metric) => metricStem(metric.key) === source))
      .filter((list) => list.length > 0);
    const found = withData[0];
    if (!found) return [];
    const newest = [...found].sort(newestFirst)[0]!;
    const chosen = sourceOfMetricKey(newest.key);
    const alsoRecordedBy = [
      ...new Set(withData.slice(1).map((list) => sourceOfMetricKey(list[0]!.key))),
    ].filter((source) => source !== chosen);
    return [{ vital, metric: newest, alsoRecordedBy, rule: null, heldBack: null }];
  });
};

const SOURCE_STATUS: Readonly<
  Record<
    SourceRuleNote["kind"] | "held_back",
    Readonly<{ tone: StatusTone; label: string }>
  >
> = {
  agree: { tone: "ok", label: SOURCES_AGREE },
  evidence: { tone: "neutral", label: SOURCE_ON_EVIDENCE },
  held_back: { tone: "warn", label: NO_SOURCE_CHOSEN },
};

export const vitalRows = (readings: readonly VitalReading[]): readonly BiomarkerRow[] =>
  readings.map(({ vital, metric, alsoRecordedBy, rule, heldBack }) => {
    const anatomy = VITAL_ANATOMY[vital];
    const label = VITAL_LABEL[vital];
    const note = anatomy.note === label ? [] : [anatomy.note];
    if (metric === null) {
      return {
        id: `vital:${vital}`,
        label,
        english: null,
        group: VITALS_GROUP,
        value: VALUE_HELD_BACK,
        details: [...note, ...(heldBack === null ? [] : [heldBack.line])],
        search: vital,
        source: { kind: "vital", anatomy },
        sourceStatus: SOURCE_STATUS.held_back,
      };
    }
    const source = sourceOfMetricKey(metric.key);
    const picked = pickedSourceLine(source, alsoRecordedBy);
    return {
      id: `vital:${vital}`,
      label,
      english: metricLabel(metric.key, metric.label),
      group: VITALS_GROUP,
      value: formatMetricValue(metric),
      details: [
        ...note,
        provenanceLine({ source, day: metricDay(metric) }),
        ...(rule === null ? [] : [rule.line]),
        ...(picked ? [picked] : []),
      ],
      search: metric.key,
      source: { kind: "vital", anatomy },
      sourceStatus: rule === null ? null : SOURCE_STATUS[rule.kind],
    };
  });

const cohortVitalRow = (rate: LiveRate): BiomarkerRow => {
  const anatomy = VITAL_ANATOMY[rate.vital];
  const label = VITAL_LABEL[rate.vital];
  return {
    id: `vital:${rate.vital}`,
    label,
    english: null,
    group: VITALS_GROUP,
    value: formatMetricValue({
      key: `cohort.${rate.vital}`,
      label,
      value: rate.perMinute,
      unit: formatUcumUnit("/min", label),
    }),
    details: [`From ${rate.source}, ${formatDate(rate.day)}`],
    search: rate.vital,
    source: { kind: "vital", anatomy },
    sourceStatus: null,
  };
};

/**
 * The Demo's vitals: the readings the live twin starts from. While the
 * synthetic night plays, the twin moves at the night's rates and these rows
 * keep the newest reading. A synthetic person's record has a heart and a
 * breathing rate only; a rate the live twin refuses (unit, plausibility) gets
 * no row either.
 */
export const cohortVitalRows = (
  live: Pick<LiveVitals, "heart" | "breath">,
): readonly BiomarkerRow[] =>
  [live.heart, live.breath].flatMap((rate) => (rate ? [cohortVitalRow(rate)] : []));

/** Its own id: it is never one of the chosen synthetic person's readings. */
export const DEMO_RESTING_ROW_ID = "vital:rhr:demo";

/**
 * The demo person's resting heart rate, the number on the card under the body
 * (`TwinKitCards`), so the heart's card lists it too (#1317). That person is not
 * the synthetic one whose labs and rates are listed, so the row says whose it is.
 */
export const demoRestingRows = (perMinute: number | null): readonly BiomarkerRow[] => {
  if (perMinute === null) return [];
  const label = VITAL_LABEL.rhr;
  return [
    {
      id: DEMO_RESTING_ROW_ID,
      label,
      english: null,
      group: VITALS_GROUP,
      value: formatMetricValue({
        key: "demo.rhr",
        label,
        value: perMinute,
        unit: formatUcumUnit("/min", label),
      }),
      details: [FROM_DEMO_PERSON],
      search: "rhr",
      source: { kind: "vital", anatomy: VITAL_ANATOMY.rhr },
      sourceStatus: null,
    },
  ];
};

/** The chosen person's own rows: the demo person's number never counts as theirs. */
export const ownRows = (rows: readonly BiomarkerRow[]): readonly BiomarkerRow[] =>
  rows.filter((row) => row.id !== DEMO_RESTING_ROW_ID);

/**
 * Rows with a value for this subject first, then the rest. Both keep the
 * order they came in (Anchor system, then name; vitals last), so a valued
 * marker stays under its system heading.
 */
export const splitByValue = (
  rows: readonly BiomarkerRow[],
): Readonly<{
  withValues: readonly BiomarkerRow[];
  without: readonly BiomarkerRow[];
}> => ({
  withValues: rows.filter((row) => row.value !== null),
  without: rows.filter((row) => row.value === null),
});

/**
 * "12 with values · 67 in Anchor v3 · 1 other lab value · 2 vitals": Anchor
 * markers counted apart from the lab values outside Anchor and from vitals.
 */
export const valueCountLine = (rows: readonly BiomarkerRow[]): string => {
  const markers = rows.filter((row) => row.source.kind === "marker");
  return valueCount(
    markers.filter((row) => row.value !== null).length,
    markers.length,
    rows.filter((row) => row.source.kind === "vital").length,
    rows.filter((row) => row.source.kind === "lab").length,
  );
};

/** The no-value section opens for the person, for a search hit inside it, or for the selected row. */
export const noValueOpen = (
  input: Readonly<{
    userOpen: boolean;
    query: string;
    matches: number;
    selectedInside: boolean;
  }>,
): boolean =>
  input.userOpen ||
  input.selectedInside ||
  (input.query.trim() !== "" && input.matches > 0);
