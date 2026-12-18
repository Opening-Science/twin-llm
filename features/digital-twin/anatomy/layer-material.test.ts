import { describe, expect, test } from "bun:test";
import {
  Color,
  DoubleSide,
  FrontSide,
  LessEqualDepth,
  NeverDepth,
  MeshBasicMaterial,
  MeshStandardMaterial,
  ShaderLib,
  type WebGLProgramParametersWithUniforms,
  type WebGLRenderer,
} from "three";

import {
  applyBoneVeil,
  attachLayerFade,
  BONE_VEIL,
  blendModeFor,
  createLayerMaterial,
  createLayerUniforms,
  HIGHLIGHT_INTENSITY,
  HIGHLIGHT_TINT,
  highlightTint,
  isHighlighted,
  LAYER_COLOURS,
  LAYER_FADE_CACHE_KEY,
  NEUTRAL_INTENSITY,
  OWN_HUE,
  OWN_HUE_INTENSITY,
  ownHueLift,
  applySweep,
  patchLayerFragment,
  patchLayerVertex,
  RIM_ONLY_FADE,
  setBlendMode,
  setHighlighted,
  vividLightness,
} from "./layer-material";
import { inGamut, oklchOfLinear } from "@/infrastructure/ui-kit/oklch-contrast";

import { BRAND_PALETTE } from "../twin-palette";

/** The dark theme's ring, as the twin palette hands it to the highlight. */
const HIGHLIGHT_COLOUR = BRAND_PALETTE.dark.ring;

const count = (haystack: string, needle: string): number =>
  haystack.split(needle).length - 1;

const compile = (material: MeshStandardMaterial) => {
  const shader = {
    uniforms: {},
    fragmentShader: ShaderLib.standard.fragmentShader,
    vertexShader: ShaderLib.standard.vertexShader,
  } as unknown as WebGLProgramParametersWithUniforms;
  material.onBeforeCompile(shader, {} as WebGLRenderer);
  return shader;
};

describe("three 0.184 shader anchors", () => {
  test("each anchor appears once, alphahash before normals and emissive", () => {
    const source = ShaderLib.standard.fragmentShader;
    expect(count(source, "#include <common>")).toBe(1);
    expect(count(source, "#include <alphahash_fragment>")).toBe(1);
    expect(count(source, "#include <emissivemap_fragment>")).toBe(1);
    expect(count(source, "#include <opaque_fragment>")).toBe(1);
    const alpha = source.indexOf("#include <alphahash_fragment>");
    expect(alpha).toBeLessThan(source.indexOf("#include <normal_fragment_begin>"));
    expect(alpha).toBeLessThan(source.indexOf("#include <emissivemap_fragment>"));
  });
});

describe("the Body ↔ Organs sweep (#985)", () => {
  test("the vertex shader passes each vertex's world height, after skinning", () => {
    const patched = patchLayerVertex(ShaderLib.standard.vertexShader);
    expect(count(patched, "varying float vTwinUp;")).toBe(1);
    expect(patched.indexOf("vTwinUp = ( modelMatrix")).toBeGreaterThan(
      patched.indexOf("#include <project_vertex>"),
    );
  });

  test("the fragment shader cuts at the line and is off unless asked", () => {
    const patched = patchLayerFragment(ShaderLib.standard.fragmentShader);
    expect(patched).toContain(
      "if ( uSweep.x > 0.5 && ( uSweep.y - vTwinUp ) * uSweep.w < 0.0 ) discard;",
    );
    const uniforms = createLayerUniforms(0);
    expect(uniforms.uSweep.value.x).toBe(0);
    applySweep(uniforms, { line: 1.2, soft: 0.02, keep: "above" });
    expect(uniforms.uSweep.value.toArray()).toEqual([1, 1.2, 0.02, -1]);
    applySweep(uniforms, null);
    expect(uniforms.uSweep.value.x).toBe(0);
  });
});

