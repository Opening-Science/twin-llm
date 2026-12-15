"""
Places open-anatomy's s0859 skeleton with HRA female. Blender 5.2.x, headless.

s0859 is a torso CT (TotalSegmentator dataset v2.0.1, small subset, CC BY 4.0)
built into meshes by open-anatomy: thoracic vertebrae 2 to 12, lumbar
vertebrae, sacrum, hip bones, ribs 2 to 12, sternum and the costal cartilages.
It has no skull, cervical spine, first ribs, shoulder girdle, arms, hands or
femurs: the scan stops at the second thoracic vertebra and the upper thighs.

Inputs (after `--`):
  --skeleton <glb>   the pinned s0859 build (packages/anatomy/skeletons.ts)
  --atlas <glb>      the pinned HRA female atlas (hra.ao.glb)
  --body <glb>       the pinned rigged ANNY female (anny-adult-f.rigged.glb)
  --out-atlas <glb>  the bones in HRA female's own frame (what the viewer adds to it)
  --out-fitted <glb> the bones in the body's frame, where `fit_atlas.py` puts HRA female's trunk
  --report <json>    scale, shift, landmark residuals, organ offsets
  [--hra-fitted <glb>]
                     Blender's own fit of HRA female to this body (`blender:fit-atlas`), when
                     made here: its trunk bones are measured against the transform used
  [--render-dir <dir> --render-name <stem>]
                     front renders: HRA's bones ivory, s0859's bones blue, HRA's organs grey
  --self-check       the landmark fit on exact synthetic points

Steps. 1. Landmarks: the bounding-box centre of each of s0859's thoracic
vertebrae (T2 to T12) and its sternum, and of the same bones in HRA female,
whose vertebrae are one mesh: its loose pieces are counted from the top
(C1 and C2, five more cervical, then T1). HRA's sternum is its sternum and
manubrium together, as s0859's is one bone. 2. One uniform scale and one
translation, least squares over those landmarks; no rotation and, apart from
the sideways ribcage factor below (RIBCAGE_LATERAL_STRETCH), no stretch,
as in the app's own fit. The ribs hang on these vertebrae and the sternum,
so they are what the fit lines up. 3. The fitted copy takes exactly the
transform `fit_atlas.py` gives HRA female's trunk on this body: its height
fit (height to height, feet on the floor, boxes centred) and the trunk's
shift to the body's hips. Organs and the pelvis are rigid to the trunk there,
so the bones stay where they sit with HRA's organs. Lumbar vertebrae, sacrum,
hip bones and organs are reported, not fitted. Only skeletal nodes are
written; node names and extras are kept. No randomness.
"""
from __future__ import annotations

import re
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import bpy  # noqa: E402
import numpy as np  # noqa: E402

import fit_atlas  # noqa: E402
from twinblend import atlas_rig  # noqa: E402
from twinblend.blender_env import (  # noqa: E402
    bake_world,
    coords,
    empty_scene,
    export_glb,
    import_glb,
    option,
    require_blender,
    rounded,
    script_args,
    set_coords,
    sha256,
    triangles,
    write_json,
)

THORACIC = (
    "second",
    "third",
    "fourth",
    "fifth",
    "sixth",
    "seventh",
    "eighth",
    "ninth",
    "tenth",
    "eleventh",
    "twelfth",
)
LUMBAR = ("first", "second", "third", "fourth", "fifth")
# HRA female's vertebrae from the top: C1 and C2, C3 to C7, then T1.
HRA_T1_INDEX = 7
# Loose pieces of HRA's vertebrae mesh below this many vertices are slivers, not vertebrae.
MIN_VERTEBRA_VERTICES = 500
# Organs both files have, compared after the fit: s0859 labels → HRA group key.
SHARED_ORGANS = {
    "liver": (("liver",), "liver"),
    "heart": (("heart",), "heart"),
    "kidneys": (("left kidney", "right kidney"), "kidney"),
    "spleen": (("spleen",), "spleen"),
    "pancreas": (("pancreas",), "pancreas"),
    "stomach": (("stomach",), "stomach"),
    "gallbladder": (("gallbladder",), "gallbladder"),
}


def label(obj: bpy.types.Object) -> str:
    value = obj.get("name")
    return value if isinstance(value, str) else obj.name


def is_bone(obj: bpy.types.Object) -> bool:
    return obj.get("system") == "skeletal"


def box_mid(points: np.ndarray) -> np.ndarray:
    return (points.min(axis=0) + points.max(axis=0)) / 2


