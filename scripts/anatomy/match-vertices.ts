/** A triangle mesh as plain arrays: xyz per vertex, three vertex numbers per triangle. */
export type PlainMesh = Readonly<{
  points: ArrayLike<number>;
  triangles: ArrayLike<number>;
}>;

type Edges = Readonly<{
  /** The third corner of the triangle that runs along a directed edge. */
  third: ReadonlyMap<number, number>;
  /** Where the directed edges from a vertex lead. */
  from: readonly (readonly number[])[];
  /** The connected pieces, as vertex numbers. */
  pieces: readonly (readonly number[])[];
}>;

const readEdges = (triangles: ArrayLike<number>, count: number): Edges => {
  const third = new Map<number, number>();
  const from: number[][] = Array.from({ length: count }, () => []);
  const parent = Array.from({ length: count }, (_, i) => i);
  const root = (vertex: number): number => {
    let at = vertex;
    while (parent[at] !== at) at = parent[at] = parent[parent[at]];
    return at;
  };
  for (let t = 0; t < triangles.length; t += 3) {
    for (let corner = 0; corner < 3; corner++) {
      const a = triangles[t + corner];
      const b = triangles[t + ((corner + 1) % 3)];
      const key = a * count + b;
      if (third.has(key)) throw new Error("Two triangles run along the same edge.");
      third.set(key, triangles[t + ((corner + 2) % 3)]);
      from[a].push(b);
      parent[root(a)] = root(b);
    }
  }
  const pieces = new Map<number, number[]>();
  for (let vertex = 0; vertex < count; vertex++) {
    const piece = pieces.get(root(vertex));
    if (piece) piece.push(vertex);
    else pieces.set(root(vertex), [vertex]);
  }
  return { third, from, pieces: [...pieces.values()] };
};

/**
 * The vertex of `target` that each vertex of `source` is, for two meshes that
 * hold the same triangles under different vertex numbers and in different
 * poses. Each connected piece is walked from one directed edge in both meshes
 * at once, and a pairing counts only when every triangle of the piece agrees.
 * A piece that fits in more than one place (the two eyes) takes the closest.
 * Throws when a piece has no match.
 */
export const matchVertices = (source: PlainMesh, target: PlainMesh): Int32Array => {
  const count = source.points.length / 3;
  if (target.points.length / 3 !== count)
    throw new Error("The meshes have different numbers of vertices.");
  const s = readEdges(source.triangles, count);
  const t = readEdges(target.triangles, count);

  /** Walks out from one paired edge; null as soon as the meshes disagree. */
  const walk = (a: number, b: number, c: number, d: number) => {
    const pairs = new Map([
      [a, c],
      [b, d],
    ]);
    const taken = new Set([c, d]);
    const done = new Set<number>();
    const queue: [number, number][] = [[a, b]];
    for (let edge = queue.pop(); edge; edge = queue.pop()) {
      const [x, y] = edge;
      if (done.has(x * count + y)) continue;
      done.add(x * count + y);
      const key = pairs.get(x)! * count + pairs.get(y)!;
      const here = s.third.get(x * count + y);
      const there = t.third.get(key);
      if ((here === undefined) !== (there === undefined)) return null;
      if (here !== undefined && there !== undefined) {
        if (s.from[here].length !== t.from[there].length) return null;
        const known = pairs.get(here);
        if (known === undefined ? taken.has(there) : known !== there) return null;
        pairs.set(here, there);
        taken.add(there);
        queue.push([y, here], [here, x]);
      }
      queue.push([y, x]);
    }
    return pairs;
  };

  const distance = (from: number, to: number) =>
    Math.hypot(
      source.points[from * 3] - target.points[to * 3],
      source.points[from * 3 + 1] - target.points[to * 3 + 1],
      source.points[from * 3 + 2] - target.points[to * 3 + 2],
    );

  const matched = new Int32Array(count).fill(-1);
  const used = new Set<readonly number[]>();
  for (const piece of s.pieces.toSorted((x, y) => y.length - x.length)) {
    // Start at a vertex with a rare number of neighbours: few places to try.
    const rarity = new Map<number, number>();
    for (const v of piece)
      rarity.set(s.from[v].length, (rarity.get(s.from[v].length) ?? 0) + 1);
    const start = piece.reduce((x, y) =>
      rarity.get(s.from[y].length)! < rarity.get(s.from[x].length)! ? y : x,
    );
    let best: {
      pairs: Map<number, number>;
      apart: number;
      piece: readonly number[];
    } | null = null;
    for (const other of t.pieces) {
      if (used.has(other) || other.length !== piece.length) continue;
      for (const c of other) {
        if (t.from[c].length !== s.from[start].length) continue;
        for (const d of t.from[c]) {
          const pairs = walk(start, s.from[start][0], c, d);
          if (pairs?.size !== piece.length) continue;
          let apart = 0;
          for (const [from, to] of pairs) apart += distance(from, to);
          if (!best || apart < best.apart) best = { pairs, apart, piece: other };
        }
      }
    }
    if (!best) throw new Error(`No match for a piece of ${piece.length} vertices.`);
    used.add(best.piece);
    for (const [from, to] of best.pairs) matched[from] = to;
  }
  return matched;
};
