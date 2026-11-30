import { type ReactNode } from "react";

import {
  Hypnogram,
  InsightCard,
  RangeBars,
  ScoreRing,
} from "@/infrastructure/charts/kit";
import { EyeIcon } from "@/infrastructure/ui-kit/icons";
import { type KioskDay } from "@/packages/query-tools/kiosk-day";
import { type MockNight } from "@/packages/query-tools/mock-night";

import { beatCategory, beatLine, kioskBeatChart } from "./kiosk-beat-chart";
import {
  KIOSK_DAY_AXIS,
  KIOSK_MOCK_NOTE,
  KIOSK_SCORE_TITLE,
  KIOSK_UTC,
  KIOSK_WORTH_A_LOOK_NOTE,
  kioskBeatCount,
  kioskShows,
} from "./kiosk-copy";
import { KioskDayStrip } from "./kiosk-strip-view";

/**
 * One beat of the day on the kiosk as one chart-kit card: the time and what
 * the person was doing as the label, the body sentence as the card's
 * sentence, the value line with its source as the kit's tag, and one kit
 * chart (`kiosk-beat-chart.ts`): range bars for heart rate and glucose so
 * far, the night's stages and score for a beat in the night, none for a
 * narrated beat. Above it, which beat of how many and the day strip. A
 * window's beat keeps "Worth a look" with the eye and its note. The day's
 * notice, the mock note and UTC stay with it (`docs/kiosk-day.md`).
 */
export const KioskBeatCard = ({
  day,
  index,
  focusLabel,
  night = null,
  hint = null,
}: Readonly<{
  day: KioskDay;
  index: number;
  focusLabel: string;
  night?: MockNight | null;
  /** What a press does, on the same row as the count. */
  hint?: ReactNode;
}>) => {
  const beat = day.beats[index];
  if (!beat) return null;
  const chart = kioskBeatChart(day, index, night);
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
          sentence={beat.body.text}
        >
          <div className="flex flex-col gap-3">
            <p className="flex flex-wrap items-center gap-2">
              <span className="text-lg font-semibold">{line.value}</span>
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
            {chart.kind === "range" ? (
              <RangeBars
                category={category}
                buckets={chart.buckets}
                axis={KIOSK_DAY_AXIS}
                unit={chart.unit}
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
        {line.value}, {line.source}.
      </p>
      <p className="kiosk-day-notes">
        {day.notice} {KIOSK_MOCK_NOTE} {KIOSK_UTC}
      </p>
    </section>
  );
};
