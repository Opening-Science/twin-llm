import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import EXAMPLE from "@/docs/kiosk-day.example.json";
import { kioskDaySchema } from "@/packages/query-tools/kiosk-day";
import { mockKioskDay } from "@/packages/query-tools/mock-kiosk-day";

import {
  DAY_REFUSED,
  MY_DAY_ABOUT,
  MY_DAY_DAYS_FAILED,
  MY_DAY_LOADING,
  MY_DAY_NO_PERSON,
  MY_DAY_MOCK_NOTE,
  MY_DAY_MOCK_OPTION,
  MY_DAY_NOT_RECORDED,
  WORTH_A_LOOK_NONE,
  WORTH_A_LOOK_NOTE,
  MY_DAY_NOTE,
  MY_DAY_NOTE_SENSOR,
  MY_DAY_PICK_HINT,
  MY_DAY_PLACEHOLDER,
  MY_DAY_THRESHOLDS_LABEL,
  momentSentence,
  STEP_KEYS,
} from "./day-copy";
import { beatFocus } from "./beat-focus";
import { MOCK_CHOICE } from "./day-view";
import { MyDayPanel } from "./my-day-panel";
import { type MyDayState } from "./use-my-day";

const DAY = kioskDaySchema.parse(EXAMPLE);
const noop = () => undefined;

const STATE: MyDayState = {
  days: [{ day: "2026-11-16", readings: 26 }],
  choice: "2026-11-16",
  profile: "without_diabetes",
  day: { ...DAY, activity: "not recorded" },
  error: null,
  selected: null,
  focus: null,
  onChoice: noop,
  onProfile: noop,
  onBeat: noop,
  period: {
    period: "week",
    available: true,
    summary: undefined,
    error: null,
    onPeriod: noop,
  },
};

const html = (state: MyDayState) =>
  renderToStaticMarkup(createElement(MyDayPanel, { state }))
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"');

