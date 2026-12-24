import {
  BatchedMesh,
  Box3,
  type BufferGeometry,
  Color,
  DoubleSide,
  FrontSide,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  Quaternion,
  Vector3,
} from "three";

import {
  flatLay,
  type GridItem,
  gridPlaces,
  layerShifts,
  type PieceMotion,
  poseAt,
  surfaceOpacity,
  TAKE_APART_LAYERS,
  type TakeApartLayer,
} from "@/packages/anatomy/take-apart";

import { type TakeApartPiece } from "./take-apart-pieces";

/**
 * The take-apart pieces drawn as one batched mesh (one draw call for about
 * 270 pieces and 1.9 million triangles), with the body surface as its own
 * see-through mesh. `update(t)` places every piece for slider value t; the
 * grid is laid out again for a new window shape with `layout(aspect)`.
 */
export type TakeApartBatch = Readonly<{
  batch: BatchedMesh;
  surface: Mesh | null;
  /** How many pieces there are to see at the last stop. */
  count: number;
  update: (t: number) => void;
  layout: (aspect: number) => void;
  /** The piece's name for a batch id (from a raycast), with a note when it is shown at another size. */
  nameOf: (batchId: number) => string | null;
  /** Under each layer figure at the layers stop, for its name. */
  layerFeet: Readonly<Record<TakeApartLayer, Vector3>>;
  /** The box to frame at each stop. */
  frames: () => Readonly<{ body: Box3; layers: Box3; pieces: Box3 }>;
  dispose: () => void;
}>;

const outlineOf = (pieces: readonly TakeApartPiece[]) =>
  pieces.reduce(
    (box, p) =>
      box.union(
        new Box3(
          p.home.clone().addScaledVector(p.size, -0.5),
          p.home.clone().addScaledVector(p.size, 0.5),
        ),
      ),
    new Box3(),
  );

/** The grid's one layout input per piece: bones lie flat on their own axes; organs and vessels stay upright. */
const flatOf = (piece: TakeApartPiece) => {
  const [a = 0, b = 0, c = 0] = [piece.size.x, piece.size.y, piece.size.z].sort(
    (x, y) => y - x,
  );
  // A long thin organ (the spinal cord) or a thin curved tube (the urethra)
  // lies flat too, so it does not hang down through the rows.
  const long = piece.layer === "organs" && (a > 4 * b || c < 0.15 * a);
  if (piece.layer !== "bones" && !long)
    return { turn: new Quaternion(), width: piece.size.x, height: piece.size.y };
  const position = piece.geometry.getAttribute("position");
  return flatLay(position.array as ArrayLike<number>);
};

/** How much of a grid-only piece shows at t: none up to the layers, all past 0.75. */
export const gridOnlyShown = (t: number): number => {
  const k = Math.min(1, Math.max(0, (t - 0.6) / 0.15));
  return k * k * (3 - 2 * k);
};

