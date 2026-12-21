# PROVENANCE

## TwinLLM product

- Repository: https://github.com/Opening-Science/twin-llm
- License: Apache-2.0 for TwinLLM original work — see `LICENSE` and `NOTICE`

## LLM Arena shell

- Upstream: https://github.com/adrianhajdin/llm-arena @ package 0.1.0
- License identifier: NOASSERTION (no upstream LICENSE file)
- The multi-model chat shell (`features/arena/`) began from it; the leaderboard and vote data model derived from it were removed in October 2026. Attribution: `NOTICE`.

## Interaction patterns

The ui-kit's `StepTrace`, `UndoButton`, `HoldToConfirm`, `StatusLattice` and `Rating` were written from scratch in this repository. Apart from the pagination below, no third-party UI component code is included.

## shadcn/ui Pagination

- Upstream: https://github.com/shadcn-ui/ui (Pagination component)
- License: MIT, Copyright (c) 2023 shadcn
- `infrastructure/ui-kit/pagination.tsx` (added in #961) is adapted from it. Attribution: `NOTICE`.

## open-twin pins

Synced (not vendored) at SHA:

- `aa92cf40713ffd3f4e1d5682ea3ae324ad1e4c7a`

See `docs/open-twin-pins.md` and `scripts/sync-open-twin.sh`. Checkout lives in gitignored `.open-twin/`.

| Package                             | Path                                         | Pin                                        |
| ----------------------------------- | -------------------------------------------- | ------------------------------------------ |
| `@open-twin/fhir-core`              | `.open-twin/packages/fhir-core`              | `aa92cf40713ffd3f4e1d5682ea3ae324ad1e4c7a` |
| `@open-twin/fhir-r4`                | `.open-twin/packages/fhir-r4`                | `aa92cf40713ffd3f4e1d5682ea3ae324ad1e4c7a` |
| `@open-twin/aggregate`              | `.open-twin/packages/aggregate`              | `aa92cf40713ffd3f4e1d5682ea3ae324ad1e4c7a` |
| `@open-twin/provider-oura`          | `.open-twin/packages/provider-oura`          | `aa92cf40713ffd3f4e1d5682ea3ae324ad1e4c7a` |
| `@open-twin/provider-google-health` | `.open-twin/packages/provider-google-health` | `aa92cf40713ffd3f4e1d5682ea3ae324ad1e4c7a` |
| `@open-twin/provider-whoop`         | `.open-twin/packages/provider-whoop`         | `aa92cf40713ffd3f4e1d5682ea3ae324ad1e4c7a` |
| `@open-twin/anchor-layer`           | `.open-twin/packages/anchor-layer`           | `aa92cf40713ffd3f4e1d5682ea3ae324ad1e4c7a` |

`@open-twin/anchor-layer` is used for its data only (`data/anchor-layer.v1.json`, sha256 `7adc42afaa03ee568a9f8eea5b451a8b51c9851e116f90951009d1b31894682e`, checked against its sidecar by `bun run sync:verify`). Upstream compiled it from the Anchor workbook `2026_07_28_OpenTwin_AnchorLayer_v3_Consolidated.xlsx` (source sha256 `42c027317bad0511ae3faed46f3ae49c2fb86f175fe8c58982d403c32d8f987e`). What TwinLLM adds on top is listed in `docs/biomarkers.md`.

### TwinLLM-only host adapters (contribute upstream when possible)

- `infrastructure/open-twin-adapters/oura.ts` — `HostOuraTokenHandler.lastTokens()` (renamed from `getTokens()` because upstream now has its own); `getAuthorizationUrl` over the public barrel, adding `state`
- `infrastructure/open-twin-adapters/oura-bundle.ts` — `buildOuraFhirBundle` over `buildOuraBundle` from the public `@open-twin/provider-oura` barrel
- `infrastructure/open-twin-adapters/whoop.ts` — `fetchWhoopWindow` / `buildWhoopFhirBundle` over the public barrel (`getWhoopData`, `buildWhoopBundleFromPayload`)
- `infrastructure/open-twin-adapters/google-health.ts` — restore/persist credential helpers; `buildGoogleHealthFhirBundle` (`google-health-bundle.ts`) over `buildBundleFromResponses` with the person's shared subject
- `infrastructure/open-twin-adapters/aggregate.ts` — `aggregateWearableBundles` over `aggregate` from the public barrel, for Oura, WHOOP and Google Health; not read by any screen yet
- `infrastructure/open-twin-adapters/vitronic.ts` — `buildVitronicFhirBundle` over `buildBundleFromVitronicResponse` from the public barrel, for synthetic scan measurements with the person's shared subject; no upstream edits
- `infrastructure/open-twin-adapters/source-reliability.ts` — the reliability table (`reliabilityFor`) and evidence-based source selection (`selectSource`), copied from open-twin@2fd26911 (MIT) after upstream removed them in #300
- Sync packaging only (no upstream `*.ts` edits): any `workspace:` spec (`workspace:*`, `workspace:^`) → `file:../fhir-core`, then peer-pin for host install; flatten nested bun redirects
- Upgrade: `bash scripts/sync-open-twin.sh <sha>` then `bun install` (see `docs/open-twin-pins.md`)

## Reference anatomy atlases (fetched, not committed)

Downloaded by `bun run anatomy:fetch` from `https://opentwin.opening.science/models/` into gitignored `data/anatomy/`; every byte is checked against the pin in `packages/anatomy/manifest.ts`. The build commit behind these files is not published upstream, and the HRA source release is not recorded upstream.

| Atlas               | File                 | Bytes      | SHA-256                                                            | ETag                  | Last-Modified |
| ------------------- | -------------------- | ---------- | ------------------------------------------------------------------ | --------------------- | ------------- |
| BodyParts3D         | `bodyparts3d.ao.glb` | 10,333,316 | `a65116b5ac9e33f37794e0f364bbf1375e29af3212a458caace107a983274855` | `"dkscw4cycge865h8k"` | 2026-08-18    |
| HuBMAP HRA (female) | `hra.ao.glb`         | 15,388,344 | `37468cf1180b0367a698d40eefd962df0b12a53c1ce74a29d8b70a8af5dc0eb1` | `"dksd31cn5gxs95tq0"` | 2026-08-18    |
| HuBMAP HRA (male)   | `hra-m.ao.glb`       | 8,489,716  | `5d820f289a529ef6ee6d2a1158c867d33f25dceaf269eebbbcd46f85b602addc` | `"dksd31t6ixvk51ypg"` | 2026-08-18    |

## Kiosk wake word models (fetched, not committed)

Downloaded by `bun run wake-word:fetch` from Hugging Face `benjamin-paine/hey-buddy` at commit `68a13d58e216e8e4837559ae665ca3e9769b41c2` into gitignored `data/wake-word/`; every byte is checked against the pin in `packages/wake-word/manifest.ts`. Hey Buddy! by Benjamin Paine, models CC BY 4.0 (model card), run in the browser by `hey-buddy-onnx` 0.1.2 (Apache-2.0) and `onnxruntime-web` (MIT), both from npm. `hey-buddy.onnx` listens for "Hey buddy": a stand-in until the "Hey twin" model trained for TwinLLM is pinned here.

| Model                   | File                    | Bytes     | SHA-256                                                            |
| ----------------------- | ----------------------- | --------- | ------------------------------------------------------------------ |
| Mel spectrogram         | `mel-spectrogram.onnx`  | 1,087,958 | `ba2b0e0f8b7b875369a2c89cb13360ff53bac436f2895cced9f479fa65eb176f` |
| Speech embedding        | `speech-embedding.onnx` | 1,326,578 | `70d164290c1d095d1d4ee149bc5e00543250a7316b59f31d056cff7bd3075c1f` |
| Voice activity (Silero) | `silero-vad.onnx`       | 1,807,522 | `a35ebf52fd3ce5f1469b2a36158dba761bc47b973ea3382b3186ca15b1f5af28` |
| "Hey buddy" (stand-in)  | `hey-buddy.onnx`        | 1,186,048 | `dfeb1222f8b45da7b151aa66882404632a4d058860828ac29a6756616fbaf397` |

## Anatomy effects (release download, not committed)

Downloaded by `bun run anatomy:fetch` from the `anatomy-effects-v1` release of this repository into gitignored `data/anatomy/glucose-particles/`; every byte is checked against the pin in `packages/anatomy/effects.ts`. Made by the Open Science Foundation from the BodyParts3D atlas (`bodyparts3d.ao.glb`, pinned above) in Blender: particle paths measured inside the vessels and baked as animation. The Blender source and route scripts are not published.

| Effect            | File                    | Bytes     | SHA-256                                                            | Made       |
| ----------------- | ----------------------- | --------- | ------------------------------------------------------------------ | ---------- |
| Glucose particles | `glucose-particles.glb` | 1,749,892 | `000834e73f4b008eb81a753a50d924ce52a8564b1cdec10bdb3911f90429d169` | 2026-11-19 |

## Peripheral nerves (release download or made locally by Blender, not committed)

Source: Z-Anatomy `NervousSystem100.fbx` (z-anatomy.com, based on BodyParts3D © The Database Center for Life Science, CC BY-SA 4.0), from `https://github.com/LluisV/Z-Anatomy/raw/PC-Version/Resources/Models/FBX/NervousSystem100.fbx`, 53,887,724 bytes, SHA-256 `3ea1aad64956cad27348a27b8fb50494b7cc307c6bc77bee0810ec2a67dff2b1`, downloaded 2026-12-16; pinned in `packages/anatomy/nerves.ts` and never committed. `scripts/blender/fit_nerves.py` opens it only with Blender's FBX importer, keeps the spinal nerve roots and cauda equina, the brachial plexus with the arm nerves, the intercostal nerves, the lumbar and sacral plexus with the leg nerves and the vagus, simplifies them, and fits them to the pinned HRA atlas with one uniform scale and a translation; each arm's branches are then turned rigidly at the shoulder, elbow and wrist to the arm pose of the pinned rigged ANNY demo body (`anny-adult-f.rigged.glb` or `anny-adult-m.rigged.glb`). The output goes to gitignored `data/anatomy/nerves/` (CC BY-SA 4.0) and is served only when its bytes match the pin. Both files are assets of this repository's release `anatomy-nerves-v1`; `bun run anatomy:fetch` downloads them.

| Nerves for          | File                                | Bytes     | SHA-256                                                            | Made       |
| ------------------- | ----------------------------------- | --------- | ------------------------------------------------------------------ | ---------- |
| HuBMAP HRA (female) | `nerves/z-anatomy-nerves.hra-f.glb` | 2,083,020 | `eb513800ebca2614e517ec84f4880df48191ee139e80328e3fcc39c7dd1f5598` | 2026-12-16 |
| HuBMAP HRA (male)   | `nerves/z-anatomy-nerves.hra-m.glb` | 2,093,604 | `0f218621109549783b3e4556ee0b20c37cba41bc8b68123a6a44b09b0f3abbf6` | 2026-12-16 |

## Brain regions (fetched, not committed)

Source: HuBMAP Human Reference Atlas, reference organs "brain, female" and "brain, male" (Allen brain), version 1.4, CC BY 4.0, from `https://cdn.humanatlas.io/digital-objects/ref-organ/brain-female/v1.4/assets/3d-allen-f-brain.glb` and `https://cdn.humanatlas.io/digital-objects/ref-organ/brain-male/v1.4/assets/3d-allen-m-brain.glb`, first downloaded 2026-12-28. Used unchanged. Made by Kristen Browne and Heidi Schlehlein, 2024, "3D Reference Organ for Brain, Female v1.4" (https://doi.org/10.48539/HBM674.NTLM.353) and "3D Reference Organ for Brain, Male v1.4" (https://doi.org/10.48539/HBM538.NKCT.649), HuBMAP; made with data from the Allen brain reference atlas (Ding et al. 2016, "Comprehensive Cellular-Resolution Atlas of the Adult Human Brain", Journal of Comparative Neurology 524 (16), 3127–3481). The makers mirrored the 141 structures to make a whole brain and resized it to the Visible Human bodies. `bun run anatomy:fetch` downloads them into gitignored `data/anatomy/brain/`; every byte is checked against the pin in `packages/anatomy/brain.ts`, and the app serves them from its own route.

| Brain regions for   | File                         | Bytes      | SHA-256                                                            |
| ------------------- | ---------------------------- | ---------- | ------------------------------------------------------------------ |
| HuBMAP HRA (female) | `brain/3d-allen-f-brain.glb` | 11,983,380 | `f20d87a347f8d5c6467439cba7db18f19307d29b2c3e0c2b6ddb7e9d49e1c1fc` |
| HuBMAP HRA (male)   | `brain/3d-allen-m-brain.glb` | 11,982,812 | `c97d7d0b9ff0baebbdec5566fa7b08d789195ef965e0bd04cf743a8d683882db` |

## Synthetic demo bodies (fetched, not committed)

Downloaded by `bun run anatomy:fetch` from `https://opentwin.opening.science/models/` into gitignored `data/anatomy/`; every byte is checked against the pin in `packages/anatomy/demo-bodies.ts`. ANNY (NAVER LABS Europe / NAVER Corporation, arXiv:2511.03589), baked by open-twin-xr `scripts/anny/bake.py` and posed to BodyParts3D; Apache-2.0 code over CC0-1.0 shape assets; no scan of any person. The build commit behind these files is not published upstream.

| Body                | File                                | Bytes   | SHA-256                                                            | ETag                 | Last-Modified |
| ------------------- | ----------------------------------- | ------- | ------------------------------------------------------------------ | -------------------- | ------------- |
| ANNY adult (male)   | `anny-adult-m.pose-bodyparts3d.glb` | 108,908 | `c1723196c2075a7cfb26e4ca6311119c098e031d88ba5c2ba05b5f40cfe9de2b` | `"dkscw4cycge82c18"` | 2026-08-18    |
| ANNY adult (female) | `anny-adult-f.pose-bodyparts3d.glb` | 110,004 | `72947c1fdcfc8df272f511989d587f04a2fd2d9a3a35d675a3e8bc0aaf75e190` | `"dkscw4cycge82cvo"` | 2026-08-18    |

## Rigged demo bodies (release download or local bake, not committed)

Downloaded by `bun run anatomy:fetch` from the [`anatomy-rigged-v1`](https://github.com/Opening-Science/twin-llm/releases/tag/anatomy-rigged-v1) release of this repository, whose two assets are this repository's own bake (Linux x86_64) and match the pins byte for byte. Or baked by `bun run anatomy:bake-rigged` with `scripts/anatomy/bake-anny-rigged.py` from the `anny` 0.6.2 Python package (NAVER LABS Europe / NAVER Corporation, Apache-2.0 code over CC0-1.0 MakeHuman-derived assets; the package ships its assets) and torch 2.14.1 (the CPU build on Linux and Windows, PyPI's on macOS), both pinned with every other dependency in `scripts/anatomy/bake-anny-rigged.py.lock`. Same phenotypes as the static demo bodies, ANNY's own 104-bone skeleton and skin weights. A download or a bake is installed into gitignored `data/anatomy/` only when its bytes match the pin in `packages/anatomy/rigged-bodies.ts`. No motion-capture data ships with the app: the walk, run, idle and dance-loop clips are computed (`features/digital-twin/motion/gait.ts`, `motion/dance.ts`). A clip made from a video (below) stays on the machine that made it.

| Body                | File                      | Bytes   | SHA-256                                                            |
| ------------------- | ------------------------- | ------- | ------------------------------------------------------------------ |
| ANNY adult (male)   | `anny-adult-m.rigged.glb` | 464,852 | `16d101090af7719069cd78d0a091d7d9c4975bc45df44201f23761ea89553589` |
| ANNY adult (female) | `anny-adult-f.rigged.glb` | 464,816 | `9032bfeb29ba4be8aeb0eb38a81e72c5dd5420a38005913d907c83c4f87fdbe1` |

## Fitted atlases and cleaned meshes (made locally by Blender, not committed)

`bun run blender:fit-atlas` runs `scripts/blender/fit_atlas.py` in Blender 5.2.x LTS (GPL; the scripts drive it as plain scripts, they are not add-ons and ship no Blender code) on the pinned atlases and rigged demo bodies above, after checking each file's SHA-256. It writes fitted atlases and their reports to gitignored `data/anatomy/fitted/`: derivatives of BodyParts3D and HRA under those atlases' licences (`NOTICE`, `docs/anatomy.md`), never committed. `bun run anatomy:quantise-fitted` (glTF-Transform and meshoptimizer, MIT, dev dependencies) writes quantised copies beside them, pinned by size and SHA-256 in `packages/anatomy/fitted-atlases.ts` and served to the viewer only behind "Fit atlas to body". `bun run blender:cleanup` writes cleaned copies of the synthetic ANNY demo body to gitignored `data/anatomy/cleanup-demo/`. No scan of any person, no SMPL or SMPL-X asset and no ANNY SMPL-X topology are used.

## Female skeleton (release download, not committed)

Open-anatomy's s0859 build: meshes made by open-anatomy from case s0859 of the TotalSegmentator dataset v2.0.1, small subset (Jakob Wasserthal, doi:10.5281/zenodo.10047263, CC BY 4.0). Downloaded by `bun run anatomy:fetch` from this repository's release `anatomy-ribcage-v1` into gitignored `data/anatomy/` and checked against the pin in `packages/anatomy/skeletons.ts`. `bun run blender:fit-skeleton` runs `scripts/blender/fit_skeleton.py` in Blender 5.2.x LTS on it, the pinned HRA female atlas and the rigged female demo body, and writes two placed copies of its bones and a report to gitignored `data/anatomy/fitted/`, named after the pin, never committed. The viewer draws its ribs, costal cartilages and sternum with HRA female. The female demo's "CT reference" view serves the pinned build itself, unplaced (`/api/anatomy/reference`, only when its bytes match the pin), and draws all of it, bones and organs, with tissue colours and the CT slice steps smoothed in the browser; nothing is written back. Credit: `NOTICE`.

| Build          | File                  | Bytes      | SHA-256                                                            |
| -------------- | --------------------- | ---------- | ------------------------------------------------------------------ |
| s0859 round fh | `s0859.reference.glb` | 26,953,880 | `a3722c56d12a7f15a34b481716549e8e5ed66b6d06f64cb27e719149f4f327c9` |

## Example scans (made locally, not committed)

The Scans page reads prepared scans from gitignored `data/scans/` (or `SCAN_VIEWER_DIR`) in the "scan-viewer/1" format: per scan a `manifest.json`, an `outlines.json` and lossless WebP slices under `axial/` and `coronal/`; the outlines and slices are each served only when their SHA-256 matches the one the manifest lists. The example, s0859, is made from case s0859 of the TotalSegmentator dataset v2.0.1, small subset (Jakob Wasserthal, doi:10.5281/zenodo.10047263, CC BY 4.0; training split), by a research export script kept outside this repository. The script uses CT window centre 40 / width 350 in radiological orientation (the person's right on the picture's left), shows only the height around the liver and both kidneys, plus 20 mm above and below (organ sizes and cut-off still come from the whole scan), traces each organ's outline as polygons from the dataset's own segmentation masks and measures its volume from the full-resolution masks. The manifest carries the dataset, subject, licence, attribution and citation, which the page shows under Source. No scan of any participant is used. Credit: `NOTICE`.

## Motion from video (local tool, nothing committed)

`python/motion/` turns a video into a keyframe clip on the user's own machine (`docs/motion-from-video.md`). It runs the MediaPipe Pose Landmarker heavy model (Google, Apache-2.0), downloaded once by `python/motion/fetch_model.py` from `https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/1/pose_landmarker_heavy.task` into gitignored `data/motion/models/` and checked against SHA-256 `64437af838a65d18e5ba7a0d39b465540069bc8aae8308de3e318aad31fcbc7b` (30,664,242 bytes). The model, any video, its frames and any clip made from it are not part of this repository; clips go to gitignored `data/motion/`. The committed test fixtures (`python/motion/fixtures/`, `features/digital-twin/motion/fixtures/`) are synthetic, made by `python/motion/synthetic.py` from chosen joint angles.

## open-twin-xr port

- `packages/anatomy/hra-groups.ts` ← `src/scene/anatomy/hraGroups.ts` @ `7334c0bb0664e1f293f88971788520d64734466c` (MIT; `third_party/open-twin-xr/LICENSE`).

## Open Science Foundation logo (committed, not Apache-2.0)

Copied unchanged from [Opening-Science/Open-Science-Foundation-brand-guide](https://github.com/Opening-Science/Open-Science-Foundation-brand-guide) `assets/logo/` @ `0395ce4e33a175b118f3faa9bad7d0769c2ec689`. The hashes match that repository's `assets/logo/manifest.json`, and `features/app-shell/brand-line.test.ts` checks them. Licence: `LICENSES/LicenseRef-OSF-Brand-Assets.txt` (the foundation's Brand Assets Permission), with a `.license` file beside each asset. Scope and provenance upstream: `assets/logo/PROVENANCE.md`.

| File                                                              | SHA-256                                                            |
| ----------------------------------------------------------------- | ------------------------------------------------------------------ |
| `public/brand/Open-Science-Foundation_logo_positive_original.svg` | `6a2813ca6de4b2c10f99948a1c1124cbc2a0c2a51c457d62cecdb1d5e86d5f8a` |
| `public/brand/Open-Science-Foundation_logo_negative_original.svg` | `a4effe8c61e077fa7881ed6e87412b2de1cc2ca11db8cbf00096727c48db4f2a` |

## Vendor logos (committed, trademarks, not Apache-2.0)

Copied unchanged from each company's brand assets for developers, checked against their brand guidelines on 8 Nov 2026 (the guideline documents are not committed). They identify a service a user has connected and nothing else. Licence note: `LICENSES/LicenseRef-Vendor-Trademarks.txt`, with a `.license` file beside each file; `infrastructure/charts/kit/vendor-logos.test.ts` checks the hashes.

- WHOOP: the outline circle ("Puck") in black for light backgrounds and white for dark ones, at 30px or more, always with its attribution in the same row ("Data by WHOOP"). Not recoloured, not placed on WHOOP's own charts.
- Google Health: the colour heart, which works on both themes, undistorted. Fitbit's name and logo are not used.
- Oura: no file. Oura's only official mark is the ŌURA wordmark, whose files sit behind Oura's brand portal; until then Oura is shown by its name in text.

| File                                                         | Source file                   | SHA-256                                                            |
| ------------------------------------------------------------ | ----------------------------- | ------------------------------------------------------------------ |
| `public/brand/vendors/whoop/whoop-circle-black.svg`          | `WHOOP Circle Black.svg`      | `74cc38d55e786eaeacfdf6f6cc151c12ae560aa2b67d38872178e6bb032f3cda` |
| `public/brand/vendors/whoop/whoop-circle-white.svg`          | `WHOOP Circle White.svg`      | `393a9a82e69ea2d45a2a1894cd4c890119ef19cf514beb7a96048eaa49140007` |
| `public/brand/vendors/google-health/google-health-heart.png` | `Google_Health_Heart_RGB.png` | `6c37cb48899a1359df640db130b77215feb78aae52d6bf647ef5451f88269d6f` |

## Natural Earth boundaries (committed, public domain)

`public/geo/natural-earth/` and `infrastructure/charts/choropleth/location-index.json` are built by `scripts/geo/build-natural-earth.ts` from Natural Earth 5.1.1 (`ne_50m_admin_0_countries.zip`, SHA-256 `5fed433373581fa648920435f937d95f2d3c0200e067409c6478dcdf1b853139`; `ne_10m_admin_1_states_provinces.zip`, SHA-256 `efc59726337323058f9446210adc96673179cd344e053666ee3d28cb58ba2b05`), simplified as `public/geo/natural-earth/README.md` describes. No code from another map library is used; the projection (Equal Earth) and the SVG paths are our own (`infrastructure/charts/choropleth/`).

## Twin Recap globe (committed, public domain)

`public/recap/objects/globe_v3.glb` (SHA-256 `42e730f3b4b5e6f456f97f5db3225cf8310ca03c0ae51f435f5351dffa7be9b0`) is our own Blender model. The sea sphere, materials and land extrusion are ours. The land outlines are Natural Earth's 1:110m land (`ne_110m_land.geojson`, SHA-256 `9e0729ee253ca7d7a5c4ae9395fb1902264c5377c52e224d13dd85010e2835d9`): 67 polygons kept, 60 islands under 1 square degree left out. It holds no scan or person data, and the pin and trail are drawn by the app. It is listed with its origin, source and licence in `public/recap/objects/manifest.json`.

## geoBoundaries boundaries (committed, CC BY 4.0)

`public/geo/geoboundaries/admin1/KEN.json` and Kenya's states in `infrastructure/charts/choropleth/location-index.json` are built by `scripts/geo/build-geoboundaries.ts` (#422) from geoBoundaries `geoBoundaries-KEN-ADM1.geojson` (gbOpen, boundary `KEN-ADM1-32016919`; repository `wmgeolab/geoBoundaries` at commit `8ce2700661a28ee944350e2b329bbabb58d2ff83`; SHA-256 `a3e073594494eb740e42fadec63acda982f6a745bb64ee4aa152453ccc46f94e`), simplified like the Natural Earth states as `public/geo/geoboundaries/README.md` describes. geoBoundaries is CC BY 4.0 (its source, the RCMRD GeoPortal counties, is public domain); the credit is in `NOTICE` and under every map drawn from the file.
