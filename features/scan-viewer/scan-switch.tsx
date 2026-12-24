"use client";

import { useRouter } from "next/navigation";

import { SegmentedControl } from "@/infrastructure/ui-kit/segmented-control";

import { SCAN_GROUP_LABEL, scanLabel } from "./scan-viewer-copy";

/** "Scan 1 / Scan 2": plain names for the installed scans; their dataset numbers stay in Source. */
export const ScanSwitch = ({
  ids,
  current,
}: {
  ids: readonly string[];
  current: string;
}) => {
  const router = useRouter();
  return (
    <SegmentedControl
      label={SCAN_GROUP_LABEL}
      size="sm"
      value={current}
      onChange={(id) => router.push(`/scans?scan=${encodeURIComponent(id)}`)}
      options={ids.map((id, i) => ({ value: id, label: scanLabel(i + 1) }))}
      className="w-fit"
    />
  );
};
