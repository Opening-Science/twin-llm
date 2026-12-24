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
      text: "On 12 late-training days, sleep was 38 minutes shorter than on the other 29. They happen together; that does not show one causes the other.",
      sources: [
        {
          label: "Wearable sleep and training log",
          ref: "record:made-up:sleep-training",
        },
      ],
      at: "2026-11-30",
      window: { start: "2026-10-20", end: "2026-11-29" },
      confidence: { level: "medium", reason: "41 days, 12 of them with late training." },
    },
    {
      id: "sleep-length~hrv",
      from: "sleep-length",
      to: "hrv",
      kind: "measured",
      accepted: true,
      suggestedBy: null,
      text: "Shorter sleep and lower heart rate variability were seen together on 41 nights, more strongly on weekdays.",
      sources: [{ label: "Wearable nightly readings", ref: "record:made-up:sleep-hrv" }],
      at: "2026-11-30",
      window: { start: "2026-10-20", end: "2026-11-29" },
      confidence: { level: "medium", reason: "41 nights from one wearable." },
    },
    {
      id: "daily-steps~resting-heart-rate",
      from: "daily-steps",
      to: "resting-heart-rate",
      kind: "measured",
      accepted: true,
      suggestedBy: null,
      text: "More steps and a lower resting heart rate were seen together over 10 weeks, with 6 days missing.",
      sources: [{ label: "Wearable daily readings", ref: "record:made-up:steps-rhr" }],
      at: "2026-11-30",
      window: { start: "2026-09-21", end: "2026-11-29" },
      confidence: { level: "medium", reason: "10 weeks with 6 days missing." },
    },
    {
      id: "exam-week~sleep-length",
      from: "exam-week",
      to: "sleep-length",
      kind: "person",
      accepted: true,
      suggestedBy: null,
      text: "You added this event, so the map can set those nights apart.",
      sources: [{ label: "Added by you", ref: "person:2026-11-16" }],
      at: "2026-11-16",
      window: { start: "2026-11-16", end: "2026-11-22" },
      confidence: { level: "high", reason: "You said so." },
    },
    {
      id: "sleep-length~morning-glucose",
      from: "sleep-length",
      to: "morning-glucose",
      kind: "measured",
      accepted: false,
      suggestedBy: "ollama:qwen3:8b",
      text: "A model suggested that shorter nights and higher morning glucose are seen together. It stays unused until you accept it.",
      sources: [
        {
          label: "Wearable sleep and glucose readings",
          ref: "record:made-up:sleep-glucose",
        },
      ],
      at: "2026-12-01",
      window: { start: "2026-11-01", end: "2026-11-29" },
      confidence: { level: "low", reason: "Only 9 mornings have a glucose reading." },
    },
    {
      id: "kidneys~creatinine",
      from: "kidneys",
      to: "creatinine",
      kind: "research",
      accepted: true,
      suggestedBy: null,
      text: "Creatinine is a standard blood marker of how well the kidneys filter.",
      sources: [KDIGO_CKD_2024],
      at: "2024-04-01",
      window: null,
      confidence: { level: "high", reason: "A clinical guideline." },
    },
    {
      id: "blood-pressure~kidneys",
      from: "blood-pressure",
      to: "kidneys",
      kind: "research",
      accepted: true,
      suggestedBy: null,
      text: "Guidelines link raised blood pressure with kidney damage.",
      sources: [ESH_HYPERTENSION_2023],
      at: "2023-12-01",
      window: null,
      confidence: { level: "high", reason: "A clinical guideline." },
    },
    {
      id: "blood-pressure~heart",
      from: "blood-pressure",
      to: "heart",
      kind: "research",
      accepted: true,
      suggestedBy: null,
      text: "Guidelines link raised blood pressure with heart disease.",
      sources: [ESH_HYPERTENSION_2023],
      at: "2023-12-01",
      window: null,
      confidence: { level: "high", reason: "A clinical guideline." },
    },
    {
      id: "ldl-cholesterol~heart",
      from: "ldl-cholesterol",
      to: "heart",
      kind: "research",
      accepted: true,
      suggestedBy: null,
      text: "Guidelines link raised LDL cholesterol with heart disease.",
      sources: [ESC_EAS_LIPIDS_2019],
      at: "2019-08-31",
      window: null,
      confidence: { level: "high", reason: "A clinical guideline." },
    },
    {
      id: "scan-march~liver",
      from: "scan-march",
      to: "liver",
      kind: "measured",
      accepted: true,
      suggestedBy: null,
      text: "Liver volume measured from an outline you checked on the March scan. The scan, the outline and the date stay attached.",
      sources: [
        { label: "Scan outline, checked by you", ref: "record:made-up:scan-march-liver" },
      ],
      at: "2026-03-12",
      window: { start: "2026-03-12", end: "2026-03-12" },
      confidence: {
        level: "medium",
        reason: "One scan, so nothing can be said about change yet.",
      },
    },
  ],
};

/** A fresh, checked copy of the made-up person's map. */
export const madeUpPersonMap = (): HealthMap =>
  healthMap.parse(structuredClone(MADE_UP_PERSON));
