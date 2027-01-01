import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { focusHighlights, TWIN_FOCUS_ORGANS } from "@/packages/anatomy/twin-focus";

import { apartAtlasStep } from "./anatomy/take-apart-store";
import { AnatomyControls } from "./anatomy/anatomy-controls";
import {
  anatomyReducer,
  initialAnatomyState,
  organsViewOn,
} from "./anatomy/anatomy-state";
import { viewButton } from "./anatomy/body-view-switch";
import {
  atlasForOrgan,
  atlasStillDue,
  backFromSlices,
  borrowAfterSlices,
  initialSlices,
  litOrgan,
  shownNow,
  slicesReducer,
} from "./body-slices";

const top = (onSlices?: () => void) =>
  renderToStaticMarkup(
    createElement(AnatomyControls, {
      state: initialAnatomyState,
      installed: { bodyparts3d: true, "hra-f": true, "hra-m": true },
      dispatch: () => undefined,
      onInteract: () => undefined,
      twoStop: true,
      part: "top",
      onSlices,
    }),
  );

describe("the switch on Body", () => {
  test("offers Slices beside Body and Organs only where the page has slices", () => {
    const html = top(() => undefined);
    expect(html).toContain('aria-label="Body, organs or slices"');
    expect(html).toMatch(/aria-pressed="false"[^>]*>Slices</);
    expect(html).toMatch(/aria-pressed="true"[^>]*>Body</);
    expect(top()).toContain('aria-label="Body or organs"');
    expect(top()).not.toContain("Slices");
  });
});

describe("focus on the switch as the view changes", () => {
  const button = (shown: boolean) =>
    ({ getClientRects: () => (shown ? [{}] : []) }) as unknown as HTMLElement;
  const page = (buttons: readonly HTMLElement[]) =>
    ({ querySelectorAll: () => buttons }) as unknown as ParentNode;

  test("goes to the button in sight, not to the hidden view's own", () => {
    const [hidden, seen] = [button(false), button(true)];
    expect(viewButton(page([hidden, seen]), "slices")).toBe(seen);
    expect(viewButton(page([hidden]), "slices")).toBeNull();
  });
});

describe("the organ that goes along to Slices", () => {
  test("is the one lit on the body, the whole brain included", () => {
    for (const organ of TWIN_FOCUS_ORGANS) {
      expect(litOrgan(focusHighlights(organ).hra)).toBe(organ);
    }
  });

  test("is none for nothing, a whole system or a part Slices has no name for", () => {
    expect(litOrgan(null)).toBeNull();
    expect(litOrgan({ kind: "system", ids: ["digestive"] })).toBeNull();
    expect(litOrgan({ kind: "groups", ids: ["spleen"] })).toBeNull();
  });
});

describe("an organ picked in Slices, on an atlas of whole systems", () => {
  const all = { bodyparts3d: true, "hra-f": true, "hra-m": true };
  const systems = {
    ...initialAnatomyState,
    atlasId: "bodyparts3d",
    installed: all,
    atlasChosen: false,
  } as const;

  test("turns to the atlas with single organs", () => {
    expect(atlasForOrgan(systems, "liver", "hra-m")).toBe("hra-m");
  });

  test("stays without an organ, without that atlas, or on one chosen by hand", () => {
    expect(atlasForOrgan(systems, null, "hra-m")).toBeNull();
    const without = { ...systems, installed: { ...all, "hra-m": false } };
    expect(atlasForOrgan(without, "liver", "hra-m")).toBeNull();
    expect(atlasForOrgan({ ...systems, atlasChosen: true }, "liver", "hra-m")).toBeNull();
    expect(atlasForOrgan({ ...systems, atlasId: "hra-m" }, "liver", "hra-m")).toBeNull();
  });

  test("the liver alone is lit there, not all of digestion", () => {
    const highlights = focusHighlights("liver");
    const lit = anatomyReducer(systems, {
      type: "highlight",
      highlight: highlights.bodyparts3d,
      from: { id: "pick:liver", label: "Picked: Liver", highlights },
    });
    const moved = anatomyReducer(lit, { type: "atlas", atlasId: "hra-m", chosen: false });
    expect(moved.highlight).toEqual({ kind: "groups", ids: ["liver"] });
    expect(litOrgan(moved.highlight)).toBe("liver");
  });
});

