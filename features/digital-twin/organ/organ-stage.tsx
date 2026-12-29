"use client";

import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  ACESFilmicToneMapping,
  Box3,
  Group,
  Matrix4,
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
import {
  type BrainPage,
  type BrainRegionsView,
  brainLabels,
  onNearerSide,
} from "./brain-areas";
import { areaPieces, brainPieces } from "./brain-pieces";
import { isDeepPartPage } from "./brain-inside";
import { useAreasDrawn } from "./organ-areas";
import {
  NARROWEST,
  ORGAN_CAMERA_FOV,
  organAnchors,
  type OrganAnchor,
} from "./organ-anchors";
import { organGlassUniforms, organScale } from "./organ-glass";
import { OrganLabelLayer, OrganNumberList } from "./organ-label-layer";
import {
  LABEL_ROW_PX,
  LABEL_TWO_LINES_PX,
  placeLabels,
  type LabelScreen,
  type OrganLabel,
} from "./organ-labels";
import { ORGAN_PAGE_COPY } from "./organ-page-copy";
import { partOnPage, type OrganPageView } from "./organ-page";
import { hasTurned, seenFrom, type SeenFrom } from "./seen-from";

const COPY = ORGAN_PAGE_COPY;
const noop = () => undefined;

type StageState = "loading" | "ready" | "failed";

type Drawn = Readonly<{
  /** Everything drawn, turned upright and scaled. */
  holder: Group;
  /** The organ itself, which the camera frames. */
  focus: Group;
  /** A dot for every part the picture draws, in the scene's own space. */
  anchors: readonly OrganAnchor[];
  /** The brain in its regions: the dots for wherever the reader looks from. */
  seen: SeenFrom | null;
}>;

/** A camera that has not moved for this long is at rest. */
const REST_MS = 80;

/** Straight up in the scene. */
const UP = new Vector3(0, 0, 1);
/** From the front to the body's own left, where all six areas of a brain show. */
const FROM_LEFT = Math.PI / 2;
/** The other way, from the middle of the brain, where most regions of a deep part show. */
const FROM_MIDDLE = -FROM_LEFT;

/**
 * Frames the organ as the scan views do (`fitCameraToBox`), and on a picture
 * narrower than it is tall, a phone's, steps back by as much as it is
 * narrower: the shared fit allows for the picture's height only, so the organ
 * would be cut off left and right. Width over height is taken in whole tenths,
 * rounded down so that it never steps back too little: a window being dragged
 * does not reframe at every pixel, and a wide picture never reframes at all.
 * `turn` looks from another side at first: from the front a brain hides its
 * occipital lobe.
 */
const FitOrganCamera = ({
  object,
  camera,
  turn,
  resetKey,
  onTarget,
}: Readonly<{
  object: Group;
  camera: PerspectiveCamera;
  turn: number;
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
    if (turn !== 0) {
      camera.position.sub(center).applyAxisAngle(UP, turn).add(center);
      camera.lookAt(center);
    }
    onTarget(center);
    invalidate();
  }, [object, camera, turn, invalidate, resetKey, onTarget, narrow]);
  return null;
};

/**
 * Says where the dots are on the picture whenever a frame moves them: the
 * camera turns, the picture is resized. A dot behind the camera is left out.
 * Like `ProjectedLabels` on the scan, it reports only when a dot has moved a
 * pixel, so a still picture costs nothing. With `seen` the dots depend on where
 * the reader looks from: they are found again each time the camera has gone
 * a few degrees further round (`hasTurned`), and once more when it comes to rest.
 */
