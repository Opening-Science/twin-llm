import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { ATLASES } from "@/packages/anatomy/manifest";
import { NERVE_ATTRIBUTION } from "@/packages/anatomy/nerves";

import {
  AnatomyControls,
  type AnatomyPart,
  type ApartControl,
  AtlasCredit,
} from "./anatomy-controls";
import {
  ANATOMY_CHANGES_NOTE,
  CT_REFERENCE_CREDIT,
  ATLAS_COVERAGE_NOTE,
  TAKE_APART_COVERAGE_NOTE,
  TAKE_APART_NEEDS_BODYPARTS3D,
  TAKE_APART_NEEDS_HRA,
  ANATOMY_FIT_FAILED,
  ANATOMY_NOT_IN_ATLAS,
  CT_REFERENCE_LINK_MISSING,
  CT_REFERENCE_NOTE,
  TAKE_APART,
  TAKE_APART_MIXED_BONES,
  TAKE_APART_NECK_NOTE,
  TAKE_APART_SOURCES,
  TAKE_APART_MIXED_BONES_NO_RIBCAGE,
  TAKE_APART_RESET,
  TAKE_APART_STOP_NAMES,
  ANATOMY_FITTED_CHANGES_NOTE,
  ANATOMY_LOAD_ERROR,
  ANATOMY_NOT_INSTALLED,
  ANATOMY_TYPICAL_NOTE,
  anatomyFitNote,
  depthValueText,
  FIT_ATLAS_TOGGLE,
  HIGHLIGHT_HIDDEN,
  HIGHLIGHT_SYSTEMS_ONLY,
  VESSELS_CREDIT,
} from "./anatomy-copy";
import { initialAnatomyState, type AnatomyState } from "./anatomy-state";
import {
  DEMO_FIT_NOTE,
  DEMO_FIT_NOTE_UNPOSED,
  DEMO_FITTED_NOTE,
  DEMO_TYPICAL_NOTE,
} from "./demo-copy";
import { highlightOptions, highlightValue } from "./highlight-options";
import { type TakeApartSource } from "./take-apart-pieces";
import {
  type ApartMissing,
  createTakeApartStore,
  TAKE_APART_START,
} from "./take-apart-store";
import { TakeApartCredits } from "./take-apart-slider";

const ALL_INSTALLED = { bodyparts3d: true, "hra-f": true, "hra-m": true } as const;

const render = (
  state: AnatomyState,
  installed: Record<"bodyparts3d" | "hra-f" | "hra-m", boolean> | null = ALL_INSTALLED,
): string =>
  renderToStaticMarkup(
    createElement(AnatomyControls, {
      state,
      installed,
      dispatch: () => undefined,
      onInteract: () => undefined,
    }),
  ).replaceAll("&#x27;", "'");

const ready = (
  overrides: Partial<Extract<AnatomyState["load"], { kind: "ready" }>> = {},
) => ({
  kind: "ready" as const,
  presentLayers: ["muscle", "skeleton", "organs"] as const,
  systems: ["cardiovascular", "nervous"] as const,
  partSystems: ["musculoskeletal", "cardiovascular", "nervous"] as const,
  groups: [] as const,
  parts: [] as const,
  anchor: "hips" as const,
  fitOk: true,
  ...overrides,
});

