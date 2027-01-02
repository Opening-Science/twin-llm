import { formatDate, formatNumber } from "@/infrastructure/format-measure";

/**
 * Copy for "Show me my day" on the Digital Twin page, in one place so
 * `lint:claims` sees it. Every line says what the data is and where it comes
 * from, never what it means for a person.
 */
export const DAY_SIGN_IN = "Sign in to see a synthetic day.";
export const DAY_NOT_FOUND = "No synthetic day for this person.";
export const DAY_FAILED = "Could not load this day.";
export const DAY_BAD_REQUEST = "Pick a day and a glucose profile.";

/** Why a day of a person was not built, one plain sentence each. */
export const DAY_REFUSED = {
  "no-readings": "No heart rate or glucose readings on this day.",
  "too-many": "Too many readings on this day to show.",
  units: "This day can't be shown, because some readings use a different unit.",
} as const;

/** The panel under the twin. */
export const MY_DAY_TITLE = "Show me my day";
export const MY_DAY_NOTE = "Your day of heart rate and blood sugar, step by step.";
/** The intro when the day holds a glucose sensor's readings. */
export const MY_DAY_NOTE_SENSOR =
  "Your day of heart rate, blood sugar and sensor glucose, step by step.";
export const MY_DAY_DAYS_FAILED =
  "Couldn't load this person's days. You can still look at the example day.";
export const MY_DAY_PICK = "Day";
export const MY_DAY_PROFILE = "Glucose limits";
export const MY_DAY_PROFILES = [
  { value: "without_diabetes", label: "Without diabetes" },
  { value: "with_diabetes", label: "With diabetes" },
] as const;
export const MY_DAY_MOCK_OPTION = "Example day (synthetic)";
export const MY_DAY_MOCK_NOTE =
  "An example day with synthetic data, not this person's readings.";
export const MY_DAY_LOADING = "Loading the day…";
export const MY_DAY_NO_PERSON = "No synthetic people are loaded yet.";
export const MY_DAY_BEATS = "Moments of the day";
export const MY_DAY_NO_BEATS = "Nothing to show on this day.";
export const MY_DAY_UTC = "Times are UTC.";
export const MY_DAY_NOT_RECORDED =
  "No activity is recorded for this day, so each reading is just called “Reading”.";

/**
 * Names nobody: the day's `reviewer` is a first name, which says nothing to a
 * visitor, and a role would promise who confirms them.
 */
export const MY_DAY_PLACEHOLDER = "The limits are placeholders until they are confirmed.";

/** Always in sight with a day; the fold beside it says what is awaited. */
export const MY_DAY_THRESHOLDS_LABEL = "These limits are placeholders for now.";
/** The closed fold that holds the longer notes and the keys. */
export const MY_DAY_ABOUT = "How to read this day";

/** One option of the day picker: the day and how many readings it holds. */
export const myDayOption = (day: string, readings: number): string =>
  `${formatDate(day)} · ${readings} ${readings === 1 ? "reading" : "readings"}`;

/**
 * A moment's sentence in this page's own words. Only the page rewords it: the
 * sentence comes from `day-beats.ts`, which a model reads too, as the answer of
 * `show_my_day`, so it stays the same there.
 */
export const momentSentence = (text: string): string =>
  text
    .replace("this beat describes what usually happens", "this is what usually happens")
    .replace("past the threshold", "past the limit");

/** Under a pressed beat: what the twin now shows. */
export const myDayShows = (label: string): string => `The body shows: ${label}.`;
export const MY_DAY_PICK_HINT =
  "Choose a moment to show it on the body. Choose it again to go back.";
/** Before the organ's name where the viewer says what lit it. */
export const DAY_FOCUS_FROM = "From the day: ";

/** "Worth a look": stretches past a threshold, said in words beside the eye icon. */
export const WORTH_A_LOOK = "Worth a look";
export const WORTH_A_LOOK_NOTE = "A moment to look at, not a verdict on the person.";
export const WORTH_A_LOOK_NONE = "Nothing past the limits on this day.";

const windowName = (
  measure: "heart_rate" | "glucose",
  specimen: "blood" | "sensor" | null,
): string =>
  measure === "heart_rate"
    ? "Heart rate"
    : specimen === "sensor"
      ? "Sensor glucose"
      : "Blood glucose";

/** One window: when, which signal, and its furthest value past the threshold, rounded as the beat lines are. */
export const worthALookLine = (
  window: Readonly<{
    from: string;
    to: string;
    measure: "heart_rate" | "glucose";
    specimen: "blood" | "sensor" | null;
    extreme: number;
    unit: string;
  }>,
): string =>
  `${window.from === window.to ? window.from : `${window.from} to ${window.to}`} · ${windowName(
    window.measure,
    window.specimen,
  )} · furthest ${formatNumber(window.extreme, 0)} ${window.unit}`;

/** The button that turns the twin to a window's beat. */
export const worthALookShow = (from: string): string => `Show ${from} on the body`;

/** Why a week or month was not summarised. */
export const PERIOD_REFUSED = {
  "too-many": "Too many readings in this period to summarise.",
  units: "This period can't be summarised, because some readings use a different unit.",
} as const;

/** The week or month card. */
export const PERIOD_TITLE = "Week and month";
export const PERIOD_PICK = "Period";
export const PERIOD_OPTIONS = [
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
] as const;
export const PERIOD_MOCK =
  "The example is a single day. Choose one of the person's days to see the week or month that ends on it.";
export const PERIOD_LOADING = "Loading the period…";

/** Stepping through the day. */
export const STEP_PREVIOUS = "Previous moment";
export const STEP_NEXT = "Next moment";
export const STEP_LABEL = "Step through the day";
export const STEP_KEYS = "On a moment, the arrow keys go to the next or previous one.";

/** Where the step is: "3 of 26, 08:15", or how many there are before one is chosen. */
export const stepStatus = (
  selected: number | null,
  count: number,
  time: string | null,
): string =>
  selected === null || time === null
    ? `${count} ${count === 1 ? "moment" : "moments"}`
    : `${selected + 1} of ${count}, ${time}`;

/** A folded run of steady readings: one line per signal, values as the beat lines round them. */
export const runLine = (
  line: Readonly<{
    name: string;
    from: string;
    to: string;
    low: number;
    high: number;
    unit: string;
  }>,
): string =>
  `${line.from === line.to ? line.from : `${line.from}–${line.to}`} · ${line.name}, ${
    line.low === line.high ? line.low : `${line.low}–${line.high}`
  } ${line.unit}`;
export const runOpen = (count: number): string => `Show ${count} steady readings`;
export const runFold = (count: number): string => `Hide ${count} steady readings`;
