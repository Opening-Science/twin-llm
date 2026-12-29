"use client";

import { Canvas, useThree } from "@react-three/fiber";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import {
  ACESFilmicToneMapping,
  Box3,
  Group,
  type Mesh,
  PerspectiveCamera,
  Vector3,
} from "three";

import { Button } from "@/infrastructure/ui-kit/button";
import { ATLASES, atlasApiUrl, type AtlasId } from "@/packages/anatomy/manifest";

import {
  createLayerMaterial,
  LAYER_COLOURS,
  setBlendMode,
} from "../anatomy/layer-material";
import { loadAtlasGltf } from "../anatomy/load-atlas";
import { prepareAtlas } from "../anatomy/prepare-atlas";
import { disposeObject3D } from "../dispose-object";
import {
  HEMISPHERE_GROUND,
  HEMISPHERE_SKY,
  INLINE_LIGHT,
} from "../environment/environment-look";
import {
  ContextLossWatcher,
  fitCameraToBox,
  ScanEnvironment,
  ScanOrbitControls,
  subscribeNever,
  useWebglAvailable,
} from "../scan-scene";
import { sideOf } from "./atlas-part-list";
import { organGlassUniforms, organScale } from "./organ-glass";
import { ORGAN_PAGE_COPY } from "./organ-page-copy";
import { partOnPage, type OrganPageView } from "./organ-page";

const COPY = ORGAN_PAGE_COPY;
const noop = () => undefined;

type StageState = "loading" | "ready" | "failed";

type Drawn = Readonly<{
  /** Everything drawn, turned upright and scaled. */
  holder: Group;
  /** The organ itself, which the camera frames. */
  focus: Group;
}>;

/** How much narrower than tall a picture may count as: beyond this the organ is simply small. */
const NARROWEST = 0.4;

/**
 * Frames the organ as the scan views do (`fitCameraToBox`), and on a picture
 * narrower than it is tall, a phone's, steps back by as much as it is
 * narrower: the shared fit allows for the picture's height only, so the organ
 * would be cut off left and right. Width over height is taken in whole tenths,
 * rounded down so that it never steps back too little: a window being dragged
 * does not reframe at every pixel, and a wide picture never reframes at all.
 */
const FitOrganCamera = ({
  object,
  camera,
  resetKey,
  onTarget,
}: Readonly<{
  object: Group;
  camera: PerspectiveCamera;
  resetKey: number;
  onTarget: (center: Vector3) => void;
}>) => {
  const invalidate = useThree((state) => state.invalidate);
  const narrow = useThree((state) =>
    state.size.height > 0
      ? Math.max(
          NARROWEST,
          Math.min(1, Math.floor((state.size.width / state.size.height) * 10) / 10),
        )
      : 1,
  );
  useLayoutEffect(() => {
    const center = fitCameraToBox(camera, new Box3().setFromObject(object));
    if (narrow < 1) camera.position.sub(center).divideScalar(narrow).add(center);
    onTarget(center);
    invalidate();
  }, [object, camera, invalidate, resetKey, onTarget, narrow]);
  return null;
};

/**
 * Frees a part the page does not show. Its material stays: the parts of one
 * layer share theirs, and nothing has been drawn yet, so none holds anything.
 */
const discard = (mesh: Mesh): void => {
  mesh.removeFromParent();
  mesh.geometry.dispose();
};

/**
 * The organ alone: the atlas is loaded and prepared as on Body, every part
 * that is not this organ's is freed, and what is left is turned upright (the
 * atlases are Y-up, the shared camera Z-up) and drawn one metre across. With
 * parts inside it (`glass`), the organ itself turns to glass.
 */
