import { type ActivityLevel } from "@/packages/query-tools/replay/activity-intervals";

import { chartPresentation } from "./your-day-chart-units";
import { type YourDayChartDefinition } from "./your-day-charts";

export const ACTIVITY_CHART_ID = "activity";
export const ACTIVITY_LEVELS = ["vigorous", "moderate", "light"] as const;
export const ACTIVITY_DETAILS = {
  light: { label: "Light", color: "#94854B", intensity: 0.4 },
  moderate: { label: "Moderate", color: "#9C790F", intensity: 0.65 },
  vigorous: { label: "Vigorous", color: "#F2B705", intensity: 0.7 },
} as const satisfies Record<
  ActivityLevel,
  { label: string; color: string; intensity: number }
>;

export const activityChart = (sources: readonly string[]) =>
  ({
    id: ACTIVITY_CHART_ID,
    selector: null,
    label: "Activity",
    view: chartPresentation("min", "Activity", "interval"),
    system: "musculoskeletal",
    measure: null,
    sources,
    glowCues: ({ activity = [] }) =>
      activity.map(({ level, startMs, endMs }) => {
        const { color, intensity } = ACTIVITY_DETAILS[level];
        return { color, intensity, startMs, endMs };
      }),
  }) as const satisfies YourDayChartDefinition;
