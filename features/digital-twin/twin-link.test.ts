import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

import { type PartView } from "@/packages/anatomy/highlight";
import { systemForGroup } from "@/packages/anatomy/hra-groups";
import {
  focusOfPick,
  TWIN_FOCUS_ORGANS,
  type TwinFocusOrgan,
} from "@/packages/anatomy/twin-focus";

import { pickHighlight } from "./environment/pick-part";
import {
  CT_FOCUS_ORGANS,
  ctLinkStep,
  linkStep,
  linkTaken,
  organPick,
  twinCtHref,
  twinLink,
  twinLinkHref,
  twinOrganHref,
} from "./twin-link";

const source = (path: string): string =>
  readFileSync(new URL(path, import.meta.url), "utf8");

const HRA_GROUPS = [
  "heart",
  "lung",
  "brain",
  "allenbrain",
  "liver",
  "kidney",
  "pancreas",
  "bloodvasculature",
];
const HRA_PARTS: readonly PartView[] = HRA_GROUPS.map((group) => ({
  layer: "organs",
  group,
  system: systemForGroup(group) ?? "unassigned",
}));
const groups = HRA_GROUPS.map((key) => ({ key, label: key }));

describe("the address for one organ", () => {
  test("names every focus organ, and reads back the one it names", () => {
    expect(twinOrganHref("liver")).toBe("/digital-twin?focus=liver");
    for (const organ of TWIN_FOCUS_ORGANS) {
      const url = new URL(twinOrganHref(organ), "https://twin.invalid");
      expect(twinLink(Object.fromEntries(url.searchParams))).toEqual({
        organ,
        demo: false,
        ct: false,
      });
    }
  });

  test("asks for the demo body in Recap's and Replay's word", () => {
    expect(twinOrganHref("kidney", { demo: true })).toBe(
      "/digital-twin?focus=kidney&subject=demo",
    );
    expect(twinLink({ focus: "kidney", subject: "demo" })).toEqual({
      organ: "kidney",
      demo: true,
      ct: false,
    });
  });

  test("never lights an organ for a subject it cannot open", () => {
    for (const subject of ["", "someone", ["demo", "someone"]]) {
      expect(twinLink({ focus: "liver", subject })).toBeNull();
    }
    expect(twinLink({ subject: "demo" })).toBeNull();
  });

  test("opens Body as usual without an organ it knows", () => {
    for (const value of [undefined, "", "spleen", "Liver", "digestive"]) {
      expect(twinLink({ focus: value })).toBeNull();
    }
    expect(twinLink({ focus: ["liver", "heart"] })).toBeNull();
  });
});

describe("the address for the CT reference view", () => {
  const read = (href: string) =>
    twinLink(Object.fromEntries(new URL(href, "https://twin.invalid").searchParams));

  test("names each organ it can turn to, on the demo body, and reads back", () => {
    expect(twinCtHref("heart")).toBe("/digital-twin?focus=heart&view=ct-reference");
    for (const organ of CT_FOCUS_ORGANS) {
      const link = read(twinCtHref(organ));
      expect(link).toEqual({ organ, demo: true, ct: true });
      expect(link && twinLinkHref(link)).toBe(twinCtHref(organ));
    }
  });

  test("may name the demo body, and never opens for anyone else", () => {
    const heart = { focus: "heart", view: "ct-reference" };
    expect(twinLink({ ...heart, subject: "demo" })).toEqual({
      organ: "heart",
      demo: true,
      ct: true,
    });
    expect(twinLink({ ...heart, subject: "someone" })).toBeNull();
  });

  test("opens an organ it cannot turn to in the atlas, on the demo body", () => {
    const others = TWIN_FOCUS_ORGANS.filter(
      (organ) => !CT_FOCUS_ORGANS.some((each) => each === organ),
    );
    expect(others).toHaveLength(6);
    for (const focus of others) {
      expect(twinLink({ focus, view: "ct-reference" })).toEqual({
        organ: focus,
        demo: true,
        ct: false,
      });
    }
  });

  test("opens Body for a view or an organ it does not know", () => {
    for (const view of ["", "ct", "CT-reference", ["ct-reference", "ct-reference"]]) {
      expect(twinLink({ focus: "heart", view })).toBeNull();
    }
    expect(twinLink({ focus: "spleen", view: "ct-reference" })).toBeNull();
    expect(twinLink({ view: "ct-reference" })).toBeNull();
  });
});

describe("when the CT reference opens", () => {
  const now = {
    settled: true,
    installed: true,
    female: true,
    opened: false,
    shown: false,
    loaded: false,
    failed: false,
    taken: false,
  } as const;
  const opened = { ...now, opened: true, shown: true } as const;

  test("on the female body, then turns to the organ once it has loaded", () => {
    expect(ctLinkStep({ ...now, settled: false, installed: false })).toBe("wait");
    expect(ctLinkStep({ ...now, female: false })).toBe("female");
    expect(ctLinkStep(now)).toBe("open");
    expect(ctLinkStep(opened)).toBe("wait");
    expect(ctLinkStep({ ...opened, loaded: true })).toBe("focus");
    // Open, it no longer waits for what is behind it.
    expect(ctLinkStep({ ...opened, settled: false, loaded: true })).toBe("focus");
  });

  test("goes to the atlas where the build is not here, on either body", () => {
    expect(ctLinkStep({ ...now, installed: false })).toBe("atlas");
    expect(ctLinkStep({ ...now, installed: false, female: false })).toBe("atlas");
  });

  test("an old failure does not stop it, its own does", () => {
    expect(ctLinkStep({ ...now, failed: true })).toBe("open");
    expect(ctLinkStep({ ...opened, failed: true })).toBe("drop");
  });

  test("never over something the person did meanwhile", () => {
    expect(ctLinkStep({ ...now, taken: true })).toBe("drop");
    expect(ctLinkStep({ ...now, settled: false, taken: true })).toBe("drop");
    expect(ctLinkStep({ ...opened, loaded: true, taken: true })).toBe("drop");
    // Opened by hand first, or closed again before the heart came.
    expect(ctLinkStep({ ...now, shown: true })).toBe("drop");
    expect(ctLinkStep({ ...opened, shown: false, loaded: true })).toBe("drop");
  });
});