def similarity(a: np.ndarray, b: np.ndarray) -> tuple[float, np.ndarray]:
    """Uniform scale s and translation t minimising |s·a + t − b|² over the rows (no rotation)."""
    am, bm = a.mean(axis=0), b.mean(axis=0)
    da, db = a - am, b - bm
    s = float((da * db).sum() / (da * da).sum())
    return s, bm - s * am


def hra_vertebrae(objs: list[bpy.types.Object]) -> list[np.ndarray]:
    """HRA female's vertebrae, one point set each, from the top down."""
    mesh = next(o for o in objs if fit_atlas.hra_group(o) == "vertebrae")
    part = fit_atlas.loose_parts(mesh)
    points = coords(mesh)
    pieces = [points[part == pid] for pid in range(int(part.max()) + 1)]
    pieces = [p for p in pieces if len(p) >= MIN_VERTEBRA_VERTICES]
    return sorted(pieces, key=lambda p: -box_mid(p)[2])


def landmarks(skeleton: list[bpy.types.Object], atlas: list[bpy.types.Object]) -> tuple[list[str], np.ndarray, np.ndarray]:
    by_label = {label(o): o for o in skeleton}
    vertebrae = hra_vertebrae(atlas)
    if len(vertebrae) < HRA_T1_INDEX + 1 + len(THORACIC):
        raise SystemExit(f"HRA female's vertebrae split into {len(vertebrae)} pieces; expected at least 19.")
    names, ours, theirs = [], [], []
    for i, word in enumerate(THORACIC):
        names.append(f"T{i + 2}")
        ours.append(box_mid(coords(by_label[f"{word} thoracic vertebra"])))
        theirs.append(box_mid(vertebrae[HRA_T1_INDEX + 1 + i]))
    sternum = np.vstack([coords(o) for o in atlas if fit_atlas.hra_group(o) in ("sternum", "manubrium")])
    names.append("sternum")
    ours.append(box_mid(coords(by_label["sternum"])))
    theirs.append(box_mid(sternum))
    return names, np.array(ours), np.array(theirs)


def checks(
    skeleton: list[bpy.types.Object], atlas: list[bpy.types.Object], scale: float, shift: np.ndarray
) -> list[dict]:
    """Where bones and organs that were not fitted land against HRA's, after the fit (cm)."""
    by_label = {label(o): o for o in skeleton}
    vertebrae = hra_vertebrae(atlas)
    pelvis = next(o for o in atlas if fit_atlas.hra_group(o) == "pelvis")
    part = fit_atlas.loose_parts(pelvis)
    pelvis_points = coords(pelvis)
    pieces = sorted(
        (pelvis_points[part == pid] for pid in range(int(part.max()) + 1)), key=lambda p: -len(p)
    )[:3]
    # The three largest pieces: the two hip bones (left at +x) and the sacrum (middle).
    hips = sorted(pieces, key=lambda p: box_mid(p)[0])
    pairs: list[tuple[str, np.ndarray, np.ndarray]] = []
    lumbar_hra = vertebrae[HRA_T1_INDEX + 1 + len(THORACIC) :]
    for i, word in enumerate(LUMBAR):
        if i < len(lumbar_hra):
            pairs.append((f"L{i + 1}", box_mid(coords(by_label[f"{word} lumbar vertebra"])), box_mid(lumbar_hra[i])))
    pairs.append(("right hip bone", box_mid(coords(by_label["right hip bone"])), box_mid(hips[0])))
    pairs.append(("sacrum", box_mid(coords(by_label["sacrum"])), box_mid(hips[1])))
    pairs.append(("left hip bone", box_mid(coords(by_label["left hip bone"])), box_mid(hips[2])))
    for name, (labels, group) in SHARED_ORGANS.items():
        theirs = [o for o in atlas if fit_atlas.hra_group(o) == group]
        if all(each in by_label for each in labels) and theirs:
            ours = np.vstack([coords(by_label[each]) for each in labels])
            pairs.append((name, box_mid(ours), box_mid(np.vstack([coords(o) for o in theirs]))))
    return [
        {"part": name, "offsetCm": rounded((scale * a + shift - b) * 100, 1), "distanceCm": round(float(np.linalg.norm(scale * a + shift - b)) * 100, 1)}
        for name, a, b in pairs
    ]


