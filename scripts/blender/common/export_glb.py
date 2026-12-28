"""GLB normalization, Blender 5.3 safe glTF export, and pure-Python GLB byte inspector.

`inspect_glb_bytes(path)` has ZERO Blender (`bpy`) dependencies so it can be imported
directly by standalone Python 3.13 verification scripts (e.g. `verify_glbs.py`).
"""

from __future__ import annotations

import json
import math
from pathlib import Path
import struct
from typing import Any, Sequence

try:
    import bpy
    from mathutils import Matrix, Vector
except ImportError:  # pragma: no cover - standalone Python 3.13 inspection mode
    bpy = None
    Matrix = None
    Vector = None


def _require_bpy() -> None:
    if bpy is None:
        raise RuntimeError("This function must be executed inside Blender's Python runtime.")


def normalize_and_ground(
    armature_obj: Any = None,
    mesh_objs: Sequence[Any] | None = None,
    target_height: float | None = None,
) -> dict[str, float]:
    """Center X/Y to 0 and ground lowest vertex strictly to Z=0.0 (Blender Z-up -> glTF Y=0)."""
    _require_bpy()

    if mesh_objs is None:
        meshes = [o for o in bpy.context.scene.objects if o.type == "MESH"]
    else:
        meshes = [o for o in mesh_objs if o is not None and o.type == "MESH"]

    if not meshes:
        raise ValueError("normalize_and_ground found no mesh objects in the scene.")

    if armature_obj is None:
        arms = [o for o in bpy.context.scene.objects if o.type == "ARMATURE"]
        armature_obj = arms[0] if arms else None

    # Ensure pose is in rest state while measuring
    if armature_obj is not None and armature_obj.pose is not None:
        for pb in armature_obj.pose.bones:
            pb.location = (0.0, 0.0, 0.0)
            pb.rotation_euler = (0.0, 0.0, 0.0)
            pb.scale = (1.0, 1.0, 1.0)
    bpy.context.view_layer.update()

    # Compute exact world-space bounding box across all mesh vertices
    min_x = min_y = min_z = float("inf")
    max_x = max_y = max_z = float("-inf")
    for obj in meshes:
        mw = obj.matrix_world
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

    height = max(max_z - min_z, 1e-6)
    cx = 0.5 * (min_x + max_x)
    cy = 0.5 * (min_y + max_y)
    scale = (float(target_height) / height) if (target_height is not None and target_height > 0) else 1.0

    # Transform: translate (-cx, -cy, -min_z), then uniform scale around origin
    shift = Vector((-cx, -cy, -min_z))
    norm_mat = Matrix.Diagonal((scale, scale, scale, 1.0)) @ Matrix.Translation(shift)

    # Bake into armature edit bones (keeps armature at Identity so glTF root has zero offset)
    if armature_obj is not None:
        arm_mw = armature_obj.matrix_world.copy()
        arm_total = norm_mat @ arm_mw

        if bpy.context.object and bpy.context.object.mode != "OBJECT":
            bpy.ops.object.mode_set(mode="OBJECT")
        bpy.ops.object.select_all(action="DESELECT")
        armature_obj.select_set(True)
        bpy.context.view_layer.objects.active = armature_obj
        bpy.ops.object.mode_set(mode="EDIT")
        for eb in armature_obj.data.edit_bones:
            eb.head = arm_total @ eb.head
            eb.tail = arm_total @ eb.tail
        bpy.ops.object.mode_set(mode="OBJECT")
        armature_obj.matrix_world = Matrix.Identity(4)

    # Bake into mesh vertices
    for obj in meshes:
        mesh_total = norm_mat @ obj.matrix_world
        obj.data.transform(mesh_total)
        if obj.parent is not None:
            obj.matrix_parent_inverse = Matrix.Identity(4)
            obj.matrix_basis = Matrix.Identity(4)
        else:
            obj.matrix_world = Matrix.Identity(4)
        obj.data.update()

    bpy.context.view_layer.update()

    return {
        "min_x": (min_x - cx) * scale,
        "max_x": (max_x - cx) * scale,
        "min_y": (min_y - cy) * scale,
        "max_y": (max_y - cy) * scale,
        "min_z": 0.0,
        "max_z": height * scale,
        "width": (max_x - min_x) * scale,
        "depth": (max_y - min_y) * scale,
        "height": height * scale,
        "scale_applied": scale,
    }


