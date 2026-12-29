"use client";

import { createContext, type ReactNode, useContext, useEffect, useState } from "react";

import { loadCohortPeople } from "../biomarkers/cohort-client";
import { type CohortPerson } from "../biomarkers/cohort-handler";
import { useTwinPerson } from "../twin-person-selection";
import { ORGAN_PAGE_COPY } from "./organ-page-copy";

const COPY = ORGAN_PAGE_COPY;

/**
 * Who an organ's page is about, in synthetic mode: the synthetic person chosen
 * on Body, or the first one when nobody was chosen. The page's header and its
 * "Your data" panel both read it from here, so they name one person and the
 * list of people is read once.
 */
export type OrganPerson = Readonly<{
  /** undefined: still reading. null: the read failed. */
  people: readonly CohortPerson[] | null | undefined;
  /** The person's reference; "" while nobody is known. */
  ref: string;
  /** Their name; "" while unknown, and when the person chosen on Body is not in the list. */
  label: string;
}>;

const NOT_READ: OrganPerson = { people: undefined, ref: "", label: "" };

const OrganPersonContext = createContext<OrganPerson>(NOT_READ);

export const OrganPersonProvider = ({ children }: Readonly<{ children: ReactNode }>) => {
  const chosen = useTwinPerson()?.demoPersonRef;
  const [people, setPeople] = useState<OrganPerson["people"]>(undefined);

  useEffect(() => {
    let cancelled = false;
    void loadCohortPeople().then((list) => {
      if (!cancelled) setPeople(list);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const ref = chosen ?? people?.[0]?.ref ?? "";
  const label = people?.find((one) => one.ref === ref)?.label ?? "";
  return (
    <OrganPersonContext.Provider value={{ people, ref, label }}>
      {children}
    </OrganPersonContext.Provider>
  );
};

export const useOrganPerson = () => useContext(OrganPersonContext);

/**
 * Whose page this is, in the header: the person's name once it is read, and
 * always that the data is synthetic. No name stands here before the list is
 * read, so the header never names anyone the panel does not.
 */
export const OrganPersonChip = () => {
  const { label } = useOrganPerson();
  return (
    <p
      aria-label={COPY.personLabel}
      className="border-input bg-card inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm"
    >
      <span aria-hidden="true" className="bg-chart-1 size-2 rounded-full" />
      {label === "" ? null : <span>{label}</span>}
      <span className="text-muted-foreground">{COPY.personKind}</span>
    </p>
  );
};
