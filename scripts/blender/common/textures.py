"""Procedural 1K (1024x1024) PBR texture generator for Chess3D (Blender 5.3).

Generates seamless tileable PBR maps in `assets/textures/`:
- parchment_marble_{albedo,roughness,normal}.png
- obsidian_stone_{albedo,roughness,normal}.png
- antique_gold_roughness.png
- dark_steel_roughness.png

Run directly via headless Blender:
  /Applications/Blender.app/Contents/MacOS/Blender --background \
    --python-exit-code 1 --python scripts/blender/common/textures.py
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

try:
    import numpy as np
except ImportError:  # pragma: no cover - allows importing constants from system Python
    np = None  # type: ignore[assignment]

try:
    import bpy
except ImportError:  # pragma: no cover - allows static inspection outside Blender
    bpy = None

REPO_ROOT = Path(__file__).resolve().parents[3]
TEXTURE_DIR = REPO_ROOT / "assets" / "textures"

TEXTURE_FILES: dict[str, str] = {
    "parchment_marble_albedo": "parchment_marble_albedo.png",
    "parchment_marble_roughness": "parchment_marble_roughness.png",
    "parchment_marble_normal": "parchment_marble_normal.png",
    "obsidian_stone_albedo": "obsidian_stone_albedo.png",
    "obsidian_stone_roughness": "obsidian_stone_roughness.png",
    "obsidian_stone_normal": "obsidian_stone_normal.png",
    "antique_gold_roughness": "antique_gold_roughness.png",
    "dark_steel_roughness": "dark_steel_roughness.png",
}


def _fade(t: np.ndarray) -> np.ndarray:
    """Quintic smoothstep curve for C2-continuous interpolation."""
    return t * t * t * (t * (t * 6.0 - 15.0) + 10.0)


def _periodic_value_noise(
    size: int,
    freq_x: int,
    freq_y: int,
    rng: np.random.Generator,
) -> np.ndarray:
    """Generate a seamless tileable 2D value noise array in [0, 1]."""
    grid = rng.random((freq_y, freq_x), dtype=np.float32)

    xs = np.linspace(0.0, float(freq_x), size, endpoint=False, dtype=np.float32)
    ys = np.linspace(0.0, float(freq_y), size, endpoint=False, dtype=np.float32)

    x0 = np.floor(xs).astype(np.int32) % freq_x
    y0 = np.floor(ys).astype(np.int32) % freq_y
    x1 = (x0 + 1) % freq_x
    y1 = (y0 + 1) % freq_y

    tx = _fade(xs - np.floor(xs))[None, :]
    ty = _fade(ys - np.floor(ys))[:, None]

    c00 = grid[np.ix_(y0, x0)]
    c10 = grid[np.ix_(y0, x1)]
    c01 = grid[np.ix_(y1, x0)]
    c11 = grid[np.ix_(y1, x1)]

    nx0 = c00 * (1.0 - tx) + c10 * tx
    nx1 = c01 * (1.0 - tx) + c11 * tx
    return (nx0 * (1.0 - ty) + nx1 * ty).astype(np.float32)


def _periodic_fbm(
    size: int,
    base_freq_x: int,
    base_freq_y: int,
    octaves: int,
    persistence: float,
    rng: np.random.Generator,
) -> np.ndarray:
    """Tileable multi-octave fractal Brownian motion in [0, 1]."""
    acc = np.zeros((size, size), dtype=np.float32)
    amp = 1.0
    norm = 0.0
    fx = base_freq_x
    fy = base_freq_y
    for _ in range(octaves):
        acc += amp * _periodic_value_noise(size, min(fx, size), min(fy, size), rng)
        norm += amp
        amp *= persistence
        fx *= 2
        fy *= 2
    return acc / max(norm, 1e-6)


def _height_to_normal(height: np.ndarray, strength: float = 2.0) -> np.ndarray:
    """Convert a tileable scalar height map [0, 1] into an OpenGL tangent normal RGB map."""
    dx = (np.roll(height, -1, axis=1) - np.roll(height, 1, axis=1)) * 0.5 * strength
    dy = (np.roll(height, -1, axis=0) - np.roll(height, 1, axis=0)) * 0.5 * strength

    nx = -dx
    ny = -dy
    nz = np.ones_like(height, dtype=np.float32)

    inv_len = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz + 1e-8)
    nx *= inv_len
    ny *= inv_len
    nz *= inv_len

    rgb = np.empty((height.shape[0], height.shape[1], 3), dtype=np.float32)
    rgb[..., 0] = np.clip(nx * 0.5 + 0.5, 0.0, 1.0)
    rgb[..., 1] = np.clip(ny * 0.5 + 0.5, 0.0, 1.0)
    rgb[..., 2] = np.clip(nz * 0.5 + 0.5, 0.0, 1.0)
    return rgb


def _save_png(rgb_or_gray: np.ndarray, out_path: Path, is_srgb: bool) -> Path:
    """Write a float32 HxW or HxWx3 image in [0, 1] to PNG using Blender's image API."""
    if bpy is None:
        raise RuntimeError("Blender bpy module is required to save PNG textures.")

    out_path.parent.mkdir(parents=True, exist_ok=True)
    h, w = rgb_or_gray.shape[:2]

    if rgb_or_gray.ndim == 2:
        rgba = np.empty((h, w, 4), dtype=np.float32)
        rgba[..., 0] = rgb_or_gray
        rgba[..., 1] = rgb_or_gray
        rgba[..., 2] = rgb_or_gray
        rgba[..., 3] = 1.0
    elif rgb_or_gray.shape[2] == 3:
        rgba = np.empty((h, w, 4), dtype=np.float32)
        rgba[..., :3] = rgb_or_gray
        rgba[..., 3] = 1.0
    else:
        rgba = rgb_or_gray.astype(np.float32, copy=False)

    rgba = np.clip(rgba, 0.0, 1.0)

    # Blender Image.save() encodes pixel buffer as raw values matching the image colorspace.
    # For sRGB textures, convert sRGB [0,1] into Blender's linear float buffer so sRGB PNG
    # output preserves the intended hex values accurately.
    if is_srgb:
        rgb_srgb = rgba[..., :3]
        linear = np.where(
            rgb_srgb <= 0.04045,
            rgb_srgb / 12.92,
            np.power((rgb_srgb + 0.055) / 1.055, 2.4),
        )
        rgba_out = rgba.copy()
        rgba_out[..., :3] = linear
    else:
        rgba_out = rgba

    img_name = f"_gen_{out_path.stem}"
    existing = bpy.data.images.get(img_name)
    if existing is not None:
        bpy.data.images.remove(existing)

    img = bpy.data.images.new(name=img_name, width=w, height=h, alpha=False, float_buffer=False)
    img.colorspace_settings.name = "sRGB" if is_srgb else "Non-Color"
    img.pixels.foreach_set(rgba_out.ravel())
    img.filepath_raw = str(out_path)
    img.file_format = "PNG"
    img.save()
    bpy.data.images.remove(img)
    return out_path