describe("AnatomyControls", () => {
  test("the slider spans 0..3 and names the current stop", () => {
    const html = render({ ...initialAnatomyState, targetDepth: 2 });
    expect(html).toContain('type="range"');
    expect(html).toContain('min="0"');
    expect(html).toContain('max="3"');
    expect(html).toContain('aria-valuetext="Skeleton"');
    expect(html).toContain('aria-pressed="true">Skeleton</button>');
    expect(html).toContain('aria-pressed="false">Body</button>');
  });

  test("the HRA female offers its glass sheets as parts to hide; other atlases do not", () => {
    const groups = [
      { key: "mammarygland", label: "Mammary gland" },
      { key: "uterus", label: "Uterus" },
    ] as const;
    const female = render({
      ...initialAnatomyState,
      atlasId: "hra-f",
      hiddenGroups: ["mammarygland"],
      load: ready({ groups }),
    });
    expect(female).toMatch(/<input type="checkbox"\/>Mammary gland<\/label>/);
    expect(female).not.toMatch(/>Uterus<\/label>/);
    const male = render({
      ...initialAnatomyState,
      atlasId: "hra-m",
      load: ready({ groups }),
    });
    expect(male).not.toContain(">Mammary gland</label>");
  });

  test("aria-valuetext names the two neighbours between stops", () => {
    expect(depthValueText(1.5)).toBe("Between muscle and skeleton");
    expect(render({ ...initialAnatomyState, targetDepth: 0.4 })).toContain(
      'aria-valuetext="Between body and muscle"',
    );
  });

  test("before anything is requested there is no credit and no fit note", () => {
    const html = render(initialAnatomyState);
    expect(html).not.toContain(ANATOMY_TYPICAL_NOTE);
    expect(html).not.toContain(ATLASES.bodyparts3d.attribution);
  });

  test("a ready atlas shows the fit note, the typical note and the credit", () => {
    const html = render({
      ...initialAnatomyState,
      requested: true,
      targetDepth: 1,
      load: ready(),
    });
    expect(html).toContain(anatomyFitNote("hips"));
    expect(html).toContain(ANATOMY_TYPICAL_NOTE);
    expect(html).toContain(ATLASES.bodyparts3d.attribution);
    expect(html).toContain(ANATOMY_CHANGES_NOTE);
    expect(html).toContain('href="https://creativecommons.org/licenses/by/4.0/"');
    expect(html).toContain('aria-pressed="true">Cardiovascular</button>');
    expect(html).toContain('aria-pressed="true">Nervous</button>');
  });

  test("a bbox fit says it centred on the outline; a failed fit says so", () => {
    expect(
      render({
        ...initialAnatomyState,
        requested: true,
        targetDepth: 3,
        load: ready({ anchor: "bbox" }),
      }),
    ).toContain(anatomyFitNote("bbox"));
    expect(
      render({
        ...initialAnatomyState,
        requested: true,
        targetDepth: 3,
        load: ready({ fitOk: false }),
      }),
    ).toContain(ANATOMY_FIT_FAILED);
  });

  test("loading shows a percentage, an error offers a retry", () => {
    expect(
      render({
        ...initialAnatomyState,
        requested: true,
        load: { kind: "loading", percent: 42 },
      }),
    ).toContain('<p>Loading reference anatomy…<span aria-hidden="true"> 42%</span></p>');
    const error = render({
      ...initialAnatomyState,
      requested: true,
      load: { kind: "error" },
    });
    expect(error).toContain(ANATOMY_LOAD_ERROR);
    expect(error).toContain(">Try again</button>");
  });

  test("a missing atlas disables the slider and marks the option", () => {
    const html = render(initialAnatomyState, {
      bodyparts3d: false,
      "hra-f": true,
      "hra-m": true,
    });
    expect(html).toContain(ANATOMY_NOT_INSTALLED);
    expect(html).toMatch(/type="range"[^>]*disabled=""/);
    expect(html).toContain("BodyParts3D · male donor · 10 MB (not installed)");
    expect(html.match(/type="checkbox"[^>]*disabled=""/g)?.length).toBe(3);
  });

  test("HRA explains its coverage and the layers it does not have", () => {
    const html = render({
      ...initialAnatomyState,
      atlasId: "hra-f",
      requested: true,
      targetDepth: 3,
      load: ready({ presentLayers: ["muscle", "organs"] }),
    });
    expect(html).toContain(
      "Almost no muscle in this atlas. Partial skeleton: no skull, ribs, arms or hands.",
    );
    expect(html).toContain("Skeleton: Not in this atlas.");
    expect(html).toContain(ATLASES["hra-f"].attribution);
  });

  test("hidden systems render unpressed", () => {
    const html = render({
      ...initialAnatomyState,
      requested: true,
      hiddenSystems: ["nervous"],
      load: ready(),
    });
    expect(html).toContain('aria-pressed="false">Nervous</button>');
  });

  const demoHtml = (posed?: boolean) =>
    renderToStaticMarkup(
      createElement(AnatomyControls, {
        state: {
          ...initialAnatomyState,
          requested: true,
          targetDepth: 2,
          load: ready({ anchor: "bbox" }),
        },
        installed: ALL_INSTALLED,
        dispatch: () => undefined,
        onInteract: () => undefined,
        envelope: "demo",
        ...(posed === undefined ? {} : { posed }),
      }),
    ).replaceAll("&#x27;", "'");

  test("inside the demo body the notes say synthetic and bbox, never 'scanned person'", () => {
    const html = demoHtml(true);
    expect(anatomyFitNote("bbox", "demo", true)).toBe(
      "Reference anatomy from a donor atlas, scaled to the demo body's height and centred on its outline. The demo body is posed to the atlas's stance, its feet over the atlas's feet. The hips are not aligned.",
    );
    expect(html).toContain(DEMO_FIT_NOTE);
    expect(html).toContain(DEMO_TYPICAL_NOTE);
    expect(html).not.toContain(ANATOMY_TYPICAL_NOTE);
    expect(html).not.toContain("scanned person");
    expect(html).toContain(ATLASES.bodyparts3d.attribution);
  });

  test("a demo body that is not posed (the static fallback) never claims the stance", () => {
    expect(anatomyFitNote("bbox", "demo")).toBe(DEMO_FIT_NOTE_UNPOSED);
    expect(DEMO_FIT_NOTE_UNPOSED).not.toContain("stance");
    for (const html of [demoHtml(), demoHtml(false)]) {
      expect(html).toContain(DEMO_FIT_NOTE_UNPOSED);
      expect(html).not.toContain("stance");
    }
  });

  const fittedHtml = (
    fitted: Readonly<{ available: boolean; shown: boolean }> | undefined,
    fitAtlas = false,
  ) =>
    renderToStaticMarkup(
      createElement(AnatomyControls, {
        state: {
          ...initialAnatomyState,
          requested: true,
          targetDepth: 2,
          atlasId: "hra-f",
          fitAtlas,
          load: ready({ anchor: fitted?.shown ? "body" : "bbox" }),
        },
        installed: ALL_INSTALLED,
        dispatch: () => undefined,
        onInteract: () => undefined,
        envelope: "demo",
        posed: !fitted?.shown,
        ...(fitted === undefined ? {} : { fitted }),
      }),
    ).replaceAll("&#x27;", "'");

  test("'Fit atlas to body' is hidden, with no error, where no fitted file is made", () => {
    for (const html of [
      fittedHtml(undefined),
      fittedHtml({ available: false, shown: false }),
    ]) {
      expect(html).not.toContain(FIT_ATLAS_TOGGLE);
      expect(html).not.toContain("Blender");
      expect(html).toContain(DEMO_FIT_NOTE);
    }
  });

  test("offered unticked by default; ticked, the notes say how it was refitted", () => {
    const off = fittedHtml({ available: true, shown: false });
    expect(off).toContain(FIT_ATLAS_TOGGLE);
    const toggle = (html: string) =>
      /<input[^>]*>Fit atlas to body/.exec(html)?.[0] ?? "";
    expect(toggle(off)).not.toContain("checked");
    expect(off).toContain(ANATOMY_CHANGES_NOTE);

    const on = fittedHtml({ available: true, shown: true }, true);
    expect(toggle(on)).toContain("checked");
    expect(on).toContain(DEMO_FITTED_NOTE);
    expect(on).not.toContain(DEMO_FIT_NOTE);
    expect(on).toContain(ANATOMY_FITTED_CHANGES_NOTE);
    expect(on).toContain(ATLASES["hra-f"].attribution);
    expect(DEMO_FITTED_NOTE).toContain("limb by limb in Blender");
    expect(DEMO_FITTED_NOTE).toContain("keeping its length");
    expect(DEMO_FITTED_NOTE).toContain("unposed");
    expect(DEMO_FITTED_NOTE).toContain("each palm to face the same way");
    expect(ANATOMY_FITTED_CHANGES_NOTE).toContain("bone lengths kept");
  });
});

