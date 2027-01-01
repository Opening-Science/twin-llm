import { expect, test } from "bun:test";

import { CATEGORY_TOKEN } from "@/infrastructure/charts/category-token";

import { chartPresentation } from "./your-day-chart-units";
import { yourDayCategory } from "./your-day-category";
import { type YourDayChartId } from "./your-day-charts";

const chart = (id: YourDayChartId, unit = "/min") => ({
  id,
  view: chartPresentation(unit, "A reading", "sample"),
});

test("Your Day's charts take the replay's colours: heart red, steps amber, glucose ochre", () => {
  const token = (id: YourDayChartId, unit?: string) =>
    CATEGORY_TOKEN[yourDayCategory(chart(id, unit))];
  expect(token("heart_rate")).toBe("area-heart");
  expect(token("resting_heart_rate")).toBe("area-heart");
  expect(token("hrv_rmssd", "ms")).toBe("area-heart");
  expect(token("steps", "steps")).toBe("area-activity");
  expect(token("sleep", "min")).toBe("area-sleep");
  expect(token("glucose", "mg/dL")).toBe("chart-2");
  expect(token("blood_glucose", "mg/dL")).toBe("chart-2");
  // Other blood values in mg/dL keep chart-2, as before; anything else is teal.
  expect(token("observations:ldl", "mg/dL")).toBe("chart-2");
  expect(token("observations:spo2", "%")).toBe("chart-1");
});