def export_scene_to_glb(
    filepath: str | Path,
    armature_obj: Any = None,
    mesh_objs: Sequence[Any] | None = None,
    normalize: bool = True,
    target_height: float | None = None,
) -> Path:
    """Normalize grounding and export the current Blender scene to a glTF 2.0 binary `.glb`."""
    _require_bpy()

    out_path = Path(filepath).resolve()
    out_path.parent.mkdir(parents=True, exist_ok=True)

    if bpy.context.object and bpy.context.object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")

    if normalize:
        normalize_and_ground(
            armature_obj=armature_obj,
            mesh_objs=mesh_objs,
            target_height=target_height,
        )

    # Dynamically inspect supported Blender 5.3 glTF exporter properties to prevent TypeErrors
    supported = set(bpy.ops.export_scene.gltf.get_rna_type().properties.keys())

    desired_kwargs: dict[str, Any] = {
        "filepath": str(out_path),
        "export_format": "GLB",
        "export_yup": True,
        "export_apply": False,
        "export_animations": True,
        "export_animation_mode": "NLA_TRACKS",
        "export_nla_strips": True,
        "export_anim_single_armature": True,
        "export_rest_position_armature": True,
        "export_materials": "EXPORT",
        "export_texcoords": True,
        "export_normals": True,
        "export_skins": True,
        "export_def_bones": False,
        "export_image_format": "AUTO",
    }

    safe_kwargs = {k: v for k, v in desired_kwargs.items() if k in supported}
    result = bpy.ops.export_scene.gltf(**safe_kwargs)
    if "FINISHED" not in result:
        raise RuntimeError(f"glTF export did not finish cleanly: {result}")
    if not out_path.is_file() or out_path.stat().st_size == 0:
        raise RuntimeError(f"Expected non-empty GLB file at {out_path}")

    return out_path


# ----------------------------------------------------------------------
# Pure-Python GLB Binary Parser & Y-Up World Bounding Box Inspector
# ----------------------------------------------------------------------
def _mat4_identity() -> list[float]:
    return [
        1.0, 0.0, 0.0, 0.0,
        0.0, 1.0, 0.0, 0.0,
        0.0, 0.0, 1.0, 0.0,
        0.0, 0.0, 0.0, 1.0,
    ]


def _mat4_mul(a: list[float], b: list[float]) -> list[float]:
    """Multiply two column-major 4x4 matrices (glTF convention)."""
    out = [0.0] * 16
    for col in range(4):
        for row in range(4):
            out[col * 4 + row] = (
                a[0 * 4 + row] * b[col * 4 + 0]
                + a[1 * 4 + row] * b[col * 4 + 1]
                + a[2 * 4 + row] * b[col * 4 + 2]
                + a[3 * 4 + row] * b[col * 4 + 3]
            )
    return out


def _mat4_from_trs(
    t: Sequence[float] | None,
    r: Sequence[float] | None,
    s: Sequence[float] | None,
) -> list[float]:
    tx, ty, tz = (t[0], t[1], t[2]) if t else (0.0, 0.0, 0.0)
    qx, qy, qz, qw = (r[0], r[1], r[2], r[3]) if r else (0.0, 0.0, 0.0, 1.0)
    sx, sy, sz = (s[0], s[1], s[2]) if s else (1.0, 1.0, 1.0)

    xx, yy, zz = qx * qx, qy * qy, qz * qz
    xy, xz, yz = qx * qy, qx * qz, qy * qz
    wx, wy, wz = qw * qx, qw * qy, qw * qz

    return [
        (1.0 - 2.0 * (yy + zz)) * sx,
        (2.0 * (xy + wz)) * sx,
        (2.0 * (xz - wy)) * sx,
        0.0,
        (2.0 * (xy - wz)) * sy,
        (1.0 - 2.0 * (xx + zz)) * sy,
        (2.0 * (yz + wx)) * sy,
        0.0,
        (2.0 * (xz + wy)) * sz,
        (2.0 * (yz - wx)) * sz,
        (1.0 - 2.0 * (xx + yy)) * sz,
        0.0,
        tx,
        ty,
        tz,
        1.0,
    ]


