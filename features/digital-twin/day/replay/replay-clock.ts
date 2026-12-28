import { cn } from "@/infrastructure/ui";

/**
 * The replay clock's classes: mono Bold figures, five characters wide for one
 * day's time, free width for several days' date and time. Kept as separate
 * strings, because a space at the end of a template piece can be stripped by
 * the class sorter, which once fused "w-[5ch]" and "font-mono" into one word.
 */
export const replayClockClass = (multiDay: boolean, color: string): string =>
  cn(
    !multiDay && "w-[5ch]",
    "font-mono text-lg font-bold whitespace-nowrap tabular-nums",
    color,
  );
