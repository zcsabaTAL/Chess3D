"""Shared sculptural building blocks and piece registry for Chess3D pieces (Blender 5.3).

All piece modules expose:
    build_piece(theme: str) -> tuple[bpy.types.Object, list[bpy.types.Object], dict]

Coordinate convention:
- Blender Z-up, front facing `-Y` (becomes `+Z` in Three.js under glTF `export_yup=True`).
- Pedestal strictly centered at `(X=0, Y=0)` with lowest vertex at `Z=0.0`.
- `weapon_arm` / `weapon` consistently placed on `+X` to match `rig_anim.py` choreography.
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
    bake_mesh_from_evaluated,
    create_sphere,
    create_tube_curve,
    join_objects,
    set_smooth,
)

PIECE_ORDER: tuple[str, ...] = ("pawn", "rook", "knight", "bishop", "queen", "king")

PIECE_METADATA: dict[str, dict[str, Any]] = {
    "pawn": {
        "label": "Pawn",
        "concept_file": "01_pawn.webp",
        "target_height": 1.15,
    },
    "rook": {
        "label": "Rook",
        "concept_file": "02_rook.webp",
        "target_height": 1.45,
    },
    "knight": {
        "label": "Knight",
        "concept_file": "03_knight.webp",
        "target_height": 1.55,
    },
    "bishop": {
        "label": "Bishop",
        "concept_file": "04_bishop.webp",
        "target_height": 1.70,
    },
    "queen": {
        "label": "Queen",
        "concept_file": "05_queen.webp",
        "target_height": 1.95,
    },
    "king": {
        "label": "King",
        "concept_file": "06_king.webp",
        "target_height": 2.15,
    },
}

THEME_LABELS: dict[str, str] = {
    "white": "The Old / Human Artisanal",
    "black": "The Modern / Human×AI Symbiote",
}


def link_object(obj: bpy.types.Object) -> bpy.types.Object:
    scene_coll = bpy.context.scene.collection
    if obj.name not in scene_coll.objects:
        scene_coll.objects.link(obj)
    return obj


def create_lofted_mesh(
    name: str,
    sections: Sequence[Sequence[tuple[float, float, float]]],
    material: bpy.types.Material | None = None,
    smooth: bool = True,
    cap_bottom: bool = True,
    cap_top: bool = True,
    uv_scale: float = 1.6,
) -> bpy.types.Object:
    """Create a closed manifold sculpted mesh by lofting equal-length 3D cross-section rings."""
    if len(sections) < 2:
        raise ValueError(f"create_lofted_mesh({name!r}) requires at least 2 rings.")
    seg_count = len(sections[0])
    if seg_count < 3:
        raise ValueError(f"create_lofted_mesh({name!r}) requires >= 3 verts per ring.")

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    rings: list[list[bmesh.types.BMVert]] = []
    ring_centers: list[Vector] = []
    for ring_pts in sections:
        if len(ring_pts) != seg_count:
            raise ValueError(
                f"create_lofted_mesh({name!r}) inconsistent ring lengths: {len(ring_pts)} vs {seg_count}"
            )
        verts = [bm.verts.new(Vector(p)) for p in ring_pts]
        rings.append(verts)
        c = Vector((0.0, 0.0, 0.0))
        for v in verts:
            c += v.co
        ring_centers.append(c / seg_count)

    # Cumulative arc length along centerline for clean V coordinates
    arc_v = [0.0]
    for i in range(1, len(ring_centers)):
        arc_v.append(arc_v[-1] + (ring_centers[i] - ring_centers[i - 1]).length)
    total_arc = max(arc_v[-1], 1e-5)

    for i in range(len(rings) - 1):
        r0 = rings[i]
        r1 = rings[i + 1]
        v0 = (arc_v[i] / total_arc) * uv_scale
        v1 = (arc_v[i + 1] / total_arc) * uv_scale
        for s in range(seg_count):
            sn = (s + 1) % seg_count
            u0 = (s / seg_count) * uv_scale
            u1 = ((s + 1) / seg_count) * uv_scale
            try:
                face = bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
            except ValueError:
                continue
            for loop, uv in zip(face.loops, ((u0, v0), (u1, v0), (u1, v1), (u0, v1))):
                loop[uv_layer].uv = uv

    if cap_bottom:
        c_bot = bm.verts.new(ring_centers[0])
        r0 = rings[0]
        for s in range(seg_count):
            sn = (s + 1) % seg_count
            try:
                face = bm.faces.new((c_bot, r0[sn], r0[s]))
            except ValueError:
                continue
            for loop in face.loops:
                d = loop.vert.co - ring_centers[0]
                loop[uv_layer].uv = (d.x * uv_scale + 0.5, d.y * uv_scale + 0.5)

    if cap_top:
        c_top = bm.verts.new(ring_centers[-1])
        rl = rings[-1]
        for s in range(seg_count):
            sn = (s + 1) % seg_count
            try:
                face = bm.faces.new((c_top, rl[s], rl[sn]))
            except ValueError:
                continue
            for loop in face.loops:
                d = loop.vert.co - ring_centers[-1]
                loop[uv_layer].uv = (d.x * uv_scale + 0.5, d.y * uv_scale + 0.5)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    link_object(obj)
    set_smooth(obj, smooth)
    assign_material(obj, material)
    return obj


def create_profile_ring(
    center: tuple[float, float, float],
    rx: float,
    ry: float,
    segments: int = 24,
    mod_fn: Callable[[float], tuple[float, float, float]] | None = None,
    tilt_x_rad: float = 0.0,
) -> list[tuple[float, float, float]]:
    """Build an elliptical 3D cross-section ring with optional angular sculpting modulation.

    `mod_fn(theta)` returns `(dr_scale, dy_offset, dz_offset)` where `theta = -pi/2` is front `-Y`.
    """
    cx, cy, cz = center
    rot = Matrix.Rotation(tilt_x_rad, 3, "X") if abs(tilt_x_rad) > 1e-6 else None
    pts: list[tuple[float, float, float]] = []
    for s in range(segments):
        theta = (2.0 * math.pi * s) / segments
        dr_scale = 1.0
        dy_off = 0.0
        dz_off = 0.0
        if mod_fn is not None:
            dr_scale, dy_off, dz_off = mod_fn(theta)
        local = Vector((rx * dr_scale * math.cos(theta), ry * dr_scale * math.sin(theta) + dy_off, dz_off))
        if rot is not None:
            local = rot @ local
        pts.append((cx + local.x, cy + local.y, cz + local.z))
    return pts


def create_sculpted_mask_head(
    name: str,
    neck_base_z: float,
    scale: float = 1.0,
    material: bpy.types.Material | None = None,
    smooth: bool = True,
    hair_updo: bool = False,
    hair_mat: bpy.types.Material | None = None,
    segments: int = 24,
) -> bpy.types.Object:
    """Build a refined classical museum-statue sculpted mask head (facing `-Y`).

    Features slender neck, clean tapered jawline/chin, cheekbone fullness, gentle brow plane,
    and subtle nose-bridge ridge without crude uncanny facial primitives.
    """
    s = scale
    # (z_offset, rx, ry, y_shift, chin_pinch, brow_ridge, nose_ridge)
    specs = [
        (0.000, 0.056, 0.054, 0.004, 0.00, 0.00, 0.00),  # neck base
        (0.042, 0.050, 0.050, 0.002, 0.00, 0.00, 0.00),  # neck mid
        (0.072, 0.054, 0.058, -0.008, 0.16, 0.00, 0.00), # under-jaw / chin tip
        (0.105, 0.076, 0.088, -0.014, 0.12, 0.00, 0.02), # jawline
        (0.145, 0.094, 0.106, -0.010, 0.04, 0.00, 0.08), # cheekbones & lower nose
        (0.185, 0.100, 0.112, -0.005, 0.00, 0.04, 0.07), # mid mask & nose bridge
        (0.222, 0.102, 0.114, 0.000, 0.00, 0.08, 0.02),  # brow ridge
        (0.262, 0.098, 0.110, 0.005, 0.00, 0.01, 0.00),  # forehead / temple
        (0.296, 0.078, 0.090, 0.008, 0.00, 0.00, 0.00),  # upper cranium
        (0.318, 0.040, 0.048, 0.008, 0.00, 0.00, 0.00),  # crown top
    ]

    sections: list[list[tuple[float, float, float]]] = []
    for z_off, rx, ry, y_sh, chin_pinch, brow_ridge, nose_ridge in specs:
        def _mod(
            theta: float,
            _chin: float = chin_pinch,
            _brow: float = brow_ridge,
            _nose: float = nose_ridge,
        ) -> tuple[float, float, float]:
            # front is theta = -pi/2 -> sin(theta) = -1, cos(theta) = 0
            front = max(0.0, -math.sin(theta))
            narrow_front = front ** 4.0
            wide_front = front ** 1.8
            dr = 1.0 - _chin * (math.cos(theta) ** 2) * (0.4 + 0.6 * front)
            dr += _brow * 0.12 * wide_front
            dy = -(_nose * 0.14 * s) * narrow_front
            # Subtle sculptural hollow at temples
            temple = (abs(math.cos(theta)) ** 3) * front * 0.04
            dr -= temple
            return (dr, dy, 0.0)

        sections.append(
            create_profile_ring(
                (0.0, y_sh * s, neck_base_z + z_off * s),
                rx * s,
                ry * s,
                segments=segments,
                mod_fn=_mod,
            )
        )

    head_obj = create_lofted_mesh(
        f"{name}_Mask",
        sections,
        material=material,
        smooth=smooth,
        uv_scale=2.0,
    )

    if not hair_updo:
        return head_obj

    h_mat = hair_mat or material
    parts = [head_obj]
    # Classical swept-back hair volume + chignon updo bun
    bun = create_sphere(
        f"{name}_Bun",
        center=(0.0, 0.092 * s, neck_base_z + 0.258 * s),
        radius=0.068 * s,
        scale=(1.08, 0.92, 0.96),
        u_segments=16,
        v_segments=10,
        material=h_mat,
        smooth=smooth,
    )
    parts.append(bun)
    for side in (-1.0, 1.0):
        wave = create_tube_curve(
            f"{name}_HairWave_{'L' if side < 0 else 'R'}",
            [
                (0.0, -0.075 * s, neck_base_z + 0.282 * s),
                (side * 0.088 * s, -0.045 * s, neck_base_z + 0.258 * s),
                (side * 0.104 * s, 0.025 * s, neck_base_z + 0.220 * s),
                (side * 0.062 * s, 0.095 * s, neck_base_z + 0.238 * s),
                (0.0, 0.112 * s, neck_base_z + 0.255 * s),
            ],
            radius=0.026 * s,
            bevel_res=3,
            material=h_mat,
            radius_profile=[0.55, 1.0, 1.15, 0.95, 0.65],
        )
        parts.append(wave)
    return join_objects(parts, name)


def create_sculpted_arm(
    name: str,
    points: Sequence[tuple[float, float, float]],
    radii: Sequence[float],
    sleeve_mat: bpy.types.Material | None = None,
    cuff_mat: bpy.types.Material | None = None,
    hand_mat: bpy.types.Material | None = None,
    smooth: bool = True,
    add_fist: bool = True,
    fist_radius: float | None = None,
    cuff_band: bool = True,
    add_shoulder_cap: bool = True,
) -> bpy.types.Object:
    """Build a sculpted tapered sleeve/arm with blended deltoid shoulder cap, cuff ring, and hand."""
    parts: list[bpy.types.Object] = []
    # Extend shoulder root slightly inward toward torso centerline so sleeve embeds cleanly
    pts_list = [Vector(p) for p in points]
    r_list = list(radii)
    if add_shoulder_cap and len(pts_list) >= 2:
        p0 = pts_list[0]
        inward = Vector((-math.copysign(0.032, p0.x) if abs(p0.x) > 1e-4 else 0.0, 0.0, -0.012))
        pts_list = [p0 + inward] + pts_list
        r_list = [r_list[0] * 0.96] + r_list

    base_r = max(r_list)
    profile = [r / max(base_r, 1e-5) for r in r_list]

    sleeve = create_tube_curve(
        f"{name}_Sleeve",
        [tuple(p) for p in pts_list],
        radius=base_r,
        bevel_res=4 if smooth else 2,
        material=sleeve_mat,
        radius_profile=profile,
        resolution_u=6,
    )
    set_smooth(sleeve, smooth)
    parts.append(sleeve)

    if add_shoulder_cap:
        sh_cap = create_sphere(
            f"{name}_ShoulderCap",
            center=tuple(Vector(points[0])),
            radius=radii[0] * 1.04,
            scale=(1.05, 1.05, 1.02),
            u_segments=14 if smooth else 8,
            v_segments=10 if smooth else 6,
            material=sleeve_mat,
            smooth=smooth,
        )
        parts.append(sh_cap)

    end_pt = Vector(points[-1])
    prev_pt = Vector(points[-2])
    axis = (end_pt - prev_pt).normalized()
    wrist_r = radii[-1]

    if cuff_band and cuff_mat is not None:
        cuff_p0 = end_pt - axis * (wrist_r * 0.72)
        cuff_p1 = end_pt - axis * (wrist_r * 0.18)
        cuff = create_tube_curve(
            f"{name}_Cuff",
            [tuple(cuff_p0), tuple(cuff_p1)],
            radius=wrist_r * 1.16,
            bevel_res=4 if smooth else 2,
            material=cuff_mat,
            radius_profile=[1.02, 1.08],
            resolution_u=2,
        )
        set_smooth(cuff, smooth)
        parts.append(cuff)

    if add_fist:
        fr = fist_radius if fist_radius is not None else wrist_r * 0.92
        fist_pos = end_pt + axis * (fr * 0.62)
        fist = create_sphere(
            f"{name}_Hand",
            center=tuple(fist_pos),
            radius=fr,
            scale=(0.95, 1.08, 0.92),
            u_segments=14,
            v_segments=10,
            material=hand_mat or sleeve_mat,
            smooth=smooth,
        )
        parts.append(fist)

    return join_objects(parts, name)


def create_floating_motes(
    name: str,
    motes: Sequence[tuple[float, float, float, float]],
    material: bpy.types.Material | None = None,
) -> bpy.types.Object:
    """Create a single lightweight mesh of crisp floating diamond crystal motes."""
    bm = bmesh.new()
    for mx, my, mz, mr in motes:
        c = Vector((mx, my, mz))
        pts = [
            c + Vector((0.0, 0.0, mr * 1.35)),
            c + Vector((mr, 0.0, 0.0)),
            c + Vector((0.0, mr, 0.0)),
            c + Vector((-mr, 0.0, 0.0)),
            c + Vector((0.0, -mr, 0.0)),
            c + Vector((0.0, 0.0, -mr * 1.35)),
        ]
        verts = [bm.verts.new(p) for p in pts]
        for f in (
            (0, 1, 2), (0, 2, 3), (0, 3, 4), (0, 4, 1),
            (5, 2, 1), (5, 3, 2), (5, 4, 3), (5, 1, 4),
        ):
            bm.faces.new([verts[i] for i in f])

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    link_object(obj)
    add_auto_uv(obj, mode="BOX", scale=4.0)
    set_smooth(obj, False)
    assign_material(obj, material)
    return obj


def create_beveled_box(
    name: str,
    center: tuple[float, float, float],
    size: tuple[float, float, float],
    rotation: tuple[float, float, float] = (0.0, 0.0, 0.0),
    bevel_width: float = 0.004,
    segments: int = 2,
    material: bpy.types.Material | None = None,
    smooth: bool = True,
) -> bpy.types.Object:
    """Create a cleanly beveled box in world space using Blender 5.3 `use_clamp_overlap`."""
    bm = bmesh.new()
    rot_mat = Euler(rotation, "XYZ").to_matrix().to_4x4()
    xform = Matrix.Translation(Vector(center)) @ rot_mat @ Matrix.Diagonal((*size, 1.0))
    bmesh.ops.create_cube(bm, size=1.0, matrix=xform)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    link_object(obj)
    if bevel_width > 0.0:
        mod = obj.modifiers.new(name="Bevel", type="BEVEL")
        mod.width = bevel_width
        mod.segments = segments
        mod.limit_method = "ANGLE"
        mod.angle_limit = math.radians(30.0)
        if hasattr(mod, "use_clamp_overlap"):
            mod.use_clamp_overlap = True
        bake_mesh_from_evaluated(obj)
    add_auto_uv(obj, mode="BOX", scale=1.5)
    set_smooth(obj, smooth)
    assign_material(obj, material)
    return obj


def convert_to_wireframe_mesh(
    obj: bpy.types.Object,
    thickness: float = 0.0055,
    material: bpy.types.Material | None = None,
    triangulate: bool = False,
) -> bpy.types.Object:
    """Bake an object into a physical 3D wireframe lattice mesh (glTF-safe, explosion-free)."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    # Remove duplicate/pinched vertices and sliver degenerate edges before Wireframe
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0025)
    bmesh.ops.dissolve_degenerate(bm, dist=0.0025, edges=bm.edges)
    if triangulate:
        bmesh.ops.triangulate(bm, faces=bm.faces)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()

    mod = obj.modifiers.new(name="Wireframe", type="WIREFRAME")
    mod.thickness = thickness
    mod.use_replace = True
    # CRITICAL: disable even-offset miter division so acute/pinched corners never explode vertices
    mod.use_even_offset = False
    mod.use_relative_offset = False
    mod.use_boundary = True
    bake_mesh_from_evaluated(obj)

    # Sanity-clamp / verify zero exploded or NaN vertices
    for v in obj.data.vertices:
        if not (math.isfinite(v.co.x) and math.isfinite(v.co.y) and math.isfinite(v.co.z)):
            raise ValueError(f"Non-finite vertex in wireframe mesh {obj.name}: {v.co}")
        if v.co.length > 10.0:
            raise ValueError(f"Exploded vertex in wireframe mesh {obj.name}: {v.co}")

    add_auto_uv(obj, mode="BOX", scale=3.0)
    set_smooth(obj, False)
    if material is not None:
        assign_material(obj, material)
    return obj


