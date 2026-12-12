"""Chess3D Knight generator — White (Human Artisanal) & Black (Human×AI Symbiote).

Concept reference: `assets/concepts/03_knight.png`
Target height: ~1.55 Y-up units.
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
    create_piece_armature,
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
    create_floating_motes,
    create_lofted_mesh,
    create_profile_ring,
    link_object,
    scale_and_ground_centered,
)


def _build_horse_neck(
    prefix: str,
    canon: str,
    mats: dict[str, bpy.types.Material],
) -> bpy.types.Object:
    """Build proud arched baroque (White) or crisp faceted crystalline (Black) horse chest & neck."""
    is_sym = canon == "black"
    seg = 12 if is_sym else 28

    # (center_y, center_z, rx, ry, tilt_x_deg, crest_pinch)
    neck_specs = [
        (0.000, 0.240, 0.220, 0.232, 0.0, 0.05),   # chest plinth base
        (-0.042, 0.365, 0.214, 0.245, -8.0, 0.12), # proud muscular breast swell
        (-0.055, 0.515, 0.194, 0.234, -12.0, 0.18),
        (-0.018, 0.680, 0.168, 0.212, -6.0, 0.24), # deep arched mid neck
        (0.042, 0.855, 0.148, 0.192, 6.0, 0.28),   # proud dorsal arch crest
        (0.075, 1.025, 0.130, 0.176, 18.0, 0.26),  # sculpted throatlatch curve
        (0.062, 1.155, 0.112, 0.148, 28.0, 0.20),  # poll overlap inside head
        (0.028, 1.225, 0.082, 0.104, 34.0, 0.12),
    ]

    sections = []
    for cy, cz, rx, ry, tilt_deg, crest in neck_specs:
        def _neck_mod(theta: float, _cr: float = crest) -> tuple[float, float, float]:
            # Back of neck (+Y, sin(theta) > 0) tapers into proud equine crest ridge
            back = max(0.0, math.sin(theta))
            front = max(0.0, -math.sin(theta))
            dr = 1.0 - _cr * (math.cos(theta) ** 2) * (0.25 + 0.75 * back)
            # Subtle muscular breast/windpipe ridge on front
            dr += 0.06 * (front ** 3)
            # Slight dorsal crest elongation toward +Y
            dy = _cr * 0.18 * (back ** 2.5)
            return (dr, dy, 0.0)

        sections.append(
            create_profile_ring(
                (0.0, cy, cz),
                rx,
                ry,
                segments=seg,
                mod_fn=_neck_mod,
                tilt_x_rad=math.radians(tilt_deg),
            )
        )

    neck = create_lofted_mesh(
        f"{prefix}_HorseNeck",
        sections,
        material=mats["core"],
        smooth=not is_sym,
        uv_scale=1.8,
    )
    if is_sym:
        # Triangulate faceted obsidian planes for crisp crystalline specular facets
        bm = bmesh.new()
        bm.from_mesh(neck.data)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(neck.data)
        bm.free()
        neck.data.update()
        set_smooth(neck, False)
    return neck


def _build_horse_head(
    prefix: str,
    canon: str,
    mats: dict[str, bpy.types.Material],
) -> list[bpy.types.Object]:
    """Build detailed anatomical horse head loft (jowl, brow, snout, nostrils, muzzle) + ears + eyes."""
    is_sym = canon == "black"
    seg = 12 if is_sym else 26
    parts: list[bpy.types.Object] = []

    # Build head along its anatomical nose axis:
    # Proud baroque arched equine head angling forward (-Y) and gently down (-Z)
    # Each tuple: (center_y, center_z, rx, r_vert, tilt_deg, jaw_bulge, nostril_flare)
    head_specs = [
        (0.165, 1.255, 0.076, 0.082, 24.0, 0.00, 0.00),  # back of poll
        (0.095, 1.280, 0.114, 0.126, 26.0, 0.08, 0.00),  # cranium / ear base
        (0.002, 1.238, 0.128, 0.162, 28.0, 0.32, 0.00),  # powerful muscular jowl & brow
        (-0.095, 1.186, 0.110, 0.142, 30.0, 0.18, 0.00), # eye sockets & cheekbones
        (-0.192, 1.124, 0.084, 0.110, 32.0, 0.06, 0.00), # upper nasal bridge
        (-0.278, 1.064, 0.070, 0.092, 34.0, 0.00, 0.06), # mid snout
        (-0.348, 1.012, 0.078, 0.088, 35.0, 0.00, 0.22), # proudly flared nostrils
        (-0.398, 0.974, 0.064, 0.072, 36.0, 0.00, 0.08), # sculpted lips & chin
        (-0.425, 0.955, 0.034, 0.038, 38.0, 0.00, 0.00), # rounded muzzle tip
    ]

    sections = []
    for cy, cz, rx, rz, tilt_deg, jaw_b, nost_f in head_specs:
        tilt_rad = math.radians(tilt_deg)
        # Local cross-section lies in (X, local_up) plane perpendicular to snout axis!
        # Let snout direction be (-sin(tilt), -cos(tilt))? Actually tilt_deg ~40 from horizontal:
        # Forward vector along snout: (0, -cos(a), -sin(a)); Up vector normal to bridge: (0, -sin(a), cos(a))
        up_vec = Vector((0.0, math.sin(tilt_rad), math.cos(tilt_rad)))
        ring_pts = []
        for s in range(seg):
            th = (2.0 * math.pi * s) / seg
            cx_u = math.cos(th)
            cz_u = math.sin(th)  # +1 = nasal bridge / brow, -1 = jaw / throat
            # Narrower crisp nasal bridge on top, fuller rounded cheek/jowl below
            top_narrow = 1.0 - 0.18 * max(0.0, cz_u)
            jaw_ext = 1.0 + jaw_b * max(0.0, -cz_u) ** 1.6
            nostril = 1.0 + nost_f * (cx_u ** 2) * (0.5 + 0.5 * max(0.0, cz_u))
            lx = rx * cx_u * top_narrow * nostril
            lu = rz * cz_u * jaw_ext
            pt = Vector((lx, cy, cz)) + up_vec * lu
            ring_pts.append((pt.x, pt.y, pt.z))
        sections.append(ring_pts)

    head_mesh = create_lofted_mesh(
        f"{prefix}_HorseHead",
        sections,
        material=mats["core"],
        smooth=not is_sym,
        uv_scale=2.2,
    )
    if is_sym:
        bm = bmesh.new()
        bm.from_mesh(head_mesh.data)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bm.to_mesh(head_mesh.data)
        bm.free()
        head_mesh.data.update()
        set_smooth(head_mesh, False)
    parts.append(head_mesh)

    # Alert sculpted equine ears
    for side, tag in ((-1.0, "L"), (1.0, "R")):
        ear_sections = []
        ear_specs = [
            (0.00, 0.032, 0.038, 0.000, 0.000),
            (0.06, 0.030, 0.034, 0.006, -0.012),
            (0.13, 0.022, 0.022, 0.010, -0.026),
            (0.19, 0.007, 0.008, 0.008, -0.034),
        ]
        e_base = Vector((side * 0.066, 0.072, 1.310))
        for dz, erx, ery, dx_off, dy_off in ear_specs:
            def _ear_mod(theta: float) -> tuple[float, float, float]:
                front = max(0.0, -math.sin(theta))
                # Subtle cupped ear hollow on front face
                return (1.0 - 0.25 * (front ** 3), 0.0, 0.0)

            ear_sections.append(
                create_profile_ring(
                    (e_base.x + side * dx_off, e_base.y + dy_off, e_base.z + dz),
                    erx,
                    ery,
                    segments=8 if is_sym else 14,
                    mod_fn=_ear_mod,
                )
            )
        ear = create_lofted_mesh(
            f"{prefix}_Ear_{tag}",
            ear_sections,
            material=mats["core"],
            smooth=not is_sym,
            uv_scale=3.0,
        )
        parts.append(ear)

    # Eyes: subtle sculpted marble eyes (White) or fierce glowing cyan triangular crystals (Black)
    for side, tag in ((-1.0, "L"), (1.0, "R")):
        if not is_sym:
            eye = create_sphere(
                f"{prefix}_Eye_{tag}",
                center=(side * 0.096, -0.082, 1.204),
                radius=0.019,
                scale=(0.65, 1.15, 0.85),
                u_segments=12,
                v_segments=8,
                material=mats["core"],
                smooth=True,
            )
            brow = create_tube_curve(
                f"{prefix}_Brow_{tag}",
                [
                    (side * 0.094, -0.050, 1.224),
                    (side * 0.104, -0.085, 1.228),
                    (side * 0.094, -0.115, 1.210),
                ],
                radius=0.012,
                bevel_res=2,
                material=mats["core"],
                radius_profile=[0.6, 1.0, 0.5],
            )
            parts.extend([eye, brow])
        else:
            # Sharp glowing cyan triangular eye prism angled fiercely along brow
            ebm = bmesh.new()
            c = Vector((side * 0.100, -0.090, 1.206))
            v_front = ebm.verts.new(c + Vector((side * 0.004, -0.032, -0.012)))
            v_top = ebm.verts.new(c + Vector((side * 0.008, 0.014, 0.018)))
            v_bot = ebm.verts.new(c + Vector((side * 0.006, 0.020, -0.010)))
            v_in = ebm.verts.new(c + Vector((-side * 0.018, 0.000, 0.000)))
            ebm.faces.new((v_front, v_top, v_bot))
            ebm.faces.new((v_front, v_bot, v_in))
            ebm.faces.new((v_bot, v_top, v_in))
            ebm.faces.new((v_top, v_front, v_in))
            bmesh.ops.recalc_face_normals(ebm, faces=ebm.faces)
            em = bpy.data.meshes.new(f"{prefix}_GlowEye_{tag}_Mesh")
            ebm.to_mesh(em)
            ebm.free()
            eo = bpy.data.objects.new(f"{prefix}_GlowEye_{tag}", em)
            link_object(eo)
            add_auto_uv(eo, mode="BOX", scale=4.0)
            set_smooth(eo, False)
            assign_material(eo, mats["glow"])
            parts.append(eo)

    return parts


def _build_knight_mane(
    prefix: str,
    canon: str,
    mats: dict[str, bpy.types.Material],
) -> tuple[list[bpy.types.Object], list[bpy.types.Object]]:
    """Build flowing baroque golden mane (White) or optical-fiber cyan + thorny vine mane (Black).

    Returns `(torso_mane_parts, head_mane_parts)` split smoothly at the poll.
    """
    torso_mane: list[bpy.types.Object] = []
    head_mane: list[bpy.types.Object] = []

    if canon == "white":
        # Rich multi-strand wavy golden baroque mane cascading from crown down the arched crest
        strand_specs = [
            # (start_y, start_z, sweep_len, x_spread, radius, is_head)
            (0.06, 1.38, 0.24, 0.00, 0.030, True),
            (0.08, 1.35, 0.26, -0.045, 0.026, True),
            (0.08, 1.35, 0.26, 0.045, 0.026, True),
            (0.11, 1.30, 0.30, -0.075, 0.025, True),
            (0.11, 1.30, 0.30, 0.075, 0.025, True),
            (0.13, 1.22, 0.34, 0.00, 0.028, True),
            (0.15, 1.14, 0.35, -0.065, 0.026, False),
            (0.15, 1.14, 0.35, 0.065, 0.026, False),
            (0.17, 1.04, 0.36, -0.035, 0.027, False),
            (0.17, 1.04, 0.36, 0.035, 0.027, False),
            (0.18, 0.94, 0.35, -0.085, 0.024, False),
            (0.18, 0.94, 0.35, 0.085, 0.024, False),
            (0.18, 0.83, 0.32, 0.00, 0.026, False),
            (0.17, 0.72, 0.30, -0.065, 0.023, False),
            (0.17, 0.72, 0.30, 0.065, 0.023, False),
            (0.16, 0.62, 0.24, 0.00, 0.022, False),
        ]
        for idx, (sy, sz, slen, xs, rad, is_head) in enumerate(strand_specs):
            wave_dir = 1.0 if (idx % 2 == 0) else -1.0
            pts = [
                (xs * 0.55, sy, sz),
                (xs * 1.15 + wave_dir * 0.028, sy + slen * 0.42, sz + 0.025 - slen * 0.14),
                (xs * 0.95 - wave_dir * 0.022, sy + slen * 0.72, sz - slen * 0.48),
                (xs * 0.70 + wave_dir * 0.015, sy + slen * 0.48, sz - slen * 0.86),
            ]
            lock = create_tube_curve(
                f"{prefix}_GoldMane_{idx}",
                pts,
                radius=rad,
                bevel_res=3,
                material=mats["accent"],
                radius_profile=[0.75, 1.0, 0.78, 0.15],
                resolution_u=5,
            )
            (head_mane if is_head else torso_mane).append(lock)

        # Graceful golden forelock curls sweeping between the ears
        for f_idx, x_dir in enumerate((-1.0, 0.0, 1.0)):
            f_pts = [
                (x_dir * 0.022, 0.055, 1.355),
                (x_dir * 0.048, -0.020, 1.335),
                (x_dir * 0.058, -0.085, 1.265),
            ]
            forelock = create_tube_curve(
                f"{prefix}_Forelock_{f_idx}",
                f_pts,
                radius=0.018,
                bevel_res=3,
                material=mats["accent"],
                radius_profile=[0.8, 1.0, 0.18],
            )
            head_mane.append(forelock)
    else:
        # Symbiote: Wild sweeping optical-fiber cyan light-threads + dark steel thorny vines!
        fiber_specs = [
            (0.05, 1.38, 0.34, 0.00, 0.011, True, True),
            (0.07, 1.34, 0.38, -0.05, 0.010, True, True),
            (0.07, 1.34, 0.38, 0.05, 0.010, True, True),
            (0.11, 1.27, 0.40, -0.08, 0.009, True, False),
            (0.11, 1.27, 0.40, 0.08, 0.009, True, False),
            (0.13, 1.20, 0.42, 0.00, 0.011, True, True),
            (0.15, 1.10, 0.40, -0.07, 0.009, False, True),
            (0.15, 1.10, 0.40, 0.07, 0.009, False, True),
            (0.17, 1.00, 0.38, -0.04, 0.008, False, False),
            (0.17, 1.00, 0.38, 0.04, 0.008, False, False),
            (0.18, 0.88, 0.36, -0.09, 0.009, False, True),
            (0.18, 0.88, 0.36, 0.09, 0.009, False, True),
            (0.17, 0.76, 0.32, 0.00, 0.009, False, True),
            (0.16, 0.66, 0.28, -0.06, 0.008, False, False),
            (0.16, 0.66, 0.28, 0.06, 0.008, False, False),
        ]
        for idx, (sy, sz, slen, xs, rad, is_head, is_glow) in enumerate(fiber_specs):
            lift = 0.14 if is_head else 0.04
            w = 0.032 if (idx % 2 == 0) else -0.032
            pts = [
                (xs * 0.45, sy, sz),
                (xs * 1.10 + w, sy + slen * 0.45, sz + lift * 0.7),
                (xs * 1.35 - w * 0.6, sy + slen * 0.85, sz + lift * 0.2 - 0.06),
                (xs * 1.25 + w * 0.4, sy + slen * 1.10, sz + lift * 0.4 - 0.12),
            ]
            strand = create_tube_curve(
                f"{prefix}_SymMane_{idx}",
                pts,
                radius=rad,
                bevel_res=2,
                material=mats["glow"] if is_glow else mats["steel"],
                radius_profile=[0.85, 1.0, 0.65, 0.12],
                resolution_u=5,
            )
            (head_mane if is_head else torso_mane).append(strand)

        motes = create_floating_motes(
            f"{prefix}_ManeMotes",
            [
                (0.08, 0.46, 1.44, 0.013),
                (-0.09, 0.44, 1.40, 0.011),
                (0.13, 0.50, 1.24, 0.010),
                (-0.12, 0.48, 1.15, 0.011),
                (0.05, 0.42, 1.02, 0.009),
                (-0.07, 0.40, 0.88, 0.010),
                (0.11, 0.36, 0.78, 0.009),
            ],
            material=mats["glow"],
        )
        head_mane.append(motes)

    return torso_mane, head_mane


def _build_collar_and_sabre(
    prefix: str,
    canon: str,
    mats: dict[str, bpy.types.Material],
) -> tuple[list[bpy.types.Object], list[bpy.types.Object], list[bpy.types.Object]]:
    """Build braided sujtás collar (torso) and ceremonial curved hussar sabre (weapon_arm + weapon)."""
    is_sym = canon == "black"
    collar_parts: list[bpy.types.Object] = []
    arm_parts: list[bpy.types.Object] = []
    weapon_parts: list[bpy.types.Object] = []

    collar_mat = mats["glow"] if is_sym else mats["accent"]

    # Diagonal braided neck collar wrapping around the chest (higher in back, lower in front)
    for b_idx, (z_off, phase) in enumerate(((-0.020, 0.0), (0.000, math.pi), (0.020, 0.5 * math.pi))):
        pts = []
        steps = 32
        for i in range(steps):
            th = (2.0 * math.pi * i) / steps
            # Diagonal z tilt: lower at front (-Y, sin=-1), higher at back (+Y, sin=+1)
            z = 0.485 + 0.085 * math.sin(th) + z_off + 0.009 * math.sin(10.0 * th + phase)
            # Match neck elliptical radius at height z
            t_z = max(0.0, min(1.0, (z - 0.35) / 0.35))
            rx = (0.212 * (1.0 - t_z) + 0.168 * t_z) + 0.012
            ry = (0.240 * (1.0 - t_z) + 0.205 * t_z) + 0.012
            cy = -0.028 * (1.0 - t_z) - 0.005 * t_z
            pts.append((rx * math.cos(th), cy + ry * math.sin(th), z))
        strand = create_tube_curve(
            f"{prefix}_CollarBraid_{b_idx}",
            pts,
            radius=0.012 if b_idx == 1 else 0.009,
            bevel_res=2,
            material=collar_mat,
            cyclic=True,
            resolution_u=3,
        )
        collar_parts.append(strand)

    # Central chest medallion boss
    medallion = create_sphere(
        f"{prefix}_CollarMedallion",
        center=(0.0, -0.258, 0.405),
        radius=0.042,
        scale=(1.10, 0.48, 1.10),
        u_segments=16 if not is_sym else 8,
        v_segments=10 if not is_sym else 6,
        material=mats["steel"] if is_sym else mats["accent"],
        smooth=not is_sym,
    )
    collar_parts.append(medallion)
    if is_sym:
        med_glow = create_sphere(
            f"{prefix}_MedallionCore",
            center=(0.0, -0.275, 0.405),
            radius=0.022,
            scale=(1.0, 0.45, 1.0),
            u_segments=8,
            v_segments=6,
            material=mats["glow"],
            smooth=False,
        )
        collar_parts.append(med_glow)

    # Weapon mounting clasp on right chest flank (+X) -> weapon_arm bone
    clasp = create_sphere(
        f"{prefix}_SabreClasp",
        center=(0.220, -0.060, 0.460),
        radius=0.032,
        scale=(0.8, 1.1, 1.1),
        u_segments=12,
        v_segments=8,
        material=mats["steel"] if is_sym else mats["accent"],
        smooth=not is_sym,
    )
    arm_parts.append(clasp)

    # Ceremonial curved hussar sabre -> weapon bone!
    # Hilt at (+0.23, -0.05, 0.48), curving forward-down across flank then sweeping forward past chest
    hilt_mat = mats["steel"] if is_sym else mats["accent"]
    blade_mat = mats["steel"] if is_sym else mats["steel"]

    grip_pts = [
        (0.245, 0.045, 0.565),  # pommel
        (0.240, -0.015, 0.510),
        (0.232, -0.070, 0.462), # crossguard
    ]
    grip = create_tube_curve(
        f"{prefix}_SabreGrip",
        grip_pts,
        radius=0.015,
        bevel_res=3,
        material=hilt_mat,
        radius_profile=[1.15, 0.92, 1.10],
    )
    weapon_parts.append(grip)

    # Curved D-shaped hussar knuckle-bow guard
    guard_pts = [
        (0.245, 0.045, 0.565),
        (0.295, 0.018, 0.535),
        (0.300, -0.050, 0.475),
        (0.232, -0.070, 0.462),
        (0.195, -0.088, 0.448),
    ]
    guard = create_tube_curve(
        f"{prefix}_SabreGuard",
        guard_pts,
        radius=0.0085,
        bevel_res=2,
        material=mats["glow"] if is_sym else mats["accent"],
    )
    weapon_parts.append(guard)

    # Sweeping curved sabre blade (sculpted diamond-bevel loft curving cleanly forward to -Y)
    blade_sections = []
    b_steps = 12
    for i in range(b_steps + 1):
        t = i / b_steps
        # Sweeps from crossguard (0.232, -0.070, 0.462) forward and slightly down, curving up at tip
        bx = 0.232 - 0.145 * (t ** 1.25)
        by = -0.070 - 0.305 * t - 0.025 * math.sin(math.pi * t)
        bz = 0.462 - 0.155 * t + 0.068 * (t ** 2.4)
        w = 0.026 * (1.0 - 0.78 * (t ** 1.8)) + 0.002
        th = 0.0075 * (1.0 - 0.65 * t) + 0.0015
        ring = [
            (bx + th, by, bz + w * 0.55),
            (bx, by - w * 0.25, bz + w * 0.85),
            (bx - th, by, bz + w * 0.55),
            (bx - th * 0.4, by + w * 0.15, bz - w * 0.75),
            (bx, by + w * 0.25, bz - w * 0.95),  # sharp cutting edge
            (bx + th * 0.4, by + w * 0.15, bz - w * 0.75),
        ]
        blade_sections.append(ring)

    blade = create_lofted_mesh(
        f"{prefix}_SabreBlade",
        blade_sections,
        material=blade_mat if is_sym else mats["accent"],
        smooth=not is_sym,
        uv_scale=2.5,
    )
    weapon_parts.append(blade)

    if is_sym:
        # Blazing cyan energy cutting-edge along the curved sabre
        edge_pts = []
        for i in range(b_steps + 1):
            t = i / b_steps
            bx = 0.232 - 0.145 * (t ** 1.25)
            by = -0.070 - 0.305 * t - 0.025 * math.sin(math.pi * t)
            bz = 0.462 - 0.155 * t + 0.068 * (t ** 2.4) - 0.024 * (1.0 - 0.75 * t)
            edge_pts.append((bx, by, bz))
        edge_glow = create_tube_curve(
            f"{prefix}_SabreEnergyEdge",
            edge_pts,
            radius=0.0052,
            bevel_res=2,
            material=mats["glow"],
            radius_profile=[0.8 + 0.2 * math.sin(math.pi * (i / b_steps)) for i in range(b_steps + 1)],
        )
        weapon_parts.append(edge_glow)

    return collar_parts, arm_parts, weapon_parts


def build_piece(theme: str = "white") -> tuple[bpy.types.Object, list[bpy.types.Object], dict[str, Any]]:
    """Build and rig a complete Chess3D Knight (`white` or `black`)."""
    canon = normalize_theme(theme)
    reset_scene()
    mats = get_theme_materials(canon)

    prefix = f"{canon.capitalize()}_Knight"
    target_h = PIECE_METADATA["knight"]["target_height"]

    pedestal = create_chess_pedestal(prefix, canon, scale_r=1.0, height=0.25, materials=mats)
    neck = _build_horse_neck(prefix, canon, mats)
    head_parts = _build_horse_head(prefix, canon, mats)
    torso_mane, head_mane = _build_knight_mane(prefix, canon, mats)
    collar_parts, arm_parts, weapon_parts = _build_collar_and_sabre(prefix, canon, mats)

    armature = create_piece_armature(
        name=f"{prefix}_Armature",
        base_top=0.25,
        torso_top=1.06,
        total_height=target_h,
        arm_origin=(0.18, -0.04, 0.50),
        weapon_pivot=(0.232, -0.070, 0.462),
        weapon_tip=(0.085, -0.375, 0.375),
    )

    skinned_mesh = attach_meshes_to_bones(
        armature,
        {
            "base": [pedestal],
            "torso": [neck, *torso_mane, *collar_parts],
            "head": [*head_parts, *head_mane],
            "weapon_arm": arm_parts,
            "weapon": weapon_parts,
        },
        mesh_name=f"{prefix}_Mesh",
    )

    bbox = scale_and_ground_centered(armature, skinned_mesh, target_height=target_h)
    clips = build_standard_animations(armature)

    meta = {
        "id": f"{canon}_knight",
        "theme": canon,
        "pieceType": "knight",
        "label": PIECE_METADATA["knight"]["label"],
        "themeLabel": THEME_LABELS[canon],
        "targetHeight": target_h,
        "animations": clips,
        "bbox_blender": bbox,
    }
    return armature, [skinned_mesh], meta
