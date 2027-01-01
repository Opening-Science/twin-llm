"use client";

import Link from "next/link";
import { useMemo, useState } from "react";

import { Card } from "@/infrastructure/ui-kit/card";

import {
  formatVolume,
  isAbsent,
  isCutOff,
  type Plane,
  type ScanManifest,
} from "./manifest";
import {
  type ChosenSlices,
  type OrganOnScan,
  outlinesOf,
  slicesShown,
} from "./organ-on-scan";
import { ScanPicture } from "./scan-picture";
import {
  credit,
  cutOff,
  EXAMPLE_CHIP,
  NOT_IN_SCAN,
  outlineFromModel,
  outlinesMadeBy,
  PARTLY_SHOWN,
  RESEARCH_ONLY,
  SCAN_INTRO,
  VOLUMES_HEADING,
  VOLUMES_NOTE,
} from "./scan-viewer-copy";
import { type OpenScan, useScan } from "./use-scan";

/** From the one organ here to the whole scan on Scans. */
export const OPEN_WHOLE_SCAN = "Open the whole scan";

/** As tall as the 3D picture it takes turns with, less its own rows of controls. */
const MAX_HEIGHT = "max(15rem, 70svh - 13rem)";

/**
 * An open scan as one organ's page shows it: that organ's outlines and no other, on the
 * slices `slicesShown` names. Of a pair neither is picked, so neither is drawn stronger.
 */
export const asOneOrgan = (
  scan: OpenScan,
  keys: readonly string[],
  chosen: ChosenSlices,
  choose: (plane: Plane, slice: number) => void,
): OpenScan => ({
  ...scan,
  outlines: outlinesOf(scan.outlines, keys),
  active: keys.length > 1 ? null : scan.active,
  place: {
    ...scan.place,
    slices: slicesShown(chosen, scan.outlines, keys[0] ?? null, scan.place.slices),
  },
  showSlice: (slice) => choose(scan.place.plane, slice),
});

/**
 * One organ on an open example scan, for the organ's own page: the slices with that organ
 * outlined and no other, opened where the organ is largest. No slice is read before this
 * is drawn.
 */
export const OneOrganPicture = ({ manifest }: Pick<OrganOnScan, "manifest">) => {
  const organs = useMemo(
    () => manifest.organs.filter((organ) => !isAbsent(organ)),
    [manifest],
  );
  // The viewer finds an organ by the twin's name for it, which both kidneys share and the
  // spleen has not: here each goes by its own key.
  const named = useMemo<ScanManifest>(
    () => ({
      ...manifest,
      organs: organs.map((organ) => ({ ...organ, twin_organ: organ.key })),
    }),
    [manifest, organs],
  );
  const keys = useMemo(() => organs.map((organ) => organ.key), [organs]);
  const scan = useScan(named, keys[0] ?? null);
  const [chosen, setChosen] = useState<ChosenSlices>({});
  const shown = useMemo(
    () =>
      asOneOrgan(scan, keys, chosen, (plane, slice) =>
        setChosen((now) => ({ ...now, [plane]: slice })),
      ),
    [scan, keys, chosen],
  );
  return (
    <div className="relative">
      {/* On the picture itself: on a phone the panel that says it stands further down. */}
      <span className="organ-scan-chip">{EXAMPLE_CHIP}</span>
      <ScanPicture scan={shown} maxHeight={MAX_HEIGHT} />
    </div>
  );
};

/** Beside that picture: the organ's size on the scan, whose scan it is, and its credit. */
export const OneOrganFacts = ({ manifest, partly }: OrganOnScan) => (
  <Card as="section" className="flex flex-col gap-3">
    <h2 className="text-base font-medium">{VOLUMES_HEADING}</h2>
    <ul className="divide-border flex flex-col divide-y text-sm">
      {manifest.organs.map((organ) => (
        <li
          key={organ.key}
          className="flex items-baseline justify-between gap-3 py-2 first:pt-0 last:pb-0"
        >
          <span className="flex min-w-0 flex-col">
            {organ.label}
            {partly.includes(organ.key) && !isCutOff(organ) ? (
              <span className="text-muted-foreground text-xs">{PARTLY_SHOWN}</span>
            ) : null}
          </span>
          {isAbsent(organ) ? (
            <span className="text-muted-foreground text-right text-xs">
              {NOT_IN_SCAN}
            </span>
          ) : isCutOff(organ) || organ.volume_ml === null ? (
            <span className="text-muted-foreground text-right text-xs">
              {cutOff(organ.cut_off ?? [])}
            </span>
          ) : (
            <b className="font-medium tabular-nums">{formatVolume(organ.volume_ml)}</b>
          )}
        </li>
      ))}
    </ul>
    <p className="text-sm">{SCAN_INTRO}</p>
    <p className="text-muted-foreground text-caption">
      {VOLUMES_NOTE}{" "}
      {[
        ...new Set(
          manifest.organs.map((organ) =>
            organ.outline_source === "model"
              ? `${outlineFromModel(organ.model?.name ?? "unnamed model")}.`
              : outlinesMadeBy(new Set(["dataset"])),
          ),
        ),
      ].join(" ")}
    </p>
    <p className="text-muted-foreground text-caption">
      {credit(manifest.source.attribution, manifest.source.licence)}{" "}
      {manifest.source.dataset}, subject {manifest.source.subject}.{" "}
      {manifest.source.citation}
    </p>
    <Link
      href={`/scans?${new URLSearchParams({ scan: manifest.id }).toString()}`}
      className="text-sm underline underline-offset-2"
    >
      {OPEN_WHOLE_SCAN}
    </Link>
    <p className="text-xs font-medium">{RESEARCH_ONLY}</p>
  </Card>
);