export const buildTakeApartBatch = (
  pieces: readonly TakeApartPiece[],
  aspect: number,
  background: Color,
): TakeApartBatch => {
  const solid = pieces.filter((p) => p.layer !== "body");
  const surfacePiece = pieces.find((p) => p.layer === "body") ?? null;

  const outlines = Object.fromEntries(
    TAKE_APART_LAYERS.map((layer) => [
      layer,
      outlineOf(pieces.filter((p) => p.layer === layer)),
    ]),
  ) as Record<TakeApartLayer, Box3>;
  const whole = outlineOf(pieces);
  const centre = whole.getCenter(new Vector3());
  for (const layer of TAKE_APART_LAYERS)
    if (outlines[layer].isEmpty())
      outlines[layer] = new Box3(centre.clone(), centre.clone());
  const { shift } = layerShifts(outlines);

  const flats = solid.map(flatOf);
  const items: GridItem[] = solid.map((p, i) => ({
    layer: p.layer,
    width: flats[i]?.width ?? p.size.x,
    height: flats[i]?.height ?? p.size.y,
    size: p.size.length(),
  }));

  const vertexCount = solid.reduce(
    (n, p) => n + p.geometry.getAttribute("position").count,
    0,
  );
  const indexCount = solid.reduce((n, p) => n + (p.geometry.index?.count ?? 0), 0);
  const material = new MeshStandardMaterial({
    roughness: 0.62,
    metalness: 0,
    side: DoubleSide,
  });
  const batch = new BatchedMesh(solid.length, vertexCount, indexCount, material);
  batch.name = "take-apart";
  batch.perObjectFrustumCulled = false;
  const ids = solid.map((p) => batch.addInstance(batch.addGeometry(p.geometry)));
  // On a dark page the vessels' deep red would vanish: a lighter red there.
  const dark =
    background.r * 0.2126 + background.g * 0.7152 + background.b * 0.0722 < 0.25;
  // On a light page the pale bones would wash out: a deeper bone tone there.
  const colours = solid.map((p) =>
    dark && p.layer === "vessels"
      ? new Color("#e0645c")
      : !dark && p.layer === "bones"
        ? new Color("#c4b393")
        : p.colour.clone(),
  );
  ids.forEach((id, i) => batch.setColorAt(id, colours[i] ?? new Color()));

  // A piece shown only in the grid grows in on the way from the layers to the grid.
  const gridOnly = solid.map((p) => p.gridOnly === true);
  const motions: PieceMotion[] = solid.map((p, i) => ({
    layer: p.layer,
    home: p.home.clone(),
    layered: p.home.clone().setX(p.home.x + shift[p.layer] + centre.x),
    grid: new Vector3(),
    flat: flats[i]?.turn ?? new Quaternion(),
    shown: 1,
    order: 0,
  }));

  let gridBox = new Box3();
  const layout = (nextAspect: number) => {
    const { places, width, height } = gridPlaces(items, nextAspect);
    const top = centre.y + height / 2;
    // A layer's pieces leave in grid order: top rows first.
    const byLayer = new Map<TakeApartLayer, number[]>();
    places.forEach((place, i) => {
      const motion = motions[i];
      if (!motion) return;
      const grid = new Vector3(centre.x + place.x, top + place.y, centre.z);
      motions[i] = { ...motion, grid, shown: place.shown };
      const list = byLayer.get(motion.layer) ?? [];
      list.push(i);
      byLayer.set(motion.layer, list);
    });
    for (const list of byLayer.values()) {
      list.sort(
        (a, b) =>
          (motions[b]?.grid.y ?? 0) - (motions[a]?.grid.y ?? 0) ||
          (motions[a]?.grid.x ?? 0) - (motions[b]?.grid.x ?? 0),
      );
      list.forEach((index, rank) => {
        const motion = motions[index];
        if (motion)
          motions[index] = {
            ...motion,
            order: list.length > 1 ? rank / (list.length - 1) : 0,
          };
      });
    }
    gridBox = new Box3(
      new Vector3(centre.x - width / 2, top - height, centre.z - 0.1),
      new Vector3(centre.x + width / 2, top, centre.z + 0.1),
    );
  };
  layout(aspect);

  const surface = surfacePiece
    ? new Mesh(
        surfacePiece.geometry,
        new MeshStandardMaterial({
          // The scan's own texture or colours when it has them; white lets them show as they are.
          color:
            surfacePiece.map || surfacePiece.vertexColors
              ? 0xffffff
              : surfacePiece.colour,
          map: surfacePiece.map ?? null,
          vertexColors: surfacePiece.vertexColors ?? false,
          side: surfacePiece.side ?? FrontSide,
          roughness: 0.7,
          transparent: true,
          depthWrite: false,
          opacity: surfaceOpacity(0),
        }),
      )
    : null;
  if (surface && surfacePiece) {
    surface.name = "take-apart-surface";
    surface.position.copy(surfacePiece.home);
    surface.renderOrder = 2;
  }

  const target = { position: new Vector3(), turn: new Quaternion() };
  const matrix = new Matrix4();
  const scale = new Vector3();
  const tint = new Color();
  const update = (t: number) => {
    motions.forEach((motion, i) => {
      const pose = poseAt(motion, t, target);
      const id = ids[i];
      if (id === undefined) return;
      batch.setMatrixAt(
        id,
        matrix.compose(
          pose.position,
          pose.turn,
          scale.setScalar(pose.scale * (gridOnly[i] ? gridOnlyShown(t) : 1)),
        ),
      );
      batch.setColorAt(id, tint.copy(colours[i] ?? tint).lerp(background, pose.dim));
    });
    if (surface && surfacePiece) {
      const opacity = surfaceOpacity(t);
      const material = surface.material as MeshStandardMaterial;
      material.opacity = opacity;
      surface.visible = opacity > 0.001;
      // Solid alone, it writes depth so its own back does not show through.
      material.depthWrite = opacity > 0.98;
      const k = Math.min(1, t / 0.42);
      surface.position.set(
        surfacePiece.home.x + (shift.body + centre.x) * (k * k * (3 - 2 * k)),
        surfacePiece.home.y,
        surfacePiece.home.z,
      );
    }
  };
  update(0);

  const layerFeet = Object.fromEntries(
    TAKE_APART_LAYERS.map((layer) => {
      const box = outlines[layer];
      return [
        layer,
        new Vector3(
          (box.min.x + box.max.x) / 2 + shift[layer] + centre.x,
          whole.min.y - 0.04,
          centre.z,
        ),
      ];
    }),
  ) as Record<TakeApartLayer, Vector3>;

  const layeredBox = () => {
    const box = new Box3();
    solid.forEach((p, i) => {
      const at = motions[i]?.layered ?? p.home;
      box.union(
        new Box3(
          at.clone().addScaledVector(p.size, -0.5),
          at.clone().addScaledVector(p.size, 0.5),
        ),
      );
    });
    if (surfacePiece) {
      const at = surfacePiece.home
        .clone()
        .setX(surfacePiece.home.x + shift.body + centre.x);
      box.union(
        new Box3(
          at.clone().addScaledVector(surfacePiece.size, -0.5),
          at.clone().addScaledVector(surfacePiece.size, 0.5),
        ),
      );
    }
    // Room under the feet for the layer names.
    box.min.y -= 0.1;
    return box;
  };

  const frames = () => ({
    body: whole.clone(),
    // Where the layered pieces really stand (and the surface where it ends
    // up), so the frame holds them whatever the atlas's own offset.
    layers: layeredBox(),
    pieces: gridBox.clone(),
  });

  const nameOf = (batchId: number): string | null => {
    const index = ids.indexOf(batchId);
    const piece = solid[index];
    const motion = motions[index];
    if (!piece || !motion) return null;
    if (motion.shown > 1.01) return `${piece.name} (shown larger than life)`;
    if (motion.shown < 0.99) return `${piece.name} (shown at half size)`;
    return piece.name;
  };

  return {
    batch,
    surface,
    count: solid.length,
    update,
    layout,
    nameOf,
    layerFeet,
    frames,
    dispose: () => {
      batch.dispose();
      material.dispose();
      for (const piece of pieces) piece.geometry.dispose();
      if (surface) (surface.material as MeshStandardMaterial).dispose();
    },
  };
};

