"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";

import { type TwinFocusOrgan, twinFocus } from "@/packages/anatomy/twin-focus";

import { ExampleChip } from "./example-chip";
import { onlyOrgan, type ScanManifest } from "./manifest";
import { ScanSwitch } from "./scan-switch";
import { bodyOrganOf, scanForOrgan, scanHas } from "./scan-view-state";
import { ScanLayout } from "./scan-viewer";
import { organNotOnScan, SCAN_INTRO, SCAN_TITLE } from "./scan-viewer-copy";
import { ScreenModeBar } from "./screen-mode-bar";
import { useScan } from "./use-scan";

/** One opening of Slices from the body: the organ picked there, and which opening it is. */
export type SlicesOpening = Readonly<{ organ: TwinFocusOrgan | null; at: number }>;

/** The page's switch between its views, told the organ the body should light. */
export type ViewSwitch = (organ: TwinFocusOrgan | null) => ReactNode;

/**
 * Slices on the Body page: an open example scan in the scans page's layout, with the
 * switch between the views at the top of its panel. The scan is another person's, so it
 * carries the example chip and nothing of the reader's is drawn on it. It stays mounted
 * while the body shows, so the scan, slice, direction and the organ's side are kept.
 */
export const SlicesView = ({
  scans,
  opening,
  viewSwitch,
}: {
  scans: readonly ScanManifest[];
  opening: SlicesOpening;
  viewSwitch: ViewSwitch;
}) => {
  const [seen, setSeen] = useState(opening.at);
  const [shown, setShown] = useState(() => ({
    id: scanForOrgan(scans, opening.organ, null)?.id ?? null,
    organ: opening.organ,
    /** Chosen in View, which then stays open on the new scan. */
    inView: false,
  }));
  if (seen !== opening.at) {
    setSeen(opening.at);
    const id = scanForOrgan(scans, opening.organ, shown.id)?.id ?? null;
    if (id !== shown.id) setShown({ id, organ: opening.organ, inView: false });
  }
  const scan = scanForOrgan(scans, null, shown.id);
  return scan === null ? null : (
    <OpenSlices
      key={scan.id}
      manifest={scan}
      scans={scans}
      organ={shown.organ}
      inView={shown.inView}
      opening={opening}
      viewSwitch={viewSwitch}
      onScan={(id, organ) => setShown({ id, organ, inView: true })}
    />
  );
};

const OpenSlices = ({
  manifest,
  scans,
  organ,
  inView,
  opening,
  viewSwitch,
  onScan,
}: {
  manifest: ScanManifest;
  scans: readonly ScanManifest[];
  /** The organ this scan was opened for. */
  organ: TwinFocusOrgan | null;
  inView: boolean;
  opening: SlicesOpening;
  viewSwitch: ViewSwitch;
  onScan: (id: string, organ: TwinFocusOrgan | null) => void;
}) => {
  const scan = useScan(manifest, organ);
  // The organ asked for, while this scan does not have it and none is picked instead.
  const [asked, setAsked] = useState(organ);
  const [seen, setSeen] = useState(opening.at);
  if (seen !== opening.at) {
    setSeen(opening.at);
    setAsked(opening.organ);
    scan.showBodyOrgan(opening.organ);
  }
  // The pressed row went with the other scan: focus goes to the same row on this one.
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!inView) return;
    section.current
      ?.querySelector<HTMLElement>(`[data-scan="${CSS.escape(manifest.id)}"]`)
      ?.focus();
  }, [inView, manifest.id]);
  const picked = bodyOrganOf(manifest.organs, scan.place.organ);
  const missing =
    asked !== null && scan.place.organ === null && !scanHas(manifest.organs, asked)
      ? asked
      : null;

  return (
    <section ref={section} aria-labelledby="body-slices" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-2">
          <h2 id="body-slices" className="font-display text-2xl tracking-tight">
            {manifest.title ?? SCAN_TITLE}
          </h2>
          <p className="text-muted-foreground max-w-prose text-sm">{SCAN_INTRO}</p>
        </div>
        <ExampleChip licence={manifest.source.licence} />
      </header>
      <ScanLayout
        scan={scan}
        viewOpenAtStart={inView}
        panelTop={
          <div className="flex flex-col gap-2">
            {viewSwitch(picked ?? missing)}
            {missing === null ? null : (
              <p role="status" className="text-muted-foreground text-sm">
                {organNotOnScan(twinFocus(missing).label)}
              </p>
            )}
          </div>
        }
        scanSwitch={
          scans.length > 1 ? (
            <ScanSwitch
              current={manifest.id}
              scans={scans.map((each) => ({ id: each.id, only: onlyOrgan(each) }))}
              onChoose={(id) => onScan(id, picked ?? missing)}
            />
          ) : null
        }
        screenMode={<ScreenModeBar bare />}
      />
    </section>
  );
};
