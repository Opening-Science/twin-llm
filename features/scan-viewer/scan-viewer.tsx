"use client";

import { SlidersHorizontal } from "lucide-react";
import {
  type ComponentProps,
  type ReactNode,
  useCallback,
  useId,
  useRef,
  useState,
} from "react";

import type { ScanManifest } from "./manifest";
import { ScanPanel } from "./scan-panel";
import { ScanPicture } from "./scan-picture";
import { VIEW_BUTTON } from "./scan-viewer-copy";
import { escapeClosesView, viewAfter, type ViewPress } from "./scan-view-state";
import { type OpenScan, useScan } from "./use-scan";

/**
 * One scan in the redesign's layout (drawing 4-scan-page): the picture on black, two
 * thirds wide, with the direction on top and View and the slice slider below; the
 * organs one third wide beside it. View turns that panel to its second face (outlines,
 * which scan, the screen's medical imaging mode), as on Body; ‹ and Escape turn it back.
 * The picture and the panel are pieces of their own, so another page can place them.
 */
export const ScanLayout = ({
  scan,
  panelTop = null,
  scanSwitch = null,
  screenMode = null,
  viewOpenAtStart = false,
}: {
  scan: OpenScan;
  /** What the page pins at the top of the panel, on both its faces. */
  panelTop?: ReactNode;
  /** The installed scans as View rows, when there is more than one. */
  scanSwitch?: ReactNode;
  /** The medical imaging mode, drawn bare inside View. */
  screenMode?: ReactNode;
  /** Draw View open from the start: after another scan was chosen in it, and for tests. */
  viewOpenAtStart?: boolean;
}) => {
  const [viewOpen, setViewOpen] = useState(viewOpenAtStart);
  const button = useRef<HTMLButtonElement>(null);
  const viewId = useId();

  // One press turns the panel; focus goes where viewAfter says (the panel focuses ‹ once View is drawn).
  const press = useCallback(
    (what: ViewPress) => {
      const next = viewAfter(viewOpen, what);
      setViewOpen(next.open);
      if (next.focus === "view-button") button.current?.focus({ preventScroll: true });
    },
    [viewOpen],
  );
  // Escape closes View from inside the face or from the View button.
  const onEscape = useCallback(
    (event: Pick<KeyboardEvent, "key" | "defaultPrevented" | "stopPropagation">) => {
      if (!escapeClosesView(event, viewOpen)) return;
      event.stopPropagation();
      press("escape");
    },
    [viewOpen, press],
  );

  if (!scan.manifest.planes[scan.place.plane]) return null;

  return (
    // --scan-room is what stands above and below the slice: more on a phone, where the
    // title and the panel's first lines take a larger share of the screen.
    <div className="grid gap-6 [--scan-room:30rem] max-sm:[--scan-room:36rem] lg:grid-cols-[minmax(0,2fr)_minmax(19rem,1fr)]">
      <ScanPicture
        scan={scan}
        maxHeight="100dvh - var(--scan-room)"
        viewButton={
          <button
            ref={button}
            type="button"
            className="twin-view-button"
            aria-expanded={viewOpen}
            aria-controls={viewOpen ? viewId : undefined}
            onClick={() => press("view")}
            onKeyDown={onEscape}
          >
            <SlidersHorizontal aria-hidden="true" className="size-4" />
            {VIEW_BUTTON}
          </button>
        }
      />
      <ScanPanel
        scan={scan}
        top={panelTop}
        view={{ id: viewId, open: viewOpen, press, onEscape }}
        scanSwitch={scanSwitch}
        screenMode={screenMode}
      />
    </div>
  );
};

/** The scans page's own scan, opened for the organ its address names. */
export const ScanViewer = ({
  manifest,
  organ = null,
  ...layout
}: Omit<ComponentProps<typeof ScanLayout>, "scan" | "panelTop"> & {
  manifest: ScanManifest;
  /** The twin's organ key from ?organ=; an unknown key selects nothing. */
  organ?: string | null;
}) => <ScanLayout scan={useScan(manifest, organ)} {...layout} />;
