"""Procedural 3D sculpting helpers for Chess3D pieces (Blender 5.3).

Coordinate convention:
- Blender scene is Z-up.
- Front of every chess piece faces `-Y` (`theta = -pi/2` in XY), which maps to `+Z`
  (facing the Three.js camera) under glTF `export_yup=True`.
- Pedestal bottom sits strictly at `Z = 0.0`.
"""

from __future__ import annotations

import math
from typing import Callable, Iterable, Sequence

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector

from .materials import get_theme_materials, normalize_theme


def reset_scene() -> None:
    """Clear all objects and orphan data-blocks from the current Blender scene."""
    if bpy.context.object and bpy.context.object.mode != "OBJECT":
        bpy.ops.object.mode_set(mode="OBJECT")

    for obj in list(bpy.data.objects):
        bpy.data.objects.remove(obj, do_unlink=True)

    for coll in (
        bpy.data.meshes,
        bpy.data.curves,
        bpy.data.armatures,
        bpy.data.actions,
        bpy.data.cameras,
        bpy.data.lights,
    ):
        for block in list(coll):
            if block.users == 0:
                coll.remove(block)


def _link_object(obj: bpy.types.Object) -> bpy.types.Object:
    scene_coll = bpy.context.scene.collection
    if obj.name not in scene_coll.objects:
        scene_coll.objects.link(obj)
    return obj


def assign_material(obj: bpy.types.Object, material: bpy.types.Material | None) -> None:
    """Assign a single material to `obj`, replacing any existing material slots."""
    if material is None:
        return
    mesh = obj.data
    mesh.materials.clear()
    mesh.materials.append(material)


def set_smooth(obj: bpy.types.Object, smooth: bool = True) -> None:
    """Set per-polygon smooth shading cleanly without deprecated operators."""
    if obj.type != "MESH" or not obj.data.polygons:
        return
    flags = [smooth] * len(obj.data.polygons)
    obj.data.polygons.foreach_set("use_smooth", flags)
    obj.data.update()


def bake_mesh_from_evaluated(obj: bpy.types.Object, new_name: str | None = None) -> bpy.types.Object:
    """Bake modifiers or curve geometry into a clean standalone mesh object."""
    bpy.context.view_layer.update()
    depsgraph = bpy.context.evaluated_depsgraph_get()
    eval_obj = obj.evaluated_get(depsgraph)
    new_mesh = bpy.data.meshes.new_from_object(
        eval_obj, preserve_all_data_layers=True, depsgraph=depsgraph
    )
    name = new_name or obj.name
    old_data = obj.data
    old_type = obj.type
    world_mat = obj.matrix_world.copy()

    if old_type == "MESH":
        obj.modifiers.clear()
        obj.data = new_mesh
        obj.name = name
        new_mesh.name = f"{name}_Mesh"
        if old_data.users == 0:
            bpy.data.meshes.remove(old_data)
        return obj

    # Curve or other object -> replace with a Mesh object preserving exact requested name
    bpy.data.objects.remove(obj, do_unlink=True)
    if old_type == "CURVE" and old_data.users == 0:
        bpy.data.curves.remove(old_data)
    mesh_obj = bpy.data.objects.new(name, new_mesh)
    mesh_obj.matrix_world = world_mat
    _link_object(mesh_obj)
    new_mesh.name = f"{name}_Mesh"
    return mesh_obj


def add_auto_uv(
    obj: bpy.types.Object,
    mode: str = "BOX",
    scale: float = 1.0,
) -> bpy.types.Object:
    """Generate deterministic UVs in pure `bmesh` (`BOX` tri-planar or `CYLINDRICAL`)."""
    if obj.type != "MESH" or len(obj.data.vertices) == 0:
        return obj

    bm = bmesh.new()
    bm.from_mesh(obj.data)
    uv_layer = bm.loops.layers.uv.active or bm.loops.layers.uv.new("UVMap")

    mode_upper = mode.upper()
    two_pi = 2.0 * math.pi

    for face in bm.faces:
        if mode_upper == "CYLINDRICAL":
            # Compute consistent seam-free cylindrical UVs per face
            us = []
            vs = []
            for loop in face.loops:
                co = loop.vert.co
                u = (math.atan2(co.y, co.x) + math.pi) / two_pi
                us.append(u)
                vs.append(co.z)
            # Fix seam wrap if face straddles atan2 branch cut
            if us and (max(us) - min(us)) > 0.5:
                us = [u + 1.0 if u < 0.5 else u for u in us]
            for loop, u, v in zip(face.loops, us, vs):
                loop[uv_layer].uv = (u * scale, v * scale)
        else:
            # Tri-planar BOX projection based on dominant face normal axis
            n = face.normal
            ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
            for loop in face.loops:
                co = loop.vert.co
                if az >= ax and az >= ay:
                    u, v = co.x, co.y
                elif ax >= ay and ax >= az:
                    u, v = co.y, co.z
                else:
                    u, v = co.x, co.z
                loop[uv_layer].uv = (u * scale, v * scale)

    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    return obj


