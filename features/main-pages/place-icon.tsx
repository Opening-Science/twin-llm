import type { ReactNode } from "react";

import { cn } from "@/infrastructure/ui";

/** The icon at the start of a row on Health, in a square of its own tint. */
export type Place = "results" | "wearables" | "scans" | "genome" | "map";

const LOOK: Readonly<Record<Place, string>> = {
  results: "text-area-labs",
  wearables: "text-area-activity",
  scans: "text-area-body",
  // Genome and Health map are no kind of reading, so they take no area's colour.
  genome: "text-ring",
  map: "text-muted-foreground",
};

const SHAPES: Readonly<Record<Place, ReactNode>> = {
  results: <path d="M7.5 3h5M8.3 3v10.8a1.7 1.7 0 0 0 3.4 0V3M8.3 9.5h3.4" />,
  wearables: (
    <>
      <rect x="6" y="5.8" width="8" height="8.4" rx="2.4" />
      <path d="M7.6 5.8 8.2 3h3.6l.6 2.8M7.6 14.2l.6 2.8h3.6l.6-2.8" />
    </>
  ),
  scans: (
    <>
      <circle cx="10" cy="5" r="1.9" />
      <path d="M5.5 9h9M10 9v3.5M10 12.5 7.8 17M10 12.5l2.2 4.5" />
    </>
  ),
  genome: <path d="M6.5 3c0 7 7 7 7 14M13.5 3c0 7-7 7-7 14M7.5 5.5h5M7.5 14.5h5" />,
  map: (
    <>
      <circle cx="5" cy="6" r="1.9" />
      <circle cx="15" cy="5" r="1.9" />
      <circle cx="11" cy="15" r="1.9" />
      <path d="m6.8 5.8 6.3-.6M6 7.6l4 5.8M14.4 6.8l-2.7 6.4" />
    </>
  ),
};

export const PlaceIcon = ({ place }: Readonly<{ place: Place }>) => (
  <span
    aria-hidden="true"
    className={cn(
      "flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-current/12",
      LOOK[place],
    )}
  >
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      focusable="false"
      className="size-5"
    >
      {SHAPES[place]}
    </svg>
  </span>
);
