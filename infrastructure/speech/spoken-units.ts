import type { SpeechLanguage } from "./contract";

/**
 * Numbers and units as a voice should say them (#616). A speech engine reads
 * "58 bpm" letter by letter and "118/76" as a fraction, so after a number a
 * unit becomes words, a range becomes "to" ("bis"), a blood pressure becomes
 * "over" ("zu"), an English clock time becomes "3 AM", and German gets a
 * decimal comma (not in a date or clock time). Only a unit right after a number is touched, so words in the text
 * stay as they are. Pure.
 */

type Words = Readonly<{ en: string; de: string }>;

/**
 * `one` is the singular, for exactly 1, where it differs. `afterDative` is the
 * German plural after "bei", "mit" or "von", where it differs.
 */
type Unit = Readonly<{
  pattern: string;
  many: Words;
  one?: Words;
  afterDative?: string;
}>;

/** Longest first, so "mmol/L" is matched before "mm" could be. */
const UNITS: readonly Unit[] = [
  {
    pattern: "mmol\\/[lL]",
    many: { en: "millimoles per litre", de: "Millimol pro Liter" },
    one: { en: "millimole per litre", de: "Millimol pro Liter" },
  },
  {
    pattern: "mg\\/d[lL]",
    many: { en: "milligrams per decilitre", de: "Milligramm pro Deziliter" },
    one: { en: "milligram per decilitre", de: "Milligramm pro Deziliter" },
  },
  {
    pattern: "mmHg",
    many: { en: "millimetres of mercury", de: "Millimeter Quecksilbersäule" },
    one: { en: "millimetre of mercury", de: "Millimeter Quecksilbersäule" },
  },
  {
    pattern: "kcal",
    many: { en: "kilocalories", de: "Kilokalorien" },
    one: { en: "kilocalorie", de: "Kilokalorie" },
  },
  {
    pattern: "bpm",
    many: { en: "beats per minute", de: "Schläge pro Minute" },
    one: { en: "beat per minute", de: "Schlag pro Minute" },
    afterDative: "Schlägen pro Minute",
  },
  {
    pattern: "°C",
    many: { en: "degrees Celsius", de: "Grad Celsius" },
    one: { en: "degree Celsius", de: "Grad Celsius" },
  },
  {
    pattern: "kg",
    many: { en: "kilograms", de: "Kilogramm" },
    one: { en: "kilogram", de: "Kilogramm" },
  },
  {
    pattern: "km",
    many: { en: "kilometres", de: "Kilometer" },
    one: { en: "kilometre", de: "Kilometer" },
  },
  {
    pattern: "cm",
    many: { en: "centimetres", de: "Zentimeter" },
    one: { en: "centimetre", de: "Zentimeter" },
  },
  {
    pattern: "ms",
    many: { en: "milliseconds", de: "Millisekunden" },
    one: { en: "millisecond", de: "Millisekunde" },
  },
  {
    pattern: "min",
    many: { en: "minutes", de: "Minuten" },
    one: { en: "minute", de: "Minute" },
  },
  {
    pattern: "h",
    many: { en: "hours", de: "Stunden" },
    one: { en: "hour", de: "Stunde" },
  },
  { pattern: "%", many: { en: "per cent", de: "Prozent" } },
];

const NUMBER = "\\d+(?:[.,]\\d+)?";

/** What may stand between "bei" and its number: "bei rund 58", "mit mehr als 100". */
const BEFORE_NUMBER = [
  "nur|etwa|rund|ungefähr|circa|ca\\.|knapp|fast|gut|durchschnittlich|maximal|höchstens|mindestens",
  "über|unter|bis\\szu|(?:weniger|mehr)\\sals|im\\s(?:Schnitt|Durchschnitt|Mittel)",
].join("|");

/**
 * What asks for the German dative before a number: "bei 58", "mit rund 58",
 * "zwischen 58 und 64", "zwischen 58 bpm und 64". "über", "unter" and "bis zu"
 * count only after such a word ("bei über 90"): alone they, like "auf", leave
 * "Schläge" as it is.
 */
const DATIVE_BEFORE = new RegExp(
  `(?<![\\p{L}])(?:bei|mit|von|zwischen|gegenüber|(?<!bis\\s)zu)\\s(?:(?:${BEFORE_NUMBER})\\s){0,2}(?:${NUMBER}(?:\\s?bpm)?\\s(?:bis|und|oder)\\s)?$`,
  "iu",
);

const withUnits = (text: string, language: SpeechLanguage): string =>
  UNITS.reduce(
    (spoken, unit) =>
      spoken.replace(
        // A unit that ends in a letter must end the word; "%" and "°C" need no boundary.
        new RegExp(
          `(${NUMBER})\\s?${unit.pattern}${/[A-Za-z]$/.test(unit.pattern) ? "(?![A-Za-z])" : ""}`,
          "g",
        ),
        (_match, number: string, at: number, all: string) => {
          if (number === "1") return `1 ${(unit.one ?? unit.many)[language]}`;
          const isDative =
            language === "de" &&
            unit.afterDative !== undefined &&
            DATIVE_BEFORE.test(all.slice(0, at));
          return `${number} ${isDative ? unit.afterDative : unit.many[language]}`;
        },
      ),
    text,
  );

