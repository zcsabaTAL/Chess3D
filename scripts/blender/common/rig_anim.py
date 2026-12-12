"""Blender 5.3 Armature rigging, clean multi-material skinning, and 4 standard NLA animations.

Hierarchy (Z-up in Blender -> Y-up in glTF):
  root
   └─ base
       └─ torso
           ├─ head
           └─ weapon_arm
               └─ weapon

Uses Blender 5.3's channelbag API (`act.layers[0].strips[0].channelbag(slot).fcurves`)
and never calls deprecated/removed `action.fcurves` directly.
"""

from __future__ import annotations

import math
from typing import Mapping, Sequence

import bpy
from mathutils import Matrix, Vector

from .geometry import add_auto_uv, join_objects

BONE_NAMES = ("root", "base", "torso", "head", "weapon_arm", "weapon")
STANDARD_CLIPS = ("idle", "move", "attack", "shatter")


def create_piece_armature(
    name: str = "Armature",
    torso_top: float = 0.95,
    total_height: float = 1.45,
    arm_origin: tuple[float, float, float] = (0.24, -0.04, 0.78),
    weapon_pivot: tuple[float, float, float] = (0.36, -0.14, 0.74),
    weapon_tip: tuple[float, float, float] = (0.40, -0.28, 1.32),
    base_top: float = 0.25,
) -> bpy.types.Object:
    """Create the standardized 6-bone Chess3D armature in Z-up world space."""
    arm_data = bpy.data.armatures.new(name=f"{name}_Data")
    arm_obj = bpy.data.objects.new(name=name, object_data=arm_data)
    bpy.context.scene.collection.objects.link(arm_obj)

    bpy.ops.object.select_all(action="DESELECT")
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode="EDIT")

    eb = arm_data.edit_bones

    def _add_bone(
        bname: str,
        head: tuple[float, float, float],
        tail: tuple[float, float, float],
        parent: bpy.types.EditBone | None = None,
    ) -> bpy.types.EditBone:
        bone = eb.new(bname)
        bone.head = Vector(head)
        h_vec = Vector(head)
        t_vec = Vector(tail)
        if (t_vec - h_vec).length < 1e-4:
            t_vec = h_vec + Vector((0.0, 0.0, 0.12))
        bone.tail = t_vec
        if parent is not None:
            bone.parent = parent
            # Unconnected children inherit parent transforms cleanly while allowing
            # independent separation during `shatter`.
            bone.use_connect = False
        return bone

    # Keep bone heights strictly ascending and non-degenerate
    z_base = max(0.14, float(base_top))
    z_torso_top = max(z_base + 0.18, float(torso_top))
    z_total = max(z_torso_top + 0.18, float(total_height))

    b_root = _add_bone("root", (0.0, 0.0, 0.0), (0.0, 0.0, 0.12))
    b_base = _add_bone("base", (0.0, 0.0, 0.0), (0.0, 0.0, z_base), parent=b_root)
    b_torso = _add_bone("torso", (0.0, 0.0, z_base), (0.0, 0.0, z_torso_top), parent=b_base)
    _add_bone("head", (0.0, 0.0, z_torso_top), (0.0, 0.0, z_total), parent=b_torso)
    b_arm = _add_bone("weapon_arm", arm_origin, weapon_pivot, parent=b_torso)
    _add_bone("weapon", weapon_pivot, weapon_tip, parent=b_arm)

    bpy.ops.object.mode_set(mode="OBJECT")

    # Standardize XYZ Euler rotation mode on all pose bones for predictable animation curves
    for pb in arm_obj.pose.bones:
        pb.rotation_mode = "XYZ"

    return arm_obj


