"use client";

import { Canvas, type RootState, useFrame, useThree } from "@react-three/fiber";
import {
  memo,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Box3, OrthographicCamera, PerspectiveCamera, Vector3 } from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

import { DEPTH_MAX } from "@/packages/anatomy/layers";
import { type AtlasFit, type ScanFrame } from "@/packages/anatomy/fit";
import { ATLASES, type AtlasId, type AtlasScheme } from "@/packages/anatomy/manifest";
import { type Highlight } from "@/packages/anatomy/highlight";

import { AnatomyLayers, type StandaloneAtlasEffects } from "../anatomy/anatomy-layers";
import { type PreparedAtlas } from "../anatomy/prepare-atlas";
import { type ExplodeRequest } from "../anatomy/explode-view";
import { BACK_TO_WHOLE, TAKE_APART } from "../anatomy/anatomy-copy";
import { type AnatomyLoad } from "../anatomy/anatomy-state";
import { type BodySex } from "../anatomy/atlas-sex";
import { type GlucoseStatus } from "../anatomy/glucose-flow";
import { type Picked } from "../environment/pick-part";
import { WALK_SURFACE_ATTR } from "../environment/walk-controls";
import { type AtlasGlowCue } from "../replay/replay-glow-cues";
import { type AtlasOrganCue } from "../replay/replay-organ-cues";
import { isBoneGroup, organGroups, yourDayOrgan } from "./your-day-organs";
import {
  ContextLossWatcher,
  MAX_ZOOM_DISTANCE,
  MIN_ZOOM_DISTANCE,
  useWebglAvailable,
} from "../scan-scene";
import { YOUR_DAY_COPY } from "../twin-page-copy";
import { createLiveValue, type LiveValue, useLiveValue } from "./replay/live-value";
import { YourDayParticleOverlay } from "./replay/your-day-particle-overlay";
import { YourDayVitalsEffects } from "./replay/your-day-vitals-effects";
import { type ReplayParticleModel } from "./replay/your-day-particle-model";
import {
  createYourDayParticleView,
  type YourDayParticleView,
} from "./replay/your-day-particle-view";
import {
  applyYourDayCameraPose,
  organAtlasBox,
  organWorldBox,
  yourDayCameraPose,
  yourDayOrganPose,
  yourDayRegionPose,
  type YourDayCameraRequest,
} from "./your-day-camera";
import { type ScanCameraHandoff } from "./scan-camera-handoff";
import {
  isOrganAtlas,
  NO_FAILED_ATLASES,
  yourDayAtlas,
  yourDayAtlasChain,
  yourDayAtlasNeedsRetry,
  yourDayAtlasNote,
  yourDayAvailability,
} from "./your-day-atlas";

const COPY = YOUR_DAY_COPY.viewer;
// Two views only (#984, #985): organs, no muscle or skeleton rim behind them.
/** The organs, with the bones seen through behind them (#1150). */
const LAYERS = { muscle: false, skeleton: true, organs: true } as const;
const BONE_LAYERS = { muscle: false, skeleton: true, organs: false } as const;
const NO_HIDDEN_SYSTEMS = [] as const;
const NO_PARTICLE_MODELS = [] as const;
const NO_GLOW_CUES: readonly AtlasGlowCue[] = [];
const NO_ORGAN_CUES: readonly AtlasOrganCue[] = [];
/** The camera's focus while the body is apart and nothing is picked, and how far it steps back. */
/** The organ groups of no atlas: loading, failed or lost. */
const NO_GROUPS: ReadonlySet<string> = new Set();
const APART_VIEW = "apart";
const APART_ZOOM = 0.8;
const ignoreParticleStatus = () => undefined;

export type YourDayOrgan = Readonly<{ id: string; label: string }>;

type ReplayVitals = Readonly<{
  playing: boolean;
  reducedMotion: boolean;
  bpm: number | null;
  glowCues: readonly AtlasGlowCue[];
  organCues: readonly AtlasOrganCue[];
}>;