def trunk_transform(atlas: list[bpy.types.Object], body_path: str) -> tuple[float, np.ndarray, dict]:
    """
    What `fit_atlas.py` does to HRA female's trunk on this body, as one scale
    and one offset: its height fit, then the trunk's shift to the body's hips.
    The atlas's vertices are moved here; callers pass a scratch copy.
    """
    body_objs = import_glb(body_path)
    target, _, body_points, _ = fit_atlas.body_targets(body_objs)
    body = fit_atlas.frame(body_points)
    kinds = {o.name: fit_atlas.classify(o, "hra") for o in atlas}
    probe = next(o for o in atlas if kinds[o.name] == "bone")
    before = coords(probe)[0].copy()
    scale = fit_atlas.global_fit(atlas, kinds, body)
    offset = coords(probe)[0] - scale * before
    bone_parts = []
    for obj in (o for o in atlas if kinds[o.name] == "bone"):
        part = fit_atlas.loose_parts(obj)
        bone_parts.extend(coords(obj)[part == pid] for pid in range(int(part.max()) + 1))
    rig = atlas_rig.build_rig(bone_parts, body["floor"], body["height"], body["cx"])
    _, _, shift, _ = fit_atlas.deforms(rig, target)
    for obj in body_objs:
        bpy.data.objects.remove(obj)
    offset = offset + shift
    return scale, offset, {
        "heightScale": round(scale, 6),
        "trunkShiftM": rounded(shift),
        "bodyHeightM": round(body["height"], 4),
        "offsetM": rounded(offset),
    }


TRUNK_BONES = ("sternum", "manubrium", "vertebrae", "pelvis")


def trunk_mids(objs: list[bpy.types.Object]) -> dict[str, np.ndarray]:
    return {o.name.split(".")[0]: box_mid(coords(o)) for o in objs if fit_atlas.hra_group(o) in TRUNK_BONES}


def against_fitted(before: dict[str, np.ndarray], scale: float, offset: np.ndarray, fitted_path: str) -> dict:
    """How far HRA's trunk bones, moved by the transform used here, are from where Blender's fit put them (mm)."""
    fitted = [o for o in import_glb(fitted_path) if o.type == "MESH"]
    bake_world(fitted)
    after = trunk_mids(fitted)
    rows = {
        name: round(float(np.linalg.norm(scale * p + offset - after[name])) * 1000, 2)
        for name, p in before.items()
        if name in after
    }
    for obj in fitted:
        bpy.data.objects.remove(obj)
    return {"file": Path(fitted_path).name, "fileSha256": sha256(fitted_path), "trunkBonesMm": rows}


def render(out_dir: str, stem: str, every: list[bpy.types.Object], atlas: list[bpy.types.Object]) -> None:
    """Front and left-side renders of the torso: HRA's bones ivory, s0859's blue, HRA's organs grey glass."""
    import math

    from twinblend import render as r

    ivory = r.material("check-bone", (0.86, 0.8, 0.66, 1))
    blue = r.material("check-s0859", (0.35, 0.55, 0.95, 1))
    grey = r.material("check-organ", (0.5, 0.5, 0.5, 0.3))
    for obj in atlas:
        kind = fit_atlas.classify(obj, "hra")
        group = fit_atlas.hra_group(obj)
        if kind == "bone":
            r.paint(obj, ivory)
        elif kind == "rigid" and group not in ("bloodvasculature", "mammarygland", "skin"):
            r.paint(obj, grey)
        else:
            obj.hide_render = True
    for obj in every:
        if is_bone(obj):
            r.paint(obj, blue)
        else:
            obj.hide_render = True
    points = np.vstack([coords(o) for o in every if is_bone(o)])
    lo, hi = points.min(axis=0), points.max(axis=0)
    height = float(hi[2] - lo[2]) * 1.3
    floor = float(lo[2]) - height * 0.12
    r.render_front(str(Path(out_dir) / f"{stem}.front.png"), float((lo[0] + hi[0]) / 2), floor, height)
    cam = bpy.data.objects["check-camera"]
    cam.location = (10.0, float((lo[1] + hi[1]) / 2), floor + height / 2)
    cam.rotation_euler = (math.radians(90), 0, math.radians(90))
    bpy.context.scene.render.filepath = str(Path(out_dir) / f"{stem}.side.png")
    bpy.ops.render.render(write_still=True)


