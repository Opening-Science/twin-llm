import { CT_REFERENCE_LABEL, LAYER_LABEL } from "./anatomy-copy";

/** The views the switch can offer: the body, its organs, the CT reference in 3D, CT slices. */
export type BodyView = "scan" | "organs" | "ct" | "slices";

export const SLICES_LABEL = "Slices";
const SWITCH_LABEL = "Body or organs";
const SWITCH_LABEL_WITH_SLICES = "Body, organs or slices";

const VIEW_LABEL: Readonly<Record<BodyView, string>> = {
  scan: LAYER_LABEL.scan,
  organs: LAYER_LABEL.organs,
  ct: CT_REFERENCE_LABEL,
  slices: SLICES_LABEL,
};

/** Finds a view's button, so focus stays on the switch when the other view draws it. */
export const viewButton = (root: ParentNode, view: BodyView): HTMLElement | null =>
  root.querySelector<HTMLElement>(`[data-body-view="${view}"]`);

/**
 * The one switch between the picture's views. The 3D body and Slices each draw it at the
 * top of their own panel, so it stays in the same place whichever shows.
 */
export const BodyViewSwitch = ({
  views,
  shown,
  onChoose,
  disabled = [],
}: Readonly<{
  views: readonly BodyView[];
  shown: BodyView | null;
  onChoose: (view: BodyView) => void;
  disabled?: readonly BodyView[];
}>) => (
  <div
    role="group"
    aria-label={views.includes("slices") ? SWITCH_LABEL_WITH_SLICES : SWITCH_LABEL}
    className={`grid gap-1 ${
      { 3: "grid-cols-3", 4: "grid-cols-4" }[views.length] ?? "grid-cols-2"
    }`}
  >
    {views.map((view) => (
      <button
        key={view}
        type="button"
        data-body-view={view}
        className="chip"
        aria-pressed={view === shown}
        disabled={disabled.includes(view)}
        onClick={() => onChoose(view)}
      >
        {VIEW_LABEL[view]}
      </button>
    ))}
  </div>
);
