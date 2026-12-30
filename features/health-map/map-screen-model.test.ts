import { describe, expect, test } from "bun:test";

import { syntheticPersonMap } from "@/packages/health-map/synthetic-person";
import { MAX_OPEN_DOTS, type MapLink } from "@/packages/health-map/shape";

import {
  cardPick,
  confidenceWords,
  decided,
  labelLines,
  lineStyle,
  rowSentence,
  sizeDetail,
  sizeWords,
  SIZE_MISSING,
  SIZE_NOT_GIVEN,
  nextWords,
  linkDateWords,
  linkKindWords,
  NO_DECISIONS,
  parseOrgan,
  parseView,
  screenView,
  sourceHref,
  SUGGESTED_WORDS,
  viewHref,
} from "./map-screen-model";

const map = syntheticPersonMap();
const suggested = map.links.find((link) => !link.accepted) as MapLink;

describe("which view opens", () => {
  test("Daily life and Body open; anything else falls back to Daily life", () => {
    expect(parseView("body")).toBe("body");
    expect(parseView("daily")).toBe("daily");
    expect(parseView("genes")).toBe("daily");
    expect(parseView(undefined)).toBe("daily");
  });

  test("a twin organ key is kept; an unknown one just opens the page", () => {
    expect(parseOrgan("kidney")).toBe("kidney");
    expect(parseOrgan("spleen")).toBeNull();
    expect(parseOrgan(undefined)).toBeNull();
    expect(viewHref("body", "kidney")).toBe("/health-map?view=body&organ=kidney");
    expect(viewHref("daily")).toBe("/health-map?view=daily");
  });
});

describe("the dots and links a view shows", () => {
  test("each ready view of the synthetic person shows 6 to 12 dots", () => {
    for (const view of ["daily", "body"] as const) {
      const shown = screenView(map, view);
      expect(shown.dots.length).toBeGreaterThanOrEqual(6);
      expect(shown.dots.length).toBeLessThanOrEqual(MAX_OPEN_DOTS);
      for (const dot of shown.dots) expect(dot.views).toContain(view);
    }
  });

  test("links join shown dots only, and suggested ones are kept for the person", () => {
    const shown = screenView(map, "daily");
    const ids = new Set(shown.dots.map((dot) => dot.id));
    for (const link of shown.links) {
      expect(ids.has(link.from) && ids.has(link.to)).toBe(true);
    }
    expect(shown.links.some((link) => !link.accepted)).toBe(true);
  });

  test("never more than twelve dots, the organ's own first", () => {
    const many = {
      ...map,
      dots: Array.from({ length: 20 }, (_, i) => ({
        id: `d${String(i)}`,
        label: `Dot ${String(i)}`,
        views: ["body" as const],
        codes: [],
        organ: i === 19 ? ("liver" as const) : null,
      })),
      // Each dot linked to the organ's dot, so every kept dot has a line.
      links: Array.from({ length: 19 }, (_, i) => ({
        ...map.links[0]!,
        id: `d${String(i)}~d19`,
        from: `d${String(i)}`,
        to: "d19",
      })),
    };
    const shown = screenView(many, "body", "liver");
    expect(shown.dots.length).toBe(12);
    expect(shown.leftOut).toBe(8);
    expect(shown.dots.some((dot) => dot.id === "d19")).toBe(true);
  });
});

describe("labels", () => {
  test("a label takes at most two lines, split between words", () => {
    expect(labelLines("Kidneys")).toEqual(["Kidneys"]);
    expect(labelLines("Heart rate variability")).toEqual(["Heart rate", "variability"]);
    expect(labelLines("Heart rate variability", 9)).toEqual([
      "Heart rate",
      "variability",
    ]);
  });
});

describe("the words for a link", () => {
  test("a suggested link says so and is drawn faint until accepted", () => {
    expect(linkKindWords(suggested)).toStartWith(SUGGESTED_WORDS);
    expect(lineStyle(suggested)).toBe("suggested");
  });

  test("accepting keeps its kind, so the line follows the evidence", () => {
    const after = decided([suggested], {
      ...NO_DECISIONS,
      accepted: new Set([suggested.id]),
    });
    expect(after[0]?.accepted).toBe(true);
    expect(after[0]?.kind).toBe(suggested.kind);
    expect(lineStyle(after[0] as MapLink)).toBe(suggested.kind);
  });

  test("dismissing takes it off the page", () => {
    expect(
      decided(map.links, { ...NO_DECISIONS, dismissed: new Set([suggested.id]) }).some(
        (link) => link.id === suggested.id,
      ),
    ).toBe(false);
  });

  test("both dates show when both exist", () => {
    expect(
      linkDateWords({
        at: "2026-11-30",
        window: { start: "2026-10-20", end: "2026-11-29" },
      }),
    ).toBe("Dated 30 Nov 2026 · covers 20 Oct 2026 to 29 Nov 2026");
    expect(linkDateWords({ at: "2024-04-01", window: null })).toBe("Dated 1 Apr 2024");
    expect(
      linkDateWords({
        at: "2026-03-12",
        window: { start: "2026-03-12", end: "2026-03-12" },
      }),
    ).toBe("Dated 12 Mar 2026 · covers 12 Mar 2026");
  });

  test("how sure, with the reason", () => {
    expect(confidenceWords({ confidence: { level: "low", reason: "few nights" } })).toBe(
      "Not very sure: few nights",
    );
  });

  test("only web addresses and DOIs become links", () => {
    expect(sourceHref("https://example.org/a")).toBe("https://example.org/a");
    expect(sourceHref("10.1016/j.kint.2023.10.018")).toBe(
      "https://doi.org/10.1016/j.kint.2023.10.018",
    );
    expect(sourceHref("record:synthetic:sleep")).toBeNull();
    expect(sourceHref("person:2026-11-16")).toBeNull();
  });
});

