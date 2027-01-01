import {
  Box3,
  type Camera,
  Color,
  MathUtils,
  Matrix4,
  Mesh,
  type Object3D,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
  Vector3,
} from "three";

import { type OrganSystem } from "@/packages/anatomy/systems";

import { type AtlasGlowCue } from "../replay/replay-glow-cues";
import { type AtlasPart } from "./prepare-atlas";

const PULSE_SECONDS = 1.8;
const MAX_FRAME_DELTA = 0.1;
const FADE_SECONDS = 0.35;

const VERTEX = /* glsl */ `
uniform vec3 uCenter;
uniform vec2 uHalfSize;
varying vec2 vPoint;
void main() {
  vPoint = position.xy * 2.0;
  gl_Position = projectionMatrix * vec4(uCenter.xy + vPoint * uHalfSize, uCenter.z, 1.0);
}
`;

const FRAGMENT = /* glsl */ `
uniform vec3 uTint;
uniform float uOpacity;
uniform float uRipple;
uniform float uRippleStrength;
varying vec2 vPoint;

// A round halo: a soft core, a faint luminous rim, and while replay plays a
// ripple that spreads from the centre and fades as it reaches the rim.
void main() {
  float r = length(vPoint);
  float core = exp(-2.6 * r * r);
  float rimOffset = (r - 0.72) / 0.14;
  float rim = 0.14 * exp(-rimOffset * rimOffset);
  float rippleRadius = mix(0.18, 0.96, uRipple);
  float rippleOffset = (r - rippleRadius) / 0.07;
  float ripple =
    0.32 * uRippleStrength * (1.0 - uRipple) * exp(-rippleOffset * rippleOffset);
  float edge = 1.0 - smoothstep(0.7, 1.0, r);
  float alpha = min(1.0, core * 0.9 + rim + ripple) * edge * uOpacity;
  gl_FragColor = vec4(uTint, alpha);
  #include <colorspace_fragment>
}
`;

type OrderedCue = AtlasGlowCue & { order: number };
type GlowPart = Pick<AtlasPart, "mesh" | "system"> & Partial<Pick<AtlasPart, "group">>;
type PartBounds = Readonly<{
  mesh: GlowPart["mesh"];
  box: Box3;
  system: OrganSystem;
  group: string | null;
}>;

/** A system cue with `groups` covers only those groups; a part without a group follows the system. */
const covers = (cue: OrderedCue | undefined, part: PartBounds) =>
  cue && (!cue.groups || part.group === null || cue.groups.includes(part.group))
    ? cue
    : undefined;

function stronger(a: OrderedCue | undefined, b: OrderedCue | undefined) {
  if (
    !a ||
    (b &&
      (b.intensity > a.intensity || (b.intensity === a.intensity && b.order < a.order)))
  )
    return b;
  return a;
}

function createCloud(
  geometry: PlaneGeometry,
  cue: OrderedCue,
  bounds: readonly PartBounds[],
) {
  const uniforms = {
    uCenter: { value: new Vector3() },
    uHalfSize: { value: new Vector2() },
    uTint: { value: new Color(cue.color) },
    uOpacity: { value: 0 },
    uRipple: { value: 0 },
    uRippleStrength: { value: 0 },
  };
  const material = new ShaderMaterial({
    uniforms,
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
  });
  const cloud = new Mesh(geometry, material);
  // Draw behind the transparent anatomy too; the cloud never writes depth or picks.
  Object.assign(cloud, {
    frustumCulled: false,
    renderOrder: -1,
    raycast: () => undefined,
    visible: false,
  });
  return {
    cloud,
    uniforms,
    cue,
    bounds,
    visibleBox: new Box3(),
    projected: new Box3(),
    intensity: 0,
    from: 0,
    target: 0,
    elapsed: FADE_SECONDS,
    pending: false,
  };
}

