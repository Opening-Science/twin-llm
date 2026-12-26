# Glucose vessel particles - #861

## Asset

- `glucose-particles.glb`: particles only, **1,749,892 bytes**, SHA-256
  `000834e73f4b008eb81a753a50d924ce52a8564b1cdec10bdb3911f90429d169`, pinned in `packages/anatomy/effects.ts`. It contains no anatomy and is loaded beside the original atlas.
- [Optional Three.js density adapter](../features/digital-twin/glucose-density-control.ts).

Like the atlases, the GLB is never committed. `bun run anatomy:fetch` downloads it from the `anatomy-effects-v1` release into gitignored `data/anatomy/glucose-particles/` (or `$ANATOMY_DATA_DIR`) and installs it only when its bytes match the pin; provenance is in `PROVENANCE.md`. The editable Blender source, route data, authoring scripts and detailed validation reports are not in the repository; reauthoring needs them, playing the GLB does not.

Both viewers use [`loadVesselParticleAsset`](../features/digital-twin/anatomy/load-vessel-particle-asset.ts) to load this file. Your Twin renders the authored glucose particles, on BodyParts3D and, on the female demo body, on HRA female while it draws BodyParts3D's fitted vessels; in Your Day, pressing **Play** runs the same vessel paths for glucose, LDL, and CRP on the organ-pickable HuBMAP atlas. The paths were authored for BodyParts3D; HuBMAP shows BodyParts3D's vessels, placed and fitted to the atlas in [`standalone-vasculature.ts`](../features/digital-twin/anatomy/standalone-vasculature.ts), and the particles are moved by the same frame (`vesselFrameOf`) and fit (`vesselWarpOf`), so they run along those vessels: median 2.2 mm from the nearest vessel on HRA female, 2.4 mm on HRA male. With the peripheral nerves, the arm vessels are also turned onto the arm nerves (`limb-match.ts`), and the particles follow that turn (`followVesselMove`): median 1.9 mm in the arms. Pausing stops the particles but keeps the same body.

## Reference and scope

Authored from a BodyParts3D Blender scene, SHA-256
`34ebe915562f79c5012553c24cf6b7f62f0dfc0162e109dd3351c83728b930ac`. The repository's matching atlas pin is `bodyparts3d.ao.glb`, SHA-256 `a65116b5ac9e33f37794e0f364bbf1375e29af3212a458caace107a983274855`. This is not a fitted-ANNY asset.

Standing pose only: the scene has no armature, so walking/running deformation and fitted-atlas compatibility remain dependencies for #865.

Routes were derived from cross-sections of connected vessel geometry, with interior and wall-clearance checks. They cover torso, neck, arms and legs, with bends and branch regions. This is not a complete vascular network or a physiological circulation model.

## Animation contract

| Property           | Value                                                                 |
| ------------------ | --------------------------------------------------------------------- |
| Embedded clip      | `GlucoseFlow`                                                         |
| Duration           | Exactly 12 seconds, starting at time 0                                |
| Tracks             | 360 LINEAR translation/scale channels                                 |
| Particle count     | 180 nodes; one shared mesh and material                               |
| Geometry           | 80 triangles per particle; 14,400 rendered particle triangles         |
| Authoring sampling | 60 Hz, then redundant-key reduction at 0.000001 tolerance             |
| Units              | Metres                                                                |
| Export frame       | glTF +Y up, +Z front, +X subject's left; original atlas origin        |
| Dependencies       | Core glTF 2.0; no required extensions, simulations, caches or scripts |

Repeat the action indefinitely at **1x**; glTF does not store a loop flag. All track endpoints match. Particles shrink at route exits and reset only while zero-sized, so no return path is visible.

### Density

Each of the 180 animated mesh nodes carries glTF `extras`:

```json
{ "glucoseDensityRank": 0, "glucoseDensityCount": 180, "glucoseDensityVersion": 1 }
```

Ranks are unique from 0 to 179. Node names `GlucoseParticle_000` to `GlucoseParticle_179` are the fallback for importers that drop extras; keep either through any optimisation step.

For density `d` in `[0, 1]`, show only nodes with `rank < floor(d * 180 + 0.5)`: 0%, 25%, 50% and 100% give 0, 45, 90 and 180 particles. This is a fraction of the authored pool, not particles per volume. Toggle node visibility only, never the animated transforms, opacity, clip time or playback rate. Visibility is not keyed, so hidden particles keep moving and reappear in phase. At 25% all 21 routes are already covered.

### Your Day replay

Only visible charts can drive particles. When an organ is selected, its displayed charts drive particles instead of the dashboard charts, and the organ's source choices do not change the dashboard's. One selected source per biomarker controls density; use the source picker if more than one eligible chart is visible. Removing the active source from the dashboard stops its effect without switching to another chart. Re-add that chart or explicitly choose another visible source to resume.

