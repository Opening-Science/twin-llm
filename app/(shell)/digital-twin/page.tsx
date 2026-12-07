import { DigitalTwinFrame } from "@/features/digital-twin/digital-twin-frame";
import { DigitalTwinScreen } from "@/features/digital-twin/digital-twin-screen";
import { RecapOpen } from "@/features/digital-twin/recap/recap-open";
import { lockedScreen } from "@/features/vault/page-gate";
import { yourDayKit } from "@/features/digital-twin/day/data/your-day-kit";
import { vitronicEnv } from "@/infrastructure/env";
import {
  DEMO_PERSON_A,
  DEMO_TEN_DAYS,
  DEMO_TIME_ZONE,
  demoReplayDays,
} from "@/packages/query-tools/replay/demo-days";

/**
 * The twin reads Self through personal routes, so while the data is locked
 * (#142) this page shows the unlock screen like every other personal page.
 * Without it, the subjects call is refused and the picker offers only the
 * Demo body, with no word on why.
 */
export default async function DigitalTwinPage() {
  const locked = await lockedScreen();
  if (locked) return locked;
  // The demo person's latest night, for the kit cards beside the body (#985).
  const last = DEMO_TEN_DAYS.at(-1);
  const kit =
    last === undefined
      ? null
      : (yourDayKit(
          demoReplayDays(DEMO_PERSON_A),
          { subject_ref: DEMO_PERSON_A, time_zone: DEMO_TIME_ZONE },
          [last],
        )[last] ?? null);
  // A boolean only: no env value leaves the server.
  return (
    <DigitalTwinFrame aside={<RecapOpen />}>
      <DigitalTwinScreen bodyLoopConfigured={vitronicEnv() !== null} kit={kit} />
    </DigitalTwinFrame>
  );
}
