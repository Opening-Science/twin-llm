"use client";

import { usePathname } from "next/navigation";
import {
  createContext,
  useContext,
  useLayoutEffect,
  useState,
  type ReactNode,
} from "react";

import { type TwinFocusOrgan } from "@/packages/anatomy/twin-focus";

import { type YourDayKit } from "./day/data/your-day-kit";
import { YOUR_DAY_PATH, YOUR_TWIN_PATH } from "./digital-twin-paths";
import { DigitalTwinScreen } from "./digital-twin-screen";
import { RecapOpen } from "./recap/recap-open";
import { TwinDayToolsTarget } from "./twin-day-tools";
import { TwinHeroStage } from "./twin-hero-stage";
import { PAGE_TITLE } from "./twin-page-copy";
import { TwinReplayToggle } from "./twin-replay-toggle";

type TwinEntryData = Readonly<{
  configured: boolean;
  kit: YourDayKit | null;
  /** The organ the page's address names, if any (`twin-link.ts`). */
  openOrgan: TwinFocusOrgan | null;
}>;
const TwinEntry = createContext<((entry: TwinEntryData) => () => void) | null>(null);

export function TwinHeroEntry({
  bodyLoopConfigured,
  kit,
  openOrgan,
}: Readonly<{
  bodyLoopConfigured: boolean;
  kit: YourDayKit | null;
  openOrgan: TwinFocusOrgan | null;
}>) {
  const enter = useContext(TwinEntry);
  useLayoutEffect(
    () => enter?.({ configured: bodyLoopConfigured, kit, openOrgan }),
    [bodyLoopConfigured, enter, kit, openOrgan],
  );
  return null;
}

function TwinJourney({ day, children }: Readonly<{ day: boolean; children: ReactNode }>) {
  const [entry, setEntry] = useState<(TwinEntryData & { entered: boolean }) | null>(null);
  const [enter] = useState(() => (data: TwinEntryData) => {
    setEntry({ ...data, entered: true });
    return () => setEntry({ ...data, entered: false });
  });
  const twinVisible = !day && entry?.entered === true;

  return (
    <TwinEntry.Provider value={enter}>
      <TwinHeroStage view={day ? "day" : "twin"} enabled={day || twinVisible}>
        {entry && (
          <div hidden={!twinVisible}>
            <DigitalTwinScreen
              hero
              background={!twinVisible}
              bodyLoopConfigured={entry.configured}
              kit={entry.kit}
              openOrgan={entry.openOrgan}
            />
          </div>
        )}
        {children}
      </TwinHeroStage>
    </TwinEntry.Provider>
  );
}

export const DigitalTwinFrame = ({ children }: Readonly<{ children: ReactNode }>) => {
  const pathname = usePathname();
  const isYourDay = pathname === YOUR_DAY_PATH;
  const isWorkspace = isYourDay || pathname === YOUR_TWIN_PATH;
  const [dayToolsTarget, setDayToolsTarget] = useState<HTMLDivElement | null>(null);
  return (
    <div className="page-extra-wide">
      <header className="twin-header">
        <h1 className="text-display">{PAGE_TITLE}</h1>
        {isWorkspace && (
          <div className="twin-header-actions" data-replay={isYourDay || undefined}>
            <div ref={setDayToolsTarget} />
            {!isYourDay && <RecapOpen />}
            <TwinReplayToggle open={isYourDay} />
          </div>
        )}
      </header>
      {isWorkspace ? (
        <TwinDayToolsTarget.Provider value={isYourDay ? dayToolsTarget : null}>
          <TwinJourney day={isYourDay}>{children}</TwinJourney>
        </TwinDayToolsTarget.Provider>
      ) : (
        children
      )}
    </div>
  );
};

export const DigitalTwinPlaceholder = ({ title }: Readonly<{ title: string }>) => (
  <section className="surface mt-6 px-4 py-5">
    <h2 className="font-display text-2xl tracking-tight">{title}</h2>
    <p className="text-muted-foreground mt-2 text-sm">This view is not yet available.</p>
  </section>
);