def create_clean_wireframe_rose(
    name: str,
    center: tuple[float, float, float],
    radius: float = 0.14,
    layers: int = 3,
    petals_per_layer: int = 6,
    open_factor: float = 0.55,
    material: bpy.types.Material | None = None,
    orientation: tuple[float, float, float] = (0.0, 0.0, 0.0),
    wire_thickness: float = 0.0050,
    wireframe: bool = True,
) -> bpy.types.Object:
    """Create a lush, upright cupped 3D rose blossom (solid or explosion-free wireframe)."""
    bm = bmesh.new()
    golden_offset = 2.399963229728653

    # Inner upright tight bud core
    bmesh.ops.create_icosphere(
        bm,
        subdivisions=2 if not wireframe else 1,
        radius=radius * 0.28,
        matrix=Matrix.Translation((0.0, 0.0, radius * 0.42)) @ Matrix.Diagonal((1.0, 1.0, 1.38, 1.0)),
    )

    layer_count = max(1, int(layers))
    u_divs = 4 if wireframe else 6
    v_divs = 4 if wireframe else 6

    for layer_idx in range(layer_count):
        lf = (layer_idx + 1) / layer_count  # 0..1 inner to outer
        count = max(5, int(petals_per_layer + (layer_idx - 1)))
        ring_r = radius * (0.14 + 0.24 * lf)
        petal_w = radius * (0.64 + 0.52 * lf)
        petal_l = radius * (0.82 + 0.44 * lf)
        cup = radius * (0.28 - 0.05 * lf)
        curl = radius * (0.12 + 0.22 * lf * open_factor)
        # Keep petals upright & deeply cupped (12..46 deg, NEVER flat pancake 85 deg!)
        tilt_out = math.radians(10.0 + (26.0 * open_factor + 12.0) * lf)

        for p_idx in range(count):
            theta = (2.0 * math.pi * p_idx) / count + layer_idx * golden_offset
            xform = (
                Matrix.Rotation(theta, 4, "Z")
                @ Matrix.Translation((0.0, -ring_r, radius * 0.08 * (1.0 - lf)))
                @ Matrix.Rotation(tilt_out, 4, "X")
            )
            grid: list[list[bmesh.types.BMVert]] = []
            for iv in range(v_divs + 1):
                v = iv / v_divs
                # Strictly non-zero base & tip width so Wireframe never sees zero-length edges
                w_profile = 0.20 + 0.80 * (math.sin(math.pi * (0.08 + 0.84 * (v ** 0.72))))
                row: list[bmesh.types.BMVert] = []
                for iu in range(u_divs + 1):
                    u = (iu / u_divs) * 2.0 - 1.0
                    x = u * (petal_w * 0.5) * w_profile
                    y = cup * (1.0 - u * u) * math.sin(math.pi * v) - curl * (v ** 2.6) * (0.35 + 0.65 * u * u)
                    z = v * petal_l
                    row.append(bm.verts.new(xform @ Vector((x, y, z))))
                grid.append(row)

            for iv in range(v_divs):
                for iu in range(u_divs):
                    try:
                        bm.faces.new((
                            grid[iv][iu],
                            grid[iv][iu + 1],
                            grid[iv + 1][iu + 1],
                            grid[iv + 1][iu],
                        ))
                    except ValueError:
                        pass

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    link_object(obj)
    if wireframe:
        convert_to_wireframe_mesh(obj, thickness=wire_thickness, material=material, triangulate=False)
    else:
        mod = obj.modifiers.new(name="Solidify", type="SOLIDIFY")
        mod.thickness = max(0.005, radius * 0.055)
        mod.offset = 0.0
        bake_mesh_from_evaluated(obj)
        add_auto_uv(obj, mode="BOX", scale=3.0)
        set_smooth(obj, True)
        assign_material(obj, material)

    rot_mat = Euler(orientation, "XYZ").to_matrix().to_4x4()
    obj.data.transform(Matrix.Translation(Vector(center)) @ rot_mat)
    obj.data.update()
    return obj


