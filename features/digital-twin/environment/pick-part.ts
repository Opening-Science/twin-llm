import { partsFor, type AtlasGroup, type Highlight } from "@/packages/anatomy/highlight";
import {
  applyMask,
  layerMix,
  partShown,
  type AtlasLayerId,
  type LayerMix,
} from "@/packages/anatomy/layers";
import { type AtlasScheme } from "@/packages/anatomy/manifest";
import { isSystemId, type OrganSystem } from "@/packages/anatomy/systems";

import { SYSTEM_LABEL } from "../anatomy/anatomy-copy";
import { type BiomarkerRow } from "../biomarkers/biomarker-rows";
import { rowHighlight } from "../biomarkers/row-highlight";

/**
 * What a click in the environment lands on, as plain data, so the choice is
 * testable without a renderer. The raycast returns every mesh under the
 * pointer, nearest first; the depth slider decides which of them reads as
 * the thing you clicked. Glass is looked through: at the organ stop the scan
 * and skeleton are glass, so a click on the belly is the liver behind them,
 * not the skin in front.
 */

export type PickablePart = Readonly<{
  layer: AtlasLayerId;
  system: OrganSystem;
  /** Normalised HRA group key; null on BodyParts3D. */
  group: string | null;
  ontologyId: string | null;
}>;

export type PickHit<P extends PickablePart> = Readonly<{
  /** null for the body outline (the scan or the demo body). */
  part: P | null;
}>;

/** A layer that has mostly faded in and is not glass reads as solid. */
const solid = (mix: LayerMix): boolean =>
  mix.visible && mix.alpha >= 0.5 && mix.fade < 0.5;

/**
 * The hit that was meant, by index, or null when nothing drawn was hit. First
 * the nearest solid surface; else the nearest visible atlas part (all glass,
 * as at the skeleton stop with organs off); else the body outline.
 */
export const choosePick = <P extends PickablePart>(
  hits: readonly PickHit<P>[],
  depth: number,
  layers: Readonly<Record<AtlasLayerId, boolean>>,
  hiddenSystems: readonly OrganSystem[],
): number | null => {
  const envelope = layerMix("scan", depth);
  const mixOf = (hit: PickHit<P>): LayerMix =>
    hit.part
      ? applyMask(
          layerMix(hit.part.layer, depth),
          partShown(hit.part, layers, hiddenSystems),
        )
      : envelope;
  const mixes = hits.map(mixOf);
  const firstSolid = mixes.findIndex(solid);
  if (firstSolid >= 0) return firstSolid;
  const firstPart = hits.findIndex(
    (hit, index) => hit.part !== null && mixes[index]!.visible,
  );
  if (firstPart >= 0) return firstPart;
  const outline = hits.findIndex(
    (hit, index) => hit.part === null && mixes[index]!.visible,
  );
  return outline >= 0 ? outline : null;
};

/**
 * HRA groups that lie on, around or inside a larger organ: the vessel tree
 * (in the Your Day view a dense BodyParts3D tree wraps every organ), lymph
 * nodes, ducts, the urinary and seminal tubes, the colon's fat tags and the
 * eye's nerves and muscles. With organ pick assist a ray looks through them
 * to the organ behind, and they win only when nothing else is under the
 * pointer, so a click on the liver is the liver, not a vessel over it.
 */
export const PASS_THROUGH_GROUPS: ReadonlySet<string> = new Set([
  "bloodvasculature",
  "lymphnode",
  "ductsliver",
  "liverducts",
  "ductsgallbladder",
  "gallbladderducts",
  "ductspancreas",
  "pancreasducts",
  "ureter",
  "otherurethra",
  "urethra",
  "vasdeferens",
  "epiploicappendageoftransversecolon",
  "nerveseye",
  "muscleseye",
]);

export const passesThrough = (part: PickablePart): boolean =>
  part.group !== null && PASS_THROUGH_GROUPS.has(part.group);

/**
 * Organ pick assist (the Your Day organ view): the nearest drawn organ along
 * the ray, looking through the pass-through structures and the see-through
 * bones (#1150); else the nearest drawn pass-through one; else the nearest
 * see-through bone; else null. The body outline never counts.
 */
export const chooseOrganPick = <P extends PickablePart>(
  hits: readonly PickHit<P>[],
  depth: number,
  layers: Readonly<Record<AtlasLayerId, boolean>>,
  hiddenSystems: readonly OrganSystem[],
): number | null => {
  const mixes = hits.map(({ part }) =>
    part === null
      ? null
      : applyMask(layerMix(part.layer, depth), partShown(part, layers, hiddenSystems)),
  );
  const drawn = (index: number) => mixes[index]?.visible === true;
  const glass = (index: number) => (mixes[index]?.fade ?? 0) >= 0.5;
  const organ = hits.findIndex(
    ({ part }, index) =>
      drawn(index) && !glass(index) && part !== null && !passesThrough(part),
  );
  if (organ >= 0) return organ;
  const thin = hits.findIndex((_, index) => drawn(index) && !glass(index));
  if (thin >= 0) return thin;
  const bone = hits.findIndex((_, index) => drawn(index));
  return bone >= 0 ? bone : null;
};

/**
 * Directions of the extra rays cast around a pointer that found no organ, as
 * unit offsets: an inner ring at half the radius, then the full radius.
 */
export const ASSIST_RINGS: readonly (readonly (readonly [number, number])[])[] = [
  0.5, 1,
].map((scale) =>
  Array.from({ length: 8 }, (_, step) => {
    const angle = (step * Math.PI) / 4;
    return [Math.cos(angle) * scale, Math.sin(angle) * scale] as const;
  }),
);

