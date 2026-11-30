/**
 * Column spans for Your Day's one grid of kit cards (#984), so the grid
 * reads with no holes whatever the picker leaves in it. Each cell asks for a
 * width; a cell that no longer fits on its row moves down and the one before
 * it stretches to close the row, and the last cell stretches to close its own.
 */
export const fillRows = (wants: readonly number[], columns: number): number[] => {
  const spans = wants.map((want) => Math.min(Math.max(1, want), columns));
  let used = 0;
  spans.forEach((span, index) => {
    if (used > 0 && used + span > columns) {
      spans[index - 1]! += columns - used;
      used = 0;
    }
    used = (used + span) % columns;
  });
  if (used > 0 && spans.length > 0) spans[spans.length - 1]! += columns - used;
  return spans;
};
