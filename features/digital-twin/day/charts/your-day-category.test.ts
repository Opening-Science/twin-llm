import { expect, test } from "bun:test";

import { CATEGORY_TOKEN } from "@/infrastructure/charts/category-token";
import { MEASURES } from "@/packages/personal-data/wearable-measure-codes";

import { readingCategory, yourDayCategory } from "./your-day-category";
import { type YourDayChartId } from "./your-day-charts";

const chart = (id: YourDayChartId, label = "A reading") => ({ id, label });

test("Your Day's charts take the replay's colours: heart red, steps amber, glucose ochre", () => {
  const token = (id: YourDayChartId, label?: string) =>
    CATEGORY_TOKEN[yourDayCategory(chart(id, label))];
  expect(token("heart_rate")).toBe("area-heart");
  expect(token("resting_heart_rate")).toBe("area-heart");
  expect(token("hrv_rmssd")).toBe("area-heart");
  expect(token("steps")).toBe("area-activity");
  expect(token("sleep")).toBe("area-sleep");
  expect(token("glucose")).toBe("chart-2");
  expect(token("blood_glucose")).toBe("chart-2");
  // LDL is teal, as its particles on the body; only glucose is ochre.
  expect(token("observations:ldl", "LDL cholesterol")).toBe("chart-1");
  expect(token("observations:spo2", "Oxygen saturation")).toBe("chart-1");
});

test("a person's own imported readings take the same colours, by their measure", () => {
  const imported = (measure: (typeof MEASURES)[keyof typeof MEASURES]) =>
    CATEGORY_TOKEN[
      yourDayCategory({ id: "observations:imported", label: measure.display, measure })
    ];
  expect(imported(MEASURES.heartRate)).toBe("area-heart");
  expect(imported(MEASURES.restingHeartRate)).toBe("area-heart");
  expect(imported(MEASURES.hrvSdnn)).toBe("area-heart");
  expect(imported(MEASURES.hrvRmssd)).toBe("area-heart");
  expect(imported(MEASURES.steps)).toBe("area-activity");
  expect(imported(MEASURES.stepsPerDay)).toBe("area-activity");
  expect(imported(MEASURES.sleepDuration)).toBe("area-sleep");
  expect(imported(MEASURES.oxygenSaturation)).toBe("chart-1");
  expect(imported(MEASURES.bodyMass)).toBe("chart-1");
});

test("imported glucose is ochre in mg/dL and in mmol/L, by its code or its name", () => {
  const token = (code: string | null, label: string) =>
    CATEGORY_TOKEN[readingCategory({ id: "observations:range:x", code, label })];
  expect(token("15074-8", "Glucose [Moles/volume] in Blood")).toBe("chart-2");
  expect(token("2345-7", "Glucose [Mass/volume] in Serum or Plasma")).toBe("chart-2");
  expect(token(null, "Blood glucose")).toBe("chart-2");
  // A breathing rate in /min is not heart red.
  expect(
    CATEGORY_TOKEN[
      readingCategory({
        id: "x",
        measure: MEASURES.respiratoryRate,
        label: "Respiratory rate",
      })
    ],
  ).toBe("chart-1");
});

test("a known code in any unit, then the name: devices' heart rates stay red", () => {
  const token = (identity: Partial<Parameters<typeof readingCategory>[0]>) =>
    CATEGORY_TOKEN[readingCategory({ id: "observations:x", ...identity })];
  expect(token({ code: "8867-4", label: "Heart rate" })).toBe("area-heart");
  expect(token({ code: "55423-8", label: "Steps" })).toBe("area-activity");
  expect(token({ code: "93832-4", label: "Sleep duration" })).toBe("area-sleep");
  expect(token({ label: "WHOOP cycle average heart rate" })).toBe("area-heart");
  expect(token({ label: "Average Heart Rate During Sleep" })).toBe("area-heart");
  expect(token({ label: "Average heart rate variability" })).toBe("area-heart");
  expect(token({ label: "Non-REM heart rate" })).toBe("area-heart");
  expect(token({ label: "Respiratory rate" })).toBe("chart-1");
  expect(token({ label: "Oxygen saturation (pulse oximetry)" })).toBe("chart-1");
  expect(token({ code: "1558-6", label: "Fasting glucose" })).toBe("chart-2");
  expect(token({ code: "99504-3", label: "Sensor" })).toBe("chart-2");
  expect(token({ label: "Glukose" })).toBe("chart-2");
  expect(token({ label: "Blutzucker" })).toBe("chart-2");
  expect(token({ label: "Glucose-6-phosphate dehydrogenase" })).toBe("chart-1");
});
