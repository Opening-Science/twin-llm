import { DigitalTwinFrame } from "@/features/digital-twin/digital-twin-frame";
import { TenDaysView } from "@/features/digital-twin/ten-days/ten-days-view";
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

export default async function YourTenDaysPage() {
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
  const nights = nightSummaries(
    demoReplayDays(DEMO_PERSON_A),
    { subject_ref: DEMO_PERSON_A, time_zone: DEMO_TIME_ZONE, origin: "synthetic_demo" },
    DEMO_TEN_DAYS,
  );
  return (
    <DigitalTwinFrame>
      <TenDaysView nights={nights} initialDay={DEMO_REFERENCE_DAY} />
    </DigitalTwinFrame>
  );
}
