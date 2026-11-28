import { DigitalTwinFrame } from "@/features/digital-twin/digital-twin-frame";
import { pickDay } from "@/features/digital-twin/ten-days/ten-days-links";
import { dayStrip } from "@/features/digital-twin/ten-days/ten-days-strip";
import { TenDaysView } from "@/features/digital-twin/ten-days/ten-days-view";
import { YOUR_TEN_DAYS_COPY } from "@/features/digital-twin/twin-page-copy";
import { lockedScreen } from "@/features/vault/page-gate";
import { dataMode } from "@/infrastructure/data-mode";
import {
  DEMO_PERSON_A,
  DEMO_REFERENCE_DAY,
  DEMO_TEN_DAYS,
  DEMO_TIME_ZONE,
  demoPerson,
  demoReplayDays,
} from "@/packages/query-tools/replay/demo-days";
import { nightSummaries } from "@/packages/query-tools/replay/nights";

type Query = Readonly<{ day?: string | string[] }>;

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
  const history = demoReplayDays(DEMO_PERSON_A);
  const nights = nightSummaries(
    history,
    { subject_ref: DEMO_PERSON_A, time_zone: DEMO_TIME_ZONE, origin: "synthetic_demo" },
    DEMO_TEN_DAYS,
  );
  const person = demoPerson(DEMO_PERSON_A);
  const strips = nights.map((night) =>
    dayStrip(history.find((day) => day.day === night.day) ?? null, night, person),
  );
  return (
    <DigitalTwinFrame>
      <TenDaysView
        nights={nights}
        strips={strips}
        initialDay={pickDay((await searchParams).day, DEMO_TEN_DAYS, DEMO_REFERENCE_DAY)}
      />
    </DigitalTwinFrame>
  );
}
