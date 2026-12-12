"""Chess3D Queen generator — White (Human Artisanal) & Black (Human×AI Symbiote).

Concept reference: `assets/concepts/05_queen.png`
Target height: ~1.95 Y-up units.
Note: Per operator approval of `05_queen.png`, Black Symbiote Queen features a surreal ethereal
floating glowing cyan 3D wireframe blooming rose hovering directly above the wireframe collar
(NO solid stone head!).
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
    build_standard_animations,
    create_chess_pedestal,
    create_helix_ribbon,
    create_lathed_mesh,
    create_octahedron,
    create_piece_armature,
    create_rose_blossom,
    create_sphere,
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
    convert_to_wireframe_mesh,
    create_clean_wireframe_rose,
    create_floating_motes,
    create_lofted_mesh,
    create_profile_ring,
    create_sculpted_arm,
    create_sculpted_mask_head,
    link_object,
    scale_and_ground_centered,
)


def _build_queen_gown(
    prefix: str,
    canon: str,
    mats: dict[str, bpy.types.Material],
) -> list[bpy.types.Object]:
    """Build hourglass draped gown torso with musical staff (White) or wireframe petal pauldrons (Black)."""
    is_sym = canon == "black"
    parts: list[bpy.types.Object] = []

    # Graceful hourglass gown profile (z = 0.25 .. 1.32)
    gown_specs = [
        # (z, rx, ry, pleat_amp, y_shift)
        (0.250, 0.246, 0.228, 0.072, 0.006),  # flowing skirt hem
        (0.400, 0.218, 0.200, 0.068, 0.005),
        (0.600, 0.188, 0.172, 0.060, 0.004),
        (0.780, 0.160, 0.142, 0.042, 0.002),  # upper hips
        (0.925, 0.114, 0.096, 0.015, 0.000),  # slender cinched waist
        (1.045, 0.132, 0.112, 0.008, -0.006), # ribcage
        (1.155, 0.162, 0.132, 0.004, -0.012), # sculpted bust
        (1.245, 0.178, 0.118, 0.000, -0.004), # collarbone / graceful shoulders
        (1.300, 0.122, 0.090, 0.000, 0.000),  # upper shoulder slope
        (1.345, 0.064, 0.060, 0.000, 0.002),  # neck root (stops open on Symbiote)
    ]

    sections = []
    for z, rx, ry, p_amp, y_sh in gown_specs:
        def _gown_mod(theta: float, _pa: float = p_amp) -> tuple[float, float, float]:
            front = max(0.0, -math.sin(theta))
            # Delicate vertical skirt pleats flaring gracefully around legs
            pleats = _pa * (0.65 * math.cos(12.0 * theta) + 0.35 * math.sin(6.0 * theta))
            return (1.0 + pleats * (1.0 - 0.35 * (front ** 6)), 0.0, 0.0)

        sections.append(create_profile_ring((0.0, y_sh, z), rx, ry, segments=32, mod_fn=_gown_mod))

    gown = create_lofted_mesh(
        f"{prefix}_Gown",
        sections,
        material=mats["core"],
        smooth=True,
        uv_scale=2.2,
    )
    parts.append(gown)

    # Front central ornamental gown panel trim (gold for White, forged dark steel for Black)
    trim_mat = mats["accent"] if not is_sym else mats["steel"]
    for side, tag in ((-1.0, "L"), (1.0, "R")):
        panel_pts = []
        for i in range(9):
            t = i / 8.0
            z = 0.275 + 0.640 * t
            ry_est = 0.228 * (1.0 - t) + 0.098 * t
            x_pos = side * (0.088 * (1.0 - t) + 0.024 * t)
            y_pos = -math.sqrt(max(0.004, ry_est * ry_est - x_pos * x_pos * 0.5)) - 0.008
            panel_pts.append((x_pos, y_pos, z))
        panel_trim = create_tube_curve(
            f"{prefix}_SkirtTrim_{tag}",
            panel_pts,
            radius=0.0085,
            bevel_res=2,
            material=trim_mat,
        )
        parts.append(panel_trim)

    # Diagonal bodice sash / corset V-belt around waist
    sash_pts = []
    for i in range(21):
        th = (2.0 * math.pi * i) / 20.0
        z_sash = 0.935 - 0.042 * max(0.0, -math.sin(th)) ** 1.5
        sash_pts.append((0.122 * math.cos(th), 0.104 * math.sin(th), z_sash))
    sash = create_tube_curve(
        f"{prefix}_WaistBelt",
        sash_pts,
        radius=0.011,
        bevel_res=2,
        material=trim_mat,
        cyclic=True,
    )
    parts.append(sash)

    if not is_sym:
        # White Queen: delicate V-neckline golden piping + diagonal draped marble sash
        neck_v = create_tube_curve(
            f"{prefix}_NecklineGold",
            [
                (-0.118, -0.048, 1.270),
                (-0.068, -0.118, 1.195),
                (0.000, -0.138, 1.135),
                (0.068, -0.118, 1.195),
                (0.118, -0.048, 1.270),
            ],
            radius=0.008,
            bevel_res=2,
            material=mats["accent"],
        )
        parts.append(neck_v)

        # Spiraling 5-line glowing amber-gold musical staff ribbon floating around her gown!
        def _queen_staff_r(t: float) -> float:
            # Wide sweeping ribbon around lower skirt, curving closer around waist/bust
            return 0.305 * (1.0 - t) + 0.215 * t + 0.032 * math.sin(2.0 * math.pi * t)

        musical_ribbon = create_helix_ribbon(
            f"{prefix}_QueenMusicalStaff",
            radius_fn=_queen_staff_r,
            z_start=0.310,
            z_end=1.220,
            turns=1.65,
            lines=5,
            line_radius=0.0046,
            material=mats["glow"],
            steps_per_turn=46,
            phase=-math.pi * 0.40,
            ribbon_height=0.082,
        )
        parts.append(musical_ribbon)
    else:
        # Black Symbiote Queen: Dramatic glowing cyan 3D wireframe petal-pauldrons & open collar!
        # Inner collar wireframe lattice ring
        collar_wire_secs = [
            create_profile_ring((0.0, -0.004, 1.165), 0.165, 0.136, segments=14),
            create_profile_ring((0.0, -0.002, 1.255), 0.185, 0.132, segments=14),
            create_profile_ring((0.0, 0.000, 1.335), 0.140, 0.108, segments=14),
            create_profile_ring((0.0, 0.000, 1.385), 0.092, 0.084, segments=14),
        ]
        collar_shell = create_lofted_mesh(
            f"{prefix}_WireCollarShell",
            collar_wire_secs,
            material=mats["wire"],
            smooth=False,
            cap_bottom=False,
            cap_top=False,
        )
        convert_to_wireframe_mesh(
            collar_shell,
            thickness=0.0046,
            material=mats["wire"],
            triangulate=True,
        )
        parts.append(collar_shell)

        # Blossoming glowing cyan 3D wireframe petal-pauldrons arching around shoulders & collar!
        pauldron_petals = create_clean_wireframe_rose(
            f"{prefix}_WirePetalPauldrons",
            center=(0.0, 0.002, 1.195),
            radius=0.205,
            layers=2,
            petals_per_layer=6,
            open_factor=0.68,
            wire_thickness=0.0048,
            material=mats["glow"],
            wireframe=True,
        )
        parts.append(pauldron_petals)

        # Flowing glowing cyan wireframe upper sleeve capes draping over upper arms
        for side, tag in ((-1.0, "L"), (1.0, "R")):
            cape_secs = [
                create_profile_ring((side * 0.165, -0.004, 1.275), 0.056, 0.062, segments=10),
                create_profile_ring((side * 0.228, -0.014, 1.175), 0.072, 0.078, segments=10),
                create_profile_ring((side * 0.262, -0.028, 1.045), 0.064, 0.068, segments=10),
                create_profile_ring((side * 0.255, -0.042, 0.945), 0.036, 0.040, segments=10),
            ]
            slv_wire = create_lofted_mesh(
                f"{prefix}_WireSleeve_{tag}",
                cape_secs,
                material=mats["wire"],
                smooth=False,
                cap_bottom=False,
                cap_top=False,
            )
            convert_to_wireframe_mesh(
                slv_wire,
                thickness=0.0042,
                material=mats["wire"],
                triangulate=True,
            )
            parts.append(slv_wire)

    return parts


def _build_queen_head(
    prefix: str,
    canon: str,
    mats: dict[str, bpy.types.Material],
) -> list[bpy.types.Object]:
    """Build White Queen's sculpted mask+updo+rose crown OR Black Queen's floating wireframe rose!"""
    parts: list[bpy.types.Object] = []

    if canon == "white":
        head_mask = create_sculpted_mask_head(
            f"{prefix}_MaskHead",
            neck_base_z=1.330,
            scale=0.84,
            material=mats["core"],
            smooth=True,
            hair_updo=True,
            hair_mat=mats["core"],
            segments=24,
        )
        parts.append(head_mask)

        # Delicate golden royal circlet band resting beneath the rose crown
        circlet = create_lathed_mesh(
            f"{prefix}_RoseCirclet",
            [
                (0.088, 1.600),
                (0.104, 1.612),
                (0.106, 1.640),
                (0.092, 1.652),
            ],
            segments=28,
            smooth=True,
            material=mats["accent"],
        )
        parts.append(circlet)

        # Rich solid sculpted ivory-and-gold blooming rose crown (reaching ~1.95)
        outer_rose = create_clean_wireframe_rose(
            f"{prefix}_CrownRoseOuter",
            center=(0.0, 0.004, 1.635),
            radius=0.145,
            layers=3,
            petals_per_layer=7,
            open_factor=0.58,
            wireframe=False,
            material=mats["core"],
        )
        inner_gold_rose = create_clean_wireframe_rose(
            f"{prefix}_CrownRoseGoldCore",
            center=(0.0, 0.004, 1.685),
            radius=0.088,
            layers=2,
            petals_per_layer=6,
            open_factor=0.42,
            wireframe=False,
            material=mats["accent"],
        )
        parts.extend([outer_rose, inner_gold_rose])
    else:
        # OPERATOR-APPROVED SURREAL SYMBIOTE QUEEN:
        # NO solid stone head! Floating glowing cyan 3D wireframe blooming rose hovering
        # directly above the open wireframe collar, surrounded by ethereal cyan crystal motes!
        floating_rose = create_clean_wireframe_rose(
            f"{prefix}_FloatingWireRose",
            center=(0.0, -0.008, 1.565),
            radius=0.185,
            layers=3,
            petals_per_layer=7,
            open_factor=0.64,
            wire_thickness=0.0052,
            material=mats["glow"],
            wireframe=True,
        )
        # Subtle glowing inner energy calyx beneath the floating rose
        calyx_core = create_octahedron(
            f"{prefix}_RoseHeartCore",
            center=(0.0, -0.008, 1.665),
            radius=0.044,
            z_stretch=1.40,
            wireframe=False,
            material=mats["glow"],
        )
        # Ethereal swirling cyan crystal motes orbiting the gap & floating rose
        motes = create_floating_motes(
            f"{prefix}_QueenMotes",
            [
                (0.24, -0.04, 1.76, 0.014),
                (-0.23, -0.05, 1.78, 0.013),
                (0.20, 0.07, 1.56, 0.012),
                (-0.21, 0.06, 1.54, 0.011),
                (0.14, -0.10, 1.91, 0.011),
                (-0.15, -0.08, 1.89, 0.012),
                (0.29, -0.02, 1.44, 0.010),
                (-0.28, -0.03, 1.46, 0.010),
                (0.11, 0.08, 1.48, 0.011),
                (-0.10, 0.09, 1.49, 0.010),
                (0.00, -0.12, 1.47, 0.012),
                (0.26, 0.04, 1.65, 0.009),
                (-0.25, 0.05, 1.67, 0.009),
                (0.18, -0.06, 1.38, 0.010),
                (-0.17, -0.07, 1.39, 0.009),
            ],
            material=mats["glow"],
        )
        parts.extend([floating_rose, calyx_core, motes])

    return parts


def _build_queen_scepter(
    prefix: str,
    canon: str,
    mats: dict[str, bpy.types.Material],
    grip_pt: tuple[float, float, float],
) -> list[bpy.types.Object]:
    """Build golden rose-scepter (White) or dark thorny crystal-topped scepter (Black)."""
    gx, gy, gz = grip_pt
    parts: list[bpy.types.Object] = []

    if canon == "white":
        # Slender golden rose-stem scepter
        stem = create_tube_curve(
            f"{prefix}_RoseScepterStem",
            [
                (gx - 0.042, gy + 0.006, 0.265),
                (gx, gy, gz),
                (gx + 0.038, gy - 0.008, 1.525),
            ],
            radius=0.011,
            bevel_res=3,
            material=mats["accent"],
            radius_profile=[0.55, 1.0, 0.80],
            resolution_u=5,
        )
        parts.append(stem)

        # Delicate golden stem leaves
        for l_idx, (side, lz) in enumerate(((1.0, 1.24), (-1.0, 1.36))):
            lx = gx + (lz - gz) * 0.072
            leaf = create_tube_curve(
                f"{prefix}_ScepterLeaf_{l_idx}",
                [
                    (lx, gy - 0.005, lz),
                    (lx + side * 0.045, gy - 0.012, lz + 0.038),
                    (lx + side * 0.076, gy - 0.018, lz + 0.062),
                ],
                radius=0.012,
                bevel_res=2,
                material=mats["accent"],
                radius_profile=[0.45, 1.0, 0.12],
            )
            parts.append(leaf)

        # Glowing golden-amber blooming rose crowning the scepter
        scepter_rose = create_clean_wireframe_rose(
            f"{prefix}_ScepterRose",
            center=(gx + 0.040, gy - 0.010, 1.515),
            radius=0.076,
            layers=3,
            petals_per_layer=6,
            open_factor=0.52,
            wireframe=False,
            material=mats["glow"],
            orientation=(0.25, 0.0, 0.0),
        )
        parts.append(scepter_rose)
    else:
        # Dark forged-steel thorny scepter crowned with a sharp crystal claw finial
        stem = create_tube_curve(
            f"{prefix}_ThornyStem",
            [
                (gx - 0.045, gy + 0.006, 0.265),
                (gx, gy, gz),
                (gx + 0.042, gy - 0.008, 1.505),
            ],
            radius=0.013,
            bevel_res=2,
            material=mats["steel"],
            radius_profile=[0.50, 1.0, 0.88],
            resolution_u=4,
        )
        parts.append(stem)

        # Sharp angular thorns bristling along the dark stem
        for t_idx in range(7):
            tz = 0.48 + t_idx * 0.145
            tx = gx + (tz - gz) * 0.072
            side = 1.0 if (t_idx % 2 == 0) else -1.0
            thorn = create_tube_curve(
                f"{prefix}_Thorn_{t_idx}",
                [
                    (tx, gy - 0.004, tz),
                    (tx + side * 0.038, gy - 0.014, tz + 0.028),
                ],
                radius=0.008,
                bevel_res=1,
                material=mats["steel"],
                radius_profile=[1.0, 0.08],
                resolution_u=2,
            )
            parts.append(thorn)

        # 3-prong gothic claw cradle clutching a sharp dark/glowing crystal spearhead
        tip_x = gx + 0.044
        tip_y = gy - 0.008
        tip_z = 1.510
        for p_idx in range(3):
            ang = (2.0 * math.pi * p_idx) / 3.0 - math.pi * 0.5
            prong = create_tube_curve(
                f"{prefix}_ClawProng_{p_idx}",
                [
                    (tip_x, tip_y, tip_z - 0.030),
                    (tip_x + 0.056 * math.cos(ang), tip_y + 0.056 * math.sin(ang), tip_z + 0.055),
                    (tip_x + 0.036 * math.cos(ang), tip_y + 0.036 * math.sin(ang), tip_z + 0.145),
                ],
                radius=0.011,
                bevel_res=2,
                material=mats["steel"],
                radius_profile=[0.95, 1.0, 0.18],
            )
            parts.append(prong)

        crystal = create_octahedron(
            f"{prefix}_ScepterCrystal",
            center=(tip_x, tip_y, tip_z + 0.115),
            radius=0.042,
            z_stretch=2.35,
            wireframe=False,
            material=mats["steel"],
        )
        crystal_wire = create_octahedron(
            f"{prefix}_ScepterCrystalGlow",
            center=(tip_x, tip_y, tip_z + 0.115),
            radius=0.048,
            z_stretch=2.38,
            wireframe=True,
            wire_thickness=0.0040,
            material=mats["glow"],
        )
        parts.extend([crystal, crystal_wire])

    return parts


def build_piece(theme: str = "white") -> tuple[bpy.types.Object, list[bpy.types.Object], dict[str, Any]]:
    """Build and rig a complete Chess3D Queen (`white` or `black`)."""
    canon = normalize_theme(theme)
    reset_scene()
    mats = get_theme_materials(canon)

    prefix = f"{canon.capitalize()}_Queen"
    target_h = PIECE_METADATA["queen"]["target_height"]

    pedestal = create_chess_pedestal(prefix, canon, scale_r=1.02, height=0.26, materials=mats)
    torso_parts = _build_queen_gown(prefix, canon, mats)

    cuff_mat = mats["accent"] if canon == "white" else mats["glow"]
    # Graceful left arm poised subtly outward/downward
    left_arm = create_sculpted_arm(
        f"{prefix}_LeftArm",
        points=[
            (-0.162, -0.004, 1.245),
            (-0.220, -0.016, 1.105),
            (-0.252, -0.034, 0.960),
            (-0.268, -0.048, 0.860),
        ],
        radii=[0.046, 0.038, 0.032, 0.026],
        sleeve_mat=mats["core"],
        cuff_mat=cuff_mat,
        hand_mat=mats["core"],
        smooth=True,
        cuff_band=(canon == "white"),
        fist_radius=0.030,
    )
    torso_parts.append(left_arm)

    grip_pt = (0.292, -0.095, 1.015)
    right_arm = create_sculpted_arm(
        f"{prefix}_RightArm",
        points=[
            (0.162, -0.004, 1.245),
            (0.228, -0.024, 1.130),
            (0.268, -0.062, 1.045),
            (0.286, -0.088, 1.018),
        ],
        radii=[0.046, 0.038, 0.032, 0.026],
        sleeve_mat=mats["core"],
        cuff_mat=cuff_mat,
        hand_mat=mats["core"],
        smooth=True,
        cuff_band=(canon == "white"),
        fist_radius=0.032,
    )

    head_parts = _build_queen_head(prefix, canon, mats)
    weapon_parts = _build_queen_scepter(prefix, canon, mats, grip_pt)

    armature = create_piece_armature(
        name=f"{prefix}_Armature",
        base_top=0.26,
        torso_top=1.34,
        total_height=target_h,
        arm_origin=(0.162, -0.004, 1.245),
        weapon_pivot=grip_pt,
        weapon_tip=(grip_pt[0] + 0.045, grip_pt[1] - 0.01, 1.65),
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
        "id": f"{canon}_queen",
        "theme": canon,
        "pieceType": "queen",
        "label": PIECE_METADATA["queen"]["label"],
        "themeLabel": THEME_LABELS[canon],
        "targetHeight": target_h,
        "animations": clips,
        "bbox_blender": bbox,
    }
    return armature, [skinned_mesh], meta
