"use client";

import { ChevronRight } from "lucide-react";
import { type ReactNode, useEffect, useMemo, useRef } from "react";

import { Switch } from "@/infrastructure/ui-kit/switch";

import { formatVolume, isAbsent, isCutOff, outlinesAt, shownPlanes } from "./manifest";
import {
  credit,
  cutOff,
  NOT_IN_SCAN,
  OUTLINE_FROM_DATASET,
  outlineFromModel,
  OUTLINES_ROW,
  outlinesMadeBy,
  PARTLY_SHOWN,
  preparedNote,
  RESEARCH_ONLY,
  SCAN_GROUP_LABEL,
  SOURCE_HEADING,
  VIEW_BACK,
  VIEW_ESCAPE_KEY,
  VIEW_TITLE,
  VOLUMES_HEADING,
  VOLUMES_NOTE,
} from "./scan-viewer-copy";
import { partlyShown, type ViewPress } from "./scan-view-state";
import type { OpenScan } from "./use-scan";

/** The panel's second face, as the page that draws the View button holds it. */
export type PanelView = Readonly<{
  id: string;
  open: boolean;
  press: (what: ViewPress) => void;
  onEscape: (
    event: Pick<KeyboardEvent, "key" | "defaultPrevented" | "stopPropagation">,
  ) => void;
}>;

/**
 * What stands beside the scan's picture: the organs with their sizes and who outlined
 * them, and the source. View turns it to its second face (outlines, which scan, the
 * screen's medical imaging mode); ‹ and Escape turn it back.
 */