/** The heartbeat, read from `vitals` so a new rate re-renders only this, not the atlas. */
function LiveVitalsEffects({
  atlas,
  vitals,
  scheme,
  particleView,
  needsVesselFrame,
  onVesselsPlaced,
}: StandaloneAtlasEffects &
  Readonly<{
    vitals: LiveValue<ReplayVitals>;
    scheme: AtlasScheme;
    particleView: YourDayParticleView;
    needsVesselFrame: boolean;
    onVesselsPlaced: (placed: boolean) => void;
  }>) {
  const playing = useLiveValue(vitals, (value) => value.playing);
  const reducedMotion = useLiveValue(vitals, (value) => value.reducedMotion);
  const bpm = useLiveValue(vitals, (value) => value.bpm);
  return (
    <YourDayVitalsEffects
      atlas={atlas}
      playing={playing}
      reducedMotion={reducedMotion}
      bpm={bpm}
      scheme={scheme}
      particleView={particleView}
      needsVesselFrame={needsVesselFrame}
      onVesselsPlaced={onVesselsPlaced}
    />
  );
}

export type ViewerEffects = Readonly<{
  playing?: boolean;
  /** Atlas glow for the replay's current time, from the picked charts' cues. */
  glowCues?: readonly AtlasGlowCue[];
  /** Organ effects for the replay's current time, from the picked charts' cues. */
  organCues?: readonly AtlasOrganCue[];
  reducedMotion?: boolean;
  bpm?: number | null;
  particles?: readonly ReplayParticleModel[];
  particleRetry?: number;
  onParticleStatus?: (status: GlucoseStatus) => void;
  showVitals?: boolean;
  cameraRequest?: YourDayCameraRequest;
  organ?: YourDayOrgan | null;
  onOrgan?: (organ: YourDayOrgan) => void;
  onClearOrgan?: () => void;
  /**
   * The organ groups of the atlas drawn: none (an empty set) while one loads,
   * when none could, or while the graphics context is lost.
   */
  onOrganAtlas?: (groups: ReadonlySet<string>) => void;
  /** Whether the body is taken apart, for what the effects outside the view show. */
  onApart?: (apart: boolean) => void;
}>;

/** "failed": every atlas failed to load, which a Try again can mend. */
export type ViewerAvailability = "loading" | "ready" | "unavailable" | "failed";

type ReferenceAtlasProps = Omit<
  ViewerEffects,
  | "particles"
  | "particleRetry"
  | "onParticleStatus"
  | "playing"
  | "reducedMotion"
  | "bpm"
  | "glowCues"
  | "organCues"
  | "onOrganAtlas"
  | "onApart"
  | "onClearOrgan"
> &
  Readonly<{
    onLoad: (load: AnatomyLoad) => void;
    onFirstFrame: (source: ScanCameraHandoff | null) => void;
    handoff: ScanCameraHandoff | null;
    atlasId: AtlasId;
    /** Reloads the atlas when it changes. */
    atlasRetry: number;
    /** The canvas's own camera, captured before the atlas swaps in a scan-matched one. */
    standaloneCamera: RootState["camera"];
    particleView: YourDayParticleView;
    onVesselsPlaced: (placed: boolean) => void;
    vitals: LiveValue<ReplayVitals>;
    hoveredGroup?: string;
    onHoverOrgan: (organ: YourDayOrgan | null) => void;
    /** The body taken apart (#935); a selected organ then comes out on its own. */
    apart: boolean;
  }>;

