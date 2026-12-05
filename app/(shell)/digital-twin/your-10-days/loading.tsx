import {
  Consistency,
  CumulativeDay,
  Hypnogram,
  InsightCard,
  RangeBars,
  ScoreRing,
  StreakGrid,
} from "@/infrastructure/charts/kit";
import { YOUR_TEN_DAYS_COPY } from "@/features/digital-twin/twin-page-copy";
import { cn } from "@/infrastructure/ui";

/**
 * Skeleton of Your 10-Days in its final layout: the page header, the title
 * and date line, the range pill, then the board of kit cards, each in the
 * kit's own loading state, in the same grid as ten-days-board.tsx, so
 * nothing jumps on load.
 */

const COPY = YOUR_TEN_DAYS_COPY;

const Bar = ({ className }: Readonly<{ className: string }>) => (
  <div className={cn("bg-muted animate-pulse rounded", className)} />
);

const HERO = { label: "", value: "" } as const;

/** The Measured or Derived tag line under each card's chart. */
const TagLine = () => <Bar className="mt-1 h-[22px] w-48" />;

export default function YourTenDaysLoading() {
  return (
    <div className="page-wide" role="status" aria-busy="true">
      <span className="sr-only">Loading your nights</span>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <Bar className="h-[38px] w-[168px]" />
        <Bar className="h-[38px] w-[283px] max-w-full" />
      </div>
      <div className="page-stack mt-6 min-w-0" aria-hidden="true">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-col">
            <Bar className="h-8 w-36" />
            <Bar className="mt-1 h-4 w-36" />
          </div>
          <Bar className="mt-[13px] h-4 w-[88px]" />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Bar className="h-[38px] w-[287px] max-w-full rounded-full" />
          <Bar className="h-5 w-44" />
        </div>
        <div className="ten-days-board">
          <div className="ten-days-lead">
            <InsightCard
              category="sleep"
              state="loading"
              label={COPY.label.stages}
              sentence=""
            >
              <Hypnogram category="sleep" state="loading" />
              <TagLine />
              {/* On a phone the stages sentence runs to a second line. */}
              <div className="h-[23px] md:hidden" />
            </InsightCard>
          </div>
          <InsightCard
            category="sleep"
            state="loading"
            label={COPY.label.score}
            sentence=""
          >
            <ScoreRing
              category="sleep"
              state="loading"
              title={COPY.scoreTitle}
              band=""
              parts={[]}
            />
            <TagLine />
            <Bar className="mt-1 h-4 w-40" />
          </InsightCard>
          <InsightCard
            category="heart"
            state="loading"
            label={COPY.label.nights}
            sentence=""
          >
            <StreakGrid category="heart" state="loading" days={[]} today="" />
            <Bar className="mt-3 h-[44px] w-full" />
          </InsightCard>
          {[COPY.label.resting, COPY.label.hrv].map((label) => (
            <InsightCard
              key={label}
              category="heart"
              state="loading"
              label={label}
              sentence=""
            >
              <Consistency
                category="heart"
                state="loading"
                values={[]}
                target={null}
                reference={HERO}
                last={HERO}
              />
              <TagLine />
            </InsightCard>
          ))}
          <InsightCard
            category="heart"
            state="loading"
            label={COPY.label.heart}
            sentence=""
          >
            <RangeBars category="heart" state="loading" buckets={[]} />
            <TagLine />
          </InsightCard>
          <div className="ten-days-wide">
            <InsightCard
              category="steps"
              state="loading"
              label={COPY.label.steps}
              sentence=""
            >
              <CumulativeDay
                category="steps"
                state="loading"
                today={[]}
                average={[]}
                now={0}
              />
              <TagLine />
            </InsightCard>
          </div>
        </div>
      </div>
    </div>
  );
}