describe("patchLayerFragment", () => {
  test("injects the uniforms, the rim alpha and the rim glow exactly once", () => {
    const patched = patchLayerFragment(ShaderLib.standard.fragmentShader);
    expect(count(patched, "uniform float uLayerAlpha;")).toBe(1);
    expect(count(patched, "float twinRim = 0.0;")).toBe(1);
    // The rim glow, and the sweep's band (#985), each once.
    expect(count(patched, "totalEmissiveRadiance += uRimColor")).toBe(2);
    expect(patched.indexOf("float twinRim")).toBeLessThan(
      patched.indexOf("#include <alphahash_fragment>"),
    );
  });

  test("a rim-only layer gets a sharper rim and drops near-empty fragments", () => {
    const patched = patchLayerFragment(ShaderLib.standard.fragmentShader);
    const rimOnly = patched.indexOf("#ifdef TWIN_RIM_ONLY");
    expect(rimOnly).toBeGreaterThan(-1);
    expect(patched.slice(rimOnly)).toContain("pow( twinEdge, 3.0 )");
    expect(patched).toContain("pow( twinEdge, 2.2 )");
    const rimDiscard = patched.indexOf("if ( diffuseColor.a < 0.01 ) discard;");
    expect(rimDiscard).toBeGreaterThan(rimOnly);
  });

  test("throws by name when a chunk is missing", () => {
    expect(() => patchLayerFragment("#include <common>\nvoid main(){}")).toThrow(
      "layer-fade-anchor-missing:alphahash",
    );
  });
});

describe("attachLayerFade", () => {
  test("is idempotent: a second attach changes nothing", () => {
    const material = new MeshStandardMaterial();
    const first = createLayerUniforms(0.06);
    expect(attachLayerFade(material, first)).toBe(first);
    expect(attachLayerFade(material, createLayerUniforms(0))).toBe(first);
    const shader = compile(material);
    expect(count(shader.fragmentShader, "uniform float uLayerAlpha;")).toBe(1);
    expect(shader.uniforms.uLayerAlpha).toBe(first.uLayerAlpha);
    expect(material.customProgramCacheKey()).toContain(LAYER_FADE_CACHE_KEY);
  });

  test("skips materials without the standard shader", () => {
    expect(attachLayerFade(new MeshBasicMaterial(), createLayerUniforms(0))).toBeNull();
  });
});

describe("the bones seen through in the Organs view", () => {
  test("a soft, light layer: a faint fill and a soft line, never an opaque shell", () => {
    expect(BONE_VEIL.floor).toBeGreaterThan(0);
    expect(BONE_VEIL.floor).toBeLessThanOrEqual(0.1);
    expect(BONE_VEIL.peak).toBeGreaterThan(BONE_VEIL.floor);
    expect(BONE_VEIL.peak).toBeLessThanOrEqual(0.4);
    expect(BONE_VEIL.tint).toBeGreaterThan(0.5);
    expect(BONE_VEIL.tint).toBeLessThan(1);
  });

  test("puts the theme's bone token on the layer, with no rim glow of its own", () => {
    const uniforms = createLayerUniforms(0);
    expect(uniforms.uRimPeak.value).toBe(0.92);
    expect(uniforms.uVeil.value.w).toBe(0);
    const bone = new Color(BRAND_PALETTE.dark["twin-bone"]);
    applyBoneVeil(uniforms, bone);
    expect(uniforms.uGlassFloor.value).toBe(BONE_VEIL.floor);
    expect(uniforms.uRimPeak.value).toBe(BONE_VEIL.peak);
    expect(uniforms.uRimColor.value.getHex()).toBe(0);
    expect(uniforms.uVeil.value.toArray()).toEqual([
      bone.r,
      bone.g,
      bone.b,
      BONE_VEIL.tint,
    ]);
  });

  test("the bone token is lighter than the background in dark, darker in light", () => {
    const lightness = (hex: string) => {
      const c = new Color(hex);
      return oklchOfLinear([c.r, c.g, c.b])[0];
    };
    for (const theme of ["dark", "light"] as const) {
      const palette = BRAND_PALETTE[theme];
      const bone = lightness(palette["twin-bone"]);
      const background = lightness(palette.background);
      const foreground = lightness(palette.foreground);
      // Between the two, closer to neither: low contrast, never bright white.
      expect(bone).toBeGreaterThan(Math.min(background, foreground) + 0.15);
      expect(bone).toBeLessThan(Math.max(background, foreground) - 0.1);
    }
  });

  test("the veil recolours only a rim-only layer, under the glows, and is off by default", () => {
    const patched = patchLayerFragment(ShaderLib.standard.fragmentShader);
    expect(patched).toContain("mix( uGlassFloor, uRimPeak, twinRim )");
    const veil = patched.indexOf(
      "outgoingLight = mix( outgoingLight - totalEmissiveRadiance",
    );
    expect(veil).toBeGreaterThan(-1);
    expect(veil).toBeLessThan(patched.indexOf("#include <opaque_fragment>"));
    expect(patched.lastIndexOf("#ifdef TWIN_RIM_ONLY", veil)).toBeGreaterThan(
      patched.indexOf("#include <emissivemap_fragment>"),
    );
    expect(patched.slice(veil)).toContain("uVeil.a ) + totalEmissiveRadiance;");
  });

  test("leaves the organs' uniforms alone", () => {
    const organs = createLayerUniforms(0);
    applyBoneVeil(createLayerUniforms(0), new Color(BRAND_PALETTE.dark["twin-bone"]));
    expect(organs.uVeil.value.w).toBe(0);
    expect(organs.uRimPeak.value).toBe(0.92);
    expect(organs.uGlassFloor.value).toBe(0);
  });
});