# Peter's decision, 16 Dec 2026, "for now": after the uniform fit to the spine,
# one extra scale on the left-right axis only, about the spine's midline, so
# the ribcage holds HRA female's lungs. Set to False to go back to the
# uniform fit alone. Front-back and height are never stretched.
RIBCAGE_LATERAL_STRETCH = True
# The bones it applies to: the ribcage that is drawn. s0859's spine and pelvis
# are not drawn (HRA's stay), so they are left as the uniform fit put them.
RIBCAGE_LABELS = re.compile(r"(\brib$|^set of costal cartilages$|^sternum$)")
# A lung point counts as outside when it stands this far beyond the ribcage.
OUTSIDE_TOLERANCE_M = 0.003
# The factor chosen is the smallest that leaves at most this share of the
# lungs' sideways-facing points outside (|angle from left-right| <= 60°).
LATERAL_TARGET_SHARE = 0.01
LATERAL_STEPS = np.round(np.arange(1.0, 1.6001, 0.005), 3)


def outside(ribcage: np.ndarray, lungs: np.ndarray, mid_x: float) -> tuple[float, float, float]:
    """
    Lung points beyond the ribcage, slice by slice (1 cm high): seen from the
    spine's midline at the slice's front-back centre, a lung point is outside
    when it stands further out than any ribcage point in its 5° sector by more
    than the tolerance. Slices the ribcage does not reach (the apex above the
    second rib) are not judged. Returns the share outside of all lung points,
    of the sideways-facing ones, and the 99th percentile of how far out they are (m).
    """
    out = side_out = side_total = 0
    excess: list[np.ndarray] = []
    bins = np.linspace(-np.pi, np.pi, 73)
    for z in np.arange(lungs[:, 2].min(), lungs[:, 2].max(), 0.01):
        lung = lungs[(lungs[:, 2] >= z) & (lungs[:, 2] < z + 0.01)]
        cage = ribcage[(ribcage[:, 2] >= z - 0.015) & (ribcage[:, 2] < z + 0.025)]
        if len(lung) == 0 or len(cage) < 200:
            continue
        cy = (cage[:, 1].min() + cage[:, 1].max()) / 2
        a_cage = np.clip(np.digitize(np.arctan2(cage[:, 1] - cy, cage[:, 0] - mid_x), bins) - 1, 0, 71)
        r_cage = np.hypot(cage[:, 0] - mid_x, cage[:, 1] - cy)
        reach = np.full(72, np.inf)
        for i in range(72):
            if (a_cage == i).any():
                reach[i] = r_cage[a_cage == i].max()
        angle = np.arctan2(lung[:, 1] - cy, lung[:, 0] - mid_x)
        beyond = np.hypot(lung[:, 0] - mid_x, lung[:, 1] - cy) - reach[np.clip(np.digitize(angle, bins) - 1, 0, 71)]
        sideways = np.abs(np.cos(angle)) >= 0.5
        out += int((beyond > OUTSIDE_TOLERANCE_M).sum())
        side_out += int((sideways & (beyond > OUTSIDE_TOLERANCE_M)).sum())
        side_total += int(sideways.sum())
        excess.append(beyond[np.isfinite(beyond)])
    spread = np.concatenate(excess) if excess else np.zeros(1)
    return out / len(lungs), side_out / max(side_total, 1), float(np.percentile(spread, 99))


def lateral_fit(skeleton: list[bpy.types.Object], atlas: list[bpy.types.Object], spine: np.ndarray) -> dict:
    """The sideways factor (Peter, 16 Dec 2026), applied to the drawn ribcage in place."""
    cage = [o for o in skeleton if RIBCAGE_LABELS.search(label(o))]
    lungs = np.vstack([coords(o) for o in atlas if fit_atlas.hra_group(o) == "lung"])
    mid_x = float(spine[:, 0].mean())
    points = {o.name: coords(o) for o in cage}
    stacked = np.vstack(list(points.values()))

    def stretched(factor: float) -> np.ndarray:
        moved = stacked.copy()
        moved[:, 0] = mid_x + (moved[:, 0] - mid_x) * factor
        return moved

    curve = []
    chosen = float(LATERAL_STEPS[-1])
    for factor in LATERAL_STEPS:
        share, side_share, p99 = outside(stretched(float(factor)), lungs, mid_x)
        curve.append({"factor": float(factor), "outsideShare": round(share, 4), "sidewaysOutsideShare": round(side_share, 4), "p99Mm": round(p99 * 1000, 1)})
        if side_share <= LATERAL_TARGET_SHARE:
            chosen = float(factor)
            break
    for obj in cage:
        moved = points[obj.name].copy()
        moved[:, 0] = mid_x + (moved[:, 0] - mid_x) * chosen
        set_coords(obj, moved)
    return {
        "decision": "Peter, 16 Dec 2026: sideways-only stretch of the ribcage, for now",
        "factor": chosen,
        "midlineXM": round(mid_x, 4),
        "toleranceMm": OUTSIDE_TOLERANCE_M * 1000,
        "before": curve[0],
        "after": curve[-1],
        "curve": curve,
    }


