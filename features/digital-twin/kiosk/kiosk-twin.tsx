"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ACESFilmicToneMapping, type Group, PerspectiveCamera, Vector3 } from "three";
import { type OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

import { DEMO_BODIES, demoBodyIdFor } from "@/packages/anatomy/demo-bodies";
import { DEPTH_STOPS } from "@/packages/anatomy/layers";
import { type AtlasId, ATLASES } from "@/packages/anatomy/manifest";

import { AnatomyLayers } from "../anatomy/anatomy-layers";
import { demoStanceFor } from "../anatomy/fitted-option";
import { type SweepShows } from "../anatomy/sweep-step";
import { useAnatomyView } from "../anatomy/use-anatomy-view";
import {
  HEMISPHERE_GROUND,
  HEMISPHERE_SKY,
  INLINE_LIGHT,
} from "../environment/environment-look";
import { initialAutoRotate } from "../scan-materials";
import { BodyMotion } from "../motion/body-motion";
import { bindRig } from "../motion/rig-map";
import { BodyScan, ContextLossWatcher, ScanEnvironment } from "../scan-scene";
import { KIOSK_UNLIT_OPACITY, kioskAtlasFor, kioskFullBodyVessels } from "./kiosk-atlas";
import { kioskBodyUrl } from "./kiosk-body-url";
import { KIOSK_BODY_MISSING, KIOSK_VIEW_LABEL } from "./kiosk-copy";
import { type BeatFocus } from "../day/kiosk/beat-focus";
import {
  captureAtRatio,
  capturePixelRatio,
  captureTurned,
  type TwinDrawn,
  twinDrawn,
} from "./twin-capture";
import { type DemoBake, type TwinShown, twinShown } from "./twin-shown";
import { POSTER_TWIN } from "../recap/recap-save";

const NO_MARKERS: Parameters<typeof BodyScan>[0]["markers"] = [];
const NO_MEASURES: Parameters<typeof BodyScan>[0]["measures"] = [];
const noop = () => undefined;

export type KioskSex = "male" | "female";

/** Draws one front-facing frame and returns it as a PNG data URL, or null. */
export type TwinCapture = () => string | null;

/**
 * Opt-in (Twin Recap's saved card, #1018): hands over a capture that turns
 * the camera back to the angle the body first faced (its front), keeping
 * height and distance, renders, reads and turns back. Rendering and reading
 * in the same task needs no preserveDrawingBuffer.
 */
const CaptureHook = ({
  onCapture,
  getControls,
  rememberFront,
  frontAngle,
}: Readonly<{
  onCapture: (capture: TwinCapture | null) => void;
  getControls: () => OrbitControls | null;
  /** The angle the body first faced, kept outside the Canvas so a context loss keeps it. */
  rememberFront: (angle: number) => void;
  frontAngle: () => number | null;
}>) => {
  const getState = useThree((state) => state.get);
  useFrame(() => {
    const controls = getControls();
    if (controls) rememberFront(controls.getAzimuthalAngle());
  });
  useEffect(() => {
    onCapture(() => {
      const { gl, scene, camera } = getState();
      const controls = getControls();
      const first = frontAngle();
      const turn = controls && first !== null ? first - controls.getAzimuthalAngle() : 0;
      // Drawn at a ratio that fills the saved card's box (capturePixelRatio),
      // then put back and drawn again as the screen shows it.
      const before = gl.getPixelRatio();
      const ratio = capturePixelRatio(
        gl.domElement.clientHeight,
        before,
        POSTER_TWIN.bottom - POSTER_TWIN.top,
      );
      // Resizing clears the canvas: it is drawn again at once, so no blank frame shows.
      return captureAtRatio({
        current: before,
        ratio,
        setRatio: (next) => gl.setPixelRatio(next),
        draw: () =>
          captureTurned(camera, controls?.target ?? new Vector3(), turn, () => {
            gl.render(scene, camera);
            return gl.domElement.toDataURL("image/png");
          }),
        redraw: () => gl.render(scene, camera),
      });
    });
    return () => onCapture(null);
  }, [frontAngle, getControls, getState, onCapture]);
  return null;
};

type TwinState = "loading" | "ready" | "failed";

/**
 * The drawing follows its box on every frame while the box changes height (the
 * stage glides for 0.6 s after a press, globals.css). The default waits for
 * 50 ms without a change, so the body kept its old size through the glide and
 * then jumped to the new one. Scrolling changes no size, so it is not measured.
 */
export const TWIN_RESIZE = { debounce: 0, scroll: false } as const;

/**
 * The kiosk's twin: the synthetic demo body standing full length in a
 * portrait frame, turning slowly. Nothing on it is a person's: the body is
 * ANNY's baked demo mesh, and the view takes no input of its own (the kiosk
 * screen owns every press). It loads the static body, never a scan, and says
 * on `data-state` whether the body has loaded. The kiosk is always dark
 * (`kiosk-screen.tsx`), so the floor is drawn for a dark stage.
 *
 * Two views only, as on Your Twin: without a `focus` it is the plain body;
 * with one a line sweeps down to the organs (1.2 s, a cross-fade with
 * reduced motion) and the focus's organ or system is lit. No see-through
 * body, no muscle or skeleton. The atlas loads with the body, so the first
 * press does not wait for it.
 */
const ORGANS_DEPTH = DEPTH_STOPS.find((stop) => stop.layer === "organs")?.depth ?? 3;

export const KioskTwin = ({
  sex = "male",
  focus = null,
  layer = "surface",
  onAnatomyReady,
  onSweepRest,
  onDrawn,
  onCapture,
  bodyUrl = null,
  clip,
  bodyOnly = false,
  paused = false,
  hraOrgans = true,
  onAtlas,
  onShown,
  onSweepShows,
}: Readonly<{
  sex?: KioskSex;
  focus?: BeatFocus | null;
  /**
   * Without a focus, which of the two layers shows: the surface, or the
   * organs, reached by the same sweep. Opt-in; the kiosk never passes it.
   */
  layer?: "surface" | "organs";
  /** Told once the organs have loaded, so a sweep can wait for them. Opt-in. */
  onAnatomyReady?: () => void;
  /** Told when the sweep comes to rest and starts moving (AnatomyLayers). Opt-in. */
  onSweepRest?: (atRest: boolean) => void;
  /** Told whether the twin a capture would show has drawn (twinDrawn). Opt-in. */
  onDrawn?: (drawn: TwinDrawn) => void;
  /** Opt-in, off by default; the kiosk never passes it. */
  onCapture?: (capture: TwinCapture | null) => void;
  /**
   * The person's own BodyLoop scan (`/api/vitronic/avatar/[snapshotId]`)
   * instead of the demo body: Twin Recap in personal mode. Opt-in; the
   * kiosk never passes it. A scan has no organs fitted to it, so the view
   * stays on its surface: no sweep.
   */
  bodyUrl?: string | null;
  /**
   * The body alone, as on Today: the organs are never shown there, so their
   * files are not loaded either. Opt-in; the kiosk never passes it.
   */
  bodyOnly?: boolean;
  /** Holds the body still, for a view that is scrolled away. Opt-in. */
  paused?: boolean;
  /**
   * The organs from the HRA atlas for the body's sex, with BodyParts3D's
   * vessels fitted in (`kiosk-atlas.ts`), so a beat lights its own organ. On
   * by default, for the kiosk; off, the atlas follows the body's sex as on
   * Your Twin.
   */
  hraOrgans?: boolean;
  /**
   * Told the atlas the organs are drawn from once it has loaded, and again if
   * it changes: HRA, or BodyParts3D when HRA is not installed. Loaded is not
   * drawn: `onShown` says what is on screen. Opt-in.
   */
  onAtlas?: (id: AtlasId) => void;
  /**
   * Told what is drawn now, the demo body, the organs or both, for the
   * credits: NOTICE has each show whenever its model does (#1283). Opt-in.
   */
  onShown?: (shown: TwinShown) => void;
  /** What the sweep draws, told from the frame itself, for a saved picture. Opt-in. */
  onSweepShows?: (shows: SweepShows) => void;
  /**
   * A motion clip for the body, Your Twin's own Walk or Run (BodyMotion):
   * Twin Recap's Walking and running card. Opt-in; the kiosk never passes
   * it. Null holds the body still; with reduced motion it never moves.
   */
  clip?: "walk" | "run" | null;
}>) => {
  // A narrower lens than the twin page's, so the fitted body fills the stage's height.
  const camera = useMemo(() => new PerspectiveCamera(35, 9 / 16, 0.01, 40), []);
  const controlsRef = useRef<OrbitControls | null>(null);
  const onControls = useCallback((controls: OrbitControls | null) => {
    controlsRef.current = controls;
  }, []);
  const getControls = useCallback(() => controlsRef.current, []);
  // Outside the Canvas: a lost context remounts the view but keeps the front.
  const front = useRef<number | null>(null);
  const rememberFront = useCallback((angle: number) => {
    front.current ??= angle;
  }, []);
  const frontAngle = useCallback(() => front.current, []);
  const [state, setState] = useState<TwinState>("loading");
  const onError = useCallback(() => setState("failed"), []);
  const onReady = useCallback(() => setState("ready"), []);
  const [scene, setScene] = useState<Group | null>(null);
  const [canvasKey, setCanvasKey] = useState(0);
  const onLost = useCallback(() => setCanvasKey((key) => key + 1), []);
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);
  const anatomy = useAnatomyView(true);
  const { dispatch } = anatomy;
  useEffect(() => {
    dispatch({ type: "bodySex", sex });
    if (hraOrgans) dispatch({ type: "atlas", atlasId: kioskAtlasFor(sex) });
  }, [dispatch, sex, hraOrgans]);
  const scheme = ATLASES[anatomy.state.atlasId].scheme;
  // The twin turns once per focus (the screen keeps one object per beat); the
  // highlight follows the atlas the body's sex picked.
  useEffect(() => {
    dispatch({
      type: "depth",
      depth: focus?.depth ?? (layer === "organs" ? ORGANS_DEPTH : 0),
    });
    dispatch({ type: "highlight", highlight: focus ? focus.highlights[scheme] : null });
  }, [focus, layer, scheme, dispatch]);
  const body = DEMO_BODIES[demoBodyIdFor(sex)];
  // A clip needs bones: the rigged bake of the demo body, as Your Twin loads it when
  // installed. Until the status answers there is no URL, so the body loads once.
  const url = kioskBodyUrl({
    bodyUrl,
    moving: clip !== undefined,
    rigged: anatomy.rigged,
    id: body.id,
  });
  // The skeleton binding, made once per body while it is at rest; only when a clip is asked for.
  const binding = useMemo(
    () => (clip !== undefined && scene ? bindRig(scene) : null),
    [clip, scene],
  );
  const anatomyLoaded = anatomy.state.load.kind === "ready";
  useEffect(() => {
    if (anatomyLoaded) onAnatomyReady?.();
  }, [anatomyLoaded, onAnatomyReady]);
  const drawn = twinDrawn(state);
  useEffect(() => {
    onDrawn?.(drawn);
  }, [drawn, onDrawn]);
  const drawnAtlas = anatomyLoaded ? anatomy.state.atlasId : null;
  useEffect(() => {
    if (drawnAtlas !== null) onAtlas?.(drawnAtlas);
  }, [drawnAtlas, onAtlas]);
  // A scan has no sweep, so it stays "body", and has no demo body to credit.
  const [sweepNow, setSweepNow] = useState<SweepShows>("body");
  const sweepShows = useCallback(
    (shows: SweepShows) => {
      onSweepShows?.(shows);
      setSweepNow(shows);
    },
    [onSweepShows],
  );
  const bake: DemoBake | null = bodyUrl
    ? null
    : clip !== undefined && anatomy.rigged?.[body.id]
      ? "rigged"
      : "static";
  const shown = useMemo(
    () => twinShown({ body: state, bake, atlas: drawnAtlas, sweep: sweepNow }),
    [state, bake, drawnAtlas, sweepNow],
  );
  useEffect(() => onShown?.(shown), [shown, onShown]);

  return (
    <div
      className="kiosk-twin"
      role="img"
      aria-label={KIOSK_VIEW_LABEL}
      data-state={state}
      data-atlas={anatomy.state.load.kind}
    >
      <Canvas
        key={canvasKey}
        camera={camera}
        frameloop="demand"
        dpr={[1, 1.5]}
        resize={TWIN_RESIZE}
        gl={{
          antialias: true,
          alpha: true,
          powerPreference: "high-performance",
          toneMapping: ACESFilmicToneMapping,
          toneMappingExposure: 1.1,
        }}
      >
        {/* A lost context (a driver reset on a screen that runs all day) remounts the view. */}
        <ContextLossWatcher onLost={onLost} onFresh={noop} />
        {onCapture ? (
          <CaptureHook
            onCapture={onCapture}
            getControls={getControls}
            rememberFront={rememberFront}
            frontAngle={frontAngle}
          />
        ) : null}
        <ScanEnvironment intensity={INLINE_LIGHT.environment} />
        <hemisphereLight
          position={[0, 0, 1]}
          color={HEMISPHERE_SKY}
          groundColor={HEMISPHERE_GROUND}
          intensity={INLINE_LIGHT.hemisphere}
        />
        <directionalLight
          position={[0, -2.4, 3.2]}
          intensity={INLINE_LIGHT.key}
          color={INLINE_LIGHT.keyColor}
        />
        <directionalLight position={[0, 2.5, 1.5]} intensity={INLINE_LIGHT.rim} />
        {url === null ? null : (
          <BodyScan
            url={url}
            kind={bodyUrl ? "scan" : "demo"}
            onError={onError}
            onReady={onReady}
            dark
            camera={camera}
            showLandmarks={false}
            resetKey={0}
            autoRotate={initialAutoRotate(reduced) && !paused}
            onUserRotate={noop}
            markers={NO_MARKERS}
            measures={NO_MEASURES}
            highlightId={null}
            onHover={noop}
            onLabels={noop}
            onScene={setScene}
            onControls={onControls}
            world={null}
            walk={false}
            getControls={getControls}
          />
        )}
        {clip !== undefined ? (
          <BodyMotion
            binding={binding}
            clip={reduced ? null : clip}
            stance={bodyUrl ? null : demoStanceFor(body.id, anatomy.state.atlasId, false)}
          />
        ) : null}
        <AnatomyLayers
          scanRoot={scene}
          statureM={null}
          atlasId={anatomy.state.atlasId}
          standaloneVessels={hraOrgans && kioskFullBodyVessels(anatomy.state.atlasId)}
          unlitOpacity={KIOSK_UNLIT_OPACITY}
          requested={!bodyOnly}
          retry={anatomy.state.retry}
          targetDepth={anatomy.state.targetDepth}
          layers={anatomy.state.layers}
          hiddenSystems={anatomy.state.hiddenSystems}
          highlight={anatomy.state.highlight}
          reducedMotion={reduced}
          onLoad={anatomy.onLoad}
          sweep={bodyUrl === null}
          arriveSwept={focus === null && layer === "organs"}
          onSweepRest={onSweepRest}
          onSweepShows={sweepShows}
        />
      </Canvas>
      {state === "failed" ? (
        <p className="kiosk-twin-note">{KIOSK_BODY_MISSING}</p>
      ) : null}
    </div>
  );
};