def split_half_wireframe(
    obj: bpy.types.Object,
    plane_x: float = 0.0,
    wire_on_positive_x: bool = True,
    wire_thickness: float = 0.0052,
    solid_mat: bpy.types.Material | None = None,
    wire_mat: bpy.types.Material | None = None,
    triangulate_wire: bool = True,
) -> tuple[bpy.types.Object, bpy.types.Object]:
    """Bisect a mesh along `X = plane_x` into a solid half and a glowing 3D wireframe lattice half."""
    # Bake transform into vertices first
    if obj.matrix_world != Matrix.Identity(4):
        obj.data.transform(obj.matrix_world)
        obj.matrix_world = Matrix.Identity(4)

    base_name = obj.name
    src_mesh = obj.data

    def _make_half(suffix: str, keep_pos_x: bool) -> bpy.types.Object:
        bm = bmesh.new()
        bm.from_mesh(src_mesh)
        geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
        bmesh.ops.bisect_plane(
            bm,
            geom=geom,
            plane_co=Vector((plane_x, 0.0, 0.0)),
            plane_no=Vector((1.0, 0.0, 0.0)),
            clear_inner=keep_pos_x,
            clear_outer=not keep_pos_x,
            use_snap_center=False,
        )
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        m = bpy.data.meshes.new(f"{base_name}_{suffix}_Mesh")
        bm.to_mesh(m)
        bm.free()
        o = bpy.data.objects.new(f"{base_name}_{suffix}", m)
        link_object(o)
        return o

    solid_obj = _make_half("Solid", keep_pos_x=not wire_on_positive_x)
    wire_obj = _make_half("Wire", keep_pos_x=wire_on_positive_x)

    # Remove original unsplit object
    bpy.data.objects.remove(obj, do_unlink=True)
    if src_mesh.users == 0:
        bpy.data.meshes.remove(src_mesh)

    add_auto_uv(solid_obj, mode="BOX", scale=1.8)
    set_smooth(solid_obj, True)
    if solid_mat is not None:
        assign_material(solid_obj, solid_mat)

    convert_to_wireframe_mesh(
        wire_obj,
        thickness=wire_thickness,
        material=wire_mat,
        triangulate=triangulate_wire,
    )
    return solid_obj, wire_obj


