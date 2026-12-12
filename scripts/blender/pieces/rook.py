"""Chess3D Rook generator — White (Human Artisanal) & Black (Human×AI Symbiote).

Concept reference: `assets/concepts/02_rook.png`
Target height: ~1.45 Y-up units.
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
    create_beveled_box,
    create_floating_motes,
    create_lofted_mesh,
    create_profile_ring,
    link_object,
    scale_and_ground_centered,
)


def _build_white_rook(
    prefix: str,
    mats: dict[str, bpy.types.Material],
) -> tuple[list[bpy.types.Object], list[bpy.types.Object], list[bpy.types.Object], list[bpy.types.Object]]:
    """Build classical fluted stone Rook with carved braid/roses, 5-line golden staff, and flame core."""
    torso_parts: list[bpy.types.Object] = []
    head_parts: list[bpy.types.Object] = []
    arm_parts: list[bpy.types.Object] = []
    weapon_parts: list[bpy.types.Object] = []

    # 1. Fluted classical tapering stone tower shaft (z = 0.23 .. 1.07)
    shaft_specs = [
        (0.230, 0.238, 0.000),
        (0.265, 0.228, 0.008),
        (0.320, 0.214, 0.022),
        (0.550, 0.194, 0.028),
        (0.800, 0.178, 0.028),
        (1.010, 0.174, 0.022),
        (1.060, 0.190, 0.006),
        (1.095, 0.216, 0.000),
    ]
    sections = []
    for z, r, flute_amp in shaft_specs:
        def _flute(theta: float, _amp: float = flute_amp) -> tuple[float, float, float]:
            # Leave smooth panels at front (-pi/2) and back (+pi/2) for relief braids
            panel_mask = 1.0 - 0.85 * (math.sin(theta) ** 8)
            dr = 1.0 - _amp * panel_mask * (0.5 + 0.5 * math.cos(16.0 * theta))
            return (dr, 0.0, 0.0)

        sections.append(create_profile_ring((0.0, 0.0, z), r, r, segments=48, mod_fn=_flute))

    tower_shaft = create_lofted_mesh(
        f"{prefix}_TowerShaft",
        sections,
        material=mats["core"],
        smooth=True,
        uv_scale=2.0,
    )
    torso_parts.append(tower_shaft)

    # Carved vertical braided relief column on front (-Y) and back (+Y) + flanking sculpted mini-roses
    for side_sign, tag in ((-1.0, "Front"), (1.0, "Back")):
        for strand in (-1.0, 1.0):
            pts = []
            steps = 16
            for i in range(steps + 1):
                t = i / steps
                z = 0.30 + 0.72 * t
                r_surf = 0.218 * (1.0 - t) + 0.176 * t + 0.007
                ang_off = strand * 0.11 * math.sin(t * 5.0 * math.pi)
                ang = (side_sign * math.pi * 0.5) + ang_off
                pts.append((r_surf * math.cos(ang), r_surf * math.sin(ang), z))
            braid = create_tube_curve(
                f"{prefix}_ReliefBraid_{tag}_{'A' if strand < 0 else 'B'}",
                pts,
                radius=0.012,
                bevel_res=3,
                material=mats["core"],
                resolution_u=4,
            )
            torso_parts.append(braid)

        # Flanking carved mini-rose reliefs on left & right of front braid
        if side_sign < 0.0:
            for x_side in (-1.0, 1.0):
                ang = -math.pi * 0.5 + x_side * 0.44
                r_m = 0.194
                rose_relief = create_rose_blossom(
                    f"{prefix}_ReliefRose_{'L' if x_side < 0 else 'R'}",
                    center=(r_m * math.cos(ang), r_m * math.sin(ang), 0.62),
                    radius=0.044,
                    layers=2,
                    petals_per_layer=5,
                    open_factor=0.65,
                    wireframe=False,
                    material=mats["core"],
                    orientation=(math.pi * 0.5, 0.0, x_side * 0.44),
                )
                torso_parts.append(rose_relief)

    # 2. Spiraling 5-line 3D golden musical staff ribbon wrapping the tower
    def _staff_r(t: float) -> float:
        base_r = 0.236 * (1.0 - t) + 0.205 * t
        # Swell gracefully out over the upper cornice near t=1
        if t > 0.78:
            base_r += 0.055 * ((t - 0.78) / 0.22) ** 1.3
        return base_r + 0.012

    staff_ribbon = create_helix_ribbon(
        f"{prefix}_MusicalStaff",
        radius_fn=_staff_r,
        z_start=0.285,
        z_end=1.185,
        turns=1.65,
        lines=5,
        line_radius=0.0052,
        material=mats["accent"],
        steps_per_turn=42,
        phase=-math.pi * 0.65,
        ribbon_height=0.072,
    )
    torso_parts.append(staff_ribbon)

    # 3. Crenellated stone battlements crown (head bone, z = 1.08 .. 1.31)
    crown_base = create_lathed_mesh(
        f"{prefix}_CrownCornice",
        [
            (0.190, 1.070),
            (0.228, 1.110),
            (0.238, 1.155),
            (0.228, 1.210),
            (0.155, 1.210),
            (0.145, 1.150),
            (0.010, 1.145),
        ],
        segments=36,
        smooth=True,
        material=mats["core"],
    )
    head_parts.append(crown_base)

    # Golden ornamental filigree collar under the battlements
    crown_gold = create_lathed_mesh(
        f"{prefix}_CrownGoldBand",
        [
            (0.224, 1.115),
            (0.236, 1.130),
            (0.236, 1.148),
            (0.224, 1.160),
        ],
        segments=36,
        smooth=True,
        material=mats["accent"],
        cap_bottom=False,
        cap_top=False,
    )
    head_parts.append(crown_gold)

    # 6 beveled curved stone merlons around the crown perimeter
    merlon_count = 6
    for m_idx in range(merlon_count):
        theta = (2.0 * math.pi * m_idx) / merlon_count + math.pi / merlon_count
        r_mid = 0.194
        mx = r_mid * math.cos(theta)
        my = r_mid * math.sin(theta)
        merlon = create_beveled_box(
            f"{prefix}_Merlon_{m_idx}",
            center=(mx, my, 1.258),
            size=(0.074, 0.118, 0.112),
            rotation=(0.0, 0.0, theta),
            bevel_width=0.008,
            material=mats["core"],
        )
        head_parts.append(merlon)

    # 4. Golden chalice brazier ring (weapon_arm) + sculpted glowing amber flame core (weapon)
    brazier = create_lathed_mesh(
        f"{prefix}_FlameBrazier",
        [
            (0.055, 1.150),
            (0.112, 1.195),
            (0.125, 1.230),
            (0.105, 1.232),
            (0.075, 1.195),
            (0.010, 1.185),
        ],
        segments=24,
        smooth=True,
        material=mats["accent"],
    )
    arm_parts.append(brazier)

    # Multi-tongue twisted warm amber flame rising inside the crown (z = 1.20 .. 1.45)
    flame_defs = [
        # (offset_x, offset_y, base_r, height, twist_x, twist_y)
        (0.000, 0.000, 0.068, 0.255, 0.012, -0.010),
        (0.036, -0.022, 0.042, 0.195, -0.015, 0.014),
        (-0.034, -0.018, 0.040, 0.185, 0.018, 0.012),
        (0.012, 0.034, 0.038, 0.175, -0.010, -0.018),
        (-0.020, 0.026, 0.034, 0.155, 0.012, -0.012),
    ]
    for f_idx, (fx, fy, fr, fh, tx, ty) in enumerate(flame_defs):
        f_pts = [
            (fx, fy, 1.195),
            (fx + tx * 0.6, fy + ty * 0.6, 1.195 + fh * 0.36),
            (fx - tx * 0.5, fy + ty * 0.9, 1.195 + fh * 0.72),
            (fx + tx * 0.25, fy - ty * 0.3, 1.195 + fh),
        ]
        tongue = create_tube_curve(
            f"{prefix}_FlameTongue_{f_idx}",
            f_pts,
            radius=fr,
            bevel_res=3,
            material=mats["glow"],
            radius_profile=[0.85, 1.0, 0.52, 0.06],
            resolution_u=5,
        )
        weapon_parts.append(tongue)

    return torso_parts, head_parts, arm_parts, weapon_parts


def _build_black_rook(
    prefix: str,
    mats: dict[str, bpy.types.Material],
) -> tuple[list[bpy.types.Object], list[bpy.types.Object], list[bpy.types.Object], list[bpy.types.Object]]:
    """Build 4-pillar split obsidian monolith Rook with waveform spiral & levitating cyan octahedron."""
    torso_parts: list[bpy.types.Object] = []
    head_parts: list[bpy.types.Object] = []
    arm_parts: list[bpy.types.Object] = []
    weapon_parts: list[bpy.types.Object] = []

    # 1. 4 faceted corner obsidian piers creating a hollow see-through central shaft!
    pillar_angles = (math.pi * 0.25, math.pi * 0.75, math.pi * 1.25, math.pi * 1.75)
    for p_idx, theta in enumerate(pillar_angles):
        cos_t = math.cos(theta)
        sin_t = math.sin(theta)
        rad_dir = Vector((cos_t, sin_t, 0.0))
        tan_dir = Vector((-sin_t, cos_t, 0.0))

        # Loft each pier from pedestal top (z=0.23) up to upper collar (z=1.10)
        pier_specs = [
            # (z, r_inner, r_outer, half_w_inner, half_w_outer)
            (0.230, 0.095, 0.232, 0.048, 0.088),
            (0.320, 0.088, 0.214, 0.044, 0.078),
            (0.650, 0.082, 0.194, 0.038, 0.068),
            (1.010, 0.078, 0.180, 0.036, 0.064),
            (1.095, 0.090, 0.222, 0.046, 0.084),
        ]
        pier_sections = []
        for z, ri, ro, wi, wo in pier_specs:
            # 6-vertex faceted trapezoidal pier cross-section
            rm = 0.5 * (ri + ro)
            wm = 0.5 * (wi + wo) + 0.008
            pts = [
                rad_dir * ri - tan_dir * wi + Vector((0, 0, z)),
                rad_dir * rm - tan_dir * wm + Vector((0, 0, z)),
                rad_dir * ro - tan_dir * wo + Vector((0, 0, z)),
                rad_dir * ro + tan_dir * wo + Vector((0, 0, z)),
                rad_dir * rm + tan_dir * wm + Vector((0, 0, z)),
                rad_dir * ri + tan_dir * wi + Vector((0, 0, z)),
            ]
            pier_sections.append([tuple(p) for p in pts])

        pier = create_lofted_mesh(
            f"{prefix}_ObsidianPier_{p_idx}",
            pier_sections,
            material=mats["core"],
            smooth=False,
            uv_scale=2.0,
        )
        torso_parts.append(pier)

        # Inlaid vertical glowing cyan neural-circuit strips on outer face of each pier
        for s_off in (-0.018, 0.018):
            rune_pts = [
                tuple(rad_dir * 0.220 + tan_dir * s_off + Vector((0, 0, 0.32))),
                tuple(rad_dir * 0.203 + tan_dir * (s_off * 0.55) + Vector((0, 0, 0.56))),
                tuple(rad_dir * 0.194 + tan_dir * (s_off * 1.15) + Vector((0, 0, 0.74))),
                tuple(rad_dir * 0.186 + tan_dir * (s_off * 0.70) + Vector((0, 0, 0.96))),
            ]
            rune = create_tube_curve(
                f"{prefix}_PierRune_{p_idx}_{'A' if s_off < 0 else 'B'}",
                rune_pts,
                radius=0.0038,
                bevel_res=1,
                material=mats["wire"],
                resolution_u=2,
            )
            torso_parts.append(rune)

    # Structural dark-steel inner tie rings at base and upper neck of hollow shaft
    for r_idx, (rz, rr) in enumerate(((0.255, 0.165), (1.075, 0.148))):
        tie = create_lathed_mesh(
            f"{prefix}_TieRing_{r_idx}",
            [
                (rr - 0.025, rz - 0.018),
                (rr + 0.022, rz - 0.014),
                (rr + 0.022, rz + 0.014),
                (rr - 0.025, rz + 0.018),
            ],
            segments=8,
            smooth=False,
            material=mats["steel"],
            cap_bottom=False,
            cap_top=False,
        )
        torso_parts.append(tie)

    # 2. Glowing cyan audio-waveform spiral wrapping around the 4 pillars
    def _wave_r(t: float) -> float:
        return 0.244 * (1.0 - t) + 0.215 * t + 0.022 * math.sin(math.pi * t)

    waveform = create_helix_ribbon(
        f"{prefix}_AudioWaveform",
        radius_fn=_wave_r,
        z_start=0.310,
        z_end=1.180,
        turns=1.75,
        lines=3,
        line_radius=0.0052,
        material=mats["glow"],
        steps_per_turn=46,
        phase=-math.pi * 0.55,
        ribbon_height=0.068,
        waveform_amp=0.022,
        waveform_freq=14.0,
    )
    torso_parts.append(waveform)

    # Crisp equalizer pulse bars distributed along the audio waveform helix
    eq_bm = bmesh.new()
    eq_count = 36
    for i in range(eq_count):
        t = (i + 0.5) / eq_count
        th = -math.pi * 0.55 + 2.0 * math.pi * 1.75 * t
        r = _wave_r(t)
        z = 0.310 + (1.180 - 0.310) * t
        bar_h = 0.016 + 0.044 * abs(math.sin(t * 17.0 * math.pi) * math.cos(t * 7.0 * math.pi))
        rot_m = Matrix.Rotation(th, 4, "Z")
        xform = Matrix.Translation((r * math.cos(th), r * math.sin(th), z)) @ rot_m @ Matrix.Diagonal((0.005, 0.008, bar_h, 1.0))
        bmesh.ops.create_cube(eq_bm, size=1.0, matrix=xform)
    bmesh.ops.recalc_face_normals(eq_bm, faces=eq_bm.faces)
    eq_mesh = bpy.data.meshes.new(f"{prefix}_EqBars_Mesh")
    eq_bm.to_mesh(eq_mesh)
    eq_bm.free()
    eq_obj = bpy.data.objects.new(f"{prefix}_EqBars", eq_mesh)
    link_object(eq_obj)
    add_auto_uv(eq_obj, mode="BOX", scale=3.0)
    set_smooth(eq_obj, False)
    assign_material(eq_obj, mats["glow"])
    torso_parts.append(eq_obj)

    # 3. Sharp angular obsidian battlements capping the 4 piers (head bone, z = 1.09 .. 1.33)
    for p_idx, theta in enumerate(pillar_angles):
        r_mid = 0.175
        mx = r_mid * math.cos(theta)
        my = r_mid * math.sin(theta)
        # Main angular outer turret block
        merlon_outer = create_beveled_box(
            f"{prefix}_SymMerlonOuter_{p_idx}",
            center=(mx, my, 1.215),
            size=(0.085, 0.145, 0.225),
            rotation=(0.0, 0.0, theta),
            bevel_width=0.004,
            material=mats["core"],
        )
        set_smooth(merlon_outer, False)
        head_parts.append(merlon_outer)

        # Stepped notched inner parapet tooth for crisp architectural silhouette
        mx2 = (r_mid + 0.018) * math.cos(theta + 0.22)
        my2 = (r_mid + 0.018) * math.sin(theta + 0.22)
        tooth = create_beveled_box(
            f"{prefix}_SymMerlonTooth_{p_idx}",
            center=(mx2, my2, 1.280),
            size=(0.068, 0.062, 0.105),
            rotation=(0.0, 0.0, theta + 0.22),
            bevel_width=0.003,
            material=mats["core"],
        )
        set_smooth(tooth, False)
        head_parts.append(tooth)

    # 4. Hovering central energy relay inside hollow shaft (weapon_arm) + levitating cyan wireframe octahedron crown (weapon)
    inner_relay = create_octahedron(
        f"{prefix}_InnerRelayCrystal",
        center=(0.0, 0.0, 0.68),
        radius=0.056,
        z_stretch=1.55,
        wireframe=False,
        material=mats["steel"],
    )
    inner_relay_wire = create_octahedron(
        f"{prefix}_InnerRelayWire",
        center=(0.0, 0.0, 0.68),
        radius=0.068,
        z_stretch=1.55,
        wireframe=True,
        wire_thickness=0.005,
        material=mats["wire"],
    )
    arm_parts.extend([inner_relay, inner_relay_wire])

    crown_octa_wire = create_octahedron(
        f"{prefix}_CrownOctaWire",
        center=(0.0, 0.0, 1.320),
        radius=0.088,
        z_stretch=1.45,
        wireframe=True,
        wire_thickness=0.0065,
        material=mats["glow"],
    )
    crown_octa_core = create_octahedron(
        f"{prefix}_CrownOctaCore",
        center=(0.0, 0.0, 1.320),
        radius=0.044,
        z_stretch=1.45,
        wireframe=False,
        material=mats["glow"],
    )
    crown_motes = create_floating_motes(
        f"{prefix}_CrownMotes",
        [
            (0.105, -0.04, 1.405, 0.013),
            (-0.100, -0.05, 1.395, 0.012),
            (0.085, 0.07, 1.380, 0.011),
            (-0.090, 0.06, 1.410, 0.010),
            (0.000, -0.10, 1.435, 0.011),
            (0.045, 0.02, 1.445, 0.009),
        ],
        material=mats["glow"],
    )
    weapon_parts.extend([crown_octa_wire, crown_octa_core, crown_motes])

    return torso_parts, head_parts, arm_parts, weapon_parts


def build_piece(theme: str = "white") -> tuple[bpy.types.Object, list[bpy.types.Object], dict[str, Any]]:
    """Build and rig a complete Chess3D Rook (`white` or `black`)."""
    canon = normalize_theme(theme)
    reset_scene()
    mats = get_theme_materials(canon)

    prefix = f"{canon.capitalize()}_Rook"
    target_h = PIECE_METADATA["rook"]["target_height"]

    pedestal = create_chess_pedestal(prefix, canon, scale_r=0.98, height=0.24, materials=mats)

    if canon == "white":
        torso_parts, head_parts, arm_parts, weapon_parts = _build_white_rook(prefix, mats)
        weapon_pivot = (0.0, 0.0, 1.21)
        weapon_tip = (0.0, -0.02, 1.45)
    else:
        torso_parts, head_parts, arm_parts, weapon_parts = _build_black_rook(prefix, mats)
        weapon_pivot = (0.0, 0.0, 1.26)
        weapon_tip = (0.0, -0.02, 1.45)

    armature = create_piece_armature(
        name=f"{prefix}_Armature",
        base_top=0.24,
        torso_top=1.08,
        total_height=target_h,
        arm_origin=(0.0, 0.0, 1.08),
        weapon_pivot=weapon_pivot,
        weapon_tip=weapon_tip,
    )

    skinned_mesh = attach_meshes_to_bones(
        armature,
        {
            "base": [pedestal],
            "torso": torso_parts,
            "head": head_parts,
            "weapon_arm": arm_parts,
            "weapon": weapon_parts,
        },
        mesh_name=f"{prefix}_Mesh",
    )

    bbox = scale_and_ground_centered(armature, skinned_mesh, target_height=target_h)
    clips = build_standard_animations(armature)

    meta = {
        "id": f"{canon}_rook",
        "theme": canon,
        "pieceType": "rook",
        "label": PIECE_METADATA["rook"]["label"],
        "themeLabel": THEME_LABELS[canon],
        "targetHeight": target_h,
        "animations": clips,
        "bbox_blender": bbox,
    }
    return armature, [skinned_mesh], meta