def _generate_parchment_marble(size: int, out_dir: Path) -> dict[str, Path]:
    """Generate warm ivory-parchment marble (#E8DFCE) albedo, roughness, and normal maps."""
    rng = np.random.default_rng(104729)

    u = np.linspace(0.0, 1.0, size, endpoint=False, dtype=np.float32)[None, :]
    v = np.linspace(0.0, 1.0, size, endpoint=False, dtype=np.float32)[:, None]

    warp1 = _periodic_fbm(size, 4, 4, octaves=5, persistence=0.55, rng=rng)
    warp2 = _periodic_fbm(size, 6, 6, octaves=4, persistence=0.52, rng=rng)
    fine = _periodic_fbm(size, 24, 24, octaves=3, persistence=0.5, rng=rng)

    # Diagonal domain-warped marble veins (periodic in u, v)
    phase_main = 2.0 * np.pi * (2.0 * u + 1.0 * v) + 5.2 * warp1 + 1.4 * warp2
    vein_main = np.power(1.0 - np.abs(np.sin(phase_main)), 9.0)

    phase_sec = 2.0 * np.pi * (1.0 * u - 3.0 * v) + 4.4 * warp2 + 1.8 * warp1
    vein_sec = np.power(1.0 - np.abs(np.sin(phase_sec)), 14.0) * 0.65

    vein_mask = np.clip(vein_main * 0.85 + vein_sec, 0.0, 1.0)

    # Base ivory-parchment #E8DFCE -> (0.910, 0.875, 0.808)
    base_light = np.array([0.925, 0.892, 0.828], dtype=np.float32)
    base_warm = np.array([0.878, 0.832, 0.752], dtype=np.float32)
    vein_col = np.array([0.695, 0.618, 0.515], dtype=np.float32)
    gold_fleck = np.array([0.825, 0.725, 0.545], dtype=np.float32)

    cloud = np.clip(warp1 * 0.7 + fine * 0.3, 0.0, 1.0)[..., None]
    albedo = base_light * (1.0 - cloud) + base_warm * cloud
    albedo = albedo * (1.0 - vein_mask[..., None] * 0.62) + vein_col * (vein_mask[..., None] * 0.62)

    # Subtle antique warm mineral flecks along secondary veins
    fleck_mask = np.clip((vein_sec - 0.35) * 2.0, 0.0, 1.0)[..., None] * 0.35
    albedo = albedo * (1.0 - fleck_mask) + gold_fleck * fleck_mask
    albedo = np.clip(albedo, 0.0, 1.0)

    # Polished satin stone roughness (0.20 .. 0.38), veins slightly more matte
    roughness = np.clip(0.21 + 0.09 * warp2 + 0.05 * fine + 0.11 * vein_mask, 0.16, 0.44)

    # Subtle recessed vein + micro-grain height for tangent-space normal
    height = np.clip(0.65 - 0.32 * vein_mask + 0.12 * fine + 0.08 * warp2, 0.0, 1.0)
    normal = _height_to_normal(height, strength=2.6)

    return {
        "parchment_marble_albedo": _save_png(albedo, out_dir / TEXTURE_FILES["parchment_marble_albedo"], is_srgb=True),
        "parchment_marble_roughness": _save_png(
            roughness, out_dir / TEXTURE_FILES["parchment_marble_roughness"], is_srgb=False
        ),
        "parchment_marble_normal": _save_png(normal, out_dir / TEXTURE_FILES["parchment_marble_normal"], is_srgb=False),
    }


