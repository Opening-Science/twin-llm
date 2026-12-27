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
import { linkStep, linkTaken, organPick, twinLink, twinOrganHref } from "./twin-link";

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
  // Without a point there is no dot.
  expect(viewer).toContain("{picked?.point && !environment.active");
});

test("every focus organ has an address in the docs", () => {
  const docs = source("../../docs/anatomy.md");
  const section = docs.slice(docs.indexOf("## Link to one organ"));
  for (const organ of TWIN_FOCUS_ORGANS satisfies readonly TwinFocusOrgan[]) {
    expect(section).toContain(`\`${organ}\``);
  }
});
