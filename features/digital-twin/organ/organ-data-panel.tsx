"use client";

import { useEffect, useMemo, useState } from "react";

import { Card } from "@/infrastructure/ui-kit/card";

import { COHORT_FAILED, SYNTHETIC_DATA_LABEL } from "../biomarkers/biomarker-copy";
import { cohortVitalRows, markerRows } from "../biomarkers/biomarker-rows";
import {
  type CohortReading,
  loadCohortPeople,
  loadCohortValues,
} from "../biomarkers/cohort-client";
import { type CohortPerson } from "../biomarkers/cohort-handler";
import { cohortLiveVitals } from "../live/live-rates";
import { useTwinPerson } from "../twin-person-selection";
import { organDataRows, type OrganDataPage, type OrganDataState } from "./organ-data";
import { ORGAN_PAGE_COPY } from "./organ-page-copy";

const COPY = ORGAN_PAGE_COPY;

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
    {state.kind === "loading" ? (
      <p role="status" className="text-muted-foreground text-sm">
        {COPY.dataLoading}
      </p>
    ) : state.kind === "failed" ? (
      <p role="alert" className="text-sm">
        {COHORT_FAILED}
      </p>
    ) : state.kind === "nobody" ? (
      <p role="status" className="text-sm">
        {COPY.dataNobody}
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
                  <span className="min-w-0">
                    {row.label}
                    {row.english ? (
                      <span className="text-muted-foreground"> · {row.english}</span>
                    ) : null}
                  </span>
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
      </>
    )}
  </Card>
);

/**
 * "Your data" for the organ on the page: the values of the synthetic person
 * chosen on Body (the first one when nobody was chosen), read through the same
 * two calls as Body's Biomarkers tab, so each read is audited the same way and
 * serves only the synthetic cohort. One person's values are never shown under
 * another's name, even for a moment.
 */
export const OrganDataPanel = ({
  page,
  organ,
}: Readonly<{ page: OrganDataPage; organ: string }>) => {
  const chosen = useTwinPerson()?.demoPersonRef;
  // null: the read failed.
  const [people, setPeople] = useState<readonly CohortPerson[] | null | undefined>(
    undefined,
  );
  const [read, setRead] = useState<
    Readonly<{ ref: string; reading: CohortReading | null }> | undefined
  >(undefined);
  const ref = chosen ?? people?.[0]?.ref ?? "";

  useEffect(() => {
    let cancelled = false;
    void loadCohortPeople().then((list) => {
      if (!cancelled) setPeople(list);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (ref === "") return;
    let cancelled = false;
    void loadCohortValues(ref).then((reading) => {
      if (!cancelled) setRead({ ref, reading });
    });
    return () => {
      cancelled = true;
    };
  }, [ref]);

  const person = people?.find((one) => one.ref === ref)?.label ?? "";
  const reading = read?.ref === ref ? read.reading : undefined;
  const { main, attached, system } = page;
  const groups = [...main, "|", ...attached].join();
  const rows = useMemo(
    () =>
      reading
        ? organDataRows({ main, attached, system }, [
            ...markerRows(reading.values),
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
      : people === undefined || (ref !== "" && reading === undefined)
        ? { kind: "loading" }
        : ref === "" || person === ""
          ? { kind: "nobody" }
          : { kind: "ready", person, rows };
  return <OrganDataView state={state} organ={organ} />;
};
