"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { type Box3, OrthographicCamera, PerspectiveCamera, Vector3 } from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

import { DEPTH_MAX } from "@/packages/anatomy/layers";
import { type AtlasFit, type ScanFrame } from "@/packages/anatomy/fit";
import { DEFAULT_ATLAS_ID } from "@/packages/anatomy/manifest";

import { AnatomyLayers, type StandaloneAtlasEffects } from "../anatomy/anatomy-layers";
import { type AnatomyLoad } from "../anatomy/anatomy-state";
import { type GlucoseStatus } from "../anatomy/glucose-flow";
import { type AtlasGlowCue } from "../replay/replay-glow-cues";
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
  yourDayRegionPose,
  type YourDayCameraRequest,
} from "./your-day-camera";
import { type ScanCameraHandoff } from "./scan-camera-handoff";

const COPY = YOUR_DAY_COPY.viewer;
// Two views only (#984, #985): organs, no muscle or skeleton rim behind them.
const LAYERS = { muscle: false, skeleton: false, organs: true } as const;
const NO_HIDDEN_SYSTEMS = [] as const;
const NO_PARTICLE_MODELS = [] as const;
const NO_GLOW_CUES: readonly AtlasGlowCue[] = [];
const ignoreParticleStatus = () => undefined;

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
  particleView,
}: StandaloneAtlasEffects &
  Readonly<{ vitals: LiveValue<ReplayVitals>; particleView: YourDayParticleView }>) {
  const playing = useLiveValue(vitals, (value) => value.playing);
  const reducedMotion = useLiveValue(vitals, (value) => value.reducedMotion);
  const bpm = useLiveValue(vitals, (value) => value.bpm);
  return (
    <YourDayVitalsEffects
      atlas={atlas}
      playing={playing}
      reducedMotion={reducedMotion}
      bpm={bpm}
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
> &
  Readonly<{
    onLoad: (load: AnatomyLoad) => void;
    onFirstFrame: (source: ScanCameraHandoff | null) => void;
    handoff: ScanCameraHandoff | null;
    particleView: YourDayParticleView;
    vitals: LiveValue<ReplayVitals>;
  }>;

function ReferenceAtlas({
  onLoad,
  onFirstFrame,
  handoff,
  vitals,
  particleView,
  showVitals = false,
  cameraRequest,
}: ReferenceAtlasProps) {
  const reducedMotion = useLiveValue(vitals, (value) => value.reducedMotion);
  // The glow changes only at cue boundaries and on play or pause, not every frame.
  const playing = useLiveValue(vitals, (value) => value.playing);
  const glowCues = useLiveValue(vitals, (value) => value.glowCues);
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
  const [standaloneCamera] = useState(() => get().camera);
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
  const appliedRequest = useRef<YourDayCameraRequest>(undefined);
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
      appliedRequest.current = undefined;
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

  useLayoutEffect(() => {
    const orbit = orbitRef.current;
    const zoom = fittedZoom.current;
    if (
      appliedRequest.current === cameraRequest ||
      !orbit ||
      !box ||
      zoom === null ||
      width === 0 ||
      height === 0 ||
      !(camera instanceof OrthographicCamera || camera instanceof PerspectiveCamera)
    )
      return;
    const from = yourDayCameraPose(camera, orbit.target, zoom);
    const home = matchedPose.current;
    const to = yourDayRegionPose(from, box, cameraRequest?.region);
    transition.current = {
      from,
      to:
        home && placement?.fit
          ? cameraRequest
            ? {
                ...to,
                target: to.target.applyMatrix4(placement.fit.matrix),
                offset: to.offset.normalize().multiplyScalar(home.offset.length()),
              }
            : home
          : to,
      elapsed: 0,
      duration: cameraRequest ? 0.65 : 0.85,
    };
    appliedRequest.current = cameraRequest;
    invalidate();
  }, [box, camera, cameraRequest, height, invalidate, placement, width]);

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

  const renderEffects = useCallback(
    ({ atlas }: StandaloneAtlasEffects) => (
      <LiveVitalsEffects atlas={atlas} vitals={vitals} particleView={particleView} />
    ),
    [particleView, vitals],
  );
  // The anatomy is a large tree: render it again only when its own inputs change.
  return useMemo(
    () => (
      <AnatomyLayers
        atlasId={DEFAULT_ATLAS_ID}
        scanRoot={null}
        statureM={null}
        requested
        retry={0}
        targetDepth={DEPTH_MAX}
        layers={LAYERS}
        hiddenSystems={NO_HIDDEN_SYSTEMS}
        highlight={null}
        reducedMotion
        onLoad={onLoad}
        frame="standalone"
        standaloneScanFrame={handoff?.frame}
        onStandaloneBounds={onBounds}
        standaloneEffects={showVitals ? renderEffects : undefined}
        glowCues={glowCues}
        glowPlaying={playing}
        glowReducedMotion={reducedMotion}
      />
    ),
    [
      handoff?.frame,
      onBounds,
      onLoad,
      renderEffects,
      showVitals,
      glowCues,
      playing,
      reducedMotion,
    ],
  );
}

const ReferenceAtlasCanvas = memo(function ReferenceAtlasCanvas({
  onLost,
  onFresh,
  ...atlas
}: ReferenceAtlasProps & Readonly<{ onLost: () => void; onFresh: () => void }>) {
  return (
    <Canvas orthographic frameloop="demand" dpr={[1, 1.5]}>
      <ContextLossWatcher onLost={onLost} onFresh={onFresh} />
      <hemisphereLight intensity={1.6} />
      <directionalLight position={[1, 2, 3]} intensity={2} />
      <ReferenceAtlas {...atlas} />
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
  const [contextLost, setContextLost] = useState(false);
  const [drawn, setDrawn] = useState<{ source: ScanCameraHandoff | null } | null>(null);
  const onLoad = useCallback((load: AnatomyLoad) => setStatus(load.kind), []);
  const onFirstFrame = useCallback(
    (source: ScanCameraHandoff | null) => setDrawn({ source }),
    [],
  );
  const onLost = useCallback(() => {
    setDrawn(null);
    setContextLost(true);
  }, []);
  const onFresh = useCallback(() => setContextLost(false), []);
  const message = !webgl
    ? COPY.noWebgl
    : contextLost
      ? COPY.contextLost
      : status === "error"
        ? COPY.failed
        : status === "ready"
          ? null
          : COPY.loading;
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
        role="img"
        aria-label={COPY.label}
        className="absolute inset-0 cursor-grab active:cursor-grabbing"
      >
        {webgl && !contextLost && status !== "error" ? (
          <ReferenceAtlasCanvas
            {...atlasEffects}
            onLoad={onLoad}
            onFirstFrame={onFirstFrame}
            handoff={handoff}
            vitals={vitals}
            particleView={particleView}
            onLost={onLost}
            onFresh={onFresh}
          />
        ) : null}
        {!message && atlasEffects.showVitals && particles.length > 0 && (
          <YourDayParticleOverlay
            key={particleRetry}
            view={particleView}
            state={particleState}
            onStatus={onParticleStatus}
          />
        )}
      </div>
      {showStatus && message ? (
        <p
          role="status"
          className="text-muted-foreground not-dark:text-primary-foreground absolute inset-0 grid place-items-center p-4 text-center text-sm"
        >
          {message}
        </p>
      ) : null}
    </div>
  );
});
