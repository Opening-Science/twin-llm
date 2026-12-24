import { describe, expect, test } from "bun:test";

import { DEMO_SUBJECT_ID, defaultSubjectId } from "./demo-subject";
import {
  otherPeriodLinks,
  PICKED_PERSON_COPY,
  replayHref,
  resolvePickedPerson,
  subjectToShare,
  type SubjectRow,
} from "./picked-person";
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
