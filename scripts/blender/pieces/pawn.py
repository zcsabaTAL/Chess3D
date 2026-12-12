"""Chess3D Pawn generator — White (Human Artisanal) & Black (Human×AI Symbiote).

Concept reference: `assets/concepts/01_pawn.png`
Target height: ~1.15 Y-up units.
"""

from __future__ import annotations

import math
from typing import Any

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

from ..common import (
    add_auto_uv,
    assign_material,
    attach_meshes_to_bones,
    bake_mesh_from_evaluated,
    build_standard_animations,
    create_chess_pedestal,
    create_lathed_mesh,
    create_piece_armature,
    create_rose_blossom,
    create_sphere,
    create_sujtas_braids,
    create_tube_curve,
    get_theme_materials,
    join_objects,
    normalize_theme,
    reset_scene,
    set_smooth,
)
from . import (
    PIECE_METADATA,
    THEME_LABELS,
    create_clean_wireframe_rose,
    create_floating_motes,
    create_lofted_mesh,
    create_profile_ring,
    create_sculpted_arm,
    link_object,
    scale_and_ground_centered,
    split_half_wireframe,
)


def _build_dolmany_torso(
    prefix: str,
    canon: str,
    mats: dict[str, bpy.types.Material],
) -> tuple[list[bpy.types.Object], Any]:
    """Build stout Hungarian sujtásos dolmány coat with standing collar & braided trim."""
    # (z, rx, ry, split_depth)
    profile_specs = [
        (0.215, 0.210, 0.190, 0.018),  # coat hem resting on pedestal
        (0.255, 0.216, 0.196, 0.016),
        (0.320, 0.205, 0.186, 0.012),
        (0.395, 0.192, 0.175, 0.005),  # tailored waist
        (0.475, 0.206, 0.185, 0.002),  # lower chest
        (0.560, 0.222, 0.194, 0.000),  # broad upper chest
        (0.625, 0.206, 0.176, 0.000),  # shoulder slope
        (0.665, 0.135, 0.125, 0.000),  # collar base
        (0.678, 0.106, 0.102, 0.000),  # standing collar lower
        (0.735, 0.104, 0.100, 0.000),  # standing collar upper rim
        (0.742, 0.082, 0.080, 0.000),  # collar inner lip
    ]

    sections = []
    for z, rx, ry, split_d in profile_specs:
        def _mod(theta: float, _sd: float = split_d) -> tuple[float, float, float]:
            front = max(0.0, -math.sin(theta))
            crease = -_sd * (front ** 14.0) if _sd > 0.0 else 0.0
            # Subtle chest fullness on front
            chest_full = 0.025 * (front ** 2.0)
            return (1.0 + chest_full + crease / max(ry, 0.05), 0.0, 0.0)

        sections.append(create_profile_ring((0.0, 0.0, z), rx, ry, segments=28, mod_fn=_mod))

    coat = create_lofted_mesh(
        f"{prefix}_Coat",
        sections,
        material=mats["core"],
        smooth=True,
        uv_scale=1.8,
    )

    def _front_r(z_val: float) -> float:
        # Interpolate exact front (-Y) surface radius for sujtás braids
        for i in range(len(profile_specs) - 1):
            z0, _, ry0, _ = profile_specs[i]
            z1, _, ry1, _ = profile_specs[i + 1]
            if z0 <= z_val <= z1:
                t = (z_val - z0) / max(z1 - z0, 1e-5)
                return (ry0 * (1.0 - t) + ry1 * t) * 1.028
        return 0.185

    parts: list[bpy.types.Object] = [coat]

    # Raised Hungarian sujtás chest braids (gold for Human, glowing cyan circuits for Symbiote)
    braid_mat = mats["accent"] if canon == "white" else mats["glow"]
    braids = create_sujtas_braids(
        f"{prefix}_SujtasBraids",
        torso_radius_fn=_front_r,
        z_start=0.335,
        z_end=0.618,
        rows=5,
        symbiote=(canon == "black"),
        material=braid_mat,
        arc_span=1.32,
        tube_radius=0.0062,
    )
    parts.append(braids)

    # Standing collar trim ring + coat lower hem accent trim
    trim_mat = mats["accent"] if canon == "white" else mats["steel"]
    collar_ring = create_lathed_mesh(
        f"{prefix}_CollarTrim",
        [
            (0.105, 0.722),
            (0.112, 0.728),
            (0.112, 0.739),
            (0.104, 0.743),
        ],
        segments=28,
        smooth=True,
        material=mats["glow"] if canon == "black" else trim_mat,
        cap_bottom=False,
        cap_top=False,
    )
    parts.append(collar_ring)

    # Subtle front coat split gold/steel edge piping
    for side in (-1.0, 1.0):
        piping = create_tube_curve(
            f"{prefix}_HemPiping_{'L' if side < 0 else 'R'}",
            [
                (side * 0.012, -0.194, 0.36),
                (side * 0.016, -0.200, 0.29),
                (side * 0.032, -0.196, 0.228),
            ],
            radius=0.0055,
            bevel_res=2,
            material=trim_mat,
            radius_profile=[0.8, 1.0, 0.9],
        )
        parts.append(piping)

    return parts, _front_r


