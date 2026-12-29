"use client";

import { usePathname } from "next/navigation";
import {
  createContext,
  useContext,
  useLayoutEffect,
  useState,
  type ReactNode,
} from "react";

import { type YourDayKit } from "./day/data/your-day-kit";
import { YOUR_DAY_PATH, YOUR_TWIN_PATH } from "./digital-twin-paths";
import { DigitalTwinScreen } from "./digital-twin-screen";
import { ORGAN_PAGE_PATH } from "./organ/organ-page";
import { RecapOpen } from "./recap/recap-open";
import { TwinDayToolsTarget } from "./twin-day-tools";
import { TwinHeroStage } from "./twin-hero-stage";
import { PAGE_TITLE } from "./twin-page-copy";
import { type TwinLink } from "./twin-link";
import { TwinReplayToggle } from "./twin-replay-toggle";

type TwinEntryData = Readonly<{
  configured: boolean;
  kit: YourDayKit | null;
  /** The organ the page's address names, if any (`twin-link.ts`). */
  link: TwinLink | null;
}>;
const TwinEntry = createContext<((entry: TwinEntryData) => () => void) | null>(null);

export function TwinHeroEntry({
  bodyLoopConfigured,
  kit,
  link,
}: Readonly<{
  bodyLoopConfigured: boolean;
  kit: YourDayKit | null;
  link: TwinLink | null;
}>) {
  const enter = useContext(TwinEntry);
  useLayoutEffect(
    () => enter?.({ configured: bodyLoopConfigured, kit, link }),
    [bodyLoopConfigured, enter, kit, link],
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
              link={entry.link}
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
  // An organ's page has its own title and its own way back to Body (#1336).
  if (pathname.startsWith(`${ORGAN_PAGE_PATH}/`)) {
    return <div className="page-extra-wide">{children}</div>;
  }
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
