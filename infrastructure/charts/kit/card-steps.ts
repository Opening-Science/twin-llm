/**
 * How a kit card follows its own width (docs/design-system.md, "Cards and
 * panels"). The card is the `card` container; these classes, used inside it,
 * step down at Tailwind's `@xs` (320 px) and `@lg` (512 px):
 *
 * | Card width   | Padding | Columns | Headline number |
 * | ------------ | ------- | ------- | --------------- |
 * | under 320 px | 12 px   | one     | Figure 24       |
 * | 320–512 px   | 16 px   | two     | Readout 36      |
 * | 512 px and up| 20 px   | two     | Hero 44         |
 *
 * Each step is written as "smaller than", so the same piece outside a kit
 * card (a Twin Recap story card, say) keeps its full size.
 */

/**
 * The padding and gaps of a card's content, inside the framed `article`.
 * `min-h-0` lets it shrink with a card of fixed height (Your Day's grid),
 * so a chart that fills the card can get shorter again.
 */
export const CARD_INNER =
  "card-inner flex min-h-0 flex-1 flex-col gap-3 p-card-wide @max-lg/card:p-card @max-xs/card:p-card-narrow";

/** A card's single headline number. */
export const CARD_HEADLINE = "text-hero @max-lg/card:text-4xl @max-xs/card:text-figure";

/** Two numbers side by side: one column in a narrow card. */
export const CARD_PAIR_NUMBER = "text-3xl @max-xs/card:text-figure";

/** Two short columns (a pair, a legend): one column in a narrow card. */
export const CARD_TWO_COLUMNS = "grid grid-cols-2 @max-xs/card:grid-cols-1";
