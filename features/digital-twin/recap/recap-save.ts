import { RECAP_COPY } from "./recap-copy";
import { type ShareText } from "./recap-model";
import { fitRoute, type WalkRoute } from "./recap-route";
import {
  type ChartPaint,
  chartHeight,
  chartPaintOf,
  drawShareChart,
  type ShareChart,
} from "./recap-share-chart";

/**
 * "Save this card" (#1018): the card's words drawn afresh on a 1080 × 1920
 * canvas in its stage colour, saved as a PNG. Drawn, not screenshotted, so
 * nothing else on the page (and no other data) can end up in the picture.
 */

export const SHARE_SIZE = { width: 1080, height: 1920 } as const;

/** The site's two typefaces (docs/brand.md), named outright so a canvas never falls back. */
export const BRAND_FONTS = {
  sans: `"Selecta", ui-sans-serif, system-ui, sans-serif`,
  mono: `"ABCDiatypeSemiMono", ui-monospace, monospace`,
} as const;

/** Every face and weight a saved card draws with; loaded before drawing. */
export const BRAND_FONT_LOADS = [
  `400 56px ${BRAND_FONTS.sans}`,
  `700 104px ${BRAND_FONTS.sans}`,
  `400 36px ${BRAND_FONTS.mono}`,
  `700 68px ${BRAND_FONTS.mono}`,
] as const;

/** A canvas draws only fonts already loaded; web fonts load lazily, so ask first. */
const brandFontsReady = async (): Promise<void> => {
  if (typeof document === "undefined" || !("fonts" in document)) return;
  await Promise.all(
    BRAND_FONT_LOADS.map((font) => document.fonts.load(font).catch(() => [])),
  );
};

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

/**
 * The size of a saved card's big words: the largest, from `start` down,
 * that keeps them on one line, so "7 hr 24 min" never breaks. Words too
 * long for one line even at `floor` wrap at that size.
 */
export const bigSizeOf = (
  text: string,
  width: number,
  measureAt: (line: string, size: number) => number,
  start = 150,
  floor = 88,
): number => {
  for (let size = start; size > floor; size -= 2) {
    if (measureAt(text, size) <= width) return size;
  }
  return floor;
};

/**
 * The footer's lines on a saved card: one when it fits inside the margins,
 * else split at its last " · " ("TwinLLM · Synthetic demo data" over "not
 * clinical advice"), and only then word-wrapped.
 */
export const footerLines = (
  text: string,
  width: number,
  measure: (line: string) => number,
): string[] => {
  if (measure(text) <= width) return [text];
  const dot = text.lastIndexOf(" · ");
  if (dot > 0) {
    const parts = [text.slice(0, dot), text.slice(dot + 3)];
    if (parts.every((part) => measure(part) <= width)) return parts;
  }
  return wrapLines(text, width, measure);
};

/**
 * The detail's lines on a saved card: one when it fits, else split at its
 * first " · " ("Latest walk: 6.2 km" over "1 h 12 min"), and only then
 * word-wrapped.
 */
export const detailLines = (
  text: string,
  width: number,
  measure: (line: string) => number,
): string[] => {
  if (measure(text) <= width) return [text];
  const dot = text.indexOf(" · ");
  if (dot > 0) {
    const parts = [text.slice(0, dot), text.slice(dot + 3)];
    if (parts.every((part) => measure(part) <= width)) return parts;
  }
  return wrapLines(text, width, measure);
};

/**
 * The note under a saved picture ("Start and end left out"): its size, its
 * gap below the picture, and the room the picture gives up for it.
 */
const PICTURE_NOTE = { size: 32, gap: 8, room: 56 } as const;

/** The detail's size and line height on a saved card, and its gap below the sentence. */
const DETAIL = { size: 48, line: 64, gap: 32 } as const;

/**
 * The big words' lines on a saved card: one when they fit, else split at
 * their " · " ("7 hr 21 min" over "9,726", no dot left at a line's end),
 * and only then word-wrapped.
 */
export const bigLines = (
  text: string,
  width: number,
  measure: (line: string) => number,
): string[] => {
  if (measure(text) <= width) return [text];
  const parts = text.split(" · ");
  if (parts.length > 1 && parts.every((part) => measure(part) <= width)) return parts;
  return wrapLines(text, width, measure);
};

/** Where a saved chart must stop above the footer, and the least height worth drawing. */
const CHART_FOOT = 300;
const CHART_MIN = 220;
/** Where the big words start at the highest, and the gap between the sentence and the chart. */
const WORDS_TOP = 320;
const CHART_GAP = 64;

/**
 * Where a block of `block` px starts so it sits centred between `from` and
 * `to`, never above `from`: no card keeps an empty half under its words.
 */
export const centredTop = (block: number, from: number, to: number): number =>
  from + Math.max(0, (to - from - block) / 2);

