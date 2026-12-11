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
import {
  ATLASES,
  DEFAULT_ATLAS_ID,
  type AtlasId,
  type AtlasScheme,
} from "@/packages/anatomy/manifest";
import { type Highlight } from "@/packages/anatomy/highlight";

import { AnatomyLayers, type StandaloneAtlasEffects } from "../anatomy/anatomy-layers";
import { type PreparedAtlas } from "../anatomy/prepare-atlas";
import { type AnatomyLoad } from "../anatomy/anatomy-state";
import { type GlucoseStatus } from "../anatomy/glucose-flow";
import { type AtlasGlowCue } from "../replay/replay-glow-cues";
import { type Picked } from "../environment/pick-part";
import { WALK_SURFACE_ATTR } from "../environment/walk-controls";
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
  yourDayCameraPose,
  yourDayOrganPose,
  yourDayRegionPose,
  type YourDayCameraRequest,
} from "./your-day-camera";
import { type ScanCameraHandoff } from "./scan-camera-handoff";

const COPY = YOUR_DAY_COPY.viewer;
// Two views only (#984, #985): organs, no muscle or skeleton rim behind them.
const LAYERS = { muscle: false, skeleton: false, organs: true } as const;
const BONE_LAYERS = { muscle: false, skeleton: true, organs: false } as const;
const NO_HIDDEN_SYSTEMS = [] as const;
const NO_PARTICLE_MODELS = [] as const;
const NO_GLOW_CUES: readonly AtlasGlowCue[] = [];
const ignoreParticleStatus = () => undefined;

export const YOUR_DAY_ORGAN_ATLAS = "hra-m" satisfies AtlasId;

/** World box of an organ's meshes (all its groups), or null when the atlas has none. */
const organWorldBox = (atlas: PreparedAtlas, organ: string): Box3 | null => {
  const groups = organGroups(organ);
  const box = new Box3();
  for (const part of atlas.parts)
    if (part.group !== null && groups.includes(part.group))
      box.union(new Box3().setFromObject(part.mesh));
  return box.isEmpty() ? null : box;
};
export type YourDayOrgan = Readonly<{ id: string; label: string }>;

type ReplayVitals = Readonly<{
  playing: boolean;
  reducedMotion: boolean;
  bpm: number | null;
  glowCues: readonly AtlasGlowCue[];
}>;

/** The heartbeat, read from `vitals` so a new rate re-renders only this, not the atlas. */
function LiveVitalsEffects({
  atlas,
  vitals,
  scheme,
  particleView,
}: StandaloneAtlasEffects &
  Readonly<{
    vitals: LiveValue<ReplayVitals>;
    scheme: AtlasScheme;
    particleView: YourDayParticleView;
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
    />
  );
}

export type ViewerEffects = Readonly<{
  playing?: boolean;
  /** Atlas glow for the replay's current time, from the picked charts' cues. */
  glowCues?: readonly AtlasGlowCue[];
  reducedMotion?: boolean;
  bpm?: number | null;
  particles?: readonly ReplayParticleModel[];
  particleRetry?: number;
  onParticleStatus?: (status: GlucoseStatus) => void;
  showVitals?: boolean;
  cameraRequest?: YourDayCameraRequest;
  switchAtlasOnPlay?: boolean;
  organ?: YourDayOrgan | null;
  onOrgan?: (organ: YourDayOrgan) => void;
  onClearOrgan?: () => void;
  onOrganAtlas?: (groups: ReadonlySet<string>) => void;
}>;

export type ViewerAvailability = "loading" | "ready" | "unavailable";

type ReferenceAtlasProps = Omit<
  ViewerEffects,
  | "particles"
  | "particleRetry"
  | "onParticleStatus"
  | "playing"
  | "reducedMotion"
  | "bpm"
  | "glowCues"
  | "switchAtlasOnPlay"
  | "onOrganAtlas"
  | "onClearOrgan"