describe("highlight picker", () => {
  const HRA_GROUPS = [
    { key: "liver", label: "Liver" },
    { key: "heart", label: "Heart" },
    { key: "smallintestine", label: "Small intestine" },
  ] as const;

  test("options: none, systems in atlas order, then HRA groups by name", () => {
    expect(
      highlightOptions({
        partSystems: ["metabolic", "musculoskeletal"],
        groups: HRA_GROUPS,
      }).map((option) => [option.value, option.label, option.section]),
    ).toEqual([
      ["none", "None", "none"],
      ["system:metabolic", "Metabolic", "systems"],
      ["system:musculoskeletal", "Musculoskeletal", "systems"],
      ["group:heart", "Heart", "groups"],
      ["group:liver", "Liver", "groups"],
      ["group:smallintestine", "Small intestine", "groups"],
    ]);
  });

  test("each option carries the highlight its value names", () => {
    const options = highlightOptions({ partSystems: ["metabolic"], groups: HRA_GROUPS });
    for (const option of options) {
      expect(highlightValue(option.highlight)).toBe(option.value);
    }
    expect(options.find((option) => option.value === "group:liver")?.highlight).toEqual({
      kind: "groups",
      ids: ["liver"],
    });
    expect(highlightOptions(null).map((option) => option.value)).toEqual(["none"]);
  });

  test("renders only once the atlas is ready, with the current choice selected", () => {
    expect(render({ ...initialAnatomyState, requested: true })).not.toContain(
      ">Highlight<",
    );
    const html = render({
      ...initialAnatomyState,
      requested: true,
      load: ready({ groups: HRA_GROUPS }),
      highlight: { kind: "groups", ids: ["liver"] },
    });
    expect(html).toContain(">Highlight</label>");
    expect(html).toContain('<optgroup label="Body systems">');
    expect(html).toContain('<optgroup label="Organs">');
    expect(html).toContain('<option value="group:liver" selected="">Liver</option>');
    expect(html).not.toContain(HIGHLIGHT_HIDDEN);
    expect(html).not.toContain(HIGHLIGHT_SYSTEMS_ONLY);
  });

  test("groups with the same name are one option lighting every key", () => {
    const options = highlightOptions({
      partSystems: ["metabolic"],
      groups: [
        { key: "liverducts", label: "Liver ducts" },
        { key: "liver", label: "Liver" },
        { key: "ductsliver", label: "Liver ducts" },
      ],
    }).filter((option) => option.section === "groups");
    expect(options).toEqual([
      {
        value: "group:liver",
        label: "Liver",
        section: "groups",
        highlight: { kind: "groups", ids: ["liver"] },
      },
      {
        value: "group:liverducts+ductsliver",
        label: "Liver ducts",
        section: "groups",
        highlight: { kind: "groups", ids: ["liverducts", "ductsliver"] },
      },
    ]);
  });

  test("a highlight from a biomarker row shows as its own option, not None", () => {
    const html = render({
      ...initialAnatomyState,
      requested: true,
      load: ready({ groups: HRA_GROUPS }),
      highlight: { kind: "groups", ids: ["liver", "gallbladder"] },
      highlightFrom: {
        id: "bm:BM-123",
        label: "From biomarker: Gamma-GT (GGT)",
        highlights: {
          hra: { kind: "groups", ids: ["liver", "gallbladder"] },
          bodyparts3d: { kind: "system", ids: ["metabolic"] },
        },
      },
    });
    expect(html).toContain(
      '<option value="from:bm:BM-123" selected="">From biomarker: Gamma-GT (GGT)</option>',
    );
    expect(html).toContain('<option value="none">None</option>');
    // A row that lights nothing has no option of its own.
    const unlit = render({
      ...initialAnatomyState,
      requested: true,
      load: ready({ groups: HRA_GROUPS }),
      highlightFrom: {
        id: "bm:BM-107",
        label: "From biomarker: Ferritin",
        highlights: { hra: null, bodyparts3d: null },
      },
    });
    expect(unlit).not.toContain("From biomarker");
    expect(unlit).toContain('<option value="none" selected="">None</option>');
  });

  test("says the highlight is hidden only when a toggle hides every lit part", () => {
    const lit = {
      ...initialAnatomyState,
      requested: true,
      load: ready({
        groups: HRA_GROUPS,
        parts: [
          { layer: "organs", system: "metabolic", group: "liver" },
          { layer: "organs", system: "cardiovascular", group: "heart" },
        ],
      }),
      highlight: { kind: "groups", ids: ["liver"] },
    } as const;
    expect(render(lit)).not.toContain(HIGHLIGHT_HIDDEN);
    expect(render({ ...lit, hiddenSystems: ["metabolic"] })).toContain(HIGHLIGHT_HIDDEN);
    expect(render({ ...lit, hiddenSystems: ["cardiovascular"] })).not.toContain(
      HIGHLIGHT_HIDDEN,
    );
    expect(
      render({ ...lit, layers: { muscle: true, skeleton: true, organs: false } }),
    ).toContain(HIGHLIGHT_HIDDEN);
  });

  test("BodyParts3D: systems only, and the copy says why", () => {
    const html = render({ ...initialAnatomyState, requested: true, load: ready() });
    expect(html).not.toContain('<optgroup label="Organs">');
    expect(html).toContain(
      '<option value="system:musculoskeletal">Musculoskeletal</option>',
    );
    expect(html).toContain(HIGHLIGHT_SYSTEMS_ONLY);
  });
});