function ReferenceAtlas({
  onLoad,
  onFirstFrame,
  handoff,
  vitals,
  particleView,
  onVesselsPlaced,
  cameraRequest,
  showVitals,
  atlasId,
  atlasRetry,
  standaloneCamera,
  organ,
  onOrgan,
  hoveredGroup,
  onHoverOrgan,
  apart,
}: ReferenceAtlasProps) {
  const reducedMotion = useLiveValue(vitals, (value) => value.reducedMotion);
  const selected = organ?.id;
  const explode = useMemo<ExplodeRequest>(
    () => ({
      step: apart ? "apart" : "whole",
      organ: apart && selected ? organGroups(selected) : [],
      reducedMotion,
    }),
    [apart, selected, reducedMotion],
  );
  // An organ lights all its groups: the brain is two (yourDayOrgan).
  const highlight = useMemo<Highlight | null>(
    () => (selected ? { kind: "groups", ids: [...organGroups(selected)] } : null),
    [selected],
  );
  const hoverHighlight = useMemo<Highlight | null>(
    () => (hoveredGroup ? { kind: "groups", ids: [...organGroups(hoveredGroup)] } : null),
    [hoveredGroup],
  );
  const onPick = useCallback(
    (picked: Picked | null) => {
      const target = picked?.target;
      if (target?.kind === "part" && target.group)
        onOrgan?.(yourDayOrgan(target.group, target.label));
    },
    [onOrgan],
  );
  const onHover = useCallback(
    (target: Picked["target"] | null) => {
      onHoverOrgan(
        target?.kind === "part" && target.group
          ? yourDayOrgan(target.group, target.label)
          : null,
      );
    },
    [onHoverOrgan],
  );
  // The glow changes only at cue boundaries and on play or pause, not every frame.
  const playing = useLiveValue(vitals, (value) => value.playing);
  const glowCues = useLiveValue(vitals, (value) => value.glowCues);
  const organCues = useLiveValue(vitals, (value) => value.organCues);
  const [placement, setPlacement] = useState<{
    box: Box3;
    fit: AtlasFit | null;
    source: ScanFrame | null;
  } | null>(null);
  const onBounds = useCallback(
    (box: Box3, fit: AtlasFit | null, source: ScanFrame | null) => {
      setPlacement({ box, fit, source });
    },
    [],
  );
  const get = useThree((state) => state.get);
  const set = useThree((state) => state.set);
  const matched = placement?.source === handoff?.frame && placement?.fit ? handoff : null;
  const camera = useMemo(
    () => matched?.camera.clone() ?? standaloneCamera,
    [matched, standaloneCamera],
  );
  const box = placement?.box;
  const canvas = useThree((state) => state.gl.domElement);
  const { width, height } = useThree((state) => state.size);
  const invalidate = useThree((state) => state.invalidate);
  const orbitRef = useRef<OrbitControls | null>(null);
  const fittedZoom = useRef<number | null>(null);
  const matchedPose = useRef<ReturnType<typeof yourDayCameraPose> | null>(null);
  const appliedFocus = useRef<string | YourDayCameraRequest>(undefined);
  const [atlas, setAtlas] = useState<PreparedAtlas | null>(null);
  const firstFrame = useRef<number | null>(null);
  const transition = useRef<{
    from: ReturnType<typeof yourDayCameraPose>;
    to: ReturnType<typeof yourDayRegionPose>;
    elapsed: number;
    duration: number;
  } | null>(null);

  useLayoutEffect(() => {
    if (!box || box.isEmpty() || placement?.source !== (handoff?.frame ?? null)) return;
    if (!(camera instanceof OrthographicCamera || camera instanceof PerspectiveCamera))
      return;
    const center = matched ? matched.target.clone() : new Vector3();
    if (matched) {
      matchedPose.current = yourDayCameraPose(
        matched.camera,
        center,
        matched.camera.zoom,
      );
    } else {
      const body = yourDayRegionPose(yourDayCameraPose(camera, center, camera.zoom), box);
      applyYourDayCameraPose(camera, center, camera.zoom, body, body, 1);
      camera.lookAt(center);
    }
    set({ camera });
    const orbit = new OrbitControls(camera, canvas);
    orbit.target.copy(center);
    const redraw = () => invalidate();
    const cancelTransition = () => {
      transition.current = null;
    };
    orbit.addEventListener("change", redraw);
    orbit.addEventListener("start", cancelTransition);
    orbit.update();
    if (matched) {
      camera.position.copy(matched.camera.position);
      camera.quaternion.copy(matched.camera.quaternion);
    }
    orbitRef.current = orbit;
    invalidate();
    return () => {
      orbit.removeEventListener("change", redraw);
      orbit.removeEventListener("start", cancelTransition);
      orbit.dispose();
      orbitRef.current = null;
      fittedZoom.current = null;
      matchedPose.current = null;
      appliedFocus.current = undefined;
      transition.current = null;
      if (firstFrame.current !== null) cancelAnimationFrame(firstFrame.current);
      firstFrame.current = null;
      if (get().camera === camera && camera !== standaloneCamera)
        set({ camera: standaloneCamera });
    };
  }, [
    box,
    camera,
    canvas,
    get,
    handoff,
    invalidate,
    matched,
    placement,
    set,
    standaloneCamera,
  ]);

  useLayoutEffect(() => {
    const orbit = orbitRef.current;
    if (!orbit || !box || width === 0 || height === 0) return;
    if (matched && camera instanceof PerspectiveCamera) {
      fittedZoom.current = matched.camera.zoom;
      orbit.minDistance = MIN_ZOOM_DISTANCE;
      orbit.maxDistance = MAX_ZOOM_DISTANCE;
      Object.assign(camera, { aspect: width / height });
      camera.updateProjectionMatrix();
      invalidate();
      return;
    }
    if (!(camera instanceof OrthographicCamera)) return;
    const size = box.getSize(new Vector3());
    const nextFit = 0.9 * Math.min(height / size.y, width / size.x);
    const scale = fittedZoom.current === null ? 1 : camera.zoom / fittedZoom.current;
    fittedZoom.current = nextFit;
    orbit.minZoom = nextFit * 0.5;
    orbit.maxZoom = nextFit * 5;
    Object.assign(camera, { zoom: nextFit * scale });
    camera.updateProjectionMatrix();
    invalidate();
  }, [box, camera, handoff, height, invalidate, matched, placement, width]);

  // A selected organ (clicked, or a chart's "Show anatomy") is what the camera
  // frames; else a region request (Recap's heart); else the whole body. While
  // the body is apart the picked organ comes to the front itself, so the camera
  // keeps the whole view.
  // Apart, the camera also steps back, so the organs' lanes fit.
  const framed = apart ? undefined : selected;
  const focus = framed ?? cameraRequest ?? (apart ? APART_VIEW : undefined);
  useLayoutEffect(() => {
    const orbit = orbitRef.current;
    const zoom = fittedZoom.current;
    if (
      appliedFocus.current === focus ||
      !orbit ||
      !box ||
      zoom === null ||
      width === 0 ||
      height === 0 ||
      !(camera instanceof OrthographicCamera || camera instanceof PerspectiveCamera)
    )
      return;
    // An organ or region asked for before the meshes are ready waits for them.
    if ((framed || cameraRequest) && !atlas) return;
    const from = yourDayCameraPose(camera, orbit.target, zoom);
    const home = matchedPose.current;
    const organ = framed && atlas ? organWorldBox(atlas, framed) : null;
    const region = cameraRequest?.region;
    // The region's own meshes when the atlas has them (HRA); else the fractions.
    const to = yourDayRegionPose(
      from,
      box,
      region,
      region && atlas ? organAtlasBox(atlas, region) : null,
    );
    const whole =
      home && placement?.fit
        ? cameraRequest
          ? {
              ...to,
              target: to.target.applyMatrix4(placement.fit.matrix),
              offset: to.offset.normalize().multiplyScalar(home.offset.length()),
            }
          : home
        : to;
    transition.current = {
      from,
      to:
        organ && atlas
          ? // World boxes: the fit is already in them.
            yourDayOrganPose(from, organ, new Box3().setFromObject(atlas.root))
          : focus === APART_VIEW
            ? { ...whole, zoomScale: whole.zoomScale * APART_ZOOM }
            : whole,
      elapsed: 0,
      duration: focus ? 0.65 : 0.85,
    };
    appliedFocus.current = focus;
    invalidate();
  }, [
    atlas,
    box,
    camera,
    cameraRequest,
    focus,
    framed,
    height,
    invalidate,
    placement,
    width,
  ]);

  const picking = onOrgan !== undefined;
  const bonesVisible =
    isOrganAtlas(atlasId) &&
    organ !== null &&
    organ !== undefined &&
    isBoneGroup(organ.id);
  useLayoutEffect(() => {
    invalidate();
  }, [bonesVisible, invalidate]);
  useLayoutEffect(() => {
    if (picking) return () => onHoverOrgan(null);
  }, [picking, bonesVisible, onHoverOrgan]);

  useLayoutEffect(() => {
    if (reducedMotion && transition.current) invalidate();
  }, [invalidate, reducedMotion]);

  useLayoutEffect(
    () => () => {
      if (firstFrame.current !== null) cancelAnimationFrame(firstFrame.current);
      firstFrame.current = null;
    },
    [],
  );

  useFrame((_, delta) => {
    if (firstFrame.current === null && box && fittedZoom.current !== null) {
      // useFrame runs before Three draws. Report readiness on the next frame.
      firstFrame.current = requestAnimationFrame(() => onFirstFrame(handoff));
    }
    const next = transition.current;
    const orbit = orbitRef.current;
    const zoom = fittedZoom.current;
    if (
      !next ||
      !orbit ||
      zoom === null ||
      !(camera instanceof OrthographicCamera || camera instanceof PerspectiveCamera)
    )
      return;
    next.elapsed += Math.min(delta, 0.05);
    const progress = reducedMotion ? 1 : Math.min(next.elapsed / next.duration, 1);
    applyYourDayCameraPose(camera, orbit.target, zoom, next.from, next.to, progress);
    orbit.update();
    if (progress === 1) transition.current = null;
    else invalidate();
  });

  const scheme = ATLASES[atlasId].scheme;
  const organView = isOrganAtlas(atlasId);
  const renderEffects = useCallback(
    ({ atlas }: StandaloneAtlasEffects) => (
      <LiveVitalsEffects
        atlas={atlas}
        vitals={vitals}
        scheme={scheme}
        particleView={particleView}
        needsVesselFrame={organView}
        onVesselsPlaced={onVesselsPlaced}
      />
    ),
    [onVesselsPlaced, organView, particleView, scheme, vitals],
  );
  // The anatomy is a large tree: render it again only when its own inputs change.
  return useMemo(
    () => (
      <AnatomyLayers
        atlasId={atlasId}
        scanRoot={null}
        statureM={null}
        requested
        retry={atlasRetry}
        targetDepth={bonesVisible ? 2 : DEPTH_MAX}
        layers={bonesVisible ? BONE_LAYERS : LAYERS}
        hiddenSystems={NO_HIDDEN_SYSTEMS}
        highlight={highlight}
        hoverHighlight={hoverHighlight}
        onPick={picking ? onPick : undefined}
        onHover={picking ? onHover : undefined}
        organPickAssist
        fullStrengthBones
        reducedMotion
        onLoad={onLoad}
        frame="standalone"
        standaloneVessels={organView}
        onAtlas={setAtlas}
        standaloneScanFrame={handoff?.frame}
        onStandaloneBounds={onBounds}
        // On the organ view always on, readings or not: the effects also turn
        // on its see-through organs, so a selected organ is never hidden behind
        // the others on a day (or a range's day) without a heart rate or
        // particles. The heartbeat waits for a rate; the particles have their
        // own gate. BodyParts3D (Recap, the fallback) has nothing to pick, so it
        // keeps main's opaque organs until there are vitals to show.
        standaloneEffects={organView || showVitals ? renderEffects : undefined}
        // The glow lights organs where they sit, so it waits while the body is apart.
        glowCues={apart ? NO_GLOW_CUES : glowCues}
        organCues={organCues}
        glowPlaying={playing}
        glowReducedMotion={reducedMotion}
        explode={explode}
      />
    ),
    [
      apart,
      explode,
      atlasId,
      atlasRetry,
      bonesVisible,
      handoff?.frame,
      highlight,
      hoverHighlight,
      onBounds,
      onHover,
      onLoad,
      onPick,
      organView,
      picking,
      renderEffects,
      showVitals,
      glowCues,
      organCues,
      playing,
      reducedMotion,
    ],
  );
}

