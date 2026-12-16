"""
Peripheral nerves for an HRA atlas, from Z-Anatomy's NervousSystem100.fbx. Blender 5.2.x, headless.

Inputs (after `--`):
  --fbx <fbx>          Z-Anatomy's NervousSystem100.fbx (CC BY-SA 4.0, based on BodyParts3D),
                       opened only with Blender's own FBX importer
  --atlas <glb>        the pinned HRA atlas the nerves are fitted to (hra.ao.glb or hra-m.ao.glb)
  --donor F|M          the atlas's donor, for the group keys (`#VHFBrachialPlexus`)
  --out <glb>          the nerves (meshopt, node names and extras kept)
  --report <json>      kept and dropped structures with counts, the fit, its landmarks and checks
  [--ratio <0..1>]     decimation ratio for the kept meshes (default 0.35)
  [--arm-body <glb>]   the rigged ANNY demo body the arms are turned to (see "Arms")
  [--arm-turn on|off]  off: measure against that body without turning (default on)

Kept, as Peter decided: the spinal nerve roots and ganglia with the cauda
equina, the brachial plexus with the arm nerves, the intercostal nerves, the
lumbar and sacral plexus with the leg nerves, and the vagus. Dropped: the
brain and spinal cord (the HRA atlas has its own), the other cranial nerves,
the autonomic trunk, the sense organs (inner ear included) and Z-Anatomy's
label and section helpers. No kidney object is in this file; any would be
dropped with the rest.

Fit: one uniform scale and one translation, no stretch. The scale and the
height come from a least-squares line through four heights (top of the
brain, top and bottom of the spinal cord, the soles); across and front to
back the spinal cords' centres meet, so the nerve roots reach the atlas's
cord. glTF export turns Blender's Z-up into the atlas's Y-up.

Arms (`--arm-body`, Peter's decision of 16 Dec): the HRA atlases have no
arm bones, and the viewer shows them inside the ANNY demo body, whose arms
hang closer to the trunk than the source's. So each arm's brachial branches
turn rigidly about that side's shoulder joint (ANNY's `upperarm01` head,
with the body placed as the viewer places it) by the angle that puts the
most arm nerve points inside the body's skin and within 6 cm of its arm
bones (shoulder, elbow, wrist, fingertip), then nearest those bones. The
roots, trunks and cords stay; the turn blends in over the first 6 cm down
the arm, so the branches bend instead of kinking, and no distance to the
shoulder changes. ANNY's elbow is bent about 19 degrees and the source's
arm is nearly straight, so one rigid turn leaves part of the forearm and
hand outside; the report gives the share. Fitted to the ANNY demo
pose only: scan bodies with other arm poses do not match yet.
`--arm-turn off` loads the body for the report but leaves the arms as they are.

Every kept mesh carries `anatomical_structure_of` (the viewer's group key),
`provenance: modelled` and its source. No randomness; the same inputs give
the same file.
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import bpy  # noqa: E402
import numpy as np  # noqa: E402
from mathutils import Vector  # noqa: E402
from mathutils.bvhtree import BVHTree  # noqa: E402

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

SOURCE = "Z-Anatomy NervousSystem100.fbx (based on BodyParts3D), CC BY-SA 4.0"

# Kept groups, by the first matching rule on the object's own name or an ancestor's.
GROUPS = ("SpinalNerves", "BrachialPlexus", "IntercostalNerves", "LumbarPlexus", "SacralPlexus", "VagusNerve")


def ancestry(obj: bpy.types.Object) -> list[str]:
    names = []
    node = obj
    while node is not None:
        names.append(node.name)
        node = node.parent
    return names


def classify(obj: bpy.types.Object) -> tuple[str, str]:
    """(kept group or "drop", the reason) for one Z-Anatomy mesh."""
    names = ancestry(obj)
    own = names[0]
    if len(obj.data.polygons) <= 12 or own.endswith(".j"):
        return "drop", "label or helper"
    if any(n.startswith("Central nervous system") for n in names):
        return "drop", "brain and spinal cord (HRA has its own)"
    if any(n.startswith("Sense organs") for n in names):
        return "drop", "sense organs (inner ear included)"
    if any("kidney" in n.lower() or "renal" in n.lower() for n in names):
        return "drop", "kidney"
    if own.startswith("Vagus nerve"):
        return "VagusNerve", "vagus"
    if any(n.startswith("Cranial nerves") for n in names):
        return "drop", "cranial nerves other than the vagus"
    if any(n.startswith("Autonomic division") for n in names):
        return "drop", "autonomic (sympathetic) trunk"
    # Z-Anatomy files one brachial branch under the lumbar plexus; its name says where it belongs.
    if "subscapular" in own.lower() or any(n.startswith("Brachial plexus") for n in names):
        return "BrachialPlexus", "brachial plexus and arm nerves"
    if any(n.startswith("Thoracic nerves") for n in names):
        return "IntercostalNerves", "intercostal nerves"
    if any(n.startswith("Lumbar plexus") or n.startswith("Lumbar nerves") for n in names):
        return "LumbarPlexus", "lumbar plexus and its leg nerves"
    if any(n.startswith("Sacral plexus") for n in names):
        return "SacralPlexus", "sacral plexus and its leg nerves"
    if any(n.startswith("Cervical nerves") for n in names):
        return "drop", "accessory nerve (cranial nerve XI)"
    if own.startswith(("Anterior root of spinal", "Posterior root of spinal", "Spinal ganglion", "Cauda equina")):
        return "SpinalNerves", "spinal nerve roots, ganglia and cauda equina"
    if not any(n.startswith("Peripheral nervous system") for n in names):
        return "drop", "outside the nervous system groups"
    return "drop", "other peripheral nerve"


def all_points(objs: list[bpy.types.Object]) -> np.ndarray:
    return np.concatenate([coords(o) for o in objs]) if objs else np.zeros((0, 3))


def group_of(obj: bpy.types.Object) -> str | None:
    for holder in (obj, obj.parent):
        if holder is not None and "anatomical_structure_of" in holder.keys():
            return str(holder["anatomical_structure_of"])
    return None


def cord_centre(points: np.ndarray) -> np.ndarray:
    """Across and front-to-back centre of the cord's middle half, where it runs straightest."""
    lo, hi = np.percentile(points[:, 2], [25, 75])
    band = points[(points[:, 2] >= lo) & (points[:, 2] <= hi)]
    return band[:, :2].mean(axis=0)