/** Gap between the big words and the line under them, as on the card on screen. */
export const LINE_GAP = 72;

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
/** Where the twin sits on a saved card: below the big words, above the line. */
export const TWIN_BOX = { top: 640, bottom: 1340 } as const;

type Sized = Readonly<{ width: number; height: number }>;

/** The twin's frame scaled to fit the box, centred; never stretched. */
export const twinPlacement = (
  image: Sized,
  canvasWidth: number,
  top: number = TWIN_BOX.top,
  bottom: number = TWIN_BOX.bottom,
): Readonly<{ x: number; y: number; width: number; height: number }> => {
  const room = Math.max(0, bottom - top);
  const scale = Math.min(room / image.height, (canvasWidth * 0.8) / image.width);
  const width = image.width * scale;
  const height = image.height * scale;
  return {
    x: (canvasWidth - width) / 2,
    y: top + (room - height) / 2,
    width,
    height,
  };
};

export const drawShareCard = (
  canvas: HTMLCanvasElement,
  text: ShareText,
  paint: Paint,
  twin: (CanvasImageSource & Sized) | null = null,
  /** The card's own chart, drawn under its words; never with a picture. */
  chart: Readonly<{ chart: ShareChart; paint: ChartPaint }> | null = null,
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

  // Measure first: the big words, the sentence and the chart, so the block can be centred.
  const bigSize = bigSizeOf(text.big, column, (line, size) => {
    context.font = `700 ${size}px ${paint.mono}`;
    return context.measureText(line).width;
  });
  context.font = `700 ${bigSize}px ${paint.mono}`;
  const big = bigLines(text.big, column, (line) => context.measureText(line).width);
  const bigHeight = big.length * bigSize * 1.08;
  context.font = `400 56px ${paint.font}`;
  const lines = wrapLines(text.line, column, (line) => context.measureText(line).width);
  context.font = `400 ${DETAIL.size}px ${paint.mono}`;
  const details = text.detail
    ? detailLines(text.detail, column, (line) => context.measureText(line).width)
    : [];
  const detailHeight = details.length ? DETAIL.gap + details.length * DETAIL.line : 0;
  const linesHeight = lines.length * 72 + detailHeight;
  const wordsHeight = bigHeight + LINE_GAP + linesHeight;
  const room = height - CHART_FOOT - WORDS_TOP;
  const wanted = chart && !twin ? chartHeight(chart.chart, column) : 0;
  const tall = Math.min(wanted, room - wordsHeight - CHART_GAP);
  const drawn = chart && !twin && tall >= CHART_MIN ? tall : 0;
  // With a picture the layout stays as it was; else the words (and chart) sit centred, with no hole.
  const top = twin
    ? WORDS_TOP
    : centredTop(
        wordsHeight + (drawn ? CHART_GAP + drawn : 0),
        WORDS_TOP,
        height - CHART_FOOT,
      );

  context.fillStyle = paint.ink;
  context.font = `700 ${bigSize}px ${paint.mono}`;
  big.forEach((line, i) => context.fillText(line, margin, top + i * bigSize * 1.08));
  const bigEnd = top + bigHeight;

  if (twin) {
    // A picture with a note keeps the foot of its box for the note, right under it.
    const note = text.pictureNote ? PICTURE_NOTE : null;
    const place = twinPlacement(
      twin,
      width,
      Math.max(TWIN_BOX.top, bigEnd + 48),
      TWIN_BOX.bottom - (note ? note.room : 0),
    );
    context.drawImage(twin, place.x, place.y, place.width, place.height);
    if (note && text.pictureNote) {
      context.fillStyle = paint.soft;
      context.font = `400 ${note.size}px ${paint.mono}`;
      context.textAlign = "center";
      context.fillText(text.pictureNote, width / 2, place.y + place.height + note.gap);
      context.textAlign = "left";
    }
  }

  // Under the twin when there is one; else straight under the big words.
  const lineTop = twin ? height - 520 : bigEnd + LINE_GAP;
  context.fillStyle = paint.soft;
  context.font = `400 56px ${paint.font}`;
  lines.forEach((line, i) => context.fillText(line, margin, lineTop + i * 72));
  context.font = `400 ${DETAIL.size}px ${paint.mono}`;
  details.forEach((line, i) =>
    context.fillText(
      line,
      margin,
      lineTop + lines.length * 72 + DETAIL.gap + i * DETAIL.line,
    ),
  );

  // The chart the card shows on screen, under its sentence, clear of the footer.
  if (chart && drawn) {
    drawShareChart(
      canvas,
      chart.chart,
      { x: margin, y: lineTop + linesHeight + CHART_GAP, width: column, height: drawn },
      chart.paint,
    );
    context.textBaseline = "top";
  }

  context.font = `400 36px ${paint.mono}`;
  footerLines(
    text.footer ?? RECAP_COPY.shareFooter,
    column,
    (line) => context.measureText(line).width,
  ).forEach((line, i) => context.fillText(line, margin, height - 200 + i * 48));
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
    font: BRAND_FONTS.sans,
    mono: BRAND_FONTS.mono,
  };
};

