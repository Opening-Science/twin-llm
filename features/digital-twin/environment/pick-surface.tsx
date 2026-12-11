"use client";

import { useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import { type Box3, type Mesh, type Object3D, Raycaster, Vector2 } from "three";

import { type AtlasGroup } from "@/packages/anatomy/highlight";
import { type AtlasLayerId } from "@/packages/anatomy/layers";
import { type OrganSystem } from "@/packages/anatomy/systems";

import {
  ASSIST_RINGS,
  assistRadiusPx,
  chooseOrganPick,
  choosePick,
  isTap,
  mostHit,
  passesThrough,
  pickTarget,
  TAP_MAX_MS,
  type PickablePart,
  type Picked,
  type PointerSample,
} from "./pick-part";
import { intersectMeshes, warmTriangleRuns } from "./chunked-raycast";
import { WALK_SURFACE_ATTR } from "./walk-controls";
import { heartGroupWorldBox, heartWorldBox, isHeartHit } from "../anatomy/heart-geometry";

const isMesh = (object: Object3D): object is Mesh => (object as Mesh).isMesh === true;

/** Meshes of the body outline that draw: hidden helper nodes and their children are skipped. */
const shownMeshes = (root: Object3D): readonly Mesh[] => {
  const found: Mesh[] = [];
  const walk = (object: Object3D) => {
    if (!object.visible) return;
    if (isMesh(object)) found.push(object);
    for (const child of object.children) walk(child);
  };
  walk(root);
  return found;
};

type MeshPart = PickablePart & Readonly<{ mesh: Mesh }>;

/**
 * Listens for taps on the canvas and reports what was picked. Its own pointer
 * listeners rather than R3F events: R3F raycasts every descendant, hidden
 * layers included, while this tests only meshes that draw, which on the HRA
 * female atlas is millions of triangles fewer. A drag (orbit, pan, two-finger
 * walk) never picks. On the focused 3D view, Enter or Space picks what is
 * in the middle of the canvas (the orbit target), so walking aims a keyboard
 * pick. Renders nothing.
 *
 * `assist` (organ views): the ray looks through thin structures such as the
 * vessel tree to the organ behind (chooseOrganPick); a pointer that finds no
 * organ tries rings of rays around it, against organ meshes only, and takes
 * the organ most of them hit; and a slow, still mouse press still picks.
 * Hover and click share it, so the hover label names what a click selects.
 */
export const PickSurface = ({
  enabled,
  scanRoot,
  parts,
  groups,
  getDepth,
  layers,
  hiddenSystems,
  onPick,
  onHover,
  onHeartFocus,
  assist = false,
}: Readonly<{
  enabled: boolean;
  assist?: boolean;
  scanRoot: Object3D | null;
  parts: readonly MeshPart[];
  groups: readonly AtlasGroup[];
  /** The eased depth the frame loop draws with, so a pick matches what shows. */
  getDepth: () => number;
  layers: Readonly<Record<AtlasLayerId, boolean>>;
  hiddenSystems: readonly OrganSystem[];
  /** null: the tap hit nothing that draws. */
  onPick: (picked: Picked | null) => void;
  onHover?: (target: Picked["target"] | null) => void;
  onHeartFocus?: (box: Box3) => void;
}>) => {
  const gl = useThree((state) => state.gl);
  const camera = useThree((state) => state.camera);
  const hoverEnabled = onHover !== undefined;
  const byMesh = useMemo(() => new Map(parts.map((part) => [part.mesh, part])), [parts]);
  // The listeners read the latest values without being re-attached.
  const live = useRef({
    scanRoot,
    parts,
    byMesh,
    groups,
    getDepth,
    layers,
    hiddenSystems,
    onPick,
    onHover,
    onHeartFocus,
    assist,
  });
  useEffect(() => {
    live.current = {
      scanRoot,
      parts,
      byMesh,
      groups,
      getDepth,
      layers,
      hiddenSystems,
      onPick,
      onHover,
      onHeartFocus,
      assist,
    };
  });

  // Assist raycasts run by run (chunked-raycast.ts): build the runs while idle.
  useEffect(() => {
    if (!enabled || !assist || parts.length === 0) return;
    return warmTriangleRuns(parts.map((part) => part.mesh));
  }, [enabled, assist, parts]);

  useEffect(() => {
    if (!enabled) return;
    const element = gl.domElement;
    const raycaster = new Raycaster();
    const pointer = new Vector2();
    const down = new Map<number, PointerSample>();
    let multiTouch = false;

    /** The chosen hit along the ray through a canvas point (normalised device coordinates). */
    const cast = (x: number, y: number, meshes: readonly Mesh[]) => {
      const now = live.current;
      pointer.set(x, y);
      raycaster.setFromCamera(pointer, camera);
      const hits = now.assist
        ? intersectMeshes(raycaster, meshes)
        : raycaster.intersectObjects(meshes as Mesh[], false);
      const mapped = hits.map((hit) => ({
        part: now.byMesh.get(hit.object as Mesh) ?? null,
        point: hit.point,
        face: hit.face,
      }));
      const choose = now.assist ? chooseOrganPick : choosePick;
      const index = choose(mapped, now.getDepth(), now.layers, now.hiddenSystems);
      return index === null ? null : mapped[index]!;
    };

    /**
     * Picks at a canvas point in normalised device coordinates. With assist, a
     * point without an organ tries the rings within `radiusPx` of it.
     */
    const pick = (x: number, y: number, radiusPx: number, hover = false) => {
      const now = live.current;
      const shownParts = now.parts.filter((part) => part.mesh.visible);
      const scan = now.scanRoot ? shownMeshes(now.scanRoot) : [];
      // An organ always beats a pass-through structure, so with assist the
      // organs go first: the vessel tree (~760k triangles in Your Day) is
      // tested only when no organ is under the pointer.
      const organs = now.assist
        ? shownParts.filter((part) => !passesThrough(part)).map((part) => part.mesh)
        : [];
      const organFirst = now.assist ? cast(x, y, [...scan, ...organs]) : null;
      const center =
        organFirst?.part && !passesThrough(organFirst.part)
          ? organFirst
          : cast(x, y, [...scan, ...shownParts.map((part) => part.mesh)]);
      let chosen = center;
      const rect = element.getBoundingClientRect();
      if (
        now.assist &&
        !(center?.part && !passesThrough(center.part)) &&
        rect.width > 0 &&
        rect.height > 0
      ) {
        // Organ meshes only: cheap (no vessel tree) and a vessel cannot win the vote.
        for (const ring of ASSIST_RINGS) {
          const samples = ring.map(([dx, dy]) =>
            cast(
              x + (dx * radiusPx * 2) / rect.width,
              y + (dy * radiusPx * 2) / rect.height,
              organs,
            ),
          );
          const best = mostHit(
            samples.map((hit) =>
              hit?.part ? (hit.part.group ?? `system:${hit.part.system}`) : null,
            ),
          );
          if (best !== null) {
            chosen = samples[best]!;
            break;
          }
        }
      }
      const depth = now.getDepth();
      const heart = chosen?.part ? isHeartHit(chosen.part, chosen.face) : false;
      const target = chosen ? pickTarget(chosen.part, now.groups) : null;
      if (hover) {
        now.onHover?.(target);
        return;
      }
      now.onPick(
        chosen && target
          ? {
              target:
                heart && target.kind === "part" ? { ...target, label: "Heart" } : target,
              heart,
              point: [chosen.point.x, chosen.point.y, chosen.point.z],
            }
          : null,
      );
      if (heart && chosen?.part && now.onHeartFocus) {
        const box =
          chosen.part.group === "heart"
            ? heartGroupWorldBox(now.parts, depth, now.layers, now.hiddenSystems)
            : heartWorldBox(chosen.part.mesh, true);
        if (box) now.onHeartFocus(box);
      }
    };

    let hoverFrame = 0;
    const clearHover = () => {
      cancelAnimationFrame(hoverFrame);
      hoverFrame = 0;
      live.current.onHover?.(null);
    };
    const pickAt = (event: PointerEvent, hover = false) => {
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      pick(
        ((event.clientX - rect.left) / rect.width) * 2 - 1,
        -((event.clientY - rect.top) / rect.height) * 2 + 1,
        assistRadiusPx(event.pointerType),
        hover,
      );
    };
    const onMove = (event: PointerEvent) => {
      if (event.buttons !== 0 || down.size > 0 || event.pointerType === "touch") return;
      cancelAnimationFrame(hoverFrame);
      hoverFrame = requestAnimationFrame(() => pickAt(event, true));
    };
    const onDown = (event: PointerEvent) => {
      clearHover();
      if (down.size === 0) multiTouch = false;
      down.set(event.pointerId, {
        x: event.clientX,
        y: event.clientY,
        t: performance.now(),
      });
      if (down.size > 1) multiTouch = true;
    };
    const onUp = (event: PointerEvent) => {
      const start = down.get(event.pointerId);
      down.delete(event.pointerId);
      if (!start || multiTouch || event.button !== 0) return;
      const end = { x: event.clientX, y: event.clientY, t: performance.now() };
      const slowPressPicks = live.current.assist && event.pointerType !== "touch";
      if (!isTap(start, end, slowPressPicks ? Infinity : TAP_MAX_MS)) return;
      pickAt(event);
    };
    const surface = element.closest<HTMLElement>(`[${WALK_SURFACE_ATTR}]`);
    const onKey = (event: KeyboardEvent) => {
      if (event.target !== surface || (event.key !== "Enter" && event.key !== " "))
        return;
      event.preventDefault();
      pick(0, 0, assistRadiusPx("keyboard"));
    };
    const onCancel = (event: PointerEvent) => {
      down.delete(event.pointerId);
      multiTouch = true;
      clearHover();
    };
    if (hoverEnabled) {
      element.addEventListener("pointermove", onMove);
      element.addEventListener("pointerleave", clearHover);
      element.addEventListener("wheel", clearHover);
    }
    element.addEventListener("pointerdown", onDown);
    element.addEventListener("pointerup", onUp);
    element.addEventListener("pointercancel", onCancel);
    surface?.addEventListener("keydown", onKey);
    return () => {
      surface?.removeEventListener("keydown", onKey);
      element.removeEventListener("pointerdown", onDown);
      element.removeEventListener("pointerup", onUp);
      element.removeEventListener("pointercancel", onCancel);
      element.removeEventListener("pointermove", onMove);
      element.removeEventListener("pointerleave", clearHover);
      element.removeEventListener("wheel", clearHover);
      cancelAnimationFrame(hoverFrame);
    };
  }, [enabled, gl, camera, hoverEnabled]);

  return null;
};