export const ScanPanel = ({
  scan,
  top = null,
  view,
  scanSwitch = null,
  screenMode = null,
}: {
  scan: OpenScan;
  /** Above both faces: on Body, the switch between the views. */
  top?: ReactNode;
  view: PanelView;
  /** The installed scans as View rows, when there is more than one. */
  scanSwitch?: ReactNode;
  /** The medical imaging mode, drawn bare inside View. */
  screenMode?: ReactNode;
}) => {
  const { manifest, place, outlines } = scan;
  const { open, onEscape } = view;
  const planes = shownPlanes(manifest);
  const shapes = outlinesAt(outlines, place.plane, place.slices[place.plane]);
  const face = useRef<HTMLElement>(null);
  const back = useRef<HTMLButtonElement>(null);

  // View opens with focus on ‹, in sight.
  useEffect(() => {
    if (!open) return;
    face.current?.scrollIntoView({ block: "nearest" });
    back.current?.focus({ preventScroll: true });
  }, [open]);

  // Escape anywhere inside View turns the panel back (a listener: the section is not a control).
  useEffect(() => {
    const node = face.current;
    if (!open || !node) return;
    node.addEventListener("keydown", onEscape);
    return () => node.removeEventListener("keydown", onEscape);
  }, [open, onEscape]);

  const sources = useMemo(
    () => new Set(manifest.organs.map((o) => o.outline_source)),
    [manifest.organs],
  );
  const partly = useMemo(
    () => partlyShown(outlines, manifest.planes.axial?.count),
    [outlines, manifest.planes.axial?.count],
  );

  return (
    <aside className="surface p-panel flex min-w-0 flex-col gap-4 self-start">
      {top}
      {view.open ? (
        // Not a named region: the View button and the heading already say "View".
        <section id={view.id} ref={face} className="twin-view-face">
          <div className="twin-view-row">
            <span className="flex items-center gap-2">
              <button
                ref={back}
                type="button"
                aria-label={VIEW_BACK}
                onClick={() => view.press("back")}
                className="twin-view-back"
              >
                <ChevronRight aria-hidden="true" className="size-4 rotate-180" />
              </button>
              <h2 className="text-[0.9375rem] font-medium">{VIEW_TITLE}</h2>
            </span>
            <kbd className="twin-view-key" aria-hidden="true">
              {VIEW_ESCAPE_KEY}
            </kbd>
          </div>
          <div className="twin-view-group twin-view-group-first">
            <div className="twin-view-row">
              <span>{OUTLINES_ROW}</span>
              <Switch
                checked={scan.outlinesShown}
                onChange={scan.setOutlinesShown}
                label={OUTLINES_ROW}
                disabled={scan.outlinesLoad !== "ok"}
              />
            </div>
          </div>
          {scanSwitch === null ? null : (
            <div className="twin-view-group">
              <h3 className="twin-view-row text-muted-foreground">{SCAN_GROUP_LABEL}</h3>
              {scanSwitch}
            </div>
          )}
          {screenMode}
        </section>
      ) : (
        <>
          <section aria-labelledby="scan-volumes" className="flex flex-col gap-2">
            <h2 id="scan-volumes" className="text-[0.9375rem] font-medium">
              {VOLUMES_HEADING}
            </h2>
            <p className="text-muted-foreground text-xs">{outlinesMadeBy(sources)}</p>
            <ul className="divide-border flex flex-col divide-y">
              {manifest.organs.map((item) => {
                const here = (shapes[item.key]?.length ?? 0) > 0;
                const measured = !isAbsent(item) && !isCutOff(item);
                return (
                  <li key={item.key}>
                    <button
                      type="button"
                      aria-pressed={place.organ === item.key}
                      onMouseEnter={() => scan.setHovered(item.key)}
                      onMouseLeave={() => scan.setHovered(null)}
                      onFocus={() => scan.setHovered(item.key)}
                      onBlur={() => scan.setHovered(null)}
                      onClick={() => scan.pick(item.key)}
                      className="flex w-full items-center gap-3 py-2.5 text-left"
                    >
                      <i
                        aria-hidden="true"
                        className="inline-block size-2.5 shrink-0 rounded-full"
                        style={{ background: item.colour, opacity: here ? 1 : 0.45 }}
                      />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span
                          className={place.organ === item.key ? "font-medium" : undefined}
                        >
                          {item.label}
                        </span>
                        <span className="text-muted-foreground text-xs">
                          {item.outline_source === "model"
                            ? outlineFromModel(item.model?.name ?? "unnamed model")
                            : OUTLINE_FROM_DATASET}
                        </span>
                        {measured && partly.has(item.key) && (
                          <span className="text-muted-foreground text-xs">
                            {PARTLY_SHOWN}
                          </span>
                        )}
                      </span>
                      {isAbsent(item) ? (
                        <span className="text-muted-foreground text-right text-xs">
                          {NOT_IN_SCAN}
                        </span>
                      ) : isCutOff(item) || item.volume_ml === null ? (
                        <span className="text-muted-foreground max-w-[10rem] text-right text-xs">
                          {cutOff(item.cut_off ?? [])}
                        </span>
                      ) : (
                        <b className="text-sm font-medium tabular-nums">
                          {formatVolume(item.volume_ml)}
                        </b>
                      )}
                      <ChevronRight
                        aria-hidden="true"
                        className="text-muted-foreground size-4 shrink-0"
                      />
                    </button>
                  </li>
                );
              })}
            </ul>
            <p className="text-muted-foreground text-xs">{VOLUMES_NOTE}</p>
          </section>

          <details className="border-border group border-t pt-3 text-sm">
            <summary className="text-muted-foreground hover:text-foreground flex cursor-pointer list-none items-center justify-between gap-2">
              {SOURCE_HEADING}
              <ChevronRight
                aria-hidden="true"
                className="size-4 transition-transform group-open:rotate-90"
              />
            </summary>
            <div className="flex flex-col gap-2 pt-2">
              <p>{preparedNote(planes.map((p) => manifest.planes[p]?.step_mm ?? 0))}</p>
              <p className="text-muted-foreground text-xs">
                {credit(manifest.source.attribution, manifest.source.licence)}{" "}
                {manifest.source.dataset}, subject {manifest.source.subject}.
              </p>
              {manifest.source.citation && (
                <p className="text-muted-foreground text-xs">
                  {manifest.source.citation}
                </p>
              )}
            </div>
          </details>
        </>
      )}
      {/* Shown whichever face is open, View included. */}
      <p className="text-xs font-medium">{RESEARCH_ONLY}</p>
    </aside>
  );
};