> &
  Readonly<{
    onLoad: (load: AnatomyLoad) => void;
    onFirstFrame: (source: ScanCameraHandoff | null) => void;
    handoff: ScanCameraHandoff | null;
    atlasId: AtlasId;
    active: boolean;
    /** The canvas's own camera, captured before either atlas swaps in a scan-matched one. */
    standaloneCamera: RootState["camera"];
    particleView: YourDayParticleView;
    vitals: LiveValue<ReplayVitals>;
    hoveredGroup?: string;
    onHoverOrgan: (organ: YourDayOrgan | null) => void;
    holdVesselSource: boolean;
  }>;

function ReferenceAtlas({
  onLoad,
  onFirstFrame,
  handoff,
  vitals,
  particleView,
  showVitals = false,
  cameraRequest,
  atlasId,
  active,
  standaloneCamera,
  organ,
  onOrgan,
  hoveredGroup,
  onHoverOrgan,
  holdVesselSource,
}: ReferenceAtlasProps) {
  const reducedMotion = useLiveValue(vitals, (value) => value.reducedMotion);
  // The glow changes only at cue boundaries and on play or pause, not every frame.
  const playing = useLiveValue(vitals, (value) => value.playing);
  const glowCues = useLiveValue(vitals, (value) => value.glowCues);
  const selected = organ?.id;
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
    if (
      !active ||
      !box ||
      box.isEmpty() ||
      placement?.source !== (handoff?.frame ?? null)
    )
      return;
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
    active,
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
  }, [active, box, camera, handoff, height, invalidate, matched, placement, width]);

  // A selected organ (clicked, or a chart's "Show anatomy") is what the camera
  // frames; else a region request (Recap's heart); else the whole body.
  const focus = selected ?? cameraRequest;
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
    // An organ picked before the meshes are ready waits for them.
    if (selected && !atlas) return;
    const from = yourDayCameraPose(camera, orbit.target, zoom);
    const home = matchedPose.current;
    const organ = selected && atlas ? organWorldBox(atlas, selected) : null;
    const to = yourDayRegionPose(from, box, cameraRequest?.region);
    transition.current = {
      from,
      to:
        organ && atlas
          ? // World boxes: the fit is already in them.
            yourDayOrganPose(from, organ, new Box3().setFromObject(atlas.root))
          : home && placement?.fit
            ? cameraRequest
              ? {
                  ...to,
                  target: to.target.applyMatrix4(placement.fit.matrix),
                  offset: to.offset.normalize().multiplyScalar(home.offset.length()),
                }
              : home
            : to,
      elapsed: 0,
      duration: focus ? 0.65 : 0.85,
    };
    appliedFocus.current = focus;
    invalidate();
  }, [
    active,
    atlas,
    box,
    camera,
    cameraRequest,
    focus,
    height,
    invalidate,
    placement,
    selected,
    width,
  ]);

  const picking = active && onOrgan !== undefined;
  const bonesVisible =
    atlasId === YOUR_DAY_ORGAN_ATLAS &&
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
  const renderEffects = useCallback(
    ({ atlas }: StandaloneAtlasEffects) => (
      <LiveVitalsEffects
        atlas={atlas}
        vitals={vitals}
        scheme={scheme}
        particleView={particleView}
      />
    ),
    [particleView, scheme, vitals],
  );
  // The anatomy is a large tree: render it again only when its own inputs change.
  return useMemo(
    () => (
      <group visible={active}>
        <AnatomyLayers
          atlasId={atlasId}
          scanRoot={null}
          statureM={null}
          requested
          retry={0}
          targetDepth={bonesVisible ? 2 : DEPTH_MAX}
          layers={bonesVisible ? BONE_LAYERS : LAYERS}
          hiddenSystems={NO_HIDDEN_SYSTEMS}
          highlight={highlight}
          hoverHighlight={hoverHighlight}
          onPick={picking ? onPick : undefined}
          onHover={picking ? onHover : undefined}
          organPickAssist
          reducedMotion
          onLoad={onLoad}
          frame="standalone"
          standaloneVessels={atlasId === YOUR_DAY_ORGAN_ATLAS}
          holdVesselSource={holdVesselSource}
          onAtlas={setAtlas}
          standaloneScanFrame={handoff?.frame}
          onStandaloneBounds={onBounds}
          standaloneEffects={active && showVitals ? renderEffects : undefined}
          glowCues={glowCues}
          glowPlaying={playing}
          glowReducedMotion={reducedMotion}
        />
      </group>
    ),
    [
      active,
      atlasId,
      bonesVisible,
      glowCues,
      handoff?.frame,
      highlight,
      holdVesselSource,
      hoverHighlight,
      onBounds,
      onHover,
      onLoad,
      onPick,
      picking,
      playing,
      reducedMotion,
      renderEffects,
      showVitals,
    ],
  );
}

