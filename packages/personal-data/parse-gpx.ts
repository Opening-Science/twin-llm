import type {
  ImportRefusal,
  ParsedImport,
  RouteDraft,
  RoutePointDraft,
  Unmapped,
} from "./types";

/**
 * A GPX 1.0 or 1.1 file (a watch's or phone's recorded walk) to route drafts,
 * for Twin Recap's "Where you moved" card. Pure and without an XML library:
 * GPX is flat enough that each `<trk>`, its `<trkpt lat lon>` points and their
 * `<time>` are read with plain patterns, and anything else is left out.
 *
 * One route per track, its segments joined in time order. A point needs a
 * latitude, a longitude and a time: a route is placed on a day by its time,
 * so a track without times is reported, never stored. Waypoints and planned
 * routes (`<wpt>`, `<rte>`) are not where anyone went and are reported too.
 * Elevation, heart rate and other extensions are not kept.
 */

/** Tracks per file and points per track: far above a day of walking at 1 Hz. */
export const MAX_TRACKS = 500;
export const MAX_TRACK_POINTS = 100_000;
/** A track shorter than this many points draws no line. */
const MIN_POINTS = 2;

const EARTH_M = 6_371_008.8;
const rad = (degrees: number) => (degrees * Math.PI) / 180;

/** Metres between two points along the ground (haversine), as recap-route.ts measures. */
export const groundMetres = (
  a: Pick<RoutePointDraft, "lat" | "lon">,
  b: Pick<RoutePointDraft, "lat" | "lon">,
): number => {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(h)));
};

const TRACK = /<(?:[\w-]+:)?trk\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?trk>/gi;
const POINT = /<(?:[\w-]+:)?trkpt\b([^>]*?)(?:\/>|>([\s\S]*?)<\/(?:[\w-]+:)?trkpt>)/gi;
const NAME = /<(?:[\w-]+:)?name\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?name>/i;
const TIME = /<(?:[\w-]+:)?time\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?time>/i;
const WAYPOINT = /<(?:[\w-]+:)?wpt\b/gi;
const PLANNED = /<(?:[\w-]+:)?rte\b/gi;
const attribute = (attributes: string, name: string): string | null =>
  new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, "i").exec(attributes)?.[1] ?? null;

const XML_ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

/** Text content as written: CDATA unwrapped, the five XML entities decoded, spaces collapsed. */
const textOf = (raw: string): string =>
  raw
    .replace(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/, "$1")
    .replace(/&(amp|lt|gt|quot|apos);/g, (_, name: string) => XML_ENTITIES[name] ?? "")
    .replace(/\s+/g, " ")
    .trim();

/** A GPX time: ISO 8601 with a zone (GPX requires UTC); anything else is null. */
const timeOf = (raw: string | undefined): Date | null => {
  if (raw === undefined) return null;
  const text = textOf(raw);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/.test(text))
    return null;
  const at = new Date(text);
  return Number.isNaN(at.getTime()) ? null : at;
};

const coordinate = (raw: string | null, limit: number): number | null => {
  if (raw === null || !/^\s*-?\d+(\.\d+)?\s*$/.test(raw)) return null;
  const value = Number(raw);
  return Math.abs(value) <= limit ? value : null;
};

type TrackRead =
  | Readonly<{ ok: true; route: RouteDraft; dropped: number }>
  | Readonly<{ ok: false; reason: string; dropped: number }>;

const readTrack = (body: string, index: number): TrackRead => {
  const sourceRef = `track ${String(index + 1)}`;
  const points: RoutePointDraft[] = [];
  let dropped = 0;
  for (const match of body.matchAll(POINT)) {
    if (points.length >= MAX_TRACK_POINTS) {
      dropped += 1;
      continue;
    }
    const attributes = match[1] ?? "";
    const lat = coordinate(attribute(attributes, "lat"), 90);
    const lon = coordinate(attribute(attributes, "lon"), 180);
    const at = timeOf(TIME.exec(match[2] ?? "")?.[1]);
    if (lat === null || lon === null || at === null) {
      dropped += 1;
      continue;
    }
    points.push({ lat, lon, at });
  }
  if (points.length < MIN_POINTS) {
    return {
      ok: false,
      reason:
        dropped > 0
          ? "Its points have no time, or no valid latitude and longitude."
          : "It has fewer than two points.",
      dropped,
    };
  }
  const ordered = points.toSorted((a, b) => a.at.getTime() - b.at.getTime());
  const distanceM = ordered.reduce(
    (sum, point, at) => (at === 0 ? 0 : sum + groundMetres(ordered[at - 1]!, point)),
    0,
  );
  // The track's own name, without what was inside its points.
  const name = NAME.exec(body.replace(POINT, ""))?.[1];
  return {
    ok: true,
    route: {
      name: name === undefined ? null : textOf(name) || null,
      startedAt: ordered[0]!.at,
      endedAt: ordered.at(-1)!.at,
      distanceM,
      points: ordered,
      sourceRef,
    },
    dropped,
  };
};

const refusal = (code: string, message: string): ImportRefusal => ({ code, message });

export const parseGpx = (text: string): ParsedImport => {
  if (!/<(?:[\w-]+:)?gpx\b/i.test(text)) {
    return {
      ok: false,
      refusal: refusal("not-gpx", "The file is not GPX: it has no <gpx> element."),
    };
  }
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) {
    return {
      ok: false,
      refusal: refusal("doctype", "The file declares a DOCTYPE, which GPX never needs."),
    };
  }
  const bodies = [...text.matchAll(TRACK)].map((match) => match[1] ?? "");
  const routes: RouteDraft[] = [];
  const unmapped: Unmapped[] = [];
  bodies.slice(0, MAX_TRACKS).forEach((body, index) => {
    const read = readTrack(body, index);
    if (read.ok) {
      routes.push(read.route);
      if (read.dropped > 0) {
        unmapped.push({
          where: read.route.sourceRef,
          code: "trkpt",
          reason: "A point without a time, or with no valid latitude and longitude.",
          count: read.dropped,
        });
      }
    } else {
      unmapped.push({
        where: `track ${String(index + 1)}`,
        code: "trk",
        reason: read.reason,
      });
    }
  });
  if (bodies.length > MAX_TRACKS) {
    unmapped.push({
      where: "file",
      code: "trk",
      reason: `Only the first ${String(MAX_TRACKS)} tracks are read.`,
      count: bodies.length - MAX_TRACKS,
    });
  }
  const waypoints = [...text.matchAll(WAYPOINT)].length;
  if (waypoints > 0) {
    unmapped.push({
      where: "file",
      code: "wpt",
      reason: "A waypoint marks a place, not a route walked.",
      count: waypoints,
    });
  }
  const planned = [...text.matchAll(PLANNED)].length;
  if (planned > 0) {
    unmapped.push({
      where: "file",
      code: "rte",
      reason: "A planned route is not one walked.",
      count: planned,
    });
  }
  if (routes.length === 0) {
    return {
      ok: false,
      refusal: refusal(
        "no-tracks",
        "The file has no recorded track with times, so there is no walk to place on a day.",
      ),
    };
  }
  return {
    ok: true,
    kind: "gpx",
    routes,
    unmapped,
    notes: [
      "Only latitude, longitude and time are kept; elevation, heart rate and other extensions are left out.",
      "Routes are shown only on Twin Recap's Where you moved card, never read by the chat.",
    ],
  };
};
