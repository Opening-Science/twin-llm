/**
 * Column spans for Your Day's one grid of kit cards (#984), so the grid
 * reads with no holes whatever the picker leaves in it. Each cell asks for a
 * width; a cell that no longer fits on its row moves down, and the row it
 * leaves is closed by widening a card on it. The same goes for the last row.
 * The card widened is the latest on the row that `canWiden` allows (a card
 * with a curve, not one with a single reading), else the latest on the row.
 */
export const fillRows = (
  wants: readonly number[],
  columns: number,
  canWiden: (index: number) => boolean = () => true,
): number[] => {
  const spans = wants.map((want) => Math.min(Math.max(1, want), columns));
  const close = (rowStart: number, rowEnd: number, gap: number) => {
    const row = Array.from({ length: rowEnd - rowStart }, (_, i) => rowEnd - 1 - i);
    const pick = row.find(canWiden) ?? rowEnd - 1;
    spans[pick]! += gap;
  };
  let used = 0;
  let rowStart = 0;
  spans.forEach((span, index) => {
    if (used > 0 && used + span > columns) {
      close(rowStart, index, columns - used);
      used = 0;
      rowStart = index;
    }
    used += span;
    if (used === columns) {
      used = 0;
      rowStart = index + 1;
    }
  });
  if (used > 0) close(rowStart, spans.length, columns - used);
  return spans;
};
