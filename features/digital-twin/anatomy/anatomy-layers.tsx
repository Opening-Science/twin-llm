"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Box3,
  Color,
  type Material,
  Matrix4,
  type Object3D,
  Quaternion,
  Vector3,
} from "three";

import { atlasJoints } from "@/packages/anatomy/atlas-joints";
import { type DemoBodyId } from "@/packages/anatomy/demo-bodies";
import { type AtlasFit, fitAtlasToScan, placeFittedAtlas } from "@/packages/anatomy/fit";
import { fittedAtlasApiUrl } from "@/packages/anatomy/fitted-atlases";
import { partsFor, type Highlight } from "@/packages/anatomy/highlight";
import {
  applyMask,
  ATLAS_LAYER_IDS,
  dampDepth,
  layerMix,
  partShown,
  type AtlasLayerId,
} from "@/packages/anatomy/layers";
import { ATLASES, atlasApiUrl, type AtlasId } from "@/packages/anatomy/manifest";
import { segmentsFromSkin } from "@/packages/anatomy/segments";
import { type OrganSystem } from "@/packages/anatomy/systems";

import { disposeObject3D } from "../dispose-object";
import { type Picked } from "../environment/pick-part";
import { PickSurface } from "../environment/pick-surface";
import { type RigBinding } from "../motion/rig-map";
import { useTwinPalette } from "../use-twin-palette";
import { type AnatomyLoad } from "./anatomy-state";
import {
  applyMixToUniforms,
  applySweep,
  attachLayerFade,
  blendModeFor,
  createLayerUniforms,
  setBlendMode,
  setHighlighted,
  type LayerUniforms,
} from "./layer-material";
import { loadAtlasGltf } from "./load-atlas";
import { prepareAtlas, type PreparedAtlas } from "./prepare-atlas";
import { SCAN_RENDER_ORDER, setLayerPasses, setScanRenderOrder } from "./depth-prepass";
import { focusesHeartHighlight, heartGroupWorldBox } from "./heart-geometry";
import { readBody } from "./read-body";
import { collectScanMaterials, readScanFrame } from "./scan-frame";
import {
  followBody,
  followMatrix,
  followWith,
  skinAtlas,
  type AtlasSegments,
  type FitSkeletons,
  type Followings,
} from "./skinned-atlas";
import { attachGlucoseHeartOpacity, setGlucoseHeartOpacity } from "./glucose-material";
import { organFocusOpacity } from "./organ-focus";
import {
  AtlasVisualizationEffect,
  resolveAtlasVisualization,
  type AtlasVisualization,
} from "./atlas-visualization";

/** Dev-only nudge when a layer combination gets heavy for a low-power GPU. */
const TRIANGLE_WARNING = 2_500_000;

type ScanSurface = Readonly<{ material: Material; uniforms: LayerUniforms }>;

export type StandaloneAtlasEffects = Readonly<{
  atlas: PreparedAtlas;
}>;

/** A loaded atlas, and its fit skeleton when it was skinned for the segment fit. */
type Loaded = Readonly<{
  atlas: PreparedAtlas;
  skin: Readonly<{ skeletons: FitSkeletons; fit: AtlasSegments }> | null;
}>;

const IN_PLACE = new Matrix4();

const NO_PARTS: PreparedAtlas["parts"] = [];
const NO_GROUPS: PreparedAtlas["groups"] = [];
const ignorePick = (): void => undefined;
const STANDALONE_FIT: AtlasFit = {
  matrix: new Matrix4(),
  scale: 1,
  anchor: "bbox",
  ok: true,
};

/** The Body ↔ Organs sweep (#985): its length, the cross-fade's, and the line's shape in metres. */
const SWEEP_SECONDS = 1.2;
const FADE_SECONDS = 0.4;
const SWEEP_PAD = 0.04;
const SWEEP_SOFT = 0.012;
/** Depth at or past which the two-stop view asks for the organs. */
const SWEEP_ORGANS_FROM = 1.5;

/**
 * The reference-anatomy layers inside the Body twin canvas. Loads the atlas the
 * first time it is asked for, fits it to the scan, and every frame eases the
 * depth toward the slider and writes the resulting fade into shared uniforms.
 * Visibility and blend mode are set here so fully faded layers cost nothing.
 */
