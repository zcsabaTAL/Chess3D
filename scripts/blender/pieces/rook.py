"""Chess3D Rook generator for White (Human Artisanal) and Black (Human x AI Symbiote).

Concept reference: `assets/concepts/02_rook.png`
Target height: 1.45 Y-up units.
"""

from __future__ import annotations

import math
from typing import Any, Callable, Sequence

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
    create_helix_ribbon,
    create_lathed_mesh,
    create_octahedron,
    create_piece_armature,
    get_theme_materials,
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


def _create_bmesh_tube(
    name: str,
    points: Sequence[tuple[float, float, float]],
    radius: float,
    sides: int = 8,
    radius_profile: Sequence[float] | None = None,
    material: bpy.types.Material | None = None,
    smooth: bool = True,
    uv_scale: float = 2.0,
    cap_ends: bool = True,
) -> bpy.types.Object:
    """Sweep a twist-free parallel-transport circular/polygonal tube along 3D points."""
    if len(points) < 2:
        raise ValueError(f"_create_bmesh_tube({name!r}) requires at least 2 points.")

    pts = [Vector(p) for p in points]
    n_pts = len(pts)

    # Compute smooth tangents at every control point
    tangents: list[Vector] = []
    for i in range(n_pts):
        if i == 0:
            t_vec = pts[1] - pts[0]
        elif i == n_pts - 1:
            t_vec = pts[-1] - pts[-2]
        else:
            t_vec = pts[i + 1] - pts[i - 1]
        if t_vec.length < 1e-7:
            t_vec = tangents[-1] if tangents else Vector((0.0, 0.0, 1.0))
        else:
            t_vec = t_vec.normalized()
        tangents.append(t_vec)

    # Parallel-transport (Bishop) frame to avoid sudden flips along vertical curves
    t0 = tangents[0]
    ref = Vector((1.0, 0.0, 0.0)) if abs(t0.x) < 0.85 else Vector((0.0, 1.0, 0.0))
    n_vec = (ref - t0 * ref.dot(t0)).normalized()
    b_vec = t0.cross(n_vec).normalized()

    frames: list[tuple[Vector, Vector]] = [(n_vec, b_vec)]
    for i in range(1, n_pts):
        t_prev = tangents[i - 1]
        t_curr = tangents[i]
        rot_axis = t_prev.cross(t_curr)
        sin_a = rot_axis.length
        cos_a = max(-1.0, min(1.0, t_prev.dot(t_curr)))
        if sin_a > 1e-6:
            angle = math.atan2(sin_a, cos_a)
            rot_m = Matrix.Rotation(angle, 3, rot_axis.normalized())
            n_vec = (rot_m @ n_vec).normalized()
        n_vec = (n_vec - t_curr * n_vec.dot(t_curr)).normalized()
        b_vec = t_curr.cross(n_vec).normalized()
        frames.append((n_vec, b_vec))

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    arc_len = [0.0]
    for i in range(1, n_pts):
        arc_len.append(arc_len[-1] + (pts[i] - pts[i - 1]).length)
    total_len = max(arc_len[-1], 1e-5)

    rings: list[list[bmesh.types.BMVert]] = []
    for i in range(n_pts):
        r_mult = float(radius_profile[i]) if (radius_profile is not None and i < len(radius_profile)) else 1.0
        r_i = max(1e-5, radius * r_mult)
        nv, bv = frames[i]
        p = pts[i]
        ring: list[bmesh.types.BMVert] = []
        for s in range(sides):
            ang = (2.0 * math.pi * s) / sides
            offset = (nv * math.cos(ang) + bv * math.sin(ang)) * r_i
            ring.append(bm.verts.new(p + offset))
        rings.append(ring)

    for i in range(n_pts - 1):
        r0 = rings[i]
        r1 = rings[i + 1]
        v0 = (arc_len[i] / total_len) * uv_scale
        v1 = (arc_len[i + 1] / total_len) * uv_scale
        for s in range(sides):
            sn = (s + 1) % sides
            u0 = (s / sides) * uv_scale
            u1 = ((s + 1) / sides) * uv_scale
            try:
                face = bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
            except ValueError:
                continue
            for loop, uv in zip(face.loops, ((u0, v0), (u1, v0), (u1, v1), (u0, v1))):
                loop[uv_layer].uv = uv

    if cap_ends:
        c0 = bm.verts.new(pts[0])
        for s in range(sides):
            sn = (s + 1) % sides
            try:
                face = bm.faces.new((c0, rings[0][sn], rings[0][s]))
                for loop in face.loops:
                    loop[uv_layer].uv = (0.5, 0.0)
            except ValueError:
                pass
        c1 = bm.verts.new(pts[-1])
        for s in range(sides):
            sn = (s + 1) % sides
            try:
                face = bm.faces.new((c1, rings[-1][s], rings[-1][sn]))
                for loop in face.loops:
                    loop[uv_layer].uv = (0.5, uv_scale)
            except ValueError:
                pass

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    link_object(obj)
    set_smooth(obj, smooth)
    assign_material(obj, material)
    return obj


def _create_sculpted_relief_rose(
    name: str,
    center: tuple[float, float, float],
    radius: float = 0.048,
    layers: int = 3,
    petals_per_layer: int = 6,
    open_factor: float = 0.70,
    material: bpy.types.Material | None = None,
    orientation: tuple[float, float, float] = (0.0, 0.0, 0.0),
    u_divs: int = 5,
    v_divs: int = 4,
) -> bpy.types.Object:
    """Create a classical carved marble relief rose with concentric spiral petals and zero pinch."""
    bm = bmesh.new()
    golden_offset = 2.399963229728653

    # Compact recessed rose-bud heart
    bmesh.ops.create_uvsphere(
        bm,
        u_segments=10,
        v_segments=6,
        radius=radius * 0.22,
        matrix=Matrix.Translation((0.0, 0.0, radius * 0.18)) @ Matrix.Diagonal((1.0, 1.0, 0.95, 1.0)),
    )

    layer_count = max(1, int(layers))
    for layer_idx in range(layer_count):
        lf = (layer_idx + 1) / layer_count  # 0.33 .. 1.0 inner to outer
        count = max(4, int(petals_per_layer + (layer_idx - 1)))
        # Concentric spiral whorl spacing so every petal crescent reads cleanly
        ring_r = radius * (0.18 + 0.36 * lf)
        petal_w = radius * (0.58 + 0.56 * lf)
        petal_l = radius * (0.48 + 0.38 * lf)
        cup = radius * (0.20 - 0.04 * lf)
        curl = radius * (0.10 + 0.20 * lf * open_factor)
        # Flatter bas-relief angle on outer petals, upright tight spiral on inner whorl
        tilt_out = math.radians(24.0 + (34.0 * open_factor + 14.0) * lf)

        for p_idx in range(count):
            theta = (2.0 * math.pi * p_idx) / count + layer_idx * golden_offset
            # Slight tangential spiral overlap around petal axis so whorl twists like a real rose
            xform = (
                Matrix.Rotation(theta, 4, "Z")
                @ Matrix.Translation((0.0, -ring_r, radius * 0.08 * (1.0 - lf)))
                @ Matrix.Rotation(tilt_out, 4, "X")
                @ Matrix.Rotation(math.radians(14.0), 4, "Z")
            )
            grid: list[list[bmesh.types.BMVert]] = []
            for iv in range(v_divs + 1):
                v = iv / v_divs
                # Broad rounded rose-petal crescent profile with strictly non-zero base & tip
                w_profile = 0.28 + 0.72 * math.sin(math.pi * (0.10 + 0.80 * (v ** 0.65)))
                row: list[bmesh.types.BMVert] = []
                for iu in range(u_divs + 1):
                    u = (iu / u_divs) * 2.0 - 1.0
                    x = u * (petal_w * 0.5) * w_profile
                    y = (
                        cup * (1.0 - u * u) * math.sin(math.pi * v)
                        - curl * (v ** 2.4) * (0.30 + 0.70 * u * u)
                    )
                    z = v * petal_l
                    row.append(bm.verts.new(xform @ Vector((x, y, z))))
                grid.append(row)

            for iv in range(v_divs):
                for iu in range(u_divs):
                    try:
                        bm.faces.new(
                            (
                                grid[iv][iu],
                                grid[iv][iu + 1],
                                grid[iv + 1][iu + 1],
                                grid[iv + 1][iu],
                            )
                        )
                    except ValueError:
                        pass

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    link_object(obj)

    mod = obj.modifiers.new(name="Solidify", type="SOLIDIFY")
    mod.thickness = max(0.0028, radius * 0.062)
    mod.offset = 0.0
    bake_mesh_from_evaluated(obj)

    rot_mat = Euler(orientation, "XYZ").to_matrix().to_4x4()
    obj.data.transform(Matrix.Translation(Vector(center)) @ rot_mat)
    obj.data.update()

    add_auto_uv(obj, mode="BOX", scale=3.0)
    set_smooth(obj, True)
    assign_material(obj, material)
    return obj


