"use client";

import { useEffect, useId, useMemo, useState } from "react";

import { SegmentedControl } from "@/infrastructure/ui-kit/segmented-control";
import { buttonClassName } from "@/infrastructure/ui-kit/button";

import {
  formatVolume,
  isAbsent,
  isCutOff,
  OUTLINES_FILE,
  outlinesAt,
  outlinesSchema,
  type Plane,
  polygonArea,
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
  HIDE_OUTLINES,
  OUTLINE_FROM_DATASET,
  outlineFromModel,
  OUTLINES_MISMATCH,
  OUTLINES_LOADING,
  OUTLINES_MISSING,
  outlinesMadeBy,
  PLANE_GROUP_LABEL,
  PLANE_LABELS,
  preparedNote,
  RESEARCH_ONLY,
  SHOW_OUTLINES,
  SIDE_LEFT,
  SIDE_NOTE,
  SIDE_RIGHT,
  SLICE_LABEL,
  SLICE_MISMATCH,
  SLICE_MISSING,
  sliceStatus,
  SOURCE_HEADING,
  VOLUMES_HEADING,
  VOLUMES_NOTE,
} from "./scan-viewer-copy";

/** The slice where an organ's outline covers the most area, or null if it is never outlined. */
export const biggestSlice = (
  outlines: ScanOutlines,
  plane: Plane,
  key: string,
): number | null => {
  let best: number | null = null;
  let bestArea = 0;
  for (const [slice, organs] of Object.entries(outlines[plane] ?? {})) {
    const area = (organs[key] ?? []).reduce((sum, poly) => sum + polygonArea(poly), 0);
    if (area > bestArea) {
      bestArea = area;
      best = Number(slice);
    }
  }
  return best;
};

type Load = "loading" | "ok" | "mismatch" | "missing";

const fileUrl = (id: string, path: string): string =>
  `/api/scans/${encodeURIComponent(id)}/${path.split("/").map(encodeURIComponent).join("/")}`;

/** 409 means the server refused a file whose SHA-256 did not match the manifest. */
const failureOf = async (url: string): Promise<Load> => {
  try {
    const response = await fetch(url, { method: "GET", cache: "no-store" });
    return response.status === 409 ? "mismatch" : response.ok ? "ok" : "missing";
  } catch {
    return "missing";
  }
};