describe("the dashboard card", () => {
  test("points at the link waiting for the person first", () => {
    const pick = cardPick(map);
    expect(pick?.title).toContain("A suggested link waits for you");
    expect(pick?.href).toStartWith("/health-map?view=");
  });

  test("otherwise the newest measured link, otherwise nothing", () => {
    const accepted = {
      ...map,
      links: map.links.map((link) => ({ ...link, accepted: true })),
    };
    expect(cardPick(accepted)?.title).toStartWith("Newest in your data:");
    expect(cardPick({ ...map, links: [] })).toBeNull();
  });
});

describe("what a link must say", () => {
  test("a link the person wrote themselves is shown, marked as theirs", () => {
    const own: MapLink = {
      ...map.links[0]!,
      id: "late-training~resting-heart-rate",
      to: "resting-heart-rate",
      kind: "person",
      accepted: true,
      suggestedBy: null,
      text: "After late training my heart feels faster the next morning.",
      size: null,
      next: null,
    };
    const shown = screenView({ ...map, links: [...map.links, own] }, "daily", null);
    expect(shown.links.map((link) => link.id)).toContain(own.id);
    expect(linkKindWords(own)).toBe("Added by you");
    expect(lineStyle(own)).toBe("person");
  });

  test("a missing size is said, not invented", () => {
    expect(sizeWords({ size: null, next: null }, "measured")).toBe(SIZE_MISSING);
    expect(sizeWords({ size: null, next: null }, "research")).toBe(SIZE_NOT_GIVEN);
    expect(sizeWords({ size: null, next: null }, "population")).toBe(SIZE_NOT_GIVEN);
    expect(sizeWords({ size: "38 minutes shorter", next: null }, "research")).toBe(
      "How much: 38 minutes shorter",
    );
  });

  test("the next step reads as written, with no tag after it", () => {
    expect(nextWords({ text: "Try a week.", sources: [], openQuestion: true })).toBe(
      "Try a week.",
    );
    expect(
      nextWords({
        text: "Ask for eGFR.",
        sources: [{ label: "g", ref: "https://x.org/a" }],
        openQuestion: false,
      }),
    ).toBe("Ask for eGFR.");
  });
});

describe("a dot with no line", () => {
  test("stays out of the view", () => {
    for (const view of ["daily", "body"] as const) {
      const shown = screenView(map, view);
      for (const dot of shown.dots) {
        expect([
          dot.id,
          shown.links.some((l) => l.from === dot.id || l.to === dot.id),
        ]).toEqual([dot.id, true]);
      }
    }
    expect(screenView(map, "daily").dots.some((dot) => dot.id === "blood-pressure")).toBe(
      false,
    );
  });
});

describe("a list row's sentence", () => {
  test("every row names its condition, in the link's own words", () => {
    for (const view of ["daily", "body"] as const) {
      for (const link of screenView(map, view).links) {
        const sentence = rowSentence(link);
        expect(link.text.startsWith(sentence)).toBe(true);
        expect(sentence).toMatch(/[.!?]$/);
        if (link.kind === "measured") {
          // The condition: when, after or during what the change was seen.
          expect([
            link.id,
            /\b(after|on|during|when|in|from|with)\b/i.test(sentence),
          ]).toEqual([link.id, true]);
        }
      }
    }
  });

  test("takes the first sentence only", () => {
    expect(rowSentence({ text: "A model suggested this. It stays unused." })).toBe(
      "A model suggested this.",
    );
    expect(rowSentence({ text: "No full stop" })).toBe("No full stop");
  });
});

describe("what stands beside a drawn amount", () => {
  const link = map.links.find((each) => each.id === "late-training~sleep-length");
  if (link === undefined) throw new Error("the synthetic map lost its first link");

  test("only the comparison, since the drawing has the amount", () => {
    expect(sizeDetail(link)).toBe("12 days against 29");
    expect(sizeDetail({ ...link, size: "38 minutes shorter" })).toBeNull();
  });

  test("the whole size when the drawing has no room for it", () => {
    const long = "about 22% fewer events per 1 mmol/L lower (26 trials)";
    expect(sizeDetail({ ...link, size: long })).toBe(long);
  });

  test("a missing size is said, never left out", () => {
    expect(sizeDetail({ ...link, size: null })).toBe(SIZE_MISSING);
  });
});
