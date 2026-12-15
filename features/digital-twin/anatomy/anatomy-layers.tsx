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
  Box3,
  Color,
  type Material,
  Matrix4,
  type Object3D,
  Quaternion,
  Vector3,
} from "three";

import { type DemoBodyId } from "@/packages/anatomy/demo-bodies";
import {
  type AtlasFit,
  fitAtlasToScan,
  placeFittedAtlas,
  type ScanFrame,
} from "@/packages/anatomy/fit";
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
import { type AtlasOrganCue } from "../replay/replay-organ-cues";
import { type Picked } from "../environment/pick-part";
import { PickSurface } from "../environment/pick-surface";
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
import { dropHeldAtlas, loadAtlasGltf } from "./load-atlas";
import { loadStandaloneVascularAtlas, VESSEL_SOURCE_URL } from "./standalone-vasculature";
import { prepareAtlas, type PreparedAtlas } from "./prepare-atlas";
import { SCAN_RENDER_ORDER, setLayerPasses, setScanRenderOrder } from "./depth-prepass";
import { focusesHeartHighlight, heartGroupWorldBox } from "./heart-geometry";
import { collectScanMaterials, readScanFrame } from "./scan-frame";
import { attachGlucoseHeartOpacity, setGlucoseHeartOpacity } from "./glucose-material";
import { organFocusOpacity } from "./organ-focus";
import { createAtlasOrganEffects } from "./atlas-organ-effects";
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
  requested,
  retry,
  targetDepth,
  layers,
  hiddenSystems,
  highlight,
  hoverHighlight,
  highlightFromPick = false,
  reducedMotion,
  onLoad,
  onPick,
  onHover,
  onHeartFocus,
  organPickAssist = false,
  frame = "scan",
  standaloneScanFrame = null,
  onStandaloneBounds,
  standaloneVessels = false,
  onAtlas,
  standaloneEffects,
  visualization = null,
  moving = false,
  sweep = false,
  arriveSwept = false,
  glowCues,
  organCues,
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
  hoverHighlight?: Highlight | null;
  highlightFromPick?: boolean;
  reducedMotion: boolean;
  onLoad: (load: AnatomyLoad) => void;
  /** A tap on the body or a part, inline and in the environment; absent, nothing picks. */
  onPick?: (picked: Picked | null) => void;
  onHover?: (target: Picked["target"] | null) => void;
  onHeartFocus?: (box: Box3) => void;
  /** Organ views: picks look through vessels and forgive near misses (PickSurface `assist`). */
  organPickAssist?: boolean;
  /**
   * `scan` fits the atlas to the body scan; `standalone` shows the reference
   * atlas in its own frame, without a scan.
   */
  frame?: "scan" | "standalone";
  standaloneScanFrame?: ScanFrame | null;
  onStandaloneBounds?: (
    box: Box3,
    fit: AtlasFit | null,
    source: ScanFrame | null,
  ) => void;
  /**
   * BodyParts3D's vessels in place of HRA's, with the atlas's `vesselFrame`
   * set so the vessel particles follow them. A failed HRA load keeps the
   * BodyParts3D atlas for the fallback; freed on unmount if nobody took it.
   */
  standaloneVessels?: boolean;
  /** The prepared atlas once it draws, null before and after: its meshes, for framing a part. */
  onAtlas?: (atlas: PreparedAtlas | null) => void;
  standaloneEffects?: (context: StandaloneAtlasEffects) => ReactNode;
  visualization?: AtlasVisualization | null;
  moving?: boolean;
  /**
   * Two stops only (#985), Body and Organs: a line sweeps down the body over
   * SWEEP_SECONDS, the skin cut away above it and the organs shown, and back.
   * No glass body is left behind. Reduced motion cross-fades instead.
   */
  sweep?: boolean;
  /**
   * With the sweep: when the organs are already wanted as the atlas
   * arrives, show them at once instead of sweeping down, so a view that
   * opens on the organs (Twin Recap's closing card) can sweep back up.
   */
  arriveSwept?: boolean;
  glowCues?: readonly AtlasGlowCue[];
  /**
   * Organ effects (ripple, gauge, sweep, wavefront) for the replay's current
   * time; they draw on organ groups, so only on an atlas that has them (HRA).
   * They play and pause with the glow and follow its reduced motion.
   */
  organCues?: readonly AtlasOrganCue[];
  glowPlaying?: boolean;
  glowReducedMotion?: boolean;
}>) => {
  const invalidate = useThree((state) => state.invalidate);
  const { ring, foreground } = useTwinPalette();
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
  const sweepRef = useRef(0);
  const wasReadyRef = useRef(false);
  const boundsRef = useRef<Box3 | null>(null);
  useEffect(() => {
    live.current = { targetDepth, layers, hiddenSystems, reducedMotion };
  });

  useEffect(() => {
    if (!requested) return;
    let cancelled = false;
    let loaded: PreparedAtlas | null = null;
    let lastPercent = -1;
    onLoad({ kind: "loading", percent: null });
    const load =
      frame === "standalone" && standaloneVessels
        ? (
            from: string,
            progress: (fraction: number | null) => void,
            isCancelled: () => boolean,
          ) => loadStandaloneVascularAtlas(from, progress, isCancelled)
        : loadAtlasGltf;
    load(
      url,
      (fraction) => {
        const percent = fraction === null ? null : Math.round(fraction * 100);
        if (cancelled || percent === lastPercent) return;
        lastPercent = percent ?? -1;
        onLoad({ kind: "loading", percent });
      },
      () => cancelled,
    )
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
  }, [requested, atlasId, fittedBody, url, retry, onLoad, frame, standaloneVessels]);
  // On unmount only: a change of atlas (the HRA fallback) still takes the held copy.
  const heldVessels = useRef(false);
  useEffect(() => {
    heldVessels.current ||= frame === "standalone" && standaloneVessels;
  }, [frame, standaloneVessels]);
  useEffect(
    () => () => {
      if (heldVessels.current) dropHeldAtlas(VESSEL_SOURCE_URL);
    },
    [],
  );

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
    if (frame === "standalone") {
      if (!standaloneScanFrame) return STANDALONE_FIT;
      const { hipAnchor, mirrorX } = ATLASES[atlasId];
      const match = fitAtlasToScan(
        { box: prepared.box, hipAnchor, mirrorX },
        standaloneScanFrame,
      );
      return match.ok ? match : STANDALONE_FIT;
    }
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
  }, [prepared, scanRoot, statureM, atlasId, fittedBody, frame, standaloneScanFrame]);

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
    if (frame === "standalone") {
      onStandaloneBounds?.(
        prepared.box,
        fit === STANDALONE_FIT ? null : fit,
        standaloneScanFrame,
      );
    }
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
  }, [prepared, fit, frame, onLoad, onStandaloneBounds, standaloneScanFrame, invalidate]);

  // The highlighted parts, read by the frame loop: the organ view keeps them opaque.
  const litRef = useRef<ReadonlySet<PreparedAtlas["parts"][number]>>(new Set());
  useEffect(() => {
    if (!prepared) return;
    const lit = new Set(highlight ? partsFor(highlight, prepared.parts) : []);
    litRef.current = lit;
    const hovered = new Set(
      hoverHighlight ? partsFor(hoverHighlight, prepared.parts) : [],
    );
    const colour = new Color(ring);
    const hoverColour = new Color(foreground);
    for (const part of prepared.parts) {
      setHighlighted(
        part.mesh.material as Material,
        lit.has(part) ? colour : hovered.has(part) ? hoverColour : null,
      );
    }
    invalidate();
    return () => {
      litRef.current = new Set();
      for (const part of prepared.parts) {
        setHighlighted(part.mesh.material as Material, null);
      }
    };
  }, [prepared, highlight, hoverHighlight, ring, foreground, invalidate]);

  const ready = prepared !== null && transform !== null;
  const replayGlow = useRef<ReturnType<typeof createAtlasReplayGlow> | null>(null);
  useLayoutEffect(() => {
    return () => {
      if (!replayGlow.current) return;
      replayGlow.current.dispose();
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
  const organEffects = useRef<ReturnType<typeof createAtlasOrganEffects> | null>(null);
  useLayoutEffect(() => {
    return () => {
      if (!organEffects.current) return;
      organEffects.current.dispose();
      organEffects.current = null;
      invalidate();
    };
  }, [invalidate, prepared, ready]);
  useLayoutEffect(() => {
    if (!ready || (!organEffects.current && !organCues?.length)) return;
    organEffects.current ??= createAtlasOrganEffects(prepared.root, prepared.parts);
    organEffects.current.setCues(organCues ?? []);
    invalidate();
  }, [organCues, invalidate, prepared, ready]);
  useLayoutEffect(() => {
    if (replayGlow.current || organEffects.current) invalidate();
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

    if (sweep) {
      const goal = ready && wanted >= SWEEP_ORGANS_FROM ? 1 : 0;
      // Time-true down to 10 fps; below that it slows rather than jumps.
      const step = Math.min(delta, 0.1) / (reduced ? FADE_SECONDS : SWEEP_SECONDS);
      const arriving = ready && !wasReadyRef.current;
      wasReadyRef.current = ready;
      const before = arriving && arriveSwept && goal === 1 ? 1 : sweepRef.current;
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
      if (moving || arriving || progress !== before) invalidate();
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
        const lit = litRef.current.has(part);
        // A shared depth prepass would hide the heart behind other translucent organs.
        // The lit organ draws opaque first; the see-through organs in front blend over it.
        const mode = focusOrgan && !lit ? "blend" : blendModeFor(mix, "atlas");
        Object.assign(part.mesh, { visible: mix.visible });
        Object.assign(part.mesh.material, {
          opacity: organFocusOpacity(
            part,
            focusOrgan,
            atlasId === "bodyparts3d" && fittedBody !== null,
            lit,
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
    const animatingOrgans =
      atlas === prepared &&
      ready &&
      organEffects.current?.frame(delta, glowPlaying, glowReducedMotion);
    if (moving || animatingGlow || animatingOrgans) invalidate();
  });

  // Picks the body outline before any atlas is loaded, and atlas parts once one is.
  const readDepth = useCallback(() => depthRef.current, []);
  useEffect(() => {
    if (!onAtlas || !ready) return;
    onAtlas(prepared);
    return () => onAtlas(null);
  }, [onAtlas, prepared, ready]);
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
      onHover={onHover}
      onHeartFocus={onHeartFocus}
      assist={organPickAssist}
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
