import { type ReactNode } from "react";

import { DigitalTwinFrame } from "@/features/digital-twin/digital-twin-frame";
import { TwinPersonProvider } from "@/features/digital-twin/twin-person-selection";
import { dataMode } from "@/infrastructure/data-mode";
import {
  DEMO_REFERENCE_DAY,
  DEMO_TEN_DAYS,
} from "@/packages/query-tools/replay/demo-days";

export default function DigitalTwinLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  const demoDays =
    dataMode() === "personal"
      ? undefined
      : { dates: DEMO_TEN_DAYS, fallback: DEMO_REFERENCE_DAY };
  return (
    <TwinPersonProvider>
      <DigitalTwinFrame demoDays={demoDays}>{children}</DigitalTwinFrame>
    </TwinPersonProvider>
  );
}