const LabelDots = ({
  anchors,
  seen,
  target,
  camera,
  onScreen,
}: Readonly<{
  anchors: readonly OrganAnchor[];
  seen: SeenFrom | null;
  /** The middle of the organ, which the camera goes round. */
  target: Vector3;
  camera: PerspectiveCamera;
  onScreen: (screen: LabelScreen | null) => void;
}>) => {
  const size = useThree((state) => state.size);
  const invalidate = useThree((state) => state.invalidate);
  const last = useRef("");
  /** What was found last: for which picture, from where. */
  const found = useRef<Readonly<{
    seen: SeenFrom;
    eye: Vector3;
    anchors: readonly OrganAnchor[];
  }> | null>(null);
  const previous = useRef(new Vector3());
  const rest = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(rest.current), []);
  // Unmounting stops the frames, so clear the names it last placed.
  useEffect(() => () => onScreen(null), [onScreen]);
  // Frames are drawn on demand: ask for the one that places the dots first.
  useEffect(() => invalidate(), [invalidate, anchors, seen]);
  useFrame(() => {
    // The controls have just moved the camera, and its own matrices are only
    // refreshed at the draw, which comes after this: so the view is worked out
    // here from where the camera stands now. It has no parent in the scene.
    const view = new Matrix4()
      .compose(camera.position, camera.quaternion, camera.scale)
      .invert();
    const eye = camera.position;
    const moving = previous.current.distanceTo(eye) > 1e-6;
    previous.current.copy(eye);
    const known = found.current?.seen === seen ? found.current : null;
    if (seen && known?.eye.equals(eye) !== true) {
      const far = known === null || hasTurned(known.eye, eye, target);
      if (far || !moving) {
        found.current = { seen, eye: eye.clone(), anchors: seen(eye) };
      } else {
        // Frames are drawn on demand, so the last one of a turn asks for one more.
        clearTimeout(rest.current);
        rest.current = setTimeout(invalidate, REST_MS);
      }
    }
    const shown = seen ? (found.current?.anchors ?? []) : anchors;
    const dots = shown.flatMap((anchor) => {
      const at = new Vector3(...anchor.position)
        .applyMatrix4(view)
        .applyMatrix4(camera.projectionMatrix);
      // A part outside the picture gets no name: its line would lead out of it.
      return Math.max(Math.abs(at.x), Math.abs(at.y), Math.abs(at.z)) > 1
        ? []
        : [
            {
              id: anchor.id,
              x: (at.x * 0.5 + 0.5) * size.width,
              y: (-at.y * 0.5 + 0.5) * size.height,
            },
          ];
    });
    const key = `${size.width}x${size.height}|${dots
      .map((dot) => `${dot.id}:${dot.x.toFixed(0)}:${dot.y.toFixed(0)}`)
      .join("|")}`;
    if (key === last.current) return;
    last.current = key;
    onScreen({ dots, width: size.width, height: size.height });
  });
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

/** What is drawn, the camera on it, and the names' dots. */
const DrawnOrgan = ({
  drawn,
  camera,
  turn,
  resetKey,
  onScreen,
}: Readonly<{
  drawn: Drawn;
  camera: PerspectiveCamera;
  turn: number;
  resetKey: number;
  onScreen: (screen: LabelScreen | null) => void;
}>) => {
  const [target, setTarget] = useState<Vector3 | null>(null);
  return (
    <>
      <FitOrganCamera
        object={drawn.focus}
        camera={camera}
        turn={turn}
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
      {target ? (
        <LabelDots
          anchors={drawn.anchors}
          seen={drawn.seen}
          target={target}
          camera={camera}
          onScreen={onScreen}
        />
      ) : null}
    </>
  );
};

/**
 * One area of the brain alone, in its regions, from the regions file. The atlas
 * itself has no such part, so without the file there is nothing to fall back to:
 * the stage says that it could not be loaded.
 */
const AreaParts = ({
  url,
  area,
  camera,
  resetKey,
  onState,
  onScreen,
}: Readonly<{
  url: string;
  area: BrainPage;
  camera: PerspectiveCamera;
  resetKey: number;
  onState: (state: StageState) => void;
  onScreen: (screen: LabelScreen | null) => void;
}>) => {
  const invalidate = useThree((state) => state.invalidate);
  const [drawn, setDrawn] = useState<Drawn | null>(null);
  useEffect(() => {
    let cancelled = false;
    let holder: Group | null = null;
    void loadAtlasGltf(url, noop, () => cancelled)
      .then((gltf) => {
        if (cancelled) {
          disposeObject3D(gltf.scene);
          return;
        }
        const pieces = areaPieces(gltf.scene, area);
        const made = new Group();
        made.rotation.set(Math.PI / 2, 0, 0);
        for (const { mesh } of pieces) made.add(mesh);
        const size = new Box3().setFromObject(made).getSize(new Vector3());
        made.scale.setScalar(organScale(Math.max(size.x, size.y, size.z)));
        made.updateMatrixWorld(true);
        holder = made;
        setDrawn({ holder: made, focus: made, anchors: [], seen: seenFrom(pieces) });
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
    };
  }, [url, area, onState, invalidate]);
  return drawn ? (
    <DrawnOrgan
      drawn={drawn}
      camera={camera}
      turn={isDeepPartPage(area) ? FROM_MIDDLE : FROM_LEFT}
      resetKey={resetKey}
      onScreen={onScreen}
    />
  ) : null;
};

/**
 * The organ alone: the atlas is loaded and prepared as on Body, every part
 * that is not this organ's is freed, and what is left is turned upright (the
 * atlases are Y-up, the shared camera Z-up) and drawn one metre across. With
 * parts inside it (`glass`), the organ itself turns to glass. With a file of
 * the organ's regions (`regionsUrl`, the brain's), the organ is shown whole at
 * once and in its areas as soon as that file is there; if it cannot be loaded,
 * the whole organ stays.
 */
const OrganParts = ({
  atlasId,
  page,
  regionsUrl,
  camera,
  resetKey,
  onState,
  onAreas,
  onScreen,
}: Readonly<{
  atlasId: AtlasId;
  page: OrganPageView;
  regionsUrl: string | null;
  camera: PerspectiveCamera;
  resetKey: number;
  onState: (state: StageState) => void;
  /** Whether the organ is drawn in its areas now. */
  onAreas: (drawn: boolean) => void;
  onScreen: (screen: LabelScreen | null) => void;
}>) => {
  const invalidate = useThree((state) => state.invalidate);
  const [drawn, setDrawn] = useState<Drawn | null>(null);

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
        // The dots are found once, now that every part stands where it is drawn.
        const anchors = organAnchors(
          page.main[0]!,
          kept.flatMap(({ part, where }) =>
            where === null || part.group === null
              ? []
              : [{ mesh: part.mesh, group: part.group, where }],
          ),
        );
        holder = made;
        setDrawn({ holder: made, focus, anchors, seen: null });
        onState("ready");
        invalidate();
        if (regionsUrl === null) return;
        // Not awaited by the picture: the whole organ is already there to turn.
        void loadAtlasGltf(regionsUrl, noop, () => cancelled)
          .then((regions) => {
            if (cancelled) {
              disposeObject3D(regions.scene);
              return;
            }
            const pieces = brainPieces(regions.scene);
            for (const { part, where } of kept) {
              if (where === "main") disposeObject3D(part.mesh.removeFromParent());
            }
            // The regions stand in the atlas's own frame, as `focus` does.
            for (const { mesh } of pieces) focus.add(mesh);
            made.updateMatrixWorld(true);
            const beside = kept.flatMap(({ part, where }) =>
              where === "attached" ? [{ id: part.group, mesh: part.mesh }] : [],
            );
            const seen = seenFrom([...pieces, ...beside]);
            setDrawn({ holder: made, focus, anchors, seen });
            onAreas(true);
            invalidate();
          })
          .catch(() => {
            // The whole organ and its names stay, which is what the page shows without the file.
          });
      })
      .catch(() => {
        if (!cancelled) onState("failed");
      });
    return () => {
      cancelled = true;
      if (holder) disposeObject3D(holder);
      onAreas(false);
      setDrawn(null);
    };
  }, [atlasId, page, regionsUrl, onState, onAreas, invalidate]);

  return drawn ? (
    <DrawnOrgan
      drawn={drawn}
      camera={camera}
      turn={regionsUrl === null ? 0 : FROM_LEFT}
      resetKey={resetKey}
      onScreen={onScreen}
    />
  ) : null;
};