def _create_carved_surface_leaf(
    name: str,
    surf_fn: Callable[[float, float, float], tuple[float, float, float]],
    ang_base: float,
    z_base: float,
    ang_tip: float,
    z_tip: float,
    half_width_ang: float,
    thickness: float,
    material: bpy.types.Material | None = None,
) -> bpy.types.Object:
    """Create a cupped sculpted marble relief leaf hugging the curved tower shaft."""
    u_steps = 5
    pts_center: list[tuple[float, float, float]] = []
    r_prof: list[float] = []
    for i in range(u_steps + 1):
        t = i / u_steps
        # Gentle organic arch along the leaf spine
        arch = math.sin(math.pi * t) * 0.015
        ang = ang_base + (ang_tip - ang_base) * t + math.copysign(arch, ang_tip - ang_base)
        z = z_base + (z_tip - z_base) * t + 0.006 * math.sin(math.pi * t)
        lift = 0.003 + 0.006 * math.sin(math.pi * t)
        pts_center.append(surf_fn(ang, z, lift))
        w = 0.25 + 0.95 * math.sin(math.pi * (t ** 0.78))
        r_prof.append(w)

    leaf_r = max(thickness, half_width_ang * 0.14)
    return _create_bmesh_tube(
        name,
        pts_center,
        radius=leaf_r,
        sides=6,
        radius_profile=r_prof,
        material=material,
        smooth=True,
        uv_scale=2.5,
    )


def _create_curved_merlon(
    name: str,
    theta_center: float,
    arc_half: float,
    r_inner: float,
    r_outer: float,
    z_bottom: float,
    z_top: float,
    bevel_h: float = 0.009,
    bevel_r: float = 0.006,
    arc_segs: int = 5,
    material: bpy.types.Material | None = None,
) -> bpy.types.Object:
    """Build a curved architectural stone merlon following the circular crown perimeter."""
    z_levels = [
        (z_bottom, r_inner, r_outer, arc_half),
        (z_bottom + bevel_h * 0.6, r_inner - 0.001, r_outer + 0.002, arc_half),
        (z_top - bevel_h, r_inner - 0.001, r_outer + 0.002, arc_half),
        (z_top, r_inner + bevel_r, r_outer - bevel_r, arc_half - 0.032),
    ]
    sections: list[list[tuple[float, float, float]]] = []
    for z, ri, ro, ah in z_levels:
        ring: list[tuple[float, float, float]] = []
        # Outer curved arc from -ah to +ah
        for s in range(arc_segs + 1):
            a = theta_center - ah + (2.0 * ah * s) / arc_segs
            ring.append((ro * math.cos(a), ro * math.sin(a), z))
        # Inner curved arc from +ah back to -ah
        for s in range(arc_segs + 1):
            a = theta_center + ah - (2.0 * ah * s) / arc_segs
            ring.append((ri * math.cos(a), ri * math.sin(a), z))
        sections.append(ring)

    return create_lofted_mesh(
        name,
        sections,
        material=material,
        smooth=True,
        cap_bottom=True,
        cap_top=True,
        uv_scale=2.0,
    )


def _interp_profile(z: float, profile: Sequence[tuple[float, float]]) -> float:
    """Piecewise linear interpolation over sorted `(z, val)` profile tuples."""
    if z <= profile[0][0]:
        return profile[0][1]
    for i in range(len(profile) - 1):
        z0, v0 = profile[i]
        z1, v1 = profile[i + 1]
        if z <= z1:
            t = (z - z0) / max(z1 - z0, 1e-6)
            return v0 * (1.0 - t) + v1 * t
    return profile[-1][1]


