import { cn } from "@/infrastructure/ui";

/**
 * Skeleton of Your Day in its final layout: the page header, the clock pill
 * with the date picker and Add biomarkers button, the atlas panel, the six
 * chart cards in the same grid and the Daily replay bar. Sizes and container
 * queries match your-day-layout.tsx, your-day-viewer.tsx and
 * your-day-replay.tsx, so nothing jumps on load.
 */

const Bar = ({ className }: Readonly<{ className: string }>) => (
  <div className={cn("bg-muted animate-pulse rounded", className)} />
);

/** On a phone each card is as tall as its content; side by side they stretch. */
const CARDS = [
  "h-[164px]",
  "h-[164px]",
  "h-[236px]",
  "h-[236px]",
  "h-[236px]",
  "h-[256px]",
];

export default function YourDayLoading() {
  return (
    <div className="page-extra-wide" role="status" aria-busy="true">
      <span className="sr-only">Loading your day</span>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <Bar className="h-[38px] w-[168px]" />
        <Bar className="h-[38px] w-[283px] max-w-full" />
      </div>
      <div className="@container/replay mt-6 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Bar className="h-10 w-[146px] rounded-xl" />
          <div className="ml-auto flex max-w-full min-w-0 items-center gap-2">
            <Bar className="h-[38px] w-60 min-w-0 shrink rounded-md" />
            <Bar className="h-[38px] w-[148px] shrink-0 rounded-md" />
          </div>
        </div>
        <div className="grid gap-4 @2xl/replay:grid-cols-[minmax(0,1fr)_minmax(0,3fr)]">
          <div className="surface min-w-0 p-2">
            <Bar className="min-h-98 rounded-xl sm:min-h-130" />
          </div>
          <div className="@container/charts flex min-w-0 flex-col">
            <div className="grid min-w-0 flex-1 gap-3 @lg/charts:grid-cols-2 @2xl/replay:auto-rows-[minmax(15.5rem,1fr)] @min-[48rem]/charts:grid-cols-3">
              {CARDS.map((height, index) => (
                <div
                  key={index}
                  className={cn(
                    "surface flex min-w-0 flex-col gap-3 p-4 @2xl/replay:h-auto",
                    height,
                  )}
                >
                  <div className="flex items-center justify-between gap-3 py-1">
                    <Bar className="h-5 w-28" />
                    <Bar className="h-4 w-20" />
                  </div>
                  <Bar className="min-h-0 flex-1 rounded-lg" />
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="surface flex h-[272px] flex-col gap-3 p-4 @2xl/replay:h-[200px] @2xl/replay:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Bar className="h-6 w-32" />
            <Bar className="h-8 w-56" />
          </div>
          <Bar className="h-8 rounded-sm" />
          <Bar className="min-h-0 flex-1 rounded-lg" />
        </div>
        <Bar className="h-16 @2xl/replay:h-8" />
      </div>
    </div>
  );
}
