import {
  Color,
  type DepthModes,
  FrontSide,
  LessEqualDepth,
  type Material,
  MeshStandardMaterial,
  type Side,
  Vector4,
} from "three";

import {
  inGamut,
  linearSrgb,
  oklchOfLinear,
} from "@/infrastructure/ui-kit/oklch-contrast";
import { type LayerMix } from "@/packages/anatomy/layers";
import { type OrganSystem } from "@/packages/anatomy/systems";

/**
 * The "glass" fade every layer uses, scan included: a small onBeforeCompile
 * patch on MeshStandardMaterial. At fade 0 the surface is unchanged; at fade 1
 * only the silhouette stays opaque (a Fresnel rim), so you see into a layer
 * without losing its outline.
 *
 * Nothing is dithered: alpha-hash dither left isolated dots, the speckle once
 * seen around the bones at the Skeleton and Organs stops and over a whole
 * layer mid-slider. A layer turning to glass is alpha-blended behind its own
 * depth pre-pass (`depth-prepass.ts`); a fully faded atlas layer is drawn
 * rim-only (`TWIN_RIM_ONLY`), a sharper rim. A harder cut-off (exponent 4,
 * remapped) broke thin silhouettes into dashes on screen, so the rim stays soft.
 *
 * In three 0.184 `<alphahash_fragment>` runs before `<normal_fragment_begin>`,
 * so the rim uses `vNormal` / `vViewPosition` directly. The anchors are checked
 * by a test; an upgrade that moves them fails loudly instead of rendering wrong.
 */
export const LAYER_FADE_CACHE_KEY = "twin-layer-fade-v3";

export type LayerUniforms = Readonly<{
  uLayerAlpha: { value: number };
  uLayerFade: { value: number };
  uGlassFloor: { value: number };
  /** How opaque the silhouette stays when fully faded. */
  uRimPeak: { value: number };
  uRimColor: { value: Color };
  /**
   * A fully faded (rim-only) layer's lit colour pulled toward rgb by a, the
   * bones' calm see-through look in the Organs view (`applyBoneVeil`). Glows
   * (highlight, hover, live vitals) stay on top. Off (a = 0) by default.
   */
  uVeil: { value: Vector4 };
  /**
   * The Body ↔ Organs sweep (#985): x on (1) or off (0), y the line's world
   * height, z its soft half-width, w the side kept: +1 below the line (the
   * skin), −1 above it (the organs). Off, nothing changes.
   */
  uSweep: { value: Vector4 };
}>;

/** Glass floor: how opaque a face pointing at the camera stays when fully faded. */
export const createLayerUniforms = (glassFloor: number): LayerUniforms => ({
  uLayerAlpha: { value: 1 },
  uLayerFade: { value: 0 },
  uGlassFloor: { value: glassFloor },
  uRimPeak: { value: 0.92 },
  uRimColor: { value: new Color(0.55, 0.83, 1.0) },
  uVeil: { value: new Vector4(0, 0, 0, 0) },
  uSweep: { value: new Vector4(0, 0, 0.02, 1) },
});

const ANCHORS = {
  common: "#include <common>",
  alphahash: "#include <alphahash_fragment>",
  emissive: "#include <emissivemap_fragment>",
  opaque: "#include <opaque_fragment>",
} as const;

const DECLARATIONS = `
uniform float uLayerAlpha;
uniform float uLayerFade;
uniform float uGlassFloor;
uniform float uRimPeak;
uniform vec3 uRimColor;
uniform vec4 uVeil;
uniform vec4 uSweep;
varying float vTwinUp;`;

const ALPHA = `
float twinRim = 0.0;
#ifndef FLAT_SHADED
  float twinEdge = 1.0 - abs( dot( normalize( vNormal ), normalize( vViewPosition ) ) );
  #ifdef TWIN_RIM_ONLY
    twinRim = pow( twinEdge, 3.0 );
  #else
    twinRim = pow( twinEdge, 2.2 );
  #endif
#endif
diffuseColor.a *= uLayerAlpha * mix( 1.0, mix( uGlassFloor, uRimPeak, twinRim ), uLayerFade );
#ifdef TWIN_RIM_ONLY
  if ( diffuseColor.a < 0.01 ) discard;
#endif`;

