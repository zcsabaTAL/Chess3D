"""Chess3D King generator — White (Human Artisanal) & Black (Human×AI Symbiote).

Concept reference: `assets/concepts/06_king.png`
Target height: ~2.15 Y-up units (tallest & broadest piece).
"""

from __future__ import annotations

import math
from typing import Any

import bmesh
import bpy
from mathutils import Matrix, Vector

from ..common import (
    add_auto_uv,
    assign_material,
    attach_meshes_to_bones,
    build_standard_animations,
    create_chess_pedestal,
    create_lathed_mesh,
    create_octahedron,
    create_piece_armature,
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
    convert_to_wireframe_mesh,
    create_beveled_box,
    create_floating_motes,
    create_lofted_mesh,
    create_profile_ring,
    create_sculpted_arm,
    create_sculpted_mask_head,
    link_object,
    scale_and_ground_centered,
    split_half_wireframe,
)


def _build_king_coat_and_arms(
    prefix: str,
    canon: str,
    mats: dict[str, bpy.types.Material],
) -> tuple[list[bpy.types.Object], list[bpy.types.Object], tuple[float, float, float]]:
    """Build commanding 18th-century Hungarian dolmány coat (full marble or half-obsidian/half-wireframe)."""
    is_sym = canon == "black"
    torso_parts: list[bpy.types.Object] = []
    arm_parts: list[bpy.types.Object] = []

    # Regal broad-shouldered dolmány coat profile (z = 0.27 .. 1.39)
    coat_specs = [
        # (z, rx, ry, split_d)
        (0.270, 0.268, 0.228, 0.024),  # regal flared skirt resting on broad pedestal
        (0.420, 0.246, 0.208, 0.020),
        (0.600, 0.224, 0.190, 0.014),
        (0.780, 0.214, 0.182, 0.005),  # strong tailored waist
        (0.960, 0.242, 0.198, 0.002),  # broad royal chest
        (1.120, 0.276, 0.208, 0.000),  # heroic upper chest
        (1.225, 0.280, 0.192, 0.000),  # broad square royal shoulders
        (1.285, 0.165, 0.138, 0.000),  # shoulder top / collar base
        (1.300, 0.118, 0.112, 0.000),  # standing dolmány collar lower
        (1.385, 0.114, 0.108, 0.000),  # standing collar upper rim
        (1.395, 0.088, 0.086, 0.000),  # collar inner lip
    ]

    seg = 18 if is_sym else 32
    sections = []
    for z, rx, ry, sp_d in coat_specs:
        def _coat_mod(theta: float, _sd: float = sp_d) -> tuple[float, float, float]:
            front = max(0.0, -math.sin(theta))
            crease = -_sd * (front ** 14.0) if _sd > 0.0 else 0.0
            chest_full = 0.028 * (front ** 2.0)
            return (1.0 + chest_full + crease / max(ry, 0.06), 0.0, 0.0)

        sections.append(create_profile_ring((0.0, 0.0, z), rx, ry, segments=seg, mod_fn=_coat_mod))

    coat = create_lofted_mesh(
        f"{prefix}_DolmanyCoat",
        sections,
        material=mats["core"],
        smooth=True,
        uv_scale=2.0,
    )

    def _front_r(z_val: float) -> float:
        for i in range(len(coat_specs) - 1):
            z0, _, ry0, _ = coat_specs[i]
            z1, _, ry1, _ = coat_specs[i + 1]
            if z0 <= z_val <= z1:
                t = (z_val - z0) / max(z1 - z0, 1e-5)
                return (ry0 * (1.0 - t) + ry1 * t) * 1.032
        return 0.200

    grip_pt = (0.332, -0.118, 0.945)

    if not is_sym:
        # White King: solid marble coat + dense 6-row golden Hungarian sujtás braids + collar trim
        torso_parts.append(coat)

        braids = create_sujtas_braids(
            f"{prefix}_RoyalSujtas",
            torso_radius_fn=_front_r,
            z_start=0.720,
            z_end=1.225,
            rows=6,
            symbiote=False,
            material=mats["accent"],
            arc_span=1.42,
            tube_radius=0.0074,
        )
        torso_parts.append(braids)

        collar_trim = create_lathed_mesh(
            f"{prefix}_CollarGoldBand",
            [
                (0.115, 1.300),
                (0.124, 1.312),
                (0.124, 1.380),
                (0.114, 1.392),
            ],
            segments=30,
            smooth=True,
            material=mats["accent"],
            cap_bottom=False,
            cap_top=False,
        )
        torso_parts.append(collar_trim)

        # Strong left arm poised firmly at side with clenched marble fist
        left_arm = create_sculpted_arm(
            f"{prefix}_LeftArm",
            points=[
                (-0.265, -0.004, 1.185),
                (-0.315, -0.012, 0.990),
                (-0.322, -0.025, 0.790),
                (-0.312, -0.042, 0.655),
            ],
            radii=[0.078, 0.066, 0.058, 0.048],
            sleeve_mat=mats["core"],
            cuff_mat=mats["accent"],
            hand_mat=mats["core"],
            smooth=True,
            fist_radius=0.052,
        )
        torso_parts.append(left_arm)

        # Right weapon arm (+X) gripping ceremonial golden sabre-scepter
        right_arm = create_sculpted_arm(
            f"{prefix}_RightArm",
            points=[
                (0.265, -0.004, 1.185),
                (0.318, -0.025, 1.045),
                (0.328, -0.075, 0.962),
                (0.330, -0.105, 0.948),
            ],
            radii=[0.078, 0.066, 0.056, 0.046],
            sleeve_mat=mats["core"],
            cuff_mat=mats["accent"],
            hand_mat=mats["core"],
            smooth=True,
            fist_radius=0.050,
        )
        arm_parts.append(right_arm)
    else:
        # BLACK SYMBIOTE KING:
        # LEFT half (-X) = Solid carved obsidian dolmány + subtle dark steel braids
        # RIGHT half (+X) = Seamless glowing cyan 3D triangulated neural wireframe lattice shell!
        solid_coat, wire_coat = split_half_wireframe(
            coat,
            plane_x=0.0,
            wire_on_positive_x=True,
            wire_thickness=0.0056,
            solid_mat=mats["core"],
            wire_mat=mats["wire"],
            triangulate_wire=True,
        )
        torso_parts.extend([solid_coat, wire_coat])

        # Build classical 6-row braids, then split cleanly at X=0:
        # dark forged steel braids on -X solid side, glowing cyan neural braids on +X wireframe side!
        full_braids = create_sujtas_braids(
            f"{prefix}_SplitSujtas",
            torso_radius_fn=_front_r,
            z_start=0.720,
            z_end=1.225,
            rows=6,
            symbiote=False,
            material=mats["steel"],
            arc_span=1.42,
            tube_radius=0.0068,
        )
        # Keep -X braids solid dark steel, make +X braids glowing cyan!
        bm_l = bmesh.new()
        bm_l.from_mesh(full_braids.data)
        bmesh.ops.bisect_plane(
            bm_l,
            geom=list(bm_l.verts) + list(bm_l.edges) + list(bm_l.faces),
            plane_co=Vector((0.0, 0.0, 0.0)),
            plane_no=Vector((1.0, 0.0, 0.0)),
            clear_outer=True,
        )
        m_l = bpy.data.meshes.new(f"{prefix}_BraidsLeft_Mesh")
        bm_l.to_mesh(m_l)
        bm_l.free()
        braids_l = bpy.data.objects.new(f"{prefix}_BraidsLeft", m_l)
        link_object(braids_l)
        add_auto_uv(braids_l, mode="BOX", scale=3.0)
        set_smooth(braids_l, True)
        assign_material(braids_l, mats["steel"])

        bm_r = bmesh.new()
        bm_r.from_mesh(full_braids.data)
        bmesh.ops.bisect_plane(
            bm_r,
            geom=list(bm_r.verts) + list(bm_r.edges) + list(bm_r.faces),
            plane_co=Vector((0.0, 0.0, 0.0)),
            plane_no=Vector((1.0, 0.0, 0.0)),
            clear_inner=True,
        )
        m_r = bpy.data.meshes.new(f"{prefix}_BraidsRight_Mesh")
        bm_r.to_mesh(m_r)
        bm_r.free()
        braids_r = bpy.data.objects.new(f"{prefix}_BraidsRight", m_r)
        link_object(braids_r)
        add_auto_uv(braids_r, mode="BOX", scale=3.0)
        set_smooth(braids_r, False)
        assign_material(braids_r, mats["glow"])

        old_mesh = full_braids.data
        bpy.data.objects.remove(full_braids, do_unlink=True)
        if old_mesh.users == 0:
            bpy.data.meshes.remove(old_mesh)

        torso_parts.extend([braids_l, braids_r])

        # Central glowing vertical seam line dividing solid obsidian (-X) and cyan wireframe (+X)
        seam_pts = [(0.0, -_front_r(0.32 + 0.085 * i) - 0.004, 0.32 + 0.085 * i) for i in range(13)]
        seam_line = create_tube_curve(
            f"{prefix}_SymbioteSeam",
            seam_pts,
            radius=0.0042,
            bevel_res=1,
            material=mats["glow"],
            resolution_u=2,
        )
        torso_parts.append(seam_line)

        # Solid obsidian left arm (-X)
        left_arm = create_sculpted_arm(
            f"{prefix}_LeftArmSolid",
            points=[
                (-0.265, -0.004, 1.185),
                (-0.315, -0.012, 0.990),
                (-0.322, -0.025, 0.790),
                (-0.312, -0.042, 0.655),
            ],
            radii=[0.078, 0.066, 0.058, 0.048],
            sleeve_mat=mats["core"],
            cuff_mat=mats["steel"],
            hand_mat=mats["core"],
            smooth=True,
            fist_radius=0.052,
        )
        torso_parts.append(left_arm)

        # Glowing cyan 3D wireframe lattice right weapon arm (+X)!
        wire_arm_secs = [
            create_profile_ring((0.255, -0.004, 1.190), 0.076, 0.080, segments=10),
            create_profile_ring((0.305, -0.018, 1.075), 0.066, 0.068, segments=10),
            create_profile_ring((0.326, -0.058, 0.975), 0.056, 0.058, segments=10),
            create_profile_ring((0.330, -0.105, 0.948), 0.046, 0.048, segments=10),
        ]
        right_arm_wire = create_lofted_mesh(
            f"{prefix}_RightArmWire",
            wire_arm_secs,
            material=mats["wire"],
            smooth=False,
        )
        convert_to_wireframe_mesh(
            right_arm_wire,
            thickness=0.0052,
            material=mats["glow"],
            triangulate=True,
        )
        right_fist_wire = create_octahedron(
            f"{prefix}_RightFistWire",
            center=grip_pt,
            radius=0.052,
            z_stretch=1.0,
            wireframe=True,
            wire_thickness=0.0050,
            material=mats["glow"],
        )
        arm_parts.extend([right_arm_wire, right_fist_wire])

        # Floating cyan light motes drifting off the +X wireframe half
        torso_motes = create_floating_motes(
            f"{prefix}_KingTorsoMotes",
            [
                (0.36, -0.04, 1.32, 0.014),
                (0.41, 0.02, 1.18, 0.012),
                (0.39, -0.08, 1.06, 0.011),
                (0.44, 0.05, 0.88, 0.012),
                (0.35, -0.06, 0.72, 0.010),
                (0.38, 0.06, 0.56, 0.011),
                (0.32, -0.09, 0.44, 0.009),
                (0.28, 0.08, 1.28, 0.010),
                (0.46, -0.02, 1.02, 0.010),
                (0.33, 0.04, 0.62, 0.009),
            ],
            material=mats["glow"],
        )
        torso_parts.append(torso_motes)

    return torso_parts, arm_parts, grip_pt


