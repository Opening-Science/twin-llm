import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, test } from "bun:test";

import { parseImport } from "./parse-import";
import { groundMetres, parseGpx } from "./parse-gpx";
import type { ParsedImport } from "./types";

const FIXTURE = readFileSync(
  join(import.meta.dir, "../../tests/fixtures/gpx/synthetic-walks.gpx"),
  "utf8",
);

const point = (lat: number, lon: number, time: string | null, prefix = "") =>
  `<${prefix}trkpt lat="${String(lat)}" lon="${String(lon)}">${
    time === null ? "" : `<${prefix}time>${time}</${prefix}time>`
  }</${prefix}trkpt>`;

const gpx = (body: string) =>
  `<?xml version="1.0"?><gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1">${body}</gpx>`;

const routesOf = (parsed: ParsedImport) => {
  if (!parsed.ok || parsed.kind !== "gpx") throw new Error("expected GPX routes");
  return parsed;
};

describe("GPX walks", () => {
  test("the synthetic fixture gives one route per track, its segments joined", () => {
    const parsed = routesOf(parseGpx(FIXTURE));
    expect(
      parsed.routes.map((route) => [route.name, route.sourceRef, route.points.length]),
    ).toEqual([
      ["Morning loop", "track 1", 121],
      ["Evening loop", "track 2", 81],
    ]);
    const [morning] = parsed.routes;
    expect(morning?.startedAt.toISOString()).toBe("2026-10-27T07:10:00.000Z");
    expect(morning?.endedAt.toISOString()).toBe("2026-10-27T07:40:00.000Z");
    // An oval about 900 by 900 m across: a bit under 3 km round.
    expect(morning?.distanceM).toBeGreaterThan(2_400);
    expect(morning?.distanceM).toBeLessThan(3_200);
    expect(parsed.unmapped).toEqual([]);
  });

  test("goes through parseImport as kind gpx", () => {
    const parsed = parseImport("gpx", new TextEncoder().encode(FIXTURE), "walks.gpx");
    expect(parsed.ok && parsed.kind).toBe("gpx");
  });

  test("points are put in time order and their distance measured along the ground", () => {
    const parsed = routesOf(
      parseGpx(
        gpx(
          `<trk><trkseg>${point(47.001, 8, "2026-10-01T08:01:00Z")}${point(47, 8, "2026-10-01T08:00:00Z")}</trkseg></trk>`,
        ),
      ),
    );
    const [route] = parsed.routes;
    expect(route?.points.map((each) => each.lat)).toEqual([47, 47.001]);
    expect(route?.distanceM).toBeCloseTo(111.2, 0);
    expect(groundMetres({ lat: 0, lon: 0 }, { lat: 0, lon: 1 })).toBeCloseTo(111_195, -1);
  });

  test("reads prefixed tags, CDATA names and entities", () => {
    const parsed = routesOf(
      parseGpx(
        `<gpx:gpx xmlns:gpx="http://www.topografix.com/GPX/1/1"><gpx:trk><gpx:name><![CDATA[Up & over]]></gpx:name><gpx:trkseg>${point(1, 2, "2026-10-01T08:00:00Z", "gpx:")}${point(1.001, 2, "2026-10-01T08:00:30+00:00", "gpx:")}</gpx:trkseg></gpx:trk></gpx:gpx>`,
      ),
    );
    expect(parsed.routes[0]?.name).toBe("Up & over");
    expect(parsed.routes[0]?.points).toHaveLength(2);
  });

  test("a point without a time or a valid place is reported, not kept", () => {
    const parsed = routesOf(
      parseGpx(
        gpx(
          `<trk><trkseg>${point(47, 8, "2026-10-01T08:00:00Z")}${point(47, 8, null)}${point(95, 8, "2026-10-01T08:00:10Z")}${point(47.001, 8, "2026-10-01T08:00:20Z")}</trkseg></trk>`,
        ),
      ),
    );
    expect(parsed.routes[0]?.points).toHaveLength(2);
    expect(parsed.unmapped).toEqual([
      {
        where: "track 1",
        code: "trkpt",
        reason: "A point without a time, or with no valid latitude and longitude.",
        count: 2,
      },
    ]);
  });

  test("waypoints and planned routes are reported, never stored as walks", () => {
    const parsed = routesOf(
      parseGpx(
        gpx(
          `<wpt lat="1" lon="2"><name>Home</name></wpt><rte><rtept lat="1" lon="2"/></rte><trk><trkseg>${point(1, 2, "2026-10-01T08:00:00Z")}${point(1.001, 2, "2026-10-01T08:00:30Z")}</trkseg></trk>`,
        ),
      ),
    );
    expect(parsed.routes).toHaveLength(1);
    expect(parsed.unmapped.map((row) => [row.code, row.count])).toEqual([
      ["wpt", 1],
      ["rte", 1],
    ]);
  });

  test("a file with no timed track is refused with a plain sentence", () => {
    const untimed = parseGpx(
      gpx(`<trk><trkseg>${point(1, 2, null)}${point(1.001, 2, null)}</trkseg></trk>`),
    );
    expect(untimed).toEqual({
      ok: false,
      refusal: {
        code: "no-tracks",
        message:
          "The file has no recorded track with times, so there is no walk to place on a day.",
      },
    });
    expect(parseGpx("<kml></kml>")).toMatchObject({
      ok: false,
      refusal: { code: "not-gpx" },
    });
  });

  test("a DOCTYPE is refused, so no entity is ever expanded", () => {
    const parsed = parseGpx(
      `<?xml version="1.0"?><!DOCTYPE gpx [<!ENTITY x "y">]><gpx><trk/></gpx>`,
    );
    expect(parsed).toMatchObject({ ok: false, refusal: { code: "doctype" } });
  });
});