| Biomarker               | Replay marker                           | Fixed display scale (full density) | Reading at the cursor                                                    |
| ----------------------- | --------------------------------------- | ---------------------------------- | ------------------------------------------------------------------------ |
| Blood or sensor glucose | Gold, authored shape                    | 300 mg/dL                          | Current reading from the selected series; hide on a gap or stale reading |
| LDL cholesterol         | Blue diamond                            | 300 mg/dL                          | Last recorded result on that local day, starting at its recorded time    |
| CRP                     | Purple pentagonal cluster of five nodes | 30 mg/L                            | Last recorded result on that local day, starting at its recorded time    |

Density is `clamp(normalized reading / full-density value, 0, 1)`. LDL readings in `mmol/L` are converted to `mg/dL` before calculating density. The fixed scales are visual, not clinical thresholds. Eligible lab charts use recognized LOINC codes or exact recognized names for uncoded rows with compatible units; the feature does not assign LOINC codes to imported data. LDL and CRP results and their recorded times are shown on their charts. Try them in the synthetic demo on October 27 by adding the LDL cholesterol and C-reactive protein charts and seeking past 08:40.

To set a source's color and shape, edit its `style` in [`your-day-particle-sources.ts`](../features/digital-twin/day/charts/your-day-particle-sources.ts). `color` names a twin palette token; `shape` is `authored`, `diamond`, or `pentagonal-cluster`. Lab full-density values live alongside these styles. A source can also set `origin` to an organ in [`particle-origins.ts`](../packages/anatomy/particle-origins.ts) (#1037): its particles then start at that organ and spread outwards through every vessel path in the body, instead of following the authored flow. The paths are joined where they touch; separate pieces are joined across their shortest gaps, where particles are hidden. Particles leave the organ itself along short spokes to the vessels near it, crowd there, and thin out as they travel. Near the organ they are larger and drawn towards white, and the particles there always show whenever the reading is above zero; the reading decides how far into the body the flow reaches. With `glow: true` the origin organ is drawn in the particles' colour under them while they show, and pulses gently while the replay plays. On an HRA body it is the organ of the atlas on screen (HRA female's liver on a female body), so it covers the drawn organ wherever the vessels were fitted; on BodyParts3D, which has no organ groups, HRA male's is placed on the body and bent with the vessels. When two sources glow from one organ they take turns, each colour crossfading into the next once a pulse, so neither covers the other. `speed` sets how fast particles leave the origin, as a multiple of the authored speed (1 when unset); at the same spacing, faster particles also leave more often. Without an `origin` the authored flow plays. LDL and CRP both start at the liver, with `glow: true` and `speed: 1.2`; glucose keeps the authored flow. All effects reuse the pinned vessel paths and use larger markers for the full-body view. The clip runs at 1x during playback and stops when paused or with reduced motion. Heart rate and timeline speed do not change the clip's rate. **Your Twin** retains the authored appearance and manual density control.

The particles are illustrative; they do not represent measured particles or blood velocity. LDL and CRP use the latest available lab result at the replay time, not continuous measurements. A visible note directly after the anatomy and particle credits explains this without opening a menu.

Your Day draws markers on a transparent canvas above the anatomy, without intercepting drag, touch, or wheel input. The overlay shares the body's camera projection and atlas placement, but requests its own frames at the display's cadence during visible playback. Marker motion and density changes don't redraw the body. Camera motion updates both canvases, and heart motion still redraws the body on its own schedule.

### Attachment

Positions are baked in the original atlas frame. Put the root under the same atlas-level fit/placement transform as the anatomy, as a sibling, not under a vessel mesh. There are no skin weights; rigidly parenting the asset to a moving body is not enough.

Particles use an opaque warm-gold emissive material.

## Checks

- Khronos glTF Validator 2.0.0-dev.3.10: zero errors and zero warnings.
- Wall clearance at the pinned particle size, sampled at 240 Hz: 474,924 visible samples, zero outside a vessel, minimum particle-to-wall margin **0.177 mm**. Interior tests use a majority vote over three oblique rays; this is a sampled geometric check, not a medical validation.
- Density at all 101 settings: exact, monotonic counts; all 21 routes covered at 25%; clip time, rate and visibility kept through mixer updates; invalid input rejected without changing visibility.
- The clip loads and plays with the stock Three.js `GLTFLoader` and `AnimationMixer`.

## Attribution

Your Day links to these credits below the replay rather than displaying them inside the viewer.

BodyParts3D, (c) The Database Center for Life Science, licensed under CC Attribution 4.0 International: https://creativecommons.org/licenses/by/4.0/

Derivative changes: measured illustrative particle routes and baked animation, particle mesh and material. Retain the source attribution on redistributed anatomy and derivatives. The repository records a pending upstream licence-confirmation caveat about the former CC BY-SA 2.1 JP licence; this asset does not resolve it. See [the anatomy licence notes](anatomy.md).
