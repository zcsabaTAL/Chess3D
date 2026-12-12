"""Headless Blender 5.3 "Sculpt-to-Game" GLB import pipeline for Chess3D.

Converts raw AI-sculpted GLBs (Tripo3D, Hunyuan3D / hy3d.dev, Meshy, etc.) into
game-ready Chess3D assets: centered, strictly grounded (minY = 0.0000 in glTF),
scaled to the official piece height ladder, decimated to browser-safe triangle
budgets, texture-capped at 1024x1024, dual-material hooked into Three.js shaders,
auto-rigged with the standard 6-bone armature, and animated with all 4 NLA clips
(`idle`, `move`, `attack`, `shatter`).

Single-piece usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background \\
    --python-exit-code 1 --python scripts/blender/import_sculpted.py -- \\
    --input assets/models_raw/white_king.glb \\
    --piece white_king \\
    --update-manifest

Batch usage (processes all matching `{white,black}_{piece}.glb` in assets/models_raw/):
  /Applications/Blender.app/Contents/MacOS/Blender --background \\
    --python-exit-code 1 --python scripts/blender/import_sculpted.py -- \\
    --all --update-manifest
"""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
import json
import math
from pathlib import Path
import shutil
import sys
import time
from typing import Any

import bmesh
import bpy
from mathutils import Matrix, Vector

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from scripts.blender.common import (
    BONE_NAMES,
    MATERIAL_NAMES,
    STANDARD_CLIPS,
    add_auto_uv,
    assign_material,
    bake_mesh_from_evaluated,
    build_standard_animations,
    create_chess_pedestal,
    create_lathed_mesh,
    create_piece_armature,
    export_scene_to_glb,
    get_theme_materials,
    inspect_glb_bytes,
    join_objects,
    reset_scene,
    set_smooth,
)
from scripts.blender.pieces import (
    PIECE_METADATA,
    PIECE_ORDER,
    THEME_LABELS,
    scale_and_ground_centered,
)

THEMES: tuple[str, ...] = ("white", "black")
VALID_PIECE_IDS: tuple[str, ...] = tuple(
    f"{theme}_{ptype}" for theme in THEMES for ptype in PIECE_ORDER
)

MODELS_DIR = REPO_ROOT / "assets" / "models"
RAW_DIR = REPO_ROOT / "assets" / "models_raw"
BACKUP_DIR = REPO_ROOT / "assets" / "models_procedural_backup"
DEFAULT_MANIFEST_PATH = MODELS_DIR / "manifest.json"

MAX_TEXTURE_DIM = 1024
MAX_FOOTPRINT_TARGET = 0.88
MIN_VERIFY_FOOTPRINT = 0.56

PEDESTAL_SPECS: dict[str, tuple[float, float]] = {
    # (scale_r, height) matching the procedural height/footprint ladder
    "pawn": (0.94, 0.22),
    "rook": (0.98, 0.24),
    "knight": (1.02, 0.24),
    "bishop": (1.00, 0.24),
    "queen": (1.04, 0.26),
    "king": (1.08, 0.27),
}


def parse_piece_id(piece_id: str) -> tuple[str, str]:
    """Validate and split canonical piece ID like `white_king` -> `('white', 'king')`."""
    cleaned = piece_id.strip().lower()
    if cleaned not in VALID_PIECE_IDS:
        raise ValueError(
            f"Invalid --piece value {piece_id!r}. Expected one of: {', '.join(VALID_PIECE_IDS)}"
        )
    theme, piece_type = cleaned.split("_", 1)
    return theme, piece_type


def clean_scene_full() -> None:
    """Clear all scene objects plus orphan materials, images, and textures."""
    reset_scene()
    for coll in (bpy.data.materials, bpy.data.images, bpy.data.textures):
        for block in list(coll):
            if block.users == 0:
                try:
                    coll.remove(block)
                except RuntimeError:
                    pass


def ensure_procedural_backup(piece_id: str, out_path: Path) -> Path | None:
    """Back up an existing `assets/models/<piece>.glb` before the first overwrite."""
    resolved_out = out_path.resolve()
    if resolved_out.parent != MODELS_DIR.resolve():
        return None
    if not resolved_out.is_file():
        return None

    backup_path = BACKUP_DIR / f"{piece_id}.glb"
    if backup_path.is_file():
        return None

    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    shutil.copy2(resolved_out, backup_path)
    print(f"  [backup] Saved original procedural GLB -> {backup_path.relative_to(REPO_ROOT)}")
    return backup_path


def count_mesh_tris(obj: bpy.types.Object) -> int:
    """Count triangulated faces of a Blender mesh object."""
    if obj.type != "MESH":
        return 0
    return sum(max(0, len(poly.vertices) - 2) for poly in obj.data.polygons)


def compute_mesh_bbox(obj: bpy.types.Object) -> dict[str, float]:
    """Compute world-space Z-up bounding box for a single mesh object."""
    mw = obj.matrix_world
    min_x = min_y = min_z = float("inf")
    max_x = max_y = max_z = float("-inf")
    for v in obj.data.vertices:
        co = mw @ v.co
        if co.x < min_x:
            min_x = co.x
        if co.x > max_x:
            max_x = co.x
        if co.y < min_y:
            min_y = co.y
        if co.y > max_y:
            max_y = co.y
        if co.z < min_z:
            min_z = co.z
        if co.z > max_z:
            max_z = co.z
    if math.isinf(min_x):
        min_x = max_x = min_y = max_y = min_z = max_z = 0.0
    return {
        "min_x": min_x,
        "max_x": max_x,
        "min_y": min_y,
        "max_y": max_y,
        "min_z": min_z,
        "max_z": max_z,
        "width": max_x - min_x,
        "depth": max_y - min_y,
        "height": max_z - min_z,
    }