describe("blend modes", () => {
  test("solid only when fully opaque and not faded; scan blends, atlas fades", () => {
    expect(blendModeFor({ alpha: 1, fade: 0, visible: true }, "atlas")).toBe("solid");
    expect(blendModeFor({ alpha: 1, fade: 0.5, visible: true }, "atlas")).toBe("fade");
    // A layer fading in (organs) blends too.
    expect(blendModeFor({ alpha: 0.4, fade: 0, visible: true }, "atlas")).toBe("fade");
    expect(blendModeFor({ alpha: 0.4, fade: 0, visible: true }, "scan")).toBe("blend");
  });

  test("a fully faded atlas layer is rim-only", () => {
    expect(blendModeFor({ alpha: 1, fade: 1, visible: true }, "atlas")).toBe("rim");
    expect(blendModeFor({ alpha: 0.3, fade: 1, visible: true }, "atlas")).toBe("rim");
    expect(blendModeFor({ alpha: 1, fade: RIM_ONLY_FADE, visible: true }, "atlas")).toBe(
      "rim",
    );
    expect(
      blendModeFor({ alpha: 1, fade: RIM_ONLY_FADE - 0.01, visible: true }, "atlas"),
    ).toBe("fade");
    // The scan keeps its own blended glass at every fade.
    expect(blendModeFor({ alpha: 1, fade: 1, visible: true }, "scan")).toBe("blend");
  });

  test("rim mode blends after the opaque layers and compiles the rim-only shader", () => {
    const material = createLayerMaterial({
      colour: "#b5584e",
      vertexColors: true,
      uniforms: createLayerUniforms(0),
    });
    const start = material.version;
    expect(setBlendMode(material, "rim")).toBe(true);
    expect(material.version).toBe(start + 1);
    expect(material.transparent).toBe(true);
    expect(material.depthWrite).toBe(false);
    expect(material.side).toBe(FrontSide);
    expect(material.depthFunc).toBe(LessEqualDepth);
    expect(material.defines).toHaveProperty("TWIN_RIM_ONLY");
    expect(material.defines).toHaveProperty("STANDARD");

    expect(setBlendMode(material, "fade")).toBe(true);
    expect(material.defines).not.toHaveProperty("TWIN_RIM_ONLY");

    setBlendMode(material, "rim");
    expect(setBlendMode(material, "solid")).toBe(true);
    expect(material.defines).not.toHaveProperty("TWIN_RIM_ONLY");
    expect(material.transparent).toBe(false);
    expect(material.depthWrite).toBe(true);
  });

  test("setBlendMode recompiles only on a change and restores the original side", () => {
    const material = new MeshStandardMaterial({ side: DoubleSide });
    attachLayerFade(material, createLayerUniforms(0.06));
    const start = material.version;
    expect(setBlendMode(material, "solid")).toBe(false);
    expect(material.version).toBe(start);

    expect(setBlendMode(material, "blend")).toBe(true);
    expect(material.version).toBe(start + 1);
    expect(material.transparent).toBe(true);
    expect(material.depthWrite).toBe(false);
    expect(material.side).toBe(FrontSide);

    expect(setBlendMode(material, "blend")).toBe(false);
    expect(material.version).toBe(start + 1);

    expect(setBlendMode(material, "solid")).toBe(true);
    expect(material.transparent).toBe(false);
    expect(material.depthWrite).toBe(true);
    expect(material.side).toBe(DoubleSide);
  });

  test("fade mode blends at the real alpha over its pre-pass depth, never dithers", () => {
    const material = createLayerMaterial({
      colour: "#b5584e",
      vertexColors: true,
      uniforms: createLayerUniforms(0),
    });
    setBlendMode(material, "fade");
    expect(material.alphaHash).toBe(false);
    expect(material.transparent).toBe(true);
    expect(material.depthWrite).toBe(false);
    // LessEqual lets the colour pass through where its own pre-pass wrote depth.
    expect(material.depthFunc).toBe(LessEqualDepth);
    expect(material.vertexColors).toBe(true);

    setBlendMode(material, "solid");
    expect(material.transparent).toBe(false);
    expect(material.depthWrite).toBe(true);
  });

  test("solid restores the depth test the material arrived with", () => {
    const material = new MeshStandardMaterial({ depthFunc: NeverDepth });
    attachLayerFade(material, createLayerUniforms(0));
    setBlendMode(material, "fade");
    expect(material.depthFunc).toBe(LessEqualDepth);
    setBlendMode(material, "solid");
    expect(material.depthFunc).toBe(NeverDepth);
  });

  test("no mode turns on alpha-hash dithering", () => {
    const material = createLayerMaterial({
      colour: "#e8dfcc",
      vertexColors: false,
      uniforms: createLayerUniforms(0),
    });
    for (const mode of ["fade", "rim", "blend", "solid"] as const) {
      setBlendMode(material, mode);
      expect(material.alphaHash).toBe(false);
    }
  });

  test("solid restores a material that arrived transparent", () => {
    const material = new MeshStandardMaterial({ transparent: true, opacity: 0.8 });
    attachLayerFade(material, createLayerUniforms(0.06));
    setBlendMode(material, "blend");
    setBlendMode(material, "solid");
    expect(material.transparent).toBe(true);
    expect(material.alphaHash).toBe(false);
  });
});