def _generate_obsidian_stone(size: int, out_dir: Path) -> dict[str, Path]:
    """Generate deep matte ink-obsidian (#171C22) albedo, roughness, and normal maps."""
    rng = np.random.default_rng(209917)

    broad = _periodic_fbm(size, 5, 5, octaves=4, persistence=0.52, rng=rng)
    ridge_base = _periodic_fbm(size, 8, 8, octaves=4, persistence=0.55, rng=rng)
    grain = _periodic_fbm(size, 32, 32, octaves=3, persistence=0.55, rng=rng)
    micro = _periodic_value_noise(size, 128, 128, rng)

    # Sharp volcanic hairline facets via ridged noise
    facets = np.power(1.0 - np.abs(2.0 * ridge_base - 1.0), 6.0)
    cracks = np.power(1.0 - np.abs(2.0 * broad - 1.0), 12.0)

    # Deep ink-obsidian #171C22 -> (0.090, 0.110, 0.133)
    deep_ink = np.array([0.072, 0.088, 0.108], dtype=np.float32)
    mid_obsidian = np.array([0.104, 0.126, 0.152], dtype=np.float32)
    facet_sheen = np.array([0.165, 0.205, 0.238], dtype=np.float32)

    mix_t = np.clip(broad * 0.55 + grain * 0.35 + micro * 0.10, 0.0, 1.0)[..., None]
    albedo = deep_ink * (1.0 - mix_t) + mid_obsidian * mix_t
    albedo = albedo * (1.0 - facets[..., None] * 0.38) + facet_sheen * (facets[..., None] * 0.38)
    albedo = albedo * (1.0 - cracks[..., None] * 0.25)
    albedo = np.clip(albedo, 0.0, 1.0)

    # Matte volcanic obsidian with glossier facet edges (0.30 .. 0.52)
    roughness = np.clip(0.44 + 0.08 * grain + 0.04 * micro - 0.14 * facets + 0.06 * cracks, 0.24, 0.58)

    # Mineral micro-grain + subtle faceted relief
    height = np.clip(0.50 + 0.22 * facets - 0.20 * cracks + 0.14 * grain + 0.06 * micro, 0.0, 1.0)
    normal = _height_to_normal(height, strength=3.2)

    return {
        "obsidian_stone_albedo": _save_png(albedo, out_dir / TEXTURE_FILES["obsidian_stone_albedo"], is_srgb=True),
        "obsidian_stone_roughness": _save_png(
            roughness, out_dir / TEXTURE_FILES["obsidian_stone_roughness"], is_srgb=False
        ),
        "obsidian_stone_normal": _save_png(normal, out_dir / TEXTURE_FILES["obsidian_stone_normal"], is_srgb=False),
    }


