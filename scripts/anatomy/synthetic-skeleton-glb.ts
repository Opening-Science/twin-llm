/**
 * A made-up skeleton GLB for tests: box "bones" named and tagged as
 * open-anatomy's mesh.py tags a real build (node name the FMA id, extras
 * with term and English name), in a CT file's frame (Y up, the front +Z,
 * metres). No person's scan or CT goes into it: every bone is a box placed
 * by the numbers below.
 */

export type SyntheticBone = Readonly<{
  /** Node name, the ontology id with `_` for `:`. */
  name: string;
  term: string;
  label: string;
  centre: readonly [number, number, number];
  size: number;
}>;

/** One box: 8 corners, 12 triangles. */
const boxVertices = (bone: SyntheticBone): number[] => {
  const h = bone.size / 2;
  const [x, y, z] = bone.centre;
  return [-h, h].flatMap((dx) =>
    [-h, h].flatMap((dy) => [-h, h].flatMap((dz) => [x + dx, y + dy, z + dz])),
  );
};

/** Corner index = 4·dx + 2·dy + dz; two triangles a face, wound outwards. */
const BOX_INDICES = [
  0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6,
  4, 1, 5, 7, 1, 7, 3,
];

const pad4 = (length: number): number => (length + 3) & ~3;

/** The bones as a binary glTF 2.0 file, one mesh node each. */
export const syntheticSkeletonGlb = (bones: readonly SyntheticBone[]): ArrayBuffer => {
  const vertexBytes = 8 * 3 * 4;
  const indexBytes = pad4(BOX_INDICES.length * 2);
  const perBone = vertexBytes + indexBytes;
  const bin = new ArrayBuffer(perBone * bones.length);
  bones.forEach((bone, index) => {
    const base = index * perBone;
    new Float32Array(bin, base, 24).set(boxVertices(bone));
    new Uint16Array(bin, base + vertexBytes, BOX_INDICES.length).set(BOX_INDICES);
  });

  const json = {
    asset: { version: "2.0", generator: "twin-llm synthetic skeleton" },
    scene: 0,
    scenes: [{ nodes: bones.map((_, index) => index) }],
    nodes: bones.map((bone, index) => ({
      name: bone.name,
      mesh: index,
      extras: { term: bone.term, name: bone.label },
    })),
    meshes: bones.map((bone, index) => ({
      name: bone.name,
      primitives: [{ attributes: { POSITION: 2 * index }, indices: 2 * index + 1 }],
    })),
    accessors: bones.flatMap((bone, index) => {
      const corners = boxVertices(bone);
      const xs = corners.filter((_, i) => i % 3 === 0);
      const ys = corners.filter((_, i) => i % 3 === 1);
      const zs = corners.filter((_, i) => i % 3 === 2);
      return [
        {
          bufferView: 2 * index,
          componentType: 5126,
          count: 8,
          type: "VEC3",
          min: [Math.min(...xs), Math.min(...ys), Math.min(...zs)],
          max: [Math.max(...xs), Math.max(...ys), Math.max(...zs)],
        },
        {
          bufferView: 2 * index + 1,
          componentType: 5123,
          count: BOX_INDICES.length,
          type: "SCALAR",
        },
      ];
    }),
    bufferViews: bones.flatMap((_, index) => [
      { buffer: 0, byteOffset: index * perBone, byteLength: vertexBytes, target: 34962 },
      {
        buffer: 0,
        byteOffset: index * perBone + vertexBytes,
        byteLength: BOX_INDICES.length * 2,
        target: 34963,
      },
    ]),
    buffers: [{ byteLength: bin.byteLength }],
  };

  const jsonText = new TextEncoder().encode(JSON.stringify(json));
  const jsonLength = pad4(jsonText.length);
  const total = 12 + 8 + jsonLength + 8 + bin.byteLength;
  const out = new ArrayBuffer(total);
  const view = new DataView(out);
  const bytes = new Uint8Array(out);
  view.setUint32(0, 0x46546c67, true); // "glTF"
  view.setUint32(4, 2, true);
  view.setUint32(8, total, true);
  view.setUint32(12, jsonLength, true);
  view.setUint32(16, 0x4e4f534a, true); // "JSON"
  bytes.fill(0x20, 20, 20 + jsonLength);
  bytes.set(jsonText, 20);
  const binStart = 20 + jsonLength;
  view.setUint32(binStart, bin.byteLength, true);
  view.setUint32(binStart + 4, 0x004e4942, true); // "BIN"
  bytes.set(new Uint8Array(bin), binStart + 8);
  return out;
};