describe("Organs view: organs only, no skin-and-bones switch", () => {
  test("the two-stop controls offer no switch in Organs view or Body view", () => {
    for (const targetDepth of [0, 3]) {
      const html = renderToStaticMarkup(
        createElement(AnatomyControls, {
          state: { ...initialAnatomyState, targetDepth },
          installed: ALL_INSTALLED,
          dispatch: () => undefined,
          onInteract: () => undefined,
          twoStop: true,
        }),
      );
      expect(html).not.toContain("Skin and bones");
      expect(html).not.toContain("Organs only");
      // The View group still renders, with the stop for this depth pressed.
      expect(html).toContain('role="group" aria-label="Body or organs"');
      const organs = targetDepth >= 1.5;
      expect(html).toContain(`aria-pressed="${organs}">Organs</button>`);
      expect(html).toContain(`aria-pressed="${!organs}">Body</button>`);
    }
  });
});

describe("Take apart (#935)", () => {
  const html = (
    available: boolean,
    t = 0,
    female = false,
    sources: readonly TakeApartSource[] = ["hra", "bodyparts3d", "s0859"],
  ) =>
    renderToStaticMarkup(
      createElement(AnatomyControls, {
        state: {
          ...initialAnatomyState,
          atlasId: "hra-m",
          requested: true,
          targetDepth: 3,
        },
        installed: ALL_INSTALLED,
        dispatch: () => undefined,
        onInteract: () => undefined,
        twoStop: true,
        apart: {
          available,
          store: createTakeApartStore({
            ...TAKE_APART_START,
            t,
            status: "ready",
            sources,
          }),
          female,
          reducedMotion: false,
        },
      }),
    );

  test("offered only when available, as a slider with its three stops named", () => {
    expect(html(false)).not.toContain(TAKE_APART);
    const offered = html(true);
    expect(offered).toContain('type="range"');
    expect(offered).toContain('aria-valuetext="Whole"');
    for (const name of Object.values(TAKE_APART_STOP_NAMES))
      expect(offered).toContain(name);
    expect(offered).not.toContain(TAKE_APART_RESET);
  });

  test("apart: Reset, and on the female her mixed bones and the neck note", () => {
    const apart = html(true, 0.5, true);
    expect(apart).toContain('aria-valuetext="Layers"');
    expect(apart).toContain(TAKE_APART_RESET);
    expect(apart).toContain(TAKE_APART_MIXED_BONES.replaceAll("'", "&#x27;"));
    expect(apart).toContain(TAKE_APART_NECK_NOTE);
    expect(apart).toContain("<summary");
    const his = html(true, 0.5, false);
    expect(his).not.toContain("pelvis and ribcage");
    // His vessels are BodyParts3D's too: the same note.
    expect(his).toContain(TAKE_APART_NECK_NOTE);
  });

  test("at 0 the atlas's partial skeleton note says the layers show a whole one", () => {
    expect(html(true)).toContain(ATLAS_COVERAGE_NOTE["hra-m"] ?? "missing");
    expect(html(true)).toContain(TAKE_APART_COVERAGE_NOTE);
    expect(html(false)).not.toContain(TAKE_APART_COVERAGE_NOTE);
  });

  test("her ribcage not loaded: the text says her ribs are BodyParts3D's, as drawn", () => {
    const without = html(true, 0.5, true, ["hra", "bodyparts3d"]);
    expect(without).toContain(
      TAKE_APART_MIXED_BONES_NO_RIBCAGE.replaceAll("'", "&#x27;"),
    );
    expect(without).not.toContain(TAKE_APART_MIXED_BONES.replaceAll("'", "&#x27;"));
    expect(without).toContain("Vessels, ribs, skull, spine and limbs");
  });
});

