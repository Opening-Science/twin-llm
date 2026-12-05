"use client";

import { InsightCard } from "@/infrastructure/charts/kit";

import { type YourDayKit } from "./day/data/your-day-kit";
import { SYSTEM_LABEL } from "./anatomy/anatomy-copy";
import { PairCard, ScoreCard, StepsCard } from "./shared/kit-day-cards";
import { YOUR_TEN_DAYS_COPY } from "./twin-page-copy";

/**
 * Your Twin's four kit cards beside the body (#985): last night's resting
 * heart rate, HRV and sleep score, and the day's steps, each naming the
 * organ system it belongs to. The numbers are the demo person's; another
 * subject shows "No data" until their own are wired, never the demo's.
 */

const COPY = YOUR_TEN_DAYS_COPY;

const System = ({ name }: Readonly<{ name: string }>) => (
  <p className="text-muted-foreground font-mono text-xs">{name}</p>
);

export const TwinKitCards = ({
  kit,
  demo,
}: Readonly<{ kit: YourDayKit | null; demo: boolean }>) => {
  const today = demo ? kit : null;
  if (today === null) {
    return (
      <div className="twin-kit-cards">
        {[COPY.label.resting, COPY.label.hrv, COPY.label.score, COPY.label.steps].map(
          (label) => (
            <InsightCard
              key={label}
              category="heart"
              state="empty"
              label={label}
              sentence={COPY.noData}
              emptyNote={COPY.noData}
            />
          ),
        )}
      </div>
    );
  }
  return (
    <div className="twin-kit-cards">
      <div>
        <PairCard
          label={COPY.label.resting}
          name="resting heart rate"
          unit="bpm"
          value={today.resting.value}
          usual={today.resting.usual}
          when={COPY.lastNightWords}
        />
        <System name={SYSTEM_LABEL.cardiovascular} />
      </div>
      <div>
        <PairCard
          label={COPY.label.hrv}
          name="HRV"
          unit="ms"
          value={today.hrv.value}
          usual={today.hrv.usual}
          when={COPY.lastNightWords}
        />
        <System name={SYSTEM_LABEL.nervous} />
      </div>
      <div>
        <ScoreCard score={today.score} gap={today.scoreGap} when={COPY.lastNightWords} />
        <System name={SYSTEM_LABEL.nervous} />
      </div>
      <div>
        <StepsCard steps={today.steps} when={COPY.todayWords} />
        <System name={SYSTEM_LABEL.musculoskeletal} />
      </div>
    </div>
  );
};
