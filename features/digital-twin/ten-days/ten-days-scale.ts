/**
 * A linear y scale for one chart strip: the values' range, padded a little,
 * mapped from `bottom` (lowest) to `top` (highest). With no values, or one
 * value, the range is widened so a point still sits in the middle.
 */
export const stripScale = (
  values: readonly number[],
  top: number,
  bottom: number,
): ((value: number) => number) => {
  const low = values.length > 0 ? Math.min(...values) : 0;
  const high = values.length > 0 ? Math.max(...values) : 1;
  const pad = Math.max(1, (high - low) * 0.1);
  const min = low - pad;
  const max = high + pad;
  return (value) => bottom - ((value - min) / (max - min)) * (bottom - top);
};
