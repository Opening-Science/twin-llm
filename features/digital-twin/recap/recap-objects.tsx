"use client";

import dynamic from "next/dynamic";
import { useState } from "react";

/**
 * The objects that give a card its moment (#1018): a heart, a pair of
 * dumbbells, a globe. Each is a GLB made in Blender, drawn with three.js
 * once the card is on screen, over a PNG still that shows while it loads,
 * when motion is reduced and when WebGL is missing. Until an object's files
 * are in `public/recap/objects/`, its own drawn placeholder stands in.
 */

export type RecapObjectName = "heart" | "dumbbells" | "globe";

type Files = Readonly<{ glb: string | null; still: string | null }>;

/** Which files are in `public/recap/objects/`; null until Blender's delivery lands. */
export const RECAP_OBJECT_FILES: Readonly<Record<RecapObjectName, Files>> = {
  heart: { glb: null, still: null },
  dumbbells: { glb: null, still: null },
  globe: { glb: null, still: null },
};

const RecapObjectScene = dynamic(
  () => import("./recap-object-scene").then((mod) => mod.RecapObjectScene),
  { ssr: false },
);

const Placeholder = ({ name }: Readonly<{ name: RecapObjectName }>) => {
  if (name === "heart") {
    return (
      <svg viewBox="0 0 120 120" className="recap-object-glyph recap-beat">
        <defs>
          <radialGradient id="recap-heart" cx="38%" cy="32%" r="75%">
            <stop offset="0" stopColor="var(--recap-glow)" />
            <stop offset="1" stopColor="var(--chart-3)" />
          </radialGradient>
        </defs>
        <path
          d="M60 104 C24 80 10 60 10 40 C10 24 22 12 37 12 C47 12 55 18 60 27 C65 18 73 12 83 12 C98 12 110 24 110 40 C110 60 96 80 60 104 Z"
          fill="url(#recap-heart)"
        />
      </svg>
    );
  }
  if (name === "dumbbells") {
    return (
      <svg viewBox="0 0 160 120" className="recap-object-glyph recap-lift">
        <g fill="var(--chart-2)">
          <rect x="18" y="34" width="16" height="52" rx="5" />
          <rect x="36" y="42" width="12" height="36" rx="4" />
          <rect x="112" y="42" width="12" height="36" rx="4" />
          <rect x="126" y="34" width="16" height="52" rx="5" />
        </g>
        <rect x="48" y="55" width="64" height="10" rx="3" fill="var(--recap-glow)" />
      </svg>
    );
  }
  return null;
};

export const RecapObject = ({
  name,
  live,
  reduced,
  label,
}: Readonly<{
  name: RecapObjectName;
  /** The card is on screen: only then does three.js start. */
  live: boolean;
  reduced: boolean;
  label: string;
}>) => {
  const files = RECAP_OBJECT_FILES[name];
  const [failed, setFailed] = useState(false);
  const still = files.still;
  return (
    <div className="recap-object" role="img" aria-label={label}>
      {still ? (
        // A plain still under the scene; next/image adds nothing for a local PNG this size.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={still} alt="" className="recap-object-still" />
      ) : (
        <Placeholder name={name} />
      )}
      {files.glb && live && !reduced && !failed ? (
        <RecapObjectScene src={files.glb} onFail={() => setFailed(true)} />
      ) : null}
    </div>
  );
};