def _mat4_transform_point(m: list[float], p: tuple[float, float, float]) -> tuple[float, float, float]:
    x, y, z = p
    return (
        m[0] * x + m[4] * y + m[8] * z + m[12],
        m[1] * x + m[5] * y + m[9] * z + m[13],
        m[2] * x + m[6] * y + m[10] * z + m[14],
    )


def _node_local_matrix(node: dict[str, Any]) -> list[float]:
    if "matrix" in node and len(node["matrix"]) == 16:
        return [float(v) for v in node["matrix"]]
    return _mat4_from_trs(node.get("translation"), node.get("rotation"), node.get("scale"))


def inspect_glb_bytes(path: str | Path) -> dict[str, Any]:
    """Parse a GLB 2.0 binary file in pure Python and return structure, clips, and Y-up bbox."""
    glb_path = Path(path)
    raw = glb_path.read_bytes()
    if len(raw) < 20:
        raise ValueError(f"File too small to be a valid GLB: {glb_path}")

    magic, version, total_length = struct.unpack_from("<4sII", raw, 0)
    if magic != b"glTF":
        raise ValueError(f"Invalid GLB magic {magic!r} in {glb_path}")
    if version != 2:
        raise ValueError(f"Unsupported glTF version {version} in {glb_path}")

    chunk_len, chunk_type = struct.unpack_from("<II", raw, 12)
    if chunk_type != 0x4E4F534A:  # 'JSON'
        raise ValueError(f"First GLB chunk is not JSON (0x{chunk_type:08X}) in {glb_path}")

    gltf = json.loads(raw[20 : 20 + chunk_len].decode("utf-8"))

    nodes = gltf.get("nodes", [])
    meshes = gltf.get("meshes", [])
    accessors = gltf.get("accessors", [])
    animations = gltf.get("animations", [])
    materials = gltf.get("materials", [])
    images = gltf.get("images", [])
    skins = gltf.get("skins", [])
    scenes = gltf.get("scenes", [])

    # Compute world matrices for all scene nodes
    world_mats: dict[int, list[float]] = {}

    def _walk(node_idx: int, parent_mat: list[float]) -> None:
        node = nodes[node_idx]
        wm = _mat4_mul(parent_mat, _node_local_matrix(node))
        world_mats[node_idx] = wm
        for child_idx in node.get("children", []):
            _walk(child_idx, wm)

    if scenes:
        scene_idx = gltf.get("scene", 0)
        root_nodes = scenes[scene_idx].get("nodes", [])
    else:
        child_set = {c for n in nodes for c in n.get("children", [])}
        root_nodes = [i for i in range(len(nodes)) if i not in child_set]

    for r_idx in root_nodes:
        _walk(r_idx, _mat4_identity())

    # Aggregate geometry stats and world-space Y-up bounding box
    min_x = min_y = min_z = math.inf
    max_x = max_y = max_z = -math.inf
    primitive_count = 0
    vertex_count = 0
    triangle_count = 0

    for node_idx, node in enumerate(nodes):
        if "mesh" not in node:
            continue
        wm = world_mats.get(node_idx, _mat4_identity())
        mesh = meshes[node["mesh"]]
        for prim in mesh.get("primitives", []):
            primitive_count += 1
            attrs = prim.get("attributes", {})
            if "POSITION" in attrs:
                pos_acc = accessors[attrs["POSITION"]]
                vertex_count += int(pos_acc.get("count", 0))
                pmin = pos_acc.get("min")
                pmax = pos_acc.get("max")
                if pmin and pmax and len(pmin) == 3 and len(pmax) == 3:
                    for cx in (pmin[0], pmax[0]):
                        for cy in (pmin[1], pmax[1]):
                            for cz in (pmin[2], pmax[2]):
                                wx, wy, wz = _mat4_transform_point(wm, (cx, cy, cz))
                                min_x = min(min_x, wx)
                                max_x = max(max_x, wx)
                                min_y = min(min_y, wy)
                                max_y = max(max_y, wy)
                                min_z = min(min_z, wz)
                                max_z = max(max_z, wz)
            if "indices" in prim:
                idx_acc = accessors[prim["indices"]]
                triangle_count += int(idx_acc.get("count", 0)) // 3

    if math.isinf(min_x):
        min_x = max_x = min_y = max_y = min_z = max_z = 0.0

    joint_names: list[str] = []
    for skin in skins:
        for j_idx in skin.get("joints", []):
            if 0 <= j_idx < len(nodes):
                joint_names.append(nodes[j_idx].get("name", f"node_{j_idx}"))

    animation_names = [anim.get("name", f"anim_{i}") for i, anim in enumerate(animations)]
    material_names = [mat.get("name", f"mat_{i}") for i, mat in enumerate(materials)]
    image_mime_types = [str(img.get("mimeType", "")) for img in images]
    extensions_used = list(gltf.get("extensionsUsed", []))
    extensions_required = list(gltf.get("extensionsRequired", []))

    webp_image_indices = {i for i, img in enumerate(images) if img.get("mimeType") == "image/webp"}
    webp_texture_errors: list[str] = []
    if webp_image_indices:
        if "EXT_texture_webp" not in extensions_used:
            webp_texture_errors.append("missing EXT_texture_webp in extensionsUsed")
        if "EXT_texture_webp" not in extensions_required:
            webp_texture_errors.append("missing EXT_texture_webp in extensionsRequired")

    for t_idx, tex in enumerate(gltf.get("textures", [])):
        if not isinstance(tex, dict):
            continue
        top_src = tex.get("source")
        exts = tex.get("extensions")
        has_webp_ext = isinstance(exts, dict) and "EXT_texture_webp" in exts
        if isinstance(top_src, int) and top_src in webp_image_indices:
            webp_texture_errors.append(
                f"texture[{t_idx}] sets top-level source={top_src} for WebP image"
            )
        if has_webp_ext:
            webp_ext_obj = exts.get("EXT_texture_webp")
            if not isinstance(webp_ext_obj, dict) or not isinstance(webp_ext_obj.get("source"), int):
                webp_texture_errors.append(
                    f"texture[{t_idx}] EXT_texture_webp missing integer source"
                )
            else:
                ext_src = webp_ext_obj["source"]
                if ext_src not in webp_image_indices:
                    webp_texture_errors.append(
                        f"texture[{t_idx}] EXT_texture_webp.source={ext_src} is not image/webp"
                    )

    return {
        "path": str(glb_path),
        "file_size_bytes": len(raw),
        "declared_length": total_length,
        "node_count": len(nodes),
        "mesh_count": len(meshes),
        "primitive_count": primitive_count,
        "vertex_count": vertex_count,
        "triangle_count": triangle_count,
        "skin_count": len(skins),
        "joint_names": joint_names,
        "animation_count": len(animations),
        "animation_names": animation_names,
        "material_count": len(materials),
        "material_names": material_names,
        "image_count": len(images),
        "image_mime_types": image_mime_types,
        "extensions_used": extensions_used,
        "extensions_required": extensions_required,
        "webp_texture_errors": webp_texture_errors,
        "bbox": {
            "minX": round(min_x, 5),
            "maxX": round(max_x, 5),
            "minY": round(min_y, 5),
            "maxY": round(max_y, 5),
            "minZ": round(min_z, 5),
            "maxZ": round(max_z, 5),
            "width": round(max_x - min_x, 5),
            "height": round(max_y - min_y, 5),
            "depth": round(max_z - min_z, 5),
        },
    }