def apply_smooth_with_bevel(
    obj: bpy.types.Object,
    bevel_width: float = 0.005,
    segments: int = 2,
    angle_limit_deg: float = 30.0,
) -> bpy.types.Object:
    """Apply an angle-limited Bevel modifier and enable smooth shading."""
    if obj.type != "MESH":
        return obj
    if bevel_width > 0.0:
        mod = obj.modifiers.new(name="Bevel", type="BEVEL")
        mod.width = bevel_width
        mod.segments = segments
        mod.limit_method = "ANGLE"
        mod.angle_limit = math.radians(angle_limit_deg)
        mod.use_clamp_overlap = True
        bake_mesh_from_evaluated(obj)
    set_smooth(obj, True)
    return obj


def join_objects(
    objs: Sequence[bpy.types.Object],
    name: str,
) -> bpy.types.Object:
    """Join multiple mesh objects into a single multi-material mesh object in world space."""
    valid = [o for o in objs if o is not None and o.type == "MESH"]
    if not valid:
        raise ValueError(f"join_objects({name!r}) received no valid mesh objects.")

    # Bake object transforms into vertices so combined geometry matches world space exactly
    for o in valid:
        if o.matrix_world != Matrix.Identity(4):
            o.data.transform(o.matrix_world)
            o.matrix_world = Matrix.Identity(4)
        if not o.data.uv_layers:
            add_auto_uv(o, mode="BOX", scale=1.5)

    if len(valid) == 1:
        valid[0].name = name
        valid[0].data.name = f"{name}_Mesh"
        return valid[0]

    bpy.ops.object.select_all(action="DESELECT")
    for o in valid:
        o.select_set(True)
    bpy.context.view_layer.objects.active = valid[0]
    bpy.ops.object.join()

    joined = bpy.context.view_layer.objects.active
    joined.name = name
    joined.data.name = f"{name}_Mesh"
    return joined


