"use client";

import { type ReactNode, useMemo, useState } from "react";

import { SegmentedControl } from "@/infrastructure/ui-kit/segmented-control";

import { outlinesAt, polygonPoints, shownPlanes, sliceFile } from "./manifest";
import { failureOf, fileUrl, type Load, outlinesNote, sliceNote } from "./scan-files";
import {
  OUTLINES_LOADING,
  PLANE_GROUP_LABEL,
  PLANE_LABELS,
  SIDE_LEFT,
  SIDE_NOTE,
  SIDE_RIGHT,
  SLICE_LABEL,
  sliceCount,
  sliceDistance,
  sliceStatus,
} from "./scan-viewer-copy";
import type { OpenScan } from "./use-scan";

/**
 * The scan's picture on black: the direction on top, one slice with its outlines and the
 * person's sides beside it, and the slice slider below. It fills the width it is given;
 * the page says how tall the slice may be, as only the page knows what stands around it.
 */
export const ScanPicture = ({
  scan,
  maxHeight,
  viewButton = null,
}: {
  scan: OpenScan;
  /** The most height the slice may take: a CSS length or a sum of them, e.g. "60dvh". */
  maxHeight: string;
  /** Turns the panel, where the page draws one; it sits before the slider. */
  viewButton?: ReactNode;
}) => {
  const { manifest, place, outlines, outlinesLoad, outlinesShown, active } = scan;
  const { plane } = place;
  const planes = shownPlanes(manifest);
  const info = manifest.planes[plane];
  const index = place.slices[plane];
  const sliceUrl = info ? fileUrl(manifest.id, sliceFile(info, index)) : null;
  // The load state belongs to one slice's address; a new address starts as loading.
  const [sliceState, setSliceState] = useState<{ url: string | null; load: Load }>({
    url: null,
    load: "loading",
  });
  const sliceLoad: Load = sliceState.url === sliceUrl ? sliceState.load : "loading";
  const setSliceLoad = (load: Load) => setSliceState({ url: sliceUrl, load });

  const shapes = useMemo(
    () => outlinesAt(outlines, plane, index),
    [outlines, plane, index],
  );
  const colours = useMemo(
    () => new Map(manifest.organs.map((o) => [o.key, o.colour])),
    [manifest.organs],
  );

  if (!info || !sliceUrl) return null;

  const widthMm = info.width_px * info.pixel_mm[0];
  const heightMm = info.height_px * info.pixel_mm[1];
  const drawOutlines = outlinesShown && outlinesLoad === "ok";
  const spoken = sliceStatus(index, info.count, index * info.step_mm);

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <figure className="flex flex-col gap-2">
        <div className="scan-stage dark">
          <div className="flex items-center justify-between gap-3">
            {planes.length > 1 ? (
              <SegmentedControl
                label={PLANE_GROUP_LABEL}
                size="sm"
                value={plane}
                onChange={scan.showPlane}
                options={planes.map((p) => ({ value: p, label: PLANE_LABELS[p] }))}
              />
            ) : (
              <span className="text-muted-foreground text-sm">{PLANE_LABELS[plane]}</span>
            )}
          </div>

          <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3">
            <span className="text-muted-foreground text-sm">{SIDE_RIGHT}</span>
            <div
              className="relative mx-auto overflow-hidden bg-black"
              // As wide as the column, but never taller than the page allows,
              // so the slice control below stays on the first screen.
              style={{
                aspectRatio: `${widthMm} / ${heightMm}`,
                width: `min(100%, calc((${maxHeight}) * ${widthMm / heightMm}))`,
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
            {viewButton}
            <input
              type="range"
              aria-label={SLICE_LABEL}
              aria-valuetext={spoken}
              title={spoken}
              min={0}
              max={info.count - 1}
              step={1}
              value={index}
              onChange={(event) => scan.showSlice(Number(event.target.value))}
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
  );
};