describe("the pick a linked organ makes", () => {
  test("on HRA is the organ's own group, with no dot", () => {
    for (const organ of TWIN_FOCUS_ORGANS) {
      const pick = organPick(organ, HRA_PARTS, groups);
      if (pick?.target.kind !== "part") throw new Error(`no part for ${organ}`);
      expect(focusOfPick(pick.target.group, pick.target.system)).toBe(organ);
      expect(pick.point).toBeNull();
    }
  });

  test("lights the whole brain, not the chiasm", () => {
    const pick = organPick("brain", HRA_PARTS, groups);
    expect(pick && pickHighlight(pick.target)).toEqual({
      kind: "groups",
      ids: ["allenbrain"],
    });
  });

  test("is nothing without single organs, as BodyParts3D's systems hold other ones", () => {
    const parts: readonly PartView[] = [
      { layer: "organs", group: null, system: "endocrine" },
      { layer: "organs", group: null, system: "metabolic" },
    ];
    for (const organ of TWIN_FOCUS_ORGANS) expect(organPick(organ, parts, [])).toBeNull();
  });
});

describe("when the linked organ opens", () => {
  const now = {
    settled: true,
    organAtlas: "shown",
    loaded: true,
    targetDepth: 3,
    ctShown: false,
    taken: false,
  } as const;

  test("once the body and its atlas are settled", () => {
    expect(linkStep({ ...now, settled: false })).toBe("wait");
    expect(linkStep({ ...now, loaded: false })).toBe("wait");
    expect(linkStep(now)).toBe("open");
  });

  test("on an atlas with single organs where one is here", () => {
    const here = { ...now, organAtlas: "here" } as const;
    expect(linkStep({ ...here, settled: false })).toBe("wait");
    // Without waiting for the atlas it leaves.
    expect(linkStep({ ...here, loaded: false })).toBe("atlas");
    expect(linkStep(here)).toBe("atlas");
    expect(linkStep({ ...here, taken: true })).toBe("drop");
    expect(linkStep({ ...now, organAtlas: "missing" })).toBe("drop");
  });

  test("never over something the person did meanwhile", () => {
    for (const settled of [true, false]) {
      expect(linkStep({ ...now, settled, taken: true })).toBe("drop");
      expect(linkStep({ ...now, settled, targetDepth: 0 })).toBe("drop");
      expect(linkStep({ ...now, settled, ctShown: true })).toBe("drop");
    }
  });
});

test("anything the person does while the link waits takes the view over", () => {
  const start = {
    lit: false,
    viewOpen: false,
    tab: "parts",
    query: "",
    moving: false,
    apart: false,
    otherAtlasChosen: false,
  } as const;
  expect(linkTaken(start)).toBe(false);
  for (const change of [
    { lit: true },
    { viewOpen: true },
    { tab: "biomarkers" },
    { query: "sple" },
    { moving: true },
    { apart: true },
    { otherAtlasChosen: true },
  ]) {
    expect(linkTaken({ ...start, ...change })).toBe(true);
  }
});

test("the page hands its address's organ to the viewer", () => {
  expect(source("../../app/(shell)/digital-twin/page.tsx")).toContain(
    "link={twinLink(await searchParams)}",
  );
  expect(source("./digital-twin-frame.tsx")).toContain("link={entry.link}");
  expect(source("./digital-twin-screen.tsx")).toContain("link={link}");
  const viewer = source("./bodyloop-avatar.tsx");
  // After the effect that closes a card when the body or its atlas changes.
  const closesCard = viewer.indexOf(
    "}, [environment.active, anatomy.state.atlasId, bodyKey]);",
  );
  expect(closesCard).toBeGreaterThan(-1);
  expect(viewer.indexOf("const step = linkStep({")).toBeGreaterThan(closesCard);
  // Back to the address must not open it again; another person is not the link's.
  expect(viewer).toContain("if (link === null || linkRead.current === href) return;");
  expect(viewer).toContain("linkSubject.current !== subjectId");
  // What plays is stopped by the link itself, or it would cancel at once.
  expect(viewer).toMatch(/stopMovement\(\);\s+setFollowDay\(false\);/);
  // The CT reference follows the same person's word: after what closes a view.
  expect(viewer.indexOf("const step = ctLinkStep({")).toBeGreaterThan(closesCard);
  // Without a point there is no dot.
  expect(viewer).toContain("{picked?.point && !environment.active");
});

test("every focus organ has an address in the docs", () => {
  const docs = source("../../docs/anatomy.md");
  const section = docs.slice(docs.indexOf("## Link to one organ"));
  for (const organ of TWIN_FOCUS_ORGANS satisfies readonly TwinFocusOrgan[]) {
    expect(section).toContain(`\`${organ}\``);
  }
  for (const organ of CT_FOCUS_ORGANS) expect(section).toContain(twinCtHref(organ));
});