def _build_king_head_and_crown(
    prefix: str,
    canon: str,
    mats: dict[str, bpy.types.Material],
) -> list[bpy.types.Object]:
    """Build regal smooth mask-head + imperial arched golden crown (White) OR half-wire head + halo crown (Black)."""
    is_sym = canon == "black"
    parts: list[bpy.types.Object] = []

    raw_head = create_sculpted_mask_head(
        f"{prefix}_RoyalHead",
        neck_base_z=1.375,
        scale=0.98,
        material=mats["core"],
        smooth=True,
        segments=18 if is_sym else 26,
    )

    if not is_sym:
        parts.append(raw_head)

        # Tall open imperial golden arched crown (z = 1.66 .. 2.15)
        band = create_lathed_mesh(
            f"{prefix}_CrownBand",
            [
                (0.100, 1.655),
                (0.114, 1.668),
                (0.118, 1.715),
                (0.126, 1.735),
                (0.108, 1.745),
                (0.098, 1.715),
            ],
            segments=32,
            smooth=True,
            material=mats["accent"],
        )
        parts.append(band)

        # Crown rim fleurons / pearls around the golden circlet
        for i in range(8):
            ang = (2.0 * math.pi * i) / 8.0
            pearl = create_sphere(
                f"{prefix}_CrownPearl_{i}",
                center=(0.122 * math.cos(ang), 0.122 * math.sin(ang), 1.745),
                radius=0.016 if (i % 2 == 0) else 0.011,
                u_segments=10,
                v_segments=6,
                material=mats["accent"],
            )
            parts.append(pearl)

        # 4 sweeping imperial arched golden straps meeting at central royal orb
        for a_idx in range(4):
            ang = (2.0 * math.pi * a_idx) / 4.0 + math.pi * 0.25
            ca, sa = math.cos(ang), math.sin(ang)
            arch_pts = [
                (0.114 * ca, 0.114 * sa, 1.732),
                (0.162 * ca, 0.162 * sa, 1.835),
                (0.145 * ca, 0.145 * sa, 1.945),
                (0.072 * ca, 0.072 * sa, 2.008),
                (0.000, 0.000, 1.995),
            ]
            arch = create_tube_curve(
                f"{prefix}_CrownArch_{a_idx}",
                arch_pts,
                radius=0.014,
                bevel_res=3,
                material=mats["accent"],
                radius_profile=[1.05, 1.15, 1.0, 0.85, 0.70],
                resolution_u=5,
            )
            parts.append(arch)

        # Royal orb + imperial cross-spire finial reaching z = 2.15
        orb = create_sphere(
            f"{prefix}_CrownOrb",
            center=(0.0, 0.0, 2.018),
            radius=0.036,
            u_segments=16,
            v_segments=10,
            material=mats["accent"],
        )
        cross_v = create_beveled_box(
            f"{prefix}_CrossVert",
            center=(0.0, 0.0, 2.095),
            size=(0.018, 0.016, 0.110),
            bevel_width=0.003,
            material=mats["accent"],
        )
        cross_h = create_beveled_box(
            f"{prefix}_CrossHoriz",
            center=(0.0, 0.0, 2.108),
            size=(0.078, 0.016, 0.018),
            bevel_width=0.003,
            material=mats["accent"],
        )
        parts.extend([orb, cross_v, cross_h])
    else:
        # Symbiote King: Half-obsidian (-X) / Half-glowing-cyan-wireframe (+X) mask-head!
        solid_head, wire_head = split_half_wireframe(
            raw_head,
            plane_x=0.0,
            wire_on_positive_x=True,
            wire_thickness=0.0046,
            solid_mat=mats["core"],
            wire_mat=mats["glow"],
            triangulate_wire=True,
        )
        parts.extend([solid_head, wire_head])

        # Levitating segmented geometric cyan halo-crown rings (two concentric segmented halos!)
        halo_configs = [
            # (z_level, radius, seg_count, arc_ratio, phase_off, tube_r, mat)
            (1.795, 0.148, 4, 0.70, 0.25, 0.014, mats["wire"]),
            (1.900, 0.190, 4, 0.68, 0.95, 0.016, mats["glow"]),
        ]
        for h_idx, (hz, hr, scount, aratio, ph, tr, hmat) in enumerate(halo_configs):
            step_ang = (2.0 * math.pi) / scount
            for s_idx in range(scount):
                a0 = ph + s_idx * step_ang
                a1 = a0 + step_ang * aratio
                arc_pts = []
                for k in range(7):
                    ak = a0 + (a1 - a0) * (k / 6.0)
                    arc_pts.append((hr * math.cos(ak), hr * math.sin(ak), hz))
                seg_obj = create_tube_curve(
                    f"{prefix}_HaloRing_{h_idx}_{s_idx}",
                    arc_pts,
                    radius=tr,
                    bevel_res=2,
                    material=hmat,
                    resolution_u=3,
                )
                set_smooth(seg_obj, False)
                parts.append(seg_obj)

        # Glowing cyan diamond spire finial levitating above the halo rings (reaching z = 2.15)
        spire = create_octahedron(
            f"{prefix}_HaloSpire",
            center=(0.0, 0.0, 2.045),
            radius=0.044,
            z_stretch=2.35,
            wireframe=False,
            material=mats["glow"],
        )
        spire_cross = create_beveled_box(
            f"{prefix}_HaloCrossbar",
            center=(0.0, 0.0, 1.945),
            size=(0.135, 0.022, 0.022),
            bevel_width=0.003,
            material=mats["glow"],
        )
        set_smooth(spire_cross, False)
        crown_motes = create_floating_motes(
            f"{prefix}_CrownMotes",
            [
                (0.22, -0.05, 1.96, 0.013),
                (-0.21, -0.04, 1.94, 0.011),
                (0.16, 0.08, 2.05, 0.011),
                (-0.15, 0.07, 2.04, 0.010),
                (0.19, -0.09, 1.72, 0.011),
                (0.15, 0.04, 1.62, 0.010),
            ],
            material=mats["glow"],
        )
        parts.extend([spire, spire_cross, crown_motes])

    return parts


