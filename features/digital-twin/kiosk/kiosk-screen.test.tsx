import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { KIOSK_DAY_NOTICE } from "@/packages/query-tools/kiosk-day";
import { mockKioskDay } from "@/packages/query-tools/mock-kiosk-day";
import { mockNight } from "@/packages/query-tools/mock-night";

import { KioskBeatCard } from "./kiosk-beat";
import {
  KIOSK_ATTRACT,
  KIOSK_ATTRACT_NOTE,
  KIOSK_FOOTER,
  KIOSK_MOCK_NOTE,
  KIOSK_NEEDS_WEBGL,
  KIOSK_STRIP_HOURS,
  KIOSK_START,
  KIOSK_SUBTITLE,
  KIOSK_TITLE,
  KIOSK_UTC,
  KIOSK_WORTH_A_LOOK_NOTE,
} from "./kiosk-copy";
import { KioskScreen } from "./kiosk-screen";

const DAY = mockKioskDay("without_diabetes");

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, "\n")
    .split("\n")
    .map((line) =>
      line
        .replace(/&#x27;/g, "'")
        .replace(/&amp;/g, "&")
        .trim(),
    )
    .filter(Boolean);

const NIGHT = mockNight();

/** No internal notes for a visitor: no reviewer, no "placeholders until". */
const NOTES = [`${KIOSK_DAY_NOTICE} ${KIOSK_MOCK_NOTE} ${KIOSK_UTC}`];

describe("KioskScreen", () => {
  const html = renderToStaticMarkup(createElement(KioskScreen, { day: DAY }));

  test("opens on the attract loop: the call to press, and nothing about the twin's organs", () => {
    expect(text(html)).toEqual([
      KIOSK_TITLE,
      KIOSK_SUBTITLE,
      KIOSK_ATTRACT,
      KIOSK_ATTRACT_NOTE,
      KIOSK_FOOTER,
    ]);
  });

  test("the whole screen is one button, which starts the day", () => {
    expect(html).toContain(
      `<button type="button" class="kiosk-press" aria-label="${KIOSK_START}">`,
    );
  });

  test("says which phase it is in, for the attract styles", () => {
    expect(html).toContain('data-phase="attract"');
  });

  test("says the body is synthetic and not advice", () => {
    expect(KIOSK_FOOTER).toContain("synthetic");
    expect(KIOSK_FOOTER).toContain("not advice");
  });

  test("is dark whatever the machine's theme", () => {
    expect(html).toStartWith('<div class="kiosk dark"');
  });

  test("before hydration shows neither the twin nor the WebGL note", () => {
    expect(html).not.toContain("kiosk-twin");
    expect(html).not.toContain(KIOSK_NEEDS_WEBGL);
  });
});

describe("KioskBeatCard", () => {
  const card = (index: number, focusLabel = "Blood vessels") =>
    text(
      renderToStaticMarkup(
        createElement(KioskBeatCard, { day: DAY, index, focusLabel, night: NIGHT }),
      ),
    );

  test("a beat in the night is one sleep card: the night's score and stages", () => {
    expect(card(0, "Heart")).toEqual([
      "1 of 18",
      "· The twin shows: Heart.",
      ...KIOSK_STRIP_HOURS,
      "03:00 · Deep sleep",
      "The heart keeps a steady pace.",
      "Heart rate steady · about 52 /min",
      "illustrative, not measured",
      "Sleep score",
      "High",
      "Duration: 44/50",
      "Bedtime: 27/30",
      "Interruptions: 15/20",
      "86",
      "Awake",
      "16 min",
      "REM",
      "1 hr 35 min",
      "Core",
      "3 hr 39 min",
      "Deep",
      "1 hr 50 min",
      "23:10",
      "06:30",
      "Heart rate steady · about 52 /min, illustrative, not measured.",
      ...NOTES,
    ]);
  });

  test("a heart-rate beat draws the day so far as range bars, its source as the tag", () => {
    const index = DAY.beats.findIndex((beat) => beat.time === "18:45");
    const html = renderToStaticMarkup(
      createElement(KioskBeatCard, {
        day: DAY,
        index,
        focusLabel: "Heart",
        night: NIGHT,
      }),
    );
    expect(html).toContain('data-provenance="synthetic"');
    expect(text(html)).toEqual([
      "13 of 18",
      "· The twin shows: Heart.",
      ...KIOSK_STRIP_HOURS,
      "18:45 · Recovery",
      "The heart slows as the body settles.",
      "Heart rate down · about 85 /min",
      "illustrative, not measured",
      "MAX 160 /min",
      "MIN 52 /min",
      "00:00",
      "24:00",
      "Heart rate down · about 85 /min, illustrative, not measured.",
      ...NOTES,
    ]);
  });

  test("a window's beat says worth a look in words, not only by a mark", () => {
    const index = DAY.beats.findIndex((beat) => beat.worth_a_look);
    expect(card(index)).toEqual([
      `${index + 1} of 18`,
      "· The twin shows: Blood vessels.",
      ...KIOSK_STRIP_HOURS,
      "20:30 · Worth a look",
      "Blood sugar stays past the threshold for a while. Blood glucose above 140 mg/dL (placeholder, without diabetes).",
      "Blood glucose up · about 175 mg/dL",
      "derived",
      KIOSK_WORTH_A_LOOK_NOTE,
      "MAX 175 mg/dL",
      "MIN 92 mg/dL",
      "00:00",
      "24:00",
      "Blood glucose up · about 175 mg/dL, derived.",
      ...NOTES,
    ]);
  });

  test("a narrated beat shows no number", () => {
    const index = DAY.beats.findIndex((beat) => beat.source === "narrated");
    const words = card(index);
    expect(
      words.slice(4 + KIOSK_STRIP_HOURS.length, 6 + KIOSK_STRIP_HOURS.length),
    ).toEqual(["Insulin up", "narrated, not measured"]);
    expect(words.some((word) => /^M(AX|IN) /.test(word))).toBe(false);
  });

  test("past the last beat there is nothing to draw", () => {
    expect(card(DAY.beats.length)).toEqual([]);
  });
});