export function createAtlasReplayGlow(
  root: Object3D,
  parts: readonly GlowPart[],
  cues: readonly AtlasGlowCue[] = [],
) {
  root.updateWorldMatrix(true, true);
  const inverse = new Matrix4().copy(root.matrixWorld).invert();
  const local = new Matrix4();
  const allBounds = new Box3();
  const partBounds: PartBounds[] = [];
  for (const { mesh, system, group = null } of parts) {
    if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
    const bounds = mesh.geometry.boundingBox;
    if (!bounds || bounds.isEmpty()) continue;
    const box = bounds
      .clone()
      .applyMatrix4(local.multiplyMatrices(inverse, mesh.matrixWorld));
    allBounds.union(box);
    partBounds.push({ mesh, box, system, group });
  }
  const geometry = new PlaneGeometry(1, 1);
  const passes = new Map<string, ReturnType<typeof createCloud>>();
  function retarget(pass: ReturnType<typeof createCloud>, target: number) {
    if (pass.target !== target) {
      Object.assign(pass, { from: pass.intensity, target, elapsed: 0, pending: true });
    }
  }
  function setCues(next: readonly AtlasGlowCue[]) {
    const winners = new Map<OrganSystem | undefined, OrderedCue>();
    next.forEach((cue, order) => {
      if (cue.intensity <= 0) return;
      const candidate = { ...cue, order };
      winners.set(cue.system, stronger(candidate, winners.get(cue.system)) ?? candidate);
    });
    const targets = new Map<OrderedCue, PartBounds[]>();
    for (const part of partBounds) {
      // An organ's own halo shows within a whole-body one, however strong that is.
      const cue = covers(winners.get(part.system), part) ?? winners.get(undefined);
      if (!cue) continue;
      const bounds = targets.get(cue);
      if (bounds) bounds.push(part);
      else targets.set(cue, [part]);
    }
    const active = new Set<string>();
    const ordered = [...targets].sort(
      ([a], [b]) =>
        Number(a.system !== undefined) - Number(b.system !== undefined) ||
        a.intensity - b.intensity ||
        b.order - a.order,
    );
    ordered.forEach(([cue, bounds], index) => {
      // Reuse a cloud if its color and covered anatomy match, even across different cues.
      const systems = [...new Set(bounds.map(({ system }) => system))].sort();
      const key = JSON.stringify([
        cue.system,
        cue.groups ?? null,
        cue.color.toLowerCase(),
        systems,
      ]);
      active.add(key);
      const pass = passes.get(key) ?? createCloud(geometry, cue, bounds);
      if (!passes.has(key)) {
        passes.set(key, pass);
        root.add(pass.cloud);
      }
      retarget(pass, cue.intensity);
      Object.assign(pass.cloud, { renderOrder: index - ordered.length });
    });
    for (const [key, pass] of passes) if (!active.has(key)) retarget(pass, 0);
  }
  setCues(cues);

  const view = new Matrix4();
  const viewBounds = new Box3();
  const corner = new Vector3();
  const size = new Vector3();
  let phase = 0;
  let wasPulsing = false;
  let rippleStrength = 0;
  return {
    get clouds() {
      return [...passes.values()].map(({ cloud }) => cloud);
    },
    setCues,
    frame(
      camera: Camera,
      delta: number,
      playing: boolean,
      reducedMotion: boolean,
    ): boolean {
      if (passes.size === 0) return false;
      camera.updateWorldMatrix(true, false);
      root.updateWorldMatrix(true, false);
      view.multiplyMatrices(camera.matrixWorldInverse, root.matrixWorld);
      viewBounds.copy(allBounds).applyMatrix4(view);
      viewBounds.getSize(size);
      const margin = Math.max(size.length() * 0.02, 0.001);
      // A small system (the brain alone) still gets a halo that reads at body scale.
      const minRadius = Math.max(size.x, size.y) * 0.13;
      const back = viewBounds.min.z - margin;
      const perspective = camera.projectionMatrix.elements[11] === -1;
      let anyVisible = false;
      let fading = false;
      const step = Math.min(delta, MAX_FRAME_DELTA);
      for (const [key, pass] of passes) {
        const { bounds, visibleBox, cloud, projected, uniforms, cue } = pass;
        visibleBox.makeEmpty();
        for (const { mesh, box } of bounds) if (mesh.visible) visibleBox.union(box);
        const visible = !visibleBox.isEmpty() && back < 0;
        // The first demand frame may include time spent idle before the cue changed.
        const elapsed =
          reducedMotion || !visible
            ? FADE_SECONDS
            : Math.min(pass.elapsed + (pass.pending ? 0 : step), FADE_SECONDS);
        const intensity = MathUtils.lerp(
          pass.from,
          pass.target,
          MathUtils.smoothstep(elapsed, 0, FADE_SECONDS),
        );
        Object.assign(pass, { elapsed, intensity, pending: false });
        if (elapsed === FADE_SECONDS && pass.target === 0) {
          cloud.removeFromParent();
          cloud.material.dispose();
          passes.delete(key);
          continue;
        }
        fading ||= elapsed < FADE_SECONDS;
        Object.assign(cloud, { visible: visible && intensity > 0 });
        if (!visible) continue;
        anyVisible = true;
        projected.makeEmpty();
        const { min, max } = visibleBox;
        for (const x of [min.x, max.x]) {
          for (const y of [min.y, max.y]) {
            for (const z of [min.z, max.z]) {
              corner.set(x, y, z).applyMatrix4(view);
              if (perspective) corner.multiplyScalar(back / Math.min(corner.z, -margin));
              projected.expandByPoint(corner);
            }
          }
        }
        const center = projected.getCenter(uniforms.uCenter.value);
        center.setZ(back);
        projected.getSize(size);
        const extent = Math.max(size.x, size.y);
        // A smooth shape, not the anatomy's outline. The whole body's is an oval
        // that runs the body's length, head to feet; a system's is a circle
        // around all of that system.
        if (cue.system === undefined) {
          uniforms.uHalfSize.value.set(
            Math.max(size.x * 0.75, size.y * 0.27),
            size.y * 0.6,
          );
        } else {
          const radius = Math.max(extent * 0.62, minRadius);
          uniforms.uHalfSize.value.set(radius, radius);
        }
      }
      const pulse = anyVisible && playing && !reducedMotion;
      if (pulse && wasPulsing)
        phase = (phase + Math.min(delta, MAX_FRAME_DELTA) / PULSE_SECONDS) % 1;
      wasPulsing = pulse;
      const gain = reducedMotion ? 1 : 0.8 + 0.2 * Math.sin(Math.PI * phase) ** 2;
      // The ripple eases out on pause rather than vanishing mid-ring.
      const rippleTarget = pulse ? 1 : 0;
      rippleStrength = reducedMotion
        ? 0
        : MathUtils.damp(
            rippleStrength,
            rippleTarget,
            6,
            Math.min(delta, MAX_FRAME_DELTA),
          );
      if (Math.abs(rippleStrength - rippleTarget) < 0.01) rippleStrength = rippleTarget;
      for (const { uniforms, intensity } of passes.values()) {
        Object.assign(uniforms.uOpacity, { value: intensity * gain * 0.87 });
        Object.assign(uniforms.uRipple, { value: phase });
        Object.assign(uniforms.uRippleStrength, { value: rippleStrength });
      }
      return pulse || fading || rippleStrength !== rippleTarget;
    },
    dispose(): void {
      for (const { cloud } of passes.values()) {
        cloud.removeFromParent();
        cloud.material.dispose();
      }
      passes.clear();
      geometry.dispose();
    },
  };
}