def _build_king_scepter(
    prefix: str,
    canon: str,
    mats: dict[str, bpy.types.Material],
    grip_pt: tuple[float, float, float],
) -> list[bpy.types.Object]:
    """Build ceremonial golden sabre-scepter (White) or double-edged cyan luminous blade-scepter (Black)."""
    gx, gy, gz = grip_pt
    parts: list[bpy.types.Object] = []

    if canon == "white":
        # Upright ceremonial golden sabre-scepter (z = 0.285 .. 1.82)
        shaft = create_tube_curve(
            f"{prefix}_ScepterShaft",
            [
                (gx - 0.028, gy + 0.005, 0.285),
                (gx, gy, gz),
                (gx + 0.024, gy - 0.005, 1.675),
            ],
            radius=0.016,
            bevel_res=4,
            material=mats["accent"],
            radius_profile=[0.50, 1.05, 0.85],
            resolution_u=5,
        )
        parts.append(shaft)

        # Curved ceremonial hussar D-guard protecting the royal grip
        guard = create_tube_curve(
            f"{prefix}_ScepterGuard",
            [
                (gx - 0.004, gy, gz - 0.095),
                (gx + 0.078, gy - 0.028, gz - 0.045),
                (gx + 0.084, gy - 0.032, gz + 0.045),
                (gx + 0.006, gy, gz + 0.105),
                (gx - 0.052, gy + 0.010, gz + 0.085),
            ],
            radius=0.010,
            bevel_res=3,
            material=mats["accent"],
        )
        parts.append(guard)

        # Miniature imperial crown finial crowning the golden scepter
        fx, fy, fz = gx + 0.025, gy - 0.005, 1.720
        finial_orb = create_sphere(
            f"{prefix}_ScepterOrb",
            center=(fx, fy, fz),
            radius=0.034,
            u_segments=14,
            v_segments=10,
            material=mats["accent"],
        )
        parts.append(finial_orb)
        for k in range(4):
            ang = (2.0 * math.pi * k) / 4.0
            ca, sa = math.cos(ang), math.sin(ang)
            mini_arch = create_tube_curve(
                f"{prefix}_ScepterArch_{k}",
                [
                    (fx + 0.032 * ca, fy + 0.032 * sa, fz - 0.035),
                    (fx + 0.052 * ca, fy + 0.052 * sa, fz + 0.015),
                    (fx, fy, fz + 0.068),
                ],
                radius=0.007,
                bevel_res=2,
                material=mats["accent"],
            )
            parts.append(mini_arch)
        finial_tip = create_octahedron(
            f"{prefix}_ScepterTip",
            center=(fx, fy, fz + 0.092),
            radius=0.016,
            z_stretch=1.6,
            wireframe=False,
            material=mats["glow"],
        )
        parts.append(finial_tip)
    else:
        # Double-edged obsidian & glowing cyan luminous blade-scepter (z = 0.29 .. 1.84)
        # Central dark forged steel grip + angular crossguard
        grip = create_lathed_mesh(
            f"{prefix}_BladeGrip",
            [
                (0.018, gz - 0.135),
                (0.028, gz - 0.105),
                (0.020, gz - 0.080),
                (0.022, gz + 0.085),
                (0.034, gz + 0.115),
                (0.018, gz + 0.145),
            ],
            segments=6,
            smooth=False,
            material=mats["steel"],
        )
        grip.data.transform(Matrix.Translation((gx, gy, 0.0)))
        parts.append(grip)

        # Upper long luminous cyan double-edged crystal blade (z = gz+0.12 .. 1.84)
        upper_sections = []
        u_specs = [
            (gz + 0.125, 0.026, 0.012),
            (gz + 0.240, 0.034, 0.014),
            (gz + 0.560, 0.030, 0.012),
            (1.720, 0.018, 0.008),
            (1.845, 0.002, 0.002),
        ]
        for bz, bw, bth in u_specs:
            bx = gx + (bz - gz) * 0.022
            upper_sections.append([
                (bx + bw, gy, bz),
                (bx, gy - bth, bz),
                (bx - bw, gy, bz),
                (bx, gy + bth, bz),
            ])
        upper_blade = create_lofted_mesh(
            f"{prefix}_UpperCyanBlade",
            upper_sections,
            material=mats["glow"],
            smooth=False,
            uv_scale=2.5,
        )
        parts.append(upper_blade)

        # Dark steel center spine running halfway up the luminous blade
        spine = create_tube_curve(
            f"{prefix}_BladeSpine",
            [
                (gx, gy, gz + 0.120),
                (gx + 0.012, gy, gz + 0.540),
            ],
            radius=0.011,
            bevel_res=2,
            material=mats["steel"],
            radius_profile=[1.0, 0.22],
        )
        parts.append(spine)

        # Matching lower luminous cyan energy spear-tail (z = 0.295 .. gz-0.12)
        lower_sections = []
        l_specs = [
            (0.295, 0.002, 0.002),
            (0.450, 0.020, 0.009),
            (0.680, 0.028, 0.012),
            (gz - 0.120, 0.022, 0.010),
        ]
        for bz, bw, bth in l_specs:
            bx = gx + (bz - gz) * 0.022
            lower_sections.append([
                (bx + bw, gy, bz),
                (bx, gy - bth, bz),
                (bx - bw, gy, bz),
                (bx, gy + bth, bz),
            ])
        lower_blade = create_lofted_mesh(
            f"{prefix}_LowerCyanBlade",
            lower_sections,
            material=mats["glow"],
            smooth=False,
            uv_scale=2.5,
        )
        parts.append(lower_blade)

    return parts