def _import_raw_glb(in_path: Path, piece_id: str) -> tuple[bpy.types.Object, int, bool]:
    """Import a raw GLB, bake all mesh transforms, clean non-mesh objects, and join into one mesh."""
    if not in_path.is_file():
        raise FileNotFoundError(f"Input GLB not found: {in_path}")

    supported = set(bpy.ops.import_scene.gltf.get_rna_type().properties.keys())
    desired: dict[str, Any] = {
        "filepath": str(in_path.resolve()),
        "import_pack_images": True,
        "disable_bone_shape": True,
        "merge_vertices": False,
    }
    safe_kwargs = {k: v for k, v in desired.items() if k in supported}
    result = bpy.ops.import_scene.gltf(**safe_kwargs)
    if "FINISHED" not in result:
        raise RuntimeError(f"glTF import failed for {in_path}: {result}")

    if bpy.context.object and bpy.context.object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")

    # Reset any imported armatures to rest pose before detaching meshes
    for obj in list(bpy.context.scene.objects):
        if obj.type == "ARMATURE" and obj.pose is not None:
            for pb in obj.pose.bones:
                pb.location = (0.0, 0.0, 0.0)
                pb.rotation_mode = "XYZ"
                pb.rotation_euler = (0.0, 0.0, 0.0)
                pb.scale = (1.0, 1.0, 1.0)
    bpy.context.view_layer.update()

    mesh_objs: list[bpy.types.Object] = []
    non_mesh_objs: list[bpy.types.Object] = []
    for obj in list(bpy.context.scene.objects):
        if obj.type == "MESH" and len(obj.data.vertices) > 0 and obj.visible_get():
            mesh_objs.append(obj)
        else:
            non_mesh_objs.append(obj)

    if not mesh_objs:
        raise RuntimeError(f"No mesh geometry found in imported GLB: {in_path}")

    had_uvs = any(bool(m.data.uv_layers) for m in mesh_objs)

    # Detach from imported rigs/parents, clear old skinning/shape keys, bake world matrices
    for obj in mesh_objs:
        world_mat = obj.matrix_world.copy()
        for mod in list(obj.modifiers):
            if mod.type == "ARMATURE":
                obj.modifiers.remove(mod)
        if obj.modifiers:
            bake_mesh_from_evaluated(obj)
        obj.parent = None
        obj.matrix_parent_inverse = Matrix.Identity(4)
        obj.vertex_groups.clear()
        if obj.data.shape_keys is not None:
            obj.shape_key_clear()
        # Make mesh data single-user before baking transforms so instanced submeshes stay independent
        if obj.data.users > 1:
            obj.data = obj.data.copy()
        obj.data.transform(world_mat)
        obj.matrix_world = Matrix.Identity(4)
        obj.data.update()

    # Remove imported armatures, empties, lights, cameras, and empty meshes
    for obj in non_mesh_objs:
        bpy.data.objects.remove(obj, do_unlink=True)

    # Purge imported actions/armatures so they never leak into our exported GLB
    for arm in list(bpy.data.armatures):
        if arm.users == 0:
            bpy.data.armatures.remove(arm)
    for act in list(bpy.data.actions):
        bpy.data.actions.remove(act)

    sculpt_name = f"{piece_id}_sculpt"
    if len(mesh_objs) == 1:
        sculpt_obj = mesh_objs[0]
        sculpt_obj.name = sculpt_name
        sculpt_obj.data.name = f"{sculpt_name}_Mesh"
    else:
        bpy.ops.object.select_all(action="DESELECT")
        for obj in mesh_objs:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = mesh_objs[0]
        bpy.ops.object.join()
        sculpt_obj = bpy.context.view_layer.objects.active
        sculpt_obj.name = sculpt_name
        sculpt_obj.data.name = f"{sculpt_name}_Mesh"

    input_tris = count_mesh_tris(sculpt_obj)

    # bmesh cleanup: tiny merge-by-distance, remove degenerate slivers, outward normals, smooth shading
    bm = bmesh.new()
    bm.from_mesh(sculpt_obj.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0001)
    bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=bm.edges)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(sculpt_obj.data)
    bm.free()
    sculpt_obj.data.update()
    set_smooth(sculpt_obj, True)

    return sculpt_obj, input_tris, had_uvs


def _node_input_has_image_texture(sock: bpy.types.NodeSocket, depth: int = 0) -> bool:
    """Recursively inspect a shader input socket for an attached non-empty TEX_IMAGE node."""
    if sock is None or depth > 5 or not sock.is_linked:
        return False
    for link in sock.links:
        from_node = link.from_node
        if from_node is None:
            continue
        if from_node.type == "TEX_IMAGE":
            img = getattr(from_node, "image", None)
            if img is not None and img.size[0] > 0 and img.size[1] > 0:
                return True
        for inp in getattr(from_node, "inputs", []):
            if _node_input_has_image_texture(inp, depth + 1):
                return True
    return False


