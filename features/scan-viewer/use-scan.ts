"use client";

import { useCallback, useEffect, useState } from "react";

import {
  OUTLINES_FILE,
  outlinesSchema,
  type Plane,
  type ScanManifest,
  type ScanOutlines,
} from "./manifest";
import { fileUrl, type Load, loadOf } from "./scan-files";
import {
  afterPick,
  atSlice,
  biggestSlice,
  type ScanPlace,
  startPlace,
} from "./scan-view-state";

/**
 * One open scan, held by the page that shows it: the place in it (organ, direction and
 * slice), its outlines, and the organ under the pointer. The page hands the result to
 * `ScanPicture` and `ScanPanel`, and keeps the place while either is not drawn. One hook
 * is one scan: give the component that calls it the scan's id as its key.
 */
export const useScan = (manifest: ScanManifest, twinOrgan: string | null = null) => {
  const [place, setPlace] = useState<ScanPlace>(() => startPlace(manifest, twinOrgan));
  const [outlines, setOutlines] = useState<ScanOutlines | null>(null);
  const [outlinesShown, setOutlinesShown] = useState(true);
  const [fetchedLoad, setOutlinesLoad] = useState<Load>("loading");
  const hasOutlinesFile = OUTLINES_FILE in manifest.files;
  const outlinesLoad: Load = hasOutlinesFile ? fetchedLoad : "missing";
  const [hovered, setHovered] = useState<string | null>(null);
  // Read once, when the outlines arrive: the organ asked for in ?organ= at first.
  const [first] = useState(place);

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
          first.organ === null
            ? null
            : biggestSlice(parsed.data, first.plane, first.organ);
        if (best !== null) setPlace((now) => atSlice(now, best, first.plane));
      } catch {
        if (live) setOutlinesLoad("missing");
      }
    })();
    return () => {
      live = false;
    };
  }, [manifest.id, hasOutlinesFile, first]);

  const pick = useCallback(
    (key: string) => setPlace((now) => afterPick(now, key, outlines)),
    [outlines],
  );
  const showPlane = useCallback(
    (plane: Plane) => setPlace((now) => ({ ...now, plane })),
    [],
  );
  const showSlice = useCallback(
    (slice: number) => setPlace((now) => atSlice(now, slice)),
    [],
  );

  return {
    manifest,
    place,
    outlines,
    outlinesLoad,
    outlinesShown,
    /** The organ to draw stronger: the one under the pointer, else the picked one. */
    active: hovered ?? place.organ,
    pick,
    showPlane,
    showSlice,
    setHovered,
    setOutlinesShown,
  } as const;
};

export type OpenScan = ReturnType<typeof useScan>;