const RIM = `
totalEmissiveRadiance += uRimColor * twinRim * uLayerFade * uLayerAlpha;
if ( uSweep.x > 0.5 ) {
  float twinBand = 1.0 - smoothstep( 0.0, uSweep.z * 3.0, abs( vTwinUp - uSweep.y ) );
  totalEmissiveRadiance += uRimColor * twinBand * 1.4;
}`;

/** The veil recolours the lit surface only; the glows stay on top of it. */
const VEIL = `
#ifdef TWIN_RIM_ONLY
  outgoingLight = mix( outgoingLight - totalEmissiveRadiance, uVeil.rgb, uVeil.a ) + totalEmissiveRadiance;
#endif`;

/** The sweep cuts each surface at the line: the side not kept is discarded. */
const SWEEP = `
if ( uSweep.x > 0.5 && ( uSweep.y - vTwinUp ) * uSweep.w < 0.0 ) discard;`;

const VERTEX_ANCHORS = {
  common: "#include <common>",
  project: "#include <project_vertex>",
} as const;

/** The scene is Z-up: each vertex's world height, after skinning, for the sweep. */
export const patchLayerVertex = (source: string): string => {
  for (const [name, anchor] of Object.entries(VERTEX_ANCHORS)) {
    if (source.split(anchor).length !== 2) {
      throw new Error(`layer-fade-anchor-missing:vertex-${name}`);
    }
  }
  return source
    .replace(VERTEX_ANCHORS.common, `${VERTEX_ANCHORS.common}\nvarying float vTwinUp;`)
    .replace(
      VERTEX_ANCHORS.project,
      `${VERTEX_ANCHORS.project}\nvTwinUp = ( modelMatrix * vec4( transformed, 1.0 ) ).z;`,
    );
};

/** Pure string patch; throws `layer-fade-anchor-missing:<name>` if three moved a chunk. */
export const patchLayerFragment = (source: string): string => {
  for (const [name, anchor] of Object.entries(ANCHORS)) {
    if (source.split(anchor).length !== 2) {
      throw new Error(`layer-fade-anchor-missing:${name}`);
    }
  }
  return source
    .replace(ANCHORS.common, `${ANCHORS.common}${DECLARATIONS}`)
    .replace(ANCHORS.alphahash, `${ALPHA}\n${SWEEP}\n${ANCHORS.alphahash}`)
    .replace(ANCHORS.emissive, `${ANCHORS.emissive}${RIM}`)
    .replace(ANCHORS.opaque, `${VEIL}\n${ANCHORS.opaque}`);
};

const isStandard = (material: Material): material is MeshStandardMaterial =>
  (material as MeshStandardMaterial).isMeshStandardMaterial === true;

type FadeState = Readonly<{
  uniforms: LayerUniforms;
  originalSide: Side;
  originalDepthWrite: boolean;
  originalTransparent: boolean;
  originalDepthFunc: DepthModes;
  originalDefines: Material["defines"];
}>;

/**
 * Per-material fade state lives here rather than on the material, so attaching
 * twice is detectable and nothing extra is written onto three's objects.
 */
const fadeStates = new WeakMap<Material, FadeState>();
const blendModes = new WeakMap<Material, BlendMode>();

/**
 * Adds the fade to a standard material, once. Safe under StrictMode double
 * effects: a second call is a no-op and returns the uniforms already attached.
 * Returns null for materials without the standard shader chunks.
 *
 * three.js materials are configured by mutation; the writes go through one
 * explicit Object.assign so they are easy to find.
 */
export const attachLayerFade = (
  material: Material,
  uniforms: LayerUniforms,
): LayerUniforms | null => {
  const existing = fadeStates.get(material);
  if (existing) return existing.uniforms;
  if (!isStandard(material)) return null;
  fadeStates.set(material, {
    uniforms,
    originalSide: material.side,
    originalDepthWrite: material.depthWrite,
    originalTransparent: material.transparent,
    originalDepthFunc: material.depthFunc,
    originalDefines: material.defines,
  });
  blendModes.set(material, "solid");
  const previous = material.onBeforeCompile.bind(material);
  const previousKey = material.customProgramCacheKey.bind(material);
  Object.assign(material, {
    onBeforeCompile: (
      shader: Parameters<Material["onBeforeCompile"]>[0],
      renderer: Parameters<Material["onBeforeCompile"]>[1],
    ) => {
      previous(shader, renderer);
      Object.assign(shader.uniforms, uniforms);
      Object.assign(shader, {
        vertexShader: patchLayerVertex(shader.vertexShader),
        fragmentShader: patchLayerFragment(shader.fragmentShader),
      });
    },
    customProgramCacheKey: () => `${previousKey()}|${LAYER_FADE_CACHE_KEY}`,
    needsUpdate: true,
  });
  return uniforms;
};