def detect_has_albedo_texture(obj: bpy.types.Object) -> bool:
    """Return True if any material on `obj` wires an image texture into Principled BSDF Base Color."""
    for mat in obj.data.materials:
        if mat is None or mat.node_tree is None:
            continue
        for node in mat.node_tree.nodes:
            if node.type == "BSDF_PRINCIPLED":
                base_col = node.inputs.get("Base Color")
                if _node_input_has_image_texture(base_col):
                    return True
    return False


def downscale_piece_textures(obj: bpy.types.Object, max_dim: int = MAX_TEXTURE_DIM) -> int:
    """Downscale any image texture referenced by `obj` larger than `max_dim` and pack into blend."""
    seen: set[int] = set()
    resized = 0
    for mat in obj.data.materials:
        if mat is None or mat.node_tree is None:
            continue
        for node in mat.node_tree.nodes:
            if node.type != "TEX_IMAGE":
                continue
            img = node.image
            if img is None or id(img) in seen:
                continue
            seen.add(id(img))
            w, h = int(img.size[0]), int(img.size[1])
            if w <= 0 or h <= 0:
                continue
            if w > max_dim or h > max_dim:
                scale = max_dim / float(max(w, h))
                new_w = max(2, int(round(w * scale / 2.0) * 2))
                new_h = max(2, int(round(h * scale / 2.0) * 2))
                img.scale(new_w, new_h)
                try:
                    img.pack()
                except RuntimeError:
                    pass
                print(f"  [texture] Downscaled {img.name}: {w}x{h} -> {new_w}x{new_h}")
                resized += 1
            else:
                if img.packed_file is None:
                    try:
                        img.pack()
                    except RuntimeError:
                        pass
    return resized


def _center_xy_and_ground(obj: bpy.types.Object) -> dict[str, float]:
    """Center X/Y on the lower pedestal band (falling back to full bbox) and drop minZ to 0.0."""
    bbox = compute_mesh_bbox(obj)
    raw_h = max(bbox["height"], 1e-6)
    ped_cutoff = bbox["min_z"] + 0.15 * raw_h

    ped_min_x = ped_min_y = float("inf")
    ped_max_x = ped_max_y = float("-inf")
    ped_count = 0
    for v in obj.data.vertices:
        co = v.co
        if co.z <= ped_cutoff:
            ped_count += 1
            if co.x < ped_min_x:
                ped_min_x = co.x
            if co.x > ped_max_x:
                ped_max_x = co.x
            if co.y < ped_min_y:
                ped_min_y = co.y
            if co.y > ped_max_y:
                ped_max_y = co.y

    if ped_count >= 8 and not math.isinf(ped_min_x):
        cx = 0.5 * (ped_min_x + ped_max_x)
        cy = 0.5 * (ped_min_y + ped_max_y)
    else:
        cx = 0.5 * (bbox["min_x"] + bbox["max_x"])
        cy = 0.5 * (bbox["min_y"] + bbox["max_y"])

    obj.data.transform(Matrix.Translation(Vector((-cx, -cy, -bbox["min_z"]))))
    obj.data.update()
    return compute_mesh_bbox(obj)


def _clamp_horizontal_footprint(obj: bpy.types.Object, max_footprint: float = MAX_FOOTPRINT_TARGET) -> None:
    """Keep horizontal footprint within `max_footprint` without violating height or verify minimums."""
    bbox = compute_mesh_bbox(obj)
    horiz = max(bbox["width"], bbox["depth"])
    if horiz <= max_footprint:
        return

    min_dim = min(bbox["width"], bbox["depth"])
    desired_xy = max_footprint / horiz
    # Never squeeze the narrow axis below verify_glbs.py's 0.55 floor
    if min_dim > 1e-4 and (min_dim * desired_xy) < MIN_VERIFY_FOOTPRINT:
        safe_xy = min(1.0, MIN_VERIFY_FOOTPRINT / min_dim)
        if safe_xy < 0.999:
            obj.data.transform(Matrix.Diagonal((safe_xy, safe_xy, 1.0, 1.0)))
            obj.data.update()
        after = compute_mesh_bbox(obj)
        print(
            f"  [warn] Wide footprint partially clamped: "
            f"W={bbox['width']:.3f}, D={bbox['depth']:.3f} -> "
            f"W={after['width']:.3f}, D={after['depth']:.3f} "
            f"(preserved min axis >= {MIN_VERIFY_FOOTPRINT:.2f})"
        )
        return

    obj.data.transform(Matrix.Diagonal((desired_xy, desired_xy, 1.0, 1.0)))
    obj.data.update()
    after = compute_mesh_bbox(obj)
    print(
        f"  [scale] Clamped horizontal footprint to tile budget: "
        f"W={bbox['width']:.3f}, D={bbox['depth']:.3f} -> "
        f"W={after['width']:.3f}, D={after['depth']:.3f}"
    )


def _trim_bottom_fraction(obj: bpy.types.Object, fraction: float = 0.13) -> None:
    """Cleanly slice off the bottom `fraction` of `obj` with `bmesh.ops.bisect_plane`."""
    bbox = compute_mesh_bbox(obj)
    cut_z = bbox["min_z"] + bbox["height"] * fraction

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
    bmesh.ops.bisect_plane(
        bm,
        geom=geom,
        plane_co=Vector((0.0, 0.0, cut_z)),
        plane_no=Vector((0.0, 0.0, 1.0)),
        clear_inner=True,
        clear_outer=False,
        use_snap_center=False,
    )
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0001)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    set_smooth(obj, True)