type Borrowed = Parameters<typeof borrowAfterSlices>[0];

describe("the way back from Slices", () => {
  const start = {
    ...initialAnatomyState,
    atlasId: "bodyparts3d",
    installed: { bodyparts3d: true, "hra-f": true, "hra-m": true },
  } as const;
  const onlySystems = {
    ...start,
    installed: { bodyparts3d: true, "hra-f": false, "hra-m": false },
  } as const;
  type State = typeof initialAnatomyState;
  const back = (
    state: State,
    view: "scan" | "organs",
    organ: Parameters<typeof backFromSlices>[1],
  ) => {
    const lit = litOrgan(state.highlightFrom?.highlights.hra ?? state.highlight);
    return backFromSlices(state, lit, { view, organ }, "hra-m").reduce(
      anatomyReducer,
      state,
    );
  };
  const toOrgans = (state: State) => anatomyReducer(state, { type: "depth", depth: 3 });

  test("every organ is lit alone on Organs, straight away or over Body first", () => {
    for (const organ of TWIN_FOCUS_ORGANS) {
      const overBody = toOrgans(back(start, "scan", organ));
      for (const state of [back(start, "organs", organ), overBody]) {
        expect(state.atlasId).toBe("hra-m");
        expect(state.highlight).toEqual(focusHighlights(organ).hra);
        expect(organsViewOn(state.targetDepth, false)).toBe(true);
        expect(state.atlasChosen).toBe(false);
      }
    }
  });

  test("on Body no atlas is loaded that was not open before", () => {
    const state = back(start, "scan", "kidney");
    expect(state.requested).toBe(false);
    expect(organsViewOn(state.targetDepth, false)).toBe(false);
  });

  test("where BodyParts3D has to stay nothing is lit, and the organ stays picked", () => {
    for (const stays of [onlySystems, { ...start, atlasChosen: true }]) {
      for (const organ of TWIN_FOCUS_ORGANS) {
        for (const state of [
          back(stays, "organs", organ),
          toOrgans(back(stays, "scan", organ)),
        ]) {
          expect(state.atlasId).toBe("bodyparts3d");
          expect(state.highlight).toBeNull();
          expect(litOrgan(state.highlightFrom?.highlights.hra ?? null)).toBe(organ);
          const turned = anatomyReducer(state, { type: "atlas", atlasId: "hra-f" });
          expect(turned.highlight).toEqual(focusHighlights(organ).hra);
        }
      }
    }
  });

  // The take-apart slider borrows HRA; Body puts it back to 0, which gives the atlas back.
  const afterSlider = (stays: State, view: "scan" | "organs") => {
    const step = (state: State, t: number, borrowed: Borrowed) =>
      apartAtlasStep({
        t,
        shown: state.atlasId,
        chosen: state.atlasChosen,
        hra: "hra-m",
        missing: false,
        borrowed,
      });
    const borrow = step(stays, 0.5, null);
    if (borrow?.kind !== "borrow") throw new Error("the slider borrowed nothing");
    const apart = anatomyReducer(toOrgans(stays), {
      type: "atlas",
      atlasId: borrow.atlasId,
      chosen: stays.atlasChosen,
    });
    const state = back(apart, view, "liver");
    const given = step(state, 0, borrowAfterSlices(borrow.keep, "liver"));
    return given === null
      ? toOrgans(state)
      : toOrgans(
          anatomyReducer(state, {
            type: "atlas",
            atlasId: given.atlasId,
            chosen: given.kind === "return" && given.chosen,
          }),
        );
  };

  test("the liver stays lit alone when the take-apart slider goes back to 0", () => {
    for (const view of ["scan", "organs"] as const) {
      const state = afterSlider(start, view);
      expect(state.atlasId).toBe("hra-m");
      expect(state.highlight).toEqual(focusHighlights("liver").hra);
      expect(litOrgan(state.highlight)).toBe("liver");
    }
  });

  test("an atlas chosen by hand comes back from the slider, and then nothing is lit", () => {
    const state = afterSlider({ ...start, atlasChosen: true }, "scan");
    expect(state.atlasId).toBe("bodyparts3d");
    expect(state.atlasChosen).toBe(true);
    expect(state.highlight).toBeNull();
    const keep = { atlasId: "bodyparts3d", chosen: false } as const;
    expect(borrowAfterSlices(keep, null)).toBe(keep);
  });

  test("turns as soon as the installed atlases are known, for a pick from Slices alone", () => {
    const unknown = back({ ...start, installed: null }, "scan", "liver");
    expect(unknown.atlasId).toBe("bodyparts3d");
    expect(atlasStillDue(unknown, "hra-m")).toBeNull();
    const known = { ...unknown, installed: start.installed };
    expect(atlasStillDue(known, "hra-m")).toBe("hra-m");
    expect(atlasStillDue({ ...known, atlasChosen: true }, "hra-m")).toBeNull();
    const from = known.highlightFrom && {
      ...known.highlightFrom,
      id: "pick:group:liver",
    };
    expect(atlasStillDue({ ...known, highlightFrom: from }, "hra-m")).toBeNull();
    expect(atlasStillDue(back(start, "organs", "liver"), "hra-m")).toBeNull();
  });

  test("the same organ keeps its highlight, and none lets it go", () => {
    const liver = back(start, "organs", "liver");
    expect(back(liver, "organs", "liver").highlightFrom).toBe(liver.highlightFrom);
    const none = back(liver, "scan", null);
    expect(none.highlight).toBeNull();
    expect(none.highlightFrom).toBeNull();
  });
});

