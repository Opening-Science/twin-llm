import { isDemoSubject } from "./demo-subject";
import { YOUR_DAY_PATH, YOUR_TWIN_PATH } from "./digital-twin-paths";
import { RECAP_COPY } from "./recap/recap-copy";
import { recapLink } from "./recap/recap-link";
import { RECAP_PERIODS, type RecapPeriod } from "./recap/recap-model";

/**
 * Whose Recap or Replay a personal-mode page shows, from the person picked on
 * Your Twin (?subject=). It never falls back to your own data in silence: a
 * picked person who cannot be opened gets a sentence saying so, not your story
 * under their name or body. No subject, or yourself, is your own.
 */
export type PickedPerson =
  | Readonly<{ kind: "own" }>
  | Readonly<{ kind: "subject"; id: string; name: string | null }>
  | Readonly<{ kind: "demo" }>
  | Readonly<{ kind: "unknown" }>;

/** One of this user's scan subjects, as the database has it; null when not theirs. */
export type SubjectRow = Readonly<{ id: string; isSelf: boolean; name: string | null }>;

export const resolvePickedPerson = async (
  subject: string | undefined,
  lookup: (id: string) => Promise<SubjectRow | null>,
): Promise<PickedPerson> => {
  if (subject === undefined || subject === "") return { kind: "own" };
  if (isDemoSubject(subject)) return { kind: "demo" };
  const row = await lookup(subject);
  if (row === null) return { kind: "unknown" };
  return row.isSelf ? { kind: "own" } : { kind: "subject", id: row.id, name: row.name };
};

/** Twin Replay for the person picked on Your Twin, as Twin Recap's button does. */
export const replayHref = (subjectId?: string): string =>
  subjectId
    ? `${YOUR_DAY_PATH}?${new URLSearchParams({ subject: subjectId }).toString()}`
    : YOUR_DAY_PATH;

/**
 * The subject Your Twin shows, to share with Recap and Replay: the one picked,
 * or the one shown when nobody picked (Self, else the first scanned person,
 * else the demo). Null in a preview, and before the list decides.
 */
export const subjectToShare = (subjectId: string, preview: boolean): string | null =>
  preview || subjectId === "" ? null : subjectId;

/** An empty Recap's way to its other periods, keeping whose Recap it is. */
export const otherPeriodLinks = (
  base: string,
  period: RecapPeriod,
): readonly Readonly<{ href: string; label: string }>[] =>
  RECAP_PERIODS.filter((one) => one !== period).map((one) => ({
    href: recapLink(base, { period: one }),
    label: RECAP_COPY.periodWord[one],
  }));

const RECAP_EMPTY_REASON = "there are no readings for these days.";

export const PICKED_PERSON_COPY = {
  recap: {
    demo: "The demo person's Recap is not shown here: with your own data on, Twin Recap shows real people only.",
    unknown:
      "This person's Recap can't be shown: they are not among your people, or have been removed.",
    openOwn: "Open your own Recap",
    ownHref: "/digital-twin/recap?period=7d",
    /** `period` is the period's words, e.g. "last 7 days". */
    emptyOwn: (period: string) =>
      `Your Recap for the ${period} is empty: ${RECAP_EMPTY_REASON}`,
    emptySubject: (name: string | null, period: string) =>
      `${name ? `${name}'s` : "This person's"} Recap for the ${period} is empty: ${RECAP_EMPTY_REASON}`,
    otherPeriods: "Other periods",
  },
  replay: {
    unknown:
      "This person's day can't be shown: they are not among your people, or have been removed.",
    subject: (name: string | null) =>
      `Twin Replay has no day data for ${name ?? "this person"} here: it plays only your own readings.`,
    /** What a person can do next: pick yourself only when one of your people is you. */
    toYourOwnDay: (hasSelf: boolean) =>
      hasSelf
        ? "To play your own day, pick yourself on Your Twin."
        : "To play your own day, pick the demo body on Your Twin: your readings then play on it.",
    onDemoBody:
      "Your own readings, played on the demo body: a reference body, not a scan of you.",
    backToTwin: "Back to Your Twin",
    twinHref: YOUR_TWIN_PATH,
  },
} as const;
