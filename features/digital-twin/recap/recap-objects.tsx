"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";

/**
 * The globe on Where you moved (#1018), made in Blender for TwinLLM in the
 * brand's colours. Drawn with three.js once its card is on screen, over a
 * PNG still that shows while it loads, when motion is reduced, when WebGL
 * fails and when the GLB is not on this machine.
 */

const BASE = "/recap/objects";

/** The brand globe (#1018): its GLB lives on this machine only; its still is in git. */
export const RECAP_GLOBE = {
  glb: `${BASE}/globe_v2.glb`,
  still: `${BASE}/globe_v2.png`,
} as const;

const RecapGlobeScene = dynamic(
  () => import("./recap-globe-scene").then((mod) => mod.RecapGlobeScene),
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
  paused = false,
  speed = 1,
  onLanded,
  onStill,
}: Readonly<{
  live: boolean;
  reduced: boolean;
  label: string;
  arrival: string;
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
  const running = live && !reduced && !scene.failed;
  const still = useRef(onStill);
  useEffect(() => {
    still.current = onStill;
  }, [onStill]);
  useEffect(() => {
    if (live && !running) still.current?.();
  }, [live, running]);
  return (
    <>
      <div className="recap-globe-frame" role="img" aria-label={`${label}. ${arrival}`}>
        <Still src={files.still} hidden={running && scene.ready} />
        {running ? (
          <RecapGlobeScene
            src={files.glb}
            onFail={scene.onFail}
            onReady={scene.onReady}
            onDone={onDone}
            paused={paused}
            speed={speed}
          />
        ) : null}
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
