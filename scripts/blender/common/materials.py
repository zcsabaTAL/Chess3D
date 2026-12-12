"""glTF 2.0 compatible Principled BSDF material library for Chess3D (Blender 5.3).

Never calls `mat.use_nodes = True` (deprecated in Blender 5.3; materials already own a
`node_tree` with Principled BSDF + Material Output).
"""

from __future__ import annotations

from pathlib import Path
import bpy

from .textures import ensure_textures

MATERIAL_NAMES = (
    "Mat_White_Marble",
    "Mat_White_Gold",
    "Mat_White_Glow",
    "Mat_White_Steel",
    "Mat_Black_Obsidian",
    "Mat_Black_Steel",
    "Mat_Black_CyanGlow",
    "Mat_Black_CyanWire",
)


def _srgb_channel_to_linear(c: float) -> float:
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_to_linear_rgba(hex_color: str, alpha: float = 1.0) -> tuple[float, float, float, float]:
    """Convert `#RRGGBB` sRGB hex into Blender linear-space `(r, g, b, a)`."""
    h = hex_color.lstrip("#")
    if len(h) != 6:
        raise ValueError(f"Expected 6-char hex color, got: {hex_color!r}")
    r = _srgb_channel_to_linear(int(h[0:2], 16) / 255.0)
    g = _srgb_channel_to_linear(int(h[2:4], 16) / 255.0)
    b = _srgb_channel_to_linear(int(h[4:6], 16) / 255.0)
    return (r, g, b, alpha)


def _load_image(path: Path, colorspace: str) -> bpy.types.Image:
    img = bpy.data.images.load(str(path), check_existing=True)
    img.colorspace_settings.name = colorspace
    try:
        if not img.packed_file:
            img.pack()
    except RuntimeError:
        pass
    return img


def _new_material(name: str) -> tuple[bpy.types.Material, bpy.types.ShaderNodeBsdfPrincipled]:
    existing = bpy.data.materials.get(name)
    if existing is not None:
        bpy.data.materials.remove(existing)

    mat = bpy.data.materials.new(name=name)
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    output = nt.nodes.get("Material Output")
    if output is None:
        output = nt.nodes.new("ShaderNodeOutputMaterial")
        output.location = (400, 0)
    if bsdf is None:
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.location = (0, 0)
        nt.links.new(bsdf.outputs["BSDF"], output.inputs["Surface"])
    return mat, bsdf


def _add_tex_image(
    nt: bpy.types.NodeTree,
    image: bpy.types.Image,
    label: str,
    location: tuple[float, float],
) -> bpy.types.ShaderNodeTexImage:
    node = nt.nodes.new("ShaderNodeTexImage")
    node.image = image
    node.label = label
    node.location = location
    return node


def _connect_normal_map(
    nt: bpy.types.NodeTree,
    bsdf: bpy.types.ShaderNodeBsdfPrincipled,
    image: bpy.types.Image,
    strength: float = 0.5,
) -> None:
    tex = _add_tex_image(nt, image, "Normal", (-620, -300))
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nmap.location = (-280, -300)
    nmap.inputs["Strength"].default_value = strength
    nt.links.new(tex.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])