def create_lathed_mesh(
    name: str,
    profile_rz: Sequence[tuple[float, float]],
    segments: int = 40,
    smooth: bool = True,
    material: bpy.types.Material | None = None,
    cap_bottom: bool = True,
    cap_top: bool = True,
) -> bpy.types.Object:
    """Create turned rotational geometry from `(radius, z)` pairs with closed caps and seamless UVs."""
    if len(profile_rz) < 2:
        raise ValueError("profile_rz must have at least 2 (radius, z) points.")

    pts = [(max(0.0, float(r)), float(z)) for r, z in profile_rz]

    # Cumulative arc length along the profile for stretch-free V coordinates
    arc_v = [0.0]
    for i in range(1, len(pts)):
        dr = pts[i][0] - pts[i - 1][0]
        dz = pts[i][1] - pts[i - 1][1]
        arc_v.append(arc_v[-1] + math.hypot(dr, dz))
    total_arc = max(arc_v[-1], 1e-5)

    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")

    rings: list[list[bmesh.types.BMVert] | bmesh.types.BMVert] = []
    for r, z in pts:
        if r <= 1e-5:
            rings.append(bm.verts.new((0.0, 0.0, z)))
        else:
            ring = []
            for s in range(segments):
                theta = (2.0 * math.pi * s) / segments
                ring.append(bm.verts.new((r * math.cos(theta), r * math.sin(theta), z)))
            rings.append(ring)

    bm.verts.ensure_lookup_table()

    # Build side quads / pole triangles with continuous wrapped cylindrical UVs
    for i in range(len(rings) - 1):
        r0 = rings[i]
        r1 = rings[i + 1]
        v0 = arc_v[i] / total_arc
        v1 = arc_v[i + 1] / total_arc

        if isinstance(r0, list) and isinstance(r1, list):
            for s in range(segments):
                sn = (s + 1) % segments
                u0 = s / segments
                u1 = (s + 1) / segments
                try:
                    face = bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
                except ValueError:
                    continue
                uvs = ((u0, v0), (u1, v0), (u1, v1), (u0, v1))
                for loop, uv in zip(face.loops, uvs):
                    loop[uv_layer].uv = uv
        elif isinstance(r0, list) and not isinstance(r1, list):
            # Ring converging to top pole
            for s in range(segments):
                sn = (s + 1) % segments
                u0 = s / segments
                u1 = (s + 1) / segments
                try:
                    face = bm.faces.new((r0[s], r0[sn], r1))
                except ValueError:
                    continue
                uvs = ((u0, v0), (u1, v0), (0.5 * (u0 + u1), v1))
                for loop, uv in zip(face.loops, uvs):
                    loop[uv_layer].uv = uv
        elif not isinstance(r0, list) and isinstance(r1, list):
            # Bottom pole expanding to ring
            for s in range(segments):
                sn = (s + 1) % segments
                u0 = s / segments
                u1 = (s + 1) / segments
                try:
                    face = bm.faces.new((r0, r1[sn], r1[s]))
                except ValueError:
                    continue
                uvs = ((0.5 * (u0 + u1), v0), (u1, v1), (u0, v1))
                for loop, uv in zip(face.loops, uvs):
                    loop[uv_layer].uv = uv

    # Closed bottom cap
    if cap_bottom and isinstance(rings[0], list):
        r_bot, z_bot = pts[0]
        center_bot = bm.verts.new((0.0, 0.0, z_bot))
        ring0 = rings[0]
        for s in range(segments):
            sn = (s + 1) % segments
            try:
                face = bm.faces.new((center_bot, ring0[sn], ring0[s]))
            except ValueError:
                continue
            for loop in face.loops:
                co = loop.vert.co
                denom = max(r_bot * 2.0, 1e-5)
                loop[uv_layer].uv = (co.x / denom + 0.5, co.y / denom + 0.5)

    # Closed top cap
    if cap_top and isinstance(rings[-1], list):
        r_top, z_top = pts[-1]
        center_top = bm.verts.new((0.0, 0.0, z_top))
        ring_last = rings[-1]
        for s in range(segments):
            sn = (s + 1) % segments
            try:
                face = bm.faces.new((center_top, ring_last[s], ring_last[sn]))
            except ValueError:
                continue
            for loop in face.loops:
                co = loop.vert.co
                denom = max(r_top * 2.0, 1e-5)
                loop[uv_layer].uv = (co.x / denom + 0.5, co.y / denom + 0.5)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    _link_object(obj)
    set_smooth(obj, smooth)
    assign_material(obj, material)
    return obj


def create_chess_pedestal(
    name_prefix: str,
    theme: str,
    scale_r: float = 1.0,
    height: float = 0.24,
    materials: dict[str, bpy.types.Material] | None = None,
) -> bpy.types.Object:
    """Build an iconic layered chess pedestal (diameter ~0.72 * scale_r, bottom strictly at Z=0)."""
    canon = normalize_theme(theme)
    mats = materials if materials is not None else get_theme_materials(canon)

    r = 0.36 * scale_r
    h = height

    if canon == "white":
        # Classical baroque stepped ogee chess plinth
        profile = [
            (r * 0.96, 0.000 * h),
            (r * 1.00, 0.045 * h),
            (r * 1.00, 0.160 * h),
            (r * 0.94, 0.220 * h),
            (r * 0.86, 0.300 * h),
            (r * 0.89, 0.370 * h),
            (r * 0.82, 0.440 * h),
            (r * 0.72, 0.600 * h),
            (r * 0.68, 0.720 * h),
            (r * 0.74, 0.810 * h),
            (r * 0.72, 0.880 * h),
            (r * 0.62, 0.960 * h),
            (r * 0.58, 1.000 * h),
        ]
        segments = 48
        core_mat = mats.get("core") or mats.get("Mat_White_Marble")
        inlay_mat = mats.get("accent") or mats.get("Mat_White_Gold")
        glow_mat = mats.get("glow") or inlay_mat
    else:
        # Sharp architectural symbiote plinth with crisp bevelled tiers
        profile = [
            (r * 0.95, 0.000 * h),
            (r * 1.00, 0.055 * h),
            (r * 1.00, 0.180 * h),
            (r * 0.90, 0.240 * h),
            (r * 0.88, 0.340 * h),
            (r * 0.80, 0.420 * h),
            (r * 0.74, 0.580 * h),
            (r * 0.76, 0.660 * h),
            (r * 0.68, 0.760 * h),
            (r * 0.71, 0.850 * h),
            (r * 0.64, 0.940 * h),
            (r * 0.58, 1.000 * h),
        ]
        segments = 32
        core_mat = mats.get("core") or mats.get("Mat_Black_Obsidian")
        inlay_mat = mats.get("steel") or mats.get("Mat_Black_Steel")
        glow_mat = mats.get("glow") or mats.get("Mat_Black_CyanGlow")

    body = create_lathed_mesh(
        f"{name_prefix}_PedestalBody",
        profile,
        segments=segments,
        smooth=True,
        material=core_mat,
    )

    # Lower metallic trim collar
    trim_profile = [
        (r * 0.905, 0.220 * h),
        (r * 0.935, 0.250 * h),
        (r * 0.935, 0.310 * h),
        (r * 0.895, 0.340 * h),
    ]
    lower_trim = create_lathed_mesh(
        f"{name_prefix}_PedestalTrim",
        trim_profile,
        segments=segments,
        smooth=True,
        material=inlay_mat,
        cap_bottom=False,
        cap_top=False,
    )

    # Upper glowing / gold inlay ring
    inlay_r = r * (0.748 if canon == "white" else 0.728)
    inlay_z = 0.830 * h
    inlay_band = 0.055 * h
    ring_profile = [
        (inlay_r - 0.008, inlay_z - inlay_band * 0.5),
        (inlay_r + 0.007, inlay_z - inlay_band * 0.3),
        (inlay_r + 0.007, inlay_z + inlay_band * 0.3),
        (inlay_r - 0.008, inlay_z + inlay_band * 0.5),
    ]
    upper_inlay = create_lathed_mesh(
        f"{name_prefix}_PedestalInlay",
        ring_profile,
        segments=segments,
        smooth=True,
        material=glow_mat if canon == "black" else inlay_mat,
        cap_bottom=False,
        cap_top=False,
    )

    return join_objects([body, lower_trim, upper_inlay], f"{name_prefix}_Pedestal")


