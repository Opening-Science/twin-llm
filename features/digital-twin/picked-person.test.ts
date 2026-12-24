import { describe, expect, test } from "bun:test";

import { DEMO_SUBJECT_ID, defaultSubjectId } from "./demo-subject";
import {
  otherPeriodLinks,
  PICKED_PERSON_COPY,
  recapDecision,
  replayDecision,
  replayHref,
  resolvePickedPerson,
  subjectToShare,
  type SubjectRow,
} from "./picked-person";
import { recapHref } from "./recap/recap-open";
import { buildRecap, recapIsEmpty } from "./recap/recap-model";
import { personalHistory } from "./recap/recap-personal-history";
import { recapDemoDays } from "./recap/recap-demo";

/** Made-up subjects of one synthetic user: Self and one other. */
const ROWS: readonly SubjectRow[] = [
  { id: "synthetic-self", isSelf: true, name: null },
  { id: "synthetic-other", isSelf: false, name: "Robin" },
];
const lookup = async (id: string) => ROWS.find((row) => row.id === id) ?? null;

describe("the person picked on Your Twin", () => {
  test("no subject, or yourself, is your own", async () => {
    expect(await resolvePickedPerson(undefined, lookup)).toEqual({ kind: "own" });
    expect(await resolvePickedPerson("synthetic-self", lookup)).toEqual({ kind: "own" });
  });

  test("another of your people is theirs, by name", async () => {
    expect(await resolvePickedPerson("synthetic-other", lookup)).toEqual({
      kind: "subject",
      id: "synthetic-other",
      name: "Robin",
    });
  });

  test("the demo person and an unknown or removed id are never your own", async () => {
    expect(await resolvePickedPerson(DEMO_SUBJECT_ID, lookup)).toEqual({ kind: "demo" });
    expect(await resolvePickedPerson("synthetic-removed", lookup)).toEqual({
      kind: "unknown",
    });
  });

  test("the demo is decided before any lookup", async () => {
    let asked = false;
    await resolvePickedPerson(DEMO_SUBJECT_ID, async () => {
      asked = true;
      return null;
    });
    expect(asked).toBe(false);
  });
});

describe("Twin Replay's button", () => {
  test("carries the picked person, as Twin Recap's does", () => {
    expect(replayHref("synthetic-other")).toBe(
      "/digital-twin/your-day?subject=synthetic-other",
    );
    expect(replayHref(undefined)).toBe("/digital-twin/your-day");
  });

  test("a picked person without day data is named, and pointed back to Your Twin", () => {
    expect(PICKED_PERSON_COPY.replay.subject("Robin")).toContain("no day data for Robin");
    expect(PICKED_PERSON_COPY.replay.subject(null)).toContain("this person");
    expect(PICKED_PERSON_COPY.replay.twinHref).toBe("/digital-twin");
  });

  test("with no one marked as yourself, it never asks you to pick yourself", () => {
    expect(PICKED_PERSON_COPY.replay.toYourOwnDay(true)).toContain("pick yourself");
    expect(PICKED_PERSON_COPY.replay.toYourOwnDay(false)).not.toContain("yourself");
    expect(PICKED_PERSON_COPY.replay.toYourOwnDay(false)).toContain("pick the demo body");
  });

  test("with no pick, the person Your Twin shows is shared, so Replay follows them", async () => {
    // Scanned people, none marked as yourself: the twin shows the first.
    const shown = defaultSubjectId([
      { id: "synthetic-other", label: "Robin", isSelf: false },
      { id: "synthetic-third", label: "Sam", isSelf: false },
    ]);
    const shared = subjectToShare(shown, false);
    expect(shared).toBe("synthetic-other");
    expect(replayHref(shared ?? undefined)).toBe(
      "/digital-twin/your-day?subject=synthetic-other",
    );
    expect((await resolvePickedPerson(shared ?? undefined, lookup)).kind).toBe("subject");
    expect(subjectToShare(shown, true)).toBeNull();
    expect(subjectToShare("", false)).toBeNull();
  });
});

