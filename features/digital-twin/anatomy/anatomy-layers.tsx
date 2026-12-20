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
import { type Picked } from "../environment/pick-part";
import { PickSurface } from "../environment/pick-surface";
import { useTwinPalette } from "../use-twin-palette";
import { type AnatomyLoad } from "./anatomy-state";
import {
  applyBoneVeil,
  applyMixToUniforms,
  applySweep,
  attachLayerFade,
  blendModeFor,
  createLayerUniforms,
  OWN_HUE,
  setBlendMode,
  setHighlighted,
  type LayerUniforms,
} from "./layer-material";
import { femaleSkeletonSupplement } from "./female-skeleton";
import { dropHeldAtlas, loadAtlasGltf } from "./load-atlas";
import { loadStandaloneVascularAtlas, VESSEL_SOURCE_URL } from "./standalone-vasculature";
import { keepAtlasFrame, withPeripheralNerves } from "./peripheral-nerves";
import { prepareAtlas, type PreparedAtlas } from "./prepare-atlas";
import { SCAN_RENDER_ORDER, setLayerPasses, setScanRenderOrder } from "./depth-prepass";
import { focusesHeartHighlight, heartGroupWorldBox } from "./heart-geometry";
import { collectScanMaterials, readScanFrame } from "./scan-frame";
import { attachGlucoseHeartOpacity, setGlucoseHeartOpacity } from "./glucose-material";
import { organFocusOpacity } from "./organ-focus";
import { ATLAS_LOOKS, glassOrganMode, isGlassSheet, lookOpacity } from "./atlas-look";
import { createAtlasReplayGlow } from "./atlas-replay-glow";
import { easeSweep, stepSweep, stepVeil, sweepWanted } from "./sweep-step";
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
const NO_GROUP_KEYS: readonly string[] = [];
const ignorePick = (): void => undefined;
const ignoreProgress = (): void => undefined;
const STANDALONE_FIT: AtlasFit = {
  matrix: new Matrix4(),
  scale: 1,
  anchor: "bbox",
  ok: true,
};

