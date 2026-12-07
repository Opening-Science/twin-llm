import { RECAP_COPY } from "./recap-copy";
import { type ShareText } from "./recap-model";

/**
 * "Save this card" (#1018): the card's words drawn afresh on a 1080 × 1920
 * canvas in its stage colour, saved as a PNG. Drawn, not screenshotted, so
 * nothing else on the page (and no other data) can end up in the picture.
 */

export const SHARE_SIZE = { width: 1080, height: 1920 } as const;

/** Greedy word wrap: as many words per line as fit in `width`. */
export const wrapLines = (
  text: string,
  width: number,
  measure: (line: string) => number,
): string[] =>
  text
    .split(/\s+/)
    .filter(Boolean)
    .reduce<string[]>((lines, word) => {
      const last = lines.at(-1);
      if (last !== undefined && measure(`${last} ${word}`) <= width) {
        return [...lines.slice(0, -1), `${last} ${word}`];
      }
      return [...lines, word];
    }, []);

export const shareFileName = (title: string, period: string): string =>
  `twin-recap-${period}-${title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")}.png`;

type Paint = Readonly<{
  stage: string;
  accent: string;
  ink: string;
  soft: string;
  font: string;
  mono: string;
}>;

/** Draws on a canvas made at SHARE_SIZE. */
export const drawShareCard = (
  canvas: HTMLCanvasElement,
  text: ShareText,
  paint: Paint,
) => {
  const { width, height } = SHARE_SIZE;
  const context = canvas.getContext("2d");
  if (!context) return false;
  // Flat, like the site: the card colour, one accent, no gradient (docs/brand.md).
  context.fillStyle = paint.stage;
  context.fillRect(0, 0, width, height);

  const margin = 96;
  const column = width - margin * 2;
  context.textBaseline = "top";
  context.fillStyle = paint.accent;
  context.beginPath();
  context.arc(margin + 14, 202, 14, 0, Math.PI * 2);
  context.fill();
  context.font = `400 40px ${paint.mono}`;
  context.fillText(text.kicker.toUpperCase(), margin + 48, 180);

  context.fillStyle = paint.ink;
  const bigSize = text.big.length > 24 ? 112 : 150;
  context.font = `700 ${bigSize}px ${paint.mono}`;
  const big = wrapLines(text.big, column, (line) => context.measureText(line).width);
  big.forEach((line, i) => context.fillText(line, margin, 320 + i * bigSize * 1.08));

  context.fillStyle = paint.soft;
  context.font = `400 56px ${paint.font}`;
  wrapLines(text.line, column, (line) => context.measureText(line).width).forEach(
    (line, i) => context.fillText(line, margin, height - 520 + i * 72),
  );

  context.font = `400 36px ${paint.mono}`;
  context.fillText(RECAP_COPY.shareFooter, margin, height - 200);
  return true;
};

/** The colours and font of a card on screen, so the PNG matches it. */
export const paintOf = (element: HTMLElement): Paint => {
  const style = getComputedStyle(element);
  const read = (name: string, fallback: string) =>
    style.getPropertyValue(name).trim() || fallback;
  return {
    stage: style.backgroundColor || "#242424",
    accent: read("--recap-accent", "#f8f8f4"),
    ink: style.color || "#f8f8f4",
    soft: read("--muted-foreground", "#c0beb2"),
    font: style.fontFamily || "sans-serif",
    mono: `"ABCDiatypeSemiMono", ui-monospace, monospace`,
  };
};

const pngOf = async (element: HTMLElement, text: ShareText): Promise<Blob | null> => {
  const canvas = Object.assign(document.createElement("canvas"), SHARE_SIZE);
  if (!drawShareCard(canvas, text, paintOf(element))) return null;
  // A canvas PNG carries no EXIF and no camera data: nothing to strip.
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
};

/** The card as a PNG file, for the phone's own share sheet. */
export const shareCardFile = async (
  element: HTMLElement,
  text: ShareText,
  fileName: string,
): Promise<File | null> => {
  const blob = await pngOf(element, text);
  return blob ? new File([blob], fileName, { type: "image/png" }) : null;
};

export const saveShareCard = async (
  element: HTMLElement,
  text: ShareText,
  fileName: string,
): Promise<boolean> => {
  const blob = await pngOf(element, text);
  if (!blob) return false;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
};
