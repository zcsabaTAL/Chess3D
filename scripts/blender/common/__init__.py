"""Chess3D Headless Blender 5.3 Core Asset Pipeline (`scripts/blender/common`).

Safe to import from standalone Python 3.13 for pure-Python utilities such as
`inspect_glb_bytes` (Blender-dependent symbols are exported when running inside `bpy`).
"""

from __future__ import annotations

from .export_glb import inspect_glb_bytes
from .textures import TEXTURE_DIR, TEXTURE_FILES

try:
    import bpy as _bpy
except ImportError:
    _bpy = None

if _bpy is not None:
    from .export_glb import export_scene_to_glb, normalize_and_ground
    from .geometry import (
        add_auto_uv,
        apply_smooth_with_bevel,
        assign_material,
        bake_mesh_from_evaluated,
        create_box,
        create_chess_pedestal,
        create_helix_ribbon,
        create_lathed_mesh,
        create_octahedron,
        create_rose_blossom,
        create_sphere,
        create_sujtas_braids,
        create_tube_curve,
        join_objects,
        reset_scene,
        set_smooth,
    )
    from .materials import (
        MATERIAL_NAMES,
        build_all_materials,
        get_theme_materials,
        hex_to_linear_rgba,
        normalize_theme,
    )
    from .rig_anim import (
        BONE_NAMES,
        STANDARD_CLIPS,
        attach_meshes_to_bones,
        build_standard_animations,
        create_piece_armature,
        get_action_fcurves,
    )
    from .textures import ensure_textures, generate_all_textures

__all__ = [
    "TEXTURE_DIR",
    "TEXTURE_FILES",
    "inspect_glb_bytes",
    # Blender runtime exports
    "MATERIAL_NAMES",
    "BONE_NAMES",
    "STANDARD_CLIPS",
    "generate_all_textures",
    "ensure_textures",
    "build_all_materials",
    "get_theme_materials",
    "hex_to_linear_rgba",
    "normalize_theme",
    "reset_scene",
    "assign_material",
    "set_smooth",
    "bake_mesh_from_evaluated",
    "add_auto_uv",
    "apply_smooth_with_bevel",
    "join_objects",
    "create_lathed_mesh",
    "create_chess_pedestal",
    "create_helix_ribbon",
    "create_rose_blossom",
    "create_sujtas_braids",
    "create_tube_curve",
    "create_sphere",
    "create_octahedron",
    "create_box",
    "create_piece_armature",
    "attach_meshes_to_bones",
    "get_action_fcurves",
    "build_standard_animations",
    "normalize_and_ground",
    "export_scene_to_glb",
]
