import { describe, expect, test } from "bun:test";

import { normaliseGroup } from "@/packages/anatomy/hra-groups";
import { DEPTH_MAX } from "@/packages/anatomy/layers";

import {
  cohortVitalRows,
  demoRestingRows,
  latestVitals,
  markerRows,
  vitalRows,
} from "../biomarkers/biomarker-rows";
import {
  ASSIST_RINGS,
  assistRadiusPx,
  chooseOrganPick,
  choosePick,
  mostHit,
  PASS_THROUGH_GROUPS,
  passesThrough,
  heartPickDismissal,
  isTap,
  linkedRows,
  pickHighlight,
  pickHighlights,
  pickTarget,
  pickVisible,
  type PickablePart,
  type Picked,
} from "./pick-part";

const LAYERS = { muscle: true, skeleton: true, organs: true } as const;

const part = (
  layer: PickablePart["layer"],
  system: PickablePart["system"],
  group: string | null = null,
): PickablePart => ({ layer, system, group, ontologyId: null });

const LIVER = part("organs", "digestive", "liver");
const PELVIS = part("skeleton", "musculoskeletal");
const BICEPS = part("muscle", "musculoskeletal");
const OUTLINE = { part: null };

describe("heart pick dismissal", () => {
  const picked = (part: PickablePart | null, heart: boolean): Picked => ({
    target: pickTarget(part, []),
    heart,
    point: [0, 0, 0],
  });

  test("an inline HRA heart close clears its glow and restores the body view", () => {
    const heart = picked(part("organs", "cardiovascular", "heart"), true);
    expect(heartPickDismissal(heart, true, false)).toEqual({
      clearHighlight: true,
      resetView: true,
    });
    expect(heartPickDismissal(heart, false, false).clearHighlight).toBe(false);
  });

  test("a tagged BodyParts3D heart closes without reframing the walk camera", () => {
    const cardiovascular = part("organs", "cardiovascular");
    const heart = picked(cardiovascular, true);
    expect(heartPickDismissal(heart, true, true)).toEqual({
      clearHighlight: true,
      resetView: false,
    });
    expect(heartPickDismissal(heart, true, false).resetView).toBe(true);
  });

  test("a vessel, liver, bone, or body outline close does not reset or clear its glow", () => {
    for (const target of [part("organs", "cardiovascular"), LIVER, PELVIS, null]) {
      expect(heartPickDismissal(picked(target, false), true, false)).toEqual({
        clearHighlight: false,
        resetView: false,
      });
    }
  });
});

describe("choosePick", () => {
  test("at the scan stop the body outline is what you click", () => {
    expect(choosePick([OUTLINE], 0, LAYERS, [])).toBe(0);
    // No atlas part draws at depth 0, even if a ray reached one.
    expect(choosePick([OUTLINE, { part: LIVER }], 0, LAYERS, [])).toBe(0);
  });

  test("at the organ stop a click looks through the glass outline and skeleton", () => {
    expect(choosePick([OUTLINE, { part: PELVIS }, { part: LIVER }], 3, LAYERS, [])).toBe(
      2,
    );
  });

  test("at the muscle stop the solid muscle in front wins", () => {
    expect(choosePick([OUTLINE, { part: BICEPS }, { part: PELVIS }], 1, LAYERS, [])).toBe(
      1,
    );
  });

  test("a half-faded outline still covers what is behind it", () => {
    expect(choosePick([OUTLINE, { part: BICEPS }], 0.3, LAYERS, [])).toBe(0);
  });

  test("hidden layers and systems are skipped", () => {
    const hits = [OUTLINE, { part: PELVIS }, { part: LIVER }];
    expect(choosePick(hits, 3, { ...LAYERS, organs: false }, [])).toBe(1);
    expect(choosePick(hits, 3, LAYERS, ["digestive"])).toBe(1);
  });

  test("with only glass under the pointer, the nearest visible part, then the outline", () => {
    expect(choosePick([OUTLINE, { part: PELVIS }], 3, LAYERS, [])).toBe(1);
    expect(choosePick([OUTLINE], 3, LAYERS, [])).toBe(0);
    expect(choosePick([], 3, LAYERS, [])).toBeNull();
  });
});