/** The uniforms attached to a material, if any. */
export const layerFadeUniforms = (material: Material): LayerUniforms | null =>
  fadeStates.get(material)?.uniforms ?? null;

/**
 * solid: opaque, early-z, no discard. fade: an atlas layer turning to glass,
 * alpha-blended at its real alpha with depth test LessEqual and no depth
 * writes, after its own depth pre-pass, so each pixel shows only the layer's
 * front-most surface. rim: a fully faded atlas layer, only its silhouette,
 * drawn the same way with the rim-only shader. blend: real transparency for the single enclosing
 * scan surface. The transparent modes draw after every opaque layer; the order
 * between layers is the mesh's renderOrder (`depth-prepass.ts`).
 */
export type BlendMode = "solid" | "fade" | "rim" | "blend";

/** From this fade on an atlas layer is drawn rim-only. */
export const RIM_ONLY_FADE = 0.9;

export const blendModeFor = (mix: LayerMix, kind: "scan" | "atlas"): BlendMode => {
  if (mix.alpha >= 0.999 && mix.fade <= 0.001) return "solid";
  if (kind === "scan") return "blend";
  return mix.fade >= RIM_ONLY_FADE ? "rim" : "fade";
};

const RIM_ONLY_DEFINE = "TWIN_RIM_ONLY";

const definesFor = (
  original: Material["defines"],
  mode: BlendMode,
): Material["defines"] => {
  if (mode !== "rim") return original;
  return { ...original, [RIM_ONLY_DEFINE]: "" };
};

/** Switches mode only on a change, so the program recompiles rarely. Returns true if changed. */
export const setBlendMode = (material: Material, mode: BlendMode): boolean => {
  const state = fadeStates.get(material);
  if (!state || blendModes.get(material) === mode) return false;
  blendModes.set(material, mode);
  // "solid" restores the material exactly as it arrived.
  const blended = mode !== "solid";
  Object.assign(material, {
    transparent: blended || state.originalTransparent,
    depthWrite: blended ? false : state.originalDepthWrite,
    depthFunc:
      mode === "fade" || mode === "rim" ? LessEqualDepth : state.originalDepthFunc,
    side: blended ? FrontSide : state.originalSide,
    defines: definesFor(state.originalDefines, mode),
    needsUpdate: true,
  });
  return true;
};

/** Writes the sweep into the uniforms; `null` turns it off (cheap; no recompile). */
export const applySweep = (
  uniforms: LayerUniforms,
  sweep: Readonly<{ line: number; soft: number; keep: "below" | "above" }> | null,
): void => {
  uniforms.uSweep.value.set(
    sweep ? 1 : 0,
    sweep?.line ?? 0,
    sweep?.soft ?? 0.02,
    sweep?.keep === "above" ? -1 : 1,
  );
};

/**
 * The skeleton in the Organs view: a calm, light, see-through layer that
 * gives the body its shape without competing with the organs. Each face keeps a faint fill, the silhouette a soft line, and
 * the lit colour is pulled most of the way to the theme's bone token, so the
 * bones read as one quiet tone instead of dark glass: lighter than the
 * background in dark, a little darker in light. No glow of its own; the
 * highlight, hover and live glows stay on top.
 */
export const BONE_VEIL = {
  /** Alpha of a face pointing at the camera. */
  floor: 0.06,
  /** Alpha at the silhouette: a soft line, never an opaque shell. */
  peak: 0.32,
  /** How far the lit colour moves to the bone token, 0..1. */
  tint: 0.8,
} as const;