describe("an empty Recap", () => {
  test("is empty with no data, and not with the demo person's days", () => {
    expect(recapIsEmpty(buildRecap(personalHistory([]), "7d"))).toBe(true);
    expect(recapIsEmpty(buildRecap(recapDemoDays(), "7d"))).toBe(false);
  });

  test("says whose Recap is empty and for which period, without guessing why", () => {
    expect(PICKED_PERSON_COPY.recap.emptyOwn("last 7 days")).toBe(
      "Your Recap for the last 7 days is empty: there are no readings for these days.",
    );
    expect(PICKED_PERSON_COPY.recap.emptySubject("Robin", "last 7 days")).toStartWith(
      "Robin's Recap for the last 7 days is empty",
    );
    expect(PICKED_PERSON_COPY.recap.emptySubject(null, "last 30 days")).toStartWith(
      "This person's Recap for the last 30 days",
    );
    expect(PICKED_PERSON_COPY.recap.emptySubject("Robin", "last 7 days")).not.toMatch(
      /device/,
    );
  });

  test("keeps the other periods, for whoever's Recap it is", () => {
    const own = otherPeriodLinks("/digital-twin/recap", "7d");
    expect(own.map((one) => one.label)).toEqual([
      "last day",
      "last 10 days",
      "last 30 days",
      "last 3 months",
      "last 6 months",
    ]);
    expect(own[2]?.href).toBe("/digital-twin/recap?period=30d");
    const theirs = otherPeriodLinks("/digital-twin/recap?subject=synthetic-other", "7d");
    expect(theirs.every((one) => one.href.includes("subject=synthetic-other"))).toBe(
      true,
    );
  });
});

/** A synthetic user's scanned people, as the subjects list and the database have them. */
type Person = Readonly<{ id: string; label: string; isSelf: boolean }>;

/**
 * The whole way, from the person Your Twin shows to what each page does: the
 * shown person is shared, the buttons carry it in their address, and each
 * page reads it back from the address and decides.
 */
const journey = async (people: readonly Person[], picked?: string) => {
  const shown = picked ?? defaultSubjectId(people);
  const shared = subjectToShare(shown, false) ?? undefined;
  const lookupOf = async (id: string) => {
    const row = people.find((one) => one.id === id);
    return row
      ? { id: row.id, isSelf: row.isSelf, name: row.isSelf ? null : row.label }
      : null;
  };
  const subjectIn = (href: string) =>
    new URL(href, "https://twin.invalid").searchParams.get("subject") ?? undefined;
  const recapWho = await resolvePickedPerson(subjectIn(recapHref(shared)), lookupOf);
  const replayWho = await resolvePickedPerson(subjectIn(replayHref(shared)), lookupOf);
  return {
    recap: recapDecision(recapWho),
    replay: replayDecision(
      replayWho,
      people.some((one) => one.isSelf),
    ),
  };
};

const SELF: Person = { id: "synthetic-self", label: "Self", isSelf: true };
const ROBIN: Person = { id: "synthetic-other", label: "Robin", isSelf: false };
const SAM: Person = { id: "synthetic-third", label: "Sam", isSelf: false };

describe("from the person Your Twin shows to each page", () => {
  test("own data and no scanned people: your own Recap and day, beside the demo body, said so", async () => {
    const { recap, replay } = await journey([]);
    expect(recap).toEqual({ kind: "own", onDemoBody: true });
    expect(replay).toEqual({ kind: "own", onDemoBody: true });
    expect(PICKED_PERSON_COPY.recap.onDemoBody).toContain("not a scan of you");
    expect(PICKED_PERSON_COPY.replay.onDemoBody).toContain("not a scan of you");
  });

  test("scanned people and none marked as you: theirs in Recap, and Replay offers the demo body", async () => {
    const { recap, replay } = await journey([ROBIN, SAM]);
    expect(recap).toEqual({ kind: "subject", id: "synthetic-other", name: "Robin" });
    expect(replay).toEqual({
      kind: "notice",
      text: "Twin Replay has no day data for Robin here: it plays only your own readings.",
      next: "To play your own day, pick the demo body on Your Twin: your readings then play on it.",
    });
  });

  test("with yourself among them: your own Recap and day on your own body", async () => {
    const { recap, replay } = await journey([ROBIN, SELF]);
    expect(recap).toEqual({ kind: "own", onDemoBody: false });
    expect(replay).toEqual({ kind: "own", onDemoBody: false });
  });

  test("with yourself among them and someone else picked: Replay asks you to pick yourself", async () => {
    const { replay } = await journey([ROBIN, SELF], "synthetic-other");
    expect(replay).toMatchObject({
      kind: "notice",
      next: "To play your own day, pick yourself on Your Twin.",
    });
  });

  test("the demo body picked by hand: your own Recap and day, said so", async () => {
    const { recap, replay } = await journey([ROBIN, SELF], DEMO_SUBJECT_ID);
    expect(recap).toEqual({ kind: "own", onDemoBody: true });
    expect(replay).toEqual({ kind: "own", onDemoBody: true });
  });

  test("an id that is not among your people: a sentence on both pages, never your own data", async () => {
    const { recap, replay } = await journey([SELF], "synthetic-removed");
    expect(recap).toEqual({ kind: "notice", text: PICKED_PERSON_COPY.recap.unknown });
    expect(replay).toMatchObject({
      kind: "notice",
      text: PICKED_PERSON_COPY.replay.unknown,
    });
  });
});