describe("which of Body and Slices the page shows", () => {
  const page = { twinVisible: true, hasSlices: true };
  const opened = slicesReducer(initialSlices, {
    type: "open",
    ask: { organ: "liver", organsHere: false },
  });

  test("Slices opens with the body's organ, and closes with a request for the body", () => {
    expect(shownNow(initialSlices, page)).toEqual({ body: true, slices: false });
    expect(shownNow(opened, page)).toEqual({ body: false, slices: true });
    expect(opened.opening).toEqual({ organ: "liver", organsHere: false, at: 1 });
    const left = slicesReducer(opened, { type: "leave", view: "organs", organ: "lung" });
    expect(shownNow(left, page)).toEqual({ body: true, slices: false });
    expect(left.viewRequest).toEqual({ view: "organs", organ: "lung", at: 1 });
    // The same again is a new request, and a new opening.
    const again = slicesReducer(left, { type: "leave", view: "organs", organ: "lung" });
    expect(again.viewRequest?.at).toBe(2);
    const ask = { organ: null, organsHere: true };
    expect(slicesReducer(again, { type: "open", ask }).opening.at).toBe(2);
  });

  test("never Slices without scans, and neither behind Your Day", () => {
    const shown = (over: Partial<typeof page>) => shownNow(opened, { ...page, ...over });
    expect(shown({ hasSlices: false })).toEqual({ body: true, slices: false });
    expect(shown({ twinVisible: false })).toEqual({ body: false, slices: false });
  });

  test("an address with an organ closes Slices when new, not when read again", () => {
    const liver = { organ: "liver", demo: false, ct: false } as const;
    const ask = { organ: null, organsHere: true };
    const read = slicesReducer(opened, { type: "link", link: liver });
    expect(read.open).toBe(false);
    const open = slicesReducer(read, { type: "open", ask });
    expect(slicesReducer(open, { type: "link", link: { ...liver } }).open).toBe(true);
    expect(slicesReducer(open, { type: "link", link: null }).open).toBe(true);
    const lung = { ...liver, organ: "lung" } as const;
    expect(slicesReducer(open, { type: "link", link: lung }).open).toBe(false);
  });
});
