"""Headless Blender 5.3 Cycles CPU Critic Render Sheet Generator for Chess3D.

Imports all 12 exported GLBs into a clean dark reflective studio stage and renders:
  1. `scratch/phase1_critic.png` (1920x1080): Full 12-piece lineup (staggered 2 rows x 6 cols,
     White Human in front row + Black Symbiote staggered cleanly in back row windows).
  2. `scratch/phase1_critic_closeup.png` (1920x1080): Tight hero close-up of the 4 royal pairs
     (Knight, Bishop, Queen, King) standing side-by-side in White/Black pairs.

Run:
  /Applications/Blender.app/Contents/MacOS/Blender --background \
    --python-exit-code 1 --python scripts/blender/render_critic_sheet.py
"""

from __future__ import annotations

import math
from pathlib import Path
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from scripts.blender.common import reset_scene

MODELS_DIR = REPO_ROOT / "assets" / "models"
SCRATCH_DIR = REPO_ROOT / "scratch"
PIECE_ORDER = ("pawn", "rook", "knight", "bishop", "queen", "king")


def _configure_cycles_cpu(samples: int = 16, width: int = 1920, height: int = 1080) -> None:
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = True
    scene.cycles.adaptive_threshold = 0.04
    if hasattr(scene.cycles, "use_denoising"):
        scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 3
    scene.cycles.transmission_bounces = 2

    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100

    # Blender 5.3 mandatory order: media_type before file_format
    scene.render.image_settings.media_type = "IMAGE"
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGB"

    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except TypeError:
        pass
    scene.view_settings.exposure = 0.15


def _setup_studio_stage() -> None:
    scene = bpy.context.scene

    # Dark moody charcoal-slate world backdrop
    if scene.world is None:
        scene.world = bpy.data.worlds.new("StudioWorld")
    world = scene.world
    bg = world.node_tree.nodes.get("Background")
    if bg is not None:
        bg.inputs["Color"].default_value = (0.014, 0.020, 0.030, 1.0)
        bg.inputs["Strength"].default_value = 0.75

    # Glossy dark obsidian studio floor at Z = 0.0 with subtle reflection
    bm = bmesh.new()
    bmesh.ops.create_grid(
        bm,
        x_segments=4,
        y_segments=4,
        size=16.0,
        matrix=Matrix.Translation((0.0, 1.0, 0.0)),
    )
    floor_mesh = bpy.data.meshes.new("StudioFloor_Mesh")
    bm.to_mesh(floor_mesh)
    bm.free()
    floor = bpy.data.objects.new("StudioFloor", floor_mesh)
    scene.collection.objects.link(floor)

    floor_mat = bpy.data.materials.new("Mat_StudioFloor")
    bsdf = floor_mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (0.018, 0.022, 0.030, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.08
    bsdf.inputs["Roughness"].default_value = 0.24
    floor.data.materials.append(floor_mat)

    # Studio 3-point Area lighting (Key + Fill + Cool Rim + Overhead Softbox)
    def _add_area_light(
        name: str,
        loc: tuple[float, float, float],
        target: tuple[float, float, float],
        energy: float,
        size: float,
        color: tuple[float, float, float],
    ) -> bpy.types.Object:
        ldata = bpy.data.lights.new(name=f"{name}_Data", type="AREA")
        ldata.energy = energy
        ldata.size = size
        ldata.color = color
        lobj = bpy.data.objects.new(name, ldata)
        scene.collection.objects.link(lobj)
        lobj.location = Vector(loc)
        direction = Vector(target) - Vector(loc)
        lobj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
        return lobj

    _add_area_light("KeyLight", (-5.2, -6.8, 5.4), (0.0, 0.2, 1.0), energy=650.0, size=4.2, color=(1.0, 0.95, 0.88))
    _add_area_light("FillLight", (5.6, -5.8, 3.2), (0.0, 0.2, 1.0), energy=320.0, size=4.8, color=(0.82, 0.92, 1.0))
    _add_area_light("RimLightBack", (0.8, 6.2, 4.2), (0.0, 0.0, 1.1), energy=520.0, size=6.0, color=(0.74, 0.95, 1.0))
    _add_area_light("TopSoftbox", (0.0, -0.5, 6.8), (0.0, 0.3, 0.8), energy=260.0, size=6.5, color=(0.95, 0.96, 1.0))


def _import_glb_at(
    glb_path: Path,
    location: tuple[float, float, float],
    rot_z_deg: float = 0.0,
) -> bpy.types.Object:
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(glb_path))
    added = [o for o in bpy.data.objects if o not in before]
    roots = [o for o in added if o.parent is None]

    # Put imported piece under a clean container empty so transforms stay spotless
    holder = bpy.data.objects.new(f"Holder_{glb_path.stem}", None)
    bpy.context.scene.collection.objects.link(holder)
    for r in roots:
        r.parent = holder

    # Ensure rest pose (frame 1 of idle or rest pose)
    for o in added:
        if o.type == "ARMATURE":
            if o.animation_data is not None:
                o.animation_data.action = None
                for tr in list(o.animation_data.nla_tracks):
                    tr.mute = True
            for pb in o.pose.bones:
                pb.location = (0.0, 0.0, 0.0)
                pb.rotation_euler = (0.0, 0.0, 0.0)
                pb.scale = (1.0, 1.0, 1.0)

    holder.location = Vector(location)
    holder.rotation_euler = Euler((0.0, 0.0, math.radians(rot_z_deg)), "XYZ")
    return holder