describe("MyDayPanel", () => {
  test("inside a fold that carries the title (a chat card) it adds no second heading", () => {
    const folded = renderToStaticMarkup(
      createElement(MyDayPanel, { state: STATE, titled: false }),
    );
    expect(folded).not.toContain("<h3");
    expect(folded).toContain('aria-label="Show me my day"');
    expect(html(STATE)).toContain("<h3");
  });
  test("draws every beat's line and body as given, in order", () => {
    const out = html(STATE);
    // Each line is found after the one before it, so repeats count and order holds.
    const found = DAY.beats.reduce<number>(
      (from, beat) => (from < 0 ? from : out.indexOf(beat.line, from + 1)),
      0,
    );
    expect(found).toBeGreaterThan(0);
    expect(out).toContain(DAY.beats[0]!.body.text);
  });

  test("keeps the notice, the mock label, the placeholder label and UTC out of the fold", () => {
    const out = html({ ...STATE, choice: MOCK_CHOICE });
    const outside = out.replace(/<details.*?<\/details>/g, "");
    expect(outside).toContain(DAY.notice);
    expect(outside).toContain(MY_DAY_MOCK_NOTE);
    expect(outside).toContain(MY_DAY_THRESHOLDS_LABEL);
    expect(outside).toContain("Times are UTC.");
  });

  test("a day with no beats has no hint on pressing them", () => {
    const out = html({ ...STATE, day: { ...DAY, beats: [], worth_a_look: [] } });
    expect(out).toContain(MY_DAY_ABOUT);
    expect(out).not.toContain(MY_DAY_PICK_HINT);
    expect(out).not.toContain(STEP_KEYS);
  });

  test("a moment's sentence says neither beat nor threshold", () => {
    // Built now, not read from a file: new words in `day-beats.ts` fail here.
    for (const day of [
      mockKioskDay("without_diabetes", "blood"),
      mockKioskDay("without_diabetes", "sensor"),
    ]) {
      // The heart beats, and that word stays.
      const sentences = day.beats.map((beat) => momentSentence(beat.body.text));
      expect(sentences.filter((one) => /this beat|threshold/.test(one))).toEqual([]);
      expect(sentences.join(" ")).toContain("this is what usually happens.");
      expect(sentences.join(" ")).toContain("stays past the limit for a while.");
      expect(html({ ...STATE, day })).not.toMatch(/this beat|past the threshold/);
    }
  });

  test("folds the longer notes and the keys closed, once", () => {
    const out = html(STATE);
    const folds = out.match(/<details.*?<\/details>/g)!;
    expect(folds).toHaveLength(1);
    expect(folds[0]).toStartWith("<details><summary");
    expect(folds[0]).toContain(MY_DAY_ABOUT);
    for (const note of [
      MY_DAY_PLACEHOLDER,
      MY_DAY_NOT_RECORDED,
      MY_DAY_PICK_HINT,
      STEP_KEYS,
    ]) {
      expect(folds[0]).toContain(note);
      expect(out.split(note)).toHaveLength(2);
    }
  });

  test("never puts the reviewer's name on screen", () => {
    const reviewer = "Synthetic Reviewer";
    const out = html({
      ...STATE,
      day: { ...DAY, thresholds: { ...DAY.thresholds, reviewer } },
    });
    expect(out).toContain(MY_DAY_PLACEHOLDER);
    expect(out).not.toContain(reviewer);
  });

  test("offers the person's days and the mock, which is labelled as mock", () => {
    const out = html({ ...STATE, choice: MOCK_CHOICE, day: DAY });
    expect(out).toContain("16 Nov 2026 · 26 readings");
    expect(out).toContain(MY_DAY_MOCK_OPTION);
    expect(out).toContain(MY_DAY_MOCK_NOTE);
    expect(html(STATE)).not.toContain(MY_DAY_MOCK_NOTE);
  });

  test("a narrated beat shows no number", () => {
    const narrated = DAY.beats.find((beat) => beat.source === "narrated");
    expect(narrated?.line).toContain("narrated, not measured");
    expect(narrated?.line).not.toMatch(/\d/);
  });

  test("each beat is a toggle; the pressed one says what the twin shows", () => {
    const index = DAY.beats.findIndex((beat) => beat.event === "Worth a look");
    const focus = beatFocus(DAY.beats[index]!);
    const out = html({ ...STATE, selected: index, focus });
    expect(out.match(/aria-pressed="true" class="twin-beat-button"/g)).toHaveLength(1);
    expect(out.match(/aria-pressed="false" class="twin-beat-button"/g)).toHaveLength(
      DAY.beats.length - 1,
    );
    expect(out).toContain("The body shows: Blood vessels.");
    expect(html(STATE)).not.toContain("The body shows");
  });

  test("marks a window's beat in words, an icon and a shape, never by colour alone", () => {
    const out = html(STATE);
    expect(out.match(/data-worth="true"/g)).toHaveLength(1);
    const beat = out.slice(out.indexOf('data-worth="true"'));
    expect(beat.indexOf("<svg")).toBeLessThan(beat.indexOf("Worth a look"));
  });

  test("lists each window with its line, rule and a way to show its beat", () => {
    const out = html(STATE);
    expect(out).toContain("20:30 · Blood glucose · furthest 175 mg/dL");
    expect(out).toContain(DAY.worth_a_look[0]!.rule);
    expect(out).toContain(WORTH_A_LOOK_NOTE);
    expect(out).toContain("Show 20:30 on the body");
  });

  test("blood and sensor windows at one time each press their own beat", () => {
    const blood = DAY.beats.findIndex((beat) => beat.worth_a_look);
    const sensorBeat = {
      ...DAY.beats[blood]!,
      value: 152,
      specimen: "sensor" as const,
      line: "Sensor glucose up · about 152 mg/dL · derived",
    };
    const beats = [
      ...DAY.beats.slice(0, blood + 1),
      sensorBeat,
      ...DAY.beats.slice(blood + 1),
    ];
    const windows = [
      ...DAY.worth_a_look,
      {
        ...DAY.worth_a_look[0]!,
        specimen: "sensor" as const,
        extreme: 152,
        rule: "Sensor glucose above 140 mg/dL",
      },
    ];
    const out = html({
      ...STATE,
      day: { ...DAY, beats, worth_a_look: windows },
      selected: blood + 1,
    });
    // Only the sensor window's button is pressed, so the two are told apart.
    const buttons =
      out.match(/aria-pressed="(true|false)"[^>]*>Show 20:30 on the body/g) ?? [];
    expect(buttons.map((one) => one.includes('"true"'))).toEqual([false, true]);
  });

  test("says so when nothing is past the thresholds", () => {
    const quiet = {
      ...DAY,
      worth_a_look: [],
      beats: DAY.beats.filter((b) => !b.worth_a_look),
    };
    const out = html({ ...STATE, day: quiet });
    expect(out).toContain(WORTH_A_LOOK_NONE);
    expect(out).not.toContain('data-worth="true"');
  });

  test("the step bar says where the step is, and stops at the ends", () => {
    const count = DAY.beats.length;
    expect(html(STATE)).toContain(`${count} moments`);
    const first = html({ ...STATE, selected: 0 });
    expect(first).toContain(`1 of ${count}, ${DAY.beats[0]!.time}`);
    expect(first).toMatch(/disabled=""[^>]*>Previous moment/);
    const last = html({ ...STATE, selected: count - 1 });
    expect(last).toMatch(/disabled=""[^>]*>Next moment/);
  });

  test("folds a run of steady readings and opens it when a step lands inside", () => {
    const base = DAY.beats.find((beat) => beat.source === "measured")!;
    const reading = (time: string, value: number) => ({
      ...base,
      time,
      event: "Reading",
      measure: "heart_rate" as const,
      direction: "steady" as const,
      value,
      unit: "/min" as const,
      line: `Heart rate steady · about ${value} /min · measured`,
      worth_a_look: false,
    });
    const beats = [reading("06:00", 77), reading("07:00", 74), reading("08:00", 76)];
    const quiet = { ...STATE, day: { ...DAY, beats, worth_a_look: [] } };
    const folded = html(quiet);
    expect(folded).toContain("06:00–08:00 · Heart rate, 74–77 /min");
    expect(folded).toContain("Show 3 steady readings");
    expect(folded).not.toContain("Heart rate steady · about 74 /min");
    // Stepping to the second beat opens the run, so every beat stays reachable.
    const open = html({ ...quiet, selected: 1 });
    expect(open).toContain("Hide 3 steady readings");
    expect(open).toContain("Heart rate steady · about 74 /min");
    expect(open.match(/aria-pressed="true" class="twin-beat-button"/g)).toHaveLength(1);
    expect(open).toContain("2 of 3, 07:00");
  });

  test("shows the route's sentence instead of beats on a refusal", () => {
    const out = html({ ...STATE, day: undefined, error: DAY_REFUSED["no-readings"] });
    expect(out).toContain(DAY_REFUSED["no-readings"]);
    expect(out).not.toContain(DAY.notice);
  });

  test("opens with a plain line, naming no tool", () => {
    expect(MY_DAY_NOTE).toBe("Your day of heart rate and blood sugar, step by step.");
    expect(html(STATE)).toContain(MY_DAY_NOTE);
  });

  test("says when the person's days did not load, rather than offering the mock silently", () => {
    const out = html({ ...STATE, days: null, choice: MOCK_CHOICE, day: DAY });
    expect(out).toContain(MY_DAY_DAYS_FAILED);
    expect(out).toContain(MY_DAY_MOCK_OPTION);
    expect(html(STATE)).not.toContain(MY_DAY_DAYS_FAILED);
  });

  test("names sensor glucose in the intro when the day has it", () => {
    expect(html(STATE)).toContain(MY_DAY_NOTE);
    const beats = DAY.beats.map((beat) =>
      beat.specimen === "blood" ? { ...beat, specimen: "sensor" as const } : beat,
    );
    expect(html({ ...STATE, day: { ...DAY, beats } })).toContain(MY_DAY_NOTE_SENSOR);
  });

  test("says it is loading before the days are in", () => {
    expect(html({ ...STATE, days: undefined, day: undefined })).toContain(MY_DAY_LOADING);
  });

  test("with no demo person it says so, never loads forever or shows a made-up day", () => {
    const out = renderToStaticMarkup(
      createElement(MyDayPanel, {
        state: { ...STATE, days: undefined, day: undefined },
        noPerson: true,
      }),
    );
    expect(out).toContain(MY_DAY_NO_PERSON);
    expect(out).not.toContain(MY_DAY_LOADING);
    expect(out).not.toContain(MY_DAY_MOCK_OPTION);
  });
});
