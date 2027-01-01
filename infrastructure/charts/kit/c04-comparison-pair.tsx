import { CARD_TWO_COLUMNS } from "./card-steps";
import { ChartGroup } from "./chart-focus";
import { Hero, HeroSkeleton } from "./kit-parts";
import type { ComparisonPairProps } from "./types";

/**
 * C04: today on the left, its dot in the category colour and its number in
 * the text colour, the reference in grey on the right, as one group named
 * after both ("Today and Average").
 */
export const ComparisonPair = ({
  category,
  state = "default",
  today,
  reference,
  label,
  emphasizePrimary = false,
}: ComparisonPairProps) => (
  <ChartGroup
    label={label ?? (reference ? `${today.label} and ${reference.label}` : today.label)}
    className={
      emphasizePrimary
        ? "flex items-end justify-center gap-3"
        : `${CARD_TWO_COLUMNS} gap-4`
    }
    data-state={state}
  >
    {state === "loading" ? (
      <>
        <HeroSkeleton />
        <HeroSkeleton />
      </>
    ) : (
      <>
        <Hero
          pair
          hero={today}
          missing={state === "empty"}
          category={category}
          emphasized={emphasizePrimary && state !== "empty"}
        />
        {!reference ? null : emphasizePrimary ? (
          <div className="border-border shrink-0 border-s ps-3">
            <Hero
              pair
              hero={reference}
              category={category}
              reference
              dot={false}
              compact
            />
          </div>
        ) : (
          <Hero pair hero={reference} category={category} reference />
        )}
      </>
    )}
  </ChartGroup>
);
