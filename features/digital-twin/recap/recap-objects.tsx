"use client";

import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { fitRoute, routeCentre, svgPoints, type WalkRoute } from "./recap-route";

/**
 * The globe on Where you moved (#1018), made in Blender for TwinLLM in the
 * brand's colours. Drawn with three.js once its card is on screen, over a
 * PNG still that shows while it loads, when WebGL fails and when the GLB is
 * not on this machine. Once the flight lands, the globe fades into the walk
 * drawn flat; with reduced motion the flat walk shows at once.
 */

const BASE = "/recap/objects";

/** The brand globe (#1018): its GLB lives on this machine only; its still is in git. */
export const RECAP_GLOBE = {
  glb: `${BASE}/globe_v3.glb`,
  still: `${BASE}/globe_v3.png`,
} as const;

const RecapGlobeScene = dynamic(
  () => import("./recap-globe-scene").then((mod) => mod.RecapGlobeScene),
  { ssr: false },
);

/** Prototype: the walk over an offline street map, loaded only with ?map=1. */
const RecapStreetMap = dynamic(
  () => import("./recap-street-map").then((mod) => mod.RecapStreetMap),
  { ssr: false },
);

/** The still, faded out once the live scene has drawn its first frame. */
const Still = ({ src, hidden }: Readonly<{ src: string; hidden: boolean }>) => (
  // A local PNG under a canvas; next/image would add a wrapper and nothing else.
  // eslint-disable-next-line @next/next/no-img-element
  <img
    src={src}
    alt=""
    className="recap-object-still"
    data-hidden={hidden || undefined}
  />
);

/** The flat route view's box; the SVG scales it to the frame. */
const ROUTE_BOX = { width: 320, height: 320, pad: 28 } as const;

// Ring and dot centres are rounded like the line's points (svgPoints), so the
// server's and the browser's floating point never disagree at hydration.

/**
 * The walk drawn flat, as a run tracker draws it: local Web Mercator, north
 * up, a cream line with rounded ends, a ring at the start and a dot at the
 * end. No map tiles and nothing fetched: the points are all it has.
 */
export const RecapRoute = ({
  route,
  shown,
}: Readonly<{ route: WalkRoute; shown: boolean }>) => {
  const fitted = useMemo(
    () => fitRoute(route, ROUTE_BOX.width, ROUTE_BOX.height, ROUTE_BOX.pad),
    [route],
  );
  const start = fitted.points[0];
  const end = fitted.points.at(-1);
  return (
    <svg
      className="recap-route"
      data-shown={shown || undefined}
      viewBox={`0 0 ${ROUTE_BOX.width} ${ROUTE_BOX.height}`}
      aria-hidden="true"
    >
      <polyline
        points={svgPoints(fitted)}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      {/* Rounded like the line: server and browser trig can differ in the last digits. */}
      {start ? (
        <circle
          cx={start.x.toFixed(1)}
          cy={start.y.toFixed(1)}
          r={7}
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
        />
      ) : null}
      {end ? (
        <circle cx={end.x.toFixed(1)} cy={end.y.toFixed(1)} r={4} fill="currentColor" />
      ) : null}
    </svg>
  );
};

const useScene = () => {
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const onFail = useCallback(() => setFailed(true), []);
  const onReady = useCallback(() => setReady(true), []);
  return { failed, ready, onFail, onReady };
};

/**
 * The globe card's picture: the whole globe, then down to the walk. The
 * distance line lands when the flight ends, or at once with reduced motion.
 */
export const RecapGlobe = ({
  live,
  reduced,
  label,
  arrival,
  route,
  paused = false,
  speed = 1,
  onLanded,
  onStill,
}: Readonly<{
  live: boolean;
  reduced: boolean;
  label: string;
  arrival: string;
  /** The walk's points, from the data; with none, the still and the words alone. */
  route: WalkRoute | null;
  /** Holds the flight where it is while the story is held. */
  paused?: boolean;
  /** Told once when the flight lands, so the story moves on after it. */
  onLanded?: () => void;
  /** Playback speed: the flight runs at the story's pace. */
  speed?: number;
  /** Told when only the still can show, so the story does not wait for a flight. */
  onStill?: () => void;
}>) => {
  const files = RECAP_GLOBE;
  // Null outside the app router (the card tests): no street map there.
  const params = useSearchParams() as ReturnType<typeof useSearchParams> | null;
  const streetMap = params?.get("map") === "1";
  const scene = useScene();
  const [arrived, setArrived] = useState(false);
  const landed = useRef(onLanded);
  useEffect(() => {
    landed.current = onLanded;
  }, [onLanded]);
  const onDone = useCallback(() => {
    setArrived(true);
    landed.current?.();
  }, []);
  const centre = useMemo(() => (route === null ? null : routeCentre(route)), [route]);
  const running = live && !reduced && !scene.failed && centre !== null;
  const still = useRef(onStill);
  useEffect(() => {
    still.current = onStill;
  }, [onStill]);
  useEffect(() => {
    if (live && !running) still.current?.();
  }, [live, running]);
  // The flat walk: once the flight lands, or at once when there is no flight.
  const flat = !running || arrived;
  return (
    <>
      <div className="recap-globe-frame" role="img" aria-label={`${label}. ${arrival}`}>
        <div
          className="recap-globe-layer"
          data-hidden={(route !== null && flat) || undefined}
        >
          <Still src={files.still} hidden={running && scene.ready} />
          {running && centre !== null ? (
            <RecapGlobeScene
              src={files.glb}
              centre={centre}
              onFail={scene.onFail}
              onReady={scene.onReady}
              onDone={onDone}
              paused={paused}
              speed={speed}
            />
          ) : null}
        </div>
        {route === null ? null : streetMap ? (
          <RecapStreetMap route={route} shown={flat} />
        ) : (
          <RecapRoute route={route} shown={flat} />
        )}
      </div>
      <p
        className="recap-arrival"
        data-shown={!running || arrived || undefined}
        aria-hidden="true"
      >
        {arrival}
      </p>
    </>
  );
};
