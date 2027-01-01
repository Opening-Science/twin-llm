"use client";

import Link from "next/link";
import { useMemo } from "react";

import { Card } from "@/infrastructure/ui-kit/card";

import { formatVolume, isCutOff, type ScanManifest } from "./manifest";
import { type OrganOnScan, outlinesOf } from "./organ-on-scan";
import { ScanPicture } from "./scan-picture";
import {
  credit,
  cutOff,
  outlineFromModel,
  outlinesMadeBy,
  RESEARCH_ONLY,
  SCAN_INTRO,
  VOLUMES_HEADING,
  VOLUMES_NOTE,
} from "./scan-viewer-copy";
import { useScan } from "./use-scan";

/** From the one organ here to the whole scan on Scans. */
export const OPEN_WHOLE_SCAN = "Open the whole scan";

/** As tall as the 3D picture it takes turns with, less its own rows of controls. */
const MAX_HEIGHT = "max(15rem, 70svh - 13rem)";

/**
 * One organ on an open example scan, for the organ's own page: the slices with that organ
 * outlined and no other, opened where the organ is largest. Nothing is read from the scan
 * before this is drawn.
 */
export const OneOrganPicture = ({ manifest, keys }: OrganOnScan) => {
  // The viewer finds an organ by the twin's name for it, which both kidneys share and the
  // spleen has not: here each goes by its own key.
  const named = useMemo<ScanManifest>(
    () => ({
      ...manifest,
      organs: manifest.organs.map((organ) => ({ ...organ, twin_organ: organ.key })),
    }),
    [manifest],
  );
  const scan = useScan(named, keys[0] ?? null);
  const outlines = useMemo(() => outlinesOf(scan.outlines, keys), [scan.outlines, keys]);
  return (
    <ScanPicture
      // Of a pair neither is picked, so neither is drawn stronger.
      scan={{ ...scan, outlines, active: keys.length > 1 ? null : scan.active }}
      maxHeight={MAX_HEIGHT}
    />
  );
};

/** Beside that picture: the organ's size on the scan, whose scan it is, and its credit. */
export const OneOrganFacts = ({ manifest }: Pick<OrganOnScan, "manifest">) => (
  <Card as="section" className="flex flex-col gap-3">
    <h2 className="text-base font-medium">{VOLUMES_HEADING}</h2>
    <ul className="divide-border flex flex-col divide-y text-sm">
      {manifest.organs.map((organ) => (
        <li
          key={organ.key}
          className="flex items-baseline justify-between gap-3 py-2 first:pt-0 last:pb-0"
        >
          <span>{organ.label}</span>
          {isCutOff(organ) || organ.volume_ml === null ? (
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
      {manifest.source.dataset}, subject {manifest.source.subject}.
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
