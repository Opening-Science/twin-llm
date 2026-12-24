"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import {
  addProtocol,
  Map as MapLibreMap,
  Marker,
  setWorkerUrl,
  type StyleSpecification,
} from "maplibre-gl";
import { Protocol } from "pmtiles";
import { useEffect, useRef } from "react";

import type { WalkRoute } from "./recap-route";

/**
 * Prototype: the walk over an offline street map, as a run tracker shows it.
 * The streets come from a city extract on this machine (data/maps, served by
 * /api/maps); no tile server or map API is asked, so the walk's area never
 * leaves the machine. Loaded only on this card, so MapLibre stays out of the
 * rest of the app.
 *
 * Map data © OpenStreetMap contributors (ODbL), credited in the corner.
 */

let protocolAdded = false;

/** A CSS colour as rgb(), which MapLibre reads (Tailwind gives lab()). */
const asRgb = (color: string): string => {
  const context = document.createElement("canvas").getContext("2d");
  if (context === null) return "#262626";
  context.fillStyle = color;
  context.fillRect(0, 0, 1, 1);
  const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
  return `rgb(${red}, ${green}, ${blue})`;
};

const FONT = ["Noto Sans Regular"];

const style = (
  origin: string,
  background: string,
  walk: GeoJSON.Feature,
): StyleSpecification => ({
  version: 8,
  glyphs: `${origin}/api/maps/fonts/{fontstack}/{range}.pbf`,
  sources: {
    city: {
      type: "vector",
      url: `pmtiles://${origin}/api/maps/zurich.pmtiles`,
      attribution:
        '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>',
    },
    walk: { type: "geojson", data: walk },
  },
  layers: [
    { id: "background", type: "background", paint: { "background-color": background } },
    {
      id: "park",
      type: "fill",
      source: "city",
      "source-layer": "landuse",
      filter: [
        "in",
        ["get", "kind"],
        [
          "literal",
          ["park", "forest", "wood", "grass", "garden", "cemetery", "golf_course"],
        ],
      ],
      paint: { "fill-color": "#26332b" },
    },
    {
      id: "water",
      type: "fill",
      source: "city",
      "source-layer": "water",
      paint: { "fill-color": "#1d3540" },
    },
    {
      id: "buildings",
      type: "fill",
      source: "city",
      "source-layer": "buildings",
      paint: { "fill-color": "#2c2c2e", "fill-opacity": 0.8 },
    },
    {
      id: "paths",
      type: "line",
      source: "city",
      "source-layer": "roads",
      filter: ["==", ["get", "kind"], "path"],
      // Footways the walk may take between streets: dashed, but clear enough
      // that the walk is seen to follow them.
      paint: {
        "line-color": "#5c5c60",
        "line-width": ["interpolate", ["linear"], ["zoom"], 13, 0.8, 16, 1.6],
        "line-dasharray": [2, 1.5],
      },
    },
    {
      id: "streets",
      type: "line",
      source: "city",
      "source-layer": "roads",
      filter: ["in", ["get", "kind"], ["literal", ["minor_road", "other"]]],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": "#454548",
        "line-width": ["interpolate", ["linear"], ["zoom"], 13, 0.8, 16, 3],
      },
    },
    {
      id: "main-roads",
      type: "line",
      source: "city",
      "source-layer": "roads",
      filter: ["in", ["get", "kind"], ["literal", ["major_road", "highway"]]],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": "#57575b",
        "line-width": ["interpolate", ["linear"], ["zoom"], 13, 1.4, 16, 5],
      },
    },
    {
      id: "street-names",
      type: "symbol",
      source: "city",
      "source-layer": "roads",
      filter: ["in", ["get", "kind"], ["literal", ["major_road", "minor_road"]]],
      layout: {
        "symbol-placement": "line",
        "text-field": ["get", "name"],
        "text-font": FONT,
        "text-size": 10,
      },
      paint: {
        "text-color": "#8a8a8f",
        "text-halo-color": background,
        "text-halo-width": 1.2,
      },
    },
    {
      id: "walk",
      type: "line",
      source: "walk",
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": "#f2ead8", "line-width": 3 },
    },
  ],
});

export const RecapStreetMap = ({
  route,
  shown,
}: Readonly<{ route: WalkRoute; shown: boolean }>) => {
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = frame.current;
    if (element === null || route.length === 0) return;
    if (!protocolAdded) {
      addProtocol("pmtiles", new Protocol().tile);
      setWorkerUrl(`${window.location.origin}/api/maps/lib/maplibre-gl-worker.mjs`);
      protocolAdded = true;
    }
    const card = element.closest(".recap-card");
    const background = card ? asRgb(getComputedStyle(card).backgroundColor) : "#262626";
    const line: GeoJSON.Feature = {
      type: "Feature",
      properties: {},
      geometry: {
        type: "LineString",
        coordinates: route.map((point) => [point.lon, point.lat]),
      },
    };
    const lons = route.map((point) => point.lon);
    const lats = route.map((point) => point.lat);
    const map = new MapLibreMap({
      container: element,
      style: style(window.location.origin, background, line),
      bounds: [
        [Math.min(...lons), Math.min(...lats)],
        [Math.max(...lons), Math.max(...lats)],
      ],
      fitBoundsOptions: { padding: 28 },
      interactive: false,
      attributionControl: { compact: false },
      fadeDuration: 0,
    });
    const start = route[0]!;
    const end = route.at(-1)!;
    const marker = (className: string) => {
      const dot = document.createElement("span");
      dot.className = className;
      return dot;
    };
    new Marker({ element: marker("recap-street-start") })
      .setLngLat([start.lon, start.lat])
      .addTo(map);
    new Marker({ element: marker("recap-street-end") })
      .setLngLat([end.lon, end.lat])
      .addTo(map);
    return () => map.remove();
  }, [route]);
  // MapLibre makes its own box relative, so it sits inside the positioned frame.
  return (
    <div className="recap-street-map" data-shown={shown || undefined}>
      <div ref={frame} className="size-full" />
    </div>
  );
};