def create_tube_curve(
    name: str,
    points: Sequence[tuple[float, float, float]],
    radius: float = 0.012,
    bevel_res: int = 4,
    material: bpy.types.Material | None = None,
    radius_profile: Sequence[float] | None = None,
    cyclic: bool = False,
    resolution_u: int = 8,
) -> bpy.types.Object:
    """Create a smooth 3D beveled curve converted to a UV-mapped mesh object."""
    if len(points) < 2:
        raise ValueError("create_tube_curve requires at least 2 points.")

    curve_data = bpy.data.curves.new(name=f"{name}_Curve", type="CURVE")
    curve_data.dimensions = "3D"
    curve_data.bevel_depth = radius
    curve_data.bevel_resolution = bevel_res
    curve_data.use_fill_caps = True
    curve_data.resolution_u = resolution_u

    spline = curve_data.splines.new(type="POLY" if len(points) == 2 else "NURBS")
    spline.points.add(len(points) - 1)
    for i, pt in enumerate(points):
        spline.points[i].co = (float(pt[0]), float(pt[1]), float(pt[2]), 1.0)
        if radius_profile is not None and i < len(radius_profile):
            spline.points[i].radius = float(radius_profile[i])
        else:
            spline.points[i].radius = 1.0

    spline.use_cyclic_u = cyclic
    if spline.type == "NURBS":
        spline.use_endpoint_u = not cyclic
        spline.order_u = min(4, len(points))

    curve_obj = bpy.data.objects.new(name, curve_data)
    _link_object(curve_obj)

    mesh_obj = bake_mesh_from_evaluated(curve_obj, new_name=name)
    add_auto_uv(mesh_obj, mode="BOX", scale=2.0)
    set_smooth(mesh_obj, True)
    assign_material(mesh_obj, material)
    return mesh_obj


def _eval_radius_fn(
    radius_fn: Callable[[float], float] | float | tuple[float, float],
    t: float,
) -> float:
    if callable(radius_fn):
        return float(radius_fn(t))
    if isinstance(radius_fn, (tuple, list)) and len(radius_fn) == 2:
        return float(radius_fn[0]) * (1.0 - t) + float(radius_fn[1]) * t
    return float(radius_fn)