def _decimate_if_needed(obj: bpy.types.Object, target_tris: int) -> tuple[int, int]:
    """Apply UV-preserving COLLAPSE decimation when triangle count exceeds `target_tris`."""
    before = count_mesh_tris(obj)
    if target_tris <= 0 or before <= target_tris:
        return before, before

    ratio = max(0.02, min(1.0, float(target_tris) / float(before)))
    mod = obj.modifiers.new(name="DecimateSculpt", type="DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = ratio
    if hasattr(mod, "use_collapse_triangulate"):
        mod.use_collapse_triangulate = False
    bake_mesh_from_evaluated(obj)

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    set_smooth(obj, True)

    after = count_mesh_tris(obj)
    print(f"  [decimate] {before:,} -> {after:,} tris (ratio={ratio:.4f}, target={target_tris:,})")
    return before, after


def _create_flush_plinth_collar(
    piece_id: str,
    sculpt_obj: bpy.types.Object,
    accent_mat: bpy.types.Material,
) -> bpy.types.Object:
    """Create a sleek base inlay collar strictly inside the sculpture's existing bounds."""
    bbox = compute_mesh_bbox(sculpt_obj)
    h = max(bbox["height"], 0.2)
    z_slice = 0.05 * h

    radii: list[float] = []
    for v in sculpt_obj.data.vertices:
        if v.co.z <= z_slice:
            radii.append(math.hypot(v.co.x, v.co.y))
    radii.sort()
    if radii:
        # Use 85th percentile of bottom slice so collar hugs the outer plinth cleanly
        est_r = radii[min(len(radii) - 1, int(len(radii) * 0.85))]
    else:
        est_r = 0.34

    max_safe_r = min(
        abs(bbox["min_x"]),
        abs(bbox["max_x"]),
        abs(bbox["min_y"]),
        abs(bbox["max_y"]),
    ) * 0.985
    if max_safe_r < 0.08:
        max_safe_r = min(bbox["width"], bbox["depth"]) * 0.45

    collar_r = max(0.08, min(est_r * 0.995, max_safe_r))
    z0 = 0.014
    z1 = 0.034
    profile = [
        (collar_r - 0.008, z0),
        (collar_r, z0 + 0.004),
        (collar_r, z1 - 0.004),
        (collar_r - 0.008, z1),
    ]
    return create_lathed_mesh(
        f"{piece_id}_PlinthCollar",
        profile,
        segments=40,
        smooth=True,
        material=accent_mat,
        cap_bottom=False,
        cap_top=False,
    )


def _apply_textured_materials(
    sculpt_obj: bpy.types.Object,
    theme: str,
) -> list[str]:
    """Preserve imported PBR textures and rename materials to activate Three.js shader hooks."""
    primary_prefix = "Mat_White_Marble_Sculpt" if theme == "white" else "Mat_Black_Obsidian_Sculpt"
    known_prefixes = set(MATERIAL_NAMES)

    # Pick the material slot covering the most polygons as the primary sculpted body material
    mat_counts: dict[int, int] = {}
    for poly in sculpt_obj.data.polygons:
        idx = poly.material_index
        mat_counts[idx] = mat_counts.get(idx, 0) + 1

    valid_slots = [
        (i, m) for i, m in enumerate(sculpt_obj.data.materials) if m is not None
    ]
    if not valid_slots:
        return []

    primary_slot_idx = max(
        (i for i, _ in valid_slots),
        key=lambda i: mat_counts.get(i, 0),
    )

    renamed: list[str] = []
    extra_idx = 1
    primary_assigned = False
    for slot_idx, mat in valid_slots:
        orig_name = mat.name
        is_known = any(orig_name.startswith(k) for k in known_prefixes)
        if theme == "white" and orig_name.startswith("Mat_White_Marble"):
            mat.name = primary_prefix if not primary_assigned else f"{primary_prefix}_{extra_idx}"
            if primary_assigned:
                extra_idx += 1
            primary_assigned = True
        elif theme == "black" and orig_name.startswith("Mat_Black_Obsidian"):
            mat.name = primary_prefix if not primary_assigned else f"{primary_prefix}_{extra_idx}"
            if primary_assigned:
                extra_idx += 1
            primary_assigned = True
        elif not is_known:
            if slot_idx == primary_slot_idx and not primary_assigned:
                mat.name = primary_prefix
                primary_assigned = True
            else:
                mat.name = f"{primary_prefix}_{extra_idx}"
                extra_idx += 1
        renamed.append(mat.name)

    return renamed


def _apply_untextured_materials(
    sculpt_obj: bpy.types.Object,
    theme: str,
    piece_type: str,
    theme_mats: dict[str, bpy.types.Material],
    had_uvs: bool,
    replace_base: bool,
) -> list[str]:
    """Assign procedural Chess3D PBR materials (core + royal/plinth accent) to an untextured mesh."""
    if not had_uvs or not sculpt_obj.data.uv_layers:
        add_auto_uv(sculpt_obj, mode="BOX", scale=1.8)

    core_mat = theme_mats["core"]
    accent_mat = theme_mats["accent"] if theme == "white" else theme_mats["glow"]
    if piece_type not in ("king", "queen") and theme == "black":
        # Subtle gunmetal steel trim on non-royal Black plinth band, keeping Obsidian primary
        plinth_accent_mat = theme_mats["steel"]
    else:
        plinth_accent_mat = accent_mat

    mesh = sculpt_obj.data
    mesh.materials.clear()
    mesh.materials.append(core_mat)

    bbox = compute_mesh_bbox(sculpt_obj)
    h = max(bbox["height"], 1e-4)
    accent_assigned = 0

    if piece_type in ("king", "queen"):
        mesh.materials.append(accent_mat)
        crown_z = bbox["min_z"] + 0.84 * h
        for poly in mesh.polygons:
            if poly.center.z >= crown_z:
                poly.material_index = 1
                accent_assigned += 1
            else:
                poly.material_index = 0
    elif not replace_base:
        mesh.materials.append(plinth_accent_mat)
        band_lo = bbox["min_z"] + 0.025 * h
        band_hi = bbox["min_z"] + 0.065 * h
        for poly in mesh.polygons:
            if band_lo <= poly.center.z <= band_hi:
                poly.material_index = 1
                accent_assigned += 1
            else:
                poly.material_index = 0
    else:
        for poly in mesh.polygons:
            poly.material_index = 0

    mesh.update()
    if accent_assigned == 0 and len(mesh.materials) > 1:
        # Remove unused slot so caller's material-count guard adds a real geometry collar if needed
        mesh.materials.pop(index=1)

    return [m.name for m in mesh.materials if m is not None]


def _smoothstep(edge0: float, edge1: float, x: float) -> float:
    if edge1 <= edge0:
        return 1.0 if x >= edge1 else 0.0
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


def auto_rig_and_animate(
    piece_id: str,
    mesh_obj: bpy.types.Object,
    target_height: float,
) -> tuple[bpy.types.Object, bpy.types.Object, list[str]]:
    """Create the standard 6-bone armature, assign smooth height/X weights, and add 4 NLA clips."""
    h = float(target_height)
    z_base = max(0.16, 0.16 * h)
    z_torso_top = 0.68 * h

    arm_origin = (0.20, -0.02, 0.56 * h)
    weapon_pivot = (0.30, -0.10, 0.54 * h)
    weapon_tip = (0.34, -0.22, 0.86 * h)

    armature = create_piece_armature(
        name=f"{piece_id}_Armature",
        base_top=z_base,
        torso_top=z_torso_top,
        total_height=h,
        arm_origin=arm_origin,
        weapon_pivot=weapon_pivot,
        weapon_tip=weapon_tip,
    )

    # Clear existing groups and create all 6 standard Chess3D bone vertex groups
    mesh_obj.vertex_groups.clear()
    vgroups = {bname: mesh_obj.vertex_groups.new(name=bname) for bname in BONE_NAMES}

    blend_base = 0.045 * h
    blend_head = 0.055 * h

    for v in mesh_obj.data.vertices:
        x, _y, z = v.co.x, v.co.y, v.co.z

        # Vertical smooth partitions: base (0..16%), torso (16..68%), head (68..100%)
        t_torso = _smoothstep(z_base - blend_base, z_base + blend_base, z)
        t_head = _smoothstep(z_torso_top - blend_head, z_torso_top + blend_head, z)

        w_base = 1.0 - t_torso
        w_head = t_head
        w_torso = max(0.0, t_torso - t_head)

        # Gentle right-hand protrusion weighting for weapon_arm / weapon (x > 0.22)
        w_arm = 0.0
        w_weapon = 0.0
        if x > 0.22 and z > 0.24 * h and z < 0.90 * h:
            x_mask = _smoothstep(0.22, 0.34, x)
            z_lo = _smoothstep(0.24 * h, 0.34 * h, z)
            z_hi = 1.0 - _smoothstep(0.80 * h, 0.90 * h, z)
            side_influence = x_mask * z_lo * z_hi * 0.72

            if side_influence > 1e-4:
                # Transfer part of torso/head weight smoothly to weapon_arm & weapon
                weapon_split = _smoothstep(0.30, 0.38, x) * _smoothstep(0.50 * h, 0.66 * h, z)
                w_weapon = side_influence * weapon_split
                w_arm = side_influence * (1.0 - weapon_split)
                body_keep = max(0.0, 1.0 - side_influence)
                w_torso *= body_keep
                w_head *= body_keep
                w_base *= body_keep

        total = w_base + w_torso + w_head + w_arm + w_weapon
        if total <= 1e-6:
            w_torso = 1.0
            total = 1.0

        inv = 1.0 / total
        weights = (
            ("base", w_base * inv),
            ("torso", w_torso * inv),
            ("head", w_head * inv),
            ("weapon_arm", w_arm * inv),
            ("weapon", w_weapon * inv),
        )
        for bname, weight in weights:
            if weight > 1e-4:
                vgroups[bname].add([v.index], weight, "REPLACE")

    # Parent mesh to armature and attach clean Armature modifier
    mesh_obj.parent = armature
    mesh_obj.parent_type = "OBJECT"
    mesh_obj.matrix_parent_inverse = Matrix.Identity(4)
    mesh_obj.matrix_basis = Matrix.Identity(4)

    for mod in list(mesh_obj.modifiers):
        if mod.type == "ARMATURE":
            mesh_obj.modifiers.remove(mod)
    arm_mod = mesh_obj.modifiers.new(name="Armature", type="ARMATURE")
    arm_mod.object = armature
    arm_mod.use_vertex_groups = True

    # Final precision grounding & target-height lock across both mesh and edit bones
    scale_and_ground_centered(armature, mesh_obj, target_height=h)

    clips = build_standard_animations(armature, fps=24)
    return armature, mesh_obj, clips


def update_manifest_entries(
    manifest_path: Path,
    results: list[dict[str, Any]],
) -> None:
    """Update processed piece entries in `assets/models/manifest.json` in place."""
    if not results:
        return
    if not manifest_path.is_file():
        raise FileNotFoundError(
            f"Cannot update manifest because file does not exist: {manifest_path}"
        )

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    pieces_list = manifest.get("pieces")
    if not isinstance(pieces_list, list):
        raise ValueError(f"Invalid manifest schema (missing `pieces` list) in {manifest_path}")

    by_id = {item.get("id"): item for item in pieces_list if isinstance(item, dict)}

    for res in results:
        pid = res["piece_id"]
        info = res["info"]
        theme = res["theme"]
        piece_type = res["piece_type"]
        pmeta = PIECE_METADATA[piece_type]

        entry = by_id.get(pid)
        if entry is None:
            entry = {
                "id": pid,
                "theme": theme,
                "pieceType": piece_type,
                "label": pmeta["label"],
                "themeLabel": THEME_LABELS[theme],
                "modelPath": f"/assets/models/{pid}.glb",
                "conceptPath": f"/assets/concepts/{pmeta['concept_file']}",
            }
            pieces_list.append(entry)
            by_id[pid] = entry

        entry["fileSizeBytes"] = info["file_size_bytes"]
        entry["triangleCount"] = info["triangle_count"]
        entry["jointCount"] = len(info["joint_names"])
        entry["animations"] = info["animation_names"]
        entry["bbox"] = info["bbox"]

    manifest["generatedAt"] = datetime.now(timezone.utc).isoformat()
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"[Chess3D] Updated manifest ({len(results)} piece(s)): {manifest_path}")