describe("Take apart on the untouched page: the male on BodyParts3D", () => {
  const html = (missing: ApartMissing) =>
    renderToStaticMarkup(
      createElement(AnatomyControls, {
        state: {
          ...initialAnatomyState,
          atlasId: "bodyparts3d",
          requested: true,
          targetDepth: 3,
        },
        installed: ALL_INSTALLED,
        dispatch: () => undefined,
        onInteract: () => undefined,
        twoStop: true,
        apart: {
          available: true,
          store: createTakeApartStore(TAKE_APART_START),
          female: false,
          reducedMotion: false,
          missing,
        },
      }),
    ).replaceAll("&#x27;", "'");

  test("the slider is offered there too", () => {
    expect(initialAnatomyState.atlasId).toBe("bodyparts3d");
    expect(html(null)).toContain(TAKE_APART);
    expect(html(null)).toContain('type="range"');
  });

  test("with the HRA atlas not installed, one line says so instead", () => {
    expect(html("hra")).not.toContain('type="range"');
    expect(html("hra")).toContain(TAKE_APART_NEEDS_HRA);
  });
});

describe("Take apart on HRA without BodyParts3D", () => {
  const html = (atlasId: "hra-m" | "hra-f", missing: ApartMissing) =>
    renderToStaticMarkup(
      createElement(AnatomyControls, {
        state: { ...initialAnatomyState, atlasId, requested: true, targetDepth: 3 },
        installed: { ...ALL_INSTALLED, bodyparts3d: missing !== "bodyparts3d" },
        dispatch: () => undefined,
        onInteract: () => undefined,
        twoStop: true,
        apart: {
          available: true,
          store: createTakeApartStore(TAKE_APART_START),
          female: atlasId === "hra-f",
          reducedMotion: false,
          missing,
        },
      }),
    ).replaceAll("&#x27;", "'");

  test("one line instead of the slider, and no promise of BodyParts3D's skeleton", () => {
    for (const atlasId of ["hra-m", "hra-f"] as const) {
      const without = html(atlasId, "bodyparts3d");
      expect(without).not.toContain('type="range"');
      expect(without).toContain(TAKE_APART_NEEDS_BODYPARTS3D);
      expect(without).not.toContain(TAKE_APART_COVERAGE_NOTE);
      // The atlas's own coverage note stays.
      expect(without).toContain(ATLAS_COVERAGE_NOTE[atlasId] ?? "missing");
    }
  });

  test("with BodyParts3D the slider and the note are as before", () => {
    const installed = html("hra-m", null);
    expect(installed).toContain('type="range"');
    expect(installed).toContain(TAKE_APART_COVERAGE_NOTE);
    expect(installed).not.toContain(TAKE_APART_NEEDS_BODYPARTS3D);
  });
});