def create_helix_ribbon(
    name: str,
    radius_fn: Callable[[float], float] | float | tuple[float, float],
    z_start: float,
    z_end: float,
    turns: float = 1.6,
    lines: int = 5,
    line_radius: float = 0.006,
    material: bpy.types.Material | None = None,
    steps_per_turn: int = 36,
    phase: float = -math.pi * 0.5,
    ribbon_height: float = 0.075,
    waveform_amp: float = 0.0,
    waveform_freq: float = 12.0,
) -> bpy.types.Object:
    """Create a 3D multi-line musical staff helix (or audio-waveform ribbon for Symbiote)."""
    total_steps = max(16, int(abs(turns) * steps_per_turn))
    curve_data = bpy.data.curves.new(name=f"{name}_Curve", type="CURVE")
    curve_data.dimensions = "3D"
    curve_data.bevel_depth = line_radius
    curve_data.bevel_resolution = 1
    curve_data.use_fill_caps = True
    curve_data.resolution_u = 2

    line_count = max(1, int(lines))
    for line_idx in range(line_count):
        if line_count == 1:
            z_off = 0.0
            line_wave_phase = 0.0
        else:
            frac = line_idx / (line_count - 1) - 0.5
            z_off = frac * ribbon_height
            line_wave_phase = line_idx * 0.9

        spline = curve_data.splines.new(type="POLY")
        spline.points.add(total_steps)
        for step in range(total_steps + 1):
            t = step / total_steps
            theta = phase + 2.0 * math.pi * turns * t
            r = _eval_radius_fn(radius_fn, t)
            z = z_start + (z_end - z_start) * t + z_off

            if waveform_amp > 0.0:
                envelope = math.sin(math.pi * t)
                wave = (
                    math.sin(2.0 * math.pi * waveform_freq * t + line_wave_phase)
                    * 0.65
                    + math.sin(4.0 * math.pi * waveform_freq * t + line_wave_phase * 1.7)
                    * 0.35
                )
                r += waveform_amp * envelope * wave
                z += waveform_amp * 0.45 * envelope * wave

            spline.points[step].co = (r * math.cos(theta), r * math.sin(theta), z, 1.0)
            # Subtle graceful taper at ends of the musical staff ribbon
            taper = math.sin(math.pi * min(1.0, max(0.0, t))) ** 0.25
            spline.points[step].radius = max(0.35, taper)

    curve_obj = bpy.data.objects.new(name, curve_data)
    _link_object(curve_obj)

    mesh_obj = bake_mesh_from_evaluated(curve_obj, new_name=name)
    add_auto_uv(mesh_obj, mode="CYLINDRICAL", scale=2.0)
    set_smooth(mesh_obj, True)
    assign_material(mesh_obj, material)
    return mesh_obj


def _build_single_petal_bmesh(
    bm: bmesh.types.BMesh,
    width: float,
    length: float,
    cup_depth: float,
    curl_back: float,
    transform: Matrix,
    u_divs: int = 5,
    v_divs: int = 6,
) -> None:
    """Append one sculpted cupped rose petal patch into `bm` under `transform`."""
    grid: list[list[bmesh.types.BMVert]] = []
    for iv in range(v_divs + 1):
        v = iv / v_divs  # 0 at base, 1 at petal rim
        # Organic heart/spoon width profile: narrow base, lush mid-upper flare, soft tip
        w_profile = max(0.08, math.sin(math.pi * (v ** 0.72))) * (
            0.82 + 0.25 * math.sin(math.pi * v)
        )
        row: list[bmesh.types.BMVert] = []
        for iu in range(u_divs + 1):
            u = (iu / u_divs) * 2.0 - 1.0  # -1 .. +1
            x = u * (width * 0.5) * w_profile
            # Cupping inward around center + slight upper lip curl outward
            cup = cup_depth * (1.0 - u * u) * math.sin(math.pi * v)
            lip_curl = curl_back * (v ** 2.6) * (0.4 + 0.6 * u * u)
            y = cup - lip_curl
            z = v * length
            pt = transform @ Vector((x, y, z))
            row.append(bm.verts.new(pt))
        grid.append(row)

    for iv in range(v_divs):
        for iu in range(u_divs):
            v00 = grid[iv][iu]
            v10 = grid[iv][iu + 1]
            v11 = grid[iv + 1][iu + 1]
            v01 = grid[iv + 1][iu]
            try:
                bm.faces.new((v00, v10, v11, v01))
            except ValueError:
                pass


