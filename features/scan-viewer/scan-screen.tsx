import Link from "next/link";

import { ScanViewer } from "./scan-viewer";
import {
  brokenScan,
  NO_SCAN_BODY,
  NO_SCAN_HEADING,
  SCAN_INTRO,
  SCAN_TITLE,
} from "./scan-viewer-copy";
import type { ScanEntry, ScanList } from "./scan-store";
import { ScreenModeBar } from "./screen-mode-bar";

/** The scans page: the screen-mode bar, then one scan, with a plain message when none is installed. */
export const ScanScreen = ({
  list,
  chosen,
  organ = null,
}: {
  list: ScanList;
  chosen: string | null;
  /** ?organ=<twin organ key>, from the twin; unknown keys just open the page. */
  organ?: string | null;
}) => {
  const scans = list.state === "ready" ? list.scans : [];
  const shown: ScanEntry | undefined =
    scans.find((scan) => scan.id === chosen) ?? scans.find((scan) => scan.ok) ?? scans[0];

  return (
    <div className="page-wide page-stack">
      <header className="flex flex-col gap-2">
        <h1 className="text-display">{SCAN_TITLE}</h1>
        <p className="text-muted-foreground max-w-prose">{SCAN_INTRO}</p>
      </header>

      {shown === undefined ? (
        <section className="surface flex flex-col gap-2 p-6" role="status">
          <h2 className="font-display text-lg">{NO_SCAN_HEADING}</h2>
          <p className="text-muted-foreground max-w-prose text-sm">{NO_SCAN_BODY}</p>
        </section>
      ) : (
        <>
          <ScreenModeBar />
          {scans.length > 1 && (
            <nav aria-label="Installed scans" className="flex flex-wrap gap-2 text-sm">
              {scans.map((scan) => (
                <Link
                  key={scan.id}
                  href={`/scans?scan=${encodeURIComponent(scan.id)}`}
                  aria-current={scan.id === shown.id ? "page" : undefined}
                  className="underline-offset-4 hover:underline aria-[current=page]:font-medium"
                >
                  {scan.id}
                </Link>
              ))}
            </nav>
          )}
          {shown.ok ? (
            <ScanViewer key={shown.id} manifest={shown.manifest} organ={organ} />
          ) : (
            <p role="status" className="surface p-4 text-sm">
              {brokenScan(shown.reason)}
            </p>
          )}
        </>
      )}
    </div>
  );
};