def _generate_metal_roughness_maps(size: int, out_dir: Path) -> dict[str, Path]:
    """Generate brushed antique gold and forged dark steel roughness maps."""
    rng_gold = np.random.default_rng(314159)
    # Anisotropic horizontal brushed lathe streaks + antique patina patches
    streaks = _periodic_fbm(size, 6, 96, octaves=3, persistence=0.5, rng=rng_gold)
    patina = _periodic_fbm(size, 8, 8, octaves=4, persistence=0.55, rng=rng_gold)
    gold_rough = np.clip(0.18 + 0.11 * streaks + 0.09 * patina, 0.15, 0.40)

    rng_steel = np.random.default_rng(271828)
    # Forged hammered dimples + cross-brushed micro-scratches
    forged = _periodic_fbm(size, 14, 14, octaves=4, persistence=0.54, rng=rng_steel)
    scratch_a = _periodic_fbm(size, 12, 80, octaves=2, persistence=0.5, rng=rng_steel)
    scratch_b = _periodic_fbm(size, 80, 12, octaves=2, persistence=0.5, rng=rng_steel)
    steel_rough = np.clip(0.20 + 0.12 * forged + 0.05 * scratch_a + 0.04 * scratch_b, 0.16, 0.42)

    return {
        "antique_gold_roughness": _save_png(
            gold_rough, out_dir / TEXTURE_FILES["antique_gold_roughness"], is_srgb=False
        ),
        "dark_steel_roughness": _save_png(
            steel_rough, out_dir / TEXTURE_FILES["dark_steel_roughness"], is_srgb=False
        ),
    }


def generate_all_textures(
    output_dir: str | Path | None = None,
    size: int = 1024,
    force: bool = False,
) -> dict[str, Path]:
    """Generate all 1K PBR PNG textures in `output_dir` (default: `assets/textures`)."""
    out_dir = Path(output_dir) if output_dir is not None else TEXTURE_DIR
    out_dir.mkdir(parents=True, exist_ok=True)

    expected = {key: out_dir / fname for key, fname in TEXTURE_FILES.items()}
    if not force and all(p.is_file() and p.stat().st_size > 0 for p in expected.values()):
        return expected

    generated: dict[str, Path] = {}
    generated.update(_generate_parchment_marble(size, out_dir))
    generated.update(_generate_obsidian_stone(size, out_dir))
    generated.update(_generate_metal_roughness_maps(size, out_dir))
    return generated


def ensure_textures(
    output_dir: str | Path | None = None,
    size: int = 1024,
) -> dict[str, Path]:
    """Ensure all required 1K PBR textures exist on disk, generating only if missing."""
    return generate_all_textures(output_dir=output_dir, size=size, force=False)


if __name__ == "__main__":
    paths = generate_all_textures(force=True)
    print(f"Generated {len(paths)} PBR textures in {TEXTURE_DIR}:")
    for key, p in sorted(paths.items()):
        print(f"  - {key}: {p.name} ({p.stat().st_size:,} bytes)")