def create_rose_blossom(
    name: str,
    center: tuple[float, float, float],
    radius: float = 0.14,
    layers: int = 3,
    petals_per_layer: int = 6,
    open_factor: float = 0.7,
    wireframe: bool = False,
    material: bpy.types.Material | None = None,
    orientation: tuple[float, float, float] = (0.0, 0.0, 0.0),
    wire_thickness: float = 0.0055,
) -> bpy.types.Object:
    """Create a 3D layered sculpted rose blossom (solid petals or glowing 3D wireframe lattice)."""
    bm = bmesh.new()
    golden_offset = 2.399963229728653  # Golden angle for natural phyllotaxis

    # Inner tight bud core
    bmesh.ops.create_uvsphere(
        bm,
        u_segments=10,
        v_segments=6,
        radius=radius * 0.22,
        matrix=Matrix.Translation((0.0, 0.0, radius * 0.24)) @ Matrix.Diagonal((1.0, 1.0, 1.35, 1.0)),
    )

    layer_count = max(1, int(layers))
    for layer_idx in range(layer_count):
        lf = (layer_idx + 1) / layer_count  # 0..1 inner to outer
        count = max(4, int(petals_per_layer + (layer_idx - 1)))
        ring_r = radius * (0.16 + 0.34 * lf)
        petal_w = radius * (0.62 + 0.52 * lf)
        petal_l = radius * (0.68 + 0.50 * lf)
        cup = radius * (0.24 - 0.06 * lf)
        curl = radius * (0.14 + 0.24 * lf * open_factor)
        tilt_out = math.radians(16.0 + (46.0 * open_factor + 14.0) * lf)

        for p_idx in range(count):
            theta = (2.0 * math.pi * p_idx) / count + layer_idx * golden_offset
            # Local petal points along +Z with cupped inner face toward -Y (center);
            # rotate around Z by theta, translate outward along radial (+Y after rot? Wait:
            # at theta=0, petal placed at (0, -ring_r, 0) tilted outward around +X by +tilt_out).
            rot_z = Matrix.Rotation(theta, 4, "Z")
            trans = Matrix.Translation((0.0, -ring_r, radius * 0.05 * (1.0 - lf)))
            tilt = Matrix.Rotation(tilt_out, 4, "X")
            xform = rot_z @ trans @ tilt

            _build_single_petal_bmesh(
                bm,
                width=petal_w,
                length=petal_l,
                cup_depth=cup,
                curl_back=curl,
                transform=xform,
                u_divs=4 if wireframe else 5,
                v_divs=4 if wireframe else 6,
            )

    bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=bm.edges)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    _link_object(obj)

    if wireframe:
        mod = obj.modifiers.new(name="Wireframe", type="WIREFRAME")
        mod.thickness = wire_thickness
        mod.use_replace = True
        mod.use_even_offset = False
        mod.use_boundary = True
        bake_mesh_from_evaluated(obj)
    else:
        # Give sculpted petals real physical thickness so backfaces never vanish in Three.js
        mod = obj.modifiers.new(name="Solidify", type="SOLIDIFY")
        mod.thickness = max(0.004, radius * 0.045)
        mod.offset = 0.0
        bake_mesh_from_evaluated(obj)

    # Apply world placement and orientation into mesh space
    rot_mat = Euler(orientation, "XYZ").to_matrix().to_4x4()
    place_mat = Matrix.Translation(Vector(center)) @ rot_mat
    obj.data.transform(place_mat)

    add_auto_uv(obj, mode="BOX", scale=3.0)
    set_smooth(obj, True)
    assign_material(obj, material)
    return obj


def _eval_torso_radius(
    torso_radius_fn: Callable[[float], float] | float | tuple[float, float],
    z: float,
    z_start: float,
    z_end: float,
) -> float:
    if callable(torso_radius_fn):
        return float(torso_radius_fn(z))
    if isinstance(torso_radius_fn, (tuple, list)) and len(torso_radius_fn) == 2:
        t = (z - z_start) / max(z_end - z_start, 1e-5)
        return float(torso_radius_fn[0]) * (1.0 - t) + float(torso_radius_fn[1]) * t
    return float(torso_radius_fn)