def inside_share(points: np.ndarray, skin: BVHTree) -> float:
    """Share of the points inside the skin (behind the nearest face)."""
    inside = 0
    for p in points:
        co, normal, _, _ = skin.find_nearest(Vector(p))
        inside += co is not None and (Vector(p) - co).dot(normal) < 0
    return round(inside / max(len(points), 1), 3)


HIDDEN_FROM_BOX = ("Skin", "Adipose", "Placenta", "Omentum")
# How far down the arm from the shoulder the turn blends in, so the branches bend instead of kinking.
ARM_BLEND_M = 0.06
ARM_GRID_FLEX = np.arange(-16, 16.01, 2.0)
ARM_GRID_ABD = np.arange(-20, 20.01, 1.0)


def smoothstep(x: np.ndarray) -> np.ndarray:
    x = np.clip(x, 0.0, 1.0)
    return x * x * (3 - 2 * x)


def rotate(points: np.ndarray, pivot: np.ndarray, rotvecs: np.ndarray) -> np.ndarray:
    """Each point turned about `pivot` by its own rotation vector (Rodrigues); distances to the pivot kept."""
    v = points - pivot
    theta = np.linalg.norm(rotvecs, axis=1, keepdims=True)
    k = np.divide(rotvecs, theta, out=np.zeros_like(rotvecs), where=theta > 0)
    cos, sin = np.cos(theta), np.sin(theta)
    return pivot + v * cos + np.cross(k, v) * sin + k * np.sum(k * v, axis=1, keepdims=True) * (1 - cos)


