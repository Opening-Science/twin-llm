import { describe, expect, test } from "bun:test";

import { DEMO_SUBJECT_ID } from "./demo-subject";
import {
  PICKED_PERSON_COPY,
  replayHref,
  resolvePickedPerson,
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
});

describe("an empty Recap", () => {
  test("is empty with no data, and not with the demo person's days", () => {
    expect(recapIsEmpty(buildRecap(personalHistory([]), "7d"))).toBe(true);
    expect(recapIsEmpty(buildRecap(recapDemoDays(), "7d"))).toBe(false);
  });

  test("says whose Recap is empty", () => {
    expect(PICKED_PERSON_COPY.recap.emptySubject("Robin")).toStartWith(
      "Robin's Recap is empty",
    );
    expect(PICKED_PERSON_COPY.recap.emptySubject(null)).toStartWith(
      "This person's Recap is empty",
    );
  });
});
