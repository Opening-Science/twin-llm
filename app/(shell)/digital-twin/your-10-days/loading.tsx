import { cn } from "@/infrastructure/ui";

/**
 * Skeleton of Your 10-Days in its final layout: the page header, the title
 * and date line, the range control, the row of ten nights, the chart card
 * with its measured line and the night card
 * with its values and day strip. Sizes match ten-days-view.tsx, the chart's
 * 960 × 262 drawing and the strip's 960 × 150 drawing, so nothing jumps on
 * load.
 */

const Bar = ({ className }: Readonly<{ className: string }>) => (
  <div className={cn("bg-muted animate-pulse rounded", className)} />
);

/** A drawing that keeps its shape and scrolls sideways below its least width. */
const Drawing = ({ className }: Readonly<{ className: string }>) => (
  <div className="overflow-hidden">
    <Bar className={cn("w-full rounded-lg", className)} />
  </div>
);

const NIGHTS = Array.from({ length: 10 }, (_, index) => index);

/** The night card's values: two have a note under them. */
const LINES = [
  "h-[55px]",
  "h-[39px]",
  "h-[55px]",
  "h-[39px]",
  "h-[39px]",
  "h-[39px]",
  "h-[39px]",
];

export default function YourTenDaysLoading() {
  return (
    <div className="page-wide" role="status" aria-busy="true">
      <span className="sr-only">Loading your ten days</span>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <Bar className="h-[38px] w-[168px]" />
        <Bar className="h-[38px] w-[283px] max-w-full" />
      </div>
      <div className="page-stack mt-6 min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-col">
            <Bar className="h-8 w-36" />
            <Bar className="mt-1 h-4 w-36" />
          </div>
          <Bar className="mt-[13px] h-4 w-[88px]" />
        </div>
        <Bar className="h-[38px] w-[287px] max-w-full rounded-full" />
        <div className="ten-days-row">
          {NIGHTS.map((night) => (
            <div key={night} className="ten-days-day">
              <Bar className="h-4 w-12" />
              <Bar className="h-5 w-14" />
            </div>
          ))}
        </div>
        <div className="ten-days-grid">
          <div className="surface flex flex-col gap-3 px-5 py-5">
            <div className="flex flex-col gap-1">
              <Bar className="h-5 w-56" />
              <Bar className="h-4 w-44" />
              <Bar className="h-12 max-w-xl md:h-4" />
            </div>
            <Drawing className="aspect-[960/262] min-w-[44rem]" />
          </div>
          <div className="surface flex flex-col gap-4 px-5 py-5">
            <div className="flex items-center justify-between gap-2">
              <Bar className="h-6 w-48" />
              <Bar className="h-5 w-24 rounded-full" />
            </div>
            <Bar className="-mt-2 h-5 w-48" />
            <Bar className="h-20 max-w-2xl md:h-10" />
            <div className="ten-days-lines">
              {LINES.map((height, index) => (
                <Bar key={index} className={cn(height, "lg:h-[55px]")} />
              ))}
              <Bar className="col-span-full h-24 sm:h-[39px]" />
            </div>
            <div className="flex flex-col gap-2">
              <Bar className="h-5 w-32" />
              <Drawing className="aspect-[960/150] min-w-[40rem]" />
            </div>
            <Bar className="h-12 max-w-xl md:h-4" />
            <Bar className="h-4 w-40" />
          </div>
        </div>
        <Bar className="h-8 max-w-2xl md:h-4" />
      </div>
    </div>
  );
}