def _build_white_rook(
    prefix: str,
    mats: dict[str, bpy.types.Material],
) -> tuple[list[bpy.types.Object], list[bpy.types.Object], list[bpy.types.Object], list[bpy.types.Object]]:
    """Build AAA classical marble Rook matching `02_rook.png` Left."""
    torso_parts: list[bpy.types.Object] = []
    head_parts: list[bpy.types.Object] = []
    arm_parts: list[bpy.types.Object] = []
    weapon_parts: list[bpy.types.Object] = []

    # 1. Smooth, noble classical tapered marble tower shaft (z = 0.23 .. 1.16)
    # Clean carved cylinder with gentle classical entasis taper and torus cornice flare.
    shaft_profile: tuple[tuple[float, float], ...] = (
        (0.230, 0.235),
        (0.260, 0.228),
        (0.360, 0.215),
        (0.540, 0.201),
        (0.740, 0.189),
        (0.920, 0.181),
        (1.035, 0.178),
        (1.060, 0.184),
        (1.088, 0.204),
        (1.112, 0.224),
        (1.138, 0.230),
        (1.160, 0.224),
    )

    def _shaft_r(z: float) -> float:
        return _interp_profile(z, shaft_profile)

    def _surf_pt(angle: float, z: float, dr: float = 0.0) -> tuple[float, float, float]:
        r = _shaft_r(z) + dr
        return (r * math.cos(angle), r * math.sin(angle), z)

    shaft_sections = [
        create_profile_ring((0.0, 0.0, z), r, r, segments=64)
        for z, r in shaft_profile
    ]
    tower_shaft = create_lofted_mesh(
        f"{prefix}_TowerShaft",
        shaft_sections,
        material=mats["core"],
        smooth=True,
        uv_scale=2.0,
    )
    torso_parts.append(tower_shaft)

    # Subtle carved vertical accent panels on Left (-X) and Right (+X) for 360-degree richness
    for side_ang, side_tag in ((math.pi, "L"), (0.0, "R")):
        # Slim double vertical architectural fillet ribs framing a clean side panel
        for d_ang, rib_tag in ((-0.16, "A"), (0.16, "B")):
            rib_pts = [
                _surf_pt(side_ang + d_ang, 0.30 + 0.70 * (i / 14.0), dr=0.0025)
                for i in range(15)
            ]
            r_prof = [0.45 + 0.55 * math.sin(math.pi * (i / 14.0)) ** 0.35 for i in range(15)]
            rib = _create_bmesh_tube(
                f"{prefix}_SidePanelRib_{side_tag}_{rib_tag}",
                rib_pts,
                radius=0.0052,
                sides=6,
                radius_profile=r_prof,
                material=mats["core"],
                smooth=True,
                uv_scale=2.0,
            )
            torso_parts.append(rib)

        # Delicate top & bottom arch fillets capping the side panel
        for z_cap, arch_dir, cap_tag in ((0.99, 1.0, "Top"), (0.31, -1.0, "Bot")):
            arc_pts = []
            for i in range(9):
                t = i / 8.0
                a = side_ang - 0.16 + 0.32 * t
                z = z_cap + arch_dir * 0.032 * math.sin(math.pi * t)
                arc_pts.append(_surf_pt(a, z, dr=0.0025))
            torso_parts.append(
                _create_bmesh_tube(
                    f"{prefix}_SidePanelArch_{side_tag}_{cap_tag}",
                    arc_pts,
                    radius=0.0048,
                    sides=6,
                    material=mats["core"],
                    smooth=True,
                )
            )

    # 2. Rich 3-strand interlaced Celtic/Sujtas relief braid + flared root scrolls + flanking roses
    # Placed on Front (-Y) and Back (+Y)
    for side_sign, tag in ((-1.0, "Front"), (1.0, "Back")):
        center_ang = side_sign * math.pi * 0.5

        # True flat 3-strand Celtic plait: x_k = A*sin(u + phi_k), depth_k = B*sin(2*(u + phi_k))
        # Produces alternating right-over-left and left-over-right chevron crossings like 02_rook.png!
        braid_steps = 40
        braid_cycles = 3.25
        for k in range(3):
            phi_k = (2.0 * math.pi * k) / 3.0
            pts: list[tuple[float, float, float]] = []
            prof: list[float] = []
            for i in range(braid_steps + 1):
                t = i / braid_steps
                z = 0.270 + 0.770 * t
                u = 2.0 * math.pi * braid_cycles * t + phi_k
                # Gentle flare near bottom root (z=0.27..0.44) and subtle taper toward neck
                flare = 1.0 + 0.24 * max(0.0, (0.22 - t) / 0.22) ** 1.4
                ang_off = 0.145 * flare * math.sin(u)
                depth_weave = 0.0058 + 0.0048 * math.sin(2.0 * u)
                pts.append(_surf_pt(center_ang + ang_off, z, dr=depth_weave))
                # Soft pinch at very top and bottom terminations
                end_taper = math.sin(math.pi * min(1.0, max(0.0, t))) ** 0.22
                prof.append(max(0.42, end_taper))

            strand_obj = _create_bmesh_tube(
                f"{prefix}_CelticBraid_{tag}_{k}",
                pts,
                radius=0.0115,
                sides=8,
                radius_profile=prof,
                material=mats["core"],
                smooth=True,
                uv_scale=3.0,
            )
            torso_parts.append(strand_obj)

        # Flared ornamental baroque root scrolls at bottom of the braid (z = 0.28 .. 0.46)
        for lr_sign, lr_tag in ((-1.0, "L"), (1.0, "R")):
            scroll_pts: list[tuple[float, float, float]] = []
            scroll_prof: list[float] = []
            s_steps = 14
            for i in range(s_steps + 1):
                t = i / s_steps
                if t < 0.62:
                    u = t / 0.62
                    ang = center_ang + lr_sign * (0.11 + 0.28 * (u ** 0.85))
                    z = 0.455 - 0.155 * (u ** 1.15)
                else:
                    # Curled volute flourish at the lower outer root tip
                    u = (t - 0.62) / 0.38
                    ca = u * 1.45 * math.pi
                    ang = center_ang + lr_sign * (0.39 + 0.065 * math.sin(ca) - 0.03 * u)
                    z = 0.300 + 0.042 * (1.0 - math.cos(ca))
                scroll_pts.append(_surf_pt(ang, z, dr=0.0065))
                scroll_prof.append(1.0 - 0.48 * t)

            torso_parts.append(
                _create_bmesh_tube(
                    f"{prefix}_RootScroll_{tag}_{lr_tag}",
                    scroll_pts,
                    radius=0.0095,
                    sides=6,
                    radius_profile=scroll_prof,
                    material=mats["core"],
                    smooth=True,
                )
            )

            # Flanking sculpted marble rose blossom (z = 0.66, layers=3, petals_per_layer=6)
            rose_ang = center_ang + lr_sign * 0.50
            rose_z = 0.660
            rose_r_surf = _shaft_r(rose_z) - 0.003
            rose_center = (
                rose_r_surf * math.cos(rose_ang),
                rose_r_surf * math.sin(rose_ang),
                rose_z,
            )
            # Align local +Z outward along surface normal with slight upward tilt to catch key light
            rose_orient = (math.pi * 0.5 - 0.14, 0.0, rose_ang + math.pi * 0.5)
            rose = _create_sculpted_relief_rose(
                f"{prefix}_SculptedRose_{tag}_{lr_tag}",
                center=rose_center,
                radius=0.050,
                layers=3,
                petals_per_layer=6,
                open_factor=0.72,
                material=mats["core"],
                orientation=rose_orient,
                u_divs=5,
                v_divs=4,
            )
            torso_parts.append(rose)

            # Graceful S-curved carved marble stem sweeping from rose down to the base
            stem_pts: list[tuple[float, float, float]] = []
            stem_prof: list[float] = []
            stem_steps = 16
            for i in range(stem_steps + 1):
                t = i / stem_steps
                z = 0.618 - 0.328 * t
                # S-curve sweeping slightly outward then curving back toward base root
                s_curve = 0.08 * math.sin(2.0 * math.pi * t) - 0.07 * t
                ang = rose_ang + lr_sign * s_curve
                stem_pts.append(_surf_pt(ang, z, dr=0.0055))
                stem_prof.append(0.75 + 0.35 * t)

            torso_parts.append(
                _create_bmesh_tube(
                    f"{prefix}_RoseStem_{tag}_{lr_tag}",
                    stem_pts,
                    radius=0.0068,
                    sides=6,
                    radius_profile=stem_prof,
                    material=mats["core"],
                    smooth=True,
                )
            )

            # Two carved marble leaves branching gracefully off each rose stem
            torso_parts.append(
                _create_carved_surface_leaf(
                    f"{prefix}_RoseLeafIn_{tag}_{lr_tag}",
                    _surf_pt,
                    ang_base=rose_ang + lr_sign * 0.01,
                    z_base=0.535,
                    ang_tip=rose_ang - lr_sign * 0.16,
                    z_tip=0.595,
                    half_width_ang=0.055,
                    thickness=0.0072,
                    material=mats["core"],
                )
            )
            torso_parts.append(
                _create_carved_surface_leaf(
                    f"{prefix}_RoseLeafOut_{tag}_{lr_tag}",
                    _surf_pt,
                    ang_base=rose_ang + lr_sign * 0.03,
                    z_base=0.455,
                    ang_tip=rose_ang + lr_sign * 0.21,
                    z_tip=0.525,
                    half_width_ang=0.055,
                    thickness=0.0072,
                    material=mats["core"],
                )
            )

    # 3. Graceful tight-wrapped 5-line golden musical staff ribbon (Mat_White_Gold)
    # Continuous 1.66-turn helix starting cleanly behind the left base, crossing lower front
    # diagonally (z~0.44), sweeping behind mid-roses (leaving front roses & braid unobstructed),
    # then sweeping diagonally up across the upper neck and over the cornice (z~1.05..1.20).
    ribbon_z_start = 0.270
    ribbon_z_end = 1.210
    ribbon_turns = 1.66
    t_front_lower = 0.200
    ribbon_phase = -math.pi * 0.5 - 2.0 * math.pi * ribbon_turns * t_front_lower

    def _staff_r(t: float) -> float:
        z_here = ribbon_z_start + (ribbon_z_end - ribbon_z_start) * t
        # Sample maximum shaft/cornice radius across the vertical ribbon span so none of the
        # 5 parallel golden wires ever clips into the flared marble cornice!
        r_lo = _shaft_r(max(0.230, z_here - 0.044))
        r_mid = _shaft_r(min(1.160, z_here))
        r_hi = _shaft_r(min(1.160, z_here + 0.044))
        return max(r_lo, r_mid, r_hi) + 0.011

    staff_ribbon = create_helix_ribbon(
        f"{prefix}_MusicalStaff",
        radius_fn=_staff_r,
        z_start=ribbon_z_start,
        z_end=ribbon_z_end,
        turns=ribbon_turns,
        lines=5,
        line_radius=0.0050,
        material=mats["accent"],
        steps_per_turn=72,
        phase=ribbon_phase,
        ribbon_height=0.088,
    )
    torso_parts.append(staff_ribbon)

    # 4. Crenellated marble crown + delicate carved scroll-work frieze arches (head bone)
    crown_frieze = create_lathed_mesh(
        f"{prefix}_CrownFrieze",
        [
            (0.214, 1.135),
            (0.232, 1.152),
            (0.228, 1.170),
            (0.220, 1.180),
            (0.218, 1.232),
            (0.148, 1.232),
            (0.142, 1.165),
            (0.010, 1.155),
        ],
        segments=64,
        smooth=True,
        material=mats["core"],
    )
    head_parts.append(crown_frieze)

    # 6 curved sculpted marble merlons placed so dead front (-Y = 270 deg) is an open embrasure
    # cleanly framing the glowing chalice and amber flame, just like 02_rook.png!
    merlon_count = 6
    for m_idx in range(merlon_count):
        theta = (2.0 * math.pi * m_idx) / merlon_count
        merlon = _create_curved_merlon(
            f"{prefix}_Merlon_{m_idx}",
            theta_center=theta,
            arc_half=0.285,
            r_inner=0.148,
            r_outer=0.222,
            z_bottom=1.226,
            z_top=1.312,
            bevel_h=0.010,
            bevel_r=0.006,
            arc_segs=5,
            material=mats["core"],
        )
        head_parts.append(merlon)

        # Delicate carved baroque twin scroll-work volutes under each embrasure (z=1.17..1.23)
        embrasure_ang = theta + math.pi / merlon_count
        for v_sign, v_tag in ((-1.0, "L"), (1.0, "R")):
            v_pts: list[tuple[float, float, float]] = []
            v_prof: list[float] = []
            v_steps = 11
            for i in range(v_steps + 1):
                t = i / v_steps
                if t < 0.65:
                    u = t / 0.65
                    a = embrasure_ang + v_sign * (0.015 + 0.165 * u)
                    z = 1.174 + 0.044 * math.sin(math.pi * 0.55 * u)
                else:
                    u = (t - 0.65) / 0.35
                    ca = u * 1.35 * math.pi
                    a = embrasure_ang + v_sign * (0.180 + 0.032 * math.sin(ca) - 0.018 * u)
                    z = 1.216 - 0.018 * (1.0 - math.cos(ca))
                r_v = 0.223 + 0.003 * math.sin(math.pi * t)
                v_pts.append((r_v * math.cos(a), r_v * math.sin(a), z))
                v_prof.append(0.95 - 0.45 * t)

            head_parts.append(
                _create_bmesh_tube(
                    f"{prefix}_CrownScroll_{m_idx}_{v_tag}",
                    v_pts,
                    radius=0.0065,
                    sides=6,
                    radius_profile=v_prof,
                    material=mats["core"],
                    smooth=True,
                )
            )

    # 5. Recessed warm golden chalice brazier (weapon_arm) + sculpted amber flame (weapon)
    brazier = create_lathed_mesh(
        f"{prefix}_FlameBrazier",
        [
            (0.052, 1.162),
            (0.106, 1.202),
            (0.128, 1.246),
            (0.114, 1.252),
            (0.095, 1.236),
            (0.072, 1.200),
            (0.010, 1.190),
        ],
        segments=32,
        smooth=True,
        material=mats["accent"],
    )
    arm_parts.append(brazier)

    # Graceful multi-tongue glowing amber flame rising out of the chalice (z = 1.21 .. 1.45)
    flame_defs = [
        # (offset_x, offset_y, base_r, height, sway_x, sway_y)
        (0.000, 0.000, 0.064, 0.240, 0.014, -0.008),
        (0.034, -0.018, 0.038, 0.175, -0.014, 0.012),
        (-0.032, -0.016, 0.036, 0.168, 0.016, 0.010),
        (0.012, 0.032, 0.035, 0.160, -0.010, -0.014),
        (-0.022, 0.024, 0.032, 0.145, 0.012, -0.010),
    ]
    for f_idx, (fx, fy, fr, fh, sx, sy) in enumerate(flame_defs):
        f_pts: list[tuple[float, float, float]] = []
        f_prof: list[float] = []
        f_steps = 12
        for i in range(f_steps + 1):
            t = i / f_steps
            z = 1.210 + fh * t
            x = fx + sx * math.sin(1.65 * math.pi * t) * (t ** 0.7)
            y = fy + sy * math.sin(1.35 * math.pi * t) * (t ** 0.7)
            f_pts.append((x, y, z))
            # Teardrop base swelling slightly then tapering to a delicate flame lick
            prof = (0.72 + 0.34 * math.sin(math.pi * min(1.0, t * 2.2))) * ((1.0 - t) ** 0.85)
            f_prof.append(max(0.05, prof))

        tongue = _create_bmesh_tube(
            f"{prefix}_FlameTongue_{f_idx}",
            f_pts,
            radius=fr,
            sides=10,
            radius_profile=f_prof,
            material=mats["glow"],
            smooth=True,
            uv_scale=1.5,
        )
        weapon_parts.append(tongue)

    return torso_parts, head_parts, arm_parts, weapon_parts


