import { DigitalTwinFrame } from "@/features/digital-twin/digital-twin-frame";
import { pickDay } from "@/features/digital-twin/ten-days/ten-days-links";
import {
  parseRange,
  type RangeQuery,
} from "@/features/digital-twin/ten-days/ten-days-range";
import { TenDaysBoard } from "@/features/digital-twin/ten-days/ten-days-board";
import { dayCards } from "@/features/digital-twin/ten-days/ten-days-cards";
import { YOUR_TEN_DAYS_COPY } from "@/features/digital-twin/twin-page-copy";
import { lockedScreen } from "@/features/vault/page-gate";
import { dataMode } from "@/infrastructure/data-mode";
import {
  DEMO_PERSON_A,
  DEMO_REFERENCE_DAY,
  DEMO_TEN_DAYS,
  DEMO_TIME_ZONE,
  demoReplayDays,
} from "@/packages/query-tools/replay/demo-days";
import { nightSummaries } from "@/packages/query-tools/replay/nights";

type Query = RangeQuery & Readonly<{ day?: string | string[] }>;

export default async function YourTenDaysPage({
  searchParams,
}: Readonly<{ searchParams: Promise<Query> }>) {
  const locked = await lockedScreen();
  if (locked) return locked;
  if (dataMode() === "personal") {
    return (
      <DigitalTwinFrame>
        <section className="surface mt-6 px-4 py-5">
          <p className="text-muted-foreground text-sm">{YOUR_TEN_DAYS_COPY.personal}</p>
        </section>
      </DigitalTwinFrame>
    );
  }
  const query = await searchParams;
  const history = demoReplayDays(DEMO_PERSON_A);
  const recorded = history.map((day) => day.day).sort();
  const span = {
    first: recorded[0] ?? DEMO_REFERENCE_DAY,
    last: recorded.at(-1) ?? DEMO_REFERENCE_DAY,
  };
  const range = parseRange(query, span);
  const nights = nightSummaries(
    history,
    { subject_ref: DEMO_PERSON_A, time_zone: DEMO_TIME_ZONE, origin: "synthetic_demo" },
    range.days,
  );
  const cards = range.days.map((day) => dayCards(history, day));
  const calendar = history.map((day) => ({
    date: day.day,
    measured: day.readings.some(
      (reading) =>
        (reading.stream === "resting_heart_rate" || reading.stream === "hrv_rmssd") &&
        reading.value !== null,
    ),
  }));
  return (
    <DigitalTwinFrame>
      {/* A new range starts afresh, so a selection never points past its nights. */}
      <TenDaysBoard
        key={range.days.join()}
        nights={nights}
        cards={cards}
        calendar={calendar}
        initialDay={pickDay(
          query.day,
          range.days,
          range.days.includes(DEMO_REFERENCE_DAY)
            ? DEMO_REFERENCE_DAY
            : (range.days.at(-1) ?? DEMO_REFERENCE_DAY),
        )}
        choice={range.choice}
        openable={DEMO_TEN_DAYS}
      />
    </DigitalTwinFrame>
  );
}
