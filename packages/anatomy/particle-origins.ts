/**
 * Where an organ sits in the frame of the vessel particle paths (BodyParts3D,
 * metres, +Y up, +Z front, +X subject's left). A particle source can name one
 * of these as its origin, so its particles leave that organ along the nearest
 * vessel paths instead of following the authored flow.
 *
 * BodyParts3D merges its organs per body system, so these points come from
 * the centre of each HRA organ group in `hra-m.ao.glb`, placed on the
 * BodyParts3D body with `HRA_TO_PARTICLE_FRAME`. Paired organs sit on the
 * midline between both sides. They are illustrative.
 */
export const PARTICLE_ORIGINS = {
  brain: [0.001, 1.61, 0.129],
  heart: [0.017, 1.295, 0.138],
  lung: [0.004, 1.317, 0.106],
  liver: [-0.035, 1.193, 0.114],
  gallbladder: [-0.071, 1.179, 0.157],
  pancreas: [0.02, 1.167, 0.112],
  spleen: [0.076, 1.196, 0.069],
  kidney: [0.006, 1.124, 0.083],
  smallintestine: [0.03, 1.068, 0.162],
  colon: [0.013, 1.025, 0.128],
  urinarybladder: [-0.005, 0.879, 0.121],
  prostate: [-0.001, 0.869, 0.085],
} as const satisfies Record<string, readonly [number, number, number]>;

/** An HRA organ-group key (after `normaliseGroup`) particles can start from. */
export type ParticleOrigin = keyof typeof PARTICLE_ORIGINS;

export const isParticleOrigin = (group: string): group is ParticleOrigin =>
  Object.hasOwn(PARTICLE_ORIGINS, group);

const HRA_SCALE = 1.7 / 1.824;

/**
 * Places `hra-m.ao.glb` on the BodyParts3D body by matching the two skins:
 * scaled from 1.824 m to 1.70 m tall, feet on the ground, and the trunk's
 * depth centred on BodyParts3D's. Read from both pinned atlases.
 */
export const HRA_TO_PARTICLE_FRAME = {
  scale: HRA_SCALE,
  offset: [0, 0.913 * HRA_SCALE, 0.004 * HRA_SCALE + 0.0995],
} as const;