/** Captures the canvas's own camera once, before either atlas replaces it. */
function ReferenceAtlasScene({
  organAtlasId,
  holdForReplay,
  preloadReplay,
  replayVisible,
  onReplayLoad,
  ...atlas
}: Omit<
  ReferenceAtlasProps,
  "active" | "atlasId" | "standaloneCamera" | "holdVesselSource"
> &
  Readonly<{
    /** The organ view's atlas: male HRA, or BodyParts3D when HRA is missing. */
    organAtlasId: AtlasId;
    /** A replay will show BodyParts3D: keep the vessels' copy for it. */
    holdForReplay: boolean;
    preloadReplay: boolean;
    replayVisible: boolean;
    onReplayLoad: ReferenceAtlasProps["onLoad"];
  }>) {
  const get = useThree((state) => state.get);
  const [standaloneCamera] = useState(() => get().camera);
  const hra = organAtlasId === YOUR_DAY_ORGAN_ATLAS;
  return (
    <>
      <ReferenceAtlas
        {...atlas}
        standaloneCamera={standaloneCamera}
        atlasId={organAtlasId}
        active={!replayVisible}
        // BodyParts3D has no organ groups to pick.
        onOrgan={hra ? atlas.onOrgan : undefined}
        // The vessels' BodyParts3D is kept for the replay, not loaded again.
        holdVesselSource={hra && holdForReplay}
      />
      {preloadReplay && (
        <ReferenceAtlas
          {...atlas}
          standaloneCamera={standaloneCamera}
          atlasId={DEFAULT_ATLAS_ID}
          holdVesselSource={false}
          active={replayVisible}
          onLoad={onReplayLoad}
          organ={null}
          onOrgan={undefined}
          hoveredGroup={undefined}
          cameraRequest={undefined}
        />
      )}
    </>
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
  glowCues = NO_GLOW_CUES,
  switchAtlasOnPlay = false,
  onOrganAtlas,
  onClearOrgan,
  ...atlasEffects
}: ViewerEffects &
  Readonly<{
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
    createLiveValue({ playing, reducedMotion, bpm, glowCues }),
  );
  const [particleState] = useState(() =>
    createLiveValue({ models: particles, playing, reducedMotion }),
  );
  useLayoutEffect(
    () => vitals.set({ playing, reducedMotion, bpm, glowCues }),
    [vitals, playing, reducedMotion, bpm, glowCues],
  );
  useLayoutEffect(
    () => particleState.set({ models: particles, playing, reducedMotion }),
    [particleState, particles, playing, reducedMotion],
  );
  const [status, setStatus] = useState<AnatomyLoad["kind"]>("loading");
  const [replayStatus, setReplayStatus] = useState<AnatomyLoad["kind"]>("loading");
  const [contextLost, setContextLost] = useState(false);
  const [drawn, setDrawn] = useState<{ source: ScanCameraHandoff | null } | null>(null);
  const [hoveredOrgan, setHoveredOrgan] = useState<YourDayOrgan | null>(null);
  const onHoverOrgan = useCallback((next: YourDayOrgan | null) => {
    setHoveredOrgan((current) =>
      current?.id === next?.id && current?.label === next?.label ? current : next,
    );
  }, []);
  // A setup without the male HRA atlas shows BodyParts3D instead of "failed":
  // the same atlas as the replay, so one load serves both, with no organ picks.
  const [organAtlasId, setOrganAtlasId] = useState<AtlasId>(YOUR_DAY_ORGAN_ATLAS);
  const hraOrgans = organAtlasId === YOUR_DAY_ORGAN_ATLAS;
  const onLoad = useCallback(
    (load: AnatomyLoad) => {
      if (load.kind === "error" && hraOrgans) {
        setOrganAtlasId(DEFAULT_ATLAS_ID);
        setStatus("loading");
        setHoveredOrgan(null);
        return;
      }
      setStatus(load.kind);
      if (load.kind !== "ready") setHoveredOrgan(null);
      else
        onOrganAtlas?.(
          new Set(
            load.parts.flatMap(({ group, layer }) =>
              group && layer !== "muscle" ? [group] : [],
            ),
          ),
        );
    },
    [hraOrgans, onOrganAtlas],
  );
  const onReplayLoad = useCallback((load: AnatomyLoad) => setReplayStatus(load.kind), []);
  const onFirstFrame = useCallback(
    (source: ScanCameraHandoff | null) => setDrawn({ source }),
    [],
  );
  const onLost = useCallback(() => {
    setDrawn(null);
    setContextLost(true);
    setHoveredOrgan(null);
  }, []);
  const onFresh = useCallback(() => setContextLost(false), []);
  const wantsReplay = switchAtlasOnPlay && playing;
  // On the fallback the organ view already is the replay's atlas: no second one.
  const preloadReplay = switchAtlasOnPlay && hraOrgans && status !== "loading";
  const replayVisible = wantsReplay && replayStatus === "ready";
  const replayShown = replayVisible || (!hraOrgans && wantsReplay);
  const canPick = !replayVisible && hraOrgans && atlasEffects.onOrgan !== undefined;
  const message = !webgl
    ? COPY.noWebgl
    : contextLost
      ? COPY.contextLost
      : replayVisible || status === "ready"
        ? null
        : status === "error"
          ? COPY.failed
          : COPY.loading;
  const hoverLabel = !message && canPick ? hoveredOrgan?.label : undefined;
  const selection = atlasEffects.organ;
  const overlayLabel = selection?.label ?? hoverLabel;
  useEffect(() => {
    onAvailability?.(
      !webgl || contextLost || status === "error"
        ? "unavailable"
        : status === "ready" && drawn?.source === handoff
          ? "ready"
          : "loading",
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
        role={canPick && !message ? "application" : "img"}
        aria-label={COPY.label}
        aria-describedby={canPick ? pickHint : undefined}
        tabIndex={canPick ? 0 : undefined}
        {...(canPick ? { [WALK_SURFACE_ATTR]: "" } : {})}
        className={`focus-visible:outline-ring absolute inset-0 focus-visible:outline-2 focus-visible:-outline-offset-2 active:cursor-grabbing ${hoverLabel ? "cursor-pointer" : "cursor-grab"}`}
      >
        {webgl && !contextLost && (status !== "error" || switchAtlasOnPlay) ? (
          <ReferenceAtlasCanvas
            {...atlasEffects}
            organAtlasId={organAtlasId}
            holdForReplay={switchAtlasOnPlay}
            onLoad={onLoad}
            onReplayLoad={onReplayLoad}
            preloadReplay={preloadReplay}
            replayVisible={replayVisible}
            hoveredGroup={hoveredOrgan?.id}
            onHoverOrgan={onHoverOrgan}
            onFirstFrame={onFirstFrame}
            handoff={handoff}
            vitals={vitals}
            particleView={particleView}
            onLost={onLost}
            onFresh={onFresh}
          />
        ) : null}
        {!message && replayShown && atlasEffects.showVitals && particles.length > 0 && (
          <YourDayParticleOverlay
            key={particleRetry}
            view={particleView}
            state={particleState}
            onStatus={onParticleStatus}
          />
        )}
      </div>
      {canPick && (
        <p id={pickHint} className="sr-only">
          {COPY.keyboardPick}
        </p>
      )}
      {!message && wantsReplay && replayStatus === "error" && (
        <p
          role="status"
          className="pointer-events-none absolute inset-x-3 top-3 text-center text-sm"
        >
          {COPY.replayFailed}
        </p>
      )}
      {showStatus && message ? (
        <p
          role="status"
          className="text-muted-foreground not-dark:text-primary-foreground absolute inset-0 grid place-items-center p-4 text-center text-sm"
        >
          {message}
        </p>
      ) : null}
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
