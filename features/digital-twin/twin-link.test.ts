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
import { linkedOrgan, linkStep, organPick, twinOrganHref } from "./twin-link";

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
      expect(linkedOrgan(url.searchParams.get("focus") ?? undefined)).toBe(organ);
    }
  });

  test("opens Body as usual without an organ it knows", () => {
    for (const value of [undefined, "", "spleen", "Liver", "digestive", "__proto__"]) {
      expect(linkedOrgan(value)).toBeNull();
    }
    expect(linkedOrgan(["liver", "heart"])).toBeNull();
  });
});

describe("the pick a linked organ makes", () => {
  test("on HRA is the organ's own group, with no dot", () => {
    for (const organ of TWIN_FOCUS_ORGANS) {
      const pick = organPick(organ, "hra", HRA_PARTS, groups);
      if (pick?.target.kind !== "part") throw new Error(`no part for ${organ}`);
      expect(focusOfPick(pick.target.group, pick.target.system)).toBe(organ);
      expect(pick.point).toBeNull();
    }
  });

  test("lights the whole brain, not the chiasm", () => {
    const pick = organPick("brain", "hra", HRA_PARTS, groups);
    expect(pick && pickHighlight(pick.target)).toEqual({
      kind: "groups",
      ids: ["allenbrain"],
    });
  });

  test("on BodyParts3D is the organ's system", () => {
    const parts: readonly PartView[] = [
      { layer: "skeleton", group: null, system: "cardiovascular" },
      { layer: "organs", group: null, system: "cardiovascular" },
    ];
    const pick = organPick("heart", "bodyparts3d", parts, []);
    expect(pick?.target).toMatchObject({
      kind: "part",
      layer: "organs",
      system: "cardiovascular",
      group: null,
    });
    expect(organPick("lung", "bodyparts3d", parts, [])).toBeNull();
  });

  test("is nothing when the atlas has no such part", () => {
    expect(organPick("liver", "hra", [], [])).toBeNull();
  });
});

describe("when the linked organ opens", () => {
  const now = { settled: true, targetDepth: 3, ctShown: false, taken: false };

  test("once the body and its atlas are settled", () => {
    expect(linkStep({ ...now, settled: false })).toBe("wait");
    expect(linkStep(now)).toBe("open");
  });

  test("never over something the person did meanwhile", () => {
    for (const settled of [true, false]) {
      expect(linkStep({ ...now, settled, taken: true })).toBe("drop");
      expect(linkStep({ ...now, settled, targetDepth: 0 })).toBe("drop");
      expect(linkStep({ ...now, settled, ctShown: true })).toBe("drop");
    }
  });
});

test("the page hands its address's organ to the viewer", () => {
  expect(source("../../app/(shell)/digital-twin/page.tsx")).toContain(
    "openOrgan={linkedOrgan((await searchParams).focus)}",
  );
  expect(source("./digital-twin-frame.tsx")).toContain("openOrgan={entry.openOrgan}");
  expect(source("./digital-twin-screen.tsx")).toContain("openOrgan={openOrgan}");
  const viewer = source("./bodyloop-avatar.tsx");
  // After the effect that closes a card when the body or its atlas changes.
  expect(viewer.indexOf("const step = linkStep({")).toBeGreaterThan(
    viewer.indexOf("}, [environment.active, anatomy.state.atlasId, bodyKey]);"),
  );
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
