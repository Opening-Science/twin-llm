import { connection } from "next/server";

import { KIOSK_METADATA } from "@/features/digital-twin/kiosk/kiosk-meta";
import { KioskScreen } from "@/features/digital-twin/kiosk/kiosk-screen";
import { mockKioskDay } from "@/packages/query-tools/mock-kiosk-day";
import { mockDayReadings } from "@/packages/query-tools/mock-day";
import { mockNight } from "@/packages/query-tools/mock-night";
import { voiceEnv } from "@/infrastructure/env";
import { WAKE_WORDS } from "@/packages/wake-word/manifest";

export const metadata = KIOSK_METADATA;

/**
 * The kiosk screen. It reads no person's data, only the synthetic demo body
 * and the illustrative mock day and night, so it has no sign-in, no unlock and no
 * sidebar: it stands in a room in front of people who never signed in. The
 * day is built here, in the kiosk-day shape, and the screen only draws it.
 * The wake word is the machine's setting (`KIOSK_WAKE_WORD`), read per
 * request so a build never fixes it.
 */
export default async function KioskPage() {
  await connection();
  const wake = voiceEnv().kioskWakeWord;
  return (
    <KioskScreen
      wakeWord={wake === null ? null : { id: wake, phrase: WAKE_WORDS[wake].phrase }}
      day={mockKioskDay("without_diabetes")}
      night={mockNight()}
      readings={mockDayReadings("blood")}
    />
  );
}
