"use client";

import { CollapsiblePanel } from "@/infrastructure/ui-kit/collapsible-panel";
import { Legend } from "@/infrastructure/ui-kit/legend";

import { OVERLAYS_PANEL } from "./body-twin-copy";
import {
  OVERLAY_OPTIONS,
  overlayLegendItems,
  type OverlayToggles,
} from "./scan-overlays";

type Choices = Readonly<{
  overlays: OverlayToggles;
  onChange: (key: keyof OverlayToggles) => void;
}>;

/**
 * The tick boxes and their colour legend, with no frame of their own: inside the box below,
 * or in View › Anatomy on a scan (redesign step 2).
 */
export const ScanOverlayChoices = ({ overlays, onChange }: Choices) => (
  <fieldset className="min-w-0">
    <legend className="sr-only">{OVERLAYS_PANEL}</legend>
    {/* The box lives in a narrow side panel: as many columns as fit a whole
        label, never squeezed into four, so no label is cut. */}
    <div className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-1 text-xs">
      {OVERLAY_OPTIONS.map(({ key, label }) => (
        <label key={key} className="flex min-w-0 items-center gap-1">
          <input type="checkbox" checked={overlays[key]} onChange={() => onChange(key)} />
          {label}
        </label>
      ))}
    </div>
    <Legend items={overlayLegendItems()} className="mt-2 gap-y-1" />
  </fieldset>
);

/**
 * The scan's overlay tick boxes and their colour legend in a fold, where there is no 3D
 * view (and so no View to hold them). With a 3D view they sit in View › Anatomy, shown
 * only while Landmarks is on (`landmark-view.ts`): no boxes for dots nobody sees.
 */
export const ScanOverlayBox = ({
  open,
  onToggle,
  overlays,
  onChange,
}: Choices &
  Readonly<{
    open: boolean;
    onToggle: () => void;
  }>) => (
  <CollapsiblePanel
    label={OVERLAYS_PANEL}
    open={open}
    onToggle={onToggle}
    className="twin-panel mt-3"
  >
    <div className="px-1.5">
      <ScanOverlayChoices overlays={overlays} onChange={onChange} />
    </div>
  </CollapsiblePanel>
);