def attach_meshes_to_bones(
    armature_obj: bpy.types.Object,
    bone_mesh_map: Mapping[str, bpy.types.Object | Sequence[bpy.types.Object]],
    mesh_name: str = "PieceMesh",
) -> bpy.types.Object:
    """Assign 100% rigid bone weights per part, join preserving materials, and bind Armature."""
    if armature_obj is None or armature_obj.type != "ARMATURE":
        raise ValueError("attach_meshes_to_bones requires a valid Armature object.")

    valid_bones = set(armature_obj.data.bones.keys())
    all_parts: list[bpy.types.Object] = []

    for bone_name, item in bone_mesh_map.items():
        if bone_name not in valid_bones:
            raise ValueError(
                f"Bone {bone_name!r} not found in armature {armature_obj.name!r} "
                f"(available: {sorted(valid_bones)})"
            )
        if item is None:
            continue
        objs = [item] if isinstance(item, bpy.types.Object) else [o for o in item if o is not None]

        for obj in objs:
            if obj.type != "MESH":
                continue
            # Bake world transform into mesh vertices before skinning/joining
            if obj.matrix_world != Matrix.Identity(4):
                obj.data.transform(obj.matrix_world)
                obj.matrix_world = Matrix.Identity(4)
            if not obj.data.uv_layers:
                add_auto_uv(obj, mode="BOX", scale=1.5)

            # Clear any existing vertex groups and bind 100% of vertices to `bone_name`
            obj.vertex_groups.clear()
            vg = obj.vertex_groups.new(name=bone_name)
            vert_indices = list(range(len(obj.data.vertices)))
            if vert_indices:
                vg.add(vert_indices, 1.0, "REPLACE")
            all_parts.append(obj)

    if not all_parts:
        raise ValueError("attach_meshes_to_bones received no mesh objects to attach.")

    joined = join_objects(all_parts, name=mesh_name)

    # Parent skinned mesh cleanly to the Armature with identity inverse transform
    joined.parent = armature_obj
    joined.parent_type = "OBJECT"
    joined.matrix_parent_inverse = Matrix.Identity(4)

    # Remove any old Armature modifiers and add a clean one
    for mod in list(joined.modifiers):
        if mod.type == "ARMATURE":
            joined.modifiers.remove(mod)
    arm_mod = joined.modifiers.new(name="Armature", type="ARMATURE")
    arm_mod.object = armature_obj
    arm_mod.use_vertex_groups = True

    return joined


def get_action_fcurves(
    obj_or_action: bpy.types.Object | bpy.types.Action,
    slot: bpy.types.ActionSlot | None = None,
) -> list[bpy.types.FCurve]:
    """Return F-Curves using Blender 5.3's channelbag API (never crashes on Blender 5.x)."""
    act: bpy.types.Action | None
    resolved_slot = slot

    if isinstance(obj_or_action, bpy.types.Object):
        ad = obj_or_action.animation_data
        if ad is None or ad.action is None:
            return []
        act = ad.action
        if resolved_slot is None:
            resolved_slot = getattr(ad, "action_slot", None)
    else:
        act = obj_or_action

    if act is None:
        return []

    layers = getattr(act, "layers", None)
    if layers is not None and len(layers) > 0:
        fcurves: list[bpy.types.FCurve] = []
        for layer in layers:
            for strip in layer.strips:
                if resolved_slot is not None:
                    cb = strip.channelbag(resolved_slot)
                    if cb is not None:
                        fcurves.extend(list(cb.fcurves))
                else:
                    for s in getattr(act, "slots", []):
                        cb = strip.channelbag(s)
                        if cb is not None:
                            fcurves.extend(list(cb.fcurves))
        return fcurves

    # Legacy fallback only if an older Blender without layered actions is ever used
    legacy = getattr(act, "fcurves", None)
    return list(legacy) if legacy is not None else []


def _reset_pose(armature_obj: bpy.types.Object) -> None:
    for pb in armature_obj.pose.bones:
        pb.location = (0.0, 0.0, 0.0)
        pb.rotation_mode = "XYZ"
        pb.rotation_euler = (0.0, 0.0, 0.0)
        pb.scale = (1.0, 1.0, 1.0)


def _key_bone(
    armature_obj: bpy.types.Object,
    bone_name: str,
    frame: int,
    loc: tuple[float, float, float] | None = None,
    rot_deg: tuple[float, float, float] | None = None,
    scale: tuple[float, float, float] | None = None,
) -> None:
    pb = armature_obj.pose.bones[bone_name]
    if loc is not None:
        pb.location = loc
        pb.keyframe_insert(data_path="location", frame=frame)
    if rot_deg is not None:
        pb.rotation_euler = tuple(math.radians(a) for a in rot_deg)
        pb.keyframe_insert(data_path="rotation_euler", frame=frame)
    if scale is not None:
        pb.scale = scale
        pb.keyframe_insert(data_path="scale", frame=frame)


def _key_rest_all(armature_obj: bpy.types.Object, frame: int) -> None:
    for bname in BONE_NAMES:
        if bname in armature_obj.pose.bones:
            _key_bone(
                armature_obj,
                bname,
                frame,
                loc=(0.0, 0.0, 0.0),
                rot_deg=(0.0, 0.0, 0.0),
                scale=(1.0, 1.0, 1.0),
            )


