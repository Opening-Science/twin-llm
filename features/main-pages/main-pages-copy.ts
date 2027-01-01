/**
 * The words of the Today and Health pages, in one place so they are tested and
 * `lint:claims` sees them. They say what is where, never what a value means.
 */

export type PlaceRow = Readonly<{ title: string; line: string; href: string }>;

export const TODAY_COPY = {
  title: "Today",
  readings: "Your readings",
  exampleDay: "Example day",
  replay: "Look back",
  newest: "Newest readings",
  hours: "hours asleep",
  openBody: "Open Body",
} as const;

/**
 * Over the hours asleep. A source dates a night by the day of waking, so only
 * a night dated today was last night; an older one is never called that.
 */
export const nightLabel = (date: string, today: string): string =>
  date === today ? "Last night" : "Latest night";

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
];

export const HEALTH_COPY = {
  title: "Health",
  line: "Your data, where it comes from, and some examples.",
  places: "Where to find it",
} as const;

export const SCANS_HREF = "/scans";

export const HEALTH_ROWS: readonly PlaceRow[] = [
  {
    title: "Test results and records",
    line: "Files you add, such as lab results.",
    href: "/customize/data",
  },
  {
    title: "Wearables and sources",
    line: "Link a wearable or a scanner, and see its readings.",
    href: "/customize/connectors",
  },
  {
    title: "Scans",
    line: "Example scans from open data, not yours.",
    href: SCANS_HREF,
  },
  {
    title: "Genome",
    line: "Your genome report, further down the Body page.",
    href: "/digital-twin",
  },
  {
    title: "Health map",
    line: "What goes with what, for a synthetic person.",
    href: "/health-map",
  },
];

/** The rows someone sees: Scans goes while their "CT scans" switch is off. */
export const healthRows = (scansOff: boolean): readonly PlaceRow[] =>
  HEALTH_ROWS.filter(({ href }) => !(scansOff && href === SCANS_HREF));