/** Screen radius, in CSS pixels, that assist searches: a finger is less exact than a cursor. */
export const assistRadiusPx = (pointerType: string): number =>
  pointerType === "touch" ? 22 : pointerType === "keyboard" ? 14 : 10;

/**
 * Index of the ring sample to use: the first one with the key most samples
 * share (ties go to the earlier sample), or null when every key is null.
 */
export const mostHit = (keys: readonly (string | null)[]): number | null => {
  const counts = new Map<string, number>();
  for (const key of keys) if (key !== null) counts.set(key, (counts.get(key) ?? 0) + 1);
  let best: number | null = null;
  keys.forEach((key, index) => {
    if (key === null) return;
    if (best === null || counts.get(key)! > counts.get(keys[best]!)!) best = index;
  });
  return best;
};

/** Pointer travel and time under which a press counts as a tap, not a drag. */
export const TAP_SLOP_PX = 6;
export const TAP_MAX_MS = 500;

export type PointerSample = Readonly<{ x: number; y: number; t: number }>;

/** `maxMs` Infinity: a slow, still mouse press is a click too (the time cap is for touch). */
export const isTap = (
  down: PointerSample,
  up: PointerSample,
  maxMs: number = TAP_MAX_MS,
): boolean =>
  Math.hypot(up.x - down.x, up.y - down.y) <= TAP_SLOP_PX && up.t - down.t <= maxMs;

export type PickTarget =
  | Readonly<{
      kind: "part";
      label: string;
      layer: AtlasLayerId;
      system: OrganSystem;
      group: string | null;
      ontologyId: string | null;
    }>
  | Readonly<{ kind: "body" }>;

export type Picked = Readonly<{
  target: PickTarget;
  /** BodyParts3D heart and vessel hits can share the same target. */
  heart: boolean;
  /** Where the ray met it, in world space, for the card to sit beside; null when an address picked it. */
  point: readonly [number, number, number] | null;
  /** A link asked for the CT reference, which is not installed: the card says so. */
  ctMissing?: boolean;
}>;

export const heartPickDismissal = (
  picked: Picked | null,
  pickLit: boolean,
  walk: boolean,
) => ({
  clearHighlight: picked?.heart === true && pickLit,
  resetView: picked?.heart === true && !walk,
});

/** HRA parts read as their organ group ("Liver"); BodyParts3D parts as their system. */
export const pickTarget = (
  part: PickablePart | null,
  groups: readonly AtlasGroup[],
): PickTarget => {
  if (!part) return { kind: "body" };
  const group = part.group ? groups.find((known) => known.key === part.group) : undefined;
  return {
    kind: "part",
    label: group?.label ?? SYSTEM_LABEL[part.system],
    layer: part.layer,
    system: part.system,
    group: part.group,
    ontologyId: part.ontologyId,
  };
};

/** What a pick lights: its organ group, else its system, else nothing. */
export const pickHighlight = (target: PickTarget): Highlight | null => {
  if (target.kind !== "part") return null;
  if (target.group !== null) return { kind: "groups", ids: [target.group] };
  return isSystemId(target.system) ? { kind: "system", ids: [target.system] } : null;
};

/**
 * Whether a click on this part lights something: every part the atlas keeps
 * must be (prepare-atlas.ts gives a part without a group or known system a
 * key from its node name).
 */
export const isSelectable = (
  part: PickablePart,
  groups: readonly AtlasGroup[],
): boolean => pickHighlight(pickTarget(part, groups)) !== null;

/**
 * What a pick lights on each atlas kind, so an atlas switch keeps something
 * lit. Group keys belong to one atlas; every known system exists on both, so
 * the other atlas lights the picked part's whole system.
 */
export const pickHighlights = (
  target: PickTarget,
  scheme: AtlasScheme,
): Readonly<Record<AtlasScheme, Highlight | null>> => {
  if (target.kind !== "part") return { hra: null, bodyparts3d: null };
  const system: Highlight | null = isSystemId(target.system)
    ? { kind: "system", ids: [target.system] }
    : null;
  return {
    hra: scheme === "hra" ? pickHighlight(target) : null,
    bodyparts3d: scheme === "bodyparts3d" ? pickHighlight(target) : system,
  };
};

/**
 * Whether the picked part still draws: the same mix and toggles the scene
 * uses. A card for a part that a toggle or the slider has hidden closes. The
 * body outline always draws (it turns to glass, never away).
 */
export const pickVisible = (
  target: PickTarget,
  depth: number,
  layers: Readonly<Record<AtlasLayerId, boolean>>,
  hiddenSystems: readonly OrganSystem[],
  hiddenGroups: readonly string[] = [],
): boolean =>
  target.kind !== "part" ||
  applyMask(
    layerMix(target.layer, depth),
    partShown(target, layers, hiddenSystems, hiddenGroups),
  ).visible;

/** HRV is measured at the heart but lights the brain: its row links to both. */
const secondaryLink = (
  row: BiomarkerRow,
  group: string | null,
  scheme: AtlasScheme,
): boolean =>
  scheme === "hra" &&
  group !== null &&
  row.source.kind === "vital" &&
  row.source.anatomy.secondaryHraGroups.includes(group);

/**
 * Biomarker rows whose own highlight (G2) would light the picked part: the
 * same rules, read backwards, so a card never links a marker its row would
 * not light. A vital's secondary link is the one exception.
 */
export const linkedRows = (
  target: PickTarget,
  rows: readonly BiomarkerRow[],
  scheme: AtlasScheme,
): readonly BiomarkerRow[] => {
  if (target.kind !== "part") return [];
  const part = { group: target.group, system: target.system };
  return rows.filter((row) => {
    const lit = rowHighlight(row, scheme).highlight;
    return (
      (lit !== null && partsFor(lit, [part]).length > 0) ||
      secondaryLink(row, target.group, scheme)
    );
  });
};