def build_all_materials(texture_dir: str | Path | None = None) -> dict[str, bpy.types.Material]:
    """Create all 8 Chess3D PBR materials (White/Human + Black/Symbiote) with embedded 1K textures."""
    tex_paths = ensure_textures(output_dir=texture_dir)
    mats: dict[str, bpy.types.Material] = {}

    # ------------------------------------------------------------------
    # Light ("The Old / Human Artisanal") palette
    # ------------------------------------------------------------------
    mat, bsdf = _new_material("Mat_White_Marble")
    nt = mat.node_tree
    img_albedo = _load_image(tex_paths["parchment_marble_albedo"], "sRGB")
    img_rough = _load_image(tex_paths["parchment_marble_roughness"], "Non-Color")
    img_norm = _load_image(tex_paths["parchment_marble_normal"], "Non-Color")

    tex_col = _add_tex_image(nt, img_albedo, "Albedo", (-500, 260))
    tex_rgh = _add_tex_image(nt, img_rough, "Roughness", (-500, 0))
    nt.links.new(tex_col.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(tex_rgh.outputs["Color"], bsdf.inputs["Roughness"])
    _connect_normal_map(nt, bsdf, img_norm, strength=0.45)

    bsdf.inputs["Metallic"].default_value = 0.0
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = 0.12
        bsdf.inputs["Coat Roughness"].default_value = 0.18
    mats["Mat_White_Marble"] = mat

    mat, bsdf = _new_material("Mat_White_Gold")
    nt = mat.node_tree
    img_gold_rgh = _load_image(tex_paths["antique_gold_roughness"], "Non-Color")
    bsdf.inputs["Base Color"].default_value = hex_to_linear_rgba("#D9A441")
    bsdf.inputs["Metallic"].default_value = 0.92
    bsdf.inputs["Roughness"].default_value = 0.26
    tex_gold_rgh = _add_tex_image(nt, img_gold_rgh, "Roughness", (-460, 0))
    nt.links.new(tex_gold_rgh.outputs["Color"], bsdf.inputs["Roughness"])
    mats["Mat_White_Gold"] = mat

    mat, bsdf = _new_material("Mat_White_Glow")
    bsdf.inputs["Base Color"].default_value = hex_to_linear_rgba("#FFD07A")
    bsdf.inputs["Metallic"].default_value = 0.40
    bsdf.inputs["Roughness"].default_value = 0.24
    bsdf.inputs["Emission Color"].default_value = hex_to_linear_rgba("#FFB84D")
    bsdf.inputs["Emission Strength"].default_value = 2.8
    mats["Mat_White_Glow"] = mat

    mat, bsdf = _new_material("Mat_White_Steel")
    nt = mat.node_tree
    bsdf.inputs["Base Color"].default_value = hex_to_linear_rgba("#C2AD8E")
    bsdf.inputs["Metallic"].default_value = 0.88
    bsdf.inputs["Roughness"].default_value = 0.26
    tex_wsteel_rgh = _add_tex_image(nt, img_gold_rgh, "Roughness", (-460, 0))
    nt.links.new(tex_wsteel_rgh.outputs["Color"], bsdf.inputs["Roughness"])
    mats["Mat_White_Steel"] = mat

    # ------------------------------------------------------------------
    # Dark ("The Modern / Human×AI Symbiote") palette
    # ------------------------------------------------------------------
    mat, bsdf = _new_material("Mat_Black_Obsidian")
    nt = mat.node_tree
    img_obs_col = _load_image(tex_paths["obsidian_stone_albedo"], "sRGB")
    img_obs_rgh = _load_image(tex_paths["obsidian_stone_roughness"], "Non-Color")
    img_obs_nrm = _load_image(tex_paths["obsidian_stone_normal"], "Non-Color")

    tex_obs_col = _add_tex_image(nt, img_obs_col, "Albedo", (-500, 260))
    tex_obs_rgh = _add_tex_image(nt, img_obs_rgh, "Roughness", (-500, 0))
    nt.links.new(tex_obs_col.outputs["Color"], bsdf.inputs["Base Color"])
    nt.links.new(tex_obs_rgh.outputs["Color"], bsdf.inputs["Roughness"])
    _connect_normal_map(nt, bsdf, img_obs_nrm, strength=0.55)

    bsdf.inputs["Metallic"].default_value = 0.05
    if "Specular IOR Level" in bsdf.inputs:
        bsdf.inputs["Specular IOR Level"].default_value = 0.55
    mats["Mat_Black_Obsidian"] = mat

    mat, bsdf = _new_material("Mat_Black_Steel")
    nt = mat.node_tree
    img_steel_rgh = _load_image(tex_paths["dark_steel_roughness"], "Non-Color")
    bsdf.inputs["Base Color"].default_value = hex_to_linear_rgba("#232A34")
    bsdf.inputs["Metallic"].default_value = 0.88
    bsdf.inputs["Roughness"].default_value = 0.28
    tex_steel_rgh = _add_tex_image(nt, img_steel_rgh, "Roughness", (-460, 0))
    nt.links.new(tex_steel_rgh.outputs["Color"], bsdf.inputs["Roughness"])
    mats["Mat_Black_Steel"] = mat

    mat, bsdf = _new_material("Mat_Black_CyanGlow")
    bsdf.inputs["Base Color"].default_value = (0.12, 0.85, 0.80, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.20
    bsdf.inputs["Roughness"].default_value = 0.22
    bsdf.inputs["Emission Color"].default_value = hex_to_linear_rgba("#2AE6D5")
    bsdf.inputs["Emission Strength"].default_value = 3.4
    mats["Mat_Black_CyanGlow"] = mat

    mat, bsdf = _new_material("Mat_Black_CyanWire")
    bsdf.inputs["Base Color"].default_value = (0.10, 0.72, 0.68, 1.0)
    bsdf.inputs["Metallic"].default_value = 0.65
    bsdf.inputs["Roughness"].default_value = 0.28
    bsdf.inputs["Emission Color"].default_value = hex_to_linear_rgba("#1DC4B8")
    bsdf.inputs["Emission Strength"].default_value = 2.2
    mats["Mat_Black_CyanWire"] = mat

    return mats


def normalize_theme(theme: str) -> str:
    """Normalize theme alias to canonical `'white'` or `'black'`."""
    t = theme.strip().lower()
    if t in ("white", "light", "human", "old", "artisanal"):
        return "white"
    if t in ("black", "dark", "symbiote", "modern", "ai"):
        return "black"
    raise ValueError(f"Unknown Chess3D theme: {theme!r} (expected 'white' or 'black')")


def get_theme_materials(
    theme: str,
    texture_dir: str | Path | None = None,
) -> dict[str, bpy.types.Material]:
    """Return theme-convenience aliases (`core`, `accent`, `glow`, `steel`, `wire`) + all `Mat_*` keys."""
    canon = normalize_theme(theme)
    all_mats = build_all_materials(texture_dir=texture_dir)
    if canon == "white":
        aliases = {
            "core": all_mats["Mat_White_Marble"],
            "accent": all_mats["Mat_White_Gold"],
            "glow": all_mats["Mat_White_Glow"],
            "steel": all_mats["Mat_White_Steel"],
            "wire": all_mats["Mat_White_Gold"],
        }
    else:
        aliases = {
            "core": all_mats["Mat_Black_Obsidian"],
            "accent": all_mats["Mat_Black_Steel"],
            "glow": all_mats["Mat_Black_CyanGlow"],
            "steel": all_mats["Mat_Black_Steel"],
            "wire": all_mats["Mat_Black_CyanWire"],
        }
    return {**all_mats, **aliases}
