"use client";

import { useFrame, useThree } from "@react-three/fiber";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  type Box3,
  Color,
  type Material,
  Matrix4,
  type Object3D,
  Quaternion,
  Vector3,
} from "three";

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
import { type OrganSystem } from "@/packages/anatomy/systems";

import { disposeObject3D } from "../dispose-object";
import { type AtlasGlowCue } from "../replay/replay-glow-cues";
import { type Picked } from "../environment/pick-part";
import { PickSurface } from "../environment/pick-surface";
import { useTwinPalette } from "../use-twin-palette";
import { type AnatomyLoad } from "./anatomy-state";
import {
  applyMixToUniforms,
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
import { collectScanMaterials, readScanFrame } from "./scan-frame";
import { attachGlucoseHeartOpacity, setGlucoseHeartOpacity } from "./glucose-material";
import { organFocusOpacity } from "./organ-focus";
import { createAtlasReplayGlow } from "./atlas-replay-glow";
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

const NO_PARTS: PreparedAtlas["parts"] = [];
const NO_GROUPS: PreparedAtlas["groups"] = [];
const ignorePick = (): void => undefined;
const STANDALONE_FIT: AtlasFit = {
  matrix: new Matrix4(),
  scale: 1,
  anchor: "bbox",
  ok: true,
};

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
  glowCues,
  glowPlaying = false,
  glowReducedMotion = reducedMotion,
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
  glowCues?: readonly AtlasGlowCue[];
  glowPlaying?: boolean;
  glowReducedMotion?: boolean;
}>) => {
  const invalidate = useThree((state) => state.invalidate);
  const ring = useTwinPalette().ring;
  const url =
    fittedBody === null ? atlasApiUrl(atlasId) : fittedAtlasApiUrl(fittedBody, atlasId);
  // State renders the atlas; the refs are what the frame loop mutates, since
  // three.js objects are configured in place every frame.
  const [prepared, setPrepared] = useState<PreparedAtlas | null>(null);
  const preparedRef = useRef<PreparedAtlas | null>(null);
  const scanSurfacesRef = useRef<readonly ScanSurface[]>([]);
  const fitOkRef = useRef(false);
  const depthRef = useRef(0);
  const activeVisualization = resolveAtlasVisualization(visualization, {
    atlasId,
    fitted: fittedBody !== null,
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
  useEffect(() => {
    live.current = { targetDepth, layers, hiddenSystems, reducedMotion };
  });

  useEffect(() => {
    if (!requested) return;
    let cancelled = false;
    let loaded: PreparedAtlas | null = null;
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
        let ready: PreparedAtlas;
        try {
          ready = prepareAtlas(gltf.scene, ATLASES[atlasId]);
          if (atlasId === "bodyparts3d" && fittedBody === null) {
            for (const part of ready.parts) {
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
          disposeObject3D(ready.root);
          return;
        }
        loaded = ready;
        preparedRef.current = ready;
        setPrepared(ready);
      })
      .catch(() => {
        if (!cancelled) onLoad({ kind: "error" });
      });
    return () => {
      cancelled = true;
      preparedRef.current = null;
      setPrepared(null);
      if (loaded) {
        loaded.root.removeFromParent();
        disposeObject3D(loaded.root);
      }
    };
  }, [requested, atlasId, fittedBody, url, retry, onLoad]);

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

  const transform = useMemo(() => {
    if (!fit?.ok) return null;
    const position = new Vector3();
    const quaternion = new Quaternion();
    const scale = new Vector3();
    fit.matrix.decompose(position, quaternion, scale);
    return { position, quaternion, scale };
  }, [fit]);

  useEffect(() => {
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
    });
    if (process.env.NODE_ENV === "development" && prepared.triangles > TRIANGLE_WARNING) {
      console.warn(
        `[anatomy] ${Math.round(prepared.triangles / 1000)}k atlas triangles; at most three layers draw at once.`,
      );
    }
    invalidate();
  }, [prepared, fit, frame, onLoad, onStandaloneBounds, invalidate]);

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

  const ready = prepared !== null && transform !== null;
  const replayGlow = useRef<ReturnType<typeof createAtlasReplayGlow> | null>(null);
  useLayoutEffect(() => {
    return () => {
      if (!replayGlow.current) return;
      replayGlow.current?.dispose();
      replayGlow.current = null;
      invalidate();
    };
  }, [invalidate, prepared, ready]);
  useLayoutEffect(() => {
    if (!ready || (!replayGlow.current && !glowCues?.length)) return;
    replayGlow.current ??= createAtlasReplayGlow(prepared.root, prepared.parts);
    replayGlow.current.setCues(glowCues ?? []);
    invalidate();
  }, [glowCues, invalidate, prepared, ready]);
  // Frames render on demand: kick one whenever an input changes.
  useEffect(() => {
    invalidate();
  }, [targetDepth, layers, hiddenSystems, organFocusOn, invalidate]);
  useLayoutEffect(() => {
    if (replayGlow.current) invalidate();
  }, [glowPlaying, glowReducedMotion, invalidate]);

  useFrame(({ camera }, delta) => {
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
    const animatingGlow =
      atlas === prepared &&
      ready &&
      replayGlow.current?.frame(camera, delta, glowPlaying, glowReducedMotion);
    if (moving || animatingGlow) invalidate();
  });

  // Picks the body outline before any atlas is loaded, and atlas parts once one is.
  const readDepth = useCallback(() => depthRef.current, []);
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
