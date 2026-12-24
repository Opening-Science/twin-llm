import { open, stat } from "node:fs/promises";
import path from "node:path";

/**
 * The offline street map's files (prototype): the city extract, its fonts
 * and icons, from data/maps on this machine. Nothing is fetched from a tile
 * server or a map API, so the walk's area never leaves the machine. The
 * extract is read in byte ranges, as the PMTiles reader asks for them.
 *
 * Map data © OpenStreetMap contributors, ODbL; fonts SIL OFL; icons MIT.
 */

const ROOT = path.join(process.cwd(), "data", "maps");

/** MapLibre's worker script, from its own package, so no CDN is asked for it. */
const WORKER = path.join(
  process.cwd(),
  "node_modules",
  "maplibre-gl",
  "dist",
  "maplibre-gl-worker.mjs",
);

const TYPES: Readonly<Record<string, string>> = {
  ".pmtiles": "application/vnd.pmtiles",
  ".pbf": "application/x-protobuf",
  ".json": "application/json",
  ".png": "image/png",
};

const notFound = () => new Response("Not found", { status: 404 });

export const GET = async (
  request: Request,
  { params }: Readonly<{ params: Promise<{ path: string[] }> }>,
) => {
  const parts = (await params).path.map((part) => decodeURIComponent(part));
  const worker = parts.join("/") === "lib/maplibre-gl-worker.mjs";
  const file = worker ? WORKER : path.resolve(ROOT, ...parts);
  const type = worker ? "text/javascript" : TYPES[path.extname(file)];
  if ((!worker && !file.startsWith(`${ROOT}${path.sep}`)) || type === undefined)
    return notFound();
  const info = await stat(file).catch(() => null);
  if (info === null || !info.isFile()) return notFound();

  const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get("range") ?? "");
  const start = range ? Number(range[1]) : 0;
  const end =
    range && range[2] !== "" ? Math.min(Number(range[2]), info.size - 1) : info.size - 1;
  if (start > end) {
    return new Response(null, {
      status: 416,
      headers: { "Content-Range": `bytes */${info.size}` },
    });
  }
  const length = end - start + 1;
  const handle = await open(file, "r");
  try {
    const body = Buffer.alloc(length);
    await handle.read(body, 0, length, start);
    return new Response(body, {
      status: range ? 206 : 200,
      headers: {
        "Content-Type": type,
        "Content-Length": String(length),
        "Accept-Ranges": "bytes",
        "Cache-Control": "private, max-age=3600",
        ...(range ? { "Content-Range": `bytes ${start}-${end}/${info.size}` } : {}),
      },
    });
  } finally {
    await handle.close();
  }
};