describe("isTap", () => {
  const down = { x: 100, y: 100, t: 0 };
  test("a short, still press is a tap", () => {
    expect(isTap(down, { x: 104, y: 104, t: 200 })).toBe(true);
    expect(isTap(down, { x: 106, y: 100, t: 500 })).toBe(true);
  });
  test("a drag or a long press is not", () => {
    expect(isTap(down, { x: 107, y: 100, t: 100 })).toBe(false);
    expect(isTap(down, { x: 100, y: 100, t: 501 })).toBe(false);
  });
  test("without a time cap a slow, still press is a tap, a drag still is not", () => {
    expect(isTap(down, { x: 100, y: 100, t: 2000 }, Infinity)).toBe(true);
    expect(isTap(down, { x: 107, y: 100, t: 2000 }, Infinity)).toBe(false);
  });
});

describe("chooseOrganPick", () => {
  const ORGANS = { muscle: false, skeleton: false, organs: true } as const;
  const VESSELS = part("organs", "cardiovascular", "bloodvasculature");
  const LYMPH = part("organs", "unassigned", "lymphnode");
  const GALLBLADDER = part("organs", "metabolic", "gallbladder");

  test("looks through vessels and lymph nodes to the organ behind", () => {
    const hits = [{ part: VESSELS }, { part: LYMPH }, { part: LIVER }];
    expect(chooseOrganPick(hits, DEPTH_MAX, ORGANS, [])).toBe(2);
    // Plain choosePick takes the vessel in front: what made picking finicky.
    expect(choosePick(hits, DEPTH_MAX, ORGANS, [])).toBe(0);
  });

  test("the nearest organ still wins over an organ behind it", () => {
    const hits = [{ part: VESSELS }, { part: GALLBLADDER }, { part: LIVER }];
    expect(chooseOrganPick(hits, DEPTH_MAX, ORGANS, [])).toBe(1);
  });

  test("a vessel with nothing behind it is still picked", () => {
    expect(chooseOrganPick([{ part: VESSELS }], DEPTH_MAX, ORGANS, [])).toBe(0);
  });

  test("skips parts that do not draw and the body outline", () => {
    expect(
      chooseOrganPick([OUTLINE, { part: PELVIS }], DEPTH_MAX, ORGANS, []),
    ).toBeNull();
    expect(chooseOrganPick([OUTLINE, { part: LIVER }], DEPTH_MAX, ORGANS, [])).toBe(1);
    expect(chooseOrganPick([], DEPTH_MAX, ORGANS, [])).toBeNull();
  });

  test("looks through the see-through bones, which win only when alone (#1150)", () => {
    const WITH_BONES = { muscle: false, skeleton: true, organs: true } as const;
    const RIB = part("skeleton", "musculoskeletal", "rib");
    expect(
      chooseOrganPick([{ part: RIB }, { part: LIVER }], DEPTH_MAX, WITH_BONES, []),
    ).toBe(1);
    expect(
      chooseOrganPick([{ part: RIB }, { part: VESSELS }], DEPTH_MAX, WITH_BONES, []),
    ).toBe(1);
    expect(chooseOrganPick([{ part: RIB }], DEPTH_MAX, WITH_BONES, [])).toBe(0);
  });

  test("every pass-through group is a normalised HRA key", () => {
    for (const group of PASS_THROUGH_GROUPS) expect(group).toBe(normaliseGroup(group));
    expect(passesThrough(LIVER)).toBe(false);
    expect(passesThrough(VESSELS)).toBe(true);
  });
});

