import { Box3, MathUtils, type OrthographicCamera, Quaternion, Vector3 } from "three";

import { type PreparedAtlas } from "../anatomy/prepare-atlas";
import { type YourDayChartId } from "./charts/your-day-charts";
import { organGroups } from "./your-day-organs";

// Fallback when the atlas has no mesh for the region: BodyParts3D merges its
// meshes by system, so it has no heart or pancreas node. Fractions of the body
// bounds (left to right, feet to head, back to front).
const BODY_REGIONS = {
  heart: { center: [0.53, 0.76, 0.63], zoom: 4 },
  pancreas: { center: [0.53, 0.69, 0.54], zoom: 4 },
} as const;

export type YourDayRegion = keyof typeof BODY_REGIONS;
export type YourDayCameraRequest = Readonly<{
  chartId: YourDayChartId;
  region: YourDayRegion;
}>;

type CameraPose = Readonly<{ target: Vector3; offset: Vector3; zoomScale: number }>;

export function yourDayCameraPose(
  camera: Pick<OrthographicCamera, "position" | "zoom">,
  orbitTarget: Vector3,
  fittedZoom: number,
): CameraPose {
  return {
    target: orbitTarget.clone(),
    offset: camera.position.clone().sub(orbitTarget),
    zoomScale: camera.zoom / fittedZoom,
  };
}

/** World box of an organ's meshes (all its groups), or null when the atlas has none. */
export const organWorldBox = (atlas: PreparedAtlas, organ: string): Box3 | null => {
  const groups = organGroups(organ);
  const box = new Box3();
  for (const part of atlas.parts)
    if (part.group !== null && groups.includes(part.group))
      box.union(new Box3().setFromObject(part.mesh));
  return box.isEmpty() ? null : box;
};

/**
 * The same organ in the atlas's own frame, the frame of its body bounds, so a
 * region request frames it however the atlas is placed. A rotated box grows,
 * but its centre, all the region pose uses, stays put.
 */
export const organAtlasBox = (atlas: PreparedAtlas, organ: string): Box3 | null => {
  atlas.root.updateWorldMatrix(true, true);
  const world = organWorldBox(atlas, organ);
  return world ? world.applyMatrix4(atlas.root.matrixWorld.clone().invert()) : null;
};

/**
 * Frames a region at the centre of its own meshes (`organ`, in the frame of
 * `body`), else at the fallback fractions of the body; no region, the whole body.
 */
export function yourDayRegionPose(
  current: CameraPose,
  body: Box3,
  region?: YourDayRegion,
  organ?: Box3 | null,
): CameraPose {
  const size = body.getSize(new Vector3());
  const frame = region ? BODY_REGIONS[region] : undefined;
  if (frame)
    return {
      target:
        organ && !organ.isEmpty()
          ? organ.getCenter(new Vector3())
          : new Vector3(...frame.center).multiply(size).add(body.min),
      offset: current.offset.clone(),
      zoomScale: frame.zoom,
    };
  const target = body.getCenter(new Vector3());
  return {
    target,
    offset: new Vector3(0, 0, body.max.z + size.y - target.z),
    zoomScale: 1,
  };
}

/** Share of the body's height a selected organ's longest side fills once framed. */
export const ORGAN_FILL = 0.45;
/** Zoom limits for an organ, over the whole-body fit: a heart or kidney stops at 5×. */
export const ORGAN_ZOOM = { min: 1, max: 5 } as const;

/**
 * Frames a selected organ from where the camera already looks: its centre
 * becomes the orbit target and the zoom grows until its longest side fills
 * ORGAN_FILL of the body's height. Both boxes are in world space, so the
 * ratio holds whatever transform places the atlas. The height is the body's
 * longest side, not its y: after Your Twin hands over the scan's camera the
 * world is z-up, and y is the body's depth.
 */
export function yourDayOrganPose(
  current: CameraPose,
  organ: Box3,
  body: Box3,
): CameraPose {
  const span = (box: Box3) => Math.max(...box.getSize(new Vector3()).toArray());
  const organSpan = span(organ);
  const zoomScale =
    organSpan > 0
      ? MathUtils.clamp(
          (ORGAN_FILL * span(body)) / organSpan,
          ORGAN_ZOOM.min,
          ORGAN_ZOOM.max,
        )
      : ORGAN_ZOOM.min;
  return {
    target: organ.getCenter(new Vector3()),
    offset: current.offset.clone(),
    zoomScale,
  };
}

export function applyYourDayCameraPose(
  camera: Pick<OrthographicCamera, "position" | "zoom" | "updateProjectionMatrix">,
  orbitTarget: Vector3,
  fittedZoom: number,
  from: CameraPose,
  to: CameraPose,
  progress: number,
) {
  const t = MathUtils.smoothstep(progress, 0, 1);
  // Zoom is felt as a ratio, so it eases geometrically: a linear 1× → 5× races
  // at the start and crawls at the end (and snaps on the way out).
  const zoomScale =
    from.zoomScale > 0 && to.zoomScale > 0
      ? from.zoomScale * (to.zoomScale / from.zoomScale) ** t
      : MathUtils.lerp(from.zoomScale, to.zoomScale, t);
  // The point the camera ends on slides to the centre of the view in step with
  // the zoom: its on-screen distance from the centre shrinks evenly, instead of
  // a world-space pan the zoom magnifies into a late lurch.
  const drift = to.target.clone().sub(from.target).multiplyScalar(from.zoomScale);
  orbitTarget.copy(to.target).addScaledVector(drift, -(1 - t) / zoomScale);
  if (t === 1) {
    camera.position.copy(orbitTarget).add(to.offset);
  } else {
    // Orbit around the model when returning from behind it, not through it.
    const direction = from.offset.clone().normalize();
    const rotation = new Quaternion().setFromUnitVectors(
      direction,
      to.offset.clone().normalize(),
    );
    direction.applyQuaternion(new Quaternion().slerp(rotation, t));
    const distance = MathUtils.lerp(from.offset.length(), to.offset.length(), t);
    camera.position.copy(orbitTarget).addScaledVector(direction, distance);
  }
  Object.assign(camera, { zoom: fittedZoom * zoomScale });
  camera.updateProjectionMatrix();
}