/**
 * The picture on an organ page: the organ alone on the dark stage, turned by
 * dragging, with its parts named on it (`labels`). It says in words when it
 * is loading, has failed or cannot draw, and its name tells a screen reader
 * what the picture is.
 */
export const OrganStage = ({
  atlasId,
  title,
  page,
  labels: wholeLabels,
  regions = null,
}: Readonly<{
  atlasId: AtlasId;
  title: string;
  page: OrganPageView;
  labels: readonly OrganLabel[];
  /** The file of the brain's regions, where it is installed, and what of it to draw. */
  regions?: BrainRegionsView | null;
}>) => {
  const { drawn: areas, setDrawn: setAreas } = useAreasDrawn();
  const labels = areas ? brainLabels(wholeLabels, regions?.links ?? []) : wholeLabels;
  /** Turned right round, so each name goes to the side its dot is on. */
  const turned = areas || (regions !== null && regions.area !== null);
  const row = regions?.area ? LABEL_TWO_LINES_PX : LABEL_ROW_PX;
  const webglFound = useWebglAvailable();
  // False on the server and while hydrating: only then is "no WebGL" not yet known.
  const hydrated = useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
  const webgl = webglFound || !hydrated;
  const camera = useMemo(
    () => new PerspectiveCamera(ORGAN_CAMERA_FOV, 4 / 3, 0.01, 40),
    [],
  );
  const [state, setState] = useState<StageState>("loading");
  const [attempt, setAttempt] = useState(0);
  const [canvasKey, setCanvasKey] = useState(0);
  const [screen, setScreen] = useState<LabelScreen | null>(null);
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
    <div className="flex flex-col gap-3">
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
              {regions?.area ? (
                <AreaParts
                  url={regions.url}
                  area={regions.area}
                  camera={camera}
                  resetKey={0}
                  onState={setState}
                  onScreen={setScreen}
                />
              ) : (
                <OrganParts
                  atlasId={atlasId}
                  page={shown}
                  regionsUrl={regions?.url ?? null}
                  camera={camera}
                  resetKey={0}
                  onState={setState}
                  onAreas={setAreas}
                  onScreen={setScreen}
                />
              )}
            </Canvas>
          </div>
        ) : null}
        {webgl && state === "ready" && screen ? (
          <OrganLabelLayer
            placed={placeLabels(
              turned ? onNearerSide(labels, screen) : labels,
              screen,
              row,
            )}
            width={screen.width}
            height={screen.height}
            order={labels.map((label) => label.id)}
          />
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
      <OrganNumberList
        labels={labels}
        width={webgl && state === "ready" && screen ? screen.width : null}
      />
    </div>
  );
};