def _begin_clip(armature_obj: bpy.types.Object, clip_name: str) -> bpy.types.Action:
    if armature_obj.animation_data is None:
        armature_obj.animation_data_create()
    ad = armature_obj.animation_data

    existing = bpy.data.actions.get(clip_name)
    if existing is not None:
        bpy.data.actions.remove(existing)

    act = bpy.data.actions.new(name=clip_name)
    ad.action = act
    # Ensure a Blender 5.3 ActionSlot is explicitly bound to this Armature object
    if hasattr(act, "slots") and len(act.slots) == 0:
        slot = act.slots.new(id_type="OBJECT", name=armature_obj.name)
        ad.action_slot = slot
    elif hasattr(act, "slots") and len(act.slots) > 0:
        ad.action_slot = act.slots[0]

    _reset_pose(armature_obj)
    return act


def _finalize_clip(
    armature_obj: bpy.types.Object,
    clip_name: str,
    end_frame: int,
    interpolation: str = "BEZIER",
) -> None:
    ad = armature_obj.animation_data
    act = ad.action
    slot = getattr(ad, "action_slot", None)

    for fc in get_action_fcurves(act, slot=slot):
        for kp in fc.keyframe_points:
            kp.interpolation = interpolation
            if interpolation == "BEZIER":
                kp.handle_left_type = "AUTO_CLAMPED"
                kp.handle_right_type = "AUTO_CLAMPED"
        fc.update()

    track = ad.nla_tracks.new()
    track.name = clip_name
    strip = track.strips.new(name=clip_name, start=1, action=act)
    strip.action_frame_start = 1
    strip.action_frame_end = end_frame
    strip.frame_start = 1
    strip.frame_end = end_frame
    if slot is not None and hasattr(strip, "action_slot"):
        strip.action_slot = slot

    ad.action = None
    _reset_pose(armature_obj)


