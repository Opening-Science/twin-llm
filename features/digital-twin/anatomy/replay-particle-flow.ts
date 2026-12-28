import {
  Color,
  type ColorRepresentation,
  DynamicDrawUsage,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  OctahedronGeometry,
  SphereGeometry,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { type GLTF } from "three/addons/loaders/GLTFLoader.js";

import {
  type ParticleKind,
  type ParticleStyle,
} from "../day/charts/your-day-particle-sources";
import { GLUCOSE_EFFECT } from "@/packages/anatomy/effects";
import {
  PARTICLE_ORIGINS,
  type ParticleOrigin,
} from "@/packages/anatomy/particle-origins";

import { type VesselWarp } from "./standalone-vasculature";
import { SCAN_RENDER_ORDER } from "./depth-prepass";
import { createGlucoseFlow } from "./glucose-flow";
import {
  authoredSpacing,
  extractVesselRoutes,
  originHeat,
  outwardDistance,
  outwardParticle,
  type OutwardSegment,
  outwardSegments,
  outwardSlots,
  type VesselRoute,
} from "./vessel-routes";

/** How far towards white a particle is drawn at the origin itself. */
const ORIGIN_HEAT_WHITENING = 0.45;
/** The origin organ's glow swells and fades on this period, in seconds. */
const GLOW_PULSE_SECONDS = 1.6;
/** Share of the glow's opacity the pulse takes away at its faintest. */
const GLOW_PULSE_DEPTH = 0.35;

/** A glow's turn among the glows on one organ; `still` under reduced motion. */
export type GlowTurn = Readonly<{ index: number; count: number; still?: boolean }>;

/**
 * How strongly an origin organ's glow shows at `seconds` of replay, 0 to 1.
 * Alone it swells and fades on its period. When showing sources share an
 * organ (LDL and CRP both leave the liver), their glows take turns, one
 * period each, crossfading into the next, so every colour shows in turn
 * instead of the one drawn last covering the others; the shares always sum
 * to 1. Still (reduced motion), shared glows show an equal share each.
 */
export function glowWeight(seconds: number, turn: GlowTurn = { index: 0, count: 1 }) {
  if (turn.count <= 1) {
    if (turn.still) return 1;
    const wave = 0.5 + 0.5 * Math.cos((2 * Math.PI * seconds) / GLOW_PULSE_SECONDS);
    return 1 - GLOW_PULSE_DEPTH * (1 - wave);
  }
  if (turn.still) return 1 / turn.count;
  const at = (((seconds / GLOW_PULSE_SECONDS) % turn.count) + turn.count) % turn.count;
  const apart = Math.abs(at - turn.index);
  const distance = Math.min(apart, turn.count - apart);
  return distance >= 1 ? 0 : 0.5 + 0.5 * Math.cos(Math.PI * distance);
}

/** Share of the slots near the organ that always show, for a burst that does not swamp the flow. */
const BURST_SHARE = 0.1;

const PHASE_SECONDS: Record<ParticleKind, number> = { glucose: 0, ldl: 0.9, crp: 1.8 };

type Outward = Readonly<{
  routes: readonly VesselRoute[];
  segments: readonly OutwardSegment[];
}>;

/**
 * The outward network per asset and origin. Building it is quadratic in the
 * network's vertices (about 90 ms on the real paths), and it depends only on
 * the asset and the origin, so layers sharing them build it once.
 */
const outwardCache = new WeakMap<
  Pick<GLTF, "animations">,
  { routes?: readonly VesselRoute[]; segments: Map<ParticleOrigin, Outward> }
>();

export function outwardNetwork(
  asset: Pick<GLTF, "animations">,
  nodes: Parameters<typeof extractVesselRoutes>[0],
  origin: ParticleOrigin,
): Outward {
  let entry = outwardCache.get(asset);
  if (!entry) outwardCache.set(asset, (entry = { segments: new Map() }));
  const cached = entry.segments.get(origin);
  if (cached) return cached;
  const clip = asset.animations.find(({ name }) => name === GLUCOSE_EFFECT.clip);
  entry.routes ??= clip ? extractVesselRoutes(nodes, clip) : [];
  const { routes } = entry;
  const network = {
    routes,
    segments: outwardSegments(routes, new Vector3(...PARTICLE_ORIGINS[origin])),
  };
  entry.segments.set(origin, network);
  return network;
}

function markerGeometry(shape: ParticleStyle["shape"], authored: Mesh["geometry"]) {
  if (shape === "authored") return authored.clone().scale(4.5, 4.5, 4.5);
  authored.computeBoundingSphere();
  const radius = (authored.boundingSphere?.radius ?? 0) * 4.5;
  if (shape === "diamond") return new OctahedronGeometry(radius).scale(0.82, 1.25, 0.82);

  const nodes = Array.from({ length: 5 }, (_, i) => {
    const angle = Math.PI / 2 + i * ((2 * Math.PI) / 5);
    return new SphereGeometry(radius * 0.36, 8, 6).translate(
      radius * 0.72 * Math.cos(angle),
      radius * 0.72 * Math.sin(angle),
      0,
    );
  });
  const cluster = mergeGeometries(nodes);
  for (const node of nodes) node.dispose();
  return cluster;
}

export function createReplayParticleFlow(
  asset: Pick<GLTF, "scene" | "animations">,
  kind: ParticleKind,
  shape: ParticleStyle["shape"],
  origin?: ParticleOrigin,
  warp: VesselWarp | null = null,
) {
  const flow = createGlucoseFlow(asset.scene.clone(), asset.animations);
  const authored = flow.particleNodes.find((node) => node instanceof Mesh);
  if (!(authored instanceof Mesh)) {
    flow.dispose();
    throw new Error("The authored particle mesh is missing.");
  }
  const geometry = markerGeometry(shape, authored.geometry);
  const material = new MeshBasicMaterial({
    depthTest: false,
    depthWrite: false,
    transparent: true,
    toneMapped: false,
  });
  const mesh = new InstancedMesh(geometry, material, flow.maxParticles);
  mesh.renderOrder = SCAN_RENDER_ORDER + 1;
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.name = origin
    ? `ReplayParticles:${kind}:${shape}:${origin}`
    : `ReplayParticles:${kind}:${shape}`;
  const { routes, segments } = origin
    ? outwardNetwork(asset, flow.particleNodes, origin)
    : { routes: [], segments: [] };
  const slots =
    routes.length > 0
      ? outwardSlots(
          segments,
          authoredSpacing(routes, flow.maxParticles),
          flow.maxParticles,
          BURST_SHARE,
        )
      : [];
  // Without an origin, or any route to leave it by, the authored flow plays.
  const outward = slots.length > 0;
  // Full density fills every slot, so the particles keep the authored spacing.
  const capacity = outward ? slots.length : flow.maxParticles;
  // Any reading at all shows the burst near the organ.
  const burst = slots.filter((slot) => slot.burst).length;
  let time = PHASE_SECONDS[kind];
  /** The glow pulses on real time, whatever the flow's speed. */
  let pulseTime = 0;
  let glowTurn: GlowTurn = { index: 0, count: 1 };
  let speed = 1;
  if (!outward) flow.update(time);

  const position = new Vector3();
  const scale = new Vector3();
  const matrix = new Matrix4();
  const base = new Color();
  const tint = new Color();
  const white = new Color(1, 1, 1);
  let glow: Readonly<{ material: MeshBasicMaterial; opacity: number }> | null = null;
  const at = new Vector3();
  const updateMarkers = () => {
    // The animation tree stays detached. Its world matrices are already in Atlas space.
    flow.root.updateMatrixWorld(true);
    for (let i = 0; i < mesh.count; i++) {
      const node = flow.particleNodes[i]!;
      if (outward) {
        const size = outwardParticle(slots[i]!, time, position);
        const heat = originHeat(outwardDistance(slots[i]!, time));
        mesh.setColorAt(i, tint.copy(base).lerp(white, ORIGIN_HEAT_WHITENING * heat));
        matrix
          .compose(position, node.quaternion, scale.setScalar(size))
          .premultiply(flow.root.matrixWorld);
      } else matrix.copy(node.matrixWorld);
      // Fitted vessels (#1133): only the position follows them; size and turn stay.
      if (warp) {
        warp(at.setFromMatrixPosition(matrix));
        matrix.setPosition(at);
      }
      mesh.setMatrixAt(i, matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    if (glow) {
      glow.material.opacity = glow.opacity * glowWeight(pulseTime, glowTurn);
    }
  };
  return {
    mesh,
    setVesselsVisible(visible: boolean) {
      mesh.visible = visible && mesh.count > 0;
      return mesh.visible;
    },
    setColor(color: ColorRepresentation) {
      base.set(color);
      // An outward flow tints each marker itself, hotter near the organ.
      material.color.set(outward ? white : base);
      updateMarkers();
    },
    /** Pulses the origin organ's glow with the flow; `null` stops it. */
    setGlow(material: MeshBasicMaterial | null) {
      glow = material && { material, opacity: material.opacity };
      updateMarkers();
    },
    /** This glow's turn among the glows on the same organ (`glowWeight`). */
    setGlowTurn(turn: GlowTurn) {
      glowTurn = turn;
      updateMarkers();
    },
    /** How fast the outward flow runs, as a multiple of the authored speed. */
    setSpeed(multiplier: number) {
      if (!Number.isFinite(multiplier) || multiplier <= 0) {
        throw new RangeError("Particle speed must be a finite number above 0.");
      }
      speed = multiplier;
    },
    setDensity(density: number) {
      // The burst always shows; the reading decides how far the flow reaches.
      mesh.count = density > 0 ? burst + Math.round(density * (capacity - burst)) : 0;
      updateMarkers();
    },
    /** `glowClock`: the glows' shared clock, so glows on one organ stay in turn. */
    update(deltaSeconds: number, glowClock?: number) {
      pulseTime = glowClock ?? pulseTime + deltaSeconds;
      // Only the outward flow has a speed; the authored clip always plays at 1x.
      time += outward ? deltaSeconds * speed : deltaSeconds;
      if (!outward) flow.update(deltaSeconds);
      updateMarkers();
    },
    dispose() {
      flow.dispose();
      mesh.removeFromParent();
      mesh.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
