"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  createContext,
  Suspense,
  useContext,
  useLayoutEffect,
  useState,
  type ReactNode,
} from "react";

import { type YourDayKit } from "./day/data/your-day-kit";
import { DigitalTwinScreen } from "./digital-twin-screen";
import { DigitalTwinTabs, YOUR_DAY_PATH, YOUR_TWIN_PATH } from "./digital-twin-tabs";
import { RecapOpen } from "./recap/recap-open";
import { backToTenDaysHref, FROM_TEN_DAYS, pickDay } from "./ten-days/ten-days-links";
import { TwinDayToolsTarget } from "./twin-day-tools";
import { TwinHeroStage } from "./twin-hero-stage";
import { PAGE_TITLE, YOUR_TEN_DAYS_COPY } from "./twin-page-copy";

type DemoDays = Readonly<{ dates: readonly string[]; fallback: string }>;

type TwinEntryData = Readonly<{ configured: boolean; kit: YourDayKit | null }>;
const TwinEntry = createContext<((entry: TwinEntryData) => () => void) | null>(null);

export function TwinHeroEntry({
  bodyLoopConfigured,
  kit,
}: Readonly<{ bodyLoopConfigured: boolean; kit: YourDayKit | null }>) {
  const enter = useContext(TwinEntry);
  useLayoutEffect(
    () => enter?.({ configured: bodyLoopConfigured, kit }),
    [bodyLoopConfigured, enter, kit],
  );
  return null;
}

function TwinJourney({
  day,
  children,
  panelHeader,
}: Readonly<{ day: boolean; children: ReactNode; panelHeader?: ReactNode }>) {
  const [entry, setEntry] = useState<(TwinEntryData & { entered: boolean }) | null>(null);
  const [enter] = useState(() => (data: TwinEntryData) => {
    setEntry({ ...data, entered: true });
    return () => setEntry({ ...data, entered: false });
  });
  const twinVisible = !day && entry?.entered === true;

  return (
    <TwinEntry.Provider value={enter}>
      <TwinHeroStage
        view={day ? "day" : "twin"}
        enabled={day || twinVisible}
        panelHeader={panelHeader}
      >
        {entry && (
          <div hidden={!twinVisible}>
            <DigitalTwinScreen
              hero
              background={!twinVisible}
              bodyLoopConfigured={entry.configured}
              kit={entry.kit}
            />
          </div>
        )}
        {children}
      </TwinHeroStage>
    </TwinEntry.Provider>
  );
}

function BackToTenDays({ dates, fallback }: DemoDays) {
  const search = useSearchParams();
  const from = search.getAll("from");
  if (from.length !== 1 || from[0] !== FROM_TEN_DAYS) return null;
  const date = search.getAll("date");
  return (
    <Link
      href={backToTenDaysHref(
        pickDay(date.length === 1 ? date[0] : undefined, dates, fallback),
      )}
      className="quiet-link"
    >
      <span aria-hidden="true">← </span>
      {YOUR_TEN_DAYS_COPY.backToTenDays}
    </Link>
  );
}

export const DigitalTwinFrame = ({
  children,
  demoDays,
}: Readonly<{ children: ReactNode; demoDays?: DemoDays }>) => {
  const pathname = usePathname();
  const isYourDay = pathname === YOUR_DAY_PATH;
  const isWorkspace = isYourDay || pathname === YOUR_TWIN_PATH;
  const [dayToolsTarget, setDayToolsTarget] = useState<HTMLDivElement | null>(null);
  return (
    <div className="page-extra-wide">
      <header className="twin-header">
        <h1 className="text-display">{PAGE_TITLE}</h1>
        <DigitalTwinTabs pathname={pathname} />
        {pathname === YOUR_TWIN_PATH && <RecapOpen />}
        {isWorkspace && (
          <div ref={setDayToolsTarget} className="twin-day-tools-slot ms-auto" />
        )}
      </header>
      {isWorkspace ? (
        <TwinDayToolsTarget.Provider value={isYourDay ? dayToolsTarget : null}>
          <TwinJourney
            day={isYourDay}
            panelHeader={
              isYourDay && demoDays ? (
                <Suspense fallback={null}>
                  <BackToTenDays {...demoDays} />
                </Suspense>
              ) : null
            }
          >
            {children}
          </TwinJourney>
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
