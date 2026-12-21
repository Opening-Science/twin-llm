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
 * `<time>` are read in one forward scan of the tags, and anything else is left out.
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

const attribute = (attributes: string, name: string): string | null =>
  new RegExp(`\\b${name}\\s*=\\s*["']([^"']*)["']`, "i").exec(attributes)?.[1] ?? null;

const XML_ENTITIES: Readonly<Record<string, string>> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};

const decodeEntities = (raw: string): string =>
  raw.replace(/&(amp|lt|gt|quot|apos);/g, (_, name: string) => XML_ENTITIES[name] ?? "");

/** Spaces collapsed and trimmed. */
const squash = (raw: string): string => raw.replace(/\s+/g, " ").trim();

/** A GPX time: ISO 8601 with a zone (GPX requires UTC); anything else is null. */
const timeOf = (raw: string | null): Date | null => {
  if (raw === null) return null;
  const text = squash(raw);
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

/** One tag as read: its local name (prefix dropped, lower case), its attributes and kind. */
type Tag = Readonly<{
  name: string;
  attributes: string;
  closing: boolean;
  empty: boolean;
}>;

const tagOf = (inside: string): Tag | null => {
  const closing = inside.startsWith("/");
  const body = closing ? inside.slice(1) : inside;
  const empty = body.endsWith("/");
  const trimmed = empty ? body.slice(0, -1) : body;
  const space = trimmed.search(/\s/);
  const qualified = space < 0 ? trimmed : trimmed.slice(0, space);
  if (qualified === "") return null;
  const colon = qualified.lastIndexOf(":");
  return {
    name: (colon < 0 ? qualified : qualified.slice(colon + 1)).toLowerCase(),
    attributes: space < 0 ? "" : trimmed.slice(space),
    closing,
    empty,
  };
};

/**
 * Every tag and text run of the file, in order, in one forward pass with
 * indexOf: each character is looked at a fixed number of times, so a file of
 * unclosed or broken tags costs no more than a well-formed one (a pattern
 * that searches ahead for each tag's closing one goes quadratic on those).
 * Comments, processing instructions and declarations are skipped; CDATA is
 * text. A `<` with no `>` after it ends the scan.
 */
const scanXml = function* (
  text: string,
): Generator<Readonly<{ tag: Tag } | { text: string; raw: boolean }>> {
  let at = 0;
  while (at < text.length) {
    const open = text.indexOf("<", at);
    if (open < 0) {
      yield { text: text.slice(at), raw: false };
      return;
    }
    if (open > at) yield { text: text.slice(at, open), raw: false };
    if (text.startsWith("<![CDATA[", open)) {
      const end = text.indexOf("]]>", open + 9);
      if (end < 0) return;
      yield { text: text.slice(open + 9, end), raw: true };
      at = end + 3;
      continue;
    }
    if (text.startsWith("<!--", open)) {
      const end = text.indexOf("-->", open + 4);
      if (end < 0) return;
      at = end + 3;
      continue;
    }
    const close = text.indexOf(">", open + 1);
    if (close < 0) return;
    at = close + 1;
    const inside = text.slice(open + 1, close);
    if (inside.startsWith("?") || inside.startsWith("!")) continue;
    const tag = tagOf(inside);
    if (tag !== null) yield { tag };
  }
};

type TrackRead =
  | Readonly<{ ok: true; route: RouteDraft; dropped: number }>
  | Readonly<{ ok: false; reason: string; dropped: number }>;

const finishTrack = (
  points: readonly RoutePointDraft[],
  dropped: number,
  name: string | null,
  index: number,
): TrackRead => {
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
  return {
    ok: true,
    route: {
      name: name === null ? null : squash(name) || null,
      startedAt: ordered[0]!.at,
      endedAt: ordered.at(-1)!.at,
      distanceM,
      points: ordered,
      sourceRef: `track ${String(index + 1)}`,
    },
    dropped,
  };
};

type FileRead = Readonly<{
  hasGpx: boolean;
  tracks: readonly TrackRead[];
  /** Tracks past MAX_TRACKS, counted, not read. */
  extraTracks: number;
  waypoints: number;
  planned: number;
}>;

/**
 * The file's tracks from one scan. A track or point left open ends where the
 * next one starts, or at the end of the file, so a broken file reads as
 * fewer usable points rather than one huge one.
 */
const readFile = (text: string): FileRead => {
  let hasGpx = false;
  let waypoints = 0;
  let planned = 0;
  let extraTracks = 0;
  const tracks: TrackRead[] = [];
  // The open track, when one is being read.
  let track: { points: RoutePointDraft[]; dropped: number; name: string | null } | null =
    null;
  // The open point inside it.
  let point: { attributes: string; time: string | null } | null = null;
  // Text being collected for an open <time> or track <name>.
  let capture: { into: "time" | "name"; text: string } | null = null;

  const endPoint = () => {
    if (track === null || point === null) return;
    const lat = coordinate(attribute(point.attributes, "lat"), 90);
    const lon = coordinate(attribute(point.attributes, "lon"), 180);
    const at = timeOf(point.time);
    if (
      track.points.length >= MAX_TRACK_POINTS ||
      lat === null ||
      lon === null ||
      at === null
    ) {
      track.dropped += 1;
    } else {
      track.points.push({ lat, lon, at });
    }
    point = null;
  };
  const endTrack = () => {
    endPoint();
    capture = null;
    if (track !== null)
      tracks.push(finishTrack(track.points, track.dropped, track.name, tracks.length));
    track = null;
  };

  for (const item of scanXml(text)) {
    if ("text" in item) {
      if (capture !== null)
        capture.text += item.raw ? item.text : decodeEntities(item.text);
      continue;
    }
    const { name, attributes, closing, empty } = item.tag;
    if (name === "gpx") hasGpx = true;
    if (name === "wpt" && !closing) waypoints += 1;
    if (name === "rte" && !closing) planned += 1;
    if (name === "trk") {
      if (closing) {
        endTrack();
      } else {
        endTrack();
        if (tracks.length + extraTracks >= MAX_TRACKS) extraTracks += 1;
        else if (!empty) track = { points: [], dropped: 0, name: null };
        else tracks.push(finishTrack([], 0, null, tracks.length));
      }
      continue;
    }
    if (track === null) continue;
    if (name === "trkpt") {
      endPoint();
      if (!closing) {
        point = { attributes, time: null };
        if (empty) endPoint();
      }
      continue;
    }
    if (name === "time" && point !== null) {
      if (closing && capture?.into === "time") {
        point.time = capture.text;
        capture = null;
      } else if (!closing && !empty) {
        capture = { into: "time", text: "" };
      }
      continue;
    }
    if (name === "name" && point === null && track.name === null) {
      if (closing && capture?.into === "name") {
        track.name = capture.text;
        capture = null;
      } else if (!closing && !empty) {
        capture = { into: "name", text: "" };
      }
    }
  }
  endTrack();
  return { hasGpx, tracks, extraTracks, waypoints, planned };
};

const refusal = (code: string, message: string): ImportRefusal => ({ code, message });

export const parseGpx = (text: string): ParsedImport => {
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) {
    return {
      ok: false,
      refusal: refusal("doctype", "The file declares a DOCTYPE, which GPX never needs."),
    };
  }
  const file = readFile(text);
  if (!file.hasGpx) {
    return {
      ok: false,
      refusal: refusal("not-gpx", "The file is not GPX: it has no <gpx> element."),
    };
  }
  const routes: RouteDraft[] = [];
  const unmapped: Unmapped[] = [];
  file.tracks.forEach((read, index) => {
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
  if (file.extraTracks > 0) {
    unmapped.push({
      where: "file",
      code: "trk",
      reason: `Only the first ${String(MAX_TRACKS)} tracks are read.`,
      count: file.extraTracks,
    });
  }
  if (file.waypoints > 0) {
    unmapped.push({
      where: "file",
      code: "wpt",
      reason: "A waypoint marks a place, not a route walked.",
      count: file.waypoints,
    });
  }
  if (file.planned > 0) {
    unmapped.push({
      where: "file",
      code: "rte",
      reason: "A planned route is not one walked.",
      count: file.planned,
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