def depths(points: np.ndarray, tree: BVHTree) -> np.ndarray:
    """Signed distance to the surface, positive inside (behind the nearest face)."""
    out = np.empty(len(points))
    for i, p in enumerate(points):
        co, normal, _, dist = tree.find_nearest(Vector(p))
        out[i] = -1.0 if co is None else (dist if (Vector(p) - co).dot(normal) < 0 else -dist)
    return out


def demo_body(body_path: str, atlas_box: tuple[np.ndarray, np.ndarray, float, float]):
    """
    The rigged ANNY demo body in the atlas's frame, placed as the viewer places
    it (fitAtlasToScan with the box anchor: scale by height, box centres across
    and front to back, floors level): its skin as a BVH and its shoulder joints.
    """
    kept_min, kept_max, whole_min_z, whole_max_z = atlas_box
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(body_path))
    new = [o for o in bpy.data.objects if o not in before]
    skin = next(o for o in new if o.type == "MESH" and o.name == "AnnyBody")
    rig = next(o for o in new if o.type == "ARMATURE")
    depsgraph = bpy.context.evaluated_depsgraph_get()
    evaluated = skin.evaluated_get(depsgraph)
    mesh = evaluated.to_mesh()
    pts = np.array([evaluated.matrix_world @ v.co for v in mesh.vertices])
    mesh.calc_loop_triangles()
    tris = [tuple(t.vertices) for t in mesh.loop_triangles]
    evaluated.to_mesh_clear()
    lo, hi = pts.min(axis=0), pts.max(axis=0)
    s = (hi[2] - lo[2]) / (whole_max_z - whole_min_z)
    centre = (lo + hi) / 2
    atlas_centre = (kept_min + kept_max) / 2
    t = np.array([centre[0] - s * atlas_centre[0], centre[1] - s * atlas_centre[1], lo[2] - s * whole_min_z])
    to_atlas = lambda p: (np.asarray(p) - t) / s  # noqa: E731
    joint = lambda name, end: to_atlas(  # noqa: E731
        np.array(rig.matrix_world @ getattr(rig.data.bones[name], f"{end}_local"))
    )
    # Shoulder, elbow, wrist, middle fingertip: the bones the arm nerves run along.
    shoulders = {
        side: np.array(
            [
                joint(f"upperarm01.{side}", "head"),
                joint(f"lowerarm01.{side}", "head"),
                joint(f"wrist.{side}", "head"),
                joint(f"finger3-3.{side}", "tail"),
            ]
        )
        for side in ("L", "R")
    }
    body_tree = BVHTree.FromPolygons(to_atlas(pts).tolist(), tris)
    for obj in new:
        bpy.data.objects.remove(obj, do_unlink=True)
    return body_tree, shoulders, {"scale": round(float(s), 5), "translation": rounded(t)}


def chain_distance(points: np.ndarray, chain: np.ndarray) -> np.ndarray:
    """Each point's distance to the nearest segment of a joint chain."""
    best = np.full(len(points), np.inf)
    for a, b in zip(chain[:-1], chain[1:]):
        ab = b - a
        t = np.clip(((points - a) @ ab) / (ab @ ab), 0.0, 1.0)
        best = np.minimum(best, np.linalg.norm(points - (a + t[:, None] * ab), axis=1))
    return best


