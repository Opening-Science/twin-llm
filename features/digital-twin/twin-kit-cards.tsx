"use client";

import { InsightCard } from "@/infrastructure/charts/kit";

import { type YourDayKit } from "./day/data/your-day-kit";
import { type MeasuredKit, type MeasuredValue } from "./measured-kit";
import { SYSTEM_LABEL } from "./anatomy/anatomy-copy";
import { PairCard, ScoreCard, StepsCard } from "./shared/kit-day-cards";
import { YOUR_TEN_DAYS_COPY } from "./twin-page-copy";

/**
 * Your Twin's four kit cards beside the body (#985): last night's resting
 * heart rate, HRV and sleep score, and the day's steps, each naming the
 * organ system it belongs to. The Demo shows the demo person's; Self and
 * another subject show their own wearables' latest day (`measured`), never
 * the demo's, and "No data" where they have none.
 */

const COPY = YOUR_TEN_DAYS_COPY;

/** The organ system, above its card: below, it would read as the next card's heading. */
const System = ({ name }: Readonly<{ name: string }>) => (
  <p className="text-muted-foreground font-mono text-xs">{name}</p>
);

/** "on 26 Nov", read as a calendar day (no time zone shift). */
const onDay = (day: string): string =>
  COPY.onDay(
    new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    }),
  );

const MeasuredCards = ({ kit }: Readonly<{ kit: MeasuredKit }>) => {
  const card = (
    value: MeasuredValue,
    label: string,
    name: string,
    unit: string,
    system: string,
  ) => (
    <div key={label}>
      <System name={system} />
      <PairCard
        label={label}
        name={name}
        unit={unit}
        value={value.value}
        usual={value.usual}
        when={value.day ? onDay(value.day) : COPY.lastNightWords}
        todayLabel={COPY.latest}
      />
    </div>
  );
  return (
    <div className="twin-kit-cards">
      {card(
        kit.resting,
        COPY.label.resting,
        "resting heart rate",
        "bpm",
        SYSTEM_LABEL.cardiovascular,
      )}
      {card(kit.hrv, COPY.label.hrv, "HRV", "ms", SYSTEM_LABEL.nervous)}
      {card(kit.score, COPY.label.score, "sleep score", "", SYSTEM_LABEL.nervous)}
      {card(kit.steps, COPY.label.steps, "step count", "", SYSTEM_LABEL.musculoskeletal)}
    </div>
  );
};

export const TwinKitCards = ({
  kit,
  demo,
  measured = null,
}: Readonly<{
  kit: YourDayKit | null;
  demo: boolean;
  measured?: MeasuredKit | null;
}>) => {
  if (!demo && measured !== null) return <MeasuredCards kit={measured} />;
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
        <System name={SYSTEM_LABEL.cardiovascular} />
        <PairCard
          label={COPY.label.resting}
          name="resting heart rate"
          unit="bpm"
          value={today.resting.value}
          usual={today.resting.usual}
          when={COPY.lastNightWords}
        />
      </div>
      <div>
        <System name={SYSTEM_LABEL.nervous} />
        <PairCard
          label={COPY.label.hrv}
          name="HRV"
          unit="ms"
          value={today.hrv.value}
          usual={today.hrv.usual}
          when={COPY.lastNightWords}
        />
      </div>
      <div>
        <System name={SYSTEM_LABEL.nervous} />
        <ScoreCard score={today.score} gap={today.scoreGap} when={COPY.lastNightWords} />
      </div>
      <div>
        <System name={SYSTEM_LABEL.musculoskeletal} />
        <StepsCard steps={today.steps} when={COPY.todayWords} />
      </div>
    </div>
  );
};
