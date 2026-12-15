import {
  AdditiveBlending,
  Box3,
  Color,
  MathUtils,
  Matrix4,
  Mesh,
  type Object3D,
  ShaderMaterial,
  Vector3,
} from "three";

import { type AtlasOrganCue } from "../replay/replay-organ-cues";
import { type AtlasPart } from "./prepare-atlas";

const FADE_SECONDS = 0.35;
const MAX_FRAME_DELTA = 0.1;
const RIPPLE_SECONDS = 1.8;
const SWEEP_SECONDS = 3.2;
/** Wavefront crest spacing and speed, in the atlas's own metres. */
const WAVE_SPACING = 0.09;
const WAVE_SPEED = 0.9;
const LINE_WIDTH = 0.012;

const MODE = { ripple: 1, gauge: 2, sweep: 3, wave: 4 } as const;

/**
 * Additive light piles up where a mesh lies over itself many times, so the
 * vessel network (one branching mesh, the heart's vessels inside each other)
 * draws its effects dimmer than a single organ would.
 */
const DENSE_GROUPS: Readonly<Record<string, number>> = { bloodvasculature: 0.3 };
const gainOf = (groups: readonly string[]) =>
  Math.min(1, ...groups.map((group) => DENSE_GROUPS[group] ?? 1));

const VERTEX = /* glsl */ `
uniform mat4 uToRoot;
varying vec3 vRoot;
varying vec3 vNormalView;
varying vec3 vToCamera;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vRoot = (uToRoot * world).xyz;
  vec4 view = viewMatrix * world;
  vNormalView = normalize(normalMatrix * normal);
  // Your Day's camera is orthographic: every ray looks down -z.
  vToCamera = projectionMatrix[2][3] == 0.0 ? vec3(0.0, 0.0, 1.0) : normalize(-view.xyz);
  gl_Position = projectionMatrix * view;
}
`;

const FRAGMENT = /* glsl */ `
uniform int uMode;
uniform vec3 uColor;
uniform float uOpacity;
uniform vec3 uCenter;
uniform float uRadius;
uniform float uWidth;
uniform float uLow;
uniform float uHigh;
uniform float uLevel;
uniform float uLineWidth;
uniform float uSweepY;
uniform float uTime;
uniform float uDirection;
varying vec3 vRoot;
varying vec3 vNormalView;
varying vec3 vToCamera;

float band(float x, float centre, float width) {
  float d = (x - centre) / width;
  return exp(-d * d);
}

// One effect per material, drawn on the organ's own surface. Additive: dark
// adds nothing, so only brightness carries the effect, never a value's colour.
void main() {
  float rim = pow(1.0 - abs(dot(normalize(vNormalView), normalize(vToCamera))), 2.0);
  vec3 colour = vec3(0.0);
  if (uMode == 1) {
    // Ripple: one ring spreading over the organ from its centre.
    colour = uColor * band(distance(vRoot, uCenter), uRadius, uWidth);
  } else if (uMode == 2) {
    // Gauge: faint white contours at the range's limits, a bright one at the reading.
    float limits = band(vRoot.y, uLow, uLineWidth) + band(vRoot.y, uHigh, uLineWidth);
    colour = vec3(0.55) * limits + uColor * 1.3 * band(vRoot.y, uLevel, uLineWidth);
  } else if (uMode == 3) {
    // Sweep: a soft band passing down through the organ.
    colour = uColor * band(vRoot.y, uSweepY, uWidth) * (0.55 + 0.7 * rim);
  } else if (uMode == 4) {
    // Wavefront: crests running away from (or towards) the source along the walls.
    float f = fract(distance(vRoot, uCenter) / uWidth - uTime * uDirection);
    colour = uColor * smoothstep(0.0, 0.12, f) * smoothstep(0.45, 0.12, f);
  }
  gl_FragColor = vec4(colour * uOpacity, 1.0);
  #include <colorspace_fragment>
}
`;

type EffectPart = Pick<AtlasPart, "mesh" | "group">;

const keyOf = (cue: AtlasOrganCue) =>
  cue.effect === "ripple"
    ? `ripple|${[...cue.groups].sort().join(",")}|${cue.at ?? cue.label}`
    : `${cue.effect}|${[...cue.groups].sort().join(",")}`;

/**
 * The organ effects of Your Day's replay on an atlas with organ groups (HRA):
 * each cue draws on the meshes of its groups as a see-through overlay that
 * follows the organ's visibility. An atlas without groups (BodyParts3D) draws
 * nothing, rather than light a neighbour or a whole system. Where two cues ask
 * the same effect of the same organs, the first (chart order) wins; ripples of
 * the same sample time ring once.
 */