const oklch = (colour: Color) => oklchOfLinear([colour.r, colour.g, colour.b]);

describe("highlightTint", () => {
  const rings = [BRAND_PALETTE.light.ring, BRAND_PALETTE.dark.ring];

  test("lights the pale cream brain a clear blue, not grey", () => {
    for (const ring of rings) {
      const [, chroma, hue] = oklch(
        highlightTint(new Color(LAYER_COLOURS.nervous), new Color(ring)),
      );
      const [, , ringHue] = oklch(new Color(ring));
      expect(chroma).toBeGreaterThan(0.09);
      expect(Math.abs(hue - ringHue)).toBeLessThan(2);
    }
  });

  test("every tissue colour takes the focus hue with clear chroma", () => {
    for (const ring of rings) {
      const [, , ringHue] = oklch(new Color(ring));
      for (const base of Object.values(LAYER_COLOURS)) {
        const [, chroma, hue] = oklch(highlightTint(new Color(base), new Color(ring)));
        expect(chroma).toBeGreaterThan(0.09);
        expect(Math.abs(hue - ringHue)).toBeLessThan(2);
      }
    }
  });

  test("keeps some of the part's own lightness, so pale parts stay lighter", () => {
    const ring = new Color(BRAND_PALETTE.light.ring);
    const [bone] = oklch(highlightTint(new Color(LAYER_COLOURS.skeleton), ring));
    const [liver] = oklch(highlightTint(new Color(LAYER_COLOURS.metabolic), ring));
    const [ringLightness] = oklch(ring);
    expect(bone).toBeGreaterThan(liver);
    expect(liver).toBeGreaterThan(ringLightness);
  });

  test("lights the heart clearly apart from the unlit lungs in both themes (#716)", () => {
    const [lungs] = oklch(new Color(LAYER_COLOURS.respiratory));
    for (const ring of rings) {
      const [heart, chroma] = oklch(
        highlightTint(new Color(LAYER_COLOURS.cardiovascular), new Color(ring)),
      );
      const [, ringChroma] = oklch(new Color(ring));
      expect(lungs - heart).toBeGreaterThan(0.15);
      expect(chroma).toBeGreaterThan(ringChroma);
    }
  });

  test("leaves its inputs alone", () => {
    const base = new Color(LAYER_COLOURS.nervous);
    const ring = new Color(BRAND_PALETTE.light.ring);
    highlightTint(base, ring);
    expect(base.getHexString()).toBe(LAYER_COLOURS.nervous.slice(1));
    expect(ring.getHexString()).toBe(BRAND_PALETTE.light.ring.slice(1));
  });
});

