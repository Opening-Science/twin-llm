import Link from "next/link";

import type { ModeOffer } from "./app-bridge";
import { onlyMeasured } from "./manifest";
import {
  type DemoOrganHrefs,
  type OrganLink,
  organLinks,
  type ScanIn3d,
  scanIn3dLinks,
} from "./organ-links";
import { ScanSwitch } from "./scan-switch";
import { ScanViewer } from "./scan-viewer";
import {
  brokenScan,
  EXAMPLE_CHIP,
  exampleChipSource,
  NO_SCAN_BODY,
  NO_SCAN_HEADING,
  ORGAN_LINKS_LABEL,
  SCAN_IN_3D_LABEL,
  SCAN_INTRO,
  SCAN_TITLE,
  SCANS_OFF_BODY,
  SCANS_OFF_HEADING,
  SCANS_OFF_LINK,
} from "./scan-viewer-copy";
import type { ScanEntry, ScanList } from "./scan-store";
import { ScreenModeBar } from "./screen-mode-bar";

/**
 * The scans page (redesign drawing 4-scan-page): the scan's title with an
 * "Example scan · open data, <licence>" chip where the person picker will go, then one
 * scan. Every scan here is another person's open-data scan, never the
 * person's own, so nothing on it is added to their numbers. Under it, links
 * that show its organs on the demo body, for the same reason never on the
 * viewer's own; and on the one scan the 3D view was built from, links that open
 * it in 3D. A plain message when none is installed.
 */
export const ScanScreen = ({
  list,
  chosen,
  organ = null,
  demoOrganHrefs = {},
  scanIn3d = null,
  modeOffer,
}: {
  list: ScanList;
  chosen: string | null;
  /** ?organ=<twin organ key>, from the twin; unknown keys just open the page. */
  organ?: string | null;
  /** The body page's demo-body address per organ; the route builds them, as features stay apart. */
  demoOrganHrefs?: DemoOrganHrefs;
  /** The 3D view and the scan it was built from, where its build is installed. */
  scanIn3d?: ScanIn3d | null;
  /** The screen-mode offer, for tests; the page reads the screen itself. */
  modeOffer?: ModeOffer;
}) => {
  const scans = list.state === "ready" ? list.scans : [];
  const shown: ScanEntry | undefined =
    scans.find((scan) => scan.id === chosen) ?? scans.find((scan) => scan.ok) ?? scans[0];
  const title = shown?.ok === true ? (shown.manifest.title ?? SCAN_TITLE) : SCAN_TITLE;
  const links =
    shown?.ok === true ? organLinks(shown.manifest.organs, demoOrganHrefs) : [];
  const in3d = shown?.ok === true ? scanIn3dLinks(shown.manifest, scanIn3d) : [];

  return (
    <div className="page-wide page-stack">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-2">
          <h1 className="text-display">{title}</h1>
          <p className="text-muted-foreground max-w-prose">{SCAN_INTRO}</p>
        </div>
        {shown !== undefined && (
          <span className="border-border bg-card inline-flex max-w-full items-center gap-2 rounded-full border px-4 py-2 text-sm">
            <i
              aria-hidden="true"
              className="bg-primary inline-block size-2 rounded-full"
            />
            {EXAMPLE_CHIP}
            <span className="sr-only">, </span>
            <span className="text-muted-foreground">
              {exampleChipSource(shown.ok ? shown.manifest.source.licence : null)}
            </span>
          </span>
        )}
      </header>

      {shown === undefined ? (
        <section className="surface flex flex-col gap-2 p-6" role="status">
          <h2 className="font-display text-lg">{NO_SCAN_HEADING}</h2>
          <p className="text-muted-foreground max-w-prose text-sm">{NO_SCAN_BODY}</p>
        </section>
      ) : shown.ok ? (
        <>
          <ScanViewer
            key={shown.id}
            manifest={shown.manifest}
            organ={organ}
            scanSwitch={
              scans.length > 1 ? (
                <ScanSwitch
                  current={shown.id}
                  scans={scans.map((scan) => ({
                    id: scan.id,
                    only: scan.ok
                      ? (onlyMeasured(scan.manifest.organs)?.label ?? null)
                      : null,
                  }))}
                />
              ) : null
            }
            screenMode={<ScreenModeBar bare initialOffer={modeOffer} />}
          />
          <LinkRow id="scan-organ-links" label={ORGAN_LINKS_LABEL} links={links} />
          <LinkRow id="scan-in-3d-links" label={SCAN_IN_3D_LABEL} links={in3d} />
        </>
      ) : (
        <>
          {scans.length > 1 && (
            <section className="surface p-4">
              <ScanSwitch
                current={shown.id}
                scans={scans.map((scan) => ({ id: scan.id, only: null }))}
              />
            </section>
          )}
          <p role="status" className="surface p-4 text-sm">
            {brokenScan(shown.reason)}
          </p>
          {/* No View without a scan, so the screen mode stays on the page as before. */}
          <ScreenModeBar initialOffer={modeOffer} />
        </>
      )}
    </div>
  );
};

/** The page while the viewer's "CT scans" switch is off: no scan has been read. */
export const ScansOffScreen = () => (
  <div className="page-wide page-stack">
    <h1 className="text-display">{SCAN_TITLE}</h1>
    <section className="surface flex flex-col gap-2 p-6" role="status">
      <h2 className="font-display text-lg">{SCANS_OFF_HEADING}</h2>
      <p className="text-muted-foreground max-w-prose text-sm">{SCANS_OFF_BODY}</p>
      <p className="text-sm">
        <Link className="underline" href="/customize/settings">
          {SCANS_OFF_LINK}
        </Link>
      </p>
    </section>
  </div>
);

/** One labelled row of organ links; nothing without a link. */
const LinkRow = ({
  id,
  label,
  links,
}: {
  id: string;
  label: string;
  links: readonly OrganLink[];
}) =>
  links.length === 0 ? null : (
    <nav aria-labelledby={id} className="flex flex-wrap items-center gap-2">
      <span id={id} className="text-muted-foreground mr-2 text-sm">
        {label}
      </span>
      {/* Links are not in the touch-size rule for buttons, so each is 44 px high on touch. */}
      {links.map((link) => (
        <Link
          key={link.organ}
          href={link.href}
          className="border-input bg-card hover:bg-muted focus-visible:outline-ring inline-flex items-center rounded-full border px-4 py-1.5 text-sm focus-visible:outline-2 pointer-coarse:min-h-11"
        >
          {link.label}
        </Link>
      ))}
    </nav>
  );