def process_single_piece(
    input_path: Path,
    piece_id: str,
    output_path: Path,
    target_tris: int = 16000,
    yaw_deg: float = 0.0,
    replace_base: bool = False,
    mode: str = "auto",
) -> dict[str, Any]:
    """Run the full Sculpt-to-Game import, cleanup, optimize, rig, and export pipeline."""
    t0 = time.perf_counter()
    theme, piece_type = parse_piece_id(piece_id)
    target_height = float(PIECE_METADATA[piece_type]["target_height"])

    print(
        f"\n[Chess3D] Importing sculpted piece `{piece_id}` "
        f"(target_h={target_height:.2f}, target_tris={target_tris:,}, "
        f"yaw={yaw_deg:+.1f} deg, base={'replace' if replace_base else 'keep'}, mode={mode})"
    )

    clean_scene_full()
    ensure_procedural_backup(piece_id, output_path)

    # 1. Import raw GLB and merge into one clean sculpted mesh
    sculpt_obj, input_tris, had_uvs = _import_raw_glb(input_path, piece_id)

    # 2. Detect material mode before modifying materials
    has_albedo_tex = detect_has_albedo_texture(sculpt_obj)
    resolved_mode = ("textured" if has_albedo_tex else "untextured") if mode == "auto" else mode
    print(
        f"  [import] {input_path.name}: {input_tris:,} tris | "
        f"uvs={'yes' if had_uvs else 'no'} | albedo_tex={'yes' if has_albedo_tex else 'no'} | "
        f"mode={resolved_mode}"
    )

    # 3. Optional yaw around Blender Z-up so front faces -Y (Three.js +Z)
    if abs(yaw_deg) > 1e-6:
        sculpt_obj.data.transform(Matrix.Rotation(math.radians(yaw_deg), 4, "Z"))
        sculpt_obj.data.update()

    # 4. Center X/Y on pedestal and ground minZ = 0.0
    _center_xy_and_ground(sculpt_obj)

    # 5. Trim bottom 13% if replacing AI base with our lathe pedestal
    pedestal_obj: bpy.types.Object | None = None
    theme_mats: dict[str, bpy.types.Material] | None = None

    if replace_base:
        _trim_bottom_fraction(sculpt_obj, fraction=0.13)
        _center_xy_and_ground(sculpt_obj)

        ped_scale_r, ped_height = PEDESTAL_SPECS[piece_type]
        theme_mats = get_theme_materials(theme)
        pedestal_obj = create_chess_pedestal(
            name_prefix=piece_id,
            theme=theme,
            scale_r=ped_scale_r,
            height=ped_height,
            materials=theme_mats,
        )

        # Scale trimmed statue uniformly so it embeds 1.5cm into pedestal top and hits target_height
        embed = 0.015
        statue_target_h = max(0.25, target_height - (ped_height - embed))
        sbbox = compute_mesh_bbox(sculpt_obj)
        s_scale = statue_target_h / max(sbbox["height"], 1e-6)
        sculpt_obj.data.transform(Matrix.Diagonal((s_scale, s_scale, s_scale, 1.0)))
        sculpt_obj.data.transform(Matrix.Translation(Vector((0.0, 0.0, ped_height - embed))))
        sculpt_obj.data.update()
        _clamp_horizontal_footprint(sculpt_obj, MAX_FOOTPRINT_TARGET)
    else:
        # Uniform height normalization preserving source pedestal
        bbox = compute_mesh_bbox(sculpt_obj)
        u_scale = target_height / max(bbox["height"], 1e-6)
        sculpt_obj.data.transform(Matrix.Diagonal((u_scale, u_scale, u_scale, 1.0)))
        sculpt_obj.data.update()
        _clamp_horizontal_footprint(sculpt_obj, MAX_FOOTPRINT_TARGET)

    # 6. Browser-safe triangle decimation (only on the high-poly sculpt, keeping lathe pedestal crisp)
    sculpt_budget = target_tris
    if pedestal_obj is not None:
        sculpt_budget = max(2000, target_tris - count_mesh_tris(pedestal_obj))
    _decimate_if_needed(sculpt_obj, sculpt_budget)

    # 7. Apply Dual Material Mode & texture size cap (<= 1024x1024)
    if resolved_mode == "textured":
        if not sculpt_obj.data.uv_layers:
            add_auto_uv(sculpt_obj, mode="BOX", scale=1.5)
        _apply_textured_materials(sculpt_obj, theme)
        downscale_piece_textures(sculpt_obj, max_dim=MAX_TEXTURE_DIM)
    else:
        if theme_mats is None:
            theme_mats = get_theme_materials(theme)
        _apply_untextured_materials(
            sculpt_obj,
            theme=theme,
            piece_type=piece_type,
            theme_mats=theme_mats,
            had_uvs=had_uvs,
            replace_base=replace_base,
        )

    # 8. Combine with replaced pedestal or guarantee >= 2 materials via flush plinth inlay collar
    parts_to_join: list[bpy.types.Object] = [sculpt_obj]
    if pedestal_obj is not None:
        parts_to_join.append(pedestal_obj)
    else:
        distinct_mats = {m.name for m in sculpt_obj.data.materials if m is not None}
        if len(distinct_mats) < 2:
            if theme_mats is None:
                theme_mats = get_theme_materials(theme)
            collar_mat = theme_mats["accent"] if theme == "white" else theme_mats["glow"]
            collar_obj = _create_flush_plinth_collar(piece_id, sculpt_obj, collar_mat)
            parts_to_join.append(collar_obj)
            print(f"  [material] Added flush plinth accent collar ({collar_mat.name}) for >= 2 materials")

    if len(parts_to_join) > 1:
        final_mesh = join_objects(parts_to_join, name=f"{piece_id}_MeshObj")
    else:
        final_mesh = sculpt_obj
        final_mesh.name = f"{piece_id}_MeshObj"
        final_mesh.data.name = f"{piece_id}_Mesh"

    # 9. Auto-rig (6-bone armature + smooth height/X weights) & 4 NLA animations
    armature, final_mesh, clips = auto_rig_and_animate(piece_id, final_mesh, target_height)

    # 10. Export glTF 2.0 binary GLB (Blender 5.3 compatible, Y-up, tangent/UV/skinning)
    out_path = export_scene_to_glb(
        output_path,
        armature_obj=armature,
        mesh_objs=[final_mesh],
        normalize=False,
    )

    info = inspect_glb_bytes(out_path)
    elapsed = time.perf_counter() - t0

    # Post-export sanity checks
    bbox_y = info["bbox"]
    if abs(bbox_y["minY"]) >= 0.01:
        raise RuntimeError(f"[{piece_id}] Grounding check failed: minY={bbox_y['minY']:.5f}")
    if abs(bbox_y["height"] - target_height) >= 0.02:
        raise RuntimeError(
            f"[{piece_id}] Height check failed: got {bbox_y['height']:.4f}, expected {target_height:.4f}"
        )
    if len(info["joint_names"]) < 6:
        raise RuntimeError(f"[{piece_id}] Rig check failed: {len(info['joint_names'])} joints (< 6)")
    missing_clips = [c for c in STANDARD_CLIPS if c not in info["animation_names"]]
    if missing_clips:
        raise RuntimeError(f"[{piece_id}] Animation check failed: missing {missing_clips}")

    return {
        "piece_id": piece_id,
        "theme": theme,
        "piece_type": piece_type,
        "input_path": str(input_path),
        "output_path": str(out_path),
        "mode": resolved_mode,
        "input_tris": input_tris,
        "output_tris": info["triangle_count"],
        "file_size_bytes": info["file_size_bytes"],
        "materials": info["material_names"],
        "clips": clips,
        "info": info,
        "elapsed": elapsed,
    }