def _make_black_rook_materials(
    base_mats: dict[str, bpy.types.Material],
) -> dict[str, bpy.types.Material]:
    """Build Bloom-calibrated, concept-accurate materials specifically for Black Rook (`02_rook.png`).

    Key visual fixes for Three.js HDR + UnrealBloomPass:
    - `carved_steel`: brighter cool gunmetal-titanium (#566C82) so 3-strand Celtic knotwork
      catches crisp sculptural highlights against the deep ink-obsidian piers.
    - `wave_glow`: calibrated cyan (Emission 1.35) so the 5-line oscilloscope ribbon glows
      cleanly without blowing out into white glare.
    - `circuit_wire`: subtle deep-teal inlay (Emission 0.98) for hairline PCB edge traces.
    - `crystal_face` / `crystal_edge`: faceted translucent-look teal core (0.58) framed by
      crisp bright cyan lattice edges (1.42) so every geometric facet reads cleanly.
    """
    from ..common.materials import hex_to_linear_rgba

    def _make_mat(
        name: str,
        base_hex: str,
        metallic: float,
        roughness: float,
        emit_hex: str | None = None,
        emit_strength: float = 0.0,
    ) -> bpy.types.Material:
        existing = bpy.data.materials.get(name)
        if existing is not None:
            bpy.data.materials.remove(existing, do_unlink=True)
        m = bpy.data.materials.new(name=name)
        m.use_nodes = True
        bsdf = m.node_tree.nodes.get("Principled BSDF")
        bsdf.inputs["Base Color"].default_value = hex_to_linear_rgba(base_hex)
        bsdf.inputs["Metallic"].default_value = metallic
        bsdf.inputs["Roughness"].default_value = roughness
        if "Specular IOR Level" in bsdf.inputs:
            bsdf.inputs["Specular IOR Level"].default_value = 0.62
        if emit_hex is not None and emit_strength > 0.0:
            bsdf.inputs["Emission Color"].default_value = hex_to_linear_rgba(emit_hex)
            bsdf.inputs["Emission Strength"].default_value = emit_strength
        return m

    return {
        **base_mats,
        "carved_steel": _make_mat(
            "Mat_Black_Rook_CarvedSteel",
            base_hex="#5A728A",
            metallic=0.86,
            roughness=0.25,
            emit_hex="#1A3242",
            emit_strength=0.14,
        ),
        "dark_trim": _make_mat(
            "Mat_Black_Rook_DarkTrim",
            base_hex="#2B3746",
            metallic=0.80,
            roughness=0.28,
        ),
        "wave_glow": _make_mat(
            "Mat_Black_Rook_WaveGlow",
            base_hex="#1CE6DC",
            metallic=0.15,
            roughness=0.22,
            emit_hex="#29F0E2",
            emit_strength=1.35,
        ),
        "circuit_wire": _make_mat(
            "Mat_Black_Rook_CircuitWire",
            base_hex="#14B8B0",
            metallic=0.45,
            roughness=0.26,
            emit_hex="#1DD9CC",
            emit_strength=0.98,
        ),
        "crystal_face": _make_mat(
            "Mat_Black_Rook_CrystalFace",
            base_hex="#0B4F5A",
            metallic=0.25,
            roughness=0.14,
            emit_hex="#139CA8",
            emit_strength=0.58,
        ),
        "crystal_edge": _make_mat(
            "Mat_Black_Rook_CrystalEdge",
            base_hex="#5AF9F0",
            metallic=0.15,
            roughness=0.18,
            emit_hex="#3CF5E8",
            emit_strength=1.42,
        ),
    }


