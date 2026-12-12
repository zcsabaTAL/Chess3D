"""Chess3D Bishop generator — White (Human Artisanal) & Black (Human×AI Symbiote).

Concept reference: `assets/concepts/04_bishop.png`
Target height: ~1.70 Y-up units.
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
    create_floating_motes,
    create_lofted_mesh,
    create_profile_ring,
    create_sculpted_arm,
    create_sculpted_mask_head,
    link_object,
    scale_and_ground_centered,
)


def _build_bishop_cloak(
    prefix: str,
    canon: str,
    mats: dict[str, bpy.types.Material],
) -> list[bpy.types.Object]:
    """Build draped baroque cloak (White) or architectural sharp-shouldered cloak (Black)."""
    is_sym = canon == "black"
    parts: list[bpy.types.Object] = []

    # Main tall robed body (z = 0.24 .. 1.09)
    robe_specs = [
        # (z, rx, ry, pleat_amp)
        (0.240, 0.242, 0.215, 0.055),
        (0.360, 0.228, 0.200, 0.050),
        (0.540, 0.205, 0.178, 0.042),
        (0.720, 0.184, 0.158, 0.030),
        (0.860, 0.178, 0.150, 0.018),
        (0.970, 0.205, 0.158, 0.010),
        (1.045, 0.170, 0.135, 0.004),
        (1.090, 0.095, 0.088, 0.000),
    ]
    sections = []
    seg = 24 if is_sym else 32
    for z, rx, ry, p_amp in robe_specs:
        def _drape(theta: float, _pa: float = p_amp) -> tuple[float, float, float]:
            # Soft vertical drapery folds around robe; slightly flatter central stole panel on front (-Y)
            front = max(0.0, -math.sin(theta))
            fold = _pa * math.cos(10.0 * theta) * (1.0 - 0.55 * (front ** 4))
            return (1.0 + fold, 0.0, 0.0)

        sections.append(create_profile_ring((0.0, 0.0, z), rx, ry, segments=seg, mod_fn=_drape))

    robe = create_lofted_mesh(
        f"{prefix}_Robe",
        sections,
        material=mats["core"],
        smooth=True,
        uv_scale=2.0,
    )
    parts.append(robe)

    if not is_sym:
        # White: soft layered baroque shoulder cape/mantle + raised golden sujtás stole trims
        mantle_specs = [
            (0.845, 0.238, 0.188, 0.030),
            (0.925, 0.226, 0.178, 0.020),
            (1.010, 0.202, 0.158, 0.010),
            (1.075, 0.125, 0.108, 0.000),
            (1.105, 0.096, 0.090, 0.000),
        ]
        m_secs = []
        for z, rx, ry, p_amp in mantle_specs:
            def _m_mod(theta: float, _pa: float = p_amp) -> tuple[float, float, float]:
                front = max(0.0, -math.sin(theta))
                # Front parting notch at bottom of cape
                notch = -0.025 * (front ** 6)
                return (1.0 + _pa * math.cos(8.0 * theta) + notch, 0.0, 0.0)

            m_secs.append(create_profile_ring((0.0, 0.0, z), rx, ry, segments=28, mod_fn=_m_mod))
        mantle = create_lofted_mesh(
            f"{prefix}_CapeMantle",
            m_secs,
            material=mats["core"],
            smooth=True,
            uv_scale=1.8,
        )
        parts.append(mantle)

        # Twin vertical raised golden stole trim panels running down front (-Y)
        for side, tag in ((-1.0, "L"), (1.0, "R")):
            stole_pts = []
            for i in range(10):
                t = i / 9.0
                z = 0.260 + 0.785 * t
                # Interpolate robe front surface y
                ry_est = 0.215 * (1.0 - t) + 0.156 * t
                x_pos = side * (0.072 - 0.014 * t)
                y_pos = -math.sqrt(max(0.005, ry_est * ry_est - x_pos * x_pos * 0.45)) - 0.008
                stole_pts.append((x_pos, y_pos, z))
            stole_main = create_tube_curve(
                f"{prefix}_GoldStole_{tag}",
                stole_pts,
                radius=0.011,
                bevel_res=2,
                material=mats["accent"],
                radius_profile=[1.05] * 10,
            )
            # Subtle decorative sinusoidal gold filigree weaving along each stole
            filigree_pts = [
                (p[0] + side * 0.010 * math.sin(i * 1.9), p[1] - 0.007, p[2])
                for i, p in enumerate(stole_pts)
            ]
            stole_fil = create_tube_curve(
                f"{prefix}_GoldStoleFiligree_{tag}",
                filigree_pts,
                radius=0.0052,
                bevel_res=2,
                material=mats["accent"],
            )
            parts.extend([stole_main, stole_fil])

        # Golden cape border trim + central diamond chest brooch clasp
        cape_rim_pts = []
        for i in range(25):
            th = (2.0 * math.pi * i) / 24.0
            rx, ry = 0.238, 0.188
            z_dip = 0.852 - 0.025 * max(0.0, -math.sin(th)) ** 2
            cape_rim_pts.append((rx * math.cos(th), ry * math.sin(th), z_dip))
        cape_trim = create_tube_curve(
            f"{prefix}_CapeGoldTrim",
            cape_rim_pts,
            radius=0.0095,
            bevel_res=2,
            material=mats["accent"],
            cyclic=True,
        )
        brooch = create_octahedron(
            f"{prefix}_ChestBrooch",
            center=(0.0, -0.172, 0.995),
            radius=0.032,
            z_stretch=1.15,
            wireframe=False,
            material=mats["accent"],
        )
        # Golden collar trim
        collar_trim = create_lathed_mesh(
            f"{prefix}_CollarGold",
            [(0.095, 1.072), (0.104, 1.086), (0.100, 1.105), (0.092, 1.110)],
            segments=24,
            smooth=True,
            material=mats["accent"],
            cap_bottom=False,
            cap_top=False,
        )
        parts.extend([cape_trim, brooch, collar_trim])
    else:
        # Black Symbiote: sharp architectural flared obsidian shoulder pauldrons & high collar!
        pauldron_specs = [
            # (z, rx, ry, flare_sharpness)
            (0.840, 0.245, 0.165, 0.08),
            (0.950, 0.255, 0.170, 0.14),
            (1.028, 0.298, 0.168, 0.24),  # razor-sharp wide architectural shoulder peak!
            (1.062, 0.240, 0.150, 0.16),
            (1.088, 0.132, 0.118, 0.04),  # standing architectural collar base
            (1.138, 0.122, 0.112, 0.02),  # standing collar rim
        ]
        p_secs = []
        for z, rx, ry, fl in pauldron_specs:
            def _arch_mod(theta: float, _fl: float = fl) -> tuple[float, float, float]:
                side_peak = abs(math.cos(theta)) ** 3.0
                front_v = max(0.0, -math.sin(theta)) ** 4.0
                dz = _fl * 0.18 * side_peak - _fl * 0.22 * front_v
                return (1.0 + 0.08 * side_peak, 0.0, dz)

            p_secs.append(create_profile_ring((0.0, 0.0, z), rx, ry, segments=16, mod_fn=_arch_mod))

        pauldrons = create_lofted_mesh(
            f"{prefix}_ArchPauldrons",
            p_secs,
            material=mats["core"],
            smooth=False,
            uv_scale=1.8,
        )
        parts.append(pauldrons)

        # Twin vertical glowing cyan neural-circuit strips down the front robe panels
        for side, tag in ((-1.0, "L"), (1.0, "R")):
            main_pts = []
            jog_pts = []
            for i in range(11):
                t = i / 10.0
                z = 0.265 + 0.720 * t
                ry_est = 0.215 * (1.0 - t) + 0.156 * t
                x_pos = side * (0.078 - 0.012 * t)
                y_pos = -math.sqrt(max(0.005, ry_est * ry_est - x_pos * x_pos * 0.45)) - 0.008
                main_pts.append((x_pos, y_pos, z))
                # Angular circuit jog sub-trace
                jx = x_pos + side * (0.020 if (i % 3 == 1) else 0.008)
                jog_pts.append((jx, y_pos + 0.004, z))

            strip_main = create_tube_curve(
                f"{prefix}_CyanStripMain_{tag}",
                main_pts,
                radius=0.0056,
                bevel_res=1,
                material=mats["glow"],
                resolution_u=2,
            )
            strip_sub = create_tube_curve(
                f"{prefix}_CyanStripSub_{tag}",
                jog_pts,
                radius=0.0034,
                bevel_res=1,
                material=mats["wire"],
                resolution_u=2,
            )
            parts.extend([strip_main, strip_sub])

            # Glowing cyan edge trim tracing the sharp outer sleeve/cloak flare
            edge_pts = [
                (side * 0.278, -0.045, 0.995),
                (side * 0.242, -0.055, 0.850),
                (side * 0.252, -0.068, 0.620),
                (side * 0.262, -0.080, 0.360),
            ]
            edge_glow = create_tube_curve(
                f"{prefix}_CloakEdgeGlow_{tag}",
                edge_pts,
                radius=0.0045,
                bevel_res=1,
                material=mats["glow"],
                resolution_u=2,
            )
            parts.append(edge_glow)

        # Dark steel chest clasp
        clasp = create_octahedron(
            f"{prefix}_SymClasp",
            center=(0.0, -0.168, 0.985),
            radius=0.028,
            z_stretch=1.25,
            wireframe=True,
            wire_thickness=0.0045,
            material=mats["glow"],
        )
        parts.append(clasp)

    return parts


def _build_split_mitre_head(
    prefix: str,
    canon: str,
    mats: dict[str, bpy.types.Material],
) -> list[bpy.types.Object]:
    """Build smooth sculpted mask head + tall split mitre (marble+flame or wireframe+octahedron)."""
    is_sym = canon == "black"
    parts: list[bpy.types.Object] = []

    head_mask = create_sculpted_mask_head(
        f"{prefix}_MaskHead",
        neck_base_z=1.075,
        scale=0.80,
        material=mats["core"],
        smooth=True,
        segments=22,
    )
    parts.append(head_mask)

    # Mitre base circlet band
    band = create_lathed_mesh(
        f"{prefix}_MitreBand",
        [
            (0.086, 1.290),
            (0.095, 1.300),
            (0.096, 1.330),
            (0.088, 1.340),
        ],
        segments=24 if not is_sym else 16,
        smooth=not is_sym,
        material=mats["accent"] if not is_sym else mats["steel"],
    )
    parts.append(band)

    # Tall classic split mitre halves (left -X and right +X with open central vertical cleft)
    mitre_halves: list[bpy.types.Object] = []
    for side, tag in ((-1.0, "L"), (1.0, "R")):
        # Loft each gothic-arch mitre wing from band (z=1.32) up to sharp curved peak (z=1.69)
        wing_specs = [
            # (z, x_center, rx, ry)
            (1.320, side * 0.056, 0.040, 0.094),
            (1.395, side * 0.072, 0.044, 0.104),
            (1.485, side * 0.078, 0.042, 0.102),
            (1.575, side * 0.068, 0.032, 0.082),
            (1.645, side * 0.048, 0.018, 0.052),
            (1.692, side * 0.032, 0.006, 0.018),
        ]
        w_secs = []
        for z, xc, rx, ry in wing_specs:
            w_secs.append(create_profile_ring((xc, 0.002, z), rx, ry, segments=10 if is_sym else 16))

        wing = create_lofted_mesh(
            f"{prefix}_MitreWing_{tag}",
            w_secs,
            material=mats["core"],
            smooth=not is_sym,
            uv_scale=2.2,
        )
        if is_sym:
            convert_to_wireframe_mesh(
                wing,
                thickness=0.0052,
                material=mats["wire"],
                triangulate=True,
            )
        mitre_halves.append(wing)

    parts.extend(mitre_halves)

    if not is_sym:
        # Golden rim trim along mitre cleft + warm glowing amber flame-spark inside the split!
        for side, tag in ((-1.0, "L"), (1.0, "R")):
            rim_pts = [
                (side * 0.022, -0.088, 1.330),
                (side * 0.032, -0.098, 1.460),
                (side * 0.034, -0.072, 1.595),
                (side * 0.030, -0.012, 1.692),
            ]
            rim = create_tube_curve(
                f"{prefix}_MitreRim_{tag}",
                rim_pts,
                radius=0.0065,
                bevel_res=2,
                material=mats["accent"],
                radius_profile=[1.0, 1.0, 0.85, 0.55],
            )
            parts.append(rim)

        # Warm glowing amber flame-spark nestled inside the split mitre
        for f_idx, (fx, fy, fh, fr) in enumerate((
            (0.000, -0.006, 0.215, 0.034),
            (0.014, -0.012, 0.145, 0.020),
            (-0.014, -0.010, 0.140, 0.020),
        )):
            flame = create_tube_curve(
                f"{prefix}_MitreFlame_{f_idx}",
                [
                    (fx, fy, 1.385),
                    (fx * 0.8, fy - 0.005, 1.385 + fh * 0.42),
                    (fx * 0.4, fy + 0.004, 1.385 + fh * 0.78),
                    (0.0, fy, 1.385 + fh),
                ],
                radius=fr,
                bevel_res=3,
                material=mats["glow"],
                radius_profile=[0.75, 1.0, 0.48, 0.05],
            )
            parts.append(flame)
    else:
        # Symbiote: Levitating glowing cyan crystal octahedron framed by the wireframe mitre!
        octa_core = create_octahedron(
            f"{prefix}_MitreOctaCore",
            center=(0.0, -0.008, 1.505),
            radius=0.068,
            z_stretch=1.35,
            wireframe=False,
            material=mats["glow"],
        )
        octa_cage = create_octahedron(
            f"{prefix}_MitreOctaCage",
            center=(0.0, -0.008, 1.505),
            radius=0.082,
            z_stretch=1.38,
            wireframe=True,
            wire_thickness=0.0042,
            material=mats["wire"],
        )
        motes = create_floating_motes(
            f"{prefix}_MitreMotes",
            [
                (0.095, -0.04, 1.66, 0.011),
                (-0.092, -0.03, 1.64, 0.010),
                (0.000, -0.07, 1.70, 0.012),
                (0.065, 0.05, 1.62, 0.009),
                (-0.060, 0.06, 1.67, 0.009),
            ],
            material=mats["glow"],
        )
        parts.extend([octa_core, octa_cage, motes])

    return parts


def _build_bishop_staff(
    prefix: str,
    canon: str,
    mats: dict[str, bpy.types.Material],
    grip_pt: tuple[float, float, float],
) -> list[bpy.types.Object]:
    """Build golden treble-clef + mini-rose staff (White) or cyan fractal-curl staff (Black)."""
    gx, gy, gz = grip_pt
    parts: list[bpy.types.Object] = []

    if canon == "white":
        # Slender golden staff shaft rising slightly outward from pedestal to treble clef
        shaft = create_tube_curve(
            f"{prefix}_StaffShaft",
            [
                (gx - 0.035, gy + 0.005, 0.255),
                (gx, gy, gz),
                (gx + 0.024, gy - 0.005, 1.240),
            ],
            radius=0.013,
            bevel_res=4,
            material=mats["accent"],
            radius_profile=[0.65, 1.0, 0.85],
            resolution_u=5,
        )
        parts.append(shaft)

        # Grip ornament rings
        for idx, dz in enumerate((-0.065, 0.068, 0.360)):
            collar = create_sphere(
                f"{prefix}_StaffCollar_{idx}",
                center=(gx + dz * 0.06, gy, gz + dz),
                radius=0.021,
                scale=(1.0, 1.0, 0.58),
                u_segments=12,
                v_segments=8,
                material=mats["accent"],
            )
            parts.append(collar)

        # Recognizable 3D Golden Treble Clef (G-clef) finial (z = 1.24 .. 1.66)
        cx = gx + 0.026
        cy = gy - 0.006
        cz = 1.380
        clef_pts = [
            (cx - 0.045, cy, cz - 0.135),  # bottom serif hook
            (cx - 0.015, cy, cz - 0.145),
            (cx + 0.005, cy, cz - 0.100),  # stem ascending
            (cx + 0.002, cy, cz + 0.040),
            (cx - 0.012, cy, cz + 0.185),  # tall upper spire
            (cx + 0.012, cy, cz + 0.265),  # top peak of treble clef
            (cx + 0.042, cy, cz + 0.215),  # upper loop descending
            (cx + 0.025, cy, cz + 0.115),
            (cx - 0.048, cy, cz + 0.045),  # sweeping outer left belly
            (cx - 0.072, cy, cz - 0.032),
            (cx - 0.032, cy, cz - 0.088),  # bottom belly curve
            (cx + 0.048, cy, cz - 0.072),
            (cx + 0.076, cy, cz - 0.012),  # inner G-spiral right
            (cx + 0.046, cy, cz + 0.048),
            (cx - 0.015, cy, cz + 0.035),  # inner curl center
            (cx - 0.028, cy, cz - 0.012),
            (cx + 0.012, cy, cz - 0.028),
        ]
        clef = create_tube_curve(
            f"{prefix}_TrebleClef",
            clef_pts,
            radius=0.0125,
            bevel_res=3,
            material=mats["accent"],
            radius_profile=[0.75, 0.9, 0.85, 0.9, 1.0, 1.15, 0.95, 0.9, 1.05, 1.1, 1.0, 0.95, 1.0, 0.9, 0.85, 0.8, 0.7],
            resolution_u=5,
        )
        parts.append(clef)

        # Two delicate golden mini-roses blooming off the treble clef
        rose_a = create_rose_blossom(
            f"{prefix}_StaffRoseA",
            center=(cx + 0.078, cy - 0.010, cz - 0.048),
            radius=0.042,
            layers=2,
            petals_per_layer=5,
            open_factor=0.72,
            wireframe=False,
            material=mats["glow"],
            orientation=(math.pi * 0.45, 0.0, -0.3),
        )
        rose_b = create_rose_blossom(
            f"{prefix}_StaffRoseB",
            center=(cx - 0.068, cy - 0.010, cz + 0.135),
            radius=0.034,
            layers=2,
            petals_per_layer=5,
            open_factor=0.68,
            wireframe=False,
            material=mats["accent"],
            orientation=(math.pi * 0.45, 0.0, 0.3),
        )
        parts.extend([rose_a, rose_b])
    else:
        # Symbiote: dark steel staff crowned with glowing cyan spiral fractal curl!
        shaft = create_tube_curve(
            f"{prefix}_SymStaffShaft",
            [
                (gx - 0.035, gy + 0.005, 0.255),
                (gx, gy, gz),
                (gx + 0.028, gy - 0.005, 1.280),
                (gx + 0.036, gy - 0.006, 1.380),
            ],
            radius=0.014,
            bevel_res=3,
            material=mats["steel"],
            radius_profile=[0.55, 1.0, 0.90, 0.72],
            resolution_u=4,
        )
        parts.append(shaft)

        # Stepped steel collar rings
        for idx, z_c in enumerate((0.80, 0.92, 1.26)):
            ring = create_lathed_mesh(
                f"{prefix}_SymStaffRing_{idx}",
                [(0.014, z_c - 0.014), (0.024, z_c), (0.014, z_c + 0.014)],
                segments=6,
                smooth=False,
                material=mats["steel"],
            )
            ring.data.transform(Matrix.Translation((gx + (z_c - gz) * 0.065, gy, 0.0)))
            parts.append(ring)

        # Dramatic glowing cyan logarithmic/Fibonacci fractal spiral crozier head (z = 1.36 .. 1.65)
        scx = gx + 0.072
        scy = gy - 0.008
        scz = 1.505
        spiral_pts = []
        spiral_rad = []
        sp_steps = 28
        for i in range(sp_steps + 1):
            t = i / sp_steps
            ang = -math.pi * 0.92 + t * 2.55 * math.pi
            r = 0.132 * ((1.0 - 0.84 * t) ** 1.15)
            spiral_pts.append((scx + r * math.cos(ang), scy + 0.008 * math.sin(ang * 2.0), scz + r * math.sin(ang)))
            spiral_rad.append(1.05 * (1.0 - 0.68 * t) + 0.20)

        spiral_glow = create_tube_curve(
            f"{prefix}_FractalSpiralGlow",
            spiral_pts,
            radius=0.013,
            bevel_res=3,
            material=mats["glow"],
            radius_profile=spiral_rad,
            resolution_u=4,
        )
        # Outer dark steel structural bracket hugging the first half-turn of the spiral
        steel_arc = create_tube_curve(
            f"{prefix}_FractalSpiralSteel",
            spiral_pts[:11],
            radius=0.016,
            bevel_res=2,
            material=mats["steel"],
            radius_profile=[0.85 - 0.45 * (i / 10.0) for i in range(11)],
            resolution_u=3,
        )
        # Glowing cyan fractal dust motes swirling inside & around the spiral eye
        spiral_motes = create_floating_motes(
            f"{prefix}_SpiralMotes",
            [
                (scx, scy - 0.01, scz, 0.016),
                (scx + 0.04, scy - 0.02, scz + 0.03, 0.011),
                (scx - 0.03, scy - 0.02, scz - 0.04, 0.010),
                (scx + 0.09, scy, scz + 0.10, 0.010),
                (scx - 0.07, scy, scz + 0.12, 0.009),
                (scx + 0.11, scy - 0.01, scz - 0.06, 0.009),
            ],
            material=mats["glow"],
        )
        parts.extend([spiral_glow, steel_arc, spiral_motes])

    return parts


def build_piece(theme: str = "white") -> tuple[bpy.types.Object, list[bpy.types.Object], dict[str, Any]]:
    """Build and rig a complete Chess3D Bishop (`white` or `black`)."""
    canon = normalize_theme(theme)
    reset_scene()
    mats = get_theme_materials(canon)

    prefix = f"{canon.capitalize()}_Bishop"
    target_h = PIECE_METADATA["bishop"]["target_height"]

    pedestal = create_chess_pedestal(prefix, canon, scale_r=1.0, height=0.25, materials=mats)
    torso_parts = _build_bishop_cloak(prefix, canon, mats)

    cuff_mat = mats["accent"] if canon == "white" else mats["glow"]
    if canon == "white":
        # Left arm gracefully tucked across front chest holding cloak
        left_arm = create_sculpted_arm(
            f"{prefix}_LeftArm",
            points=[
                (-0.195, -0.005, 0.965),
                (-0.222, -0.048, 0.855),
                (-0.148, -0.132, 0.840),
                (-0.078, -0.168, 0.862),
            ],
            radii=[0.062, 0.056, 0.048, 0.040],
            sleeve_mat=mats["core"],
            cuff_mat=cuff_mat,
            hand_mat=mats["core"],
            smooth=True,
        )
    else:
        # Symbiote left arm poised sharply downward along cloak
        left_arm = create_sculpted_arm(
            f"{prefix}_LeftArm",
            points=[
                (-0.215, -0.005, 0.990),
                (-0.242, -0.025, 0.855),
                (-0.238, -0.045, 0.725),
                (-0.225, -0.060, 0.645),
            ],
            radii=[0.056, 0.048, 0.042, 0.034],
            sleeve_mat=mats["core"],
            cuff_mat=cuff_mat,
            hand_mat=mats["core"],
            smooth=False,
        )
    torso_parts.append(left_arm)

    grip_pt = (0.286, -0.108, 0.865)
    right_arm = create_sculpted_arm(
        f"{prefix}_RightArm",
        points=[
            (0.205, -0.005, 0.980),
            (0.255, -0.032, 0.895),
            (0.276, -0.075, 0.868),
            (0.282, -0.098, 0.865),
        ],
        radii=[0.058, 0.050, 0.042, 0.035],
        sleeve_mat=mats["core"],
        cuff_mat=cuff_mat,
        hand_mat=mats["core"],
        smooth=(canon == "white"),
        fist_radius=0.038,
    )

    head_parts = _build_split_mitre_head(prefix, canon, mats)
    weapon_parts = _build_bishop_staff(prefix, canon, mats, grip_pt)

    armature = create_piece_armature(
        name=f"{prefix}_Armature",
        base_top=0.25,
        torso_top=1.08,
        total_height=target_h,
        arm_origin=(0.205, -0.005, 0.980),
        weapon_pivot=grip_pt,
        weapon_tip=(grip_pt[0] + 0.05, grip_pt[1] - 0.01, 1.65),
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
        "id": f"{canon}_bishop",
        "theme": canon,
        "pieceType": "bishop",
        "label": PIECE_METADATA["bishop"]["label"],
        "themeLabel": THEME_LABELS[canon],
        "targetHeight": target_h,
        "animations": clips,
        "bbox_blender": bbox,
    }
    return armature, [skinned_mesh], meta