/** The Body ↔ Organs sweep's line (#985, timing in `sweep-step.ts`): its shape in metres. */
const SWEEP_PAD = 0.04;
const SWEEP_SOFT = 0.012;
/** The depth whose skin and bones mix is the veil over the organs (#1073). */
const VEIL_DEPTH = 3;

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
  skeletonUrl = null,
  requested,
  retry,
  targetDepth,
  layers,
  hiddenSystems,
  hiddenGroups = NO_GROUP_KEYS,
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
  peripheralNerves = false,
  onAtlas,
  standaloneEffects,
  visualization = null,
  moving = false,
  sweep = false,
  veil = false,
  arriveSwept = false,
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
  /**
   * Bones that join the atlas's skeleton layer, in the same frame as the
   * atlas file: the s0859 ribcage on HRA female (`skeletonUrlFor`). Null
   * loads the atlas alone.
   */
  skeletonUrl?: string | null;
  requested: boolean;
  retry: number;
  targetDepth: number;
  layers: Readonly<Record<AtlasLayerId, boolean>>;
  hiddenSystems: readonly OrganSystem[];
  /** Organ groups the viewer hid (`atlas-look.ts`); none by default. */
  hiddenGroups?: readonly string[];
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
  /**
   * Adds the HRA atlas's peripheral nerves (`peripheral-nerves.ts`) when
   * their file is installed, outside the Blender-fitted atlas. The caller
   * shows their credit (`NerveCredit`).
   */
  peripheralNerves?: boolean;
  /** The prepared atlas once it draws, null before and after: its meshes, for framing a part. */
  onAtlas?: (atlas: PreparedAtlas | null) => void;
  standaloneEffects?: (context: StandaloneAtlasEffects) => ReactNode;
  visualization?: AtlasVisualization | null;
  moving?: boolean;
  /**
   * Two stops only (#985), Body and Organs: a line sweeps down the body over
   * SWEEP_SECONDS, the skin cut away above it and the organs shown, and back.
   * No glass body is left behind. Reduced motion cross-fades instead. A new
   * body (the demo, a Vitronic scan) starts on its surface and sweeps again.
   */
  sweep?: boolean;
  /**
   * With the sweep: keep the see-through skin and bones (#1073) over the
   * organs once the sweep has reached them, instead of the organs alone.
   */
  veil?: boolean;
  /**
   * With the sweep: when the organs are already wanted as the atlas
   * arrives, show them at once instead of sweeping down, so a view that
   * opens on the organs (Twin Recap's closing card) can sweep back up.
   */
  arriveSwept?: boolean;
  glowCues?: readonly AtlasGlowCue[];
  glowPlaying?: boolean;
  glowReducedMotion?: boolean;
}>) => {
  const invalidate = useThree((state) => state.invalidate);
  const { ring, foreground, "twin-bone": bone } = useTwinPalette();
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
  const live = useRef({
    targetDepth,
    layers,
    hiddenSystems,
    hiddenGroups,
    reducedMotion,
  });
  /** The parts the highlight lights now, for the atlas look's glass. */
  const litRef = useRef<ReadonlySet<PreparedAtlas["parts"][number]>>(new Set());
  const sweepRef = useRef(0);
  const veilRef = useRef(0);
  const wasReadyRef = useRef(false);
  /** The body the sweep last drew, so a new body starts on its surface. */
  const bodyRef = useRef<Object3D | null>(null);
  const boundsRef = useRef<Box3 | null>(null);
  useEffect(() => {
    live.current = { targetDepth, layers, hiddenSystems, hiddenGroups, reducedMotion };
  });

  useEffect(() => {
    if (!requested) return;
    let cancelled = false;
    let loaded: PreparedAtlas | null = null;
    let lastPercent = -1;
    onLoad({ kind: "loading", percent: null });
    const loadAtlas =
      frame === "standalone" && standaloneVessels
        ? (
            from: string,
            progress: (fraction: number | null) => void,
            isCancelled: () => boolean,
          ) => loadStandaloneVascularAtlas(from, progress, isCancelled)
        : loadAtlasGltf;
    const load =
      peripheralNerves && fittedBody === null
        ? withPeripheralNerves(loadAtlas, atlasId)
        : loadAtlas;
    // A skeleton that fails to load leaves the atlas exactly as without it.
    const bones =
      skeletonUrl === null
        ? Promise.resolve(null)
        : loadAtlasGltf(skeletonUrl, ignoreProgress, () => cancelled).catch(
            (error: unknown) => {
              if (!cancelled) console.warn("[anatomy] Skeleton not loaded", error);
              return null;
            },
          );
    const atlas = load(
      url,
      (fraction) => {
        const percent = fraction === null ? null : Math.round(fraction * 100);
        if (cancelled || percent === lastPercent) return;
        lastPercent = percent ?? -1;
        onLoad({ kind: "loading", percent });
      },
      () => cancelled,
    );
    atlas.catch(() => {
      void bones.then((skeleton) => skeleton && disposeObject3D(skeleton.scene));
    });
    Promise.all([atlas, bones])
      .then(([gltf, skeleton]) => {
        if (cancelled) {
          disposeObject3D(gltf.scene);
          if (skeleton) disposeObject3D(skeleton.scene);
          return;
        }
        let ready: PreparedAtlas;
        try {
          ready = keepAtlasFrame(
            prepareAtlas(
              gltf.scene,
              ATLASES[atlasId],
              skeleton ? femaleSkeletonSupplement(skeleton.scene) : null,
            ),
          );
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
  }, [
    requested,
    atlasId,
    fittedBody,
    url,
    skeletonUrl,
    retry,
    onLoad,
    frame,
    standaloneVessels,
    peripheralNerves,
  ]);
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

  useEffect(() => {
    if (!prepared) return;
    const lit = new Set(highlight ? partsFor(highlight, prepared.parts) : []);
    litRef.current = lit;
    const hovered = new Set(
      hoverHighlight ? partsFor(hoverHighlight, prepared.parts) : [],
    );
    const colour = ATLAS_LOOKS[atlasId].litColour === "own" ? OWN_HUE : new Color(ring);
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
  }, [prepared, highlight, hoverHighlight, ring, foreground, atlasId, invalidate]);

  // Seen through, the bones take the theme's quiet bone tone, not dark glass.
  useEffect(() => {
    if (!prepared) return;
    applyBoneVeil(prepared.uniforms.skeleton, new Color(bone));
    invalidate();
  }, [prepared, bone, invalidate]);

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
  }, [targetDepth, layers, hiddenSystems, hiddenGroups, organFocusOn, veil, invalidate]);
  useLayoutEffect(() => {
    if (replayGlow.current) invalidate();
  }, [glowPlaying, glowReducedMotion, invalidate]);

  useFrame(({ camera }, delta) => {
    const {
      targetDepth: wanted,
      layers: shown,
      hiddenSystems: hidden,
      hiddenGroups: hiddenParts,
      reducedMotion: reduced,
    } = live.current;
    const atlas = preparedRef.current;
    const ready = atlas !== null && fitOkRef.current;
    const look = ATLAS_LOOKS[atlasId];
    const lit = litRef.current;
    const next = dampDepth(depthRef.current, ready ? wanted : 0, delta, reduced);
    const moving = next !== depthRef.current;
    depthRef.current = next;

    if (sweep) {
      const arriving = ready && !wasReadyRef.current;
      wasReadyRef.current = ready;
      const newBody =
        scanRoot !== null && bodyRef.current !== null && bodyRef.current !== scanRoot;
      if (scanRoot !== null) bodyRef.current = scanRoot;
      const { before, progress } = stepSweep({
        progress: sweepRef.current,
        ready,
        wanted: sweepWanted(wanted, newBody ? 0 : veilRef.current),
        delta,
        reduced,
        arriving,
        arriveSwept,
        newBody,
      });
      sweepRef.current = progress;
      const veilBefore = veilRef.current;
      const veiled = stepVeil({
        on: veil,
        veilProgress: veilBefore,
        sweepProgress: progress,
        ready,
        wanted,
        delta,
        newBody,
      });
      veilRef.current = veiled;
      const veilEased = easeSweep(veiled);
      const eased = easeSweep(progress);
      const root = scanRoot;
      if (root && (boundsRef.current === null || newBody || progress === 0)) {
        boundsRef.current = new Box3().setFromObject(root);
      }
      const box = boundsRef.current;
      const line = box
        ? box.max.z + SWEEP_PAD - eased * (box.max.z - box.min.z + 2 * SWEEP_PAD)
        : 0;
      const cutting = !reduced && box !== null && eased > 0 && eased < 1;
      for (const surface of scanSurfacesRef.current) {
        const alpha = reduced ? 1 - eased : eased >= 1 ? 0 : 1;
        if (veilEased > 0) {
          // Over the organs, the skin is the Organs view's glass (#1073).
          const glass = layerMix("scan", VEIL_DEPTH);
          const veiledAlpha = glass.alpha * veilEased;
          applyMixToUniforms(surface.uniforms, {
            ...glass,
            alpha: veiledAlpha,
            visible: veiledAlpha > 0,
          });
          applySweep(surface.uniforms, null);
          setBlendMode(surface.material, "blend");
          continue;
        }
        applyMixToUniforms(surface.uniforms, { alpha, fade: 0, visible: alpha > 0 });
        applySweep(
          surface.uniforms,
          cutting ? { line, soft: SWEEP_SOFT, keep: "below" } : null,
        );
        setBlendMode(surface.material, alpha >= 1 ? "solid" : "blend");
      }
      if (atlas) {
        const fullBones = layerMix("skeleton", VEIL_DEPTH);
        const bones = {
          ...fullBones,
          alpha: fullBones.alpha * veilEased,
          visible: fullBones.alpha * veilEased > 0,
        };
        for (const layer of ATLAS_LAYER_IDS) {
          if (layer === "skeleton" && veilEased > 0) {
            applyMixToUniforms(atlas.uniforms[layer], bones);
            applySweep(atlas.uniforms[layer], null);
            continue;
          }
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
          if (part.layer === "skeleton" && veilEased > 0) {
            const mix = applyMask(bones, partShown(part, shown, hidden, hiddenParts));
            const mode = blendModeFor(mix, "atlas");
            Object.assign(part.mesh, { visible: mix.visible });
            Object.assign(part.mesh.material, {
              opacity: lookOpacity(look, part, lit.has(part), lit.size > 0),
            });
            setBlendMode(part.mesh.material as Material, mode);
            setLayerPasses(
              part.mesh,
              part.layer,
              mode,
              look.skeletonOverScan,
              isGlassSheet(look, part),
            );
            continue;
          }
          const shownPart =
            part.layer === "organs" &&
            eased > 0 &&
            partShown(part, shown, hidden, hiddenParts);
          const looked = lookOpacity(look, part, lit.has(part), lit.size > 0);
          const mode = glassOrganMode(
            look,
            part,
            looked,
            reduced && eased < 1 ? "fade" : "solid",
          );
          Object.assign(part.mesh, { visible: shownPart });
          Object.assign(part.mesh.material, { opacity: looked });
          setBlendMode(part.mesh.material as Material, mode);
          setLayerPasses(part.mesh, part.layer, mode, false, isGlassSheet(look, part));
        }
      }
      if (moving || arriving || progress !== before || veiled !== veilBefore)
        invalidate();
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
        const mix = applyMask(
          layerMix(part.layer, next),
          partShown(part, shown, hidden, hiddenParts),
        );
        const focusOrgan = organFocusOn && part.layer === "organs";
        const looked = focusOrgan
          ? 1
          : lookOpacity(look, part, lit.has(part), lit.size > 0);
        // A shared depth prepass would hide the heart behind other translucent
        // organs. A dimmed organ under the atlas look shares one with the other
        // dimmed organs only, so they cannot stack into a wash (`atlas-look.ts`).
        const mode = focusOrgan
          ? "blend"
          : glassOrganMode(look, part, looked, blendModeFor(mix, "atlas"));
        Object.assign(part.mesh, { visible: mix.visible });
        Object.assign(part.mesh.material, {
          opacity: focusOrgan
            ? organFocusOpacity(
                part,
                focusOrgan,
                atlasId === "bodyparts3d" && fittedBody !== null,
              )
            : looked,
        });
        setGlucoseHeartOpacity(part.mesh.material as Material, focusOrgan);
        setBlendMode(part.mesh.material as Material, mode);
        setLayerPasses(
          part.mesh,
          part.layer,
          mode,
          look.skeletonOverScan,
          isGlassSheet(look, part),
        );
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
