"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { type FormattableMetric } from "@/infrastructure/format-measure";

import { ATLASES } from "@/packages/anatomy/manifest";
import { organStatus, type OrganStatus } from "@/packages/biomarkers/organ-map";

import { type AnatomyAction, type AnatomyState } from "../anatomy/anatomy-state";
import {
  COHORT_FAILED,
  DEMO_LABS_NOTE,
  highlightFromLabel,
  NO_COHORT,
  OTHER_NO_LABS,
  SELF_NO_LABS,
} from "./biomarker-copy";
import {
  cohortVitalRows,
  demoRestingRows,
  extraLabRows,
  latestVitals,
  markerRows,
  vitalRows,
  type BiomarkerRow,
  type LabValue,
} from "./biomarker-rows";
import {
  loadCohortPeople,
  loadCohortValues,
  loadVitalSnapshot,
  NO_VITALS,
  type VitalSnapshot,
} from "./cohort-client";
import { type CohortPerson } from "./cohort-handler";
import { rowHighlight, rowNotes } from "./row-highlight";
import {
  cohortLiveVitals,
  NO_LIVE_VITALS,
  wearableLiveVitals,
  type LiveVitals,
} from "../live/live-rates";
import { type HeartRhythmSource } from "../live/heart-rhythm";
import { type CohortRhythm } from "./cohort-handler";

/** Whose biomarkers: the Demo borrows synthetic labs, Self shows its own wearable vitals. */
export type BiomarkerSubject = "demo" | "self" | "other";

/** Whether the values are in yet: a read still running or failed is not "no values". */
export type BiomarkerStatus = "loading" | "ok" | "failed";

export type BiomarkerTabModel = Readonly<{
  rows: readonly BiomarkerRow[];
  /** Per mapped organ, the marker furthest from its published range (organ-map.ts). */
  organs: readonly OrganStatus[];
  selectedId: string | null;
  /** Lines under the selected row. */
  notes: readonly string[];
  onSelect: (id: string | null) => void;
  intro: string;
  /** Demo only: the synthetic people the lab values can come from. */
  people: readonly CohortPerson[];
  /** Rates and the HRV state for the live twin (G4); none for other subjects. */
  live: LiveVitals;
  /** Where the heart chambers' beat timing comes from (#53); null without a heart rate. */
  rhythm: HeartRhythmSource | null;
  /** The picked person's own wearable metrics once read; null for the Demo or while loading. */
  metrics: readonly FormattableMetric[] | null;
  status: BiomarkerStatus;
  personRef: string;
  onPerson: (ref: string) => void;
}>;

/** A failed cohort read says so; it never reads as a person with no labs. */
export const introFor = (
  subject: BiomarkerSubject,
  people: number,
  failed: boolean,
): string => {
  if (subject === "self") return SELF_NO_LABS;
  if (subject === "other") return OTHER_NO_LABS;
  if (failed) return COHORT_FAILED;
  return people > 0 ? DEMO_LABS_NOTE : NO_COHORT;
};

/**
 * `people` and `metrics` are undefined until their first read answers. The
 * Demo waits for the people list and then the chosen person's values; Self
 * waits for its metrics, whose read never fails (it falls back to none).
 */
export const biomarkerStatus = ({
  subject,
  enabled,
  peopleLoaded,
  failed,
  valuesLoaded,
  metricsLoaded,
}: Readonly<{
  subject: BiomarkerSubject;
  enabled: boolean;
  peopleLoaded: boolean;
  failed: boolean;
  valuesLoaded: boolean;
  metricsLoaded: boolean;
}>): BiomarkerStatus => {
  if (!enabled) return "ok";
  if (subject !== "demo") return metricsLoaded ? "ok" : "loading";
  if (failed) return "failed";
  return peopleLoaded && valuesLoaded ? "ok" : "loading";
};

type Labs = Readonly<{
  ref: string;
  values: readonly LabValue[] | null;
  vitals: readonly LabValue[] | null;
  extraLabs: readonly LabValue[] | null;
  rhythm: CohortRhythm;
}>;

/** A synthetic person's rhythm is simulated; Self's data has a rate only. */
export const rhythmSource = (
  subject: BiomarkerSubject,
  personRef: string,
  rhythm: CohortRhythm,
): HeartRhythmSource | null => {
  if (subject !== "demo") return { kind: "measured" };
  if (subject !== "demo" || rhythm === null || personRef === "") return null;
  return { kind: "simulated", subjectRef: personRef, ...rhythm };
};