def build_piece(theme: str = "white") -> tuple[bpy.types.Object, list[bpy.types.Object], dict[str, Any]]:
    """Build and rig a complete Chess3D King (`white` or `black`)."""
    canon = normalize_theme(theme)
    reset_scene()
    mats = get_theme_materials(canon)

    prefix = f"{canon.capitalize()}_King"
    target_h = PIECE_METADATA["king"]["target_height"]

    # Broad royal pedestal (diameter ~0.79)
    pedestal = create_chess_pedestal(prefix, canon, scale_r=1.10, height=0.28, materials=mats)

    torso_parts, arm_parts, grip_pt = _build_king_coat_and_arms(prefix, canon, mats)
    head_parts = _build_king_head_and_crown(prefix, canon, mats)
    weapon_parts = _build_king_scepter(prefix, canon, mats, grip_pt)

    armature = create_piece_armature(
        name=f"{prefix}_Armature",
        base_top=0.28,
        torso_top=1.38,
        total_height=target_h,
        arm_origin=(0.265, -0.004, 1.185),
        weapon_pivot=grip_pt,
        weapon_tip=(grip_pt[0] + 0.025, grip_pt[1] - 0.005, 1.84),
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
        "id": f"{canon}_king",
        "theme": canon,
        "pieceType": "king",
        "label": PIECE_METADATA["king"]["label"],
        "themeLabel": THEME_LABELS[canon],
        "targetHeight": target_h,
        "animations": clips,
        "bbox_blender": bbox,
    }
    return armature, [skinned_mesh], meta
