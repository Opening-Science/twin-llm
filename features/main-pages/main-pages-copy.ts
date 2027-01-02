/**
 * The words of the Today and Health pages, in one place so they are tested and
 * `lint:claims` sees them. They say what is where, never what a value means.
 */

import type { Place } from "./place-icon";

export type PlaceRow = Readonly<{
  title: string;
  line: string;
  href: string;
  /** Its icon, on Health. */
  place?: Place;
}>;

export const TODAY_COPY = {
  title: "Today",
  readings: "Readings",
  exampleDay: "Example day",
  replay: "Look back",
  newest: "Latest readings",
  asleep: "hours asleep",
  inBed: "hours in bed",
  openBody: "Open Body",
} as const;

/** Beside readings that are the synthetic person's. */
export const SYNTHETIC_DATA = "Synthetic data";

/** Under the hours: the morning the night ended, so an older one is not read as an evening. */
export const wokeOn = (day: string, source: string): string =>
  `Woke on ${day} · ${source}`;

/**
 * Over the hours asleep. A source dates a night by the day of waking, so only
 * a night dated today was last night; an older one is never called that, and a
 * sleep that may have been a nap is not called a night at all.
 */
export const nightLabel = (date: string, today: string, night: boolean): string => {
  if (!night) return "Latest sleep";
  return date === today ? "Last night" : "Latest night";
};

export const TODAY_ROWS: readonly PlaceRow[] = [
  {
    title: "Your Day",
    line: "Play a day back on the body.",
    href: "/digital-twin/your-day",
  },
  {
    title: "Twin Recap",
    line: "Recent days, weeks or months as a short story.",
    href: "/digital-twin/recap",
  },
  {
    title: "Dashboard",
    line: "Readings, recent chats and the health map on one page.",
    href: "/dashboard",
  },
];

export const HEALTH_COPY = {
  title: "Health",
  line: "Your data, where it comes from, and some examples.",
  places: "Where to find it",
  tiles: "Latest readings",
  noValue: "No readings yet",
} as const;

export const SCANS_HREF = "/scans";

export const HEALTH_ROWS: readonly PlaceRow[] = [
  {
    title: "Test results and records",
    line: "Files you add, such as lab results.",
    href: "/customize/data",
    place: "results",
  },
  {
    title: "Wearables and sources",
    line: "Link a wearable or a scanner, and see its readings.",
    href: "/customize/connectors",
    place: "wearables",
  },
  {
    title: "Scans",
    line: "Example scans from open data, not yours.",
    href: SCANS_HREF,
    place: "scans",
  },
  {
    title: "Genome",
    line: "Your genome report, further down the Body page.",
    href: "/digital-twin",
    place: "genome",
  },
  {
    title: "Health map",
    line: "What goes with what, for a synthetic person.",
    href: "/health-map",
    place: "map",
  },
];

/** The rows someone sees: Scans goes while their "CT scans" switch is off. */
export const healthRows = (scansOff: boolean): readonly PlaceRow[] =>
  HEALTH_ROWS.filter(({ href }) => !(scansOff && href === SCANS_HREF));