def run(args: list[str]) -> None:
    skeleton_path, atlas_path, body_path = option(args, "--skeleton"), option(args, "--atlas"), option(args, "--body")
    out_atlas, out_fitted, report_path = option(args, "--out-atlas"), option(args, "--out-fitted"), option(args, "--report")
    if not (skeleton_path and atlas_path and body_path and out_atlas and out_fitted and report_path):
        sys.stderr.write("fit_skeleton.py needs --skeleton, --atlas, --body, --out-atlas, --out-fitted and --report.\n")
        sys.exit(2)
    started = time.monotonic()
    empty_scene()
    every = [o for o in import_glb(skeleton_path) if o.type == "MESH"]
    bake_world(every)
    skeleton = [o for o in every if is_bone(o)]
    atlas = [o for o in import_glb(atlas_path) if o.type == "MESH"]
    bake_world(atlas)

    names, ours, theirs = landmarks(every, atlas)
    scale, shift = similarity(ours, theirs)
    residuals = (scale * ours + shift - theirs) * 100
    organ_rows = checks(every, atlas, scale, shift)
    for obj in skeleton:
        set_coords(obj, coords(obj) * scale + shift)
    lateral = lateral_fit(skeleton, atlas, theirs[: len(THORACIC)]) if RIBCAGE_LATERAL_STRETCH else None
    render_dir = option(args, "--render-dir")
    stem = option(args, "--render-name", "s0859.hra-f")
    if render_dir:
        render(render_dir, stem, every, atlas)
    export_glb(skeleton, out_atlas)

    before = trunk_mids(atlas)
    trunk_scale, trunk_offset, trunk = trunk_transform(atlas, body_path)
    hra_fitted = option(args, "--hra-fitted")
    if hra_fitted:
        trunk["againstBlenderFit"] = against_fitted(before, trunk_scale, trunk_offset, hra_fitted)
    for obj in skeleton:
        set_coords(obj, coords(obj) * trunk_scale + trunk_offset)
    export_glb(skeleton, out_fitted)

    write_json(
        report_path,
        {
            "skeleton": Path(skeleton_path).name,
            "skeletonSha256": sha256(skeleton_path),
            "atlas": Path(atlas_path).name,
            "atlasSha256": sha256(atlas_path),
            "body": Path(body_path).name,
            "bodySha256": sha256(body_path),
            "scale": round(scale, 6),
            "shiftM": rounded(shift),
            "landmarks": [
                {"part": n, "offsetCm": rounded(v, 1), "distanceCm": round(float(np.linalg.norm(v)), 1)}
                for n, v in zip(names, residuals)
            ],
            "rmsCm": round(float(np.sqrt((residuals**2).sum(axis=1).mean())), 2),
            "notFitted": organ_rows,
            "lateral": lateral,
            "fitted": trunk,
            "bones": len(skeleton),
            "triangles": sum(triangles(o) for o in skeleton),
            "outAtlas": Path(out_atlas).name,
            "outAtlasSha256": sha256(out_atlas),
            "outAtlasBytes": Path(out_atlas).stat().st_size,
            "outFitted": Path(out_fitted).name,
            "outFittedSha256": sha256(out_fitted),
            "outFittedBytes": Path(out_fitted).stat().st_size,
            "blender": bpy.app.version_string,
            "seconds": round(time.monotonic() - started, 1),
        },
    )
    print(f"fit_skeleton: wrote {out_atlas}, {out_fitted} and {report_path}")


def self_check() -> int:
    failures = []
    rng = np.random.default_rng(0)
    a = rng.normal(size=(12, 3))
    s, t = similarity(a, 1.07 * a + np.array([0.01, -0.2, 0.3]))
    if abs(s - 1.07) > 1e-12 or np.abs(t - np.array([0.01, -0.2, 0.3])).max() > 1e-12:
        failures.append(f"similarity did not recover the scale and shift: {s}, {t}")
    for line in failures:
        print(f"SELF-CHECK FAIL {line}")
    print("fit_skeleton self-check: " + ("ok" if not failures else f"{len(failures)} failed"))
    return 1 if failures else 0


if __name__ == "__main__":
    require_blender()
    argv = script_args()
    if "--self-check" in argv:
        sys.exit(self_check())
    run(argv)
