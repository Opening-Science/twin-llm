/**
 * Words on the Data page, in one place so the claim lint and a reviewer can
 * read them together. Plain language: the page is for people who did not
 * build the warehouse, so it names no command, env variable or internal word
 * (#480); "whoever runs TwinLLM here" says who can fill an empty part.
 */

export const DATA_TITLE = "Synthetic cohort";

/** Shown beside the title on every Data screen, in any DATA_MODE. */
export const SYNTHETIC_DATA_LABEL = "Synthetic data";

export const DATA_LEDE =
  "The synthetic people TwinLLM is tested and trained on: what is stored about them, and the training conversations made from it.";

export const INTRO_TITLE = "What am I looking at?";

export const INTRO_PARAGRAPHS = [
  "These are synthetic people. Synthea is a simulator: it invents residents and lives out their health records year by year, from check-ups and lab tests to hospital stays, using published statistics so the population looks realistic. No real person is in here.",
  "TwinLLM's chat tools, the evaluation and the training conversations all read these rows. Only numbers with a unit are charted here.",
] as const;

export const TERMS: readonly (readonly [string, string])[] = [
  ["Subject", "One synthetic person, known only by an opaque id. No name, no address."],
  [
    "Observation",
    "One measurement at one time: a blood pressure, a weight, a lab value. Text answers, such as survey items, are counted apart.",
  ],
  [
    "Code",
    "What was measured. Clinical rows use LOINC, the international code, for example 29463-7 for body weight; the chat tools ask for data by these codes. Some synthetic device rows keep the device's own code instead, such as body.height from a scan or af-burden from the wearable simulator, and are labelled Code, not LOINC.",
  ],
  [
    "Unit",
    "The UCUM unit the value was stored in, such as kg or mg/dL. Values in different units are never mixed or converted.",
  ],
  [
    "Cohort",
    "One generated batch of subjects, named by Synthea version and seed. The same seed gives the same people.",
  ],
];

export const NOT_STORED_NOTE =
  "For each synthetic person TwinLLM keeps sex, birth year and, for people who died, the year of death: years only, never a full date. Nothing else about them is stored.";

export const SEX_AGE_TITLE = "Sex and age";

/** How the ages in the split are taken; the years are filled in on the page. */
export const sexAgeNote = (referenceYear: number | null, deceased: number): string =>
  [
    referenceYear === null
      ? "Age from the birth year."
      : `Age reached in ${referenceYear}, the year of the cohort's latest reading, from the birth year only, so it can be one year more than on a given day.`,
    deceased > 0
      ? "People who died are counted at the age reached in the year of death."
      : "",
    "Bands are 10 years wide.",
  ]
    .filter((part) => part !== "")
    .join(" ");

export const SEX_AGE_MISSING =
  "Sex and birth year are not stored for this cohort yet: it was loaded before they were kept. Whoever runs TwinLLM here can load it again to fill them in, without changing any observation.";

/** What each allowlisted cohort is for (docs/training-data.md). */
export const COHORT_ROLES: Readonly<Record<string, string>> = {
  "open-twin-synthea-trimmed-3": "Three trimmed open-twin fixtures, used by tests.",
  "synthea-v4-seed42":
    "Evaluation cohort: the evaluation question set reads it. Never train on it.",
  "synthea-v4-seed4242": "Training cohort.",
  "synthea-v4-seed9001": "Held-out cohort, for testing a trained model.",
  "synthea-v4-seed42-10k":
    "Reference cohort of 10,000 people from the cohort-synthea-v4-seed42-10k release.",
  "synthea-v4-s7":
    "Supplementary evaluation cohort for the rhythm and heart-brain items (S7b): 17 people aged 65 to 90. Never train on it.",
  "synthea-v4-1m-af":
    "Evaluation cohort for the cohort event rate items (hb): every person with atrial fibrillation in the 1M batches. Never train on it.",
  "synthea-v4-seed2412":
    "Demo cohort the Mac app opens with: 50 people aged 30 to 80, with synthetic wearables and body scans. Not for evaluation or training.",
  "synthea-v4-seed7301":
    "Evaluation cohort for benchmark B2: 60 people aged 40 to 75. Never train on it.",
};

export const EVAL_COHORT_ID = "synthea-v4-seed42";

export const BLOCKED_COPY = {
  "sign-in": "Sign in to explore the synthetic cohorts.",
  "not-found": "That cohort or subject is not in the synthetic scope of this server.",
  failed: "Could not read the synthetic cohort just now. Reload the page to try again.",
  "too-large":
    "This subject has more numeric observations than one page reads, so nothing is shown rather than a cut record.",
} as const;

export const NO_COHORT_TITLE = "No synthetic cohort loaded on this machine";
export const NO_COHORT_BODY =
  "No synthetic people are loaded here yet, so there is nothing to show. Whoever runs TwinLLM here can load them: the 30-person evaluation cohort comes out the same on every machine.";

export const NO_TRAINING_SETS_BODY =
  "Whoever runs TwinLLM here can write a small sample set: 12 people of the synthetic evaluation cohort, every number read by the real query tools. It is for looking at, never for training, and it needs the evaluation cohort to be loaded.";

export const TRAINING_FAILED =
  "Could not read the training files just now. Reload to try again.";
