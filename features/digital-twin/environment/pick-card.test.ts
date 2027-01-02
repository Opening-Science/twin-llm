import { describe, expect, test } from "bun:test";
import { organsViewOn } from "../anatomy/anatomy-state";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { withoutTags } from "@/infrastructure/without-tags";
import { organStatus } from "@/packages/biomarkers/organ-map";

import { CT_REFERENCE_LINK_MISSING } from "../anatomy/anatomy-copy";
import {
  cohortVitalRows,
  demoRestingRows,
  markerRows,
} from "../biomarkers/biomarker-rows";
import { cardPlacement, createAnchorStore, CARD_WIDTH_PX } from "./card-anchor";
import {
  BODY_CARD_NOTE,
  BODY_CARD_TITLE,
  CARD_ATLAS_NOTE,
  NO_LINKED_BIOMARKERS,
  pickedLabel,
} from "./environment-copy";
import { cardFacts, PartCard, PickCard, type PickCardProps } from "./pick-card";
import { linkedRows, type Picked } from "./pick-part";

const LIVER: Picked = {
  target: {
    kind: "part",
    label: "Liver",
    layer: "organs",
    system: "digestive",
    group: "liver",
    ontologyId: "UBERON:0002107",
  },
  heart: false,
  point: [0.05, -0.02, 1.1],
};
const BODY: Picked = { target: { kind: "body" }, heart: false, point: [0, -0.1, 1.2] };

const render = (props: Partial<PickCardProps> & Pick<PickCardProps, "picked">) =>
  renderToStaticMarkup(
    createElement(PickCard, {
      linked: [],
      organ: null,
      selectedId: null,
      store: createAnchorStore(),
      onSelectRow: () => undefined,
      onClose: () => undefined,
      ...props,
    }),
  );

const texts = (html: string, tag: string) =>
  [...html.matchAll(new RegExp(`<${tag}[^>]*>(.*?)</${tag}>`, "g"))].map(([, inner]) =>
    withoutTags(inner!),
  );

describe("PickCard", () => {
  test("says so when a link asked for the CT reference, which is not installed", () => {
    const html = render({ picked: { ...LIVER, ctMissing: true } });
    expect(html.replaceAll("&#x27;", "'")).toContain(CT_REFERENCE_LINK_MISSING);
    expect(render({ picked: LIVER })).not.toContain("CT scan view");
  });

  test("a part: name, facts, donor-atlas note and its linked biomarkers", () => {
    const linked = linkedRows(LIVER.target, markerRows(null), "hra");
    const html = render({ picked: LIVER, linked, selectedId: "bm:BM-140" });
    expect(texts(html, "h3")).toEqual(["Liver"]);
    expect(texts(html, "p")).toEqual([
      "Digestive · Organs · UBERON:0002107",
      CARD_ATLAS_NOTE,
    ]);
    expect(texts(html, "h4")).toEqual(["Linked biomarkers"]);
    expect(html.match(/<li>/g)?.length).toBe(10);
    expect(html.match(/aria-pressed="true"/g)?.length).toBe(1);
    expect(html).toContain('aria-label="Close"');
  });

  test("an organ with a mapped value says which marker is furthest from its range", () => {
    const [liver] = organStatus(
      [
        { loinc: "2324-2", value: 70, unitUcum: "U/L" },
        { loinc: "1742-6", value: 30, unitUcum: "U/L" },
      ],
      { sex: "male", ageYears: 40 },
    );
    const html = render({ picked: LIVER, organ: liver ?? null });
    expect(texts(html, "p")).toEqual([
      "Digestive · Organs · UBERON:0002107",
      CARD_ATLAS_NOTE,
      "Range position: Gamma-GT (GGT) · Above the published range",
      NO_LINKED_BIOMARKERS,
    ]);
  });

  test("beside the point in full screen; in the panel with no place of its own inline", () => {
    const card = (store: PickCardProps["store"] | null) =>
      renderToStaticMarkup(
        createElement(PartCard, {
          picked: LIVER,
          linked: linkedRows(LIVER.target, markerRows(null), "hra"),
          organ: null,
          selectedId: null,
          store,
          reveal: true,
          onSelectRow: () => undefined,
          onClose: () => undefined,
        }),
      );
    const placed = card(createAnchorStore());
    expect(placed).toContain('class="twin-pick-card" style="left:');
    expect(placed).toContain("max-h-48");
    const inPanel = card(null);
    expect(inPanel).toContain('class="twin-pick-card twin-pick-card-panel"');
    expect(inPanel).not.toContain("style=");
    // The panel scrolls, so the card's list has no scroll box of its own.
    expect(inPanel).not.toContain("max-h-48");
    expect(texts(inPanel, "h3")).toEqual(["Liver"]);
  });

  test("the heart's card says whose resting heart rate it is, and only on that row", () => {
    const heart: Picked = {
      ...LIVER,
      target: {
        kind: "part",
        label: "Heart",
        layer: "organs",
        system: "cardiovascular",
        group: "heart",
        ontologyId: null,
      },
      heart: true,
    };
    const theirs = cohortVitalRows({
      heart: {
        day: "2026-10-15",
        source: "Synthetic person 1",
        perMinute: 72,
        vital: "heartRate",
      },
      breath: null,
    });
    const rows = [...theirs, ...demoRestingRows(54)];
    for (const store of [createAnchorStore(), null]) {
      const html = renderToStaticMarkup(
        createElement(PartCard, {
          picked: heart,
          linked: linkedRows(heart.target, rows, "hra"),
          organ: null,
          selectedId: null,
          store,
          reveal: true,
          onSelectRow: () => undefined,
          onClose: () => undefined,
        }),
      );
      expect(texts(html, "li")).toEqual([
        "Heart rate72 bpm",
        "Resting heart rate54 bpmFrom the demo person, last night",
      ]);
    }
  });

  test("a part with no linked marker says so", () => {
    const html = render({ picked: LIVER });
    expect(texts(html, "p").at(-1)).toBe(NO_LINKED_BIOMARKERS);
    expect(html).not.toContain("<ul");
  });

  test("the body outline points to the Organs view and lists nothing", () => {
    const html = render({ picked: BODY });
    expect(texts(html, "h3")).toEqual([BODY_CARD_TITLE]);
    expect(texts(html, "p")).toEqual([BODY_CARD_NOTE]);
    // The depth slider is gone; the words must name the control that exists.
    expect(BODY_CARD_NOTE).not.toMatch(/depth/i);
    expect(BODY_CARD_NOTE).toContain("Organs");
    expect(html).not.toContain("<h4");
  });

  test("with Organs already on, the body outline does not say to switch to it", () => {
    const html = render({ picked: BODY, organsOn: true });
    expect(texts(html, "h3")).toEqual([BODY_CARD_TITLE]);
    expect(html).not.toContain(BODY_CARD_NOTE);
    // An organ's own card keeps its atlas note in the Organs view.
    expect(texts(render({ picked: LIVER, organsOn: true }), "p")).toContain(
      CARD_ATLAS_NOTE,
    );
  });

  test("the card and the view's Organs chip agree on when Organs is on", () => {
    expect(organsViewOn(0, false)).toBe(false);
    expect(organsViewOn(3, false)).toBe(true);
    // The CT reference replaces the Organs view, so the line is useful again.
    expect(organsViewOn(3, true)).toBe(false);
  });

  test("facts and the Highlight select label", () => {
    expect(cardFacts(BODY)).toEqual([]);
    expect(pickedLabel("Liver")).toBe("Picked: Liver");
  });
});