def scale_and_ground_centered(
    armature_obj: bpy.types.Object,
    mesh_obj: bpy.types.Object,
    target_height: float,
) -> dict[str, float]:
    """Ground `min_z` strictly to `0.0` and scale uniformly around `(0, 0, 0)` to `target_height`.

    Unlike generic bbox centering, this preserves `(X=0, Y=0)` pedestal centering even when
    weapons extend asymmetrically to `+X`.
    """
    if armature_obj.pose is not None:
        for pb in armature_obj.pose.bones:
            pb.location = (0.0, 0.0, 0.0)
            pb.rotation_euler = (0.0, 0.0, 0.0)
            pb.scale = (1.0, 1.0, 1.0)
    bpy.context.view_layer.update()

    min_x = min_y = min_z = float("inf")
    max_x = max_y = max_z = float("-inf")
    mw = mesh_obj.matrix_world
    for v in mesh_obj.data.vertices:
        co = mw @ v.co
        min_x = min(min_x, co.x)
        max_x = max(max_x, co.x)
        min_y = min(min_y, co.y)
        max_y = max(max_y, co.y)
        min_z = min(min_z, co.z)
        max_z = max(max_z, co.z)

    height = max(max_z - min_z, 1e-6)
    scale = float(target_height) / height
    norm_mat = Matrix.Diagonal((scale, scale, scale, 1.0)) @ Matrix.Translation(Vector((0.0, 0.0, -min_z)))

    # Apply to armature edit bones
    if bpy.context.object and bpy.context.object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")
    bpy.ops.object.select_all(action="DESELECT")
    armature_obj.select_set(True)
    bpy.context.view_layer.objects.active = armature_obj
    bpy.ops.object.mode_set(mode="EDIT")
    arm_total = norm_mat @ armature_obj.matrix_world
    for eb in armature_obj.data.edit_bones:
        eb.head = arm_total @ eb.head
        eb.tail = arm_total @ eb.tail
    bpy.ops.object.mode_set(mode="OBJECT")
    armature_obj.matrix_world = Matrix.Identity(4)

    # Apply to mesh vertices
    mesh_total = norm_mat @ mesh_obj.matrix_world
    mesh_obj.data.transform(mesh_total)
    mesh_obj.matrix_parent_inverse = Matrix.Identity(4)
    mesh_obj.matrix_basis = Matrix.Identity(4)
    mesh_obj.data.update()
    bpy.context.view_layer.update()

    return {
        "min_x": round(min_x * scale, 5),
        "max_x": round(max_x * scale, 5),
        "min_y": round(min_y * scale, 5),
        "max_y": round(max_y * scale, 5),
        "min_z": 0.0,
        "max_z": round(height * scale, 5),
        "width": round((max_x - min_x) * scale, 5),
        "depth": round((max_y - min_y) * scale, 5),
        "height": round(height * scale, 5),
        "scale_applied": round(scale, 5),
    }


__all__ = [
    "PIECE_ORDER",
    "PIECE_METADATA",
    "THEME_LABELS",
    "link_object",
    "create_lofted_mesh",
    "create_profile_ring",
    "create_sculpted_mask_head",
    "create_sculpted_arm",
    "create_floating_motes",
    "create_beveled_box",
    "convert_to_wireframe_mesh",
    "create_clean_wireframe_rose",
    "split_half_wireframe",
    "scale_and_ground_centered",
]
