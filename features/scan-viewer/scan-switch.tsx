"use client";

import { Check } from "lucide-react";
import { useRouter } from "next/navigation";

import { SCAN_GROUP_LABEL, scanLabel } from "./scan-viewer-copy";

export type ScanChoice = Readonly<{
  id: string;
  /** The one organ measured in it, when only one is ("heart only"); else null. */
  only: string | null;
}>;

/**
 * "Example 1, Example 2, heart only…": plain names for the installed scans, one row
 * each in View; their dataset numbers stay in Source.
 */
export const ScanSwitch = ({
  scans,
  current,
  onChoose,
}: {
  scans: readonly ScanChoice[];
  current: string;
  /** Opens the scan in place; without it, the scans page opens it by its address. */
  onChoose?: (id: string) => void;
}) => {
  const router = useRouter();
  return (
    <div role="group" aria-label={SCAN_GROUP_LABEL} className="flex flex-col">
      {scans.map((scan, i) => {
        const chosen = scan.id === current;
        return (
          <button
            key={scan.id}
            type="button"
            data-scan={scan.id}
            aria-pressed={chosen}
            onClick={() => {
              if (chosen) return;
              if (onChoose) onChoose(scan.id);
              else router.push(`/scans?scan=${encodeURIComponent(scan.id)}`);
            }}
            className="twin-view-row twin-view-row-button"
          >
            <span className={chosen ? "font-medium" : undefined}>
              {scanLabel(i + 1, scan.only)}
            </span>
            {chosen ? <Check aria-hidden="true" className="size-4" /> : null}
          </button>
        );
      })}
    </div>
  );
};