export const useBiomarkerTab = ({
  subject,
  enabled,
  anatomy,
  dispatch,
  initialPersonRef,
  onPersonChange,
  subjectId,
  refreshKey = 0,
  demoRestingRate = null,
}: Readonly<{
  subject: BiomarkerSubject;
  /** The scan subject, for "other": their vitals come from their own Whoop. */
  subjectId?: string | null;
  /** Bumped after a sync or unlink, so the vitals are read again. */
  refreshKey?: number;
  /** The demo person's, where the page shows it beside the body; used for the Demo only. */
  demoRestingRate?: number | null;
  /** False in previews: nothing is fetched. */
  enabled: boolean;
  anatomy: AnatomyState;
  dispatch: (action: AnatomyAction) => void;
  /** The synthetic person to start on; the first listed one otherwise. */
  initialPersonRef?: string;
  onPersonChange?: (ref: string) => void;
}>): BiomarkerTabModel => {
  // null: the read failed.
  const [people, setPeople] = useState<readonly CohortPerson[] | null | undefined>(
    undefined,
  );
  const [chosenRef, setChosenRef] = useState<string | null>(initialPersonRef ?? null);
  const [labs, setLabs] = useState<Labs>({
    ref: "",
    values: [],
    vitals: [],
    extraLabs: [],
    rhythm: null,
  });
  const [metricsRead, setMetrics] = useState<VitalSnapshot | undefined>(undefined);
  const snapshot = metricsRead ?? NO_VITALS;
  const personRef = chosenRef ?? people?.[0]?.ref ?? "";

  useEffect(() => {
    if (!enabled || subject !== "demo") return;
    let cancelled = false;
    void loadCohortPeople().then((list) => {
      if (!cancelled) setPeople(list);
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, subject]);

  useEffect(() => {
    if (!enabled || subject !== "demo" || personRef === "") return;
    let cancelled = false;
    void loadCohortValues(personRef).then((reading) => {
      if (!cancelled) {
        setLabs({
          ref: personRef,
          values: reading?.values ?? null,
          vitals: reading?.vitals ?? null,
          extraLabs: reading?.extraLabs ?? null,
          rhythm: reading?.rhythm ?? null,
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, subject, personRef]);

  // Self reads the owner's wearables; another person only their own Whoop.
  const vitalsUrl =
    subject === "self"
      ? "/api/wearables/summary"
      : subject === "other" && subjectId
        ? `/api/vitronic/subjects/${encodeURIComponent(subjectId)}/whoop/summary`
        : null;
  const [metricsFor, setMetricsFor] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled || vitalsUrl === null) return;
    let cancelled = false;
    void loadVitalSnapshot(fetch, vitalsUrl).then((read) => {
      if (cancelled) return;
      setMetrics(read);
      setMetricsFor(vitalsUrl);
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, vitalsUrl, refreshKey]);
  // One person's vitals are never shown under another, even for a moment.
  const ownSnapshot = vitalsUrl !== null && metricsFor === vitalsUrl ? snapshot : null;

  // Values of a person who is no longer chosen are never shown, even for a moment.
  const current = subject === "demo" && labs.ref === personRef ? labs : null;
  const values = current?.values ?? null;
  const failed = people === null || (current !== null && current.values === null);
  const vitals = ownSnapshot;
  const organs = useMemo(() => organStatus(values ?? []), [values]);

  // The Demo borrows the chosen synthetic person's rates; Self uses its own summaries.
  const personLabel = people?.find((person) => person.ref === personRef)?.label ?? "";
  const cohortVitals = current?.vitals ?? null;
  const extraLabs = current?.extraLabs ?? null;
  const live = useMemo(
    () =>
      subject === "demo"
        ? cohortLiveVitals(cohortVitals, personLabel)
        : ownSnapshot
          ? wearableLiveVitals(ownSnapshot.metrics)
          : NO_LIVE_VITALS,
    [subject, cohortVitals, personLabel, ownSnapshot],
  );
  const rows = useMemo(
    () => [
      ...markerRows(values),
      ...extraLabRows(extraLabs),
      ...(subject === "demo"
        ? [...cohortVitalRows(live), ...demoRestingRows(demoRestingRate)]
        : vitalRows(latestVitals(vitals?.metrics ?? [], vitals?.heldBack ?? []))),
    ],
    [subject, values, extraLabs, live, vitals, demoRestingRate],
  );

  const cohortRhythm = current?.rhythm ?? null;
  const rhythm = useMemo(
    () => rhythmSource(subject, personRef, cohortRhythm),
    [subject, personRef, cohortRhythm],
  );

  const scheme = ATLASES[anatomy.atlasId].scheme;
  const selected = rows.find((row) => row.id === anatomy.highlightFrom?.id) ?? null;
  const ready = anatomy.load.kind === "ready" ? anatomy.load : null;
  const notes = selected
    ? rowNotes(rowHighlight(selected, scheme), { requested: anatomy.requested, ready })
    : [];

  const onSelect = useCallback(
    (id: string | null) => {
      const row = rows.find((item) => item.id === id);
      if (!row) {
        dispatch({ type: "highlight", highlight: null });
        return;
      }
      // Both atlas kinds, so an atlas switch can light the same row again.
      const highlights = {
        hra: rowHighlight(row, "hra").highlight,
        bodyparts3d: rowHighlight(row, "bodyparts3d").highlight,
      };
      const label = highlightFromLabel(row.source.kind, row.label);
      dispatch({
        type: "highlight",
        highlight: highlights[scheme],
        from: { id: row.id, label, highlights },
      });
    },
    [rows, scheme, dispatch],
  );

  return {
    rows,
    organs,
    selectedId: selected?.id ?? null,
    notes,
    onSelect,
    intro: introFor(subject, people?.length ?? 0, subject === "demo" && failed),
    status: biomarkerStatus({
      subject,
      enabled,
      peopleLoaded: people !== undefined,
      failed,
      // No people means nothing to wait for; otherwise the chosen person's read.
      valuesLoaded: personRef === "" || current !== null,
      metricsLoaded: vitalsUrl === null || ownSnapshot !== null,
    }),
    people: subject === "demo" ? (people ?? []) : [],
    personRef,
    onPerson: (ref) => {
      setChosenRef(ref);
      onPersonChange?.(ref);
    },
    live,
    rhythm,
    metrics: ownSnapshot?.metrics ?? null,
  };
};
