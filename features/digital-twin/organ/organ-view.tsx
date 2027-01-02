"use client";

import { createContext, type ReactNode, useContext, useMemo, useState } from "react";

import { SegmentedControl } from "@/infrastructure/ui-kit/segmented-control";

import { ORGAN_PAGE_COPY } from "./organ-page-copy";

/** The two pictures of an organ: the atlas's in 3D, or the organ on an example scan. */
export type OrganView = "3d" | "scan";

/** An organ on a scan, as the route hands it in: the scan viewer is a feature of its own. */
export type OrganScanParts = Readonly<{ picture: ReactNode; facts: ReactNode }>;

const VIEWS = [
  { value: "3d", label: ORGAN_PAGE_COPY.view3d },
  { value: "scan", label: ORGAN_PAGE_COPY.viewScan },
] as const;

const OrganViewContext = createContext<
  Readonly<{ view: OrganView; setView: (view: OrganView) => void }>
>({ view: "3d", setView: () => undefined });

/** Holds which picture shows, so the panel beside it speaks about the same one. */
export const OrganViewProvider = ({
  children,
  start = "3d",
}: Readonly<{ children: ReactNode; start?: OrganView }>) => {
  const [view, setView] = useState<OrganView>(start);
  const value = useMemo(() => ({ view, setView }), [view]);
  return <OrganViewContext.Provider value={value}>{children}</OrganViewContext.Provider>;
};

/**
 * The organ's picture with 3D | Scan at its top left, as drawn on 24 Dec. Without a scan
 * that shows the organ there is no switch. The scan is read once it is asked for; after
 * that both pictures stay, so the turn of the one and the slice of the other are kept.
 */
export const OrganPicture = ({
  stage,
  scan,
}: Readonly<{ stage: ReactNode; scan: ReactNode | null }>) => {
  const { view, setView } = useContext(OrganViewContext);
  const [asked, setAsked] = useState(view === "scan");
  if (scan === null) return stage;
  return (
    <div className="organ-picture relative">
      <SegmentedControl
        label={ORGAN_PAGE_COPY.viewSwitch}
        size="sm"
        className="organ-view-switch"
        options={VIEWS}
        value={view}
        onChange={(next) => {
          if (next === "scan") setAsked(true);
          setView(next);
        }}
      />
      <div hidden={view !== "3d"}>{stage}</div>
      {asked ? <div hidden={view !== "scan"}>{scan}</div> : null}
    </div>
  );
};

/** What stands beside the picture that shows. */
export const OrganPictureFacts = ({
  stage,
  scan,
}: Readonly<{ stage: ReactNode; scan: ReactNode | null }>) =>
  useContext(OrganViewContext).view === "scan" && scan !== null ? scan : stage;
