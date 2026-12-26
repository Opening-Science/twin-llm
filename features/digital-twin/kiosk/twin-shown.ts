import { type AtlasId } from "@/packages/anatomy/manifest";

import { type SweepShows } from "../anatomy/sweep-step";

/**
 * Which bake of the synthetic demo body the view loads: the static one, made
 * by open-twin-xr, or the one with a skeleton for walking, made by TwinLLM.
 * NOTICE names each maker, so the credit has to know which is drawn.
 */
export type DemoBake = "static" | "rigged";

/**
 * What the twin draws now, for its credits (#1283): the demo body, the
 * atlas of the organs, or both while one gives way to the other.
 */
export type TwinShown = Readonly<{ body: DemoBake | null; organs: AtlasId | null }>;

export const NOTHING_SHOWN: TwinShown = Object.freeze({ body: null, organs: null });

/**
 * From the body's load, the atlas's load and what the sweep last drew. A
 * body that has not loaded, or failed, is not credited, and neither are
 * organs that are loaded but not drawn. `bake` is null for a person's scan.
 */
export const twinShown = ({
  body,
  bake,
  atlas,
  sweep,
}: Readonly<{
  body: "loading" | "ready" | "failed";
  bake: DemoBake | null;
  /** The atlas, once loaded. */
  atlas: AtlasId | null;
  sweep: SweepShows;
}>): TwinShown => {
  if (body !== "ready") return NOTHING_SHOWN;
  return {
    body: sweep === "organs" ? null : bake,
    organs: sweep === "body" ? null : atlas,
  };
};
