"use client";

import { BodyViewSwitch } from "@/features/digital-twin/anatomy/body-view-switch";
import { useBodySlices } from "@/features/digital-twin/body-slices";
import type { ScanManifest } from "@/features/scan-viewer/manifest";
import { SlicesView } from "@/features/scan-viewer/slices-view";

const VIEWS = ["scan", "organs", "slices"] as const;

/** Joins the scan viewer to the Body page: the two are features apart, so the route does it. */
export const SlicesOnBody = ({ scans }: Readonly<{ scans: readonly ScanManifest[] }>) => {
  const slices = useBodySlices();
  if (slices === null) return null;
  return (
    <SlicesView
      scans={scans}
      opening={slices}
      viewSwitch={(organ) => (
        <BodyViewSwitch
          views={VIEWS}
          shown="slices"
          disabled={slices.organsHere ? [] : ["organs"]}
          onChoose={(view) => {
            if (view === "scan" || view === "organs") slices.leave(view, organ);
          }}
        />
      )}
    />
  );
};
