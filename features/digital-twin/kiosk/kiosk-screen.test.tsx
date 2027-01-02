import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { mockDayReadings } from "@/packages/query-tools/mock-day";
import { mockKioskDay } from "@/packages/query-tools/mock-kiosk-day";
import { mockNight } from "@/packages/query-tools/mock-night";

import { KioskBeatCard } from "./kiosk-beat";
import {
  KIOSK_ATTRACT,
  KIOSK_ATTRACT_NOTE,
  KIOSK_FOOTER,
  KIOSK_NEEDS_WEBGL,
  KIOSK_STRIP_HOURS,
  KIOSK_START,
  KIOSK_SUBTITLE,
  KIOSK_TITLE,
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
const READINGS = mockDayReadings("blood");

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
        createElement(KioskBeatCard, {
          day: DAY,
          index,
          focusLabel,
          night: NIGHT,
          readings: READINGS,
        }),
      ),
    );

  test("a beat in the night is one sleep card: the night's score and stages", () => {
    expect(card(0, "Heart")).toEqual([
      "1 of 18",
      "· The twin shows: Heart.",
      ...KIOSK_STRIP_HOURS,
      "03:00 · Deep sleep",
      "The heart keeps a steady pace.",
      "Deep sleep · score 86",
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
      "Deep sleep · score 86. Heart rate steady · about 52 /min, illustrative, not measured.",
    ]);
  });

  test("a heart-rate beat draws every reading from the night to now, its source as the tag", () => {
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
      "18:00",
      "160",
      "/min",
      "18:45",
      "85",
      "/min",
      "03:00",
      "18:45",
      "Heart rate down · about 85 /min, illustrative, not measured.",
    ]);
  });

  test("a window's beat says worth a look in words, not only by a mark", () => {
    const index = DAY.beats.findIndex((beat) => beat.worth_a_look);
    expect(card(index)).toEqual([
      `${index + 1} of 18`,
      "· The twin shows: Blood vessels.",
      ...KIOSK_STRIP_HOURS,
      "20:30 · Worth a look",
      "Blood sugar stays above the limit for a while: over 140 mg/dL.",
      "Blood glucose up · about 175 mg/dL",
      "worked out from synthetic readings",
      KIOSK_WORTH_A_LOOK_NOTE,
      "19:30",
      "100",
      "mg/dL",
      "20:30",
      "175",
      "mg/dL",
      "03:00",
      "20:30",
      "Blood glucose up · about 175 mg/dL, worked out from synthetic readings.",
    ]);
  });

  test("a narrated beat shows no number", () => {
    const index = DAY.beats.findIndex((beat) => beat.source === "narrated");
    const words = card(index);
    expect(
      words.slice(4 + KIOSK_STRIP_HOURS.length, 6 + KIOSK_STRIP_HOURS.length),
    ).toEqual(["Insulin up", "narrated, not measured"]);
    expect(words).not.toContain("mg/dL");
  });

  test("past the last beat there is nothing to draw", () => {
    expect(card(DAY.beats.length)).toEqual([]);
  });
});
