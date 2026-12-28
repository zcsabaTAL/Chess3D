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
from collections import deque
from datetime import datetime, timezone
import json
import math
from pathlib import Path
import shutil
import sys
import tempfile
import time
from typing import Any

import bmesh
import bpy
from mathutils import Matrix, Vector
import numpy as np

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
    create_octahedron,
    create_piece_armature,
    create_tube_curve,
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
    create_beveled_box,
    scale_and_ground_centered,
)

THEMES: tuple[str, ...] = ("white", "black")
VALID_PIECE_IDS: tuple[str, ...] = tuple(
    f"{theme}_{ptype}" for theme in THEMES for ptype in PIECE_ORDER
)

MODELS_DIR = REPO_ROOT / "assets" / "models"
RAW_DIR = REPO_ROOT / "assets" / "models_raw"
CONCEPTS_CLEAN_DIR = REPO_ROOT / "assets" / "concepts" / "clean"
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

    # bmesh cleanup only on untextured/UV-less raw scans (preserve factory UVs & baked normal-map
    # tangent frames on textured retopo GLBs such as Tripo Smart Mesh P1.0!)
    if input_tris <= 200_000 and not had_uvs:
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


def _fix_consistent_smooth_normals(obj: bpy.types.Object) -> int:
    """Eliminate inverted smooth vertex normals caused by thin-shell pinch vertices (e.g. hy3d PLYs).

    For every polygon corner, averages only linked face normals at that vertex that agree with
    the polygon's geometric normal (`dot > 0.15`), keeping curved surfaces silky smooth while
    guaranteeing zero black shadow-terminator triangles in Cycles and Three.js.
    """
    mesh = obj.data
    set_smooth(obj, True)
    mesh.update()

    vert_faces: list[list[Vector]] = [[] for _ in range(len(mesh.vertices))]
    for poly in mesh.polygons:
        pn = poly.normal.copy()
        for vi in poly.vertices:
            vert_faces[vi].append(pn)

    loops = mesh.loops
    loop_norms: list[Vector] = [Vector((0.0, 0.0, 1.0))] * len(loops)
    fixed = 0
    for poly in mesh.polygons:
        pn = poly.normal
        for li in poly.loop_indices:
            vi = loops[li].vertex_index
            acc = Vector((0.0, 0.0, 0.0))
            for fn in vert_faces[vi]:
                if fn.dot(pn) > 0.15:
                    acc += fn
            if acc.length < 1e-6:
                acc = pn.copy()
            else:
                acc.normalize()
            if loops[li].normal.dot(pn) < 0.15:
                fixed += 1
            loop_norms[li] = acc

    if fixed > 0:
        mesh.normals_split_custom_set(loop_norms)
        mesh.update()
    return fixed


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
    """Apply multi-pass UV-preserving COLLAPSE decimation for ultra-high-poly scans down to `target_tris`."""
    before = count_mesh_tris(obj)
    if target_tris <= 0 or before <= target_tris:
        return before, before

    current = before
    for pass_idx in range(1, 5):
        if current <= int(target_tris * 1.05):
            break
        ratio = max(0.02, min(1.0, float(target_tris) / float(current)))
        mod = obj.modifiers.new(name=f"DecimateSculpt_{pass_idx}", type="DECIMATE")
        mod.decimate_type = "COLLAPSE"
        mod.ratio = ratio
        if hasattr(mod, "use_collapse_triangulate"):
            mod.use_collapse_triangulate = False
        bake_mesh_from_evaluated(obj)
        next_tris = count_mesh_tris(obj)
        print(
            f"  [decimate pass {pass_idx}] {current:,} -> {next_tris:,} tris "
            f"(ratio={ratio:.4f}, target={target_tris:,})"
        )
        if next_tris >= int(current * 0.96):
            break
        current = next_tris

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    set_smooth(obj, True)

    after = count_mesh_tris(obj)
    return before, after


def _trim_black_king_crown_stubs(sculpt_obj: bpy.types.Object) -> tuple[float, float, float]:
    """Remove broken floating-halo stubs on the Black King skull while preserving skull & lance."""
    bbox = compute_mesh_bbox(sculpt_obj)
    zmin = bbox["min_z"]
    h = max(bbox["height"], 1e-6)

    # Estimate skull horizontal center from the clean mid-head band (83..89% height, |x| < 0.09*h)
    head_xs: list[float] = []
    head_ys: list[float] = []
    for v in sculpt_obj.data.vertices:
        tz = (v.co.z - zmin) / h
        if 0.83 <= tz <= 0.89 and abs(v.co.x) < 0.09 * h:
            head_xs.append(v.co.x)
            head_ys.append(v.co.y)
    hx = sum(head_xs) / len(head_xs) if head_xs else 0.0
    hy = sum(head_ys) / len(head_ys) if head_ys else 0.0

    bm = bmesh.new()
    bm.from_mesh(sculpt_obj.data)
    verts_to_del = []
    for v in bm.verts:
        tz = (v.co.z - zmin) / h
        dx = v.co.x - hx
        # Remove the two protruding broken halo-horn fragments above the temples (tz >= 0.905)
        # while keeping the clean rounded skull (|dx| <= 0.072*h, tz <= 0.962) and the lance (tz <= 0.87)
        if tz >= 0.905 and (dx < -0.072 * h or dx > 0.070 * h or tz > 0.962):
            verts_to_del.append(v)
    if verts_to_del:
        bmesh.ops.delete(bm, geom=verts_to_del, context="VERTS")
        bm.to_mesh(sculpt_obj.data)
        sculpt_obj.data.update()
        print(f"  [crown] Removed {len(verts_to_del)} broken halo-stub vertices from Black King skull")
    bm.free()
    new_bbox = compute_mesh_bbox(sculpt_obj)
    return hx, hy, new_bbox["max_z"]


def _build_black_king_symbiote_crown(
    prefix: str,
    hx: float,
    hy: float,
    skull_top_z: float,
    mats: dict[str, bpy.types.Material],
) -> list[bpy.types.Object]:
    """Build crisp levitating segmented cyan halo-crown rings + diamond spire above Black King skull."""
    parts: list[bpy.types.Object] = []
    halo_configs = [
        # (z_offset_above_skull, radius, seg_count, arc_ratio, phase_off, tube_r, mat)
        (0.080, 0.145, 4, 0.72, 0.25, 0.013, mats["wire"]),
        (0.180, 0.188, 4, 0.70, 0.95, 0.015, mats["glow"]),
    ]
    for h_idx, (dz, hr, scount, aratio, ph, tr, hmat) in enumerate(halo_configs):
        hz = skull_top_z + dz
        step_ang = (2.0 * math.pi) / scount
        for s_idx in range(scount):
            a0 = ph + s_idx * step_ang
            a1 = a0 + step_ang * aratio
            arc_pts = [
                (hx + hr * math.cos(a0 + (a1 - a0) * (k / 8.0)), hy + hr * math.sin(a0 + (a1 - a0) * (k / 8.0)), hz)
                for k in range(9)
            ]
            seg_obj = create_tube_curve(
                f"{prefix}_SymHalo_{h_idx}_{s_idx}",
                arc_pts,
                radius=tr,
                bevel_res=2,
                material=hmat,
                resolution_u=3,
            )
            set_smooth(seg_obj, False)
            parts.append(seg_obj)

    spire = create_octahedron(
        f"{prefix}_SymSpire",
        center=(hx, hy, skull_top_z + 0.320),
        radius=0.042,
        z_stretch=2.30,
        wireframe=False,
        material=mats["glow"],
    )
    crossbar = create_beveled_box(
        f"{prefix}_SymCrossbar",
        center=(hx, hy, skull_top_z + 0.225),
        size=(0.132, 0.020, 0.020),
        bevel_width=0.003,
        material=mats["glow"],
    )
    set_smooth(crossbar, False)
    parts.extend([spire, crossbar])
    return parts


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
    primary_prefix = "Mat_White_Sculpt_PBR" if theme == "white" else "Mat_Black_Sculpt_PBR"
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