def _create_black_rook_pedestal(
    prefix: str,
    mats: dict[str, bpy.types.Material],
) -> bpy.types.Object:
    """Build sleek sculpted obsidian ogee pedestal matching `02_rook.png` (NO glowing neon base ring)."""
    r = 0.352
    h = 0.240
    profile = [
        (r * 0.94, 0.000 * h),
        (r * 1.00, 0.055 * h),
        (r * 1.00, 0.195 * h),
        (r * 0.92, 0.275 * h),
        (r * 0.87, 0.365 * h),
        (r * 0.90, 0.445 * h),
        (r * 0.81, 0.545 * h),
        (r * 0.72, 0.680 * h),
        (r * 0.74, 0.785 * h),
        (r * 0.67, 0.885 * h),
        (r * 0.63, 0.955 * h),
        (r * 0.59, 1.000 * h),
    ]
    body = create_lathed_mesh(
        f"{prefix}_ObsidianPedestalBody",
        profile,
        segments=48,
        smooth=True,
        material=mats["core"],
    )
    # Subtle dark gunmetal trim fillet (non-glowing) catching rim light cleanly
    trim = create_lathed_mesh(
        f"{prefix}_PedestalTrim",
        [
            (r * 0.715, 0.755 * h),
            (r * 0.748, 0.785 * h),
            (r * 0.715, 0.815 * h),
        ],
        segments=48,
        smooth=True,
        material=mats["dark_trim"],
        cap_bottom=False,
        cap_top=False,
    )
    from ..common.geometry import join_objects
    return join_objects([body, trim], f"{prefix}_Pedestal")


