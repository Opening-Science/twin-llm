"use client";

import { CollapsiblePanel } from "@/infrastructure/ui-kit/collapsible-panel";
import { Legend } from "@/infrastructure/ui-kit/legend";

import { OVERLAYS_PANEL } from "./body-twin-copy";
import {
  OVERLAY_OPTIONS,
  overlayLegendItems,
  type OverlayToggles,
} from "./scan-overlays";

/**
 * The scan's overlay tick boxes and their colour legend. Shown only while
 * Landmarks is on (`landmark-view.ts`): no boxes for dots nobody sees.
 */
export const ScanOverlayBox = ({
  open,
  onToggle,
  overlays,
  onChange,
}: Readonly<{
  open: boolean;
  onToggle: () => void;
  overlays: OverlayToggles;
  onChange: (key: keyof OverlayToggles) => void;
}>) => (
  <CollapsiblePanel
    label={OVERLAYS_PANEL}
    open={open}
    onToggle={onToggle}
    className="twin-panel mt-3"
  >
    <fieldset className="px-1.5">
      <legend className="sr-only">{OVERLAYS_PANEL}</legend>
      {/* The box lives in a narrow side panel: as many columns as fit a whole
          label, never squeezed into four, so no label is cut. */}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-1 text-xs">
        {OVERLAY_OPTIONS.map(({ key, label }) => (
          <label key={key} className="flex min-w-0 items-center gap-1">
            <input
              type="checkbox"
              checked={overlays[key]}
              onChange={() => onChange(key)}
            />
            {label}
          </label>
        ))}
      </div>
      <Legend items={overlayLegendItems()} className="mt-2 gap-y-1" />
    </fieldset>
  </CollapsiblePanel>
);
