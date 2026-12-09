import { nightSummaries, type NightSummary } from "@/packages/query-tools/replay/nights";
import { type ReplayDay } from "@/packages/query-tools/replay/replay-day";
import { type DayCards, dayCards } from "@/packages/query-tools/replay/sleep-cards";

/**
 * The numbers the kit cards of Your Day show for each demo day (#984): the
 * shared sleep and day cards (sleep-cards.ts) and last night's resting heart
 * rate and HRV against the person's usual. Worked out on the server, so the
 * page sends numbers, not the 28 days of history behind them.
 */

export type AgainstUsual = Readonly<{ value: number | null; usual: number | null }>;

export type YourDayKit = DayCards &
  Readonly<{ resting: AgainstUsual; hrv: AgainstUsual }>;

const against = (
  night: NightSummary,
  key: "resting_heart_rate" | "hrv",
): AgainstUsual => {
  const value = night[key];
  const baseline = night.baselines[key];
  return {
    value: value.state === "available" ? value.value : null,
    usual: baseline.state === "available" ? baseline.median : null,
  };
};

export const yourDayKit = (
  history: readonly ReplayDay[],
  scope: Readonly<{ subject_ref: string; time_zone: string }>,
  days: readonly string[],
): Readonly<Record<string, YourDayKit>> =>
  Object.fromEntries(
    nightSummaries(history, { ...scope, origin: "synthetic_demo" }, days).map((night) => [
      night.day,
      {
        ...dayCards(history, night.day),
        resting: against(night, "resting_heart_rate"),
        hrv: against(night, "hrv"),
      },
    ]),
  );
