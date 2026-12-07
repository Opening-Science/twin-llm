"use client";

import dynamic from "next/dynamic";
import { useCallback, useState } from "react";

import { type ObjectMotion } from "./recap-motion";

/**
 * The objects that give a card its moment (#1018): a heart, a pair of
 * dumbbells, a globe, all made in Blender for TwinLLM. Each GLB is drawn
 * with three.js once its card is on screen, over a PNG still that shows
 * while it loads, when motion is reduced and when WebGL fails.
 */

export type RecapObjectName = "heart" | "dumbbells";

const BASE = "/recap/objects";

export const RECAP_OBJECT_FILES = {
  heart: { glb: `${BASE}/heart.glb`, still: `${BASE}/heart.png` },
  dumbbells: { glb: `${BASE}/dumbbells.glb`, still: `${BASE}/dumbbells.png` },
  globe: {
    glb: `${BASE}/globe_v2.glb`,
    still: `${BASE}/globe_v2.png`,
  },
} as const;

const RecapObjectScene = dynamic(
  () => import("./recap-object-scene").then((mod) => mod.RecapObjectScene),
  { ssr: false },
);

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

export const RecapObject = ({
  name,
  motion,
  live,
  reduced,
  label,
  size = "medium",
}: Readonly<{
  name: RecapObjectName;
  size?: "medium" | "large";
  motion: ObjectMotion;
  /** The card is on screen: only then does three.js start. */
  live: boolean;
  reduced: boolean;
  label: string;
}>) => {
  const files = RECAP_OBJECT_FILES[name];
  const scene = useScene();
  const running = live && !reduced && !scene.failed;
  return (
    <div className="recap-object" data-size={size} role="img" aria-label={label}>
      <Still src={files.still} hidden={running && scene.ready} />
      {running ? (
        <RecapObjectScene
          src={files.glb}
          motion={motion}
          onFail={scene.onFail}
          onReady={scene.onReady}
        />
      ) : null}
    </div>
  );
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
}: Readonly<{ live: boolean; reduced: boolean; label: string; arrival: string }>) => {
  const files = RECAP_OBJECT_FILES.globe;
  const scene = useScene();
  const [arrived, setArrived] = useState(false);
  const onDone = useCallback(() => setArrived(true), []);
  const running = live && !reduced && !scene.failed;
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