describe("BodyParts3D's vessels in HRA female: both credits", () => {
  const credit = (vesselsShown: boolean) =>
    renderToStaticMarkup(
      createElement(AtlasCredit, { atlasId: "hra-f", fittedShown: false, vesselsShown }),
    ).replaceAll("&#x27;", "'");

  test("the stage credit names BodyParts3D only while its vessels show", () => {
    expect(credit(true)).toContain(ATLASES["hra-f"].attribution);
    expect(credit(true)).toContain(VESSELS_CREDIT);
    expect(VESSELS_CREDIT).toContain(ATLASES.bodyparts3d.attribution);
    expect(credit(false)).not.toContain(VESSELS_CREDIT);
  });

  test("the panel credit does the same", () => {
    const html = renderToStaticMarkup(
      createElement(AnatomyControls, {
        state: {
          ...initialAnatomyState,
          atlasId: "hra-f",
          requested: true,
          targetDepth: 3,
        },
        installed: ALL_INSTALLED,
        dispatch: () => undefined,
        onInteract: () => undefined,
        vesselsShown: true,
      }),
    ).replaceAll("&#x27;", "'");
    expect(html).toContain(VESSELS_CREDIT);
  });
});

describe("the atlas's notes show only while the atlas does (#1289)", () => {
  const status = (ct: boolean, load: AnatomyState["load"]) =>
    renderToStaticMarkup(
      createElement(AnatomyControls, {
        state: { ...initialAnatomyState, requested: true, targetDepth: 3, load },
        installed: ALL_INSTALLED,
        dispatch: () => undefined,
        onInteract: () => undefined,
        twoStop: true,
        part: "notes",
        ct: {
          available: true,
          on: ct,
          onChange: () => undefined,
          onHeart: null,
          failed: false,
          linkMissing: false,
        },
      }),
    );
  const notes = (
    options: Readonly<{
      ct?: boolean;
      depth?: number;
      drawn?: boolean;
      compact?: boolean;
      linkMissing?: boolean;
    }>,
  ) => {
    const html = renderToStaticMarkup(
      createElement(AnatomyControls, {
        state: {
          ...initialAnatomyState,
          atlasId: "hra-f",
          bodySex: "male",
          requested: true,
          targetDepth: options.depth ?? 3,
          atlasDrawn: options.drawn ?? false,
          load: ready({ presentLayers: ["organs"], anchor: "bbox" }),
        },
        installed: ALL_INSTALLED,
        dispatch: () => undefined,
        onInteract: () => undefined,
        envelope: "demo",
        twoStop: true,
        compact: options.compact ?? false,
        ct: {
          available: true,
          on: options.ct ?? false,
          onChange: () => undefined,
          onHeart: null,
          failed: false,
          linkMissing: options.linkMissing ?? false,
        },
      }),
    ).replaceAll("&#x27;", "'");
    return {
      fit: html.includes("Reference anatomy from a donor atlas"),
      typical: html.includes(DEMO_TYPICAL_NOTE),
      missing: html.includes(ANATOMY_NOT_IN_ATLAS),
      coverage: html.includes(ATLAS_COVERAGE_NOTE["hra-f"] ?? "no note"),
      ct: html.includes(CT_REFERENCE_NOTE),
      linkMissing: html.includes(CT_REFERENCE_LINK_MISSING),
    };
  };
  const all = {
    fit: true,
    typical: true,
    missing: true,
    coverage: true,
    ct: false,
    linkMissing: false,
  };
  const none = {
    fit: false,
    typical: false,
    missing: false,
    coverage: false,
    ct: false,
    linkMissing: false,
  };

  test("a link to a CT reference that is not here says so while the atlas shows", () => {
    expect(notes({ linkMissing: true }).linkMissing).toBe(true);
    expect(notes({}).linkMissing).toBe(false);
    // Back on Body the atlas is gone, and the line with it.
    expect(notes({ linkMissing: true, depth: 0 }).linkMissing).toBe(false);
  });

  test("Organs shows them, in full screen and on the page", () => {
    expect(notes({})).toEqual(all);
    expect(notes({ compact: true })).toEqual(all);
  });

  test("the CT reference shows its own note alone", () => {
    expect(notes({ ct: true })).toEqual({ ...none, ct: true });
    expect(notes({ ct: true, compact: true })).toEqual({ ...none, ct: true });
  });

  test("a load the CT reference cut short, or one that failed, is not told under it", () => {
    const loading = { kind: "loading", percent: 40 } as const;
    expect(status(false, loading)).toContain("40%");
    expect(status(true, loading)).not.toContain("40%");
    expect(status(false, { kind: "error" })).toContain(ANATOMY_LOAD_ERROR);
    expect(status(true, { kind: "error" })).not.toContain(ANATOMY_LOAD_ERROR);
  });

  test("they stay until the sweep back to Body has drawn the last of the atlas", () => {
    expect(notes({ depth: 0, drawn: true })).toEqual(all);
    expect(notes({ depth: 0, drawn: true, ct: true })).toEqual({ ...none, ct: true });
  });

  test("back on Body they are gone, though the atlas stays loaded", () => {
    expect(notes({ depth: 0 })).toEqual(none);
    expect(notes({ depth: 0, compact: true })).toEqual(none);
  });
});