def fit_arms(objs: list[bpy.types.Object], midline_x: float, body_tree: BVHTree, arm_bones: dict) -> dict:
    """
    Turns each arm's brachial branches rigidly about that side's shoulder joint
    so they sit inside the demo body's arm. Points medial to the shoulder (the
    roots, trunks and cords) stay; the turn blends in over ARM_BLEND_M down the
    arm, so nothing kinks and nothing stretches. The angle per side is the one
    that puts the most arm points inside the body's skin and within 6 cm of
    its arm bones (shoulder, elbow, wrist, fingertip), then nearest those bones.
    """
    clouds = [coords(o) for o in objs]
    every = np.concatenate(clouds)
    result: dict = {}
    for side, sign in (("L", 1.0), ("R", -1.0)):
        chain = arm_bones[side]
        pivot = chain[0]
        mine = every[np.sign(every[:, 0] - midline_x) == sign]
        hand = mine[mine[:, 2] <= np.percentile(mine[:, 2], 3)].mean(axis=0)
        axis = (hand - pivot) / np.linalg.norm(hand - pivot)
        weight = smoothstep(((mine - pivot) @ axis) / ARM_BLEND_M)
        arm = mine[weight > 0]
        arm_w = weight[weight > 0]
        pick = np.linspace(0, len(arm) - 1, min(1500, len(arm))).astype(int)
        sample, sample_w = arm[pick], arm_w[pick]

        def turned(flex: float, abd: float) -> np.ndarray:
            rv = np.radians([flex, abd, 0.0])[None, :] * sample_w[:, None]
            return rotate(sample, pivot, rv)

        def in_arm(points: np.ndarray) -> tuple[float, float]:
            d = depths(points, body_tree)
            near = chain_distance(points, chain)
            return (-round(float(np.mean((d > 0) & (near < 0.06))), 2), float(np.mean(near)))

        best = min(
            ((f, a) for f in ARM_GRID_FLEX for a in ARM_GRID_ABD),
            key=lambda fa: in_arm(turned(*fa)),
        )
        before = depths(sample, body_tree)
        after = depths(turned(*best), body_tree)
        result[side] = {
            "pivotShoulderM": rounded(pivot),
            "flexDegAboutX": float(best[0]),
            "abductionDegAboutY": float(best[1]),
            "turnDeg": round(float(np.degrees(np.linalg.norm(np.radians(best)))), 1),
            "armInsideDemoBodyBefore": round(float(np.mean(before > 0)), 3),
            "armInsideDemoBodyAfter": round(float(np.mean(after > 0)), 3),
            "nerveHandFromShoulderM": round(float(np.linalg.norm(hand - pivot)), 3),
            "bodyElbowWristFingerFromShoulderM": [round(float(np.linalg.norm(j - pivot)), 3) for j in chain[1:]],
            "bodyElbowAngleDeg": round(
                float(
                    np.degrees(
                        np.arccos(
                            np.clip(
                                ((chain[1] - chain[0]) @ (chain[2] - chain[1]))
                                / (np.linalg.norm(chain[1] - chain[0]) * np.linalg.norm(chain[2] - chain[1])),
                                -1,
                                1,
                            )
                        )
                    )
                ),
                1,
            ),
            "armToBonesMeanMBefore": round(float(np.mean(chain_distance(sample, chain))), 4),
            "armToBonesMeanMAfter": round(float(np.mean(chain_distance(turned(*best), chain))), 4),
        }
        for obj, pts in zip(objs, clouds):
            on_side = np.sign(pts[:, 0] - midline_x) == sign
            w = smoothstep(((pts - pivot) @ axis) / ARM_BLEND_M) * on_side
            rv = np.radians([best[0], best[1], 0.0])[None, :] * w[:, None]
            pts[:] = np.where(w[:, None] > 0, rotate(pts, pivot, rv), pts)
    for obj, pts in zip(objs, clouds):
        set_coords(obj, pts)
    return result