describe("card anchor", () => {
  const at = (x: number, y: number, width = 1280, height = 800, behind = false) => ({
    x,
    y,
    width,
    height,
    behind,
  });

  test("the store skips sub-pixel moves and tells listeners otherwise", () => {
    const store = createAnchorStore();
    const calls: string[] = [];
    const stop = store.subscribe(() => {
      const now = store.get();
      calls.push(now ? `${now.x}${now.behind ? " behind" : ""}` : "null");
    });
    store.set(at(100, 50, 800, 600));
    store.set(at(100.3, 50.2, 800, 600));
    store.set(at(101, 50, 800, 600));
    store.set(at(101, 50, 800, 600, true));
    store.set(null);
    stop();
    store.set(at(5, 5, 800, 600));
    expect(calls).toEqual(["100", "101", "101 behind", "null"]);
  });

  test("right of the point, flipped left at the edge, hanging down in the upper half", () => {
    expect(CARD_WIDTH_PX).toBe(288);
    expect(cardPlacement(at(300, 200), 300)).toEqual({ left: 320, top: 160 });
    expect(cardPlacement(at(1100, 200), 300)).toEqual({ left: 792, top: 160 });
    expect(cardPlacement(at(200, 10, 400), 300)).toEqual({ left: 12, top: 12 });
  });

  test("in the lower half a tall card rises above the point and is never cut off", () => {
    // A 300 px card for a point 10 px above the bottom: its bottom edge is 788 of 800.
    expect(cardPlacement(at(300, 790), 300)).toEqual({ left: 320, top: 488 });
    expect(cardPlacement(at(300, 600), 300)).toEqual({ left: 320, top: 340 });
    // Taller than the canvas: pinned to the top edge, and the card scrolls (globals.css).
    expect(cardPlacement(at(300, 600), 900)).toEqual({ left: 320, top: 12 });
  });

  test("behind the camera at the bottom left; before the first frame at the top left", () => {
    expect(cardPlacement(at(0, 0, 1280, 800, true), 300)).toEqual({ left: 12, top: 488 });
    expect(cardPlacement(null, 300)).toEqual({ left: 12, top: 12 });
  });
});
