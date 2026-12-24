import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";

import {
  DEMO_PERSON_A,
  DEMO_TEN_DAYS,
  demoReplayDays,
} from "@/packages/query-tools/replay/demo-days";
import { dayCards } from "@/packages/query-tools/replay/sleep-cards";

import { RecapCardBody } from "./recap-cards";
import { firstName, OWN_RECAP, type RecapViewer } from "./recap-copy";
import { RecapCopyProvider } from "./recap-copy-context";
import { recapDemoDays } from "./recap-demo";
import { buildRecap, type RecapCardKind, type RecapPeriod, savedOf } from "./recap-model";
import { posterFor } from "./recap-poster";
import { demoWalkRoute } from "./recap-route";
import { shareFileName } from "./recap-save";
import { RecapTwin } from "./recap-twin";

/** A made-up subject: never a real person's name. */
const ALEX: RecapViewer = { kind: "subject", name: "Alex" };

const night = dayCards(demoReplayDays(DEMO_PERSON_A), DEMO_TEN_DAYS.at(-1)!);
const lastNight = { stages: night.stages, score: night.score };

const recapOf = (period: RecapPeriod, viewer: RecapViewer) =>
  buildRecap(
    recapDemoDays(),
    period,
    lastNight,
    (day) =>
      day.walkKm === null || day.walkMinutes === null
        ? null
        : demoWalkRoute(day.walkKm, day.walkMinutes),
    undefined,
    viewer,
  );

/** Every card of a short and a long period, so each kind is met at least once. */
const cardsOf = (viewer: RecapViewer) => [
  ...recapOf("1d", viewer).cards,
  ...recapOf("6m", viewer).cards,
];

const draw = (card: ReturnType<typeof cardsOf>[number], viewer: RecapViewer) =>
  renderToStaticMarkup(
    <RecapCopyProvider viewer={viewer}>
      <RecapCardBody
        card={card}
        period="6m"
        live={false}
        reduced
        periodHref={(one) => `/digital-twin/recap?period=${one}`}
      />
    </RecapCopyProvider>,
  ).replaceAll("&#x27;", "'");

/** Words that address the person the recap is about. */
const SECOND_PERSON = /\b(you|your)\b/i;
/** Words for the person using the app, the same on every recap. */
const FOR_THE_READER = /\b(Your guess|Tap your guess)\b/g;
const aboutYou = (text: string) => SECOND_PERSON.test(text.replace(FOR_THE_READER, ""));

/** The cards whose words are about the person; the rest say the same on every recap. */
const PERSONAL: readonly RecapCardKind[] = [
  "intro",
  "headline",
  "guess",
  "sleep",
  "heart",
  "activity",
  "trail",
  "pace",
  "rhythm",
  "movers",
  "share",
];

describe("Twin Recap's words follow whose recap it is", () => {
  const own = cardsOf(OWN_RECAP);
  const theirs = cardsOf(ALEX);

  test("both periods together meet every card kind", () => {
    expect(new Set(theirs.map((card) => card.kind))).toEqual(
      new Set([...PERSONAL, "receipts", "steps"]),
    );
  });

  test("your own recap says you on every personal card, and never a name", () => {
    for (const card of own) {
      const html = draw(card, OWN_RECAP);
      if (PERSONAL.includes(card.kind))
        expect([card.kind, aboutYou(html)]).toEqual([card.kind, true]);
      expect(html).not.toContain("Alex");
    }
  });

  test("a subject's recap names them on every personal card, and never says you", () => {
    for (const card of theirs) {
      const html = draw(card, ALEX);
      expect([card.kind, aboutYou(html)]).toEqual([card.kind, false]);
      if (PERSONAL.includes(card.kind))
        expect([card.kind, html.includes("Alex")]).toEqual([card.kind, true]);
    }
  });

  test("titles, the header and the closing card use the name", () => {
    const share = theirs.find((card) => card.kind === "share")!;
    expect(share.title).toBe("Alex's recap");
    expect(draw(share, ALEX)).toContain("Alex's twin, these days.");
    expect(theirs.find((card) => card.kind === "trail")!.title).toBe("Where Alex moved");
    expect(theirs.find((card) => card.kind === "rhythm")!.title).toBe("Alex's rhythm");
    const sleep = theirs.find((card) => card.kind === "sleep")!;
    expect(sleep.kind === "sleep" && sleep.sentence).toStartWith("Alex slept");
    const own = cardsOf(OWN_RECAP).find((card) => card.kind === "share")!;
    expect(own.title).toBe("Your recap");
    expect(draw(own, OWN_RECAP)).toContain("Your twin, these days.");
  });

  test("the twin's label names whose twin it is", () => {
    const label = (viewer: RecapViewer) =>
      renderToStaticMarkup(
        <RecapCopyProvider viewer={viewer}>
          <RecapTwin live={false} reduced view="body" />
        </RecapCopyProvider>,
      ).replaceAll("&#x27;", "'");
    expect(label(ALEX)).toContain('aria-label="Alex\'s twin"');
    expect(label(OWN_RECAP)).toContain('aria-label="Your twin"');
  });

  test("what a subject's card saves, copies and names its file after has no name in it", () => {
    for (const card of theirs) {
      const saved = savedOf(card);
      const words = [saved.share.kicker, saved.share.big, saved.share.line, saved.title];
      expect([card.kind, words.join(" | ")]).not.toEqual([
        card.kind,
        expect.stringContaining("Alex"),
      ]);
      expect([card.kind, aboutYou(words.join(" "))]).toEqual([card.kind, false]);
      expect(shareFileName(saved.title, "6m")).not.toContain("alex");
    }
    const share = theirs.find((card) => card.kind === "share")!;
    const poster = posterFor(share, false, () => "#000")!;
    expect(JSON.stringify(poster)).not.toContain("Alex");
    expect(savedOf(share).title).toBe("Their recap");
    const sleep = theirs.find((card) => card.kind === "sleep")!;
    expect(savedOf(sleep).share.line).toStartWith("They slept");
  });

  test("your own cards save what they show", () => {
    for (const card of own) {
      expect(card.saved).toBeUndefined();
      expect(savedOf(card)).toEqual({ share: card.share, title: card.title });
    }
  });

  test("a subject whose name cannot be read is they on screen too", () => {
    const unnamed = cardsOf({ kind: "subject", name: null });
    for (const card of unnamed) {
      expect(card.saved).toBeUndefined();
      expect(aboutYou(draw(card, { kind: "subject", name: null }))).toBe(false);
    }
    expect(unnamed.find((card) => card.kind === "share")!.title).toBe("Their recap");
  });

  test("a first name is the label's first word", () => {
    expect(firstName("Alex Example")).toBe("Alex");
    expect(firstName("  Sam ")).toBe("Sam");
    expect(firstName("")).toBeNull();
    expect(firstName(null)).toBeNull();
  });
});