/** A saved chart's colours, from the card's own custom properties, so the PNG matches the screen. */
const chartPaintFor = (element: HTMLElement, paint: Paint): ChartPaint => {
  const style = getComputedStyle(element);
  return chartPaintOf(
    (name, fallback) => style.getPropertyValue(name).trim() || fallback,
    {
      ink: paint.ink,
      soft: paint.soft,
      font: paint.font,
      mono: paint.mono,
      accent: paint.accent,
    },
  );
};

const imageOf = (url: string | null): Promise<HTMLImageElement | null> =>
  url === null
    ? Promise.resolve(null)
    : new Promise((resolve) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => resolve(null);
        image.src = url;
      });

/** The smallest box around the twin's visible pixels, so empty frame never shrinks it. */
export const opaqueBounds = (
  alpha: Readonly<{ width: number; height: number; data: ArrayLike<number> }>,
): Readonly<{ x: number; y: number; width: number; height: number }> | null => {
  let [left, top, right, bottom] = [alpha.width, alpha.height, -1, -1];
  for (let y = 0; y < alpha.height; y += 1) {
    for (let x = 0; x < alpha.width; x += 1) {
      if ((alpha.data[(y * alpha.width + x) * 4 + 3] ?? 0) > 8) {
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
  }
  return right < 0
    ? null
    : { x: left, y: top, width: right - left + 1, height: bottom - top + 1 };
};

const trimmed = (image: HTMLImageElement): HTMLCanvasElement | HTMLImageElement => {
  const scratch = Object.assign(document.createElement("canvas"), {
    width: image.width,
    height: image.height,
  });
  const context = scratch.getContext("2d");
  if (!context) return image;
  context.drawImage(image, 0, 0);
  const box = opaqueBounds(context.getImageData(0, 0, image.width, image.height));
  if (!box) return image;
  const out = Object.assign(document.createElement("canvas"), {
    width: box.width,
    height: box.height,
  });
  out
    .getContext("2d")
    ?.drawImage(
      scratch,
      box.x,
      box.y,
      box.width,
      box.height,
      0,
      0,
      box.width,
      box.height,
    );
  return out;
};

const pngOf = async (
  element: HTMLElement,
  text: ShareText,
  twinUrl: string | null,
  chart: ShareChart | null,
): Promise<Blob | null> => {
  await brandFontsReady();
  const canvas = Object.assign(document.createElement("canvas"), SHARE_SIZE);
  const image = await imageOf(twinUrl);
  const twin = image ? trimmed(image) : null;
  const paint = paintOf(element);
  const drawn = chart ? { chart, paint: chartPaintFor(element, paint) } : null;
  if (!drawShareCard(canvas, text, paint, twin, drawn)) return null;
  // A canvas PNG carries no EXIF and no camera data: nothing to strip.
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
};

/** The card as a PNG file, for the phone's own share sheet. */
export const shareCardFile = async (
  element: HTMLElement,
  text: ShareText,
  fileName: string,
  twinUrl: string | null = null,
  chart: ShareChart | null = null,
): Promise<File | null> => {
  const blob = await pngOf(element, text, twinUrl, chart);
  return blob ? new File([blob], fileName, { type: "image/png" }) : null;
};

export const saveShareCard = async (
  element: HTMLElement,
  text: ShareText,
  fileName: string,
  twinUrl: string | null = null,
  chart: ShareChart | null = null,
): Promise<boolean> => {
  const blob = await pngOf(element, text, twinUrl, chart);
  if (!blob) return false;
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
};

/** The closing card's saved poster (#1018): calm, centred, on brand. */
export type Poster = Readonly<{
  kicker: string;
  title: string;
  stats: readonly Readonly<{ label: string; value: string; color: string }>[];
  /** The small print at the foot; personal data when not given. */
  footer?: string;
  /** The credit for the organs or the body the picture shows; none without a picture. */
  credit?: string;
}>;

/** Where the poster's twin stands: about half the height, centred. */
export const POSTER_TWIN = { top: 420, bottom: 1380 } as const;

export const drawPoster = (
  canvas: HTMLCanvasElement,
  poster: Poster,
  paint: Paint & Readonly<{ ground: string }>,
  twin: (CanvasImageSource & Readonly<{ width: number; height: number }>) | null,
) => {
  const { width, height } = SHARE_SIZE;
  const context = canvas.getContext("2d");
  if (!context) return false;
  context.fillStyle = paint.stage;
  context.fillRect(0, 0, width, height);
  context.textBaseline = "alphabetic";

  const margin = 96;
  context.fillStyle = paint.soft;
  context.beginPath();
  context.arc(margin + 12, 150, 12, 0, Math.PI * 2);
  context.fill();
  context.font = `400 36px ${paint.mono}`;
  context.fillText(poster.kicker.toUpperCase(), margin + 40, 163);

  context.fillStyle = paint.ink;
  context.textAlign = "center";
  context.font = `700 104px ${paint.font}`;
  context.fillText(poster.title, width / 2, 320);

  if (twin) {
    const room = POSTER_TWIN.bottom - POSTER_TWIN.top;
    const scale = Math.min(room / twin.height, (width * 0.7) / twin.width);
    const w = twin.width * scale;
    const h = twin.height * scale;
    context.drawImage(twin, (width - w) / 2, POSTER_TWIN.top + (room - h) / 2, w, h);
  }

  const gap = 24;
  const tiles = poster.stats.slice(0, 3);
  const tileWidth =
    (width - margin * 2 - gap * (tiles.length - 1)) / Math.max(1, tiles.length);
  tiles.forEach((stat, i) => {
    const x = margin + i * (tileWidth + gap);
    const y = 1460;
    context.fillStyle = paint.ground;
    context.beginPath();
    context.roundRect(x, y, tileWidth, 210, 28);
    context.fill();
    context.textAlign = "left";
    context.fillStyle = paint.soft;
    // The label shrinks to stay inside its tile ("Nights over 7 h" ran into the next one).
    const labelSize = bigSizeOf(
      stat.label,
      tileWidth - 56,
      (line, size) => {
        context.font = `400 ${size}px ${paint.mono}`;
        return context.measureText(line).width;
      },
      30,
      20,
    );
    context.font = `400 ${labelSize}px ${paint.mono}`;
    context.fillText(stat.label, x + 28, y + 62);
    context.fillStyle = stat.color;
    context.font = `700 68px ${paint.mono}`;
    context.fillText(stat.value, x + 28, y + 160);
  });

  context.textAlign = "center";
  context.fillStyle = paint.soft;
  if (poster.credit !== undefined) {
    context.font = `400 20px ${paint.mono}`;
    wrapLines(
      poster.credit,
      width - margin * 2,
      (line) => context.measureText(line).width,
    ).forEach((line, i) => context.fillText(line, width / 2, 1716 + i * 28));
  }
  context.font = `400 32px ${paint.mono}`;
  footerLines(
    poster.footer ?? RECAP_COPY.shareFooter,
    width - margin * 2,
    (line) => context.measureText(line).width,
  ).forEach((line, i) => context.fillText(line, width / 2, 1820 + i * 44));
  return true;
};

const posterPng = async (
  element: HTMLElement,
  poster: Poster,
  twinUrl: string | null,
): Promise<Blob | null> => {
  await brandFontsReady();
  const canvas = Object.assign(document.createElement("canvas"), SHARE_SIZE);
  const image = await imageOf(twinUrl);
  const twin = image ? trimmed(image) : null;
  const ground =
    getComputedStyle(element).getPropertyValue("--background").trim() || "#1d1d1d";
  if (!drawPoster(canvas, poster, { ...paintOf(element), ground }, twin)) return null;
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
};

const download = (blob: Blob, fileName: string) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const savePoster = async (
  element: HTMLElement,
  poster: Poster,
  fileName: string,
  twinUrl: string | null,
): Promise<boolean> => {
  const blob = await posterPng(element, poster, twinUrl);
  if (!blob) return false;
  download(blob, fileName);
  return true;
};

export const posterFile = async (
  element: HTMLElement,
  poster: Poster,
  fileName: string,
  twinUrl: string | null,
): Promise<File | null> => {
  const blob = await posterPng(element, poster, twinUrl);
  return blob ? new File([blob], fileName, { type: "image/png" }) : null;
};

/**
 * The walk for a saved or shared card, drawn flat in `colour` on a clear
 * canvas, as a data URL the card draws like the twin. Takes only a route
 * that has been through `shareRoute`, so its ends are already cut.
 */
export const routeImageUrl = (route: WalkRoute, colour: string): string | null => {
  const size = 900;
  const canvas = Object.assign(document.createElement("canvas"), {
    width: size,
    height: size,
  });
  const context = canvas.getContext("2d");
  const points = fitRoute(route, size, size, 40).points;
  if (!context || route.length < 2 || points.length < 2) return null;
  context.strokeStyle = colour;
  context.lineWidth = 6;
  context.lineCap = "round";
  context.lineJoin = "round";
  context.beginPath();
  points.forEach(({ x, y }, index) =>
    index === 0 ? context.moveTo(x, y) : context.lineTo(x, y),
  );
  // No start or end dot: the cut ends are not where the walk began or ended.
  context.stroke();
  return canvas.toDataURL("image/png");
};