describe("pick assist rings", () => {
  test("mostHit takes the organ most rays found, ties to the earlier ray", () => {
    expect(mostHit([null, "liver", "kidney", "kidney", null])).toBe(2);
    expect(mostHit(["liver", "kidney", null])).toBe(0);
    expect(mostHit([null, null])).toBeNull();
  });

  test("two rings of eight, the inner at half the radius", () => {
    expect(ASSIST_RINGS.map((ring) => ring.length)).toEqual([8, 8]);
    expect(Math.hypot(...ASSIST_RINGS[0]![2]!)).toBeCloseTo(0.5);
    expect(Math.hypot(...ASSIST_RINGS[1]![5]!)).toBeCloseTo(1);
  });

  test("a finger gets a wider search than a cursor", () => {
    expect(assistRadiusPx("touch")).toBeGreaterThan(assistRadiusPx("mouse"));
    expect(assistRadiusPx("pen")).toBe(assistRadiusPx("mouse"));
  });
});

describe("pickTarget and pickHighlight", () => {
  const groups = [{ key: "liver", label: "Liver" }];

  test("an HRA part is its organ group and lights that group", () => {
    const target = pickTarget({ ...LIVER, ontologyId: "UBERON:0002107" }, groups);
    expect(target).toEqual({
      kind: "part",
      label: "Liver",
      layer: "organs",
      system: "digestive",
      group: "liver",
      ontologyId: "UBERON:0002107",
    });
    expect(pickHighlight(target)).toEqual({ kind: "groups", ids: ["liver"] });
  });

  test("a BodyParts3D part is its system and lights the whole system", () => {
    const target = pickTarget(PELVIS, groups);
    expect(target).toEqual({
      kind: "part",
      label: "Musculoskeletal",
      layer: "skeleton",
      system: "musculoskeletal",
      group: null,
      ontologyId: null,
    });
    expect(pickHighlight(target)).toEqual({ kind: "system", ids: ["musculoskeletal"] });
  });

  test("an unassigned part lights nothing; the outline is the body", () => {
    expect(pickHighlight(pickTarget(part("organs", "unassigned"), []))).toBeNull();
    expect(pickTarget(null, groups)).toEqual({ kind: "body" });
    expect(pickHighlight({ kind: "body" })).toBeNull();
  });
});

describe("linkedRows", () => {
  const rows = markerRows(null);
  const ids = (target: Parameters<typeof linkedRows>[0], scheme: "hra" | "bodyparts3d") =>
    linkedRows(target, rows, scheme).map((row) => row.id);

  test("the HRA liver links the markers whose rows light the liver", () => {
    expect(ids(pickTarget(LIVER, []), "hra")).toEqual([
      "bm:BM-072",
      "bm:BM-140",
      "bm:BM-190",
      "bm:BM-200",
      "bm:BM-383",
      "bm:BM-123",
      "bm:BM-125",
      "bm:BM-130",
      "bm:BM-132",
      "bm:BM-346",
    ]);
  });

  test("BodyParts3D links by system; parts no row lights link nothing", () => {
    expect(ids(pickTarget(part("organs", "digestive"), []), "bodyparts3d")).toEqual([
      "bm:BM-064",
    ]);
    expect(ids(pickTarget(part("organs", "cardiovascular", "heart"), []), "hra")).toEqual(
      [],
    );
    expect(ids({ kind: "body" }, "hra")).toEqual([]);
  });
});