def _create_tracked_camera(
    name: str,
    location: tuple[float, float, float],
    target: tuple[float, float, float],
    lens_mm: float = 52.0,
) -> bpy.types.Object:
    scene = bpy.context.scene
    tgt = bpy.data.objects.new(f"{name}_Target", None)
    scene.collection.objects.link(tgt)
    tgt.location = Vector(target)

    cam_data = bpy.data.cameras.new(f"{name}_Data")
    cam_data.lens = lens_mm
    cam_data.clip_start = 0.05
    cam_data.clip_end = 100.0
    cam_obj = bpy.data.objects.new(name, cam_data)
    scene.collection.objects.link(cam_obj)
    cam_obj.location = Vector(location)

    con = cam_obj.constraints.new(type="TRACK_TO")
    con.target = tgt
    con.track_axis = "TRACK_NEGATIVE_Z"
    con.up_axis = "UP_Y"

    scene.camera = cam_obj
    return cam_obj


def render_full_lineup() -> Path:
    """Render all 12 pieces in a zero-occlusion staggered 2-row x 6-column lineup."""
    reset_scene()
    _configure_cycles_cpu(samples=16, width=1920, height=1080)
    _setup_studio_stage()

    spacing_x = 1.56
    # Perspective-compensated stagger: back row (Y=+1.02) is 1.17x further from camera than
    # front row (Y=-0.82), so scaling back-row X by 1.17 places EVERY back piece dead-center in
    # the unobstructed visual window between two front pieces!
    for idx, piece_type in enumerate(PIECE_ORDER):
        x_white = (idx - 2.5) * spacing_x - 0.39
        x_black = (x_white + 0.78) * 1.17
        # Slight 3/4 turn on Knight so its sculpted horse profile reads unmistakably!
        yaw = -24.0 if piece_type == "knight" else -10.0

        _import_glb_at(MODELS_DIR / f"white_{piece_type}.glb", (x_white, -0.82, 0.0), rot_z_deg=yaw)
        _import_glb_at(MODELS_DIR / f"black_{piece_type}.glb", (x_black, 1.02, 0.0), rot_z_deg=-yaw if piece_type == "knight" else -10.0)

    _create_tracked_camera(
        "CriticCamFull",
        location=(0.0, -12.4, 2.95),
        target=(0.15, 0.15, 0.96),
        lens_mm=34.0,
    )

    SCRATCH_DIR.mkdir(parents=True, exist_ok=True)
    out_path = SCRATCH_DIR / "phase1_critic.png"
    bpy.context.scene.render.filepath = str(out_path)
    bpy.ops.render.render(write_still=True)
    print(f"[Chess3D] Rendered full critic sheet -> {out_path}")
    return out_path


def render_royal_closeup() -> Path:
    """Render tight hero close-up of the 4 royal pairs (Knight, Bishop, Queen, King)."""
    reset_scene()
    _configure_cycles_cpu(samples=18, width=1920, height=1080)
    _setup_studio_stage()

    # Arrange 4 White/Black royal pairs side-by-side in a sweeping hero arc (single unobstructed row!)
    royal_pieces = ("knight", "bishop", "queen", "king")
    pair_x_centers = (-3.05, -1.05, 0.95, 3.05)

    for ptype, cx in zip(royal_pieces, pair_x_centers):
        # White on left of pair, Black on right of pair
        y_arc = 0.06 * (cx * cx)  # subtle gallery arc
        yaw_w = -32.0 if ptype == "knight" else -12.0
        yaw_b = 32.0 if ptype == "knight" else 12.0
        _import_glb_at(MODELS_DIR / f"white_{ptype}.glb", (cx - 0.43, y_arc, 0.0), rot_z_deg=yaw_w)
        _import_glb_at(MODELS_DIR / f"black_{ptype}.glb", (cx + 0.43, y_arc, 0.0), rot_z_deg=yaw_b)

    _create_tracked_camera(
        "CriticCamCloseup",
        location=(0.0, -9.8, 1.95),
        target=(0.0, 0.15, 1.02),
        lens_mm=40.0,
    )

    SCRATCH_DIR.mkdir(parents=True, exist_ok=True)
    out_path = SCRATCH_DIR / "phase1_critic_closeup.png"
    bpy.context.scene.render.filepath = str(out_path)
    bpy.ops.render.render(write_still=True)
    print(f"[Chess3D] Rendered royal closeup critic sheet -> {out_path}")
    return out_path


if __name__ == "__main__":
    render_full_lineup()
    render_royal_closeup()
