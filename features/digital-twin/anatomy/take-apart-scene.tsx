"use client";

import { type ThreeEvent, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import { Box3, Color, type Group, Matrix4, Mesh, type Object3D, Vector3 } from "three";

import { demoBodyApiUrl, demoBodyIdFor } from "@/packages/anatomy/demo-bodies";
import { TAKE_APART_LAYERS } from "@/packages/anatomy/take-apart";

import { disposeObject3D } from "../dispose-object";
import { FLOOR_POOL_NAME } from "../floor-pool";
import { loadAtlasGltf } from "./load-atlas";
import { type PreparedAtlas } from "./prepare-atlas";
import { VESSEL_SOURCE_URL } from "./standalone-vasculature";
import { takeApartFit } from "./take-apart-fit";
import {
  buildTakeApartBatch,
  frameTracker,
  standInFor,
  type TakeApartBatch,
} from "./take-apart-batch";
import { bakedGeometry, sourcesOf, takeApartPieces } from "./take-apart-pieces";
import {
  scanSurfaceIn,
  type ScanSurface,
  type TakeApartSurfaceFrom,
} from "./take-apart-scan-surface";
import { type TakeApartStore } from "./take-apart-store";

const ignore = () => undefined;

/**
 * The colour waiting pieces dim towards: the dark body stage the twin's stage
 * turns to while apart, in both themes (`--stage-top` to `--stage-bottom` in
 * globals.css, about this grey between them).
 */
const STAGE_COLOUR = new Color("#24262a");

/** The demo body's surface, set on the atlas's box as BodyParts3D's pose matches it. */
const surfaceOn = (body: Object3D, atlas: PreparedAtlas) => {
  let mesh: Mesh | null = null;
  body.updateMatrixWorld(true);
  body.traverse((node) => {
    if (node instanceof Mesh) mesh ??= node;
  });
  if (!mesh) return null;
  const from = new Box3().setFromObject(body);
  const to = atlas.box;
  const k = (to.max.y - to.min.y) / Math.max(from.max.y - from.min.y, 1e-6);
  const a = from.getCenter(new Vector3());
  const b = to.getCenter(new Vector3());
  const place = new Matrix4()
    .makeTranslation(b.x - a.x * k, to.min.y - from.min.y * k, b.z - a.z * k)
    .multiply(new Matrix4().makeScale(k, k, k));
  return bakedGeometry(mesh, place.multiply((mesh as Mesh).matrixWorld));
};

/**
 * The demo body to load for the Body figure, or null: a scan uses its own
 * surface and never asks for the demo body.
 */
export const surfaceRequestFor = (
  from: TakeApartSurfaceFrom,
  female: boolean,
): string | null =>
  from === "scan" ? null : demoBodyApiUrl(demoBodyIdFor(female ? "female" : "male"));

/**
 * The twin taken apart on the slider (#935), drawn beside the atlas root it
 * stands in for: the pieces load the first time the slider leaves the body,
 * the atlas hides while they show, and going back to 0 shows the atlas again.
 */
export const TakeApartScene = ({
  atlas,
  female,
  store,
  scanRoot,
  surfaceFrom,
}: Readonly<{
  atlas: PreparedAtlas;
  female: boolean;
  store: TakeApartStore;
  /** The scan or demo body: hidden while apart, since the surface layer stands in for it. */
  scanRoot: Object3D | null;
  /** "scan": the Body figure is `scanRoot`'s own surface; "demo": the demo body, loaded afresh. */
  surfaceFrom: TakeApartSurfaceFrom;
}>) => {
  const groupRef = useRef<Group>(null);
  const [built, setBuilt] = useState<TakeApartBatch | null>(null);
  // One tracker per set of pieces: new pieces are measured afresh.
  const tracker = useMemo(() => (built ? frameTracker(built) : null), [built]);
  const size = useThree((state) => state.size);
  const camera = useThree((state) => state.camera);
  const invalidate = useThree((state) => state.invalidate);
  const scene = useThree((state) => state.scene);
  // A new layout (and so new pieces, which lay out on arrival) counts up; the
  // frames are made again when it or the atlas root's place changes.
  const layoutCount = useRef(0);
  const [wanted, setWanted] = useState(() => store.get().t > 0);
  // The root the Body figure is read from: a scan's own; the demo body's figure does not depend on it.
  const surfaceRoot = surfaceFrom === "scan" ? scanRoot : null;

  useEffect(
    () =>
      store.subscribe(() => {
        if (store.get().t > 0) setWanted(true);
        invalidate();
      }),
    [store, invalidate],
  );

  useEffect(() => {
    if (!wanted) return;
    let cancelled = false;
    let made: TakeApartBatch | null = null;
    store.set({ status: "loading" });
    const isCancelled = () => cancelled;
    const demoUrl = surfaceRequestFor(surfaceFrom, female);
    Promise.all([
      loadAtlasGltf(VESSEL_SOURCE_URL, ignore, isCancelled),
      demoUrl ? loadAtlasGltf(demoUrl, ignore, isCancelled).catch(() => null) : null,
    ])
      .then(([bodyParts3d, body]) => {
        if (cancelled) return;
        const fit = takeApartFit(atlas.root, bodyParts3d.scene);
        if (!fit) throw new Error("BodyParts3D could not be fitted to this atlas");
        // A scan's own surface, read from the scan on screen (never changed);
        // without it, no Body figure, never the demo body in its place.
        let scan: ScanSurface | null = null;
        if (surfaceRoot) {
          try {
            scan = scanSurfaceIn(surfaceRoot, atlas.root, atlas.box.min.y);
          } catch (error: unknown) {
            console.warn("[anatomy] The scan's surface could not be read", error);
          }
        }
        const surface =
          surfaceFrom === "scan"
            ? (scan?.geometry ?? null)
            : body
              ? surfaceOn(body.scene, atlas)
              : null;
        const pieces = takeApartPieces({
          atlas,
          fit,
          bodyParts3d: bodyParts3d.scene,
          female,
          surface,
          surfaceFrom: scan
            ? {
                source: "scan",
                map: scan.map,
                vertexColors: scan.vertexColors,
                side: scan.side,
              }
            : undefined,
        });
        disposeObject3D(bodyParts3d.scene);
        if (body) disposeObject3D(body.scene);
        made = buildTakeApartBatch(
          pieces,
          size.width / Math.max(size.height, 1),
          STAGE_COLOUR.clone(),
        );
        store.set({
          status: "ready",
          count: made.count,
          sources: sourcesOf(pieces),
          surface: surfaceFrom === "demo" ? "demo" : scan ? "scan" : "scan-missing",
        });
        setBuilt(made);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        console.warn("[anatomy] Take-apart pieces not loaded", error);
        store.set({ status: "error" });
      });
    return () => {
      cancelled = true;
      made?.dispose();
      setBuilt(null);
      standInFor(atlas.root, null, false);
      store.set({
        status: "idle",
        count: 0,
        sources: [],
        surface: null,
        frames: null,
        feet: null,
      });
    };
    // The window's shape is read once here; `layout` follows it below. A new
    // scan (another person or scan while apart) builds the figure again; the
    // demo body does not depend on the root on screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, atlas, female, store, surfaceFrom, surfaceRoot]);

  useEffect(() => {
    built?.layout(size.width / Math.max(size.height, 1));
    layoutCount.current += 1;
    invalidate();
  }, [built, size.width, size.height, invalidate]);

  const lastT = useRef(-1);
  const point = useRef(new Vector3());
  useFrame(() => {
    const group = groupRef.current;
    if (!group || !built) return;
    // The pieces are in the atlas root's frame: stand where the root stands.
    group.matrix.copy(atlas.root.matrix);
    group.updateMatrixWorld(true);
    const { t } = store.get();
    const apart = t > 0;
    standInFor(atlas.root, group, apart);
    if (scanRoot) standInFor(scanRoot, null, apart);
    // The pool of light under the body would float in the middle of the layers.
    const pool = scene.getObjectByName(FLOOR_POOL_NAME);
    if (pool) standInFor(pool, null, apart);
    if (t !== lastT.current) {
      built.update(t);
      lastT.current = t;
    }
    // The frames follow the atlas root and the grid's layout: new ones only
    // when either changed (rounded, so float noise is no change).
    const frames = tracker?.measure(group.matrixWorld, layoutCount.current);
    if (frames) store.set({ frames, framesVersion: store.get().framesVersion + 1 });
    // Layer names, under each figure, only while the layers stand apart.
    if (t > 0.3 && t < 0.62) {
      const feet = Object.fromEntries(
        TAKE_APART_LAYERS.map((layer) => {
          const p = point.current
            .copy(built.layerFeet[layer])
            .applyMatrix4(group.matrixWorld)
            .project(camera);
          return [
            layer,
            { x: ((p.x + 1) / 2) * size.width, y: ((1 - p.y) / 2) * size.height },
          ];
        }),
      ) as NonNullable<ReturnType<TakeApartStore["get"]>["feet"]>;
      store.set({ feet });
    } else if (store.get().feet) store.set({ feet: null });
  });

  // Development only: the live camera and atlas root, so page pictures can
  // wait until both settle (tools/page-shots). Read live, not copied in a
  // frame, which would miss the camera's last step.
  useEffect(() => {
    if (process.env.NODE_ENV !== "development") return;
    Object.assign(window, { __takeApartView: { camera, root: atlas.root, store } });
  }, [camera, atlas, store]);

  useEffect(
    () => () => {
      standInFor(atlas.root, null, false);
      if (scanRoot) standInFor(scanRoot, null, false);
      const pool = scene.getObjectByName(FLOOR_POOL_NAME);
      if (pool) standInFor(pool, null, false);
    },
    [atlas, scanRoot, scene],
  );

  if (!built) return null;
  const onMove = (event: ThreeEvent<PointerEvent>) => {
    const id = (event.intersections[0] as { batchId?: number } | undefined)?.batchId;
    store.set({ hovered: id === undefined ? null : built.nameOf(id) });
  };
  return (
    <group ref={groupRef} matrixAutoUpdate={false} visible={false}>
      <primitive
        object={built.batch}
        onPointerMove={onMove}
        onPointerDown={onMove}
        onPointerOut={() => store.set({ hovered: null })}
      />
      {built.surface ? <primitive object={built.surface} /> : null}
    </group>
  );
};
