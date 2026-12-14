"use client";

import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";

export const TwinDayToolsTarget = createContext<HTMLDivElement | null | undefined>(
  undefined,
);

export function TwinDayTools({ children }: Readonly<{ children: ReactNode }>) {
  const target = useContext(TwinDayToolsTarget);
  if (target === null) return null;
  const tools = (
    <div className="twin-day-tools relative z-20 flex max-w-full min-w-0 items-center justify-end gap-2">
      {children}
    </div>
  );
  return target ? createPortal(tools, target) : tools;
}