const OrganParts = ({
  atlasId,
  page,
  camera,
  resetKey,
  onState,
}: Readonly<{
  atlasId: AtlasId;
  page: OrganPageView;
  camera: PerspectiveCamera;
  resetKey: number;
  onState: (state: StageState) => void;
}>) => {
  const invalidate = useThree((state) => state.invalidate);
  const [drawn, setDrawn] = useState<Drawn | null>(null);
  const [target, setTarget] = useState<Vector3 | null>(null);

  useEffect(() => {
    let cancelled = false;
    let holder: Group | null = null;
    void loadAtlasGltf(atlasApiUrl(atlasId), noop, () => cancelled)
      .then((gltf) => {
        if (cancelled) {
          disposeObject3D(gltf.scene);
          return;
        }
        const atlas = prepareAtlas(gltf.scene, ATLASES[atlasId]);
        const made = new Group();
        const focus = new Group();
        made.rotation.set(Math.PI / 2, 0, 0);
        made.add(atlas.root);
        made.add(focus);
        made.updateMatrixWorld(true);
        const kept = atlas.parts.map((part) => ({
          part,
          where: partOnPage(page, part, sideOf(null, part.name)),
        }));
        for (const { part, where } of kept) {
          if (where === null) {
            discard(part.mesh);
            continue;
          }
          if (where !== "main") continue;
          // `attach` keeps the part where it stands in the atlas.
          focus.attach(part.mesh);
          if (!page.glass || part.layer !== "organs") continue;
          const colour = LAYER_COLOURS[part.system];
          const glass = createLayerMaterial({
            colour,
            vertexColors: part.mesh.geometry.getAttribute("color") !== undefined,
            uniforms: organGlassUniforms(colour),
          });
          // three.js objects are configured by mutation; the writes go through
          // one explicit Object.assign so they are easy to find.
          Object.assign(part.mesh, { material: glass, renderOrder: 2 });
          setBlendMode(glass, "blend");
        }
        const size = new Box3().setFromObject(focus).getSize(new Vector3());
        made.scale.setScalar(organScale(Math.max(size.x, size.y, size.z)));
        made.updateMatrixWorld(true);
        holder = made;
        setDrawn({ holder: made, focus });
        onState("ready");
        invalidate();
      })
      .catch(() => {
        if (!cancelled) onState("failed");
      });
    return () => {
      cancelled = true;
      if (holder) disposeObject3D(holder);
      setDrawn(null);
      setTarget(null);
    };
  }, [atlasId, page, onState, invalidate]);

  if (!drawn) return null;
  return (
    <>
      <FitOrganCamera
        object={drawn.focus}
        camera={camera}
        resetKey={resetKey}
        onTarget={setTarget}
      />
      {target ? (
        <ScanOrbitControls
          camera={camera}
          target={target}
          autoRotate={false}
          onUserRotate={noop}
          onControls={noop}
          walk={false}
        />
      ) : null}
      <primitive object={drawn.holder} />
    </>
  );
};

/**
 * The picture on an organ page: the organ alone on the dark stage, turned by
 * dragging. It says in words when it is loading, has failed or cannot draw,
 * and its name tells a screen reader what the picture is.
 */
export const OrganStage = ({
  atlasId,
  title,
  page,
}: Readonly<{
  atlasId: AtlasId;
  title: string;
  page: OrganPageView;
}>) => {
  const webglFound = useWebglAvailable();
  // False on the server and while hydrating: only then is "no WebGL" not yet known.
  const hydrated = useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
  const webgl = webglFound || !hydrated;
  const camera = useMemo(() => new PerspectiveCamera(35, 4 / 3, 0.01, 40), []);
  const [state, setState] = useState<StageState>("loading");
  const [attempt, setAttempt] = useState(0);
  const [canvasKey, setCanvasKey] = useState(0);
  const onLost = useCallback(() => setCanvasKey((key) => key + 1), []);
  const retry = useCallback(() => {
    setState("loading");
    setAttempt((count) => count + 1);
  }, []);
  // One object per address, so the scene loads once and not on every render:
  // the page hands over new lists each time, and their words say whether they changed.
  const { main, attached, ref, glass } = page;
  const pageKey = JSON.stringify({ main, attached, ref, glass });
  const shown = useMemo(() => JSON.parse(pageKey) as OrganPageView, [pageKey]);

  return (
    <div
      className="wearables-hero relative h-80 max-h-160 min-h-80 overflow-hidden rounded-xl sm:h-[70svh]"
      data-apart
      data-state={webgl ? state : "no-webgl"}
      role={state === "ready" && webgl ? "application" : "group"}
      aria-label={COPY.viewLabel(title)}
      aria-busy={webgl && state === "loading"}
    >
      {webglFound ? (
        <div
          className={
            state === "ready" ? "absolute inset-0" : "invisible absolute inset-0"
          }
        >
          <Canvas
            key={`${canvasKey}:${attempt}`}
            camera={camera}
            frameloop="demand"
            dpr={[1, 1.5]}
            gl={{
              antialias: true,
              alpha: true,
              powerPreference: "high-performance",
              toneMapping: ACESFilmicToneMapping,
              toneMappingExposure: 1.1,
            }}
          >
            <ContextLossWatcher onLost={onLost} onFresh={noop} />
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
            <OrganParts
              atlasId={atlasId}
              page={shown}
              camera={camera}
              resetKey={0}
              onState={setState}
            />
          </Canvas>
        </div>
      ) : null}
      {!webgl || state !== "ready" ? (
        <div className="dark absolute inset-0 flex flex-col items-center justify-center gap-3 p-4 text-center text-sm text-(--stage-foreground)">
          <p role={state === "failed" ? "alert" : "status"}>
            {!webgl ? COPY.needsWebgl : state === "failed" ? COPY.failed : COPY.loading}
          </p>
          {webgl && state === "failed" ? (
            <Button variant="secondary" onClick={retry}>
              {COPY.retry}
            </Button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};