/** Captures the canvas's own camera once, before the atlas replaces it. */
function ReferenceAtlasScene({
  organAtlasId,
  ...atlas
}: Omit<ReferenceAtlasProps, "atlasId" | "standaloneCamera"> &
  Readonly<{
    /**
     * The one body, paused and playing: HRA (female or male, by the body)
     * with BodyParts3D's vessels (the particles run along them), or
     * BodyParts3D when HRA is missing.
     */
    organAtlasId: AtlasId;
  }>) {
  const get = useThree((state) => state.get);
  const [standaloneCamera] = useState(() => get().camera);
  return (
    <ReferenceAtlas
      {...atlas}
      standaloneCamera={standaloneCamera}
      atlasId={organAtlasId}
      // BodyParts3D has no organ groups to pick.
      onOrgan={isOrganAtlas(organAtlasId) ? atlas.onOrgan : undefined}
    />
  );
}

const ReferenceAtlasCanvas = memo(function ReferenceAtlasCanvas({
  onLost,
  onFresh,
  ...atlas
}: Parameters<typeof ReferenceAtlasScene>[0] &
  Readonly<{ onLost: () => void; onFresh: () => void }>) {
  return (
    <Canvas orthographic frameloop="demand" dpr={[1, 1.5]}>
      <ContextLossWatcher onLost={onLost} onFresh={onFresh} />
      <hemisphereLight intensity={1.6} />
      <directionalLight position={[1, 2, 3]} intensity={2} />
      <ReferenceAtlasScene {...atlas} />
    </Canvas>
  );
});