/** Puts the bone veil on a layer's uniforms in the theme's `colour` (cheap; no recompile). */
export const applyBoneVeil = (uniforms: LayerUniforms, colour: Color): void => {
  Object.assign(uniforms.uGlassFloor, { value: BONE_VEIL.floor });
  Object.assign(uniforms.uRimPeak, { value: BONE_VEIL.peak });
  uniforms.uRimColor.value.setRGB(0, 0, 0);
  uniforms.uVeil.value.set(colour.r, colour.g, colour.b, BONE_VEIL.tint);
};

/** Writes a LayerMix into the uniforms (cheap; no recompile). */
export const applyMixToUniforms = (uniforms: LayerUniforms, mix: LayerMix): void => {
  Object.assign(uniforms.uLayerAlpha, { value: mix.alpha });
  Object.assign(uniforms.uLayerFade, { value: mix.fade });
};

/**
 * Highlight: the theme's focus colour (`--ring`, a calm blue), not a warning
 * colour. The caller passes it in from the twin palette, so it follows the
 * theme. The base colour is tinted toward it (the baked AO still shades it,
 * so the shape stays readable) plus a small glow; a glow alone clips to white
 * on pale parts such as bone. Colour and emissive are uniforms, so switching
 * never recompiles the program, and the fade's alpha still applies, so a
 * highlighted part fades with its layer.
 *
 * The tint is worked out in OKLCH, not by mixing RGB. Mixing a pale part such
 * as the cream brain 60% toward the blue cancels the two hues out and leaves
 * lavender grey, which reads as dimmed. Here the lit part takes the focus
 * colour's hue, and only its lightness is mixed, so every part lights the
 * same clear blue while keeping some of its own lightness.
 *
 * The ring alone was too faint on the body (#716): the dark theme's pale ring
 * lit the heart a washed-out sky blue beside the pale pink lungs. So the lit
 * part's lightness moves toward the ring's, but never toward one paler than
 * where the ring's hue is most vivid in sRGB; its chroma is lifted past the
 * ring's (then fitted to sRGB); and the glow is the lit colour itself, not
 * the paler ring, so the scene's light does not wash it back out. The hue
 * still comes from the theme's ring, and the light theme's darker ring keeps
 * its own lightness.
 *
 * A neutral colour (the hover's `--foreground`) has no hue to make vivid: it
 * keeps the plain tint toward its own lightness and a fainter glow in itself.
 */
/** How far the base lightness moves toward the target lightness, 0..1. */
export const HIGHLIGHT_TINT = 0.6;
/** How much the ring's chroma is lifted on a lit part, before the gamut fit. */
export const HIGHLIGHT_CHROMA = 1.6;
export const HIGHLIGHT_INTENSITY = 0.4;
/** The glow of a part lit in a neutral colour (hover). */
export const NEUTRAL_INTENSITY = 0.25;
/** Below this OKLCH chroma a focus colour counts as neutral. */
const NEUTRAL_CHROMA = 0.03;

const isNeutral = (focus: Color): boolean =>
  oklchOfLinear([focus.r, focus.g, focus.b])[1] < NEUTRAL_CHROMA;

/** The largest chroma at or below `chroma` that sRGB can show at this lightness and hue. */
const fitChroma = (lightness: number, chroma: number, hue: number): number => {
  const steps = 24;
  const fits = Array.from({ length: steps + 1 }, (_, i) => chroma * (1 - i / steps)).find(
    (c) => inGamut([lightness, c, hue]),
  );
  return fits ?? 0;
};

/** The lightness at which sRGB shows `hue` with the most chroma (its gamut cusp), to 0.01. */
export const vividLightness = (hue: number): number => {
  const lightnesses = Array.from({ length: 81 }, (_, i) => 0.1 + i * 0.01);
  return lightnesses.reduce((best, lightness) =>
    fitChroma(lightness, 0.4, hue) > fitChroma(best, 0.4, hue) ? lightness : best,
  );
};

/** The colour a part with base colour `base` takes when lit in `focus` (both linear sRGB). */
export const highlightTint = (base: Color, focus: Color): Color => {
  const [baseLightness] = oklchOfLinear([base.r, base.g, base.b]);
  const [focusLightness, chroma, hue] = oklchOfLinear([focus.r, focus.g, focus.b]);
  const neutral = isNeutral(focus);
  const target = neutral ? focusLightness : Math.min(focusLightness, vividLightness(hue));
  const lightness = baseLightness + (target - baseLightness) * HIGHLIGHT_TINT;
  const lifted = neutral ? chroma : chroma * HIGHLIGHT_CHROMA;
  const [r, g, b] = linearSrgb([lightness, fitChroma(lightness, lifted, hue), hue]);
  const unit = (v: number): number => Math.min(1, Math.max(0, v));
  return new Color().setRGB(unit(r), unit(g), unit(b));
};

