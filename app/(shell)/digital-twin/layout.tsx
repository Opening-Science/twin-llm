import { type ReactNode } from "react";

import { DigitalTwinFrame } from "@/features/digital-twin/digital-twin-frame";
import { TwinPersonProvider } from "@/features/digital-twin/twin-person-selection";

export default function DigitalTwinLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <TwinPersonProvider>
      <DigitalTwinFrame>{children}</DigitalTwinFrame>
    </TwinPersonProvider>
  );
}