/** Total triangles drawn, for the speed note. */
export const trianglesOf = (pieces: readonly TakeApartPiece[]): number =>
  pieces.reduce(
    (n, p: { geometry: BufferGeometry }) =>
      n + (p.geometry.index?.count ?? p.geometry.getAttribute("position").count) / 3,
    0,
  );

/** While apart the pieces stand in for the atlas: one shows, the other hides. */
export const standInFor = (
  atlasRoot: Object3D,
  pieces: Object3D | null,
  apart: boolean,
): void => {
  const root = atlasRoot;
  root.visible = !apart;
  if (pieces) {
    const group = pieces;
    group.visible = apart;
  }
};

export type TakeApartFrames = Readonly<{ body: Box3; layers: Box3; pieces: Box3 }>;

/**
 * The frames in world space, measured again only when the atlas root's place
 * or the grid's layout changed since the last measure (rounded, so float
 * noise is no change): `measure` gives new frames, or null when nothing moved.
 */
export const frameTracker = (built: Pick<TakeApartBatch, "frames">) => {
  let last = "";
  return {
    measure: (matrixWorld: Matrix4, layout: number): TakeApartFrames | null => {
      const key = `${layout}:${matrixWorld.elements.map((v) => v.toFixed(4)).join(",")}`;
      if (key === last) return null;
      last = key;
      const frames = built.frames();
      return {
        body: frames.body.applyMatrix4(matrixWorld),
        layers: frames.layers.applyMatrix4(matrixWorld),
        pieces: frames.pieces.applyMatrix4(matrixWorld),
      };
    },
  };
};