def create_sujtas_braids(
    name: str,
    torso_radius_fn: Callable[[float], float] | float | tuple[float, float],
    z_start: float,
    z_end: float,
    rows: int = 5,
    symbiote: bool = False,
    material: bpy.types.Material | None = None,
    front_angle: float = -math.pi * 0.5,
    arc_span: float = 1.35,
    tube_radius: float = 0.0075,
) -> bpy.types.Object:
    """Create raised 3D Hungarian sujtás chest braids (classical loops or Symbiote circuit traces)."""
    parts: list[bpy.types.Object] = []
    row_count = max(1, int(rows))

    curve_data = bpy.data.curves.new(name=f"{name}_Curve", type="CURVE")
    curve_data.dimensions = "3D"
    curve_data.bevel_depth = tube_radius
    curve_data.bevel_resolution = 1
    curve_data.use_fill_caps = True
    curve_data.resolution_u = 3

    node_centers: list[tuple[float, float, float, float]] = []  # (x, y, z, radius)

    def _surf_pt(angle: float, z_val: float, radial_extra: float = 0.0) -> tuple[float, float, float]:
        r = _eval_torso_radius(torso_radius_fn, z_val, z_start, z_end) + tube_radius * 0.65 + radial_extra
        return (r * math.cos(angle), r * math.sin(angle), z_val)

    def _add_spline(pts: list[tuple[float, float, float]], poly: bool = False) -> None:
        sp = curve_data.splines.new(type="POLY" if poly else "NURBS")
        sp.points.add(len(pts) - 1)
        for i, p in enumerate(pts):
            sp.points[i].co = (p[0], p[1], p[2], 1.0)
            sp.points[i].radius = 1.0
        if sp.type == "NURBS":
            sp.use_endpoint_u = True
            sp.order_u = min(4, len(pts))

    # Central vertical spine braid (classic dolmány placket or Symbiote neural bus)
    spine_pts = []
    spine_steps = 12
    for s in range(spine_steps + 1):
        t = s / spine_steps
        z = z_start + (z_end - z_start) * t
        spine_pts.append(_surf_pt(front_angle, z, radial_extra=0.002))
    _add_spline(spine_pts, poly=symbiote)

    dz_step = (z_end - z_start) / max(row_count, 1)

    for row_idx in range(row_count):
        frac = (row_idx + 0.5) / row_count
        z_row = z_start + (z_end - z_start) * frac
        # Wider braids toward upper chest, tapering gracefully toward waist
        half_arc = arc_span * 0.5 * (0.68 + 0.42 * frac)

        # Central toggle bead / neural hub
        cx, cy, cz = _surf_pt(front_angle, z_row, radial_extra=tube_radius * 0.5)
        node_centers.append((cx, cy, cz, tube_radius * (1.75 if symbiote else 1.55)))

        if not symbiote:
            # Classical Hungarian hussar sujtás: symmetrical double-curved loop + trefoil end curl
            for side in (-1.0, 1.0):
                pts_upper = []
                pts_lower = []
                steps = 6
                for s in range(steps + 1):
                    t = s / steps
                    ang = front_angle + side * half_arc * t
                    arch = math.sin(math.pi * t) * dz_step * 0.24
                    pts_upper.append(_surf_pt(ang, z_row + arch))
                    pts_lower.append(_surf_pt(ang, z_row - arch))
                _add_spline(pts_upper, poly=False)
                _add_spline(pts_lower, poly=False)

                # Decorative clover-curl loop at outer end
                end_ang = front_angle + side * half_arc
                curl_pts = []
                for k in range(6):
                    ca = (2.0 * math.pi * k) / 5.0
                    c_ang = end_ang + side * (0.045 + 0.045 * math.cos(ca))
                    c_z = z_row + dz_step * 0.26 * math.sin(ca)
                    curl_pts.append(_surf_pt(c_ang, c_z))
                _add_spline(curl_pts, poly=False)
        else:
            # Symbiote angular circuit-trace sujtás with 45-deg jogs and terminal data nodes
            for side in (-1.0, 1.0):
                jog_z = dz_step * (0.28 if (row_idx % 2 == 0) else -0.24)
                p0 = _surf_pt(front_angle, z_row)
                p1 = _surf_pt(front_angle + side * half_arc * 0.36, z_row)
                p2 = _surf_pt(front_angle + side * half_arc * 0.56, z_row + jog_z)
                p3 = _surf_pt(front_angle + side * half_arc * 0.96, z_row + jog_z)
                _add_spline([p0, p1, p2, p3], poly=True)

                # Secondary thin parallel sub-trace on alternating rows
                p2b = _surf_pt(front_angle + side * half_arc * 0.50, z_row - jog_z * 0.55)
                p3b = _surf_pt(front_angle + side * half_arc * 0.78, z_row - jog_z * 0.55)
                _add_spline([p1, p2b, p3b], poly=True)

                node_centers.append((*p3, tube_radius * 1.6))
                node_centers.append((*p3b, tube_radius * 1.25))

    curve_obj = bpy.data.objects.new(f"{name}_Curves", curve_data)
    _link_object(curve_obj)
    braid_mesh = bake_mesh_from_evaluated(curve_obj, new_name=f"{name}_Curves")
    parts.append(braid_mesh)

    # Build toggle beads / hexagonal circuit nodes in a single bmesh
    if node_centers:
        bm = bmesh.new()
        for nx, ny, nz, nr in node_centers:
            if symbiote:
                bmesh.ops.create_icosphere(
                    bm,
                    subdivisions=1,
                    radius=nr,
                    matrix=Matrix.Translation((nx, ny, nz)),
                )
            else:
                bmesh.ops.create_uvsphere(
                    bm,
                    u_segments=10,
                    v_segments=6,
                    radius=nr,
                    matrix=Matrix.Translation((nx, ny, nz)),
                )
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        n_mesh = bpy.data.meshes.new(f"{name}_NodesMesh")
        bm.to_mesh(n_mesh)
        bm.free()
        n_obj = bpy.data.objects.new(f"{name}_Nodes", n_mesh)
        _link_object(n_obj)
        parts.append(n_obj)

    combined = join_objects(parts, name)
    add_auto_uv(combined, mode="BOX", scale=3.0)
    set_smooth(combined, not symbiote)
    assign_material(combined, material)
    return combined