def _print_summary_table(results: list[dict[str, Any]]) -> None:
    print("\n=== Sculpt-to-Game Import Summary ===")
    header = (
        f"{'Piece':13s} | {'Mode':10s} | {'In Tris':>9s} -> {'Out Tris':>8s} | "
        f"{'Size':>8s} | {'H':>6s} {'W':>6s} {'D':>6s} {'minY':>7s} | Output"
    )
    print(header)
    print("-" * len(header))
    for r in results:
        b = r["info"]["bbox"]
        size_kb = r["file_size_bytes"] / 1024.0
        size_str = f"{size_kb / 1024:.2f} MB" if size_kb >= 1024 else f"{size_kb:.1f} KB"
        print(
            f"{r['piece_id']:13s} | {r['mode']:10s} | {r['input_tris']:9,d} -> {r['output_tris']:8,d} | "
            f"{size_str:>8s} | {b['height']:6.3f} {b['width']:6.3f} {b['depth']:6.3f} {b['minY']:+7.4f} | "
            f"{r['output_path']}"
        )
    print(f"\nProcessed {len(results)} piece(s) cleanly.")


def _extract_cli_argv() -> list[str]:
    if "--" in sys.argv:
        return sys.argv[sys.argv.index("--") + 1 :]
    return []


def build_arg_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="import_sculpted.py",
        description="Chess3D Headless Blender 5.3 Sculpt-to-Game GLB Import Pipeline.",
    )
    parser.add_argument(
        "--all",
        action="store_true",
        help="Scan --raw-dir (default: assets/models_raw/) for matching {white,black}_{piece}.glb files.",
    )
    parser.add_argument(
        "--input",
        type=Path,
        default=None,
        help="Path to raw sculpted GLB file (single-piece mode).",
    )
    parser.add_argument(
        "--piece",
        type=str,
        default=None,
        help="Canonical piece ID, e.g. white_king or black_queen.",
    )
    parser.add_argument(
        "--output",
        type=Path,
        default=None,
        help="Optional output GLB path (defaults to assets/models/<piece>.glb).",
    )
    parser.add_argument(
        "--raw-dir",
        type=Path,
        default=RAW_DIR,
        help="Input staging directory for --all mode (default: assets/models_raw).",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=MODELS_DIR,
        help="Output models directory for --all mode (default: assets/models).",
    )
    parser.add_argument(
        "--target-tris",
        type=int,
        default=16000,
        help="Target maximum triangle count after COLLAPSE decimation (default: 16000).",
    )
    parser.add_argument(
        "--yaw",
        type=float,
        default=0.0,
        help="Yaw rotation in degrees around Blender Z-up axis before grounding (default: 0).",
    )

    base_group = parser.add_mutually_exclusive_group()
    base_group.add_argument(
        "--replace-base",
        action="store_true",
        help="Trim bottom 13%% of AI sculpt and seat onto Chess3D procedural lathe pedestal.",
    )
    base_group.add_argument(
        "--keep-source-base",
        action="store_true",
        help="Keep the raw sculpture's own pedestal (default).",
    )

    parser.add_argument(
        "--mode",
        choices=("auto", "textured", "untextured"),
        default="auto",
        help="Material mode: auto detects albedo image textures (default: auto).",
    )
    parser.add_argument(
        "--update-manifest",
        action="store_true",
        help="Update corresponding piece entry/entries in assets/models/manifest.json.",
    )
    parser.add_argument(
        "--manifest-path",
        type=Path,
        default=DEFAULT_MANIFEST_PATH,
        help="Path to manifest.json when --update-manifest is enabled.",
    )
    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_arg_parser()
    args = parser.parse_args(_extract_cli_argv() if argv is None else argv)

    replace_base = bool(args.replace_base)
    results: list[dict[str, Any]] = []

    if args.all:
        raw_dir = args.raw_dir if args.raw_dir.is_absolute() else (REPO_ROOT / args.raw_dir)
        out_dir = args.output_dir if args.output_dir.is_absolute() else (REPO_ROOT / args.output_dir)
        if not raw_dir.is_dir():
            print(f"[Chess3D] Staging directory not found: {raw_dir}", file=sys.stderr)
            return 1

        jobs: list[tuple[str, Path, Path]] = []
        for pid in VALID_PIECE_IDS:
            candidate = raw_dir / f"{pid}.glb"
            if candidate.is_file():
                jobs.append((pid, candidate, out_dir / f"{pid}.glb"))

        if not jobs:
            print(
                f"[Chess3D] No matching {{white,black}}_{{piece}}.glb files found in {raw_dir}. "
                f"Expected names such as white_king.glb or black_queen.glb."
            )
            return 0

        print(f"[Chess3D] Batch mode: found {len(jobs)} sculpted GLB(s) in {raw_dir}")
        for pid, in_p, out_p in jobs:
            results.append(
                process_single_piece(
                    input_path=in_p,
                    piece_id=pid,
                    output_path=out_p,
                    target_tris=args.target_tris,
                    yaw_deg=args.yaw,
                    replace_base=replace_base,
                    mode=args.mode,
                )
            )
    else:
        if args.input is None:
            parser.error("Provide --input <path> (or use --all to batch-process assets/models_raw/).")

        in_path = args.input if args.input.is_absolute() else (REPO_ROOT / args.input)
        piece_id = args.piece
        if piece_id is None:
            stem = in_path.stem.lower()
            if stem in VALID_PIECE_IDS:
                piece_id = stem
            else:
                parser.error(
                    f"Provide --piece <id> (could not infer valid piece ID from filename {in_path.name!r})."
                )
        parse_piece_id(piece_id)

        if args.output is not None:
            out_path = args.output if args.output.is_absolute() else (REPO_ROOT / args.output)
        else:
            out_path = MODELS_DIR / f"{piece_id}.glb"

        results.append(
            process_single_piece(
                input_path=in_path,
                piece_id=piece_id,
                output_path=out_path,
                target_tris=args.target_tris,
                yaw_deg=args.yaw,
                replace_base=replace_base,
                mode=args.mode,
            )
        )

    _print_summary_table(results)

    if args.update_manifest:
        manifest_path = (
            args.manifest_path if args.manifest_path.is_absolute() else (REPO_ROOT / args.manifest_path)
        )
        update_manifest_entries(manifest_path, results)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