describe("vividLightness", () => {
  test("is where sRGB shows the ring's hue with the most chroma", () => {
    for (const ring of [BRAND_PALETTE.light.ring, BRAND_PALETTE.dark.ring]) {
      const [, , hue] = oklch(new Color(ring));
      const vivid = vividLightness(hue);
      const chromaAt = (lightness: number): number =>
        Array.from({ length: 41 }, (_, i) => i * 0.01)
          .filter((c) => inGamut([lightness, c, hue]))
          .at(-1) ?? 0;
      expect(chromaAt(vivid)).toBeGreaterThanOrEqual(chromaAt(vivid - 0.1));
      expect(chromaAt(vivid)).toBeGreaterThanOrEqual(chromaAt(vivid + 0.1));
    }
  });
});

/** Hue distance in degrees, across the 0/360 seam. */
const hueGap = (a: number, b: number): number => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

describe("ownHueLift", () => {
  const tissues = Object.entries(LAYER_COLOURS).filter(([name]) => name !== "unassigned");

  test("every tissue keeps its own hue when lit, never the focus blue", () => {
    for (const ring of [BRAND_PALETTE.light.ring, BRAND_PALETTE.dark.ring]) {
      const [, , ringHue] = oklch(new Color(ring));
      for (const [, base] of tissues) {
        const [, , baseHue] = oklch(new Color(base));
        const [, , litHue] = oklch(ownHueLift(new Color(base)));
        expect(hueGap(litHue, baseHue)).toBeLessThan(3);
        expect(hueGap(litHue, ringHue)).toBeGreaterThan(20);
      }
    }
  });

  test("a lit part is lighter than it was, and no greyer", () => {
    for (const [, base] of tissues) {
      const [baseLightness, baseChroma] = oklch(new Color(base));
      const [lightness, chroma] = oklch(ownHueLift(new Color(base)));
      expect(lightness).toBeGreaterThan(baseLightness);
      expect(chroma).toBeGreaterThan(baseChroma * 0.9);
    }
  });

  test("leaves its input alone", () => {
    const base = new Color(LAYER_COLOURS.cardiovascular);
    ownHueLift(base);
    expect(base.getHexString()).toBe(LAYER_COLOURS.cardiovascular.slice(1));
  });
});