/**
 * The other way to light a part: in its own colour. The hue stays the tissue's
 * (a lit artery is still red, a lit uterus still pink); the part only lifts in
 * lightness and chroma and glows faintly in that same hue, so it stands out
 * from organs drawn as glass around it (`atlas-look.ts`) without turning into
 * a blue cut-out of itself.
 */
/** How far the base lightness moves toward white when lit in its own hue, 0..1. */
export const OWN_HUE_LIFT = 0.1;
/** How much chroma a part lit in its own hue gains, before the gamut fit. */
export const OWN_HUE_CHROMA = 1.2;
export const OWN_HUE_INTENSITY = 0.12;

/** The colour a part with base colour `base` (linear sRGB) takes when lit in its own hue. */
export const ownHueLift = (base: Color): Color => {
  const [baseLightness, chroma, hue] = oklchOfLinear([base.r, base.g, base.b]);
  const lightness = baseLightness + (1 - baseLightness) * OWN_HUE_LIFT;
  const [r, g, b] = linearSrgb([
    lightness,
    fitChroma(lightness, chroma * OWN_HUE_CHROMA, hue),
    hue,
  ]);
  const unit = (v: number): number => Math.min(1, Math.max(0, v));
  return new Color().setRGB(unit(r), unit(g), unit(b));
};

/**
 * How a part is lit: tinted toward the theme's focus colour, or in its own
 * colour (`OWN_HUE`); null clears it.
 */
export const OWN_HUE = "own-hue";
export type HighlightColour = Color | typeof OWN_HUE | null;

type Look = Readonly<{ color: Color; emissive: Color; emissiveIntensity: number }>;

/** The look a material had before its first highlight, so clearing restores it exactly. */
const unlitLooks = new WeakMap<Material, Look>();

/** Remembers how a material looks now and returns how it looks lit. */
const lightUp = (
  material: MeshStandardMaterial,
  highlight: Color | typeof OWN_HUE,
): Look => {
  unlitLooks.set(material, {
    color: material.color.clone(),
    emissive: material.emissive.clone(),
    emissiveIntensity: material.emissiveIntensity,
  });
  if (highlight === OWN_HUE) {
    return {
      color: ownHueLift(material.color),
      emissive: material.color.clone(),
      emissiveIntensity: OWN_HUE_INTENSITY,
    };
  }
  const color = highlightTint(material.color, highlight);
  return isNeutral(highlight)
    ? { color, emissive: highlight, emissiveIntensity: NEUTRAL_INTENSITY }
    : { color, emissive: color.clone(), emissiveIntensity: HIGHLIGHT_INTENSITY };
};

/**
 * Lights a material in `highlight` (a focus colour or `OWN_HUE`), or clears
 * it with null. Returns true if anything changed. Materials without the
 * standard colour terms are left alone. A lit material keeps its look until
 * cleared, so a new highlight colour (the theme changed) is a clear followed
 * by a fresh highlight.
 *
 * Colours are copied into the material's own Color objects rather than
 * swapped for new ones, so anything holding a reference to them stays in step.
 */
export const setHighlighted = (
  material: Material,
  highlight: HighlightColour,
): boolean => {
  if (!isStandard(material)) return false;
  const unlit = unlitLooks.get(material);
  if ((highlight !== null) === (unlit !== undefined)) return false;
  // A live glow sits on top; lift it so the highlight sees the plain look.
  const glow = liftGlow(material);
  if (unlit) unlitLooks.delete(material);
  const next = unlit ?? lightUp(material, highlight!);
  material.color.copy(next.color);
  material.emissive.copy(next.emissive);
  // three.js materials are configured by mutation; the one scalar goes through
  // an explicit Object.assign so it is easy to find.
  Object.assign(material, { emissiveIntensity: next.emissiveIntensity });
  if (glow) applyGlow(material, glow.colour, glow.amount);
  return true;
};