def _build_black_rook(
    prefix: str,
    mats: dict[str, bpy.types.Material],
) -> tuple[list[bpy.types.Object], list[bpy.types.Object], list[bpy.types.Object], list[bpy.types.Object]]:
    """Build AAA 4-pier split obsidian monolith Rook matching `02_rook.png` Right.

    Faithfully reproduces:
    - Wide hollow see-through central architectural shaft framed by 4 chamfered obsidian piers
    - Bold sculpted 3-strand gunmetal-steel Celtic interlace relief clearly readable in Three.js
    - Hairline subtle cyan neural-circuit veins tucked cleanly along pier flanks (no bloom wash)
    - Razor-sharp asymmetrically beveled obsidian turret blades framing a faceted geodesic crystal
    - Gossamer 5-line glowing cyan audio-waveform spectrogram ribbon + subtle inner crown collar
    """
    torso_parts: list[bpy.types.Object] = []
    head_parts: list[bpy.types.Object] = []
    arm_parts: list[bpy.types.Object] = []
    weapon_parts: list[bpy.types.Object] = []

    # 1. 4 sleek razor-sharp split obsidian monolith piers (z = 0.23 .. 1.12)
    # Placed at 45, 135, 225, 315 deg with sleeker width so the central hollow void reads
    # dramatically from BOTH dead-front AND 3/4 Inspector camera angles!
    pillar_angles = (math.pi * 0.25, math.pi * 0.75, math.pi * 1.25, math.pi * 1.75)

    # (z, r_inner, r_outer, half_w_inner, half_w_outer)
    pier_specs = (
        (0.230, 0.106, 0.226, 0.038, 0.072),
        (0.295, 0.100, 0.214, 0.036, 0.066),
        (0.480, 0.094, 0.200, 0.034, 0.061),
        (0.720, 0.088, 0.186, 0.032, 0.057),
        (0.960, 0.084, 0.174, 0.030, 0.054),
        (1.035, 0.086, 0.178, 0.032, 0.056),
        (1.090, 0.096, 0.206, 0.040, 0.070),
        (1.125, 0.104, 0.218, 0.044, 0.075),
    )
    pier_outer_prof = [(s[0], s[2]) for s in pier_specs]
    pier_hw_prof = [(s[0], s[4]) for s in pier_specs]

    for p_idx, theta in enumerate(pillar_angles):
        cos_t = math.cos(theta)
        sin_t = math.sin(theta)
        rad_dir = Vector((cos_t, sin_t, 0.0))
        tan_dir = Vector((-sin_t, cos_t, 0.0))

        # 8-vertex sharply chamfered obsidian monolith cross-section
        pier_sections: list[list[tuple[float, float, float]]] = []
        for z, ri, ro, wi, wo in pier_specs:
            cham_r = 0.011
            cham_w = 0.009
            pts = [
                rad_dir * ri - tan_dir * (wi - cham_w * 0.6) + Vector((0, 0, z)),
                rad_dir * (ri + cham_r) - tan_dir * (wi + 0.004) + Vector((0, 0, z)),
                rad_dir * (ro - cham_r) - tan_dir * (wo + 0.004) + Vector((0, 0, z)),
                rad_dir * ro - tan_dir * (wo - cham_w) + Vector((0, 0, z)),
                rad_dir * ro + tan_dir * (wo - cham_w) + Vector((0, 0, z)),
                rad_dir * (ro - cham_r) + tan_dir * (wo + 0.004) + Vector((0, 0, z)),
                rad_dir * (ri + cham_r) + tan_dir * (wi + 0.004) + Vector((0, 0, z)),
                rad_dir * ri + tan_dir * (wi - cham_w * 0.6) + Vector((0, 0, z)),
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

        def _pier_face_pt(
            z_val: float,
            t_off: float,
            r_extra: float = 0.0,
            _rad: Vector = rad_dir,
            _tan: Vector = tan_dir,
        ) -> tuple[float, float, float]:
            ro_z = _interp_profile(z_val, pier_outer_prof) + r_extra
            p = _rad * ro_z + _tan * t_off + Vector((0.0, 0.0, z_val))
            return (p.x, p.y, p.z)

        # Bold 3-strand sculpted gunmetal-steel Celtic interlace relief on every pier face!
        # Same true over-under math as White Rook's braid, sculpted in cool gunmetal titanium
        # so it gleams sharply against the obsidian face in Three.js!
        braid_steps = 40
        braid_cycles = 2.75
        for k in range(3):
            phi_k = (2.0 * math.pi * k) / 3.0
            b_pts: list[tuple[float, float, float]] = []
            b_prof: list[float] = []
            for i in range(braid_steps + 1):
                t = i / braid_steps
                z = 0.300 + 0.680 * t
                hw = _interp_profile(z, pier_hw_prof) * 0.56
                u = 2.0 * math.pi * braid_cycles * t + phi_k
                t_off = hw * math.sin(u)
                # Deep, sculptural over-under weave protruding cleanly out of the pier face
                r_weave = 0.0052 + 0.0044 * math.sin(2.0 * u)
                b_pts.append(_pier_face_pt(z, t_off, r_extra=r_weave))
                end_taper = math.sin(math.pi * min(1.0, max(0.0, t))) ** 0.20
                b_prof.append(max(0.45, end_taper))

            torso_parts.append(
                _create_bmesh_tube(
                    f"{prefix}_PierCelticBraid_{p_idx}_{k}",
                    b_pts,
                    radius=0.0080,
                    sides=6,
                    radius_profile=b_prof,
                    material=mats["carved_steel"],
                    smooth=False,
                    uv_scale=2.5,
                )
            )

        # Crisp raised gunmetal architectural bevel borders framing each pier face
        for e_sign, e_tag in ((-1.0, "L"), (1.0, "R")):
            edge_pts = []
            for i in range(13):
                zf = 0.255 + 0.775 * (i / 12.0)
                hw_e = _interp_profile(zf, pier_hw_prof) - 0.0085
                edge_pts.append(_pier_face_pt(zf, e_sign * hw_e, r_extra=0.0038))
            torso_parts.append(
                _create_bmesh_tube(
                    f"{prefix}_PierBevelFrame_{p_idx}_{e_tag}",
                    edge_pts,
                    radius=0.0042,
                    sides=4,
                    material=mats["carved_steel"],
                    smooth=False,
                )
            )

            # Subtle, hairline cyan neural-circuit edge traces (r=0.0015, low bloom!)
            # Tucked along the lower root flare & upper shoulder edges, leaving the Celtic braid clean
            low_trace = [
                _pier_face_pt(0.252, e_sign * 0.044, r_extra=0.0022),
                _pier_face_pt(0.320, e_sign * 0.040, r_extra=0.0022),
                _pier_face_pt(0.385, e_sign * 0.030, r_extra=0.0022),
                _pier_face_pt(0.450, e_sign * 0.036, r_extra=0.0022),
            ]
            torso_parts.append(
                _create_bmesh_tube(
                    f"{prefix}_PierCircuitLow_{p_idx}_{e_tag}",
                    low_trace,
                    radius=0.0016,
                    sides=4,
                    material=mats["circuit_wire"],
                    smooth=False,
                )
            )

            up_trace = [
                _pier_face_pt(0.840, e_sign * 0.032, r_extra=0.0022),
                _pier_face_pt(0.915, e_sign * 0.028, r_extra=0.0022),
                _pier_face_pt(0.985, e_sign * 0.034, r_extra=0.0022),
                _pier_face_pt(1.045, e_sign * 0.026, r_extra=0.0022),
            ]
            torso_parts.append(
                _create_bmesh_tube(
                    f"{prefix}_PierCircuitUp_{p_idx}_{e_tag}",
                    up_trace,
                    radius=0.0015,
                    sides=4,
                    material=mats["circuit_wire"],
                    smooth=False,
                )
            )

    # Recessed dark-steel inner structural tie rings at base and upper neck of the hollow shaft
    for r_idx, (rz, rr) in enumerate(((0.248, 0.162), (1.095, 0.152))):
        tie = create_lathed_mesh(
            f"{prefix}_TieRing_{r_idx}",
            [
                (rr - 0.022, rz - 0.015),
                (rr + 0.018, rz - 0.011),
                (rr + 0.018, rz + 0.011),
                (rr - 0.022, rz + 0.015),
            ],
            segments=8,
            smooth=False,
            material=mats["dark_trim"],
            cap_bottom=False,
            cap_top=False,
        )
        torso_parts.append(tie)

    # 2. Crisp, Bloom-calibrated 5-line cyan audio-waveform ribbon + 136 fine oscilloscope bars
    # Sweeps gracefully around the waist (z = 0.34 .. 1.16, 1.95 turns) matching `02_rook.png`!
    wave_z_start = 0.335
    wave_z_end = 1.155
    wave_turns = 1.95
    t_front_hero = 0.295
    wave_phase = -math.pi * 0.5 - 2.0 * math.pi * wave_turns * t_front_hero

    def _wave_r(t: float) -> float:
        base = 0.236 * (1.0 - t) + 0.214 * t
        swell = 0.040 * math.exp(-((t - 0.32) / 0.22) ** 2)
        crown_tuck = -0.018 * max(0.0, (t - 0.78) / 0.22) ** 1.2
        return base + swell + crown_tuck

    waveform_ribbon = create_helix_ribbon(
        f"{prefix}_AudioWaveformRibbon",
        radius_fn=_wave_r,
        z_start=wave_z_start,
        z_end=wave_z_end,
        turns=wave_turns,
        lines=5,
        line_radius=0.0018,
        material=mats["wave_glow"],
        steps_per_turn=76,
        phase=wave_phase,
        ribbon_height=0.068,
        waveform_amp=0.0,
    )
    torso_parts.append(waveform_ribbon)

    # 136 razor-fine vertical oscilloscope spectrogram pulse bars inside the 5-line ribbon
    eq_bm = bmesh.new()
    eq_count = 136
    for i in range(eq_count):
        t = (i + 0.5) / eq_count
        th = wave_phase + 2.0 * math.pi * wave_turns * t
        r = _wave_r(t)
        z = wave_z_start + (wave_z_end - wave_z_start) * t

        env = math.sin(math.pi * t) ** 0.35
        burst = 0.45 + 0.55 * math.sin(t * 13.0 * math.pi + 0.25)
        carrier = abs(
            0.52 * math.sin(t * 59.0 * math.pi)
            + 0.30 * math.cos(t * 97.0 * math.pi + 0.7)
            + 0.18 * math.sin(t * 149.0 * math.pi)
        )
        bar_h = max(0.009, (0.012 + 0.062 * (0.20 + 0.80 * burst) * carrier) * env)

        rot_m = Matrix.Rotation(th, 4, "Z")
        xform = (
            Matrix.Translation((r * math.cos(th), r * math.sin(th), z))
            @ rot_m
            @ Matrix.Diagonal((0.0024, 0.0019, bar_h, 1.0))
        )
        bmesh.ops.create_cube(eq_bm, size=1.0, matrix=xform)

    bmesh.ops.recalc_face_normals(eq_bm, faces=eq_bm.faces)
    eq_mesh = bpy.data.meshes.new(f"{prefix}_WaveformBars_Mesh")
    eq_bm.to_mesh(eq_mesh)
    eq_bm.free()
    eq_obj = bpy.data.objects.new(f"{prefix}_WaveformBars", eq_mesh)
    link_object(eq_obj)
    add_auto_uv(eq_obj, mode="BOX", scale=3.0)
    set_smooth(eq_obj, False)
    assign_material(eq_obj, mats["wave_glow"])
    torso_parts.append(eq_obj)

    # 3. Razor-sharp asymmetrically beveled obsidian turret blades (head bone, z=1.10..1.36)
    # Matches the iconic split diagonal-sloped architectural crown in `02_rook.png`!
    for p_idx, theta in enumerate(pillar_angles):
        cos_t = math.cos(theta)
        sin_t = math.sin(theta)
        rad_dir = Vector((cos_t, sin_t, 0.0))
        tan_dir = Vector((-sin_t, cos_t, 0.0))

        # Flared faceted crown collar atop each pier (z = 1.10 .. 1.215)
        base_specs = (
            (1.100, 0.104, 0.214, 0.048, 0.078),
            (1.148, 0.112, 0.232, 0.058, 0.094),
            (1.215, 0.116, 0.230, 0.060, 0.094),
        )
        base_sections: list[list[tuple[float, float, float]]] = []
        for z, ri, ro, wi, wo in base_specs:
            cr = 0.010
            cw = 0.009
            pts = [
                rad_dir * ri - tan_dir * (wi - cw * 0.6) + Vector((0, 0, z)),
                rad_dir * (ri + cr) - tan_dir * (wi + 0.004) + Vector((0, 0, z)),
                rad_dir * (ro - cr) - tan_dir * (wo + 0.004) + Vector((0, 0, z)),
                rad_dir * ro - tan_dir * (wo - cw) + Vector((0, 0, z)),
                rad_dir * ro + tan_dir * (wo - cw) + Vector((0, 0, z)),
                rad_dir * (ro - cr) + tan_dir * (wo + 0.004) + Vector((0, 0, z)),
                rad_dir * (ri + cr) + tan_dir * (wi + 0.004) + Vector((0, 0, z)),
                rad_dir * ri + tan_dir * (wi - cw * 0.6) + Vector((0, 0, z)),
            ]
            base_sections.append([tuple(p) for p in pts])

        head_parts.append(
            create_lofted_mesh(
                f"{prefix}_TurretBase_{p_idx}",
                base_sections,
                material=mats["core"],
                smooth=False,
                uv_scale=2.0,
            )
        )

        # Mirror asymmetry left/right across the front gap so the crown frames the crystal symmetrically!
        # Piers 0 & 2 vs 1 & 3 mirror their inner sloped blade toward the cardinal center-lines.
        mirror = 1.0 if p_idx in (0, 2) else -1.0

        # A) Sleek tall outer rectangular blade fin (sharp chamfered monolith, z = 1.21 .. 1.355)
        ta0, ta1 = (0.022 * mirror, 0.092 * mirror)
        if ta0 > ta1:
            ta0, ta1 = ta1, ta0
        outer_specs = (
            (1.208, 0.132, 0.230, ta0, ta1),
            (1.310, 0.140, 0.228, ta0 + 0.002, ta1 - 0.002),
            (1.355, 0.148, 0.222, ta0 + 0.006, ta1 - 0.006),
        )
        outer_secs: list[list[tuple[float, float, float]]] = []
        for z, r_in, r_out, ta, tb in outer_specs:
            outer_secs.append([
                tuple(rad_dir * r_in + tan_dir * (ta + 0.004) + Vector((0, 0, z))),
                tuple(rad_dir * (r_in + 0.005) + tan_dir * ta + Vector((0, 0, z))),
                tuple(rad_dir * (r_out - 0.005) + tan_dir * ta + Vector((0, 0, z))),
                tuple(rad_dir * r_out + tan_dir * (ta + 0.004) + Vector((0, 0, z))),
                tuple(rad_dir * r_out + tan_dir * (tb - 0.004) + Vector((0, 0, z))),
                tuple(rad_dir * (r_out - 0.005) + tan_dir * tb + Vector((0, 0, z))),
                tuple(rad_dir * (r_in + 0.005) + tan_dir * tb + Vector((0, 0, z))),
                tuple(rad_dir * r_in + tan_dir * (tb - 0.004) + Vector((0, 0, z))),
            ])
        head_parts.append(
            create_lofted_mesh(
                f"{prefix}_TurretOuterBlade_{p_idx}",
                outer_secs,
                material=mats["core"],
                smooth=False,
                uv_scale=2.0,
            )
        )

        # B) Dramatic diagonal-beveled inner spire blade leaning sharply around the hollow crystal well!
        # Separated from the outer blade by a crisp deep vertical notch (matching `02_rook.png`!).
        tb0, tb1 = (-0.088 * mirror, -0.014 * mirror)
        if tb0 > tb1:
            tb0, tb1 = tb1, tb0
        # Bevel the inner-most edge sharply upward to a sleek angled chisel tip at z = 1.352
        inner_tip_a = tb0 + 0.016 if mirror > 0 else tb0 + 0.004
        inner_tip_b = tb1 - 0.004 if mirror > 0 else tb1 - 0.016
        inner_specs = (
            (1.208, 0.118, 0.224, tb0, tb1),
            (1.292, 0.124, 0.218, tb0 + 0.004, tb1 - 0.004),
            (1.352, 0.136, 0.205, inner_tip_a, inner_tip_b),
        )
        inner_secs: list[list[tuple[float, float, float]]] = []
        for z, r_in, r_out, ta, tb in inner_specs:
            inner_secs.append([
                tuple(rad_dir * r_in + tan_dir * (ta + 0.004) + Vector((0, 0, z))),
                tuple(rad_dir * (r_in + 0.005) + tan_dir * ta + Vector((0, 0, z))),
                tuple(rad_dir * (r_out - 0.005) + tan_dir * ta + Vector((0, 0, z))),
                tuple(rad_dir * r_out + tan_dir * (ta + 0.004) + Vector((0, 0, z))),
                tuple(rad_dir * r_out + tan_dir * (tb - 0.004) + Vector((0, 0, z))),
                tuple(rad_dir * (r_out - 0.005) + tan_dir * tb + Vector((0, 0, z))),
                tuple(rad_dir * (r_in + 0.005) + tan_dir * tb + Vector((0, 0, z))),
                tuple(rad_dir * r_in + tan_dir * (tb - 0.004) + Vector((0, 0, z))),
            ])
        head_parts.append(
            create_lofted_mesh(
                f"{prefix}_TurretInnerBlade_{p_idx}",
                inner_secs,
                material=mats["core"],
                smooth=False,
                uv_scale=2.0,
            )
        )

    # Crisp 3-line horizontal glowing cyan energy collar tucked inside the upper crown embrasures
    # (visible right through the front slot below the floating diamond, matching `02_rook.png`!)
    for c_idx, cz in enumerate((1.148, 1.168, 1.188)):
        collar_ring = create_lathed_mesh(
            f"{prefix}_CrownCyanCollar_{c_idx}",
            [
                (0.146, cz - 0.0022),
                (0.152, cz - 0.0014),
                (0.152, cz + 0.0014),
                (0.146, cz + 0.0022),
            ],
            segments=32,
            smooth=False,
            material=mats["wave_glow"],
            cap_bottom=False,
            cap_top=False,
        )
        head_parts.append(collar_ring)

    # 4. Hovering faceted gunmetal/silver-obsidian inner core (z=0.66, weapon_arm)
    #    + Crisp faceted translucent-look cyan geodesic diamond crown (z=1.34, apex 1.45, weapon)
    inner_core = create_octahedron(
        f"{prefix}_InnerHoverCore",
        center=(0.0, 0.0, 0.660),
        radius=0.058,
        z_stretch=1.55,
        wireframe=False,
        material=mats["carved_steel"],
    )
    inner_core_rim = create_octahedron(
        f"{prefix}_InnerHoverRim",
        center=(0.0, 0.0, 0.660),
        radius=0.064,
        z_stretch=1.55,
        wireframe=True,
        wire_thickness=0.0022,
        material=mats["circuit_wire"],
    )
    arm_parts.extend([inner_core, inner_core_rim])

    # Translucent-look faceted dark-teal inner octahedron body so EVERY triangular face reads cleanly!
    crown_octa_body = create_octahedron(
        f"{prefix}_CrownOctaBody",
        center=(0.0, 0.0, 1.340),
        radius=0.072,
        z_stretch=1.48,
        wireframe=False,
        material=mats["crystal_face"],
    )

    # Razor-sharp glowing cyan wireframe lattice hugging the faceted octahedron edges
    crown_octa_outer = create_octahedron(
        f"{prefix}_CrownOctaOuterWire",
        center=(0.0, 0.0, 1.340),
        radius=0.076,
        z_stretch=1.48,
        wireframe=True,
        wire_thickness=0.0026,
        material=mats["crystal_edge"],
    )

    # Secondary rotated 45-deg wireframe lattice creating the geodesic multi-facet pattern from `02_rook.png`
    crown_octa_inner = create_octahedron(
        f"{prefix}_CrownOctaGeodesicWire",
        center=(0.0, 0.0, 1.340),
        radius=0.066,
        z_stretch=1.48,
        wireframe=True,
        wire_thickness=0.0020,
        material=mats["crystal_edge"],
    )
    pivot_c = Vector((0.0, 0.0, 1.340))
    rot_45 = Matrix.Translation(pivot_c) @ Matrix.Rotation(math.pi * 0.25, 4, "Z") @ Matrix.Translation(-pivot_c)
    crown_octa_inner.data.transform(rot_45)
    crown_octa_inner.data.update()

    # 4 delicate tiny floating cyan shard motes orbiting the apex (matching `02_rook.png`!)
    crown_motes = create_floating_motes(
        f"{prefix}_CrownShardMotes",
        [
            (-0.082, -0.022, 1.425, 0.0078),
            (+0.078, -0.020, 1.418, 0.0072),
            (+0.062, +0.048, 1.434, 0.0068),
            (-0.058, +0.045, 1.410, 0.0068),
        ],
        material=mats["crystal_edge"],
    )
    weapon_parts.extend([crown_octa_body, crown_octa_outer, crown_octa_inner, crown_motes])

    return torso_parts, head_parts, arm_parts, weapon_parts


def build_piece(theme: str = "white") -> tuple[bpy.types.Object, list[bpy.types.Object], dict[str, Any]]:
    """Build and rig a complete Chess3D Rook (`white` or `black`)."""
    canon = normalize_theme(theme)
    reset_scene()
    mats = get_theme_materials(canon)

    prefix = f"{canon.capitalize()}_Rook"
    target_h = PIECE_METADATA["rook"]["target_height"]

    if canon == "white":
        pedestal = create_chess_pedestal(prefix, canon, scale_r=0.98, height=0.24, materials=mats)
        torso_parts, head_parts, arm_parts, weapon_parts = _build_white_rook(prefix, mats)
        weapon_pivot = (0.0, 0.0, 1.21)
        weapon_tip = (0.0, -0.02, 1.45)
    else:
        black_mats = _make_black_rook_materials(mats)
        pedestal = _create_black_rook_pedestal(prefix, black_mats)
        torso_parts, head_parts, arm_parts, weapon_parts = _build_black_rook(prefix, black_mats)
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
