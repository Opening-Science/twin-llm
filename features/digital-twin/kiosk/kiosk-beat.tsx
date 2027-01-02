import { type ReactNode } from "react";

import {
  Consistency,
  Hypnogram,
  InsightCard,
  ScoreRing,
} from "@/infrastructure/charts/kit";
import { formatNumber } from "@/infrastructure/format-measure";
import { type DayReading } from "@/packages/query-tools/day-beats";
import { EyeIcon } from "@/infrastructure/ui-kit/icons";
import { type KioskDay } from "@/packages/query-tools/kiosk-day";
import { type MockNight } from "@/packages/query-tools/mock-night";

import {
  beatCategory,
  beatLine,
  kioskBeatChart,
  visitorSentence,
} from "./kiosk-beat-chart";
import {
  KIOSK_SCORE_TITLE,
  KIOSK_WORTH_A_LOOK_NOTE,
  kioskBeatCount,
  kioskShows,
  kioskSleepLine,
} from "./kiosk-copy";
import { KioskDayStrip } from "./kiosk-strip-view";

/**
 * One beat of the day on the kiosk as one chart-kit card: the time and what
 * the person was doing as the label, the body sentence as the card's
 * sentence, the value line with its source as the kit's tag, and one kit
 * chart (`kiosk-beat-chart.ts`): range bars for heart rate and glucose so
 * far, with the reading before beside this one, as the words say how it moved
 * since then, the night's stages and score for a beat in the night, none for a
 * narrated beat. Above it, which beat of how many and the day strip. A
 * window's beat keeps "Worth a look" with the eye and its note. The one
 * disclaimer is the screen's footer; the tag says where each value comes from.
 */
export const KioskBeatCard = ({
  day,
  index,
  focusLabel,
  night = null,
  readings = [],
  hint = null,
}: Readonly<{
  day: KioskDay;
  index: number;
  focusLabel: string;
  night?: MockNight | null;
  /** The illustrative readings behind the day, for the charts so far. */
  readings?: readonly DayReading[];
  /** What a press does, on the same row as the count. */
  hint?: ReactNode;
}>) => {
  const beat = day.beats[index];
  if (!beat) return null;
  const chart = kioskBeatChart(day, index, night, readings);
  const category = beatCategory(beat, chart);
  const line = beatLine(beat);
  return (
    <section className="kiosk-beat" aria-live="polite" aria-atomic="true">
      <div className="kiosk-beat-top">
        <p className="kiosk-beat-count">
          {kioskBeatCount(index, day.beats.length)}
          <span className="kiosk-beat-shows"> · {kioskShows(focusLabel)}</span>
        </p>
        {hint}
      </div>
      <KioskDayStrip day={day} current={index} />
      <div className="kiosk-card">
        <InsightCard
          category={category}
          label={`${beat.time} · ${beat.event}`}
          headingLevel={2}
          sentence={visitorSentence(beat.body.text)}
        >
          <div className="flex flex-col gap-3">
            {chart.kind === "sleep" ? (
              <p className="text-lg font-semibold">
                {kioskSleepLine(beat.event, chart.score)}
              </p>
            ) : null}
            <p className="flex flex-wrap items-center gap-2">
              <span
                className={chart.kind === "sleep" ? "text-base" : "text-lg font-semibold"}
              >
                {line.value}
              </span>
              <span className="provenance-tag" data-provenance={line.tag}>
                {line.source}
              </span>
            </p>
            {beat.worth_a_look ? (
              <p className="kiosk-worth">
                <EyeIcon className="kiosk-worth-mark" />
                <span>{KIOSK_WORTH_A_LOOK_NOTE}</span>
              </p>
            ) : null}
            {chart.kind === "bars" ? (
              <Consistency
                category={category}
                values={chart.values}
                target={null}
                floor={chart.floor}
                axis={[chart.from, chart.now.time]}
                reference={{
                  label: chart.before.time,
                  value: formatNumber(chart.before.value, 0),
                  unit: chart.unit,
                }}
                last={{
                  label: chart.now.time,
                  value: formatNumber(chart.now.value, 0),
                  unit: chart.unit,
                }}
              />
            ) : null}
            {chart.kind === "sleep" ? (
              <div className="kiosk-sleep">
                <ScoreRing
                  category="sleep"
                  title={KIOSK_SCORE_TITLE}
                  band={chart.band}
                  parts={chart.parts}
                />
                <Hypnogram category="sleep" spans={chart.spans} axis={chart.axis} />
              </div>
            ) : null}
          </div>
        </InsightCard>
      </div>
      {/* The card's body is a picture for screen readers; its words are said here. */}
      <p className="sr-only">
        {chart.kind === "sleep" ? `${kioskSleepLine(beat.event, chart.score)}. ` : ""}
        {line.value}, {line.source}.
      </p>
    </section>
  );
};
