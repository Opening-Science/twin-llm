import type { ComponentProps, ReactNode } from "react";

import { cn } from "@/infrastructure/ui";

/**
 * The kinds of data on Today and Health: a name, a colour and an icon each.
 * The colour marks the kind and never a verdict, and the name always stands
 * beside it, so nothing is told by colour alone.
 */

export type Area = "sleep" | "heart" | "activity" | "weight";

export const AREAS: readonly Area[] = ["sleep", "heart", "activity", "weight"];

export const AREA_NAME: Readonly<Record<Area, string>> = {
  sleep: "Sleep",
  heart: "Heart",
  activity: "Activity",
  weight: "Weight",
};

/** Whole class names, so Tailwind finds them. */
export const AREA_TEXT: Readonly<Record<Area, string>> = {
  sleep: "text-area-sleep",
  heart: "text-area-heart",
  activity: "text-area-activity",
  weight: "text-area-body",
};

/** One kind's newest reading, as a page shows it; the route hands these in. */
export type AreaReading = Readonly<{
  area: Area;
  text: string;
  short: string;
  measure: string;
  /** Sleep only: the source gives the time in bed, not the time asleep. */
  inBed?: boolean;
  /** Sleep only: known to be a night, not perhaps a nap. */
  night?: boolean;
  date: string;
  source: string;
  /** The days up to it, oldest first, for a tile's small line; null without one. */
  days?: readonly (number | null)[];
}>;

/** A chart card's short name for a heart rate says too little on a tile. */
const WHOLE_NAME: Readonly<Record<string, string>> = {
  "Heart: Resting": "Resting heart rate",
  "Heart: During sleep": "Heart rate during sleep",
};

/** Under the heart circle, where the whole name has no room: when it was measured. */
export const HEART_WORDS: Readonly<Record<string, string>> = {
  "Heart: Resting": "at rest",
  "Heart: During sleep": "during sleep",
};

/** "Time in bed" from "Sleep: Time in bed"; the tile already says "Sleep". */
export const measureWords = ({ measure, area }: AreaReading): string | null => {
  const words = WHOLE_NAME[measure] ?? measure.slice(measure.indexOf(": ") + 1).trim();
  return words === AREA_NAME[area] ? null : words;
};

const SHAPES: Readonly<Record<Area, ReactNode>> = {
  sleep: <path d="M16.5 12.2A7 7 0 0 1 7.8 3.5a7 7 0 1 0 8.7 8.7Z" />,
  heart: (
    <path d="M10 16.5S3.2 12.6 3.2 7.9A3.6 3.6 0 0 1 10 6.2a3.6 3.6 0 0 1 6.8 1.7c0 4.7-6.8 8.6-6.8 8.6Z" />
  ),
  activity: (
    <path d="M10.4 2.8c.5 3-3.9 4.6-3.9 8.9a4 4 0 0 0 7.9.6c.3-1.9-.7-3.1-1.3-4.3-.5.9-1 1.3-1.7 1.6.4-2.6 0-5.2-1-6.8Z" />
  ),
  weight: (
    <>
      <rect x="3" y="3" width="14" height="14" rx="3.5" />
      <path d="M6.6 8.2a5 5 0 0 1 6.8 0L11.6 10H8.4Z" />
    </>
  ),
};

export const AreaIcon = ({
  area,
  className,
  ...props
}: Readonly<{ area: Area } & Omit<ComponentProps<"svg">, "children">>) => (
  <svg
    viewBox="0 0 20 20"
    fill="currentColor"
    fillOpacity={0.22}
    stroke="currentColor"
    strokeWidth={1.6}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
    className={cn("size-5 shrink-0", className)}
    {...props}
  >
    {SHAPES[area]}
  </svg>
);
