import { healthMap, type HealthMap } from "./shape";

/**
 * One made-up person's map, with the Daily life and Body views from the design
 * page (~/Developer/scratch/twin-graph-design). The person and every value are
 * made up; `record:made-up:` refs point at nothing real. The research links
 * cite published guidelines.
 */

const LOINC = "http://loinc.org";
const SNOMED = "http://snomed.info/sct";

const KDIGO_CKD_2024 = {
  label: "KDIGO 2024 Clinical Practice Guideline for chronic kidney disease",
  ref: "https://doi.org/10.1016/j.kint.2023.10.018",
};
const ESH_HYPERTENSION_2023 = {
  label: "2023 ESH Guidelines for the management of arterial hypertension",
  ref: "https://doi.org/10.1097/HJH.0000000000003480",
};
const ESC_EAS_LIPIDS_2019 = {
  label: "2019 ESC/EAS Guidelines for the management of dyslipidaemias",
  ref: "https://doi.org/10.1093/eurheartj/ehz455",
};

const MADE_UP_PERSON: HealthMap = {
  dots: [
    // Daily life
    {
      id: "late-training",
      label: "Late training",
      alsoCalled: [
        "training",
        "workout",
        "working out",
        "exercise",
        "gym",
        "evening training",
      ],
      views: ["daily"],
      codes: [],
      organ: null,
    },
    {
      id: "exam-week",
      label: "Exam week",
      alsoCalled: ["exams", "exam"],
      views: ["daily"],
      codes: [],
      organ: null,
      addedByPerson: {
        at: "2026-11-16",
        window: { start: "2026-11-16", end: "2026-11-22" },
      },
    },
    {
      id: "sleep-length",
      label: "Sleep length",
      views: ["daily", "genes"],
      codes: [{ system: LOINC, code: "93832-4" }],
      organ: null,
    },
    {
      id: "hrv",
      label: "Heart rate variability",
      views: ["daily"],
      codes: [{ system: LOINC, code: "80404-7" }],
      organ: "heart",
    },
    {
      id: "resting-heart-rate",
      label: "Resting heart rate",
      views: ["daily"],
      codes: [{ system: LOINC, code: "40443-4" }],
      organ: "heart",
    },
    {
      id: "daily-steps",
      label: "Daily steps",
      views: ["daily"],
      codes: [{ system: LOINC, code: "55423-8" }],
      organ: null,
    },
    {
      id: "morning-glucose",
      label: "Morning glucose",
      views: ["daily"],
      codes: [{ system: LOINC, code: "1558-6" }],
      organ: "pancreas",
    },
    // Body
    {
      id: "kidneys",
      label: "Kidneys",
      views: ["body"],
      codes: [{ system: SNOMED, code: "64033007" }],
      organ: "kidney",
    },
    {
      id: "creatinine",
      label: "Creatinine",
      views: ["body"],
      codes: [{ system: LOINC, code: "2160-0" }],
      organ: "kidney",
    },
    {
      id: "blood-pressure",
      label: "Blood pressure",
      views: ["body", "daily"],
      codes: [{ system: LOINC, code: "8480-6" }],
      organ: "bloodvasculature",
    },
    {
      id: "heart",
      label: "Heart",
      views: ["body"],
      codes: [{ system: SNOMED, code: "80891009" }],
      organ: "heart",
    },
    {
      id: "ldl-cholesterol",
      label: "LDL cholesterol",
      views: ["body"],
      codes: [{ system: LOINC, code: "13457-7" }],
      organ: "heart",
    },
    {
      id: "liver",
      label: "Liver",
      views: ["body"],
      codes: [{ system: SNOMED, code: "10200004" }],
      organ: "liver",
    },
    {
      id: "scan-march",
      label: "Scan, March",
      alsoCalled: ["scan", "CT", "imaging"],
      views: ["body"],
      codes: [],
      organ: null,
    },
  ],
  links: [
    {
      id: "late-training~sleep-length",
      from: "late-training",
      to: "sleep-length",
      kind: "measured",
      accepted: true,
      suggestedBy: null,
      text: "After late training, sleep was shorter.",
      size: "38 minutes shorter (12 days against 29)",
      sources: [
        {
          label: "Wearable sleep and training log",
          ref: "record:made-up:sleep-training",
        },
      ],
      at: "2026-11-30",
      window: { start: "2026-10-20", end: "2026-11-29" },
      confidence: { level: "medium", reason: "41 days, 12 of them with late training." },
      next: {
        text: "A week of earlier training would be a fair test of whether the gap holds.",
        sources: [],
        openQuestion: true,
      },
    },
    {
      id: "sleep-length~hrv",
      from: "sleep-length",
      to: "hrv",
      kind: "measured",
      accepted: true,
      suggestedBy: null,
      text: "On nights under 6½ hours, heart rate variability was lower, more so on weekdays.",
      size: "9 ms lower (median 41 against 50 ms, over 41 nights)",
      sources: [{ label: "Wearable nightly readings", ref: "record:made-up:sleep-hrv" }],
      at: "2026-11-30",
      window: { start: "2026-10-20", end: "2026-11-29" },
      confidence: { level: "medium", reason: "41 nights from one wearable." },
      next: {
        text: "Check whether the short nights fall mostly in exam week.",
        sources: [],
        openQuestion: true,
      },
    },
    {
      id: "daily-steps~resting-heart-rate",
      from: "daily-steps",
      to: "resting-heart-rate",
      kind: "measured",
      accepted: true,
      suggestedBy: null,
      text: "After days over 8,000 steps, the next morning's resting heart rate was lower.",
      size: "3 beats per minute lower (56 against 59)",
      sources: [{ label: "Wearable daily readings", ref: "record:made-up:steps-rhr" }],
      at: "2026-11-30",
      window: { start: "2026-09-21", end: "2026-11-29" },
      confidence: { level: "medium", reason: "10 weeks with 6 days missing." },
      next: {
        text: "See whether the gap is still there over a longer stretch, such as three months.",
        sources: [],
        openQuestion: true,
      },
    },
    {
      id: "exam-week~sleep-length",
      from: "exam-week",
      to: "sleep-length",
      kind: "measured",
      accepted: true,
      suggestedBy: null,
      text: "During exam week, sleep was shorter than in the four weeks before.",
      size: "52 minutes shorter (7 nights against 28)",
      sources: [
        { label: "Wearable sleep readings", ref: "record:made-up:sleep-exam-week" },
      ],
      at: "2026-11-23",
      window: { start: "2026-10-19", end: "2026-11-22" },
      confidence: { level: "medium", reason: "7 exam nights against 28 nights before." },
      next: {
        text: "Compare the week after exams to see whether sleep came back.",
        sources: [],
        openQuestion: true,
      },
    },
    {
      id: "sleep-length~morning-glucose",
      from: "sleep-length",
      to: "morning-glucose",
      kind: "measured",
      accepted: false,
      suggestedBy: "ollama:qwen3:8b",
      text: "A model suggested that morning glucose was higher after short nights. It stays unused until you accept it.",
      size: "0.4 mmol/L higher (5.6 against 5.2, on 9 mornings)",
      sources: [
        {
          label: "Wearable sleep and glucose readings",
          ref: "record:made-up:sleep-glucose",
        },
      ],
      at: "2026-12-01",
      window: { start: "2026-11-01", end: "2026-11-29" },
      confidence: { level: "low", reason: "Only 9 mornings have a glucose reading." },
      next: {
        text: "More morning readings would show whether this holds; 9 are too few.",
        sources: [],
        openQuestion: true,
      },
    },
    {
      id: "kidneys~creatinine",
      from: "kidneys",
      to: "creatinine",
      kind: "research",
      accepted: true,
      suggestedBy: null,
      text: "Blood creatinine is used to estimate how well the kidneys filter (eGFR); a rising creatinine can mean filtering has fallen.",
      size: null,
      sources: [KDIGO_CKD_2024],
      at: "2024-04-01",
      window: null,
      confidence: { level: "high", reason: "A clinical guideline." },
      next: {
        text: "Ask for the eGFR result next to creatinine, since the guideline reads them together.",
        sources: [KDIGO_CKD_2024],
        openQuestion: false,
      },
    },
    {
      id: "blood-pressure~kidneys",
      from: "blood-pressure",
      to: "kidneys",
      kind: "research",
      accepted: true,
      suggestedBy: null,
      text: "Guidelines count blood pressure that stays at or above 140/90 as a risk to the kidneys over years.",
      size: "at or above 140/90 mmHg",
      sources: [ESH_HYPERTENSION_2023],
      at: "2023-12-01",
      window: null,
      confidence: { level: "high", reason: "A clinical guideline." },
      next: {
        text: "Home readings over a week give a fairer average than a single clinic reading.",
        sources: [ESH_HYPERTENSION_2023],
        openQuestion: false,
      },
    },
    {
      id: "blood-pressure~heart",
      from: "blood-pressure",
      to: "heart",
      kind: "research",
      accepted: true,
      suggestedBy: null,
      text: "Guidelines count blood pressure that stays at or above 140/90 as raising the risk of heart disease, more so the higher it is.",
      size: "at or above 140/90 mmHg",
      sources: [ESH_HYPERTENSION_2023],
      at: "2023-12-01",
      window: null,
      confidence: { level: "high", reason: "A clinical guideline." },
      next: null,
    },
    {
      id: "ldl-cholesterol~heart",
      from: "ldl-cholesterol",
      to: "heart",
      kind: "research",
      accepted: true,
      suggestedBy: null,
      text: "In the trials this guideline draws on, each 1 mmol/L lower LDL cholesterol went with fewer major heart events.",
      size: "about a fifth fewer events per 1 mmol/L lower",
      sources: [ESC_EAS_LIPIDS_2019],
      at: "2019-08-31",
      window: null,
      confidence: { level: "high", reason: "A clinical guideline." },
      next: null,
    },
    {
      id: "scan-march~liver",
      from: "scan-march",
      to: "liver",
      kind: "measured",
      accepted: true,
      suggestedBy: null,
      text: "The March scan measured the liver from an outline you checked. With one scan, no change can be seen yet.",
      size: "1,721 ml on 12 March",
      sources: [
        { label: "Scan outline, checked by you", ref: "record:made-up:scan-march-liver" },
      ],
      at: "2026-03-12",
      window: { start: "2026-03-12", end: "2026-03-12" },
      confidence: { level: "medium", reason: "One scan only." },
      next: {
        text: "A second scan would be needed to see any change in size.",
        sources: [],
        openQuestion: true,
      },
    },
  ],
};

/** A fresh, checked copy of the made-up person's map. */
export const madeUpPersonMap = (): HealthMap =>
  healthMap.parse(structuredClone(MADE_UP_PERSON));
