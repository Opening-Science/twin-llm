import { Box3, type Mesh, Vector3 } from "three";

/** Where a part's dot sits in the scene. */
export type OrganAnchor = Readonly<{
  /** The part's group, as in `OrganLabel.id`. */
  id: string;
  position: readonly [number, number, number];
}>;

/**
 * How many of a mesh's points are looked at: enough to land on its surface,
 * and cheap on a brain.
 */
export const ANCHOR_SAMPLES = 20_000;

/** A mesh's points in the scene, every one of them or an even sample of a large mesh. */
const pointsOf = (mesh: Mesh): readonly Vector3[] => {
  const positions = mesh.geometry.getAttribute("position");
  if (positions === undefined) return [];
  const step = Math.max(1, Math.ceil(positions.count / ANCHOR_SAMPLES));
  const points: Vector3[] = [];
  for (let index = 0; index < positions.count; index += step) {
    points.push(mesh.localToWorld(new Vector3().fromBufferAttribute(positions, index)));
  }
  return points;
};

const middleOf = (mesh: Mesh): Vector3 =>
  new Box3().setFromObject(mesh).getCenter(new Vector3());

const nearest = (points: readonly Vector3[], to: Vector3): Vector3 | null =>
  points.reduce<Vector3 | null>(
    (best, point) =>
      best === null || point.distanceToSquared(to) < best.distanceToSquared(to)
        ? point
        : best,
    null,
  );

/**
 * The dot for something that lies in or on the organ: on the piece nearest the
 * middle of all its pieces (one calyx of twenty), at the point of that piece
 * nearest its own middle. A point of the mesh, never the middle of its box,
 * which for a bent ureter lies in thin air.
 */
export const attachedAnchor = (meshes: readonly Mesh[]): Vector3 | null => {
  if (meshes.length === 0) return null;
  const middles = meshes.map(middleOf);
  const all = middles
    .reduce((sum, middle) => sum.add(middle), new Vector3())
    .divideScalar(middles.length);
  const at = middles.reduce(
    (best, middle, index) =>
      middle.distanceToSquared(all) < middles[best]!.distanceToSquared(all)
        ? index
        : best,
    0,
  );
  return nearest(pointsOf(meshes[at]!), middles[at]!);
};

/**
 * The dot for the organ itself: its outermost point on the side its name
 * stands on, which is the left of the picture as the camera first looks at it
 * (from the front, so the scene's −x). Of the points that far out, the one
 * nearest the organ's own height, so the line leaves from its flank and not
 * from a tip.
 */
export const organAnchor = (meshes: readonly Mesh[]): Vector3 | null => {
  const points = meshes.flatMap(pointsOf);
  if (points.length === 0) return null;
  // One box over the points: an organ of many pieces has too many for `Math.min(...)`.
  const box = new Box3().setFromPoints([...points]);
  const least = box.min.x;
  const width = box.max.x - least;
  const level = (box.min.z + box.max.z) / 2;
  // The outer tenth of the organ, so the dot stays on its edge as seen from the front.
  const outer = points.filter((point) => point.x <= least + width * 0.1);
  return outer.reduce<Vector3 | null>(
    (best, point) =>
      best === null || Math.abs(point.z - level) < Math.abs(best.z - level)
        ? point
        : best,
    null,
  );
};

/** The organ page's camera: how wide it sees up and down, in degrees. */
export const ORGAN_CAMERA_FOV = 35;
/** How much narrower than tall a picture may count as: beyond this the organ is simply small. */
export const NARROWEST = 0.4;
/** How far the shared fit (`fitCameraToBox`) stands from the organ, in its longest sides. */
const FIT_DISTANCE = 1.8;
/** A dot this near the picture's edge still counts as inside it. */
const FIRST_VIEW_SHARE = 0.95;

/**
 * Whether the picture shows this point before anyone turns it: the camera
 * stands in front of the organ (on the scene's −y) and frames its box. Asked
 * of a square picture; a wider one shows more to the sides, and a narrower one
 * steps back until it shows as much level with the organ's middle. Behind the
 * organ a narrow picture widens more slowly, so less is counted there.
 */
export const inFirstView = (point: Vector3, organ: Box3): boolean => {
  const middle = organ.getCenter(new Vector3());
  const size = organ.getSize(new Vector3());
  const fit = Math.max(size.x, size.y, size.z) * FIT_DISTANCE;
  const behind = point.y - middle.y;
  const slope = Math.tan(((ORGAN_CAMERA_FOV / 2) * Math.PI) / 180) * FIRST_VIEW_SHARE;
  return (
    fit + behind > 0 &&
    Math.abs(point.x - middle.x) <=
      (fit + Math.min(behind, behind * NARROWEST)) * slope &&
    Math.abs(point.z - middle.z) <= (fit + behind) * slope
  );
};

/**
 * A dot for every group the picture draws. `main` is the organ's own group
 * (several groups drawn as one organ share its first), and `where` says which
 * of the two each drawn mesh belongs to. Call it once the scene's transforms
 * are final, since the dots are in the scene's own space.
 */
export const organAnchors = (
  main: string,
  drawn: readonly Readonly<{
    mesh: Mesh;
    group: string;
    where: "main" | "attached";
  }>[],
): readonly OrganAnchor[] => {
  const tuple = (id: string, point: Vector3 | null): readonly OrganAnchor[] =>
    point ? [{ id, position: [point.x, point.y, point.z] }] : [];
  const organ = drawn.filter((part) => part.where === "main").map((part) => part.mesh);
  // The box the camera frames.
  const box = organ.reduce(
    (whole, mesh) => whole.union(new Box3().setFromObject(mesh)),
    new Box3(),
  );
  /**
   * A long part's middle can lie far from the organ and so outside the picture
   * (a ureter's, well below the kidney): its dot is then its point nearest the
   * organ's middle, where it leaves it.
   */
  const inSight = (meshes: readonly Mesh[]): Vector3 | null => {
    const own = attachedAnchor(meshes);
    return own === null || box.isEmpty() || inFirstView(own, box)
      ? own
      : nearest(meshes.flatMap(pointsOf), box.getCenter(new Vector3()));
  };
  const attached = [
    ...new Set(
      drawn.filter((part) => part.where === "attached").map((part) => part.group),
    ),
  ];
  return [
    ...tuple(main, organAnchor(organ)),
    ...attached.flatMap((group) =>
      tuple(
        group,
        inSight(
          drawn
            .filter((part) => part.where === "attached" && part.group === group)
            .map((part) => part.mesh),
        ),
      ),
    ),
  ];
};
