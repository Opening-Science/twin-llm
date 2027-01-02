import { describe, expect, test } from "bun:test";

import {
  bigLines,
  bigSizeOf,
  centredTop,
  footerLines,
  paintOf,
  shareFileName,
  wrapLines,
} from "./recap-save";

describe("wrapLines", () => {
  const measure = (line: string) => line.length;

  test("fills each line with as many words as fit", () => {
    expect(wrapLines("8 of 10 nights over 7 h", 10, measure)).toEqual([
      "8 of 10",
      "nights",
      "over 7 h",
    ]);
  });

  test("a word longer than the line still gets its own line", () => {
    expect(wrapLines("Unbreakableword ok", 5, measure)).toEqual([
      "Unbreakableword",
      "ok",
    ]);
  });

  test("no words, no lines", () => {
    expect(wrapLines("   ", 10, measure)).toEqual([]);
  });
});

describe("shareFileName", () => {
  test("names the period and the card in plain characters", () => {
    expect(shareFileName("Where you moved", "30d")).toBe(
      "twin-recap-30d-where-you-moved.png",
    );
  });
});

describe("twinPlacement", () => {
  test("fits the twin's frame between the words and the line, centred, never stretched", async () => {
    const { twinPlacement, TWIN_BOX } = await import("./recap-save");
    const place = twinPlacement({ width: 300, height: 400 }, 1080);
    expect(place.height).toBe(TWIN_BOX.bottom - TWIN_BOX.top);
    expect(place.width / place.height).toBeCloseTo(300 / 400);
    expect(place.x + place.width / 2).toBeCloseTo(540);
  });

  test("starts below the big words when they run long", async () => {
    const { twinPlacement, TWIN_BOX } = await import("./recap-save");
    const place = twinPlacement({ width: 300, height: 400 }, 1080, 820);
    expect(place.y).toBeGreaterThanOrEqual(820);
    expect(place.y + place.height).toBeLessThanOrEqual(TWIN_BOX.bottom);
  });

  test("ends higher when the picture keeps room for a note under it", async () => {
    const { twinPlacement, TWIN_BOX } = await import("./recap-save");
    const place = twinPlacement(
      { width: 400, height: 400 },
      1080,
      TWIN_BOX.top,
      TWIN_BOX.bottom - 56,
    );
    expect(place.y).toBeGreaterThanOrEqual(TWIN_BOX.top);
    expect(place.y + place.height).toBeLessThanOrEqual(TWIN_BOX.bottom - 56);
  });
});

