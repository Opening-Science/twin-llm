import { isDemoSubject } from "./demo-subject";
import { YOUR_DAY_PATH, YOUR_TWIN_PATH } from "./digital-twin-paths";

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

export const PICKED_PERSON_COPY = {
  recap: {
    demo: "The demo person's Recap is not shown here: with your own data on, Twin Recap shows real people only.",
    unknown:
      "This person's Recap can't be shown: they are not among your people, or have been removed.",
    openOwn: "Open your own Recap",
    ownHref: "/digital-twin/recap?period=7d",
    emptyOwn:
      "Your Recap is empty for these days: no sleep, activity or heart data has arrived yet.",
    emptySubject: (name: string | null) =>
      `${name ? `${name}'s` : "This person's"} Recap is empty for these days: no data has arrived from their linked device yet.`,
  },
  replay: {
    demo: "The demo person has no day here: with your own data on, Twin Replay plays only your own readings.",
    unknown:
      "This person's day can't be shown: they are not among your people, or have been removed.",
    subject: (name: string | null) =>
      `Twin Replay has no day data for ${name ?? "this person"} here: it plays only your own readings.`,
    pickYourself: "To play your own day, pick yourself on Your Twin.",
    backToTwin: "Back to Your Twin",
    twinHref: YOUR_TWIN_PATH,
  },
} as const;