describe("full screen credits what is on screen", () => {
  const BODY = "The demo body's credit";
  const credits = (
    options: Readonly<{
      ct?: boolean;
      requested?: boolean;
      depth?: number;
      drawn?: boolean;
      compact?: boolean;
      load?: AnatomyState["load"];
    }>,
  ) => {
    const html = renderToStaticMarkup(
      createElement(AnatomyControls, {
        state: {
          ...initialAnatomyState,
          atlasId: "hra-f",
          requested: options.requested ?? true,
          targetDepth: options.depth ?? 3,
          atlasDrawn: options.drawn ?? false,
          load: options.load ?? initialAnatomyState.load,
        },
        installed: ALL_INSTALLED,
        dispatch: () => undefined,
        onInteract: () => undefined,
        twoStop: true,
        compact: options.compact ?? false,
        ct: {
          available: true,
          on: options.ct ?? false,
          onChange: () => undefined,
          onHeart: null,
          failed: false,
          linkMissing: false,
        },
        bodyCredit: createElement("p", null, BODY),
      }),
    ).replaceAll("&#x27;", "'");
    return {
      atlas: html.includes(ATLASES["hra-f"].attribution),
      ct: html.includes(CT_REFERENCE_CREDIT),
      body: html.includes(BODY),
      nerves: html.includes(NERVE_ATTRIBUTION),
    };
  };
  const only = (...shown: readonly string[]) => ({
    atlas: shown.includes("atlas"),
    ct: shown.includes("ct"),
    body: shown.includes("body"),
    nerves: shown.includes("nerves"),
  });

  test("the demo body and its atlas, each with its own credit", () => {
    expect(credits({})).toEqual(only("atlas", "body"));
  });

  test("the body alone before any atlas is asked for", () => {
    expect(credits({ requested: false, depth: 0 })).toEqual(only("body"));
  });

  test("the body alone again after going back from Organs to Body", () => {
    const load = ready({ groups: [{ key: "brachialplexus", label: "Brachial plexus" }] });
    // The licence asks for the credit as long as any of the atlas is drawn.
    expect(credits({ load, depth: 0, drawn: true })).toEqual(
      only("atlas", "body", "nerves"),
    );
    expect(credits({ load, depth: 0 })).toEqual(only("body"));
  });

  test("the CT reference alone while it stands in for both", () => {
    expect(credits({ ct: true })).toEqual(only("ct"));
    expect(credits({ ct: true, requested: false }).ct).toBe(true);
  });

  test("none beside the page's own", () => {
    expect(credits({ compact: true })).toEqual(only());
  });

  test("the nerves' own credit while the loaded atlas has them", () => {
    const load = ready({ groups: [{ key: "brachialplexus", label: "Brachial plexus" }] });
    expect(credits({ load })).toEqual(only("atlas", "body", "nerves"));
    expect(credits({ load, ct: true })).toEqual(only("ct"));
  });
});