describe("opaqueBounds", () => {
  test("finds the visible pixels and drops the empty frame", async () => {
    const { opaqueBounds } = await import("./recap-save");
    const width = 4;
    const height = 3;
    const data = new Uint8ClampedArray(width * height * 4);
    data[(1 * width + 2) * 4 + 3] = 255;
    expect(opaqueBounds({ width, height, data })).toEqual({
      x: 2,
      y: 1,
      width: 1,
      height: 1,
    });
    expect(
      opaqueBounds({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
    ).toBeNull();
  });
});

describe("brand fonts on saved cards", () => {
  test("the canvas names Selecta and Diatype outright, in every weight it draws", async () => {
    const { BRAND_FONTS, BRAND_FONT_LOADS } = await import("./recap-save");
    expect(BRAND_FONTS.sans.startsWith('"Selecta"')).toBe(true);
    expect(BRAND_FONTS.mono.startsWith('"ABCDiatypeSemiMono"')).toBe(true);
    expect(BRAND_FONT_LOADS).toContain(`700 104px ${BRAND_FONTS.sans}`);
    expect(BRAND_FONT_LOADS).toContain(`700 68px ${BRAND_FONTS.mono}`);
  });

  test("the poster title is drawn in bold Selecta", async () => {
    const { drawPoster, BRAND_FONTS } = await import("./recap-save");
    const fonts: string[] = [];
    const context = new Proxy(
      {},
      {
        get: (_, key) =>
          key === "measureText" ? () => ({ width: 10 }) : () => undefined,
        set: (_, key, value) => {
          if (key === "font") fonts.push(String(value));
          return true;
        },
      },
    );
    const canvas = { getContext: () => context } as unknown as HTMLCanvasElement;
    drawPoster(
      canvas,
      { kicker: "Twin Recap", title: "Steady sleeper", stats: [] },
      {
        stage: "#242424",
        accent: "#fff",
        ink: "#fff",
        soft: "#ccc",
        font: BRAND_FONTS.sans,
        mono: BRAND_FONTS.mono,
        ground: "#1d1d1d",
      },
      null,
    );
    expect(fonts).toContain(`700 104px ${BRAND_FONTS.sans}`);
  });

  test("a poster that shows the organs carries their credit, clear of the footer", async () => {
    const { drawPoster, BRAND_FONTS, SHARE_SIZE } = await import("./recap-save");
    const { pictureAnatomyCredit } = await import("./recap-credit");
    const draw = (credit?: string) => {
      const texts: { text: string; y: number }[] = [];
      let size = 0;
      const context = new Proxy(
        {},
        {
          get: (_, key) =>
            key === "measureText"
              ? (text: string) => ({ width: text.length * size * 0.6 })
              : key === "fillText"
                ? (text: string, _x: number, y: number) => texts.push({ text, y })
                : () => undefined,
          set: (_, key, value) => {
            if (key === "font") size = Number(/(\d+)px/.exec(String(value))?.[1]);
            return true;
          },
        },
      );
      drawPoster(
        { getContext: () => context } as unknown as HTMLCanvasElement,
        {
          kicker: "Twin Recap",
          title: "Steady sleeper",
          stats: [],
          ...(credit === undefined ? {} : { credit }),
        },
        {
          stage: "#242424",
          accent: "#fff",
          ink: "#fff",
          soft: "#ccc",
          font: BRAND_FONTS.sans,
          mono: BRAND_FONTS.mono,
          ground: "#1d1d1d",
        },
        null,
      );
      return texts;
    };
    const credit = pictureAnatomyCredit("bodyparts3d");
    const plain = draw();
    const added = draw(credit).filter(
      ({ text }) => !plain.some((line) => line.text === text),
    );
    expect(added.map(({ text }) => text).join(" ")).toBe(credit);
    // Between the tiles' foot (1670) and the footer's first line (1820, 32 px high).
    for (const { text, y } of added) {
      expect(y).toBeGreaterThan(1690);
      expect(y).toBeLessThan(1788);
      expect(text.length * 12).toBeLessThanOrEqual(SHARE_SIZE.width - 192);
    }
  });
});

describe("bigSizeOf", () => {
  // A monospace stand-in: every character is 0.6 of the font size wide.
  const mono = (line: string, size: number) => line.length * size * 0.6;

  test("keeps a short number at full size", () => {
    expect(bigSizeOf("55 bpm", 888, mono)).toBe(150);
  });

  test('shrinks "7 hr 24 min" until it fits on one line', () => {
    const size = bigSizeOf("7 hr 24 min", 888, mono);
    expect(size).toBeLessThan(150);
    expect(mono("7 hr 24 min", size)).toBeLessThanOrEqual(888);
  });

  test("stops at the floor for words that cannot fit on one line", () => {
    expect(bigSizeOf("a".repeat(40), 888, mono)).toBe(88);
  });
});

describe("footerLines", () => {
  const measure = (line: string) => line.length;
  const footer = "TwinLLM · Personal wearable data · not clinical advice";

  test("keeps the footer on one line when it fits", () => {
    expect(footerLines(footer, 60, measure)).toEqual([footer]);
  });

  test("splits at its last dot when it does not", () => {
    expect(footerLines(footer, 34, measure)).toEqual([
      "TwinLLM · Personal wearable data",
      "not clinical advice",
    ]);
  });

  test("word-wraps when even the halves are too long", () => {
    expect(footerLines(footer, 12, measure).every((line) => line.length <= 12)).toBe(
      true,
    );
  });
});

describe("bigLines", () => {
  const measure = (line: string) => line.length;
  const big = "7 hr 21 min · 9,726";

  test("keeps the big words on one line when they fit", () => {
    expect(bigLines(big, 30, measure)).toEqual([big]);
  });

  test("splits at the dot, leaving no dot at a line's end", () => {
    expect(bigLines(big, 15, measure)).toEqual(["7 hr 21 min", "9,726"]);
  });

  test("word-wraps when there is no dot", () => {
    expect(bigLines("Steady sleeper", 8, measure)).toEqual(["Steady", "sleeper"]);
  });
});

describe("centredTop", () => {
  test("centres a short block in the room", () => {
    expect(centredTop(200, 300, 1700)).toBe(900);
  });

  test("never starts above the top when the block fills the room", () => {
    expect(centredTop(2000, 300, 1700)).toBe(300);
  });
});

describe("a saved card's paint", () => {
  test("the accent is the card's own area colour; the big words use the text colour", () => {
    const vars: Record<string, string> = { "--recap-accent": "area-heart-value" };
    const previous = globalThis.getComputedStyle;
    globalThis.getComputedStyle = (() => ({
      backgroundColor: "stage",
      color: "ink",
      getPropertyValue: (name: string) => vars[name] ?? "",
    })) as unknown as typeof getComputedStyle;
    try {
      const paint = paintOf({} as HTMLElement);
      expect(paint.accent).toBe("area-heart-value");
      expect(paint.ink).toBe("ink");
      expect(paint.accent).not.toBe(paint.ink);
    } finally {
      globalThis.getComputedStyle = previous;
    }
  });
});