export const AnatomyLayers = ({
  scanRoot,
  statureM,
  atlasId,
  fittedBody = null,
  segmentFit = false,
  binding = null,
  requested,
  retry,
  targetDepth,
  layers,
  hiddenSystems,
  highlight,
  highlightFromPick = false,
  reducedMotion,
  onLoad,
  onPick,
  onHeartFocus,
  frame = "scan",
  onStandaloneBounds,
  standaloneEffects,
  visualization = null,
  moving = false,
  sweep = false,
}: Readonly<{
  scanRoot: Object3D | null;
  /** The scan's measured stature in metres, when it has one; the fit prefers it. */
  statureM: number | null;
  atlasId: AtlasId;
  /**
   * The demo body the atlas was refitted to in Blender, when "Fit atlas to
   * body" shows it: that file loads and takes the body's own transform.
   */
  fittedBody?: DemoBodyId | null;
  /**
   * "Fit atlas to body" without a fitted file: the atlas is skinned and laid
   * on the body segment by segment, following `binding`'s bones. A body it
   * cannot read keeps the one-scale fit.
   */
  segmentFit?: boolean;
  binding?: RigBinding | null;
  requested: boolean;
  retry: number;
  targetDepth: number;
  layers: Readonly<Record<AtlasLayerId, boolean>>;
  hiddenSystems: readonly OrganSystem[];
  highlight: Highlight | null;
  highlightFromPick?: boolean;
  reducedMotion: boolean;
  onLoad: (load: AnatomyLoad) => void;
  /** A tap on the body or a part, inline and in the environment; absent, nothing picks. */
  onPick?: (picked: Picked | null) => void;
  onHeartFocus?: (box: Box3) => void;
  /**
   * `scan` fits the atlas to the body scan; `standalone` shows the reference
   * atlas in its own frame, without a scan.
   */
  frame?: "scan" | "standalone";
  /** In the standalone frame, the atlas bounds once it is ready, to fit a camera to. */
  onStandaloneBounds?: (box: Box3) => void;
  standaloneEffects?: (context: StandaloneAtlasEffects) => ReactNode;
  visualization?: AtlasVisualization | null;
  moving?: boolean;
  /**
   * Two stops only (#985), Body and Organs: a line sweeps down the body over
   * SWEEP_SECONDS, the skin cut away above it and the organs shown, and back.
   * No glass body is left behind. Reduced motion cross-fades instead.
   */
  sweep?: boolean;
}>) => {
  const invalidate = useThree((state) => state.invalidate);
  const ring = useTwinPalette().ring;
  const url =
    fittedBody === null ? atlasApiUrl(atlasId) : fittedAtlasApiUrl(fittedBody, atlasId);
  // State renders the atlas; the refs are what the frame loop mutates, since
  // three.js objects are configured in place every frame.
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const prepared = loaded?.atlas ?? null;
  const preparedRef = useRef<PreparedAtlas | null>(null);
  const scanSurfacesRef = useRef<readonly ScanSurface[]>([]);
  const fitOkRef = useRef(false);
  const depthRef = useRef(0);
  const activeVisualization = resolveAtlasVisualization(visualization, {
    atlasId,
    // The segment fit moves the vessels on the GPU, where the particles cannot follow.
    fitted: fittedBody !== null || segmentFit,
    moving,
  });
  const organFocusOn =
    activeVisualization?.focus === "heart" ||
    (frame === "standalone" && standaloneEffects !== undefined);
  const vesselsVisible = useCallback(
    () =>
      preparedRef.current?.parts.some(
        (part) => part.system === "cardiovascular" && part.mesh.visible,
      ) === true,
    [],
  );
  const live = useRef({ targetDepth, layers, hiddenSystems, reducedMotion });
  const sweepRef = useRef(0);
  const boundsRef = useRef<Box3 | null>(null);
  useEffect(() => {
    live.current = { targetDepth, layers, hiddenSystems, reducedMotion };
  });

  useEffect(() => {
    if (!requested) return;
    let cancelled = false;
    let shown: Loaded | null = null;
    let lastPercent = -1;
    onLoad({ kind: "loading", percent: null });
    loadAtlasGltf(url, (fraction) => {
      const percent = fraction === null ? null : Math.round(fraction * 100);
      if (cancelled || percent === lastPercent) return;
      lastPercent = percent ?? -1;
      onLoad({ kind: "loading", percent });
    })
      .then((gltf) => {
        if (cancelled) {
          disposeObject3D(gltf.scene);
          return;
        }
        let ready: Loaded;
        try {
          const plain = prepareAtlas(gltf.scene, ATLASES[atlasId]);
          const segments = segmentFit
            ? segmentsFromSkin(plain.hull, atlasJoints(atlasId))
            : null;
          ready = segments
            ? (({ atlas, ...skin }) => ({ atlas, skin }))(skinAtlas(plain, segments))
            : { atlas: plain, skin: null };
          // Glucose particles never show on a fitted atlas, so a skinned one has no heart mask.
          if (atlasId === "bodyparts3d" && fittedBody === null && ready.skin === null) {
            for (const part of ready.atlas.parts) {
              if (part.system === "cardiovascular") attachGlucoseHeartOpacity(part.mesh);
            }
          }
        } catch (error) {
          console.error("[anatomy] Atlas preparation failed", error);
          disposeObject3D(gltf.scene);
          onLoad({ kind: "error" });
          return;
        }
        if (cancelled) {
          disposeObject3D(ready.atlas.root);
          return;
        }
        shown = ready;
        preparedRef.current = ready.atlas;
        setLoaded(ready);
      })
      .catch(() => {
        if (!cancelled) onLoad({ kind: "error" });
      });
    return () => {
      cancelled = true;
      preparedRef.current = null;
      setLoaded(null);
      if (shown) {
        shown.atlas.root.removeFromParent();
        disposeObject3D(shown.atlas.root);
        // The skeleton's bone texture is not part of any mesh.
        shown.skin?.skeletons.soft.dispose();
        shown.skin?.skeletons.bone.dispose();
      }
    };
  }, [requested, atlasId, fittedBody, url, retry, segmentFit, onLoad]);

  useEffect(() => {
    if (!scanRoot || !requested) return;
    const surfaces = collectScanMaterials(scanRoot).flatMap((material) => {
      const uniforms = attachLayerFade(material, createLayerUniforms(0.06));
      return uniforms ? [{ material, uniforms }] : [];
    });
    scanSurfacesRef.current = surfaces;
    setScanRenderOrder(scanRoot, SCAN_RENDER_ORDER);
    invalidate();
    return () => {
      scanSurfacesRef.current = [];
      setScanRenderOrder(scanRoot, 0);
      for (const surface of surfaces) {
        applyMixToUniforms(surface.uniforms, { alpha: 1, fade: 0, visible: true });
        setBlendMode(surface.material, "solid");
      }
    };
  }, [scanRoot, requested, invalidate]);

  const fit = useMemo(() => {
    if (!prepared) return null;
    if (frame === "standalone") return STANDALONE_FIT;
    if (!scanRoot) return null;
    const entry = ATLASES[atlasId];
    if (fittedBody !== null) {
      // Blender fitted it in the body's own frame at its bind pose.
      const frame = readScanFrame(scanRoot, null);
      return placeFittedAtlas(prepared.box, { matrixWorld: scanRoot.matrixWorld, frame });
    }
    return fitAtlasToScan(
      { box: prepared.box, hipAnchor: entry.hipAnchor, mirrorX: entry.mirrorX },
      readScanFrame(scanRoot, statureM),
    );
  }, [prepared, scanRoot, statureM, atlasId, fittedBody, frame]);

  // A skinned atlas is placed by its skeletons: on the body's segments where
  // they can be read, else by the one-scale fit's matrix on every bone.
  // `refused`: the body was read, but a segment would be scaled too far.
  const skin = loaded?.skin ?? null;
  const { following, refused } = useMemo((): Readonly<{
    following: Followings | null;
    refused: boolean;
  }> => {
    if (!skin || !scanRoot || !binding) return { following: null, refused: false };
    const body = readBody(scanRoot, binding);
    const fitted = body && followBody(skin.fit, body);
    return { following: fitted, refused: body !== null && fitted === null };
  }, [skin, scanRoot, binding]);
  const placed = useMemo(
    (): AtlasFit | null =>
      skin && following
        ? { matrix: IN_PLACE, scale: 1, anchor: "segments", ok: true }
        : fit,
    [skin, following, fit],
  );
  useEffect(() => {
    if (skin && fit) followWith(skin.skeletons, following ?? followMatrix(fit.matrix));
  }, [skin, following, fit]);

  const transform = useMemo(() => {
    if (!placed?.ok) return null;
    const position = new Vector3();
    const quaternion = new Quaternion();
    const scale = new Vector3();
    // The skeleton places a skinned atlas, so its root stays where it is.
    (skin ? IN_PLACE : placed.matrix).decompose(position, quaternion, scale);
    return { position, quaternion, scale };
  }, [placed, skin]);

  useEffect(() => {
    const fit = placed;
    fitOkRef.current = fit?.ok === true;
    if (!prepared || !fit) return;
    if (frame === "standalone") onStandaloneBounds?.(prepared.box);
    onLoad({
      kind: "ready",
      presentLayers: [...prepared.presentLayers],
      systems: prepared.systems,
      partSystems: prepared.partSystems,
      groups: prepared.groups,
      parts: prepared.views,
      anchor: fit.anchor,
      fitOk: fit.ok,
      segmentsRefused: refused,
    });
    if (process.env.NODE_ENV === "development" && prepared.triangles > TRIANGLE_WARNING) {
      console.warn(
        `[anatomy] ${Math.round(prepared.triangles / 1000)}k atlas triangles; at most three layers draw at once.`,
      );
    }
    invalidate();
  }, [prepared, placed, refused, frame, onLoad, onStandaloneBounds, invalidate]);

  // The glow is per material and set only when the highlight or the atlas
  // changes; the frame loop never touches it.
  useEffect(() => {
    if (!prepared) return;
    const lit = new Set(highlight ? partsFor(highlight, prepared.parts) : []);
    const colour = new Color(ring);
    for (const part of prepared.parts) {
      setHighlighted(part.mesh.material as Material, lit.has(part) ? colour : null);
    }
    invalidate();
    return () => {
      for (const part of prepared.parts) {
        setHighlighted(part.mesh.material as Material, null);
      }
    };
  }, [prepared, highlight, ring, invalidate]);

  // Frames render on demand: kick one whenever an input changes.
  useEffect(() => {
    invalidate();
  }, [targetDepth, layers, hiddenSystems, organFocusOn, invalidate]);

  useFrame((_, delta) => {
    const {
      targetDepth: wanted,
      layers: shown,
      hiddenSystems: hidden,
      reducedMotion: reduced,
    } = live.current;
    const atlas = preparedRef.current;
    const ready = atlas !== null && fitOkRef.current;
    const next = dampDepth(depthRef.current, ready ? wanted : 0, delta, reduced);
    const moving = next !== depthRef.current;
    depthRef.current = next;

    if (sweep) {
      const goal = ready && wanted >= SWEEP_ORGANS_FROM ? 1 : 0;
      // Time-true down to 10 fps; below that it slows rather than jumps.
      const step = Math.min(delta, 0.1) / (reduced ? FADE_SECONDS : SWEEP_SECONDS);
      const before = sweepRef.current;
      const progress =
        goal > before ? Math.min(goal, before + step) : Math.max(goal, before - step);
      sweepRef.current = progress;
      const eased = progress * progress * (3 - 2 * progress);
      const root = scanRoot;
      if (root && (boundsRef.current === null || progress === 0)) {
        boundsRef.current = new Box3().setFromObject(root);
      }
      const box = boundsRef.current;
      const line = box
        ? box.max.z + SWEEP_PAD - eased * (box.max.z - box.min.z + 2 * SWEEP_PAD)
        : 0;
      const cutting = !reduced && box !== null && eased > 0 && eased < 1;
      for (const surface of scanSurfacesRef.current) {
        const alpha = reduced ? 1 - eased : eased >= 1 ? 0 : 1;
        applyMixToUniforms(surface.uniforms, { alpha, fade: 0, visible: alpha > 0 });
        applySweep(
          surface.uniforms,
          cutting ? { line, soft: SWEEP_SOFT, keep: "below" } : null,
        );
        setBlendMode(surface.material, alpha >= 1 ? "solid" : "blend");
      }
      if (atlas) {
        for (const layer of ATLAS_LAYER_IDS) {
          const alpha = layer === "organs" ? (reduced ? eased : 1) : 0;
          applyMixToUniforms(atlas.uniforms[layer], {
            alpha,
            fade: 0,
            visible: alpha > 0,
          });
          applySweep(
            atlas.uniforms[layer],
            cutting ? { line, soft: SWEEP_SOFT, keep: "above" } : null,
          );
        }
        for (const part of atlas.parts) {
          const shownPart =
            part.layer === "organs" && eased > 0 && partShown(part, shown, hidden);
          const mode = reduced && eased < 1 ? "fade" : "solid";
          Object.assign(part.mesh, { visible: shownPart });
          setBlendMode(part.mesh.material as Material, mode);
          setLayerPasses(part.mesh, part.layer, mode);
        }
      }
      if (moving || progress !== before) invalidate();
      return;
    }

    const scanMix = layerMix("scan", next);
    for (const surface of scanSurfacesRef.current) {
      applyMixToUniforms(surface.uniforms, scanMix);
      setBlendMode(surface.material, blendModeFor(scanMix, "scan"));
    }

    if (atlas) {
      for (const layer of ATLAS_LAYER_IDS) {
        applyMixToUniforms(atlas.uniforms[layer], layerMix(layer, next));
      }
      for (const part of atlas.parts) {
        const mix = applyMask(layerMix(part.layer, next), partShown(part, shown, hidden));
        const focusOrgan = organFocusOn && part.layer === "organs";
        // A shared depth prepass would hide the heart behind other translucent organs.
        const mode = focusOrgan ? "blend" : blendModeFor(mix, "atlas");
        Object.assign(part.mesh, { visible: mix.visible });
        Object.assign(part.mesh.material, {
          opacity: organFocusOpacity(
            part,
            focusOrgan,
            atlasId === "bodyparts3d" && fittedBody !== null,
          ),
        });
        setGlucoseHeartOpacity(part.mesh.material as Material, focusOrgan);
        setBlendMode(part.mesh.material as Material, mode);
        setLayerPasses(part.mesh, part.layer, mode);
      }
    }
    if (moving) invalidate();
  });

  // Picks the body outline before any atlas is loaded, and atlas parts once one is.
  const readDepth = useCallback(() => depthRef.current, []);
  const ready = prepared !== null && transform !== null;
  useEffect(() => {
    if (!ready || !onHeartFocus || !focusesHeartHighlight(highlight, highlightFromPick))
      return;
    const box = heartGroupWorldBox(prepared.parts, targetDepth, layers, hiddenSystems);
    if (box) onHeartFocus(box);
  }, [
    ready,
    prepared,
    highlight,
    highlightFromPick,
    onHeartFocus,
    layers,
    hiddenSystems,
    targetDepth,
  ]);
  const pick = (
    <PickSurface
      enabled={onPick !== undefined}
      scanRoot={scanRoot}
      parts={ready ? prepared.parts : NO_PARTS}
      groups={ready ? prepared.groups : NO_GROUPS}
      getDepth={readDepth}
      layers={layers}
      hiddenSystems={hiddenSystems}
      onPick={onPick ?? ignorePick}
      onHeartFocus={onHeartFocus}
    />
  );
  if (!ready) return pick;
  return (
    <>
      {pick}
      <group
        position={transform.position}
        quaternion={transform.quaternion}
        scale={transform.scale}
      >
        <primitive object={prepared.root} />
        {frame === "standalone" && standaloneEffects?.({ atlas: prepared })}
        {activeVisualization ? (
          <AtlasVisualizationEffect
            visualization={activeVisualization.effect}
            atlasId={atlasId}
            atlas={prepared}
            reducedMotion={reducedMotion}
            vesselsVisible={vesselsVisible}
          />
        ) : null}
      </group>
    </>
  );
};