describe("AnatomyControls parts (View in the panel's second face)", () => {
  const renderPart = (part: AnatomyPart, state: AnatomyState, apart?: ApartControl) =>
    renderToStaticMarkup(
      createElement(AnatomyControls, {
        state,
        installed: ALL_INSTALLED,
        dispatch: () => undefined,
        onInteract: () => undefined,
        twoStop: true,
        part,
        apart,
      }),
    );

  test("only the switch and the slider are pinned; notes and credits scroll", () => {
    const store = createTakeApartStore();
    store.set({ t: 0.5, status: "ready", count: 3, sources: ["hra", "bodyparts3d"] });
    const apart = { available: true, store, female: true, reducedMotion: false };
    const state = { ...initialAnatomyState, requested: true };
    const top = renderPart("top", state, apart);
    expect(top).toContain('aria-label="Body or organs"');
    expect(top).toContain('type="range"');
    for (const scrolled of ['aria-live="polite"', TAKE_APART_NECK_NOTE, "<details"])
      expect(top).not.toContain(scrolled);
    const notes = renderPart("notes", state, apart);
    expect(notes).toContain('aria-live="polite"');
    expect(notes).toContain(TAKE_APART_NECK_NOTE);
    // The page's one Source fold lists the pieces' credits; full screen has only this one.
    expect(notes).not.toContain("<details");
    expect(renderPart("all", state, apart)).toContain(`${TAKE_APART_SOURCES}</summary>`);
    const credits = () =>
      renderToStaticMarkup(createElement(TakeApartCredits, { store, female: true }));
    expect(credits().match(/<li>/g)).toHaveLength(2);
    expect(credits()).toContain("BodyParts3D");
    store.set({ t: 0 });
    expect(credits()).toBe("");
    expect(notes).not.toContain('type="range"');
    expect(notes).not.toContain("<section");
  });

  test("an atlas the pieces need is missing: said in the notes, and no slider", () => {
    const store = createTakeApartStore();
    const apart = {
      available: true,
      store,
      female: false,
      reducedMotion: false,
      missing: "bodyparts3d",
    } as const;
    const top = renderPart("top", initialAnatomyState, apart);
    expect(top).not.toContain('type="range"');
    expect(top).not.toContain("Take apart needs");
    expect(renderPart("notes", initialAnatomyState, apart)).toContain("Take apart needs");
  });

  test("the panel keeps Body and Organs and the notices, not the layers", () => {
    const top = renderPart("top", initialAnatomyState);
    const notes = renderPart("notes", initialAnatomyState);
    expect(top).toContain('aria-label="Body or organs"');
    expect(notes).toContain('aria-live="polite"');
    expect(top + notes).not.toContain("Layers and organ systems");
  });

  test("View holds the layers, open, without the stops or the notices", () => {
    const html = renderPart("view", initialAnatomyState);
    expect(html).not.toContain('aria-label="Body or organs"');
    expect(html).not.toContain('aria-live="polite"');
    expect(html).toContain('<details class="mt-3" open="">');
    expect(html).toContain("Layers and organ systems");
  });
});