/**
 * Live vitals (G4): a glow added on top of whatever the material shows, the
 * highlight included. Emissive radiance is colour × intensity, so the glow is
 * folded into the colour at intensity 1 and the look underneath is kept to
 * restore exactly. A plain uniform change: nothing recompiles, and the frame
 * loop can set it every frame for a heartbeat.
 */
type Glow = Readonly<{
  /** The emissive look underneath, restored when the glow ends. */
  under: Readonly<{ emissive: Color; intensity: number }>;
  colour: Color;
  amount: number;
}>;

const glows = new WeakMap<Material, Glow>();
const scratch = new Color();

const showGlow = (material: MeshStandardMaterial, glow: Glow): void => {
  material.emissive
    .copy(glow.under.emissive)
    .multiplyScalar(glow.under.intensity)
    .add(scratch.copy(glow.colour).multiplyScalar(glow.amount));
  // The one scalar, through an explicit Object.assign (coding standards).
  Object.assign(material, { emissiveIntensity: 1 });
};

/** Puts the look underneath back and forgets the glow; returns what it was. */
const liftGlow = (material: MeshStandardMaterial): Glow | undefined => {
  const glow = glows.get(material);
  if (!glow) return undefined;
  glows.delete(material);
  material.emissive.copy(glow.under.emissive);
  Object.assign(material, { emissiveIntensity: glow.under.intensity });
  return glow;
};

const applyGlow = (
  material: MeshStandardMaterial,
  colour: Color,
  amount: number,
): void => {
  const under = glows.get(material)?.under ?? {
    emissive: material.emissive.clone(),
    intensity: material.emissiveIntensity,
  };
  const glow: Glow = { under, colour, amount };
  glows.set(material, glow);
  showGlow(material, glow);
};

/**
 * Sets the live glow of a material; 0 removes it and restores the look
 * underneath exactly. Returns false for materials without standard terms.
 */
export const setLiveGlow = (
  material: Material,
  amount: number,
  colour: Color,
): boolean => {
  if (!isStandard(material)) return false;
  if (amount <= 0) {
    liftGlow(material);
    return true;
  }
  applyGlow(material, colour, amount);
  return true;
};

/** Whether a material currently carries the highlight glow. */
export const isHighlighted = (material: Material): boolean => unlitLooks.has(material);

/**
 * Tissue colours, deliberately not brand tokens: they paint the body itself,
 * not data or interface, and follow the muted hues of anatomical atlases
 * (ivory bone, red-brown muscle, pink lung) so a part reads as what it is in
 * either theme. Twelve systems would not fit five chart hues, and a chart hue
 * on an organ would read as a data series. The baked AO in COLOR_0 multiplies
 * them. Theme-dependent colour on the body comes only from the highlight and
 * the live glows, which do use the tokens.
 */
const BONE = "#e8dfcc";
const MUSCLE = "#b5584e";
const BLOOD_VESSEL = "#c2453b";
const LUNG = "#e6a5ad";
const NERVE = "#efd08c";
const GUT = "#d6a06a";
const LIVER = "#8f5b3e";
const GLAND = "#9b80cf";
const REPRODUCTIVE_TISSUE = "#d78db1";
const SKIN = "#d9b9a0";
/** A part no system claims: plain grey, so it never passes for a tissue. */
const UNASSIGNED = "#9a9a9a";

export const LAYER_COLOURS: Readonly<
  Record<"muscle" | "skeleton" | OrganSystem, string>
> = {
  muscle: MUSCLE,
  skeleton: BONE,
  musculoskeletal: BONE,
  cardiovascular: BLOOD_VESSEL,
  respiratory: LUNG,
  nervous: NERVE,
  digestive: GUT,
  metabolic: LIVER,
  endocrine: GLAND,
  reproductive: REPRODUCTIVE_TISSUE,
  integumentary: SKIN,
  unassigned: UNASSIGNED,
};

export const createLayerMaterial = ({
  colour,
  vertexColors,
  uniforms,
}: Readonly<{
  colour: string;
  vertexColors: boolean;
  uniforms: LayerUniforms;
}>): MeshStandardMaterial => {
  const material = new MeshStandardMaterial({
    color: new Color(colour),
    roughness: 0.6,
    metalness: 0,
    vertexColors,
    side: FrontSide,
  });
  attachLayerFade(material, uniforms);
  return material;
};