def main() -> None:
    require_blender()
    args = script_args()
    fbx, atlas, donor = option(args, "--fbx"), option(args, "--atlas"), option(args, "--donor")
    out, report_path = option(args, "--out"), option(args, "--report")
    ratio = float(option(args, "--ratio", "0.35") or "0.35")
    arm_body = option(args, "--arm-body")
    if not (fbx and atlas and donor in ("F", "M") and out and report_path):
        sys.stderr.write(
            "usage: --fbx <fbx> --atlas <glb> --donor F|M --out <glb> --report <json> [--arm-body <glb>]\n"
        )
        sys.exit(2)

    empty_scene()
    hra = import_glb(atlas)
    bake_world(hra)
    by_group: dict[str, list[bpy.types.Object]] = {}
    for obj in hra:
        if obj.type == "MESH":
            key = group_of(obj)
            if key:
                by_group.setdefault(key.lstrip("#").replace(f"VH{donor}", "", 1), []).append(obj)
    skin_obj = next(o for k, objs in by_group.items() if k.startswith("Skin") for o in objs)
    skin_pts = coords(skin_obj)
    skin = BVHTree.FromPolygons(skin_pts.tolist(), [tuple(p.vertices) for p in skin_obj.data.polygons])
    hra_cord = all_points(by_group["SpinalCord"])
    hra_brain = all_points([o for k, objs in by_group.items() if k.endswith("Brain") for o in objs])
    hra_cord_tree = BVHTree.FromPolygons(
        hra_cord.tolist(),
        [tuple(v + offset for v in p.vertices) for o, offset in _offsets(by_group["SpinalCord"]) for p in o.data.polygons],
    )
    target = {
        "brainTop": float(hra_brain[:, 2].max()),
        "cordTop": float(hra_cord[:, 2].max()),
        "cordBottom": float(hra_cord[:, 2].min()),
        "sole": float(skin_pts[:, 2].min()),
    }
    target_centre = cord_centre(hra_cord)
    meshes_hra = [o for o in hra if o.type == "MESH"]
    whole = all_points(meshes_hra)
    boxed = all_points(
        [
            o
            for o in meshes_hra
            if group_of(o) not in (None, "-") and not any(h in str(group_of(o)) for h in HIDDEN_FROM_BOX)
        ]
    )
    atlas_box = (boxed.min(axis=0), boxed.max(axis=0), float(whole[:, 2].min()), float(whole[:, 2].max()))
    for obj in hra:
        if obj is not skin_obj and obj.name in bpy.data.objects:
            bpy.data.objects.remove(obj, do_unlink=True)

    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=str(fbx))
    z_objs = sorted((o for o in bpy.data.objects if o not in before), key=lambda o: o.name)
    meshes = [o for o in z_objs if o.type == "MESH"]
    classes = {o.name: classify(o) for o in meshes}
    cord_objs = [o for o in meshes if any(n.startswith("Spinal cord") for n in ancestry(o))]
    brain_objs = [o for o in meshes if any(n.startswith("Brain.g") for n in ancestry(o))]
    plantar = [o for o in meshes if "plantar" in o.name.lower()]
    bake_world(meshes)
    z_cord = all_points(cord_objs)
    z_brain = all_points(brain_objs)
    z_feet = all_points(plantar)
    source = {
        "brainTop": float(z_brain[:, 2].max()),
        "cordTop": float(z_cord[:, 2].max()),
        "cordBottom": float(z_cord[:, 2].min()),
        "sole": float(z_feet[:, 2].min()),
    }
    names = list(target)
    a = np.array([source[n] for n in names])
    b = np.array([target[n] for n in names])
    scale, height = np.polyfit(a, b, 1)
    offset_xy = target_centre - scale * cord_centre(z_cord)
    offset = np.array([offset_xy[0], offset_xy[1], height])
    residuals = {n: round(float(scale * source[n] + height - target[n]), 4) for n in names}

    kept: dict[str, list[bpy.types.Object]] = {g: [] for g in GROUPS}
    counts: dict[str, dict[str, int]] = {}
    for obj in meshes:
        group, reason = classes[obj.name]
        row = counts.setdefault(f"{group}: {reason}", {"meshes": 0, "triangles": 0})
        row["meshes"] += 1
        row["triangles"] += triangles(obj)
        if group != "drop":
            kept[group].append(obj)
    keep_names = {o.name for objs in kept.values() for o in objs} | {skin_obj.name}
    for obj in list(bpy.data.objects):
        if obj.name not in keep_names:
            bpy.data.objects.remove(obj, do_unlink=True)

    for objs in kept.values():
        for obj in objs:
            set_coords(obj, coords(obj) * scale + offset)
    body_tree, arms, placement = None, None, None
    if arm_body:
        body_tree, shoulders, placement = demo_body(arm_body, atlas_box)
        if option(args, "--arm-turn", "on") != "off":
            arms = fit_arms(kept["BrachialPlexus"], float(target_centre[0]), body_tree, shoulders)

    joined: list[bpy.types.Object] = []
    checks: dict[str, dict] = {}
    for group in GROUPS:
        objs = kept[group]
        if not objs:
            continue
        bpy.ops.object.select_all(action="DESELECT")
        for obj in objs:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        if len(objs) > 1:
            bpy.ops.object.join()
        obj = bpy.context.view_layer.objects.active
        obj.name = f"{group}_{donor}"
        obj.data.name = obj.name
        tris_before = triangles(obj)
        mod = obj.modifiers.new("decimate", "DECIMATE")
        mod.ratio = ratio
        mod.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=mod.name)
        for key in list(obj.keys()):
            del obj[key]
        obj["anatomical_structure_of"] = f"#VH{donor}{group}"
        obj["provenance"] = "modelled"
        obj["source"] = SOURCE
        obj["fit"] = "uniform scale and translation to the HRA atlas, by TwinLLM"
        if arms and group == "BrachialPlexus":
            obj["fit"] += "; arm branches turned rigidly at each shoulder to the ANNY demo body's arm pose"
        pts = coords(obj)
        sample = pts[:: max(1, len(pts) // 4000)]
        checks[group] = {
            "trianglesBefore": tris_before,
            "trianglesAfter": triangles(obj),
            "insideSkin": inside_share(sample, skin),
        }
        if body_tree is not None:
            checks[group]["insideDemoBody"] = inside_share(sample, body_tree)
        if group == "SpinalNerves":
            medial = pts[np.abs(pts[:, 0] - target_centre[0]) < 0.012]
            gaps = np.array([(Vector(p) - hra_cord_tree.find_nearest(Vector(p))[0]).length for p in medial[::5]])
            checks[group]["medialToCordMedianM"] = round(float(np.median(gaps)), 4) if len(gaps) else None
            checks[group]["medialWithin5mmOfCord"] = round(float(np.mean(gaps < 0.005)), 3) if len(gaps) else None
        joined.append(obj)

    bpy.data.objects.remove(skin_obj, do_unlink=True)
    export_glb(joined, out)
    write_json(
        report_path,
        {
            "fbx": Path(fbx).name,
            "fbxSha256": sha256(fbx),
            "atlas": Path(atlas).name,
            "atlasSha256": sha256(atlas),
            "blender": bpy.app.version_string,
            "fit": {
                "scale": round(float(scale), 5),
                "translationBlenderZUpM": rounded(offset),
                "rotation": "none",
                "landmarksSource": {k: round(v, 4) for k, v in source.items()},
                "landmarksTarget": {k: round(v, 4) for k, v in target.items()},
                "residualsM": residuals,
                "cordCentreSource": rounded(cord_centre(z_cord)),
                "cordCentreTarget": rounded(target_centre),
                "arms": arms,
                "armBody": Path(arm_body).name if arm_body else None,
                "armBodySha256": sha256(arm_body) if arm_body else None,
                "demoBodyPlacement": placement,
            },
            "decimateRatio": ratio,
            "structures": dict(sorted(counts.items())),
            "groups": checks,
            "out": Path(out).name,
            "outSha256": sha256(out),
            "outBytes": Path(out).stat().st_size,
        },
    )


def _offsets(objs: list[bpy.types.Object]):
    offset = 0
    for obj in objs:
        yield obj, offset
        offset += len(obj.data.vertices)


if __name__ == "__main__":
    main()
