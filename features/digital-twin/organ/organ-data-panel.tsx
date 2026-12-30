"use client";

import { useEffect, useMemo, useState } from "react";

import { Card } from "@/infrastructure/ui-kit/card";

import { COHORT_FAILED, SYNTHETIC_DATA_LABEL } from "../biomarkers/biomarker-copy";
import { cohortVitalRows, extraLabRows, markerRows } from "../biomarkers/biomarker-rows";
import { type CohortReading, loadCohortValues } from "../biomarkers/cohort-client";
import { cohortLiveVitals } from "../live/live-rates";
import { type OrganAsk } from "./organ-ask";
import { OrganAskBox } from "./organ-ask-box";
import {
  organDataRows,
  organRowLoincs,
  type OrganDataPage,
  type OrganDataState,
} from "./organ-data";
import { ORGAN_PAGE_COPY } from "./organ-page-copy";
import { useOrganPerson } from "./organ-person";

const COPY = ORGAN_PAGE_COPY;

/** How the lines under a value name the catalogue their range is from. */
const ANCHOR_NAME = "Anchor v3";

/** The one sentence the panel shows while it has no rows to list. */
const NOTES: Readonly<Record<Exclude<OrganDataState["kind"], "ready">, string>> = {
  loading: COPY.dataLoading,
  failed: COHORT_FAILED,
  nobody: COPY.dataNobody,
  unknown: COPY.dataUnknown,
  own: COPY.dataOwn,
};

/**
 * "Your data" as plain markup: each value with its name, and under it the
 * lines Body shows for the same row (its published range, where the value
 * lies, the day, and for a vital whose record it is from).
 */
export const OrganDataView = ({
  state,
  organ,
}: Readonly<{ state: OrganDataState; organ: string }>) => (
  <Card as="section" className="flex flex-col gap-3">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
      <h2 className="text-base font-medium">{COPY.yourData}</h2>
      {state.kind === "ready" ? (
        <span className="chip">{SYNTHETIC_DATA_LABEL}</span>
      ) : null}
    </div>
    {state.kind !== "ready" ? (
      <p
        role={state.kind === "failed" ? "alert" : "status"}
        className={state.kind === "loading" ? "text-muted-foreground text-sm" : "text-sm"}
      >
        {NOTES[state.kind]}
      </p>
    ) : (
      <>
        <p className="text-muted-foreground text-sm">{COPY.dataFrom(state.person)}</p>
        {state.rows.length === 0 ? (
          <p className="text-sm">{COPY.dataNone(organ)}</p>
        ) : (
          <ul className="divide-border flex flex-col divide-y text-sm">
            {state.rows.map((row) => (
              <li key={row.id} className="flex flex-col gap-1 py-2 first:pt-0 last:pb-0">
                <div className="flex items-baseline justify-between gap-3">
                  {/* One language, the page's own: the English name where the catalogue's German one differs. */}
                  <span className="min-w-0">{row.english ?? row.label}</span>
                  <span className="shrink-0 font-medium tabular-nums">{row.value}</span>
                </div>
                {row.details.map((line) => (
                  <p key={line} className="text-muted-foreground text-caption">
                    {line}
                  </p>
                ))}
              </li>
            ))}
          </ul>
        )}
        {state.rows.some((row) =>
          row.details.some((line) => line.includes(ANCHOR_NAME)),
        ) ? (
          <p className="text-muted-foreground text-caption">{COPY.anchorNote}</p>
        ) : null}
      </>
    )}
  </Card>
);

/**
 * "Your data" for the organ on the page, in synthetic mode: the values of the
 * page's synthetic person (`OrganPersonProvider`: the one chosen on Body, or
 * the first), read through the same call as Body's Biomarkers tab, so the read
 * is audited the same way and serves only the synthetic cohort. One person's
 * values are never shown under another's name, even for a moment, and nobody's
 * values are read for a person who is not in the list. Under it, the box to
 * ask about the organ (`onAsk`), which names that same person and nobody else.
 */
export const OrganDataPanel = ({
  page,
  organ,
  onAsk,
}: Readonly<{ page: OrganDataPage; organ: string; onAsk: OrganAsk }>) => {
  const { people, ref, label: person } = useOrganPerson();
  // null: the read failed.
  const [read, setRead] = useState<
    Readonly<{ ref: string; reading: CohortReading | null }> | undefined
  >(undefined);

  useEffect(() => {
    // Only for a person the list names.
    if (ref === "" || person === "") return;
    let cancelled = false;
    void loadCohortValues(ref).then((reading) => {
      if (!cancelled) setRead({ ref, reading });
    });
    return () => {
      cancelled = true;
    };
  }, [ref, person]);

  const reading = read?.ref === ref ? read.reading : undefined;
  const { main, attached, system } = page;
  const groups = [...main, "|", ...attached].join();
  const rows = useMemo(
    () =>
      reading
        ? organDataRows({ main, attached, system }, [
            ...markerRows(reading.values),
            ...extraLabRows(reading.extraLabs),
            ...cohortVitalRows(cohortLiveVitals(reading.vitals, person)),
          ])
        : [],
    // The lists are new on every render; their words say whether they changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [reading, person, groups, system],
  );

  const state: OrganDataState =
    people === null || reading === null
      ? { kind: "failed" }
      : people === undefined
        ? { kind: "loading" }
        : ref === ""
          ? { kind: "nobody" }
          : person === ""
            ? { kind: "unknown" }
            : reading === undefined
              ? { kind: "loading" }
              : { kind: "ready", person, rows };
  return (
    <>
      <OrganDataView state={state} organ={organ} />
      {/* A question is about the person whose values stand above it, or about nobody. */}
      <OrganAskBox
        organ={organ}
        subjectRef={state.kind === "ready" ? ref : null}
        loincs={state.kind === "ready" ? organRowLoincs(state.rows) : []}
        waiting={state.kind === "loading"}
        onAsk={onAsk}
      />
    </>
  );
};
