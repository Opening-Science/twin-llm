"use client";

import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { viewButton } from "./anatomy/body-view-switch";
import {
  type BodySlices,
  BodySlicesContext,
  type BodyViewRequest,
  linkIsNew,
  type SlicesAsk,
} from "./body-slices";
import { type YourDayKit } from "./day/data/your-day-kit";
import { YOUR_DAY_PATH, YOUR_TWIN_PATH } from "./digital-twin-paths";
import { DigitalTwinScreen } from "./digital-twin-screen";
import { ORGAN_PAGE_PATH } from "./organ/organ-page";
import { RecapOpen } from "./recap/recap-open";
import { TwinDayToolsTarget } from "./twin-day-tools";
import { TwinHeroStage } from "./twin-hero-stage";
import { PAGE_TITLE } from "./twin-page-copy";
import { type TwinLink, twinLinkHref } from "./twin-link";
import { TwinReplayToggle } from "./twin-replay-toggle";

type TwinEntryData = Readonly<{
  configured: boolean;
  kit: YourDayKit | null;
  /** The organ the page's address names, if any (`twin-link.ts`). */
  link: TwinLink | null;
  /** The page's CT slices, or null where none may be shown. */
  slices: ReactNode;
}>;
const TwinEntry = createContext<((entry: TwinEntryData) => () => void) | null>(null);

export function TwinHeroEntry({
  bodyLoopConfigured,
  kit,
  link,
  slices = null,
}: Readonly<{
  bodyLoopConfigured: boolean;
  kit: YourDayKit | null;
  link: TwinLink | null;
  slices?: ReactNode;
}>) {
  const enter = useContext(TwinEntry);
  useLayoutEffect(
    () => enter?.({ configured: bodyLoopConfigured, kit, link, slices }),
    [bodyLoopConfigured, enter, kit, link, slices],
  );
  return null;
}

const NOT_OPENED = { organ: null, organsHere: true, at: 0 } as const;

function TwinJourney({ day, children }: Readonly<{ day: boolean; children: ReactNode }>) {
  const [entry, setEntry] = useState<(TwinEntryData & { entered: boolean }) | null>(null);
  const [opening, setOpening] = useState<SlicesAsk & Pick<BodySlices, "at">>(NOT_OPENED);
  const [slicesOpen, setSlicesOpen] = useState(false);
  const [viewRequest, setViewRequest] = useState<BodyViewRequest>();
  const linkRead = useRef<string | null>(null);
  const enter = useCallback((data: TwinEntryData) => {
    setEntry({ ...data, entered: true });
    // An address that names an organ means the 3D body, once: a refresh of the page or
    // the way back from Twin Replay reads it again and leaves Slices open.
    if (data.link !== null && linkIsNew(data.link, linkRead.current)) {
      linkRead.current = twinLinkHref(data.link);
      setSlicesOpen(false);
    }
    return () => setEntry({ ...data, entered: false });
  }, []);
  const twinVisible = !day && entry?.entered === true;
  const hasSlices = entry !== null && entry.slices !== null;
  const slicesShown = twinVisible && hasSlices && slicesOpen;
  // Behind Slices the body waits as it does behind Your Day: mounted, still and out of sight.
  const bodyShown = twinVisible && !slicesShown;

  const openSlices = useCallback((ask: SlicesAsk) => {
    setOpening(({ at }) => ({ ...ask, at: at + 1 }));
    setSlicesOpen(true);
  }, []);
  const leave = useCallback<BodySlices["leave"]>((view, organ) => {
    setViewRequest((last) => ({ view, organ, at: (last?.at ?? 0) + 1 }));
    setSlicesOpen(false);
  }, []);
  const slices = useMemo(
    () => ({ ...opening, shown: slicesShown, leave }),
    [opening, slicesShown, leave],
  );
  // The pressed button goes with its panel: focus moves to the same switch in the
  // other one, and scrolls it into view, as the two pages differ in height on a phone.
  const { at: opened } = opening;
  useEffect(() => {
    if (opened > 0) viewButton(document, "slices")?.focus();
  }, [opened]);
  useEffect(() => {
    if (viewRequest) viewButton(document, viewRequest.view)?.focus();
  }, [viewRequest]);

  return (
    <TwinEntry.Provider value={enter}>
      <TwinHeroStage view={day ? "day" : "twin"} enabled={day || bodyShown}>
        {entry && (
          <div hidden={!bodyShown}>
            <DigitalTwinScreen
              hero
              background={!bodyShown}
              bodyLoopConfigured={entry.configured}
              kit={entry.kit}
              link={entry.link}
              onSlices={hasSlices ? openSlices : undefined}
              viewRequest={viewRequest}
            />
          </div>
        )}
        {hasSlices && opening.at > 0 && (
          <div className="mt-6" hidden={!slicesShown}>
            <BodySlicesContext.Provider value={slices}>
              {entry.slices}
            </BodySlicesContext.Provider>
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
