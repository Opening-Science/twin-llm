"use client";

import { ChevronRight, SlidersHorizontal } from "lucide-react";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from "react";

import { SegmentedControl } from "@/infrastructure/ui-kit/segmented-control";
import { Switch } from "@/infrastructure/ui-kit/switch";

import {
  formatVolume,
  isAbsent,
  isCutOff,
  OUTLINES_FILE,
  outlinesAt,
  outlinesSchema,
  type Plane,
  polygonPoints,
  type ScanManifest,
  type ScanOutlines,
  shownPlanes,
  sliceFile,
} from "./manifest";
import {
  credit,
  cutOff,
  NOT_IN_SCAN,
  OUTLINE_FROM_DATASET,
  outlineFromModel,
  OUTLINES_MISMATCH,
  OUTLINES_LOADING,
  OUTLINES_MISSING,
  OUTLINES_ROW,
  outlinesMadeBy,
  PARTLY_SHOWN,
  PLANE_GROUP_LABEL,
  PLANE_LABELS,
  preparedNote,
  RESEARCH_ONLY,
  SCAN_GROUP_LABEL,
  SIDE_LEFT,
  SIDE_NOTE,
  SIDE_RIGHT,
  SLICE_LABEL,
  SCAN_FILES_OFF,
  SLICE_MISMATCH,
  SLICE_MISSING,
  sliceCount,
  sliceDistance,
  sliceStatus,
  SOURCE_HEADING,
  VIEW_BACK,
  VIEW_BUTTON,
  VIEW_ESCAPE_KEY,
  VIEW_TITLE,
  VOLUMES_HEADING,
  VOLUMES_NOTE,
} from "./scan-viewer-copy";
import {
  biggestSlice,
  escapeClosesView,
  pickOrgan,
  viewAfter,
  type ViewPress,
} from "./scan-view-state";

export type Load = "loading" | "ok" | "mismatch" | "missing" | "off";

const fileUrl = (id: string, path: string): string =>
  `/api/scans/${encodeURIComponent(id)}/${path.split("/").map(encodeURIComponent).join("/")}`;

/**
 * 409 means the server refused a file whose SHA-256 did not match the manifest,
 * 403 that CT scans were switched off after this page was opened.
 */
export const loadOf = ({ status, ok }: Pick<Response, "status" | "ok">): Load =>
  status === 409 ? "mismatch" : status === 403 ? "off" : ok ? "ok" : "missing";

/** Why the slice is not shown; null while there is nothing to say. */
export const sliceNote = (load: Load): string | null => {
  if (load === "off") return SCAN_FILES_OFF;
  if (load === "mismatch") return SLICE_MISMATCH;
  return load === "missing" ? SLICE_MISSING : null;
};

const failureOf = async (url: string): Promise<Load> => {
  try {
    return loadOf(await fetch(url, { method: "GET", cache: "no-store" }));
  } catch {
    return "missing";
  }
};

/** The same for the outlines. */
export const outlinesNote = (load: Load): string | null => {
  if (load === "off") return SCAN_FILES_OFF;
  if (load === "mismatch") return OUTLINES_MISMATCH;
  return load === "missing" ? OUTLINES_MISSING : null;
};

/** Organs whole in the scan whose outline reaches the first or last axial slice shown. */
export const partlyShown = (
  outlines: ScanOutlines | null,
  count: number | undefined,
): ReadonlySet<string> => {
  const axial = outlines?.axial;
  if (!axial || count === undefined) return new Set();
  return new Set([
    ...Object.keys(axial["0"] ?? {}),
    ...Object.keys(axial[String(count - 1)] ?? {}),
  ]);
};

/**
 * One scan in the redesign's layout (drawing 4-scan-page): the picture on black, two
 * thirds wide, with the direction on top and View and the slice slider below; the
 * organs one third wide beside it. View turns that panel to its second face (outlines,
 * which scan, the screen's medical imaging mode), as on Body; ‹ and Escape turn it back.
 */