def build_standard_animations(
    armature_obj: bpy.types.Object,
    fps: int = 24,
) -> list[str]:
    """Build and push all 4 standard NLA animation clips (`idle`, `move`, `attack`, `shatter`)."""
    bpy.context.scene.render.fps = fps
    bpy.ops.object.select_all(action="DESELECT")
    armature_obj.select_set(True)
    bpy.context.view_layer.objects.active = armature_obj

    # Remove any stale NLA tracks on this armature
    if armature_obj.animation_data is not None:
        for tr in list(armature_obj.animation_data.nla_tracks):
            armature_obj.animation_data.nla_tracks.remove(tr)
        armature_obj.animation_data.action = None

    # ------------------------------------------------------------------
    # 1. IDLE (frames 1..48 @ 24fps = 2.0s): majestic breathing & poise
    # ------------------------------------------------------------------
    _begin_clip(armature_obj, "idle")
    _key_rest_all(armature_obj, 1)

    _key_bone(armature_obj, "torso", 12, loc=(0.0, 0.0, 0.012), rot_deg=(1.8, 0.0, 2.2))
    _key_bone(armature_obj, "head", 12, loc=(0.0, 0.0, 0.008), rot_deg=(-1.5, 1.5, -3.0))
    _key_bone(armature_obj, "weapon_arm", 12, rot_deg=(2.5, -2.0, 1.5))
    _key_bone(armature_obj, "weapon", 12, rot_deg=(3.0, 0.0, -2.0))

    _key_bone(armature_obj, "torso", 24, loc=(0.0, 0.0, 0.020), rot_deg=(-1.2, 0.0, 0.0))
    _key_bone(armature_obj, "head", 24, loc=(0.0, 0.0, 0.014), rot_deg=(2.0, 0.0, 2.5))
    _key_bone(armature_obj, "weapon_arm", 24, rot_deg=(-2.0, 2.5, -1.5))
    _key_bone(armature_obj, "weapon", 24, rot_deg=(-3.5, 0.0, 2.5))

    _key_bone(armature_obj, "torso", 36, loc=(0.0, 0.0, 0.010), rot_deg=(1.4, 0.0, -2.2))
    _key_bone(armature_obj, "head", 36, loc=(0.0, 0.0, 0.006), rot_deg=(-1.2, -1.5, 3.0))
    _key_bone(armature_obj, "weapon_arm", 36, rot_deg=(1.8, -1.5, 1.0))
    _key_bone(armature_obj, "weapon", 36, rot_deg=(2.0, 0.0, -1.5))

    _key_rest_all(armature_obj, 48)
    _finalize_clip(armature_obj, "idle", end_frame=48)

    # ------------------------------------------------------------------
    # 2. MOVE (frames 1..24 @ 24fps = 1.0s): forward lean + stride bounce
    # ------------------------------------------------------------------
    _begin_clip(armature_obj, "move")
    _key_rest_all(armature_obj, 1)
    # Forward lean at start/end of stride cycle for energetic loop
    _key_bone(armature_obj, "torso", 1, loc=(0.0, -0.02, 0.0), rot_deg=(11.0, 0.0, 0.0))
    _key_bone(armature_obj, "head", 1, rot_deg=(-8.0, 0.0, 0.0))
    _key_bone(armature_obj, "weapon_arm", 1, rot_deg=(12.0, -6.0, 0.0))

    # First stride peak (lift + sway right)
    _key_bone(armature_obj, "base", 7, loc=(0.0, -0.02, 0.065), rot_deg=(4.0, 0.0, -3.5))
    _key_bone(armature_obj, "torso", 7, loc=(0.0, -0.03, 0.015), rot_deg=(15.0, 3.5, 5.0))
    _key_bone(armature_obj, "head", 7, rot_deg=(-11.0, -2.0, -4.0))
    _key_bone(armature_obj, "weapon_arm", 7, rot_deg=(22.0, -10.0, 6.0))
    _key_bone(armature_obj, "weapon", 7, rot_deg=(10.0, 0.0, -5.0))

    # Mid contact dip
    _key_bone(armature_obj, "base", 13, loc=(0.0, 0.0, 0.008), rot_deg=(0.0, 0.0, 0.0))
    _key_bone(armature_obj, "torso", 13, loc=(0.0, -0.02, -0.005), rot_deg=(10.0, 0.0, 0.0))
    _key_bone(armature_obj, "head", 13, rot_deg=(-7.0, 0.0, 0.0))
    _key_bone(armature_obj, "weapon_arm", 13, rot_deg=(8.0, -4.0, -3.0))
    _key_bone(armature_obj, "weapon", 13, rot_deg=(4.0, 0.0, 2.0))

    # Second stride peak (lift + sway left)
    _key_bone(armature_obj, "base", 19, loc=(0.0, -0.02, 0.065), rot_deg=(4.0, 0.0, 3.5))
    _key_bone(armature_obj, "torso", 19, loc=(0.0, -0.03, 0.015), rot_deg=(15.0, -3.5, -5.0))
    _key_bone(armature_obj, "head", 19, rot_deg=(-11.0, 2.0, 4.0))
    _key_bone(armature_obj, "weapon_arm", 19, rot_deg=(20.0, -8.0, -6.0))
    _key_bone(armature_obj, "weapon", 19, rot_deg=(12.0, 0.0, 5.0))

    _key_rest_all(armature_obj, 24)
    _key_bone(armature_obj, "torso", 24, loc=(0.0, -0.02, 0.0), rot_deg=(11.0, 0.0, 0.0))
    _key_bone(armature_obj, "head", 24, rot_deg=(-8.0, 0.0, 0.0))
    _key_bone(armature_obj, "weapon_arm", 24, rot_deg=(12.0, -6.0, 0.0))
    _finalize_clip(armature_obj, "move", end_frame=24)

    # ------------------------------------------------------------------
    # 3. ATTACK (frames 1..30 @ 24fps = 1.25s): wind-up -> strike -> recovery
    # ------------------------------------------------------------------
    _begin_clip(armature_obj, "attack")
    _key_rest_all(armature_obj, 1)

    # Anticipation wind-up (frame 9)
    _key_bone(armature_obj, "base", 9, loc=(0.0, 0.04, 0.0), rot_deg=(-3.0, 0.0, -14.0))
    _key_bone(armature_obj, "torso", 9, loc=(0.0, 0.03, 0.02), rot_deg=(-16.0, -6.0, -24.0))
    _key_bone(armature_obj, "head", 9, rot_deg=(8.0, 4.0, 18.0))
    _key_bone(armature_obj, "weapon_arm", 9, loc=(0.04, 0.06, 0.08), rot_deg=(-52.0, -18.0, -28.0))
    _key_bone(armature_obj, "weapon", 9, rot_deg=(-38.0, -10.0, -12.0))

    # Decisive strike lunge impact (frame 15)
    _key_bone(armature_obj, "base", 15, loc=(0.0, -0.14, 0.03), rot_deg=(6.0, 0.0, 12.0))
    _key_bone(armature_obj, "torso", 15, loc=(0.0, -0.08, -0.02), rot_deg=(28.0, 8.0, 26.0))
    _key_bone(armature_obj, "head", 15, rot_deg=(-16.0, -4.0, -14.0))
    _key_bone(armature_obj, "weapon_arm", 15, loc=(-0.05, -0.12, -0.05), rot_deg=(68.0, 16.0, 32.0))
    _key_bone(armature_obj, "weapon", 15, rot_deg=(58.0, 12.0, 18.0))

    # Follow-through hold (frame 20)
    _key_bone(armature_obj, "base", 20, loc=(0.0, -0.11, 0.0), rot_deg=(4.0, 0.0, 10.0))
    _key_bone(armature_obj, "torso", 20, loc=(0.0, -0.05, -0.01), rot_deg=(20.0, 5.0, 18.0))
    _key_bone(armature_obj, "head", 20, rot_deg=(-10.0, -2.0, -10.0))
    _key_bone(armature_obj, "weapon_arm", 20, loc=(-0.03, -0.08, -0.03), rot_deg=(54.0, 12.0, 24.0))
    _key_bone(armature_obj, "weapon", 20, rot_deg=(44.0, 8.0, 14.0))

    # Clean recovery (frame 30)
    _key_rest_all(armature_obj, 30)
    _finalize_clip(armature_obj, "attack", end_frame=30)

    # ------------------------------------------------------------------
    # 4. SHATTER (frames 1..30 @ 24fps = 1.25s): recoil -> dramatic burst collapse
    # ------------------------------------------------------------------
    _begin_clip(armature_obj, "shatter")
    _key_rest_all(armature_obj, 1)

    # Violent impact hit-stop / recoil (frame 5)
    _key_bone(armature_obj, "base", 5, loc=(0.0, 0.04, 0.03), rot_deg=(-8.0, 5.0, 0.0))
    _key_bone(armature_obj, "torso", 5, loc=(0.0, 0.08, 0.06), rot_deg=(-22.0, -12.0, 10.0))
    _key_bone(armature_obj, "head", 5, loc=(0.0, 0.10, 0.14), rot_deg=(-35.0, 18.0, -20.0))
    _key_bone(armature_obj, "weapon_arm", 5, loc=(0.12, 0.08, 0.12), rot_deg=(-30.0, -25.0, -35.0))
    _key_bone(armature_obj, "weapon", 5, loc=(0.14, 0.06, 0.18), rot_deg=(28.0, -40.0, 35.0))

    # Mid-air explosion / scatter (frame 14)
    _key_bone(armature_obj, "base", 14, loc=(-0.05, 0.08, 0.04), rot_deg=(-18.0, 14.0, -15.0))
    _key_bone(armature_obj, "torso", 14, loc=(-0.18, 0.24, -0.14), rot_deg=(-58.0, -36.0, 28.0))
    _key_bone(armature_obj, "head", 14, loc=(0.24, 0.36, 0.16), rot_deg=(-110.0, 58.0, -72.0))
    _key_bone(armature_obj, "weapon_arm", 14, loc=(0.32, -0.16, -0.06), rot_deg=(48.0, -68.0, -82.0))
    _key_bone(armature_obj, "weapon", 14, loc=(0.46, -0.28, -0.18), rot_deg=(118.0, -95.0, 92.0))

    # Ground collapse / shattered fragments settled (frame 24 -> 30)
    for f in (24, 30):
        _key_bone(armature_obj, "base", f, loc=(-0.08, 0.12, -0.02), rot_deg=(-24.0, 18.0, -22.0))
        _key_bone(armature_obj, "torso", f, loc=(-0.26, 0.34, -0.34), rot_deg=(-84.0, -46.0, 38.0))
        _key_bone(armature_obj, "head", f, loc=(0.34, 0.52, -0.68), rot_deg=(-155.0, 82.0, -110.0))
        _key_bone(armature_obj, "weapon_arm", f, loc=(0.42, -0.26, -0.44), rot_deg=(88.0, -82.0, -108.0))
        _key_bone(armature_obj, "weapon", f, loc=(0.64, -0.42, -0.58), rot_deg=(162.0, -118.0, 130.0))

    _finalize_clip(armature_obj, "shatter", end_frame=30)

    # Set default scene range to idle duration
    bpy.context.scene.frame_start = 1
    bpy.context.scene.frame_end = 48
    bpy.context.scene.frame_set(1)

    return list(STANDARD_CLIPS)