describe("setHighlighted", () => {
  test("lit in its own hue, a part glows in its own colour and restores exactly", () => {
    const material = createLayerMaterial({
      colour: LAYER_COLOURS.reproductive,
      vertexColors: true,
      uniforms: createLayerUniforms(0),
    });
    const key = material.customProgramCacheKey();
    expect(setHighlighted(material, OWN_HUE)).toBe(true);
    expect(isHighlighted(material)).toBe(true);
    expect(material.color.equals(ownHueLift(new Color(LAYER_COLOURS.reproductive)))).toBe(
      true,
    );
    expect(material.emissive.getHexString()).toBe(LAYER_COLOURS.reproductive.slice(1));
    expect(material.emissiveIntensity).toBe(OWN_HUE_INTENSITY);
    expect(material.customProgramCacheKey()).toBe(key);
    expect(setHighlighted(material, OWN_HUE)).toBe(false);
    expect(setHighlighted(material, null)).toBe(true);
    expect(material.color.getHexString()).toBe(LAYER_COLOURS.reproductive.slice(1));
    expect(material.emissive.getHexString()).toBe("000000");
    expect(material.emissiveIntensity).toBe(1);
  });

  test("glows, then restores the exact original emissive", () => {
    const uniforms = createLayerUniforms(0);
    const material = createLayerMaterial({
      colour: "#d6a06a",
      vertexColors: true,
      uniforms,
    });
    Object.assign(material, { emissiveIntensity: 0.2 });
    material.emissive.set("#102030");
    const tinted = highlightTint(material.color, new Color(HIGHLIGHT_COLOUR));
    const key = material.customProgramCacheKey();
    const version = material.version;
    const { color, emissive } = material;

    expect(setHighlighted(material, new Color(HIGHLIGHT_COLOUR))).toBe(true);
    expect(isHighlighted(material)).toBe(true);
    // The glow is the lit colour itself, not the paler ring (#716).
    expect(material.emissive.equals(tinted)).toBe(true);
    expect(material.emissiveIntensity).toBe(HIGHLIGHT_INTENSITY);
    expect(material.color.equals(tinted)).toBe(true);
    // A uniform change only: same program, no recompile.
    expect(material.customProgramCacheKey()).toBe(key);
    expect(material.version).toBe(version);

    expect(setHighlighted(material, new Color(HIGHLIGHT_COLOUR))).toBe(false);

    expect(setHighlighted(material, null)).toBe(true);
    expect(isHighlighted(material)).toBe(false);
    expect(material.emissive.getHexString()).toBe("102030");
    expect(material.emissiveIntensity).toBe(0.2);
    expect(material.color.getHexString()).toBe("d6a06a");
    expect(setHighlighted(material, null)).toBe(false);
    // Copied into, never swapped: the material keeps its own Color objects.
    expect(material.color).toBe(color);
    expect(material.emissive).toBe(emissive);
  });

  test("a theme change clears the old highlight colour and lights in the new one", () => {
    const material = createLayerMaterial({
      colour: "#d6a06a",
      vertexColors: false,
      uniforms: createLayerUniforms(0),
    });
    setHighlighted(material, new Color(BRAND_PALETTE.dark.ring));
    expect(setHighlighted(material, null)).toBe(true);
    expect(setHighlighted(material, new Color(BRAND_PALETTE.light.ring))).toBe(true);
    const lit = highlightTint(new Color("#d6a06a"), new Color(BRAND_PALETTE.light.ring));
    expect(material.color.equals(lit)).toBe(true);
    expect(material.emissive.equals(lit)).toBe(true);
    setHighlighted(material, null);
    expect(material.color.getHexString()).toBe("d6a06a");
  });

  test("a neutral hover colour keeps its own lightness and a fainter glow in itself", () => {
    for (const foreground of [
      BRAND_PALETTE.light.foreground,
      BRAND_PALETTE.dark.foreground,
    ]) {
      const material = createLayerMaterial({
        colour: LAYER_COLOURS.skeleton,
        vertexColors: false,
        uniforms: createLayerUniforms(0),
      });
      const hover = new Color(foreground);
      const [bone] = oklch(new Color(LAYER_COLOURS.skeleton));
      const [hoverLightness] = oklch(hover);
      setHighlighted(material, hover);
      const [lit] = oklch(material.color);
      expect(lit).toBeCloseTo(bone + (hoverLightness - bone) * HIGHLIGHT_TINT, 2);
      expect(material.emissive.equals(hover)).toBe(true);
      expect(material.emissiveIntensity).toBe(NEUTRAL_INTENSITY);
    }
  });

  test("leaves materials without an emissive term alone", () => {
    const basic = new MeshBasicMaterial();
    expect(setHighlighted(basic, new Color(HIGHLIGHT_COLOUR))).toBe(false);
    expect(isHighlighted(basic)).toBe(false);
  });

  test("keeps the fade attached while glowing", () => {
    const uniforms = createLayerUniforms(0);
    const material = createLayerMaterial({
      colour: "#c2453b",
      vertexColors: false,
      uniforms,
    });
    setHighlighted(material, new Color(HIGHLIGHT_COLOUR));
    expect(setBlendMode(material, "fade")).toBe(true);
    expect(material.transparent).toBe(true);
    expect(isHighlighted(material)).toBe(true);
  });
});