def _build_closed_rosebud_head(
    prefix: str,
    canon: str,
    mats: dict[str, bpy.types.Material],
) -> list[bpy.types.Object]:
    """Build sculpted closed rosebud helmet (solid ivory/gold for White, half-wireframe for Black)."""
    base_z = 0.725
    parts: list[bpy.types.Object] = []

    # Build a plump cupped tulip-rosebud base core + tightly hugging overlapping outer petals
    bm = bmesh.new()

    # Inner tight rosebud calyx/core
    bud_specs = [
        (0.000, 0.068, 0.066),
        (0.040, 0.118, 0.114),
        (0.115, 0.150, 0.146),
        (0.200, 0.142, 0.138),
        (0.268, 0.108, 0.106),
        (0.300, 0.056, 0.056),
    ]
    seg = 20 if canon == "black" else 28
    rings = []
    for dz, rx, ry in bud_specs:
        r_verts = []
        for s in range(seg):
            th = (2.0 * math.pi * s) / seg
            # Subtle 5-lobe rosebud petal fluting
            lobe = 1.0 + 0.045 * math.cos(5.0 * th) * math.sin(math.pi * min(1.0, dz / 0.30))
            r_verts.append(bm.verts.new((rx * lobe * math.cos(th), ry * lobe * math.sin(th), base_z + dz)))
        rings.append(r_verts)
    for i in range(len(rings) - 1):
        for s in range(seg):
            sn = (s + 1) % seg
            bm.faces.new((rings[i][s], rings[i][sn], rings[i + 1][sn], rings[i + 1][s]))
    c_bot = bm.verts.new((0.0, 0.0, base_z))
    c_top = bm.verts.new((0.0, 0.0, base_z + 0.305))
    for s in range(seg):
        sn = (s + 1) % seg
        bm.faces.new((c_bot, rings[0][sn], rings[0][s]))
        bm.faces.new((c_top, rings[-1][s], rings[-1][sn]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    core_mesh = bpy.data.meshes.new(f"{prefix}_RosebudCore_Mesh")
    bm.to_mesh(core_mesh)
    bm.free()
    bud_core = bpy.data.objects.new(f"{prefix}_RosebudCore", core_mesh)
    link_object(bud_core)
    add_auto_uv(bud_core, mode="CYLINDRICAL", scale=1.8)
    set_smooth(bud_core, True)

    # Outer overlapping cupped rosebud petals hugging tightly around the plump tulip bud
    outer_petals = create_clean_wireframe_rose(
        f"{prefix}_RosebudPetals",
        center=(0.0, 0.0, base_z + 0.045),
        radius=0.155,
        layers=2,
        petals_per_layer=5,
        open_factor=0.04,
        wireframe=False,
        material=mats["core"],
    )

    if canon == "white":
        assign_material(bud_core, mats["core"])
        assign_material(outer_petals, mats["core"])
        # Inner sculpted golden rose crown peeking from top of the bud
        inner_gold = create_clean_wireframe_rose(
            f"{prefix}_RosebudCrownGold",
            center=(0.0, 0.0, base_z + 0.165),
            radius=0.095,
            layers=2,
            petals_per_layer=5,
            open_factor=0.20,
            wireframe=False,
            material=mats["accent"],
        )
        parts.extend([bud_core, outer_petals, inner_gold])
    else:
        # Symbiote: Left half (-X) solid obsidian, Right half (+X) glowing cyan 3D wireframe lattice!
        combined_bud = join_objects([bud_core, outer_petals], f"{prefix}_RosebudFull")
        solid_half, wire_half = split_half_wireframe(
            combined_bud,
            plane_x=0.0,
            wire_on_positive_x=True,
            wire_thickness=0.0046,
            solid_mat=mats["core"],
            wire_mat=mats["glow"],
            triangulate_wire=False,
        )
        # Additional outer flaring cyan wireframe petal layer on +X for dramatic concept silhouette
        wire_flare = create_clean_wireframe_rose(
            f"{prefix}_RosebudWireFlare",
            center=(0.048, -0.01, base_z + 0.105),
            radius=0.140,
            layers=2,
            petals_per_layer=4,
            open_factor=0.30,
            wire_thickness=0.0042,
            material=mats["wire"],
            orientation=(0.0, 0.30, -0.35),
            wireframe=True,
        )
        # Floating cyan data-shard motes dispersing off the wireframe crown
        motes = create_floating_motes(
            f"{prefix}_HeadMotes",
            [
                (0.22, -0.03, base_z + 0.34, 0.013),
                (0.26, 0.04, base_z + 0.27, 0.011),
                (0.19, -0.09, base_z + 0.39, 0.010),
                (0.30, -0.02, base_z + 0.20, 0.009),
                (0.14, 0.06, base_z + 0.41, 0.011),
                (0.28, 0.08, base_z + 0.33, 0.008),
                (0.24, -0.08, base_z + 0.15, 0.009),
                (0.17, 0.02, base_z + 0.36, 0.012),
                (0.33, 0.01, base_z + 0.28, 0.008),
                (0.11, -0.05, base_z + 0.42, 0.009),
            ],
            material=mats["glow"],
        )
        parts.extend([solid_half, wire_half, wire_flare, motes])

    return parts


def _build_quill_spear(
    prefix: str,
    mats: dict[str, bpy.types.Material],
    grip_pt: tuple[float, float, float],
) -> list[bpy.types.Object]:
    """Build ornate golden feather-quill spear for White (Human) Pawn."""
    gx, gy, gz = grip_pt
    parts: list[bpy.types.Object] = []

    # Subtle outward-leaning quill axis from lower nib up to feather tip
    shaft_pts = [
        (gx - 0.045, gy + 0.010, 0.245),  # bottom pointed nib
        (gx - 0.022, gy + 0.005, 0.360),
        (gx, gy, gz),                     # grip center
        (gx + 0.025, gy - 0.006, 0.680),  # start of feather vane
        (gx + 0.058, gy - 0.014, 0.900),
        (gx + 0.092, gy - 0.022, 1.145),  # feather tip
    ]
    shaft = create_tube_curve(
        f"{prefix}_QuillShaft",
        shaft_pts,
        radius=0.014,
        bevel_res=4,
        material=mats["accent"],
        radius_profile=[0.18, 0.72, 0.95, 0.82, 0.55, 0.14],
        resolution_u=6,
    )
    parts.append(shaft)

    # Ornamental grip collar rings above & below hand
    for idx, z_off in enumerate((-0.055, 0.060)):
        ring = create_sphere(
            f"{prefix}_QuillCollar_{idx}",
            center=(gx + z_off * 0.12, gy - z_off * 0.03, gz + z_off),
            radius=0.021,
            scale=(1.0, 1.0, 0.62),
            u_segments=14,
            v_segments=8,
            material=mats["accent"],
        )
        parts.append(ring)

    # Sculpted curved 3D feather vane (overlapping beveled vane lobes along the upper shaft)
    vane_sections = []
    steps = 16
    for i in range(steps + 1):
        t = i / steps
        # Interpolate along upper shaft (z = 0.65 .. 1.145)
        cx = gx + 0.022 + 0.070 * t + 0.008 * math.sin(math.pi * t)
        cy = gy - 0.005 - 0.017 * t
        cz = 0.650 + 0.495 * t
        # Feather vane silhouette with subtle organic barb notches
        base_w = 0.068 * (math.sin(math.pi * (t ** 0.78)) ** 0.85)
        notch = 1.0 - 0.14 * (math.sin(t * 7.0 * math.pi) ** 8)
        w_outer = base_w * 1.12 * notch
        w_inner = base_w * 0.78 * notch
        thick = 0.0085 * (1.0 - 0.55 * t) + 0.002
        # Build thin diamond-beveled cross-section oriented broadly toward -Y camera
        ring = [
            (cx + w_outer, cy + 0.006 * t, cz - 0.008 * base_w),
            (cx + 0.006, cy - thick, cz),
            (cx - w_inner, cy + 0.008 * t, cz + 0.006 * base_w),
            (cx - 0.006, cy + thick, cz),
            (cx + w_outer * 0.45, cy + thick * 0.7, cz),
            (cx + w_outer * 0.45, cy - thick * 0.7, cz),
        ]
        # Clean ordered 6-point convex cross-section around perimeter
        ring_ordered = [
            (cx + w_outer, cy + 0.005, cz - 0.005),
            (cx + w_outer * 0.40, cy - thick * 0.8, cz),
            (cx - w_inner * 0.35, cy - thick * 0.9, cz),
            (cx - w_inner, cy + 0.006, cz + 0.004),
            (cx - w_inner * 0.35, cy + thick * 0.9, cz),
            (cx + w_outer * 0.40, cy + thick * 0.8, cz),
        ]
        vane_sections.append(ring_ordered)

    vane = create_lofted_mesh(
        f"{prefix}_QuillVane",
        vane_sections,
        material=mats["accent"],
        smooth=True,
        uv_scale=2.2,
    )
    parts.append(vane)
    return parts


def _build_light_stylus_spear(
    prefix: str,
    mats: dict[str, bpy.types.Material],
    grip_pt: tuple[float, float, float],
) -> list[bpy.types.Object]:
    """Build sleek dark-steel & glowing-cyan light-stylus spear for Black (Symbiote) Pawn."""
    gx, gy, gz = grip_pt
    parts: list[bpy.types.Object] = []

    p_bot = Vector((gx - 0.048, gy + 0.010, 0.255))
    p_top = Vector((gx + 0.088, gy - 0.022, 1.145))
    axis = (p_top - p_bot).normalized()
    length = (p_top - p_bot).length

    # Build hexagonal faceted stylus body in local Z then transform along axis
    barrel_profile = [
        (0.002, 0.000),
        (0.018, 0.070),
        (0.024, 0.160),
        (0.026, 0.380),
        (0.030, 0.420),  # grip flange
        (0.026, 0.450),
        (0.028, 0.820),
        (0.018, 0.920),
        (0.002, 1.000),
    ]
    barrel = create_lathed_mesh(
        f"{prefix}_StylusBarrel",
        [(r, t * length) for r, t in barrel_profile],
        segments=6,
        smooth=False,
        material=mats["steel"],
    )

    # Glowing cyan dual light-strips inlaid along the upper stylus body + glowing tip & tail
    strip_objs = []
    for side in (-1.0, 1.0):
        s_pts = [
            (side * 0.016, -0.022, 0.47 * length),
            (side * 0.016, -0.024, 0.81 * length),
        ]
        strip = create_tube_curve(
            f"{prefix}_StylusStrip_{'L' if side < 0 else 'R'}",
            s_pts,
            radius=0.0055,
            bevel_res=2,
            material=mats["glow"],
            resolution_u=2,
        )
        strip_objs.append(strip)

    # Glowing front center light channel
    front_strip = create_tube_curve(
        f"{prefix}_StylusFrontStrip",
        [(0.0, -0.028, 0.45 * length), (0.0, -0.029, 0.83 * length)],
        radius=0.0068,
        bevel_res=2,
        material=mats["glow"],
        resolution_u=2,
    )
    tip_glow = create_lathed_mesh(
        f"{prefix}_StylusTip",
        [(0.019, 0.905 * length), (0.011, 0.955 * length), (0.001, 1.005 * length)],
        segments=6,
        smooth=False,
        material=mats["glow"],
    )
    tail_glow = create_lathed_mesh(
        f"{prefix}_StylusTail",
        [(0.001, -0.005 * length), (0.017, 0.068 * length), (0.012, 0.090 * length)],
        segments=6,
        smooth=False,
        material=mats["glow"],
    )

    stylus = join_objects([barrel, front_strip, tip_glow, tail_glow, *strip_objs], f"{prefix}_LightStylus")
    rot_quat = Vector((0.0, 0.0, 1.0)).rotation_difference(axis)
    xform = Matrix.Translation(p_bot) @ rot_quat.to_matrix().to_4x4()
    stylus.data.transform(xform)
    parts.append(stylus)
    return parts


def build_piece(theme: str = "white") -> tuple[bpy.types.Object, list[bpy.types.Object], dict[str, Any]]:
    """Build and rig a complete Chess3D Pawn (`white` or `black`)."""
    canon = normalize_theme(theme)
    reset_scene()
    mats = get_theme_materials(canon)

    prefix = f"{canon.capitalize()}_Pawn"
    target_h = PIECE_METADATA["pawn"]["target_height"]

    # 1. Pedestal (base bone)
    pedestal = create_chess_pedestal(prefix, canon, scale_r=0.96, height=0.23, materials=mats)

    # 2. Stout sujtásos coat torso + left arm (torso bone)
    torso_parts, _ = _build_dolmany_torso(prefix, canon, mats)
    cuff_mat = mats["accent"] if canon == "white" else mats["glow"]
    left_arm = create_sculpted_arm(
        f"{prefix}_LeftArm",
        points=[
            (-0.205, 0.005, 0.590),
            (-0.245, -0.008, 0.490),
            (-0.242, -0.028, 0.395),
            (-0.228, -0.042, 0.345),
        ],
        radii=[0.066, 0.058, 0.050, 0.044],
        sleeve_mat=mats["core"],
        cuff_mat=cuff_mat,
        hand_mat=mats["core"],
        smooth=True,
    )
    torso_parts.append(left_arm)

    # 3. Right weapon arm (+X, weapon_arm bone)
    grip_pt = (0.292, -0.088, 0.475)
    right_arm = create_sculpted_arm(
        f"{prefix}_RightArm",
        points=[
            (0.205, 0.005, 0.590),
            (0.258, -0.015, 0.520),
            (0.278, -0.055, 0.482),
            (0.286, -0.078, 0.476),
        ],
        radii=[0.066, 0.056, 0.048, 0.042],
        sleeve_mat=mats["core"],
        cuff_mat=cuff_mat,
        hand_mat=mats["core"],
        smooth=True,
        fist_radius=0.044,
    )

    # 4. Rosebud helmet head (head bone)
    head_parts = _build_closed_rosebud_head(prefix, canon, mats)

    # 5. Weapon: Quill Spear (White) or Light-Stylus Spear (Black)
    if canon == "white":
        weapon_parts = _build_quill_spear(prefix, mats, grip_pt)
    else:
        weapon_parts = _build_light_stylus_spear(prefix, mats, grip_pt)

    # 6. Armature + skinning + 4 standard NLA clips
    armature = create_piece_armature(
        name=f"{prefix}_Armature",
        base_top=0.23,
        torso_top=0.73,
        total_height=target_h,
        arm_origin=(0.205, 0.005, 0.590),
        weapon_pivot=grip_pt,
        weapon_tip=(grip_pt[0] + 0.09, grip_pt[1] - 0.02, 1.14),
    )

    skinned_mesh = attach_meshes_to_bones(
        armature,
        {
            "base": [pedestal],
            "torso": torso_parts,
            "head": head_parts,
            "weapon_arm": [right_arm],
            "weapon": weapon_parts,
        },
        mesh_name=f"{prefix}_Mesh",
    )

    bbox = scale_and_ground_centered(armature, skinned_mesh, target_height=target_h)
    clips = build_standard_animations(armature)

    meta = {
        "id": f"{canon}_pawn",
        "theme": canon,
        "pieceType": "pawn",
        "label": PIECE_METADATA["pawn"]["label"],
        "themeLabel": THEME_LABELS[canon],
        "targetHeight": target_h,
        "animations": clips,
        "bbox_blender": bbox,
    }
    return armature, [skinned_mesh], meta