export const ScanViewer = ({
  manifest,
  organ = null,
}: {
  manifest: ScanManifest;
  /** The twin's organ key from ?organ=; an unknown key selects nothing. */
  organ?: string | null;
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

  const sliderId = useId();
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
        if (response.status === 409) return setOutlinesLoad("mismatch");
        if (!response.ok) return setOutlinesLoad("missing");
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

  if (!info || !sliceUrl) return null;

  const widthMm = info.width_px * info.pixel_mm[0];
  const heightMm = info.height_px * info.pixel_mm[1];
  const drawOutlines = outlinesShown && outlinesLoad === "ok";

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(16rem,2fr)]">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {planes.length > 1 ? (
            <SegmentedControl
              label={PLANE_GROUP_LABEL}
              size="sm"
              value={plane}
              onChange={setPlane}
              options={planes.map((p) => ({ value: p, label: PLANE_LABELS[p] }))}
            />
          ) : (
            <span className="text-muted-foreground text-sm">{PLANE_LABELS[plane]}</span>
          )}
          <button
            type="button"
            aria-pressed={!outlinesShown}
            disabled={outlinesLoad !== "ok"}
            onClick={() => setOutlinesShown((shown) => !shown)}
            className={buttonClassName({ variant: "secondary", size: "sm" })}
          >
            {outlinesShown ? HIDE_OUTLINES : SHOW_OUTLINES}
          </button>
        </div>

        <figure className="flex flex-col gap-2">
          <div
            // The room left above and below the picture: more on a phone, where the
            // title and switches take a larger share of the screen.
            className="relative mx-auto overflow-hidden rounded-md bg-black [--scan-room:28rem] max-sm:[--scan-room:38rem]"
            // As wide as the column, but never taller than the screen leaves room for,
            // so the slice control below stays on the first screen.
            style={{
              aspectRatio: `${widthMm} / ${heightMm}`,
              width: `min(100%, calc((100dvh - var(--scan-room)) * ${widthMm / heightMm}))`,
            }}
          >
            {sliceLoad === "mismatch" || sliceLoad === "missing" ? (
              <p
                role="status"
                className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-white"
              >
                {sliceLoad === "mismatch" ? SLICE_MISMATCH : SLICE_MISSING}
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
                  if (img?.complete && img.naturalWidth > 0 && sliceLoad === "loading") {
                    setSliceLoad("ok");
                  }
                }}
                src={sliceUrl}
                alt={`${PLANE_LABELS[plane]}, ${sliceStatus(index, info.count, index * info.step_mm)}`}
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
            <span className="pointer-events-none absolute top-2 left-2 text-xs text-white/80">
              {SIDE_RIGHT}
            </span>
            <span className="pointer-events-none absolute top-2 right-2 text-xs text-white/80">
              {SIDE_LEFT}
            </span>
          </div>
          <figcaption className="text-muted-foreground text-xs">{SIDE_NOTE}</figcaption>
        </figure>

        <div className="flex flex-col gap-1 text-sm">
          <span className="flex justify-between">
            <label htmlFor={sliderId}>{SLICE_LABEL}</label>
            <span className="text-muted-foreground font-mono text-xs">
              {sliceStatus(index, info.count, index * info.step_mm)}
            </span>
          </span>
          <input
            id={sliderId}
            type="range"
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
            className="w-full accent-current"
          />
        </div>

        {outlinesShown && outlinesLoad === "loading" && (
          <p role="status" className="text-muted-foreground text-sm">
            {OUTLINES_LOADING}
          </p>
        )}
        {outlinesLoad === "mismatch" && (
          <p role="status" className="text-sm">
            {OUTLINES_MISMATCH}
          </p>
        )}
        {outlinesLoad === "missing" && (
          <p role="status" className="text-sm">
            {OUTLINES_MISSING}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-5">
        <section aria-labelledby="scan-volumes" className="flex flex-col gap-2">
          <h2 id="scan-volumes" className="text-eyebrow">
            {VOLUMES_HEADING}
          </h2>
          <p className="text-muted-foreground text-xs">{outlinesMadeBy(sources)}</p>
          <ul className="divide-border flex flex-col divide-y">
            {manifest.organs.map((item) => {
              const here = (shapes[item.key]?.length ?? 0) > 0;
              return (
                <li key={item.key}>
                  <button
                    type="button"
                    aria-pressed={selected === item.key}
                    onMouseEnter={() => setHovered(item.key)}
                    onMouseLeave={() => setHovered(null)}
                    onFocus={() => setHovered(item.key)}
                    onBlur={() => setHovered(null)}
                    onClick={() =>
                      setSelected((current) => (current === item.key ? null : item.key))
                    }
                    className="flex w-full items-center justify-between gap-3 py-2 text-left"
                  >
                    <span className="flex min-w-0 flex-col">
                      <span className="flex items-center gap-2">
                        <i
                          aria-hidden="true"
                          className="inline-block size-3 shrink-0 rounded-full"
                          style={{ background: item.colour, opacity: here ? 1 : 0.45 }}
                        />
                        <span>{item.label}</span>
                      </span>
                      {sources.size > 1 && (
                        <span className="text-muted-foreground text-xs">
                          {item.outline_source === "model"
                            ? outlineFromModel(item.model?.name ?? "unnamed model")
                            : OUTLINE_FROM_DATASET}
                        </span>
                      )}
                    </span>
                    {isAbsent(item) ? (
                      <span className="text-muted-foreground text-right text-xs">
                        {NOT_IN_SCAN}
                      </span>
                    ) : isCutOff(item) || item.volume_ml === null ? (
                      <span className="text-muted-foreground max-w-[12rem] text-right text-xs">
                        {cutOff(item.cut_off ?? [])}
                      </span>
                    ) : (
                      <b className="font-mono text-sm font-medium">
                        {formatVolume(item.volume_ml)}
                      </b>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="text-muted-foreground text-xs">{VOLUMES_NOTE}</p>
        </section>

        <section aria-labelledby="scan-source" className="flex flex-col gap-2 text-sm">
          <h2 id="scan-source" className="text-eyebrow">
            {SOURCE_HEADING}
          </h2>
          <p>{preparedNote(planes.map((p) => manifest.planes[p]?.step_mm ?? 0))}</p>
          <p className="font-medium">{RESEARCH_ONLY}</p>
          <p className="text-muted-foreground text-xs">
            {credit(manifest.source.attribution, manifest.source.licence)}{" "}
            {manifest.source.dataset}, subject {manifest.source.subject}.
          </p>
          {manifest.source.citation && (
            <p className="text-muted-foreground text-xs">{manifest.source.citation}</p>
          )}
        </section>
      </div>
    </div>
  );
};