/** A number with dots in it: "5.4", "7.30", "18.11.2026". */
const DOTTED = /(?<![\d.,])\d+(?:\.\d+)+(?!\d)/g;
/** A clock time: "um 7.30", "7.30 Uhr", "7.30 bis 8.15 Uhr". */
const CLOCK = /^\d{1,2}\.[0-5]\d$/;
const CLOCK_BEFORE = /\b(?:um|gegen|ab)\s$/i;
const CLOCK_AFTER = /^(?:\s?(?:bis|[–-])\s?\d{1,2}\.[0-5]\d)?\s?Uhr\b/;

/**
 * German reads a decimal point as "Punkt"; the comma is what it expects. A
 * date (18.11.2026) and a clock time keep their dots.
 */
const decimalCommas = (text: string): string =>
  text.replace(DOTTED, (number: string, at: number) => {
    if (number.split(".").length > 2) return number;
    const clock =
      CLOCK.test(number) &&
      (CLOCK_BEFORE.test(text.slice(0, at)) ||
        CLOCK_AFTER.test(text.slice(at + number.length)));
    return clock ? number : number.replace(".", ",");
  });

/**
 * What makes "03:00" a clock time: "at 03:00 and 12:30", "until 06:05". Not
 * "around", "between" or "from ... to": lengths are written that way too.
 */
const CLOCK_CUE =
  /\b(?:at|since|until|till|before)\s(?:(?:about|around)\s)?(?:\d{2}:\d{2}(?:\s?[ap]\.?m\b\.?)?(?:\s(?:and|or)\s|,\s(?:(?:then|and|or)\s)?))*$/i;
/** Words that make it a length instead: "sleep stayed at 07:10", but not "beats per minute". */
const LENGTH_WORD =
  /\b(?:sleep|time asleep|rem|deep|light|awake|naps?|rest|in bed|(?:a|per|each|every) (?:night|day)|duration|length|long|longer|shorter|totals?|averag\w*|mean|median|lasted|stayed|hours?|(?<!per )minutes?)\b/i;

/** The sentence, or the line, that holds the character at `at`. */
const sentenceAt = (text: string, at: number): string =>
  `${
    text
      .slice(0, at)
      .split(/[.!?]\s|\n/)
      .at(-1) ?? ""
  }${text.slice(at).split(/[.!?]\s|\n/)[0] ?? ""}`;

/** "03:00" or "22:45", not a length ("07:30 h"), a time with seconds or part of a timestamp. */
const CLOCK_24 =
  /(?<![\w:.,+-])([01]\d|2[0-3]):([0-5]\d)(?![\w:]|[.,]\d|\s?(?:h|hours?|min|minutes?)\b)(?:\s?([ap])\.?m\b)?/gi;

/**
 * English voices read "03:00" digit by digit; "3 AM" is what they expect. Only
 * where the sentence shows a clock time: digits are clumsy, but "Deep sleep:
 * 01:12" said as "1:12 AM" would be wrong.
 */
const clockWords = (text: string): string =>
  text.replace(
    CLOCK_24,
    (
      match: string,
      hours: string,
      minutes: string,
      half: string | undefined,
      at: number,
    ) => {
      const isClock =
        half !== undefined ||
        (CLOCK_CUE.test(text.slice(0, at)) && !LENGTH_WORD.test(sentenceAt(text, at)));
      if (!isClock) return match;
      const hour = Number(hours);
      if (half === undefined && minutes === "00" && hour % 12 === 0) {
        return hour === 0 ? "midnight" : "noon";
      }
      const said =
        minutes === "00" ? `${hour % 12 || 12}` : `${hour % 12 || 12}:${minutes}`;
      const part =
        half === undefined ? (hour < 12 ? "AM" : "PM") : `${half.toUpperCase()}M`;
      return `${said} ${part}`;
    },
  );

export const spokenUnits = (text: string, language: SpeechLanguage): string => {
  const over = language === "de" ? "zu" : "over";
  const to = language === "de" ? "bis" : "to";
  const shaped = text
    // 118/76 before a pressure unit: a blood pressure.
    .replace(/\b(\d{2,3})\/(\d{2,3})(?=\s?mmHg\b)/g, `$1 ${over} $2`)
    // 58–64 or 58-64 between short numbers: a range. A date (2026-11-18) is left.
    .replace(
      /(?<![\d.,-])(\d{1,3}(?:[.,]\d+)?)\s?[–-]\s?(\d{1,3}(?:[.,]\d+)?)(?![\d-])/g,
      `$1 ${to} $2`,
    );
  const units = withUnits(shaped, language);
  return language === "de" ? decimalCommas(units) : clockWords(units);
};
