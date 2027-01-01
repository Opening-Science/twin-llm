import { type Category } from "@/infrastructure/charts/category-token";

import { type YourDayChartDefinition } from "./your-day-charts";

/**
 * The colour category of a Your Day chart, said once for the card's dot, its
 * line or bars, the single-reading card and the phone rows, so they agree
 * with the replay on the same page: heart red, steps amber, sleep violet,
 * glucose (and the other blood values in mg/dL) ochre, every other reading
 * teal.
 */
export const yourDayCategory = (
  chart: Pick<YourDayChartDefinition, "id" | "view">,
): Category => {
  switch (chart.id) {
    case "heart_rate":
    case "resting_heart_rate":
      return "heart";
    case "hrv_rmssd":
      return "hrv";
    case "steps":
    case "activity":
      return "steps";
    case "sleep":
      return "sleep";
    case "glucose":
    case "blood_glucose":
      return "glucose";
    default:
      return chart.view.accent === "warm" ? "glucose" : "vitals";
  }
};