export function createAtlasOrganEffects(root: Object3D, parts: readonly EffectPart[]) {
  root.updateWorldMatrix(true, true);
  const toRoot = new Matrix4().copy(root.matrixWorld).invert();
  const local = new Matrix4();
  const byGroup = new Map<string, { meshes: Mesh[]; box: Box3 }>();
  for (const { mesh, group } of parts) {
    if (group === null) continue;
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const bounds = mesh.geometry.boundingBox;
    if (!bounds || bounds.isEmpty()) continue;
    const box = bounds
      .clone()
      .applyMatrix4(local.multiplyMatrices(toRoot, mesh.matrixWorld));
    const entry = byGroup.get(group) ?? { meshes: [], box: new Box3() };
    entry.meshes.push(mesh);
    entry.box.union(box);
    byGroup.set(group, entry);
  }
  const boxOf = (groups: readonly string[]) => {
    const box = new Box3();
    for (const group of groups) {
      const found = byGroup.get(group);
      if (found) box.union(found.box);
    }
    return box;
  };

  type Entry = {
    cue: AtlasOrganCue;
    material: ShaderMaterial;
    overlays: Mesh[];
    box: Box3;
    intensity: number;
    from: number;
    target: number;
    elapsed: number;
    pending: boolean;
    /** Ripple: seconds since its ring started; it plays once, then fades. */
    ring: number;
    /** Whether a cue under the cursor still asks for it. */
    wanted: boolean;
  };
  const entries = new Map<string, Entry>();
  /** Ripples already rung for a cue that still holds: a later cue change must not ring them again. */
  const rung = new Set<string>();

  function create(cue: AtlasOrganCue): Entry | null {
    const meshes = cue.groups.flatMap((group) => byGroup.get(group)?.meshes ?? []);
    const box = boxOf(cue.groups);
    if (meshes.length === 0 || box.isEmpty()) return null;
    const material = new ShaderMaterial({
      uniforms: {
        uToRoot: { value: toRoot },
        uMode: { value: MODE[cue.effect] },
        uColor: { value: new Color(cue.color) },
        uOpacity: { value: 0 },
        uCenter: { value: new Vector3() },
        uRadius: { value: 0 },
        uWidth: { value: 0.01 },
        uLow: { value: -1e4 },
        uHigh: { value: -1e4 },
        uLevel: { value: -1e4 },
        uLineWidth: { value: 0.001 },
        uSweepY: { value: 0 },
        uTime: { value: 0 },
        uDirection: { value: 1 },
      },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      toneMapped: false,
    });
    const overlays = meshes.map((mesh) => {
      const overlay = new Mesh(mesh.geometry, material);
      // A child, so it moves, shows and hides with its organ; never picked.
      Object.assign(overlay, {
        frustumCulled: false,
        renderOrder: 40,
        raycast: () => undefined,
      });
      mesh.add(overlay);
      return overlay;
    });
    return {
      cue,
      material,
      overlays,
      box,
      intensity: 0,
      from: 0,
      target: 0,
      elapsed: FADE_SECONDS,
      pending: false,
      ring: 0,
      wanted: true,
    };
  }

  function configure(entry: Entry) {
    const { cue, box, material } = entry;
    const u = material.uniforms;
    const size = box.getSize(new Vector3());
    const height = Math.max(size.y, 1e-4);
    const yAt = (fraction: number | undefined) =>
      fraction === undefined ? -1e4 : box.min.y + height * fraction;
    u.uColor.value.set(cue.color);
    if (cue.effect === "ripple") {
      box.getCenter(u.uCenter.value);
    } else if (cue.effect === "gauge") {
      Object.assign(u.uLow, { value: yAt(cue.low) });
      Object.assign(u.uHigh, { value: yAt(cue.high) });
      Object.assign(u.uLevel, { value: yAt(cue.level) });
      Object.assign(u.uLineWidth, { value: height * LINE_WIDTH });
    } else if (cue.effect === "sweep") {
      Object.assign(u.uWidth, { value: height * 0.12 });
    } else {
      const source = cue.from ? boxOf([cue.from]) : new Box3();
      (source.isEmpty() ? box : source).getCenter(u.uCenter.value);
      Object.assign(u.uWidth, { value: WAVE_SPACING });
      Object.assign(u.uDirection, { value: cue.direction === "in" ? -1 : 1 });
    }
  }

  function retarget(entry: Entry, target: number) {
    if (entry.target !== target)
      Object.assign(entry, { from: entry.intensity, target, elapsed: 0, pending: true });
  }

  function remove(key: string, entry: Entry) {
    for (const overlay of entry.overlays) overlay.removeFromParent();
    entry.material.dispose();
    entries.delete(key);
  }

  function setCues(next: readonly AtlasOrganCue[]) {
    const wanted = new Map<string, AtlasOrganCue>();
    for (const cue of next) {
      const key = keyOf(cue);
      if (!wanted.has(key) && cue.intensity > 0) wanted.set(key, cue);
    }
    // A seek back before a sample, or past its window, lets it ring again.
    for (const key of rung) if (!wanted.has(key)) rung.delete(key);
    for (const [key, cue] of wanted) {
      let entry = entries.get(key);
      if (!entry) {
        if (rung.has(key)) continue;
        const made = create(cue);
        if (!made) continue;
        entry = made;
        entries.set(key, entry);
      }
      Object.assign(entry, { cue, wanted: true });
      configure(entry);
      retarget(entry, cue.intensity);
    }
    // A ripple plays its ring out even when its cue ends; the rest fade.
    for (const [key, entry] of entries) {
      if (wanted.has(key)) continue;
      entry.wanted = false;
      if (entry.cue.effect !== "ripple") retarget(entry, 0);
    }
  }

  let clock = 0;
  return {
    setCues,
    /** Advances the effects; true while anything still moves or fades. */
    frame(delta: number, playing: boolean, reducedMotion: boolean): boolean {
      if (entries.size === 0) return false;
      root.updateWorldMatrix(true, false);
      toRoot.copy(root.matrixWorld).invert();
      const step = Math.min(delta, MAX_FRAME_DELTA);
      const moving = playing && !reducedMotion;
      if (moving) clock += step;
      let animating = false;
      for (const [key, entry] of entries) {
        const { cue, material, box } = entry;
        const u = material.uniforms;
        const elapsed = reducedMotion
          ? FADE_SECONDS
          : Math.min(entry.elapsed + (entry.pending ? 0 : step), FADE_SECONDS);
        const intensity = MathUtils.lerp(
          entry.from,
          entry.target,
          MathUtils.smoothstep(elapsed, 0, FADE_SECONDS),
        );
        Object.assign(entry, { elapsed, intensity, pending: false });
        animating ||= elapsed < FADE_SECONDS;
        let opacity = intensity * gainOf(cue.groups);
        if (cue.effect === "ripple") {
          const reach = box.getSize(new Vector3()).length() * 0.65;
          if (reducedMotion) {
            // No ring: a steady, soft light over the organ while the cue holds.
            Object.assign(u.uRadius, { value: reach * 0.4 });
            Object.assign(u.uWidth, { value: reach });
            opacity *= 0.35;
            if (!entry.wanted) {
              remove(key, entry);
              continue;
            }
          } else {
            entry.ring += step;
            const progress = Math.min(1, entry.ring / RIPPLE_SECONDS);
            Object.assign(u.uRadius, {
              value: reach * MathUtils.smoothstep(progress, 0, 1),
            });
            Object.assign(u.uWidth, { value: reach * 0.1 });
            opacity *= 1 - progress;
            if (progress >= 1) {
              if (entry.wanted) rung.add(key);
              remove(key, entry);
              continue;
            }
            animating = true;
          }
        } else if (cue.effect === "sweep") {
          const height = Math.max(box.max.y - box.min.y, 1e-4);
          const width = height * 0.12;
          const phase = (clock / SWEEP_SECONDS) % 1;
          Object.assign(u.uSweepY, {
            value: box.max.y + width - (height + 2 * width) * phase,
          });
          animating ||= moving && intensity > 0;
        } else if (cue.effect === "wave") {
          Object.assign(u.uTime, { value: clock * WAVE_SPEED });
          animating ||= moving && intensity > 0;
        }
        Object.assign(u.uOpacity, { value: opacity });
        if (elapsed === FADE_SECONDS && entry.target === 0 && cue.effect !== "ripple") {
          remove(key, entry);
        }
      }
      return animating;
    },
    /** The effects drawn now, by key: for tests and debugging. */
    get active() {
      return [...entries.keys()];
    },
    dispose(): void {
      for (const [key, entry] of entries) remove(key, entry);
      rung.clear();
    },
  };
}