def create_sphere(
    name: str,
    center: tuple[float, float, float],
    radius: float = 0.1,
    scale: tuple[float, float, float] = (1.0, 1.0, 1.0),
    u_segments: int = 24,
    v_segments: int = 16,
    material: bpy.types.Material | None = None,
    smooth: bool = True,
) -> bpy.types.Object:
    """Create a UV-mapped ellipsoid/sphere primitive."""
    bm = bmesh.new()
    xform = Matrix.Translation(Vector(center)) @ Matrix.Diagonal((*scale, 1.0))
    bmesh.ops.create_uvsphere(
        bm, u_segments=u_segments, v_segments=v_segments, radius=radius, matrix=xform
    )
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    _link_object(obj)
    add_auto_uv(obj, mode="CYLINDRICAL", scale=1.5)
    set_smooth(obj, smooth)
    assign_material(obj, material)
    return obj


def create_octahedron(
    name: str,
    center: tuple[float, float, float],
    radius: float = 0.10,
    z_stretch: float = 1.45,
    wireframe: bool = False,
    wire_thickness: float = 0.008,
    material: bpy.types.Material | None = None,
) -> bpy.types.Object:
    """Create a floating crystal octahedron (solid or wireframe, used for Symbiote King/Queen/Bishop)."""
    bm = bmesh.new()
    pts = [
        (0.0, 0.0, radius * z_stretch),
        (radius, 0.0, 0.0),
        (0.0, radius, 0.0),
        (-radius, 0.0, 0.0),
        (0.0, -radius, 0.0),
        (0.0, 0.0, -radius * z_stretch),
    ]
    verts = [bm.verts.new(Vector(p) + Vector(center)) for p in pts]
    faces_idx = [
        (0, 1, 2), (0, 2, 3), (0, 3, 4), (0, 4, 1),
        (5, 2, 1), (5, 3, 2), (5, 4, 3), (5, 1, 4),
    ]
    for f in faces_idx:
        bm.faces.new([verts[i] for i in f])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    _link_object(obj)
    if wireframe:
        mod = obj.modifiers.new(name="Wireframe", type="WIREFRAME")
        mod.thickness = wire_thickness
        mod.use_replace = True
        mod.use_even_offset = True
        bake_mesh_from_evaluated(obj)

    add_auto_uv(obj, mode="BOX", scale=2.0)
    set_smooth(obj, False)
    assign_material(obj, material)
    return obj


def create_box(
    name: str,
    center: tuple[float, float, float],
    size: tuple[float, float, float],
    rotation: tuple[float, float, float] = (0.0, 0.0, 0.0),
    bevel_width: float = 0.004,
    material: bpy.types.Material | None = None,
) -> bpy.types.Object:
    """Create a clean bevelled box primitive in world space."""
    bm = bmesh.new()
    rot_mat = Euler(rotation, "XYZ").to_matrix().to_4x4()
    xform = Matrix.Translation(Vector(center)) @ rot_mat @ Matrix.Diagonal((*size, 1.0))
    bmesh.ops.create_cube(bm, size=1.0, matrix=xform)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(f"{name}_Mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    _link_object(obj)
    if bevel_width > 0.0:
        apply_smooth_with_bevel(obj, bevel_width=bevel_width, segments=2)
    else:
        set_smooth(obj, False)
    add_auto_uv(obj, mode="BOX", scale=1.5)
    assign_material(obj, material)
    return obj