describe("linkedRows with vitals", () => {
  const organ = (system: Parameters<typeof part>[1], group: string) =>
    pickTarget(part("organs", system, group), []);
  const wearable = vitalRows(
    latestVitals(
      [
        "sleep.hr",
        "whoop.recovery.rhr",
        "sleep.hrv",
        "whoop.recovery.spo2",
        "google.daily-respiratory-rate",
        "sleep.score",
        "whoop.cycle.strain",
        "google.steps",
      ].map((stem) => ({ key: `${stem}.2026-10-15`, label: stem, value: 50, unit: "" })),
    ),
  );
  const ids = (
    target: ReturnType<typeof pickTarget>,
    rows: Parameters<typeof linkedRows>[1],
    scheme: "hra" | "bodyparts3d" = "hra",
  ) => linkedRows(target, rows, scheme).map((row) => row.id);

  test("wearable measures link to their organ, HRV to the heart and the brain", () => {
    expect(ids(organ("cardiovascular", "heart"), wearable)).toEqual([
      "vital:heartRate",
      "vital:rhr",
      "vital:hrv",
      "vital:strain",
    ]);
    expect(ids(organ("nervous", "brain"), wearable)).toEqual([
      "vital:hrv",
      "vital:sleep",
    ]);
    expect(ids(organ("respiratory", "lung"), wearable)).toEqual([
      "vital:spo2",
      "vital:respiration",
    ]);
  });

  test("the secondary link needs the heart itself, not its whole system", () => {
    expect(
      ids(pickTarget(part("organs", "cardiovascular"), []), wearable, "bodyparts3d"),
    ).toEqual(["vital:heartRate", "vital:rhr", "vital:strain"]);
  });

  test("the synthetic body's heart and lungs list its person's own rates", () => {
    const rate = { day: "2026-10-15", source: "Synthetic person 1" };
    const rows = [
      ...markerRows(null),
      ...cohortVitalRows({
        heart: { ...rate, perMinute: 72, vital: "heartRate" },
        breath: { ...rate, perMinute: 14, vital: "respiration" },
      }),
    ];
    expect(ids(organ("cardiovascular", "heart"), rows)).toEqual(["vital:heartRate"]);
    expect(ids(organ("respiratory", "lung"), rows)).toEqual(["vital:respiration"]);
    // With the demo person's card under the body, the heart's card lists that number too (#1317).
    const beside = [...rows, ...demoRestingRows(54)];
    expect(ids(organ("cardiovascular", "heart"), beside)).toEqual([
      "vital:heartRate",
      "vital:rhr:demo",
    ]);
    expect(ids(organ("respiratory", "lung"), beside)).toEqual(["vital:respiration"]);
  });
});

describe("pickHighlights", () => {
  test("an HRA pick lights its group on HRA and its whole system on BodyParts3D", () => {
    expect(pickHighlights(pickTarget(LIVER, []), "hra")).toEqual({
      hra: { kind: "groups", ids: ["liver"] },
      bodyparts3d: { kind: "system", ids: ["digestive"] },
    });
  });

  test("a BodyParts3D pick has no group to light on HRA", () => {
    expect(pickHighlights(pickTarget(PELVIS, []), "bodyparts3d")).toEqual({
      hra: null,
      bodyparts3d: { kind: "system", ids: ["musculoskeletal"] },
    });
  });

  test("unassigned parts and the body outline light nothing anywhere", () => {
    expect(pickHighlights(pickTarget(part("organs", "unassigned"), []), "hra")).toEqual({
      hra: null,
      bodyparts3d: null,
    });
    expect(pickHighlights({ kind: "body" }, "hra")).toEqual({
      hra: null,
      bodyparts3d: null,
    });
  });
});

describe("pickVisible", () => {
  const liver = pickTarget(LIVER, []);

  test("a part is visible while its layer draws and its toggles are on", () => {
    expect(pickVisible(liver, 3, LAYERS, [])).toBe(true);
    expect(pickVisible(pickTarget(PELVIS, []), 2, LAYERS, [])).toBe(true);
  });

  test("toggling its layer or system off hides it", () => {
    expect(pickVisible(liver, 3, { ...LAYERS, organs: false }, [])).toBe(false);
    expect(pickVisible(liver, 3, LAYERS, ["digestive"])).toBe(false);
    expect(pickVisible(liver, 3, LAYERS, ["nervous"])).toBe(true);
  });

  test("moving the slider past or before its layer hides it", () => {
    // Organs appear from depth 2; muscle is gone by the organ stop.
    expect(pickVisible(liver, 1, LAYERS, [])).toBe(false);
    expect(pickVisible(pickTarget(BICEPS, []), 3, LAYERS, [])).toBe(false);
    expect(pickVisible(pickTarget(BICEPS, []), 1, LAYERS, [])).toBe(true);
  });

  test("the body outline never goes away", () => {
    expect(
      pickVisible(
        { kind: "body" },
        3,
        { muscle: false, skeleton: false, organs: false },
        [],
      ),
    ).toBe(true);
  });
});