def _np_smoothstep(edge0: float, edge1: float, x: np.ndarray) -> np.ndarray:
    denom = max(1e-6, float(edge1 - edge0))
    t = np.clip((x - edge0) / denom, 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def _erode_bool_mask(mask: np.ndarray, radius: int) -> np.ndarray:
    """Fast 8-connected morphological erosion on a 2D boolean mask."""
    out = mask.astype(bool, copy=True)
    for _ in range(max(0, radius)):
        p = np.pad(out, 1, mode="constant", constant_values=False)
        out = (
            p[0:-2, 0:-2]
            & p[0:-2, 1:-1]
            & p[0:-2, 2:]
            & p[1:-1, 0:-2]
            & p[1:-1, 1:-1]
            & p[1:-1, 2:]
            & p[2:, 0:-2]
            & p[2:, 1:-1]
            & p[2:, 2:]
        )
    return out


def _dilate_float_mask(mask: np.ndarray, radius: int) -> np.ndarray:
    """Fast 8-connected morphological max dilation on a 2D float32 array."""
    out = mask.astype(np.float32, copy=True)
    for _ in range(max(0, radius)):
        p = np.pad(out, 1, mode="edge")
        out = np.maximum.reduce(
            [
                p[0:-2, 0:-2],
                p[0:-2, 1:-1],
                p[0:-2, 2:],
                p[1:-1, 0:-2],
                p[1:-1, 1:-1],
                p[1:-1, 2:],
                p[2:, 0:-2],
                p[2:, 1:-1],
                p[2:, 2:],
            ]
        )
    return out


def _rgb_to_hsv_np(rgb: np.ndarray) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Vectorized sRGB [0..1] -> (H, S, V) in [0..1] for an (H, W, 3) array."""
    r = rgb[:, :, 0]
    g = rgb[:, :, 1]
    b = rgb[:, :, 2]
    mx = np.maximum(np.maximum(r, g), b)
    mn = np.minimum(np.minimum(r, g), b)
    diff = mx - mn
    sat = np.where(mx > 1e-5, diff / np.maximum(mx, 1e-5), 0.0)
    hue = np.zeros_like(mx, dtype=np.float32)

    m_r = (mx == r) & (diff > 1e-5)
    m_g = (mx == g) & (diff > 1e-5) & (~m_r)
    m_b = (mx == b) & (diff > 1e-5) & (~m_r) & (~m_g)

    hue[m_r] = (((g[m_r] - b[m_r]) / diff[m_r]) % 6.0) / 6.0
    hue[m_g] = (((b[m_g] - r[m_g]) / diff[m_g]) + 2.0) / 6.0
    hue[m_b] = (((r[m_b] - g[m_b]) / diff[m_b]) + 4.0) / 6.0
    return hue, sat, mx


def _compute_gold_factor_np(rgb: np.ndarray) -> np.ndarray:
    """Compute smooth 0..1 metallic gold mask separating antique gold from warm ivory marble."""
    r = rgb[:, :, 0]
    b = rgb[:, :, 2]
    hue, sat, _val = _rgb_to_hsv_np(rgb)

    # Warm amber-yellow gold hue band (0.06..0.16 with soft feathered edges)
    hue_f = _np_smoothstep(0.04, 0.065, hue) * (1.0 - _np_smoothstep(0.145, 0.175, hue))

    # Core sunlit antique gold (higher chroma & saturation than parchment marble)
    core_gold = (
        _np_smoothstep(0.45, 0.62, sat)
        * _np_smoothstep(0.25, 0.36, r - b)
        * _np_smoothstep(0.36, 0.48, r)
        * hue_f
    )

    # Deep bronze-gold shadow crevices inside crowns, sujtas braids, and scepter
    shadow_gold = (
        _np_smoothstep(0.56, 0.72, sat)
        * _np_smoothstep(0.16, 0.25, r - b)
        * _np_smoothstep(0.24, 0.36, r)
        * hue_f
    )

    gold_f = np.maximum(core_gold, shadow_gold)

    # Preserve bright specular glints directly adjacent (<= 4px) to detected gold
    near_gold = _dilate_float_mask(gold_f, radius=4)
    glint_gold = (
        near_gold
        * _np_smoothstep(0.68, 0.85, r)
        * _np_smoothstep(0.16, 0.28, r - b)
        * hue_f
    )
    return np.clip(np.maximum(gold_f, glint_gold), 0.0, 1.0).astype(np.float32)


def _compute_cyan_factor_np(rgb: np.ndarray) -> np.ndarray:
    """Compute smooth 0..1 electric-cyan mask for Black symbiote concept art."""
    r = rgb[:, :, 0]
    g = rgb[:, :, 1]
    b = rgb[:, :, 2]
    cyan_f = (
        _np_smoothstep(0.34, 0.48, b)
        * _np_smoothstep(0.32, 0.46, g)
        * _np_smoothstep(0.16, 0.28, b - r)
    )
    return np.clip(cyan_f, 0.0, 1.0).astype(np.float32)


def _detect_ref_subject(
    px: np.ndarray,
    theme: str,
) -> tuple[tuple[int, int, int, int], np.ndarray]:
    """Detect tight subject bounding box (rx0, ry0, rx1, ry1) and foreground mask on a ref PNG.

    Uses 4x connected-component filtering so thin crown crosses and scepters stay attached
    while dark smoke and isolated floating sparks/embers are rejected cleanly.
    `px` is `(H, W, 4)` float32 sRGB with Blender bottom-up row order (`y=0` is bottom).
    """
    h, w, _ = px.shape
    r = px[:, :, 0]
    g = px[:, :, 1]
    b = px[:, :, 2]
    a = px[:, :, 3]
    lum = 0.2126 * r + 0.7152 * g + 0.0722 * b

    if theme == "white":
        # Marble & gold statue is warm (R >= B - 0.01); cool blue background smoke has B > R
        raw_mask = (lum > 0.20) & ((r - b) > -0.01)
    else:
        # Dark neutral obsidian body/pedestal + bright electric cyan hologram/weapon
        cyan = (b > 0.28) & (g > 0.24) & ((b - r) > 0.08)
        neutral_obsidian = (lum > 0.045) & ((b - r) < 0.030)
        raw_mask = cyan | neutral_obsidian

    if bool((a < 0.5).any()):
        raw_mask = raw_mask & (a > 0.5)

    # 4x downsampled connected components to isolate main statue & reject floating sparks
    scale = 4
    h2, w2 = h // scale, w // scale
    m2 = raw_mask[: h2 * scale, : w2 * scale].reshape(h2, scale, w2, scale).any(axis=(1, 3))

    if theme == "black":
        # Bridge 1-cell dark obsidian shadow seams on Black statues
        p = np.pad(m2, 1, mode="constant", constant_values=False)
        m2_cc = (
            p[0:-2, 0:-2]
            | p[0:-2, 1:-1]
            | p[0:-2, 2:]
            | p[1:-1, 0:-2]
            | p[1:-1, 1:-1]
            | p[1:-1, 2:]
            | p[2:, 0:-2]
            | p[2:, 1:-1]
            | p[2:, 2:]
        )
    else:
        m2_cc = m2

    vis = np.zeros((h2, w2), dtype=np.int32)
    comps: list[tuple[int, int, int, int, int, int]] = []
    cid = 0
    for y in range(h2):
        for x in range(w2):
            if m2_cc[y, x] and vis[y, x] == 0:
                cid += 1
                q: deque[tuple[int, int]] = deque([(y, x)])
                vis[y, x] = cid
                cnt = 0
                y0 = y1 = y
                x0 = x1 = x
                while q:
                    cy, cx = q.popleft()
                    cnt += 1
                    if cy < y0:
                        y0 = cy
                    if cy > y1:
                        y1 = cy
                    if cx < x0:
                        x0 = cx
                    if cx > x1:
                        x1 = cx
                    for dy in (-1, 0, 1):
                        for dx in (-1, 0, 1):
                            ny, nx = cy + dy, cx + dx
                            if 0 <= ny < h2 and 0 <= nx < w2 and m2_cc[ny, nx] and vis[ny, nx] == 0:
                                vis[ny, nx] = cid
                                q.append((ny, nx))
                comps.append((cnt, cid, x0 * scale, y0 * scale, (x1 + 1) * scale, (y1 + 1) * scale))

    if not comps:
        raise RuntimeError("Could not detect chess piece foreground subject in reference image.")

    comps.sort(reverse=True)
    main_area, main_id, mx0, _my0, mx1, _my1 = comps[0]
    keep = vis == main_id

    # Keep significant secondary parts belonging to the statue (e.g. Black King floating crown/spear)
    x_margin = int((0.12 if theme == "black" else 0.04) * w)
    min_sec_area = max(40, int(main_area * 0.015))
    for cnt, cid2, cx0, _cy0, cx1, _cy1 in comps[1:]:
        if cnt >= min_sec_area and cx0 >= (mx0 - x_margin) and cx1 <= (mx1 + x_margin):
            keep |= vis == cid2

    keep_full = np.repeat(np.repeat(keep, scale, axis=0), scale, axis=1)
    if keep_full.shape[0] < h or keep_full.shape[1] < w:
        padded = np.zeros((h, w), dtype=bool)
        padded[: keep_full.shape[0], : keep_full.shape[1]] = keep_full
        keep_full = padded

    fg = raw_mask & keep_full
    ys, xs = np.where(fg)
    if len(xs) == 0:
        raise RuntimeError("Empty foreground mask after connected-component filtering.")

    rx0, rx1 = int(xs.min()), int(xs.max())
    ry0, ry1 = int(ys.min()), int(ys.max())
    return (rx0, ry0, rx1, ry1), fg


def _bilinear_resample(arr: np.ndarray, out_h: int, out_w: int) -> np.ndarray:
    """Pure-NumPy bilinear resampling for 2D `(H, W)` or 3D `(H, W, C)` float32 arrays."""
    in_h, in_w = arr.shape[0], arr.shape[1]
    ys = np.linspace(0.0, float(in_h - 1), out_h, dtype=np.float32)
    xs = np.linspace(0.0, float(in_w - 1), out_w, dtype=np.float32)

    y0 = np.floor(ys).astype(np.int32)
    x0 = np.floor(xs).astype(np.int32)
    y1 = np.minimum(y0 + 1, in_h - 1)
    x1 = np.minimum(x0 + 1, in_w - 1)

    wy = (ys - y0).astype(np.float32)
    wx = (xs - x0).astype(np.float32)

    if arr.ndim == 3:
        wy = wy[:, None, None]
        wx = wx[None, :, None]
    else:
        wy = wy[:, None]
        wx = wx[None, :]

    top = arr[y0][:, x0] * (1.0 - wx) + arr[y0][:, x1] * wx
    bot = arr[y1][:, x0] * (1.0 - wx) + arr[y1][:, x1] * wx
    return (top * (1.0 - wy) + bot * wy).astype(np.float32)


def _inpaint_invalid_pixels(
    rgb: np.ndarray,
    feat_f: np.ndarray,
    valid: np.ndarray,
    fallback_rgb: np.ndarray,
    crown_rgb: np.ndarray,
    iterations: int = 28,
) -> tuple[np.ndarray, np.ndarray]:
    """Iteratively dilate valid foreground pixels outward into background voids & UV bleed border."""
    out_rgb = rgb.astype(np.float32, copy=True)
    out_feat = feat_f.astype(np.float32, copy=True)
    v_mask = valid.astype(bool, copy=True)

    offsets = (
        (-1, -1), (-1, 0), (-1, 1),
        (0, -1),           (0, 1),
        (1, -1),  (1, 0),  (1, 1),
    )

    h, w = v_mask.shape
    for _ in range(iterations):
        invalid = ~v_mask
        if not bool(invalid.any()):
            break

        p_rgb = np.pad(out_rgb, ((1, 1), (1, 1), (0, 0)), mode="edge")
        p_feat = np.pad(out_feat, ((1, 1), (1, 1)), mode="edge")
        p_val = np.pad(v_mask, ((1, 1), (1, 1)), mode="constant", constant_values=False)

        sum_rgb = np.zeros_like(out_rgb)
        sum_feat = np.zeros_like(out_feat)
        cnt = np.zeros((h, w), dtype=np.float32)

        for dy, dx in offsets:
            ys = slice(1 + dy, 1 + dy + h)
            xs = slice(1 + dx, 1 + dx + w)
            nv = p_val[ys, xs]
            nv_f = nv.astype(np.float32)
            sum_rgb += p_rgb[ys, xs] * nv_f[:, :, None]
            sum_feat += p_feat[ys, xs] * nv_f
            cnt += nv_f

        fill = invalid & (cnt > 0.0)
        if not bool(fill.any()):
            break
        inv_c = 1.0 / cnt[fill]
        out_rgb[fill] = sum_rgb[fill] * inv_c[:, None]
        out_feat[fill] = sum_feat[fill] * inv_c
        v_mask[fill] = True

    # Fill any distant far-corner voids with matching marble/obsidian (or crown gold above v=0.79)
    rem = ~v_mask
    if bool(rem.any()):
        v_grid = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]
        crown_blend = _np_smoothstep(0.77, 0.82, v_grid)
        default_bg = (
            fallback_rgb[None, None, :] * (1.0 - crown_blend[:, :, None])
            + crown_rgb[None, None, :] * crown_blend[:, :, None]
        )
        default_bg = np.broadcast_to(default_bg, (h, w, 3))
        out_rgb[rem] = default_bg[rem]
        out_feat[rem] = np.broadcast_to(crown_blend, (h, w))[rem]

    return np.clip(out_rgb, 0.0, 1.0), np.clip(out_feat, 0.0, 1.0)


def _generate_backside_half(
    atlas_h: int,
    half_w: int,
    theme: str,
    base_mean: np.ndarray,
    accent_mean: np.ndarray,
    front_feat_half: np.ndarray,
) -> tuple[np.ndarray, np.ndarray]:
    """Generate clean Right-half backside marble/obsidian + matching crown/collar/weapon accents."""
    v = np.linspace(0.0, 1.0, atlas_h, dtype=np.float32)[:, None]
    u = np.linspace(0.0, 1.0, half_w, dtype=np.float32)[None, :]

    # Gentle low-frequency museum stone veining (zero harsh dark blotches)
    vein1 = np.sin((u * 3.8 + v * 2.4) * math.pi * 2.0 + 0.7 * np.sin(v * 7.5))
    vein2 = np.sin((u * 7.2 - v * 5.1) * math.pi * 2.0 + 0.5 * np.cos(u * 9.0))
    vein3 = np.cos((u * 13.5 + v * 11.2) * math.pi * 2.0)
    vein_signal = 0.52 * vein1 + 0.32 * vein2 + 0.16 * vein3

    # Subtle vertical sculptural shading (slightly deeper near base, softly luminous along upper back)
    vert_tone = 0.94 + 0.09 * _np_smoothstep(0.10, 0.78, v) - 0.04 * _np_smoothstep(0.0, 0.14, 0.14 - v)

    if theme == "white":
        # Match the reference statue's exact warm parchment-ivory marble tone
        marble_rgb = base_mean[None, None, :] * (vert_tone + 0.055 * vein_signal)[:, :, None]
        # Subtle warm-amber marble hairline micro-vein
        hairline = np.power(np.clip(1.0 - np.abs(vein1 * 0.7 + vein2 * 0.3), 0.0, 1.0), 8.0)
        marble_rgb *= (1.0 - 0.045 * hairline)[:, :, None]

        # Back of crown: rich antique gold starting cleanly at the crown rim (v > 0.805)
        crown_f = _np_smoothstep(0.80, 0.835, v)
        # Back of collar: subtle horizontal antique-gold rim trim aligned to collar height (v in 0.675..0.715)
        collar_v = _np_smoothstep(0.672, 0.684, v) * (1.0 - _np_smoothstep(0.706, 0.718, v))
        collar_u = _np_smoothstep(0.35, 0.42, u) * (1.0 - _np_smoothstep(0.58, 0.65, u))
        collar_f = 0.72 * collar_v * collar_u
        # Back of protruding side scepter (viewer-left shaft only, keeping back of elbow/arm clean marble)
        side_zone = (
            (1.0 - _np_smoothstep(0.115, 0.155, u))
            * _np_smoothstep(0.14, 0.20, v)
            * (1.0 - _np_smoothstep(0.78, 0.84, v))
        )
        scepter_f = side_zone * _dilate_float_mask(front_feat_half, radius=3)

        gold_f = np.clip(np.maximum(np.maximum(crown_f, collar_f), scepter_f), 0.0, 1.0)
        brushed_gold = accent_mean[None, None, :] * (0.95 + 0.07 * vein2)[:, :, None]
        back_rgb = marble_rgb * (1.0 - gold_f[:, :, None]) + brushed_gold * gold_f[:, :, None]
        return np.clip(back_rgb, 0.0, 1.0).astype(np.float32), gold_f.astype(np.float32)

    # Black symbiote backside: velvety dark obsidian + subtle cyan crown/weapon accents
    obs_base = np.array([0.085, 0.102, 0.125], dtype=np.float32)
    obs_rgb = obs_base[None, None, :] * (vert_tone + 0.08 * vein_signal)[:, :, None]

    crown_band = _np_smoothstep(0.80, 0.85, v) * 0.65
    side_zone = (1.0 - _np_smoothstep(0.16, 0.23, u)) * _np_smoothstep(0.14, 0.20, v) * (1.0 - _np_smoothstep(0.78, 0.84, v))
    weapon_f = side_zone * _dilate_float_mask(front_feat_half, radius=4)
    cyan_f = np.clip(np.maximum(crown_band, weapon_f), 0.0, 1.0)

    cyan_col = np.array([0.16, 0.82, 0.80], dtype=np.float32)
    back_rgb = obs_rgb * (1.0 - cyan_f[:, :, None]) + cyan_col[None, None, :] * cyan_f[:, :, None]
    return np.clip(back_rgb, 0.0, 1.0).astype(np.float32), cyan_f.astype(np.float32)


def _create_packed_image_from_rgba(
    name: str,
    rgba: np.ndarray,
    colorspace: str,
) -> bpy.types.Image:
    """Create a Blender image from `(H, W, 4)` float32 RGBA, save temp PNG, and pack cleanly."""
    h, w, _ = rgba.shape
    existing = bpy.data.images.get(name)
    if existing is not None:
        bpy.data.images.remove(existing)

    img = bpy.data.images.new(name=name, width=w, height=h, alpha=True, float_buffer=False)
    img.colorspace_settings.name = colorspace
    img.pixels.foreach_set(np.ascontiguousarray(np.clip(rgba, 0.0, 1.0), dtype=np.float32).ravel())
    img.update()

    # Save through a temporary PNG file and pack so Blender 5.3's glTF exporter embeds lossless PNG bytes
    with tempfile.TemporaryDirectory(prefix="chess3d_pbr_") as tmpdir:
        tmp_png = Path(tmpdir) / f"{name}.png"
        img.filepath_raw = str(tmp_png)
        img.file_format = "PNG"
        img.save()
        img.pack()

    return img


def _apply_projected_pbr_materials(
    sculpt_obj: bpy.types.Object,
    piece_id: str,
    theme: str,
    ref_image_path: Path,
) -> dict[str, Any]:
    """Build 1024x1024 Front/Back projected PBR atlases + Metallic-Roughness mask & smart UVs."""
    if not ref_image_path.is_file():
        raise FileNotFoundError(f"Reference image not found: {ref_image_path}")

    ref_img = bpy.data.images.load(str(ref_image_path.resolve()), check_existing=False)
    ref_w, ref_h = int(ref_img.size[0]), int(ref_img.size[1])
    if ref_w <= 0 or ref_h <= 0:
        bpy.data.images.remove(ref_img)
        raise RuntimeError(f"Failed to read pixels from reference image: {ref_image_path}")

    px = np.empty(ref_w * ref_h * 4, dtype=np.float32)
    ref_img.pixels.foreach_get(px)
    px = px.reshape((ref_h, ref_w, 4))
    bpy.data.images.remove(ref_img)

    # 1. Detect tight subject bounding box on reference PNG
    (rx0, ry0, rx1, ry1), fg_mask = _detect_ref_subject(px, theme)
    crop_w = rx1 - rx0 + 1
    crop_h = ry1 - ry0 + 1
    norm_bbox = (rx0 / ref_w, ry0 / ref_h, rx1 / ref_w, ry1 / ref_h)
    print(
        f"  [proj] Ref image {ref_image_path.name} ({ref_w}x{ref_h}): "
        f"bbox px=[{rx0}..{rx1}, {ry0}..{ry1}] "
        f"norm=({norm_bbox[0]:.4f}, {norm_bbox[1]:.4f}, {norm_bbox[2]:.4f}, {norm_bbox[3]:.4f}) "
        f"aspect W/H={crop_w / max(1, crop_h):.4f}"
    )

    # 2. Compute tight normalized mesh bounds and verify horizontal scepter/silhouette X-alignment
    mesh = sculpt_obj.data
    bbox = compute_mesh_bbox(sculpt_obj)
    min_x, max_x = bbox["min_x"], bbox["max_x"]
    min_z, max_z = bbox["min_z"], bbox["max_z"]
    span_x = max(max_x - min_x, 1e-6)
    span_z = max(max_z - min_z, 1e-6)

    # Sanity check: compare upper-mid silhouette protrusion side in mesh vs reference image
    band_lo_z = min_z + 0.58 * span_z
    band_hi_z = min_z + 0.78 * span_z
    mesh_band_xs = [v.co.x for v in mesh.vertices if band_lo_z <= v.co.z <= band_hi_z]
    mesh_cx = 0.5 * (min_x + max_x)
    if mesh_band_xs:
        m_left_ext = abs(min(mesh_band_xs) - mesh_cx)
        m_right_ext = abs(max(mesh_band_xs) - mesh_cx)
        mesh_side = "LEFT(-X)" if m_left_ext >= m_right_ext else "RIGHT(+X)"
    else:
        m_left_ext = m_right_ext = 0.0
        mesh_side = "SYMMETRIC"

    img_band_y0 = ry0 + int(0.58 * crop_h)
    img_band_y1 = ry0 + int(0.78 * crop_h)
    _iy, ix = np.where(fg_mask[img_band_y0:img_band_y1, rx0 : rx1 + 1])
    img_cx = 0.5 * float(crop_w - 1)
    if len(ix) > 0:
        i_left_ext = abs(float(ix.min()) - img_cx)
        i_right_ext = abs(float(ix.max()) - img_cx)
        img_side = "LEFT(u<0.25)" if i_left_ext >= i_right_ext else "RIGHT(u>0.25)"
    else:
        i_left_ext = i_right_ext = 0.0
        img_side = "SYMMETRIC"

    aligned = (mesh_side.startswith("LEFT") and img_side.startswith("LEFT")) or (
        mesh_side.startswith("RIGHT") and img_side.startswith("RIGHT")
    )
    print(
        f"  [proj] Scepter/silhouette X-alignment: "
        f"mesh={mesh_side} (L={m_left_ext:.3f}, R={m_right_ext:.3f}) vs "
        f"ref={img_side} (L={i_left_ext:.1f}px, R={i_right_ext:.1f}px) -> "
        f"{'ALIGNED' if aligned else 'CHECK YAW/ORIENTATION'}"
    )

    # 3. Extract cropped RGB + feature mask (gold for White, cyan for Black)
    crop_rgb = px[ry0 : ry1 + 1, rx0 : rx1 + 1, :3].copy()
    crop_fg = fg_mask[ry0 : ry1 + 1, rx0 : rx1 + 1].copy()
    crop_lum = 0.2126 * crop_rgb[:, :, 0] + 0.7152 * crop_rgb[:, :, 1] + 0.0722 * crop_rgb[:, :, 2]

    if theme == "white":
        crop_feat = _compute_gold_factor_np(crop_rgb)
        # Aggressively strip outer 5px dark anti-aliased silhouette/smoke fringe while preserving
        # deep interior facial features/creases and thin bright gold crown/scepter details!
        eroded_outer = _erode_bool_mask(crop_fg & (crop_lum >= 0.24), radius=5)
        deep_interior = _erode_bool_mask(crop_fg, radius=12) & (crop_lum >= 0.06)
        bright_gold = crop_fg & (crop_feat > 0.45) & (crop_lum >= 0.28)
        crop_valid = eroded_outer | deep_interior | bright_gold

        gold_mask_fg = crop_fg & (crop_feat > 0.5)
        marble_mask_fg = crop_fg & (crop_feat < 0.2) & (crop_lum > 0.42)
        gold_pct = 100.0 * float(gold_mask_fg.sum()) / float(max(1, int(crop_fg.sum())))
        marble_mean = (
            np.percentile(crop_rgb[marble_mask_fg], 62, axis=0).astype(np.float32)
            if bool(marble_mask_fg.any())
            else np.array([0.76, 0.69, 0.58], dtype=np.float32)
        )
        gold_mean = (
            np.percentile(crop_rgb[gold_mask_fg], 60, axis=0).astype(np.float32)
            if bool(gold_mask_fg.any())
            else np.array([0.78, 0.60, 0.30], dtype=np.float32)
        )
        print(
            f"  [proj] Gold mask: {gold_pct:.1f}% of foreground statue pixels | "
            f"marble sRGB=({marble_mean[0]:.2f},{marble_mean[1]:.2f},{marble_mean[2]:.2f}) | "
            f"gold sRGB=({gold_mean[0]:.2f},{gold_mean[1]:.2f},{gold_mean[2]:.2f})"
        )
    else:
        crop_feat = _compute_cyan_factor_np(crop_rgb)
        crop_valid = _erode_bool_mask(crop_fg, radius=2) | (crop_fg & (crop_feat > 0.35))
        cyan_pct = 100.0 * float((crop_fg & (crop_feat > 0.5)).sum()) / float(max(1, int(crop_fg.sum())))
        marble_mean = np.array([0.085, 0.102, 0.125], dtype=np.float32)
        gold_mean = np.array([0.16, 0.82, 0.80], dtype=np.float32)
        print(f"  [proj] Cyan accent mask: {cyan_pct:.1f}% of foreground statue pixels")

    # 4. Assemble 1024x1024 Side-by-Side Atlas (Left half u in [0.0, 0.5), Right half u in [0.5, 1.0])
    atlas_w = MAX_TEXTURE_DIM
    atlas_h = MAX_TEXTURE_DIM
    half_w = atlas_w // 2

    # Inner pixel bounds matching UV ranges: u in [0.01, 0.49] -> x in [10..502], v in [0.01, 0.99] -> y in [10..1014]
    pad_x0 = int(round(0.01 * atlas_w))
    pad_x1 = int(round(0.49 * atlas_w))
    pad_y0 = int(round(0.01 * atlas_h))
    pad_y1 = int(round(0.99 * atlas_h))
    inner_w = pad_x1 - pad_x0
    inner_h = pad_y1 - pad_y0

    res_rgb = _bilinear_resample(crop_rgb, inner_h, inner_w)
    res_feat = _bilinear_resample(crop_feat, inner_h, inner_w)
    res_valid = _bilinear_resample(crop_valid.astype(np.float32), inner_h, inner_w) > 0.65

    left_rgb = np.zeros((atlas_h, half_w, 3), dtype=np.float32)
    left_feat = np.zeros((atlas_h, half_w), dtype=np.float32)
    left_valid = np.zeros((atlas_h, half_w), dtype=bool)

    left_rgb[pad_y0:pad_y1, pad_x0:pad_x1] = res_rgb
    left_feat[pad_y0:pad_y1, pad_x0:pad_x1] = res_feat
    left_valid[pad_y0:pad_y1, pad_x0:pad_x1] = res_valid

    # Dilate foreground outward (~56px) into eroded silhouette rim, inner holes & 10px UV bleed margin
    left_rgb, left_feat = _inpaint_invalid_pixels(
        left_rgb,
        left_feat,
        left_valid,
        fallback_rgb=marble_mean,
        crown_rgb=gold_mean,
        iterations=56,
    )

    # Generate Right half: clean backside marble/obsidian + matching crown/collar/scepter accents
    right_rgb, right_feat = _generate_backside_half(
        atlas_h=atlas_h,
        half_w=half_w,
        theme=theme,
        base_mean=marble_mean,
        accent_mean=gold_mean,
        front_feat_half=left_feat,
    )

    atlas_rgb = np.concatenate([left_rgb, right_rgb], axis=1)
    atlas_feat = np.concatenate([left_feat, right_feat], axis=1)

    albedo_rgba = np.ones((atlas_h, atlas_w, 4), dtype=np.float32)
    albedo_rgba[:, :, :3] = atlas_rgb

    # glTF 2.0 Metallic-Roughness texture: R = 1.0 (AO slot unused), G = Roughness, B = Metallic, A = 1.0
    mr_rgba = np.ones((atlas_h, atlas_w, 4), dtype=np.float32)
    if theme == "white":
        roughness = 0.48 * (1.0 - atlas_feat) + 0.24 * atlas_feat
        metallic = 0.90 * atlas_feat
    else:
        roughness = 0.38 * (1.0 - atlas_feat) + 0.24 * atlas_feat
        metallic = 0.26 * (1.0 - atlas_feat) + 0.15 * atlas_feat
    mr_rgba[:, :, 0] = 1.0
    mr_rgba[:, :, 1] = np.clip(roughness, 0.04, 1.0)
    mr_rgba[:, :, 2] = np.clip(metallic, 0.0, 1.0)
    mr_rgba[:, :, 3] = 1.0

    # 5. Smart Front/Back UV Mapping on the normalized mesh with topological majority smoothing
    #    so sculpted back wrinkles never form isolated 1-triangle UV islands!
    while mesh.uv_layers:
        mesh.uv_layers.remove(mesh.uv_layers[0])
    uv_layer = mesh.uv_layers.new(name="UVMap")
    uv_data = uv_layer.data
    verts = mesh.vertices
    loops = mesh.loops

    cy_mesh = 0.5 * (bbox["min_y"] + bbox["max_y"])
    depth_mesh = max(bbox["depth"], 1e-6)
    num_polys = len(mesh.polygons)
    is_back = [False] * num_polys
    is_pedestal = [False] * num_polys
    for poly in mesh.polygons:
        ny = poly.normal.y
        py = poly.center.y
        poly_tz = (poly.center.z - min_z) / span_z
        if poly_tz < 0.17:
            # Uniform 360-degree turned marble pedestal wrap with zero side stripes
            is_pedestal[poly.index] = True
            is_back[poly.index] = True
        elif ny > -0.25:
            # Only genuine front-facing upper-statue polygons (ny <= -0.25) sample front projection;
            # grazing side profiles & back smoothly sample the matched marble/gold backside half.
            is_back[poly.index] = True
        elif py > (cy_mesh + 0.08 * depth_mesh) and ny > -0.35:
            is_back[poly.index] = True
        else:
            is_back[poly.index] = False

    # Build edge->poly adjacency and smooth out isolated 1-triangle islands across 3 passes
    edge_polys: dict[tuple[int, int], list[int]] = {}
    for poly in mesh.polygons:
        p_idx = poly.index
        for ek in poly.edge_keys:
            edge_polys.setdefault(ek, []).append(p_idx)

    poly_neighbors: list[list[int]] = [[] for _ in range(num_polys)]
    for plist in edge_polys.values():
        if len(plist) == 2:
            a, b = plist[0], plist[1]
            poly_neighbors[a].append(b)
            poly_neighbors[b].append(a)

    for _ in range(3):
        next_back = list(is_back)
        for i in range(num_polys):
            if is_pedestal[i]:
                next_back[i] = True
                continue
            nbrs = poly_neighbors[i]
            if not nbrs:
                continue
            back_nbrs = sum(1 for j in nbrs if is_back[j])
            if is_back[i] and back_nbrs == 0:
                next_back[i] = False
            elif (not is_back[i]) and back_nbrs == len(nbrs):
                next_back[i] = True
            elif len(nbrs) >= 3:
                if is_back[i] and back_nbrs <= 1:
                    next_back[i] = False
                elif (not is_back[i]) and back_nbrs >= len(nbrs) - 1:
                    next_back[i] = True
        is_back = next_back

    front_polys = 0
    back_polys = 0
    for poly in mesh.polygons:
        if is_back[poly.index]:
            back_polys += 1
            u_base = 0.51
        else:
            front_polys += 1
            u_base = 0.01
        for loop_idx in poly.loop_indices:
            co = verts[loops[loop_idx].vertex_index].co
            tx = max(0.0, min(1.0, (co.x - min_x) / span_x))
            tz = max(0.0, min(1.0, (co.z - min_z) / span_z))
            uv_data[loop_idx].uv = (u_base + tx * 0.48, 0.01 + tz * 0.98)

    print(
        f"  [proj] UV split: front/side={front_polys:,} polys (u=[0.01..0.49]), "
        f"back={back_polys:,} polys (u=[0.51..0.99])"
    )

    # 6. Create & wire single Principled BSDF material (Blender 5.3: never set mat.use_nodes)
    mat_name = "Mat_White_Sculpt_PBR" if theme == "white" else "Mat_Black_Sculpt_PBR"
    existing_mat = bpy.data.materials.get(mat_name)
    if existing_mat is not None:
        bpy.data.materials.remove(existing_mat)

    mat = bpy.data.materials.new(name=mat_name)
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    output = nt.nodes.get("Material Output")
    if output is None:
        output = nt.nodes.new("ShaderNodeOutputMaterial")
        output.location = (420, 0)
    if bsdf is None:
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.location = (60, 0)
        nt.links.new(bsdf.outputs["BSDF"], output.inputs["Surface"])

    albedo_img = _create_packed_image_from_rgba(f"{piece_id}_Projected_Albedo", albedo_rgba, "sRGB")
    mr_img = _create_packed_image_from_rgba(f"{piece_id}_Projected_MetallicRoughness", mr_rgba, "Non-Color")

    tex_albedo = nt.nodes.new("ShaderNodeTexImage")
    tex_albedo.image = albedo_img
    tex_albedo.label = "Projected Albedo"
    tex_albedo.location = (-520, 240)
    nt.links.new(tex_albedo.outputs["Color"], bsdf.inputs["Base Color"])

    tex_mr = nt.nodes.new("ShaderNodeTexImage")
    tex_mr.image = mr_img
    tex_mr.label = "Projected MetallicRoughness"
    tex_mr.location = (-520, -40)

    sep = nt.nodes.new("ShaderNodeSeparateColor")
    sep.mode = "RGB"
    sep.location = (-220, -40)
    nt.links.new(tex_mr.outputs["Color"], sep.inputs["Color"])
    nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

    if theme == "black" and float(atlas_feat.max()) > 0.25:
        emissive_rgba = np.ones((atlas_h, atlas_w, 4), dtype=np.float32)
        emissive_rgba[:, :, :3] = atlas_rgb * atlas_feat[:, :, None]
        em_img = _create_packed_image_from_rgba(f"{piece_id}_Projected_Emissive", emissive_rgba, "sRGB")
        tex_em = nt.nodes.new("ShaderNodeTexImage")
        tex_em.image = em_img
        tex_em.label = "Projected Cyan Emissive"
        tex_em.location = (-520, -320)
        nt.links.new(tex_em.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = 0.85

    mesh.materials.clear()
    mesh.materials.append(mat)
    for poly in mesh.polygons:
        poly.material_index = 0
    mesh.update()

    return {
        "ref_bbox_px": (rx0, ry0, rx1, ry1),
        "ref_bbox_norm": norm_bbox,
        "scepter_aligned": aligned,
        "feature_pct": gold_pct if theme == "white" else cyan_pct,
        "material_name": mat_name,
    }


def _srgb_to_linear_np(c: np.ndarray) -> np.ndarray:
    """Convert sRGB values in [0..1] to linear-light RGB."""
    c_clamped = np.clip(c, 0.0, 1.0).astype(np.float32)
    return np.where(
        c_clamped <= 0.04045,
        c_clamped / 12.92,
        np.power((c_clamped + 0.055) / 1.055, 2.4),
    ).astype(np.float32)


def compute_mesh_curvature(mesh: bpy.types.Mesh) -> dict[str, np.ndarray]:
    """Compute multi-scale 3D Laplacian curvature, cavity, and fine detail ridge per vertex via bmesh."""
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bm.verts.ensure_lookup_table()
    bm.normal_update()

    n = len(bm.verts)
    coords = np.empty((n, 3), dtype=np.float32)
    normals = np.empty((n, 3), dtype=np.float32)
    nbrs: list[list[int]] = [[] for _ in range(n)]

    for i, v in enumerate(bm.verts):
        coords[i, 0] = v.co.x
        coords[i, 1] = v.co.y
        coords[i, 2] = v.co.z
        normals[i, 0] = v.normal.x
        normals[i, 1] = v.normal.y
        normals[i, 2] = v.normal.z
        nbrs[i] = [e.other_vert(v).index for e in v.link_edges]

    bm.free()

    # Mean 1-ring edge length per vertex for scale-invariant relief normalization
    edge_len = np.full(n, 0.01, dtype=np.float32)
    for i, nl in enumerate(nbrs):
        if nl:
            diffs = coords[nl] - coords[i]
            edge_len[i] = float(np.mean(np.linalg.norm(diffs, axis=1)))
    inv_edge = 1.0 / np.maximum(edge_len, 1e-4)

    def _laplacian_smooth(arr: np.ndarray, iters: int) -> np.ndarray:
        cur = arr.copy()
        for _ in range(iters):
            nxt = cur.copy()
            for i, nl in enumerate(nbrs):
                if nl:
                    nxt[i] = cur[nl].mean(axis=0)
            cur = nxt
        return cur

    avg2 = _laplacian_smooth(coords, 2)
    avg5 = _laplacian_smooth(coords, 5)

    local_relief = np.einsum("ij,ij->i", coords - avg2, normals) * inv_edge
    broad_relief = np.einsum("ij,ij->i", coords - avg5, normals) * inv_edge

    # Subtract smoothed local baseline so underlying cylinder/torso curvature cancels out,
    # sharply isolating sculpted chest sujtas braids, collar embroidery, brows, and lips!
    baseline_relief = _laplacian_smooth(local_relief, 6)
    detail_ridge = local_relief - baseline_relief

    return {
        "coords": coords,
        "normals": normals,
        "edge_len": edge_len,
        "local_relief": local_relief.astype(np.float32),
        "broad_relief": broad_relief.astype(np.float32),
        "detail_ridge": detail_ridge.astype(np.float32),
    }


def _build_poly_adjacency(mesh: bpy.types.Mesh) -> list[list[int]]:
    """Build edge-sharing polygon adjacency list for topological mask cleanup."""
    num_polys = len(mesh.polygons)
    edge_polys: dict[tuple[int, int], list[int]] = {}
    for poly in mesh.polygons:
        p_idx = poly.index
        for ek in poly.edge_keys:
            edge_polys.setdefault(ek, []).append(p_idx)

    poly_neighbors: list[list[int]] = [[] for _ in range(num_polys)]
    for plist in edge_polys.values():
        if len(plist) == 2:
            a, b = plist[0], plist[1]
            poly_neighbors[a].append(b)
            poly_neighbors[b].append(a)
    return poly_neighbors


def _smooth_poly_mask(
    mask: np.ndarray,
    poly_neighbors: list[list[int]],
    allowed: np.ndarray | None = None,
    fill_passes: int = 1,
    prune_passes: int = 1,
) -> np.ndarray:
    """Clean isolated 1-triangle specks and fill tiny pinholes in a boolean polygon mask."""
    out = mask.astype(bool, copy=True)
    n = len(out)

    for _ in range(fill_passes):
        nxt = out.copy()
        for i in range(n):
            if out[i]:
                continue
            if allowed is not None and not allowed[i]:
                continue
            nbrs = poly_neighbors[i]
            if not nbrs:
                continue
            on_cnt = sum(1 for j in nbrs if out[j])
            if on_cnt >= max(2, len(nbrs) - 1):
                nxt[i] = True
        out = nxt

    for _ in range(prune_passes):
        nxt = out.copy()
        for i in range(n):
            if not out[i]:
                continue
            nbrs = poly_neighbors[i]
            if not nbrs:
                continue
            on_cnt = sum(1 for j in nbrs if out[j])
            if on_cnt == 0:
                nxt[i] = False
        out = nxt

    return out


def _detect_crown_tz(coords: np.ndarray, tz: np.ndarray, piece_type: str) -> float:
    """Detect exact crown headband base Z from the head/crown minimum-radius neck."""
    default_tz = 0.822 if piece_type == "king" else 0.828
    head_x = np.abs(coords[:, 0]) < 0.22
    best_r = float("inf")
    best_tz = -1.0

    for step in range(79, 87):
        lo = step * 0.01
        hi = (step + 1) * 0.01
        sub = head_x & (tz >= lo) & (tz < hi)
        if int(sub.sum()) >= 6:
            r_med = float(np.median(np.hypot(coords[sub, 0], coords[sub, 1])))
            if r_med < best_r:
                best_r = r_med
                best_tz = (step + 0.5) * 0.01

    if best_tz < 0.0:
        return default_tz
    # Start gold right on the lower edge of the royal headband above the marble forehead
    return max(0.808, min(0.838, best_tz - 0.011))


def _detect_side_weapon_mask(
    coords: np.ndarray,
    tz: np.ndarray,
    poly_centers: np.ndarray,
    poly_tz: np.ndarray,
    poly_neighbors: list[list[int]],
) -> tuple[np.ndarray, str]:
    """Detect protruding side scepter/staff cleanly in 3D via shaft-axis cylinder fitting."""
    num_polys = len(poly_centers)
    empty = np.zeros(num_polys, dtype=bool)

    chosen_sign = 0.0
    p_lo = None
    p_hi = None

    # Check viewer-left (-X) first (standard White King scepter), then viewer-right (+X)
    for sign in (-1.0, 1.0):
        sx = coords[:, 0] * sign
        lo_m = (tz >= 0.22) & (tz <= 0.40) & (sx > 0.25) & (coords[:, 1] < -0.09)
        hi_m = (tz >= 0.66) & (tz <= 0.78) & (sx > 0.28) & (coords[:, 1] < -0.09)
        if int(lo_m.sum()) >= 10 and int(hi_m.sum()) >= 10:
            chosen_sign = sign
            p_lo = coords[lo_m].mean(axis=0)
            p_hi = coords[hi_m].mean(axis=0)
            break

    if chosen_sign == 0.0 or p_lo is None or p_hi is None:
        return empty, "none"

    d_vec = p_hi - p_lo
    d_len = float(np.linalg.norm(d_vec))
    if d_len < 0.25:
        return empty, "none"
    d_dir = d_vec / d_len

    # Perpendicular distance of every polygon center to the fitted 3D scepter shaft axis
    rel = poly_centers - p_lo[None, :]
    proj_t = np.dot(rel, d_dir)
    closest = p_lo[None, :] + proj_t[:, None] * d_dir[None, :]
    d_perp = np.linalg.norm(poly_centers - closest, axis=1)

    # Expected shaft X at each polygon's Z
    dz = max(abs(float(d_vec[2])), 1e-4)
    z_frac = (poly_centers[:, 2] - p_lo[2]) / dz
    shaft_sx = (p_lo[0] + z_frac * d_vec[0]) * chosen_sign

    side_x = poly_centers[:, 0] * chosen_sign
    cy = poly_centers[:, 1]

    # 1. Upper free-standing scepter shaft + miniature crown finial (strictly above shoulder)
    upper_finial = (poly_tz >= 0.665) & (poly_tz <= 0.84) & (side_x > 0.24)

    # 2. Lower free-standing scepter shaft (cleanly above pedestal rim, separated from robe)
    lower_shaft = (poly_tz >= 0.172) & (poly_tz <= 0.415) & (side_x > 0.25) & (d_perp < 0.044)

    # 3. Upper shaft passing in front of marble shoulder (keep shoulder behind y >= -0.125 pure marble)
    mid_upper_shaft = (
        (poly_tz >= 0.54)
        & (poly_tz < 0.665)
        & (side_x > 0.28)
        & (d_perp < 0.044)
        & (cy < -0.125)
    )

    # 4. Mid grip & curved outer knuckle-bow handguard (keep marble hand knuckles/sleeve clean marble!)
    in_hilt_z = (poly_tz > 0.415) & (poly_tz < 0.54) & (cy < -0.105)
    hilt_core = in_hilt_z & (d_perp < 0.028)
    hilt_outer_guard = (
        in_hilt_z
        & (side_x > shaft_sx + 0.038)
        & (cy < -0.115)
        & (d_perp < 0.095)
    )
    hilt_crossbars = (
        in_hilt_z
        & ((poly_tz <= 0.440) | (poly_tz >= 0.515))
        & (d_perp < 0.052)
        & (side_x > 0.28)
    )

    weapon_mask = upper_finial | lower_shaft | mid_upper_shaft | hilt_core | hilt_outer_guard | hilt_crossbars
    allowed_zone = (poly_tz >= 0.170) & (poly_tz <= 0.845) & (side_x > 0.23) & (cy < -0.100)
    weapon_mask = _smooth_poly_mask(
        weapon_mask,
        poly_neighbors,
        allowed=allowed_zone,
        fill_passes=1,
        prune_passes=1,
    )
    side_label = "LEFT(-X)" if chosen_sign < 0 else "RIGHT(+X)"
    return weapon_mask, side_label


def _build_vertex_color_pbr_material(
    name: str,
    color_attr_name: str,
    metallic: float,
    roughness: float,
    emission_linear: tuple[float, float, float] | None = None,
    emission_strength: float = 0.0,
) -> bpy.types.Material:
    """Create a Blender 5.3 Principled BSDF material driven directly by `COLOR_0` vertex colors."""
    existing = bpy.data.materials.get(name)
    if existing is not None:
        bpy.data.materials.remove(existing)

    mat = bpy.data.materials.new(name=name)
    mat.use_backface_culling = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    output = nt.nodes.get("Material Output")
    if output is None:
        output = nt.nodes.new("ShaderNodeOutputMaterial")
        output.location = (420, 0)
    if bsdf is None:
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.location = (60, 0)
        nt.links.new(bsdf.outputs["BSDF"], output.inputs["Surface"])

    vc = nt.nodes.new("ShaderNodeVertexColor")
    vc.layer_name = color_attr_name
    vc.location = (-260, 120)
    nt.links.new(vc.outputs["Color"], bsdf.inputs["Base Color"])

    bsdf.inputs["Metallic"].default_value = float(metallic)
    bsdf.inputs["Roughness"].default_value = float(roughness)

    if emission_linear is not None and emission_strength > 0.0:
        bsdf.inputs["Emission Color"].default_value = (
            float(emission_linear[0]),
            float(emission_linear[1]),
            float(emission_linear[2]),
            1.0,
        )
        bsdf.inputs["Emission Strength"].default_value = float(emission_strength)

    return mat


def _apply_sculpt_relief_materials(
    sculpt_obj: bpy.types.Object,
    piece_id: str,
    theme: str,
    piece_type: str,
    had_uvs: bool,
) -> dict[str, Any]:
    """Apply 100% seamless 360-degree 3D curvature/cavity PBR relief + smart gold/cyan accents."""
    mesh = sculpt_obj.data
    if not had_uvs or not mesh.uv_layers:
        add_auto_uv(sculpt_obj, mode="BOX", scale=1.8)

    bbox = compute_mesh_bbox(sculpt_obj)
    min_z = bbox["min_z"]
    span_z = max(bbox["height"], 1e-5)

    # 1. Multi-scale 3D curvature & cavity computation via bmesh
    curv = compute_mesh_curvature(mesh)
    coords = curv["coords"]
    normals = curv["normals"]
    local_relief = curv["local_relief"]
    broad_relief = curv["broad_relief"]
    detail_ridge = curv["detail_ridge"]
    tz = (coords[:, 2] - min_z) / span_z

    num_polys = len(mesh.polygons)
    poly_centers = np.empty((num_polys, 3), dtype=np.float32)
    poly_normals = np.empty((num_polys, 3), dtype=np.float32)
    poly_ridge = np.empty(num_polys, dtype=np.float32)

    for poly in mesh.polygons:
        pi = poly.index
        c = poly.center
        n = poly.normal
        poly_centers[pi, 0] = c.x
        poly_centers[pi, 1] = c.y
        poly_centers[pi, 2] = c.z
        poly_normals[pi, 0] = n.x
        poly_normals[pi, 1] = n.y
        poly_normals[pi, 2] = n.z
        v_ids = list(poly.vertices)
        vals = detail_ridge[v_ids]
        # Blend mean + peak ridge so thin 2-triangle sculpted sujtas braids stay unbroken
        poly_ridge[pi] = 0.72 * float(vals.mean()) + 0.28 * float(vals.max())

    poly_tz = (poly_centers[:, 2] - min_z) / span_z
    poly_neighbors = _build_poly_adjacency(mesh)

    # 2. Geometric 3D Accent Masking (Gold for White, Luminous Cyan for Black)
    crown_mask = np.zeros(num_polys, dtype=bool)
    crown_tz_used = 1.0
    if piece_type in ("king", "queen"):
        crown_tz_used = _detect_crown_tz(coords, tz, piece_type)
        raw_crown = (poly_tz >= crown_tz_used) & (np.abs(poly_centers[:, 0]) < 0.24)
        crown_mask = _smooth_poly_mask(
            raw_crown,
            poly_neighbors,
            allowed=(poly_tz >= crown_tz_used - 0.008) & (np.abs(poly_centers[:, 0]) < 0.25),
            fill_passes=1,
            prune_passes=1,
        )

    scepter_mask, weapon_side = _detect_side_weapon_mask(
        coords=coords,
        tz=tz,
        poly_centers=poly_centers,
        poly_tz=poly_tz,
        poly_neighbors=poly_neighbors,
    )

    # Raised chest sujtas braids & stand-collar embroidery (follows actual 3D sculpted relief!)
    sujtas_mask = np.zeros(num_polys, dtype=bool)
    collar_mask = np.zeros(num_polys, dtype=bool)

    if piece_type in ("king", "queen", "bishop", "knight", "rook"):
        # Trapezoidal front chest panel matching the Hussar dolman sujtas layout
        chest_half_w = 0.145 + 0.030 * np.clip((poly_tz - 0.382) / 0.258, 0.0, 1.0)
        chest_zone = (
            (poly_tz >= 0.382)
            & (poly_tz <= 0.642)
            & (np.abs(poly_centers[:, 0]) <= chest_half_w)
            & (poly_normals[:, 1] < -0.25)
            & (~scepter_mask)
        )
        if int(chest_zone.sum()) >= 30:
            # Combine sculpted 3D relief with graceful 6-row Hussar braid cadence + subtle center button spine
            row_wave = 0.5 + 0.5 * np.cos(2.0 * math.pi * (poly_tz - 0.625) / 0.045)
            center_clasp = (np.abs(poly_centers[:, 0]) <= 0.020).astype(np.float32)
            sujtas_score = (
                poly_ridge
                + 0.068 * (row_wave - 0.45)
                + 0.022 * center_clasp
            )
            chest_thresh = max(0.036, float(np.percentile(sujtas_score[chest_zone], 63)))
            raw_sujtas = chest_zone & (sujtas_score >= chest_thresh)
            sujtas_mask = _smooth_poly_mask(
                raw_sujtas,
                poly_neighbors,
                allowed=chest_zone,
                fill_passes=1,
                prune_passes=1,
            )

        # Mandarin stand collar embroidery strictly below the chin/jawline (tz <= 0.688)
        collar_throat_notch = (
            (np.abs(poly_centers[:, 0]) < 0.026)
            & (poly_tz > 0.664)
            & (poly_normals[:, 1] > -0.60)
        )
        collar_zone = (
            (poly_tz >= 0.655)
            & (poly_tz <= 0.687)
            & (np.abs(poly_centers[:, 0]) <= 0.126)
            & (poly_normals[:, 1] < 0.15)
            & (poly_normals[:, 2] > -0.25)
            & (~collar_throat_notch)
            & (~scepter_mask)
        )
        if int(collar_zone.sum()) >= 14:
            collar_thresh = float(np.percentile(poly_ridge[collar_zone], 22))
            raw_collar = collar_zone & (poly_ridge >= collar_thresh)
            collar_mask = _smooth_poly_mask(
                raw_collar,
                poly_neighbors,
                allowed=collar_zone,
                fill_passes=1,
                prune_passes=1,
            )

    accent_mask = crown_mask | scepter_mask | sujtas_mask | collar_mask

    # Fallback turned pedestal accent bevel if a simple piece (e.g. Pawn) has no upper accents
    pedestal_ring_mask = np.zeros(num_polys, dtype=bool)
    if int(accent_mask.sum()) < 16:
        pedestal_ring_mask = (poly_tz >= 0.082) & (poly_tz <= 0.104)
        accent_mask = accent_mask | pedestal_ring_mask

    # 3. Seamless 3D Multi-Scale Cavity/AO Relief & Micro-Veining (computed in perceptual sRGB,
    #    then converted accurately to linear-light FLOAT_COLOR for glTF COLOR_0!)
    fine_cav = np.clip(-local_relief, 0.0, 0.85)
    broad_cav = np.clip(-broad_relief, 0.0, 1.15)
    neg_detail = np.clip(-detail_ridge, 0.0, 0.55)
    pos_detail = np.clip(detail_ridge, 0.0, 0.50)

    # Base sculptural chiaroscuro AO in perceptual sRGB (deepens robe folds & turned pedestal coves)
    base_ao = np.clip(
        0.995 - 0.36 * fine_cav - 0.18 * broad_cav - 0.28 * neg_detail + 0.08 * pos_detail,
        0.62,
        1.04,
    )

    # High-sensitivity facial chiaroscuro boost so sculpted eyes, brows, eyelids, nose, nostrils,
    # mustache & lips pop cleanly like a Renaissance marble portrait bust!
    face_weight = (
        _np_smoothstep(0.688, 0.710, tz)
        * (1.0 - _np_smoothstep(0.812, 0.832, tz))
        * (1.0 - _np_smoothstep(0.105, 0.140, np.abs(coords[:, 0])))
        * _np_smoothstep(-0.15, -0.38, normals[:, 1])
    )
    # Compare both detail_ridge AND broad_relief against the convex face median so indented eye
    # sockets, under-brow caves, nostril wings, mustache & lip creases always register as cavities!
    face_sample = face_weight > 0.35
    if int(face_sample.sum()) >= 20:
        f_scale = max(0.045, float(np.std(detail_ridge[face_sample])))
        face_rel_norm = np.clip(detail_ridge / (f_scale * 2.0), -1.0, 1.0)
        face_cav_norm = np.clip(-face_rel_norm, 0.0, 1.0)
        face_hi_norm = np.clip(face_rel_norm, 0.0, 1.0)

        fb_med = float(np.median(broad_relief[face_sample]))
        fb_scale = max(0.08, float(np.std(broad_relief[face_sample])))
        face_broad_cav = np.clip((fb_med - broad_relief) / (fb_scale * 2.2), 0.0, 1.0)
    else:
        face_cav_norm = np.clip(neg_detail * 2.5, 0.0, 1.0)
        face_hi_norm = np.clip(pos_detail * 2.0, 0.0, 1.0)
        face_broad_cav = np.clip(broad_cav, 0.0, 1.0)

    face_overhang = _np_smoothstep(-0.04, -0.55, normals[:, 2])
    face_side_contour = _np_smoothstep(0.45, 0.88, np.abs(normals[:, 0]))
    face_ao = np.clip(
        1.010
        - 0.24 * face_cav_norm
        - 0.26 * face_broad_cav
        - 0.24 * face_overhang
        - 0.08 * face_side_contour
        + 0.08 * face_hi_norm,
        0.54,
        1.05,
    )
    cavity_ao = base_ao * (1.0 - face_weight) + face_ao * face_weight

    # Ultra-subtle, 100% seamless 3D marble micro-veining (ZERO blotches on face!)
    vx, vy, vz = coords[:, 0], coords[:, 1], coords[:, 2]
    v_wave1 = np.sin(vx * 7.5 + vy * 5.2 + vz * 4.4 + 0.65 * np.sin(vz * 6.8 + vx * 3.1))
    v_wave2 = np.cos(vx * 13.0 - vy * 11.4 + vz * 9.2 + 0.45 * np.sin(vy * 8.5))
    vein_sig = 0.62 * v_wave1 + 0.38 * v_wave2
    # Damp micro-vein contrast on the face to ±0.8% so facial features stay pristine
    vein_amp = 0.028 * (1.0 - 0.78 * face_weight)
    vert_grad = 0.940 + 0.065 * _np_smoothstep(0.08, 0.72, tz)

    if theme == "white":
        # Reference-matched rich warm parchment-ivory museum marble (#e6d7be)
        marble_srgb = np.array([0.902, 0.843, 0.745], dtype=np.float32)

        # Warm sculptural sepia-amber shadow curve in perceptual sRGB before linear conversion
        ao_srgb = np.stack(
            [
                np.power(cavity_ao, 0.90),
                np.power(cavity_ao, 1.00),
                np.power(cavity_ao, 1.18),
            ],
            axis=1,
        )
        marble_mod = (vert_grad + vein_amp * vein_sig)[:, None]
        primary_srgb = np.clip(marble_srgb[None, :] * ao_srgb * marble_mod, 0.0, 1.0)
        primary_vert_rgb = _srgb_to_linear_np(primary_srgb)

        # Reference-matched bright luminous champagne-antique gold (#f4cc74)
        gold_srgb = np.array([0.957, 0.800, 0.455], dtype=np.float32)
        gold_ao = np.clip(
            1.00 - 0.22 * fine_cav - 0.10 * broad_cav - 0.14 * neg_detail + 0.10 * pos_detail,
            0.76,
            1.06,
        )
        gold_ao_srgb = np.stack(
            [
                np.power(gold_ao, 0.92),
                np.power(gold_ao, 1.02),
                np.power(gold_ao, 1.16),
            ],
            axis=1,
        )
        accent_vert_rgb = _srgb_to_linear_np(np.clip(gold_srgb[None, :] * gold_ao_srgb, 0.0, 1.0))

        primary_mat = _build_vertex_color_pbr_material(
            name="Mat_White_Sculpt_PBR_Marble",
            color_attr_name="SculptReliefColor",
            metallic=0.0,
            roughness=0.45,
        )
        # Subtle warm champagne emission (#b87c24) so thin crown arches & sujtas gleam gracefully
        gold_em_lin = tuple(float(v) for v in _srgb_to_linear_np(np.array([0.722, 0.486, 0.141], dtype=np.float32)))
        accent_mat = _build_vertex_color_pbr_material(
            name="Mat_White_Sculpt_PBR_Gold",
            color_attr_name="SculptReliefColor",
            metallic=0.90,
            roughness=0.24,
            emission_linear=gold_em_lin,
            emission_strength=0.12,
        )
    else:
        # Velvety deep obsidian (#1a212d) with subtle cool sculptural ridge lift
        obs_srgb = np.array([0.105, 0.132, 0.178], dtype=np.float32)
        obs_lin = _srgb_to_linear_np(obs_srgb)
        obs_ao = np.clip(
            1.02 - 0.36 * fine_cav - 0.16 * broad_cav + 0.28 * pos_detail,
            0.58,
            1.28,
        )
        primary_vert_rgb = np.clip(obs_lin[None, :] * (obs_ao * (vert_grad + 0.04 * vein_sig))[:, None], 0.0, 1.0)

        # Luminous electric cyan (#32f0e4) on crown/weapon/symbiote circuit ridges
        cyan_srgb = np.array([0.196, 0.941, 0.894], dtype=np.float32)
        cyan_lin = _srgb_to_linear_np(cyan_srgb)
        cyan_ao = np.clip(0.95 + 0.16 * pos_detail - 0.15 * fine_cav, 0.78, 1.12)
        accent_vert_rgb = np.clip(cyan_lin[None, :] * cyan_ao[:, None], 0.0, 1.0)

        primary_mat = _build_vertex_color_pbr_material(
            name="Mat_Black_Sculpt_PBR_Obsidian",
            color_attr_name="SculptReliefColor",
            metallic=0.28,
            roughness=0.36,
        )
        accent_mat = _build_vertex_color_pbr_material(
            name="Mat_Black_Sculpt_PBR_Cyan",
            color_attr_name="SculptReliefColor",
            metallic=0.18,
            roughness=0.24,
            emission_linear=(0.04, 0.85, 0.78),
            emission_strength=1.18,
        )

    # 4. Write per-corner linear FLOAT_COLOR attribute (ZERO marble/gold color bleeding across edges!)
    while mesh.color_attributes:
        mesh.color_attributes.remove(mesh.color_attributes[0])
    color_attr = mesh.color_attributes.new(
        name="SculptReliefColor",
        type="FLOAT_COLOR",
        domain="CORNER",
    )
    mesh.color_attributes.active_color = color_attr
    mesh.color_attributes.render_color_index = 0

    loops = mesh.loops
    num_loops = len(loops)
    loop_rgba = np.ones((num_loops, 4), dtype=np.float32)

    mesh.materials.clear()
    mesh.materials.append(primary_mat)
    mesh.materials.append(accent_mat)

    for poly in mesh.polygons:
        is_acc = bool(accent_mask[poly.index])
        poly.material_index = 1 if is_acc else 0
        src_rgb = accent_vert_rgb if is_acc else primary_vert_rgb
        for li in poly.loop_indices:
            vi = loops[li].vertex_index
            loop_rgba[li, 0] = src_rgb[vi, 0]
            loop_rgba[li, 1] = src_rgb[vi, 1]
            loop_rgba[li, 2] = src_rgb[vi, 2]

    color_attr.data.foreach_set("color", loop_rgba.ravel())
    mesh.update()

    # 5. Telemetry summary
    denom = float(max(1, num_polys))
    crown_pct = 100.0 * float(crown_mask.sum()) / denom
    scepter_pct = 100.0 * float(scepter_mask.sum()) / denom
    sujtas_pct = 100.0 * float(sujtas_mask.sum()) / denom
    collar_pct = 100.0 * float(collar_mask.sum()) / denom
    total_pct = 100.0 * float(accent_mask.sum()) / denom
    accent_label = "Gold" if theme == "white" else "Cyan"
    print(
        f"  [relief] 3D Curvature PBR ({accent_label}): total={total_pct:.1f}% "
        f"(crown={crown_pct:.1f}% @ tz>={crown_tz_used:.3f}, "
        f"scepter={scepter_pct:.1f}% [{weapon_side}], "
        f"sujtas={sujtas_pct:.1f}%, collar={collar_pct:.1f}%) | "
        f"cavity_ao=[{float(cavity_ao.min()):.2f}..{float(cavity_ao.max()):.2f}] | "
        f"mats=[{primary_mat.name}, {accent_mat.name}]"
    )

    return {
        "crown_tz": crown_tz_used,
        "weapon_side": weapon_side,
        "crown_pct": round(crown_pct, 2),
        "scepter_pct": round(scepter_pct, 2),
        "sujtas_pct": round(sujtas_pct, 2),
        "collar_pct": round(collar_pct, 2),
        "total_accent_pct": round(total_pct, 2),
        "materials": [primary_mat.name, accent_mat.name],
    }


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

        entry["conceptPath"] = f"/assets/concepts/{pmeta['concept_file']}"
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
    ref_image: Path | None = None,
) -> dict[str, Any]:
    """Run the full Sculpt-to-Game import, cleanup, optimize, rig, and export pipeline."""
    t0 = time.perf_counter()
    theme, piece_type = parse_piece_id(piece_id)
    target_height = float(PIECE_METADATA[piece_type]["target_height"])

    print(
        f"\n[Chess3D] Importing sculpted piece `{piece_id}` "
        f"(target_h={target_height:.2f}, target_tris={target_tris:,}, "
        f"yaw={yaw_deg:+.1f} deg, base={'replace' if replace_base else 'keep'}, mode={mode}"
        f"{f', ref={ref_image.name}' if ref_image else ''})"
    )

    clean_scene_full()
    ensure_procedural_backup(piece_id, output_path)

    # 1. Import raw GLB and merge into one clean sculpted mesh
    sculpt_obj, input_tris, had_uvs = _import_raw_glb(input_path, piece_id)

    # 2. Detect material mode before modifying materials
    has_albedo_tex = detect_has_albedo_texture(sculpt_obj)
    resolved_ref = ref_image
    if mode == "projected":
        if resolved_ref is None:
            auto_candidate = CONCEPTS_CLEAN_DIR / f"{piece_id}.png"
            if auto_candidate.is_file():
                resolved_ref = auto_candidate
            else:
                raise FileNotFoundError(
                    f"--mode projected requires --ref-image (or {auto_candidate} to exist)."
                )
        resolved_mode = "projected"
    elif mode == "auto":
        if has_albedo_tex:
            resolved_mode = "textured"
        else:
            # Default to 100% seamless 360-degree 3D curvature & relief PBR for untextured sculpts
            resolved_mode = "sculpt-relief"
    else:
        resolved_mode = mode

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

    # 4b. For sculpted Black King, strip broken floating-halo stubs and attach crisp geometric cyan halo-crown
    extra_crown_parts: list[bpy.types.Object] = []
    black_king_crown_mode = (piece_id == "black_king" and resolved_mode == "textured")
    crown_hx = 0.0
    crown_hy = 0.0
    if black_king_crown_mode:
        crown_hx, crown_hy, _ = _trim_black_king_crown_stubs(sculpt_obj)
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
        statue_target_h = max(0.25, (1.72 if black_king_crown_mode else target_height) - (ped_height - embed))
        sbbox = compute_mesh_bbox(sculpt_obj)
        s_scale = statue_target_h / max(sbbox["height"], 1e-6)
        sculpt_obj.data.transform(Matrix.Diagonal((s_scale, s_scale, s_scale, 1.0)))
        sculpt_obj.data.transform(Matrix.Translation(Vector((0.0, 0.0, ped_height - embed))))
        sculpt_obj.data.update()
        _clamp_horizontal_footprint(sculpt_obj, MAX_FOOTPRINT_TARGET)
    else:
        # Uniform height normalization preserving source pedestal
        bbox = compute_mesh_bbox(sculpt_obj)
        body_target_h = 1.73 if black_king_crown_mode else target_height
        u_scale = body_target_h / max(bbox["height"], 1e-6)
        sculpt_obj.data.transform(Matrix.Diagonal((u_scale, u_scale, u_scale, 1.0)))
        sculpt_obj.data.update()
        _clamp_horizontal_footprint(sculpt_obj, MAX_FOOTPRINT_TARGET)

    if black_king_crown_mode:
        if theme_mats is None:
            theme_mats = get_theme_materials(theme)
        # Re-measure exact scaled skull center & top Z after scaling + footprint clamp
        sb = compute_mesh_bbox(sculpt_obj)
        s_zmin, s_h = sb["min_z"], max(sb["height"], 1e-6)
        hxs = [v.co.x for v in sculpt_obj.data.vertices if (v.co.z - s_zmin) / s_h >= 0.88 and abs(v.co.x) < 0.16]
        hys = [v.co.y for v in sculpt_obj.data.vertices if (v.co.z - s_zmin) / s_h >= 0.88 and abs(v.co.x) < 0.16]
        cx_final = sum(hxs) / len(hxs) if hxs else 0.0
        cy_final = sum(hys) / len(hys) if hys else 0.0
        extra_crown_parts = _build_black_king_symbiote_crown(
            prefix=piece_id,
            hx=cx_final,
            hy=cy_final,
            skull_top_z=sb["max_z"],
            mats=theme_mats,
        )
        print(f"  [crown] Attached geometric levitating cyan halo-crown at ({cx_final:+.3f}, {cy_final:+.3f}, z={sb['max_z']:.3f}..{sb['max_z']+0.42:.3f})")

    # 6. Browser-safe triangle decimation (only on the high-poly sculpt, keeping lathe pedestal crisp)
    sculpt_budget = target_tris
    if pedestal_obj is not None:
        sculpt_budget = max(2000, target_tris - count_mesh_tris(pedestal_obj))
    _decimate_if_needed(sculpt_obj, sculpt_budget)

    # 7. Apply Material Mode (sculpt-relief / projected / textured / untextured)
    proj_stats: dict[str, Any] | None = None
    if resolved_mode == "sculpt-relief":
        proj_stats = _apply_sculpt_relief_materials(
            sculpt_obj,
            piece_id=piece_id,
            theme=theme,
            piece_type=piece_type,
            had_uvs=had_uvs,
        )
    elif resolved_mode == "projected":
        assert resolved_ref is not None
        proj_stats = _apply_projected_pbr_materials(
            sculpt_obj,
            piece_id=piece_id,
            theme=theme,
            ref_image_path=resolved_ref,
        )
    elif resolved_mode == "textured":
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

    # 8. Combine with replaced pedestal, symbiote crown, or flush plinth inlay collar
    parts_to_join: list[bpy.types.Object] = [sculpt_obj]
    if extra_crown_parts:
        parts_to_join.extend(extra_crown_parts)
    if pedestal_obj is not None:
        parts_to_join.append(pedestal_obj)
    else:
        distinct_mats = {
            m.name
            for p in parts_to_join
            for m in p.data.materials
            if m is not None
        }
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

    # 9b. Guarantee outward-consistent smooth loop normals on untextured/procedural relief meshes
    #     (never overwrite factory tangent-calibrated normals on textured retopo PBR GLBs!)
    if resolved_mode != "textured":
        fixed_norms = _fix_consistent_smooth_normals(final_mesh)
        if fixed_norms > 0:
            print(f"  [normals] Fixed {fixed_norms:,} opposing smooth loop normal(s) for clean 360-deg shading")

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
        "proj_stats": proj_stats,
        "elapsed": elapsed,
    }


def _print_summary_table(results: list[dict[str, Any]]) -> None:
    print("\n=== Sculpt-to-Game Import Summary ===")
    header = (
        f"{'Piece':13s} | {'Mode':13s} | {'In Tris':>9s} -> {'Out Tris':>8s} | "
        f"{'Size':>8s} | {'H':>6s} {'W':>6s} {'D':>6s} {'minY':>7s} | Output"
    )
    print(header)
    print("-" * len(header))
    for r in results:
        b = r["info"]["bbox"]
        size_kb = r["file_size_bytes"] / 1024.0
        size_str = f"{size_kb / 1024:.2f} MB" if size_kb >= 1024 else f"{size_kb:.1f} KB"
        print(
            f"{r['piece_id']:13s} | {r['mode']:13s} | {r['input_tris']:9,d} -> {r['output_tris']:8,d} | "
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
        choices=("auto", "sculpt-relief", "textured", "untextured", "projected"),
        default="auto",
        help="Material mode: auto selects textured when albedo map exists, else seamless 3D sculpt-relief (default: auto).",
    )
    parser.add_argument(
        "--ref-image",
        type=Path,
        default=None,
        help="Optional reference concept PNG for front-projected PBR + metallic masking.",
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
            ref_path = None
            if args.mode == "projected":
                auto_ref = CONCEPTS_CLEAN_DIR / f"{pid}.png"
                ref_path = auto_ref if auto_ref.is_file() else None
            results.append(
                process_single_piece(
                    input_path=in_p,
                    piece_id=pid,
                    output_path=out_p,
                    target_tris=args.target_tris,
                    yaw_deg=args.yaw,
                    replace_base=replace_base,
                    mode=args.mode,
                    ref_image=ref_path,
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

        ref_path: Path | None = None
        if args.ref_image is not None:
            ref_path = args.ref_image if args.ref_image.is_absolute() else (REPO_ROOT / args.ref_image)

        results.append(
            process_single_piece(
                input_path=in_path,
                piece_id=piece_id,
                output_path=out_path,
                target_tris=args.target_tris,
                yaw_deg=args.yaw,
                replace_base=replace_base,
                mode=args.mode,
                ref_image=ref_path,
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