export const ScanViewer = ({
  manifest,
  organ = null,
  scanSwitch = null,
  screenMode = null,
  viewOpenAtStart = false,
}: {
  manifest: ScanManifest;
  /** The twin's organ key from ?organ=; an unknown key selects nothing. */
  organ?: string | null;
  /** The installed scans as View rows, when there is more than one. */
  scanSwitch?: ReactNode;
  /** The medical imaging mode, drawn bare inside View. */
  screenMode?: ReactNode;
  /** Draw View open from the start (for tests of the open face). */
  viewOpenAtStart?: boolean;
}) => {
  const planes = shownPlanes(manifest);
  const [plane, setPlane] = useState<Plane>(planes[0] ?? "axial");
  const [indexes, setIndexes] = useState<Record<Plane, number>>(() => ({
    axial: Math.floor((manifest.planes.axial?.count ?? 1) / 2),
    coronal: Math.floor((manifest.planes.coronal?.count ?? 1) / 2),
  }));
  const [outlinesShown, setOutlinesShown] = useState(true);
  const [outlines, setOutlines] = useState<ScanOutlines | null>(null);
  const [fetchedLoad, setOutlinesLoad] = useState<Load>("loading");
  const hasOutlinesFile = OUTLINES_FILE in manifest.files;
  const outlinesLoad: Load = hasOutlinesFile ? fetchedLoad : "missing";
  // The load state belongs to one slice's address; a new address starts as loading.
  const [sliceState, setSliceState] = useState<{ url: string | null; load: Load }>({
    url: null,
    load: "loading",
  });
  const [selected, setSelected] = useState<string | null>(
    () =>
      manifest.organs.find((o) => organ !== null && o.twin_organ === organ)?.key ?? null,
  );
  const [hovered, setHovered] = useState<string | null>(null);
  const active = hovered ?? selected;
  const [viewOpen, setViewOpen] = useState(viewOpenAtStart);
  const viewButton = useRef<HTMLButtonElement>(null);
  const face = useRef<HTMLElement>(null);
  const back = useRef<HTMLButtonElement>(null);

  const viewId = useId();
  const info = manifest.planes[plane];
  const index = indexes[plane];
  const slicePath = info ? sliceFile(info, index) : null;
  const sliceUrl = slicePath ? fileUrl(manifest.id, slicePath) : null;
  const sliceLoad: Load = sliceState.url === sliceUrl ? sliceState.load : "loading";
  const setSliceLoad = (load: Load) => setSliceState({ url: sliceUrl, load });
  // Read once, when the outlines arrive: the organ asked for in ?organ= at first.
  const [firstSelected] = useState(selected);
  const [firstPlane] = useState(plane);

  useEffect(() => {
    if (!hasOutlinesFile) return;
    let live = true;
    const url = fileUrl(manifest.id, OUTLINES_FILE);
    (async () => {
      try {
        const response = await fetch(url);
        if (!live) return;
        const load = loadOf(response);
        if (load !== "ok") return setOutlinesLoad(load);
        const parsed = outlinesSchema.safeParse(await response.json());
        if (!live) return;
        if (!parsed.success) return setOutlinesLoad("missing");
        setOutlines(parsed.data);
        setOutlinesLoad("ok");
        // Opened for one organ: start on the slice where it is largest.
        const best =
          firstSelected === null
            ? null
            : biggestSlice(parsed.data, firstPlane, firstSelected);
        if (best !== null) setIndexes((current) => ({ ...current, [firstPlane]: best }));
      } catch {
        if (live) setOutlinesLoad("missing");
      }
    })();
    return () => {
      live = false;
    };
  }, [manifest.id, hasOutlinesFile, firstSelected, firstPlane]);

  // One press turns the panel; focus goes where viewAfter says (‹ is focused once View is drawn).
  const press = useCallback(
    (what: ViewPress) => {
      const next = viewAfter(viewOpen, what);
      setViewOpen(next.open);
      if (next.focus === "view-button")
        viewButton.current?.focus({ preventScroll: true });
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

  // View opens with focus on ‹, in sight.
  useEffect(() => {
    if (!viewOpen) return;
    face.current?.scrollIntoView({ block: "nearest" });
    back.current?.focus({ preventScroll: true });
  }, [viewOpen]);

  // Escape anywhere inside View turns the panel back (a listener: the section is not a control).
  useEffect(() => {
    const node = face.current;
    if (!viewOpen || !node) return;
    node.addEventListener("keydown", onEscape);
    return () => node.removeEventListener("keydown", onEscape);
  }, [viewOpen, onEscape]);

  const shapes = useMemo(
    () => outlinesAt(outlines, plane, index),
    [outlines, plane, index],
  );
  const sources = useMemo(
    () => new Set(manifest.organs.map((o) => o.outline_source)),
    [manifest.organs],
  );
  const colours = useMemo(
    () => new Map(manifest.organs.map((o) => [o.key, o.colour])),
    [manifest.organs],
  );
  const partly = useMemo(
    () => partlyShown(outlines, manifest.planes.axial?.count),
    [outlines, manifest.planes.axial?.count],
  );

  if (!info || !sliceUrl) return null;

  const widthMm = info.width_px * info.pixel_mm[0];
  const heightMm = info.height_px * info.pixel_mm[1];
  const drawOutlines = outlinesShown && outlinesLoad === "ok";
  const spoken = sliceStatus(index, info.count, index * info.step_mm);

  // Picking an organ opens the slice where it is largest; picking it again lets it go.
  const pick = (key: string) => {
    const next = pickOrgan(selected, key, outlines, plane);
    setSelected(next.selected);
    const slice = next.slice;
    if (slice !== null) setIndexes((current) => ({ ...current, [plane]: slice }));
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(19rem,1fr)]">
      <div className="flex min-w-0 flex-col gap-3">
        <figure className="flex flex-col gap-2">
          <div className="scan-stage dark">
            <div className="flex items-center justify-between gap-3">
              {planes.length > 1 ? (
                <SegmentedControl
                  label={PLANE_GROUP_LABEL}
                  size="sm"
                  value={plane}
                  onChange={setPlane}
                  options={planes.map((p) => ({ value: p, label: PLANE_LABELS[p] }))}
                />
              ) : (
                <span className="text-muted-foreground text-sm">
                  {PLANE_LABELS[plane]}
                </span>
              )}
            </div>

            <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
              <span className="text-muted-foreground text-sm">{SIDE_RIGHT}</span>
              <div
                // The room left above and below the picture: more on a phone, where the
                // title and the panel's first lines take a larger share of the screen.
                className="relative mx-auto overflow-hidden bg-black [--scan-room:30rem] max-sm:[--scan-room:36rem]"
                // As wide as the column, but never taller than the screen leaves room for,
                // so the slice control below stays on the first screen.
                style={{
                  aspectRatio: `${widthMm} / ${heightMm}`,
                  width: `min(100%, calc((100dvh - var(--scan-room)) * ${widthMm / heightMm}))`,
                }}
              >
                {sliceNote(sliceLoad) !== null ? (
                  <p
                    role="status"
                    className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-white"
                  >
                    {sliceNote(sliceLoad)}
                  </p>
                ) : (
                  // A prepared, windowed picture served by this app; next/image would re-encode it.
                  // onLoad and onError only track loading; the picture itself is not a control.
                  // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/no-noninteractive-element-interactions
                  <img
                    key={sliceUrl}
                    // A picture already loaded before the page came alive fires no load
                    // event, so a cached slice is counted here as well.
                    ref={(img) => {
                      if (
                        img?.complete &&
                        img.naturalWidth > 0 &&
                        sliceLoad === "loading"
                      ) {
                        setSliceLoad("ok");
                      }
                    }}
                    src={sliceUrl}
                    alt={`${PLANE_LABELS[plane]}, ${spoken}`}
                    className="absolute inset-0 size-full"
                    style={{ imageRendering: "auto" }}
                    onLoad={() => setSliceLoad("ok")}
                    onError={() => {
                      void failureOf(sliceUrl).then((load) =>
                        setSliceLoad(load === "ok" ? "missing" : load),
                      );
                    }}
                  />
                )}
                {drawOutlines && sliceLoad === "ok" && (
                  <svg
                    viewBox={`0 0 ${info.width_px} ${info.height_px}`}
                    preserveAspectRatio="none"
                    className="pointer-events-none absolute inset-0 size-full"
                    aria-hidden="true"
                  >
                    {Object.entries(shapes).map(([key, polys]) =>
                      polys.map((poly, i) => (
                        <polygon
                          key={`${key}-${i}`}
                          points={polygonPoints(poly)}
                          fill={colours.get(key) ?? "#ffffff"}
                          fillOpacity={active === key ? 0.35 : 0.12}
                          stroke={colours.get(key) ?? "#ffffff"}
                          strokeWidth={active === key ? 2.5 : 1.25}
                          vectorEffect="non-scaling-stroke"
                        />
                      )),
                    )}
                  </svg>
                )}
              </div>
              <span className="text-muted-foreground text-sm">{SIDE_LEFT}</span>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <button
                ref={viewButton}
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
              <input
                type="range"
                aria-label={SLICE_LABEL}
                aria-valuetext={spoken}
                title={spoken}
                min={0}
                max={info.count - 1}
                step={1}
                value={index}
                onChange={(event) =>
                  setIndexes((current) => ({
                    ...current,
                    [plane]: Number(event.target.value),
                  }))
                }
                className="min-w-32 flex-1 accent-current"
              />
              <span className="text-sm tabular-nums">
                {sliceCount(index, info.count)}
                <span aria-hidden="true" className="text-muted-foreground">
                  {" · "}
                  {sliceDistance(index * info.step_mm)}
                </span>
              </span>
            </div>
          </div>
          <figcaption className="text-muted-foreground text-xs">{SIDE_NOTE}</figcaption>
        </figure>

        {outlinesShown && outlinesLoad === "loading" && (
          <p role="status" className="text-muted-foreground text-sm">
            {OUTLINES_LOADING}
          </p>
        )}
        {outlinesNote(outlinesLoad) !== null && (
          <p role="status" className="text-sm">
            {outlinesNote(outlinesLoad)}
          </p>
        )}
      </div>

      <aside className="surface p-panel flex min-w-0 flex-col gap-4 self-start">
        {viewOpen ? (
          // Not a named region: the View button and the heading already say "View".
          <section id={viewId} ref={face} className="twin-view-face">
            <div className="twin-view-row">
              <span className="flex items-center gap-2">
                <button
                  ref={back}
                  type="button"
                  aria-label={VIEW_BACK}
                  onClick={() => press("back")}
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
                  checked={outlinesShown}
                  onChange={setOutlinesShown}
                  label={OUTLINES_ROW}
                  disabled={outlinesLoad !== "ok"}
                />
              </div>
            </div>
            {scanSwitch === null ? null : (
              <div className="twin-view-group">
                <h3 className="twin-view-row text-muted-foreground">
                  {SCAN_GROUP_LABEL}
                </h3>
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
                        aria-pressed={selected === item.key}
                        onMouseEnter={() => setHovered(item.key)}
                        onMouseLeave={() => setHovered(null)}
                        onFocus={() => setHovered(item.key)}
                        onBlur={() => setHovered(null)}
                        onClick={() => pick(item.key)}
                        className="flex w-full items-center gap-3 py-2.5 text-left"
                      >
                        <i
                          aria-hidden="true"
                          className="inline-block size-2.5 shrink-0 rounded-full"
                          style={{ background: item.colour, opacity: here ? 1 : 0.45 }}
                        />
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span
                            className={selected === item.key ? "font-medium" : undefined}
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
    </div>
  );
};