export const YourDayViewer = memo(function YourDayViewer({
  embedded,
  showStatus = true,
  handoff = null,
  onAvailability,
  particles = NO_PARTICLE_MODELS,
  particleRetry = 0,
  onParticleStatus = ignoreParticleStatus,
  playing = false,
  reducedMotion = false,
  bpm = null,
  onOrganAtlas,
  onApart,
  onClearOrgan,
  organView = true,
  glowCues = NO_GLOW_CUES,
  organCues = NO_ORGAN_CUES,
  bodySex = null,
  holdAtlas = false,
  atlasRetryRequest = 0,
  ...atlasEffects
}: ViewerEffects &
  Readonly<{
    /**
     * Your Day's organ view: HRA with BodyParts3D's vessels. False keeps
     * BodyParts3D alone, as Twin Recap shows it.
     */
    organView?: boolean;
    /** The Your Twin body's sex, which picks the HRA donor; null keeps male. */
    bodySex?: BodySex | null;
    /** The body's sex is not known yet: load no atlas until it is. */
    holdAtlas?: boolean;
    /** Bumped by a Try again outside the viewer: the atlases load again. */
    atlasRetryRequest?: number;
    embedded?: boolean;
    showStatus?: boolean;
    handoff?: ScanCameraHandoff | null;
    onAvailability?: (
      availability: ViewerAvailability,
      source: ScanCameraHandoff | null,
    ) => void;
  }>) {
  const webgl = useWebglAvailable();
  const pickHint = useId();
  const surface = useRef<HTMLDivElement>(null);
  const [particleView] = useState(createYourDayParticleView);
  // Values a seek changes go to the canvases through these, not as props.
  const [vitals] = useState(() =>
    createLiveValue({ playing, reducedMotion, bpm, glowCues, organCues }),
  );
  const [particleState] = useState(() =>
    createLiveValue({ models: particles, playing, reducedMotion }),
  );
  useLayoutEffect(
    () => vitals.set({ playing, reducedMotion, bpm, glowCues, organCues }),
    [vitals, playing, reducedMotion, bpm, glowCues, organCues],
  );
  useLayoutEffect(
    () => particleState.set({ models: particles, playing, reducedMotion }),
    [particleState, particles, playing, reducedMotion],
  );
  const [status, setStatus] = useState<AnatomyLoad["kind"]>("loading");
  const [contextLost, setContextLost] = useState(false);
  const [drawn, setDrawn] = useState<{ source: ScanCameraHandoff | null } | null>(null);
  const [hoveredOrgan, setHoveredOrgan] = useState<YourDayOrgan | null>(null);
  const onHoverOrgan = useCallback((next: YourDayOrgan | null) => {
    setHoveredOrgan((current) =>
      current?.id === next?.id && current?.label === next?.label ? current : next,
    );
  }, []);
  // The body's HRA donor first (your-day-atlas.ts). An atlas that fails to
  // load hands over to the next: a female body's to HRA male, with a note;
  // HRA male to BodyParts3D, with the same replay but no organ picks.
  const chain = useMemo(
    () => yourDayAtlasChain(bodySex, organView),
    [bodySex, organView],
  );
  const [failed, setFailed] = useState(NO_FAILED_ATLASES);
  const organAtlasId = yourDayAtlas(chain, failed);
  const hasFallback = organAtlasId !== chain.at(-1);
  const sexNote = organView ? yourDayAtlasNote(bodySex, organAtlasId, failed) : null;
  const hraOrgans = isOrganAtlas(organAtlasId);
  // HRA without BodyParts3D's vessels has nowhere to put the particles: they
  // stay hidden and the panel says so; its Try again loads the atlas again.
  const [vesselsPlaced, setVesselsPlaced] = useState(true);
  const [atlasRetry, setAtlasRetry] = useState(0);
  // A Try again (the particles', the stage's or the viewer's own) clears the
  // failed atlases, so the body's own atlas is tried again (#1069).
  const [ownRetry, setOwnRetry] = useState(0);
  const retryRequest = particleRetry + atlasRetryRequest + ownRetry;
  const retried = useRef(retryRequest);
  useEffect(() => {
    if (retried.current === retryRequest) return;
    retried.current = retryRequest;
    if (!yourDayAtlasNeedsRetry({ failed, status, vesselsPlaced })) return;
    setFailed(NO_FAILED_ATLASES);
    setStatus("loading");
    setAtlasRetry((value) => value + 1);
  }, [failed, retryRequest, status, vesselsPlaced]);
  const retryButton = (
    <button
      type="button"
      className="pointer-events-auto underline"
      onClick={() => setOwnRetry((value) => value + 1)}
    >
      {COPY.retry}
    </button>
  );
  const particlesWanted = playing && atlasEffects.showVitals && particles.length > 0;
  useEffect(() => {
    if (particlesWanted && !vesselsPlaced) onParticleStatus("error");
  }, [onParticleStatus, particlesWanted, vesselsPlaced]);
  // The groups last reported for a drawn atlas, given back when a lost context returns.
  const drawnGroups = useRef<ReadonlySet<string>>(NO_GROUPS);
  const reportGroups = useCallback(
    (groups: ReadonlySet<string>) => {
      drawnGroups.current = groups;
      onOrganAtlas?.(groups);
    },
    [onOrganAtlas],
  );
  const onLoad = useCallback(
    (load: AnatomyLoad) => {
      if (load.kind === "error" && hasFallback) {
        setFailed((current) => new Set([...current, organAtlasId]));
        setStatus("loading");
        setHoveredOrgan(null);
        reportGroups(NO_GROUPS);
        return;
      }
      setStatus(load.kind);
      if (load.kind !== "ready") {
        // A new body loading, or none: no captions or dots follow the old one's organs.
        setHoveredOrgan(null);
        reportGroups(NO_GROUPS);
      } else
        reportGroups(
          new Set(
            load.parts.flatMap(({ group, layer }) =>
              group && layer !== "muscle" ? [group] : [],
            ),
          ),
        );
    },
    [hasFallback, reportGroups, organAtlasId],
  );
  const onFirstFrame = useCallback(
    (source: ScanCameraHandoff | null) => setDrawn({ source }),
    [],
  );
  const onLost = useCallback(() => {
    setDrawn(null);
    setContextLost(true);
    setHoveredOrgan(null);
    // Nothing is drawn: no "show on body", captions or dots until it is back.
    onOrganAtlas?.(NO_GROUPS);
  }, [onOrganAtlas]);
  const onFresh = useCallback(() => {
    setContextLost(false);
    onOrganAtlas?.(drawnGroups.current);
  }, [onOrganAtlas]);
  const canPick = hraOrgans && atlasEffects.onOrgan !== undefined;
  const message = !webgl
    ? COPY.noWebgl
    : contextLost
      ? COPY.contextLost
      : status === "ready"
        ? null
        : status === "error"
          ? COPY.failed
          : COPY.loading;
  // Only a drawn atlas can be picked: while a message shows, the view is an
  // image, out of the tab order, with no hint promising Enter picks.
  const interactive = canPick && !message;
  // Taking the body apart (#935): only while the organs can be picked.
  const [apartWanted, setApartWanted] = useState(false);
  const apart = apartWanted && interactive;
  useEffect(() => onApart?.(apart), [apart, onApart]);
  // Gone (another page, a failed atlas), the body is no longer apart.
  useEffect(() => () => onApart?.(false), [onApart]);
  const hoverLabel = interactive ? hoveredOrgan?.label : undefined;
  const selection = atlasEffects.organ;
  const overlayLabel = selection?.label ?? hoverLabel;
  useEffect(() => {
    onAvailability?.(
      yourDayAvailability({
        webgl,
        contextLost,
        status,
        drawnHere: drawn?.source === handoff,
      }),
      handoff,
    );
  }, [contextLost, drawn, handoff, onAvailability, status, webgl]);
  return (
    <div
      className={`body-stage relative overflow-hidden rounded-xl ${embedded ? "h-full" : "min-h-98 flex-1 sm:min-h-130"}`}
    >
      <div
        ref={surface}
        // Like the Your Twin view: once it can pick, it is an application, so
        // screen readers say it can be used; the hint says how.
        role={interactive ? "application" : "img"}
        aria-label={COPY.label}
        aria-describedby={interactive ? pickHint : undefined}
        tabIndex={interactive ? 0 : undefined}
        {...(canPick ? { [WALK_SURFACE_ATTR]: "" } : {})}
        className={`focus-visible:outline-ring absolute inset-0 focus-visible:outline-2 focus-visible:-outline-offset-2 active:cursor-grabbing ${hoverLabel ? "cursor-pointer" : "cursor-grab"}`}
      >
        {webgl && !contextLost && status !== "error" && !holdAtlas ? (
          <ReferenceAtlasCanvas
            {...atlasEffects}
            organAtlasId={organAtlasId}
            atlasRetry={atlasRetry}
            onVesselsPlaced={setVesselsPlaced}
            onLoad={onLoad}
            hoveredGroup={hoveredOrgan?.id}
            onHoverOrgan={onHoverOrgan}
            onFirstFrame={onFirstFrame}
            handoff={handoff}
            vitals={vitals}
            particleView={particleView}
            onLost={onLost}
            onFresh={onFresh}
            apart={apart}
          />
        ) : null}
        {/* The particles run along the vessels in place, so they wait while the body is apart. */}
        {!message && particlesWanted && vesselsPlaced && !apart && (
          <YourDayParticleOverlay
            key={particleRetry}
            view={particleView}
            state={particleState}
            onStatus={onParticleStatus}
          />
        )}
      </div>
      {interactive && (
        <p id={pickHint} className="sr-only">
          {COPY.keyboardPick}
        </p>
      )}
      {sexNote && !message ? (
        <p className="bg-card text-card-foreground pointer-events-none absolute inset-x-2 top-2 z-10 rounded-md p-2 text-xs">
          {sexNote}
          {failed.size > 0 ? <> {retryButton}</> : null}
        </p>
      ) : null}
      {showStatus && message ? (
        <p
          role="status"
          className="text-muted-foreground not-dark:text-primary-foreground absolute inset-0 grid place-items-center p-4 text-center text-sm"
        >
          <span>
            {message}
            {status === "error" && !contextLost && webgl ? <> {retryButton}</> : null}
          </span>
        </p>
      ) : null}
      {interactive && (
        <div
          className={`absolute right-3 z-10 ${sexNote && !message ? "top-16" : "top-3"}`}
        >
          <button
            type="button"
            className="chip bg-card"
            aria-pressed={apart}
            onClick={() => setApartWanted((on) => !on)}
          >
            {apart ? BACK_TO_WHOLE : TAKE_APART}
          </button>
        </div>
      )}
      {overlayLabel && (
        <div className="pointer-events-none absolute inset-x-3 bottom-3 flex justify-center">
          <div className="bg-card text-card-foreground border-border flex max-w-full flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-full border px-3 py-1 text-center text-sm font-medium shadow-sm">
            <span>{overlayLabel}</span>
            {selection && onClearOrgan && (
              <button
                type="button"
                className="quiet-link pointer-events-auto"
                onClick={() => {
                  onClearOrgan();
                  surface.current?.focus({ preventScroll: true });
                }}
              >
                {YOUR_DAY_COPY.organView.clear}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
});
