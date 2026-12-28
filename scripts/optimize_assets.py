#!/usr/bin/env python3
"""Optimize Chess3D runtime assets (GLB embedded textures, PBR textures, concepts, MP3s).

Uses pure-Python GLB binary repacking (Pillow WebP + glTF 2.0 `EXT_texture_webp`) so all
geometry, vertex normals, UVs, 6-bone skins, 4 animation clips, material names, and
grounding (`minY == 0.0000`) stay byte-for-byte untouched without Blender re-export.

Examples:
  python3 scripts/optimize_assets.py --dry-run
  python3 scripts/optimize_assets.py --normal-mode lossless --rm-mode lossless
  python3 scripts/optimize_assets.py --only glb,textures,concepts,audio
"""

from __future__ import annotations

import argparse
import io
import json
import os
from pathlib import Path
import struct
import subprocess
import sys
from typing import Any

from PIL import Image

REPO_ROOT = Path(__file__).resolve().parents[1]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from scripts.blender.common.export_glb import inspect_glb_bytes

MODELS_DIR = REPO_ROOT / "assets" / "models"
MANIFEST_PATH = MODELS_DIR / "manifest.json"
TEXTURES_DIR = REPO_ROOT / "assets" / "textures"
CONCEPTS_DIR = REPO_ROOT / "assets" / "concepts"
AUDIO_DIR = REPO_ROOT / "assets" / "audio"

GLB_MAGIC = b"glTF"
GLB_VERSION = 2
CHUNK_JSON = 0x4E4F534A  # 'JSON'
CHUNK_BIN = 0x004E4942   # 'BIN\0'
EXT_WEBP = "EXT_texture_webp"


def _pad4(data: bytes, pad_byte: bytes) -> bytes:
    rem = len(data) % 4
    return data if rem == 0 else data + pad_byte * (4 - rem)


def encode_webp(raw: bytes, *, lossless: bool, quality: int, method: int = 5) -> bytes:
    """Encode an image byte payload to WebP (lossless RGB or lossy)."""
    with Image.open(io.BytesIO(raw)) as im:
        # Preserve alpha (including paletted PNG tRNS transparency) cleanly.
        if im.mode not in ("RGB", "RGBA"):
            has_alpha = "A" in im.getbands() or "transparency" in im.info
            im = im.convert("RGBA" if has_alpha else "RGB")
        buf = io.BytesIO()
        if lossless:
            im.save(buf, format="WEBP", lossless=True, quality=80, method=method)
        else:
            im.save(buf, format="WEBP", quality=quality, method=method)
        return buf.getvalue()


def _resolve_texture_image_index(tex_def: dict[str, Any]) -> int | None:
    ext = tex_def.get("extensions", {}).get(EXT_WEBP)
    if isinstance(ext, dict) and isinstance(ext.get("source"), int):
        return int(ext["source"])
    src = tex_def.get("source")
    return int(src) if isinstance(src, int) else None


def classify_glb_image_roles(gltf: dict[str, Any]) -> dict[int, str]:
    """Classify each glTF image index as 'normal', 'rm', or 'color' via material slots."""
    textures = gltf.get("textures", [])
    images = gltf.get("images", [])
    roles: dict[int, str] = {}

    def _mark_tex(tex_info: Any, role: str) -> None:
        if not isinstance(tex_info, dict):
            return
        tex_idx = tex_info.get("index")
        if not isinstance(tex_idx, int) or not (0 <= tex_idx < len(textures)):
            return
        img_idx = _resolve_texture_image_index(textures[tex_idx])
        if img_idx is None or not (0 <= img_idx < len(images)):
            return
        # Prioritize strict non-color PBR roles over color if ever shared.
        prev = roles.get(img_idx)
        if prev == "normal":
            return
        if role == "normal" or (role == "rm" and prev != "normal") or prev is None:
            roles[img_idx] = role

    for mat in gltf.get("materials", []):
        if not isinstance(mat, dict):
            continue
        _mark_tex(mat.get("normalTexture"), "normal")
        _mark_tex(mat.get("occlusionTexture"), "rm")
        _mark_tex(mat.get("emissiveTexture"), "color")
        pbr = mat.get("pbrMetallicRoughness")
        if isinstance(pbr, dict):
            _mark_tex(pbr.get("metallicRoughnessTexture"), "rm")
            _mark_tex(pbr.get("baseColorTexture"), "color")

    # Name fallback for any image not directly referenced by standard PBR slots.
    for idx, img in enumerate(images):
        if idx in roles:
            continue
        name = str(img.get("name", "")).lower()
        if "normal" in name:
            roles[idx] = "normal"
        elif "rough" in name or "metal" in name or name.endswith("_rm") or "_rm" in name:
            roles[idx] = "rm"
        else:
            roles[idx] = "color"

    return roles


def _parse_glb(raw: bytes, path: Path) -> tuple[dict[str, Any], bytes]:
    if len(raw) < 28:
        raise ValueError(f"GLB too small: {path}")
    magic, version, total_len = struct.unpack_from("<4sII", raw, 0)
    if magic != GLB_MAGIC or version != GLB_VERSION:
        raise ValueError(f"Invalid GLB header in {path}: magic={magic!r} version={version}")
    if total_len != len(raw):
        raise ValueError(f"Declared GLB length {total_len} != actual {len(raw)} in {path}")

    json_len, json_type = struct.unpack_from("<II", raw, 12)
    if json_type != CHUNK_JSON:
        raise ValueError(f"Expected JSON chunk first in {path}")
    json_end = 20 + json_len
    gltf = json.loads(raw[20:json_end].decode("utf-8"))

    if json_end + 8 > len(raw):
        raise ValueError(f"Missing BIN chunk in {path}")
    bin_len, bin_type = struct.unpack_from("<II", raw, json_end)
    if bin_type != CHUNK_BIN:
        raise ValueError(f"Expected BIN chunk second in {path}")
    bin_start = json_end + 8
    if bin_start + bin_len > len(raw):
        raise ValueError(
            f"Truncated BIN chunk in {path}: {bin_start + bin_len} > {len(raw)}"
        )
    bin_data = raw[bin_start : bin_start + bin_len]
    return gltf, bin_data


def _write_atomic(path: Path, payload: bytes) -> None:
    tmp = path.with_name(f".{path.name}.tmp")
    try:
        tmp.write_bytes(payload)
        os.replace(tmp, path)
    except Exception:
        tmp.unlink(missing_ok=True)
        raise


def optimize_glb_file(
    glb_path: Path,
    *,
    normal_mode: str,
    rm_mode: str,
    normal_quality: int,
    rm_quality: int,
    color_quality: int,
    method: int,
    dry_run: bool,
    force: bool,
) -> tuple[int, int, str]:
    """Repack a single GLB converting embedded PNG/JPEG textures to EXT_texture_webp."""
    before_info = inspect_glb_bytes(glb_path)
    raw = glb_path.read_bytes()
    orig_size = len(raw)
    gltf, bin_data = _parse_glb(raw, glb_path)

    buffers = gltf.get("buffers", [])
    if len(buffers) != 1:
        raise ValueError(f"Expected exactly 1 buffer in {glb_path}, found {len(buffers)}")

    buffer_views: list[dict[str, Any]] = gltf.get("bufferViews", [])
    images: list[dict[str, Any]] = gltf.get("images", [])
    textures: list[dict[str, Any]] = gltf.get("textures", [])
    accessors: list[dict[str, Any]] = gltf.get("accessors", [])

    if not images:
        return orig_size, orig_size, "skipped (no embedded images)"

    # Ensure no accessor shares a bufferView with an image.
    accessor_bvs: set[int] = set()
    for acc in accessors:
        if isinstance(acc.get("bufferView"), int):
            accessor_bvs.add(acc["bufferView"])
        sparse = acc.get("sparse")
        if isinstance(sparse, dict):
            for sub in ("indices", "values"):
                sub_obj = sparse.get(sub)
                if isinstance(sub_obj, dict) and isinstance(sub_obj.get("bufferView"), int):
                    accessor_bvs.add(sub_obj["bufferView"])

    roles = classify_glb_image_roles(gltf)
    bv_replacements: dict[int, bytes] = {}
    converted_image_indices: set[int] = set()
    embedded_images = [img for img in images if isinstance(img.get("bufferView"), int)]
    if not embedded_images:
        return orig_size, orig_size, "skipped (no embedded bufferView images)"

    already_migrated = (
        all(img.get("mimeType") == "image/webp" for img in embedded_images)
        and not before_info.get("webp_texture_errors")
    )

    if already_migrated and not force:
        return orig_size, orig_size, "skipped (already WebP)"

    for img_idx, img in enumerate(images):
        bv_idx = img.get("bufferView")
        if not isinstance(bv_idx, int):
            continue
        if bv_idx in accessor_bvs:
            raise ValueError(f"Image {img_idx} shares bufferView {bv_idx} with an accessor in {glb_path}")
        if bv_idx in bv_replacements:
            raise ValueError(f"Multiple images share bufferView {bv_idx} in {glb_path}")

        bv = buffer_views[bv_idx]
        offset = int(bv.get("byteOffset", 0))
        length = int(bv["byteLength"])
        if offset < 0 or length < 0 or offset + length > len(bin_data):
            raise ValueError(
                f"Out-of-bounds image bufferView[{bv_idx}] ({offset}+{length} > {len(bin_data)}) in {glb_path}"
            )
        img_bytes = bin_data[offset : offset + length]

        mime = img.get("mimeType", "")
        if mime == "image/webp" and not force:
            converted_image_indices.add(img_idx)
            continue

        role = roles.get(img_idx, "color")
        if role == "normal":
            webp_bytes = encode_webp(
                img_bytes,
                lossless=(normal_mode == "lossless"),
                quality=normal_quality,
                method=method,
            )
        elif role == "rm":
            webp_bytes = encode_webp(
                img_bytes,
                lossless=(rm_mode == "lossless"),
                quality=rm_quality,
                method=method,
            )
        else:
            webp_bytes = encode_webp(
                img_bytes,
                lossless=False,
                quality=color_quality,
                method=method,
            )

        bv_replacements[bv_idx] = webp_bytes
        img["mimeType"] = "image/webp"
        converted_image_indices.add(img_idx)

    # Update glTF texture definitions to strict EXT_texture_webp compliance.
    if converted_image_indices:
        for tex in textures:
            img_idx = _resolve_texture_image_index(tex)
            if img_idx is not None and img_idx in converted_image_indices:
                tex.pop("source", None)
                tex.setdefault("extensions", {})[EXT_WEBP] = {"source": img_idx}

        for list_key in ("extensionsUsed", "extensionsRequired"):
            ext_list = gltf.get(list_key)
            if not isinstance(ext_list, list):
                ext_list = []
                gltf[list_key] = ext_list
            if EXT_WEBP not in ext_list:
                ext_list.append(EXT_WEBP)

    # Rebuild BIN chunk preserving all non-image bufferViews with 4-byte alignment.
    new_bin = bytearray()
    for bv_idx, bv in enumerate(buffer_views):
        pad = (4 - (len(new_bin) % 4)) % 4
        if pad:
            new_bin.extend(b"\x00" * pad)

        new_offset = len(new_bin)
        if bv_idx in bv_replacements:
            chunk = bv_replacements[bv_idx]
        else:
            old_offset = int(bv.get("byteOffset", 0))
            old_len = int(bv["byteLength"])
            if old_offset < 0 or old_len < 0 or old_offset + old_len > len(bin_data):
                raise ValueError(
                    f"Out-of-bounds bufferView[{bv_idx}] ({old_offset}+{old_len} > {len(bin_data)}) in {glb_path}"
                )
            chunk = bin_data[old_offset : old_offset + old_len]

        new_bin.extend(chunk)
        bv["byteOffset"] = new_offset
        bv["byteLength"] = len(chunk)

    buffers[0]["byteLength"] = len(new_bin)
    bin_chunk_padded = _pad4(bytes(new_bin), b"\x00")
    json_chunk_padded = _pad4(
        json.dumps(gltf, separators=(",", ":"), ensure_ascii=False).encode("utf-8"),
        b" ",
    )

    total_len = 12 + 8 + len(json_chunk_padded) + 8 + len(bin_chunk_padded)
    out_bytes = (
        struct.pack("<4sII", GLB_MAGIC, GLB_VERSION, total_len)
        + struct.pack("<II", len(json_chunk_padded), CHUNK_JSON)
        + json_chunk_padded
        + struct.pack("<II", len(bin_chunk_padded), CHUNK_BIN)
        + bin_chunk_padded
    )

    if not dry_run:
        tmp = glb_path.with_name(f".{glb_path.name}.tmp")
        try:
            tmp.write_bytes(out_bytes)
            after_info = inspect_glb_bytes(tmp)
            if after_info["declared_length"] != after_info["file_size_bytes"]:
                raise RuntimeError(
                    f"GLB length mismatch on {glb_path.name}: "
                    f"{after_info['declared_length']} != {after_info['file_size_bytes']}"
                )
            if after_info.get("webp_texture_errors"):
                raise RuntimeError(
                    f"GLB EXT_texture_webp errors on {glb_path.name}: "
                    f"{after_info['webp_texture_errors']}"
                )
            for key in (
                "triangle_count",
                "vertex_count",
                "skin_count",
                "joint_names",
                "animation_names",
                "material_names",
                "bbox",
            ):
                if before_info[key] != after_info[key]:
                    raise RuntimeError(
                        f"GLB integrity mismatch on {glb_path.name} key={key}: "
                        f"{before_info[key]!r} != {after_info[key]!r}"
                    )
            os.replace(tmp, glb_path)
        except Exception:
            tmp.unlink(missing_ok=True)
            raise

    return orig_size, len(out_bytes), f"ok ({len(converted_image_indices)} textures)"


def optimize_textures_dir(
    *,
    normal_mode: str,
    rm_mode: str,
    normal_quality: int,
    rm_quality: int,
    color_quality: int,
    method: int,
    dry_run: bool,
) -> tuple[int, int, int]:
    """Convert `assets/textures/*.png` to `.webp` and remove superseded `.png` files."""
    orig_tot = new_tot = count = 0
    for png_path in sorted(TEXTURES_DIR.glob("*.png")):
        raw = png_path.read_bytes()
        name = png_path.name.lower()
        if "normal" in name:
            out = encode_webp(raw, lossless=(normal_mode == "lossless"), quality=normal_quality, method=method)
        elif "rough" in name or "metal" in name:
            out = encode_webp(raw, lossless=(rm_mode == "lossless"), quality=rm_quality, method=method)
        else:
            out = encode_webp(raw, lossless=False, quality=color_quality, method=method)

        orig_tot += len(raw)
        new_tot += len(out)
        count += 1
        webp_path = png_path.with_suffix(".webp")
        if not dry_run:
            _write_atomic(webp_path, out)
            png_path.unlink()
    return orig_tot, new_tot, count


def optimize_concepts_dir(*, quality: int, method: int, dry_run: bool) -> tuple[int, int, int]:
    """Convert top-level `assets/concepts/*.png` (never `clean/`) to `.webp`."""
    orig_tot = new_tot = count = 0
    for png_path in sorted(CONCEPTS_DIR.glob("*.png")):
        if not png_path.is_file():
            continue
        raw = png_path.read_bytes()
        out = encode_webp(raw, lossless=False, quality=quality, method=method)
        orig_tot += len(raw)
        new_tot += len(out)
        count += 1
        webp_path = png_path.with_suffix(".webp")
        if not dry_run:
            _write_atomic(webp_path, out)
            png_path.unlink()
    return orig_tot, new_tot, count


def _probe_mp3(path: Path) -> tuple[list[dict[str, Any]], float]:
    raw = subprocess.check_output(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "stream=codec_type,codec_name,bit_rate:format=duration,bit_rate",
            "-of",
            "json",
            str(path),
        ]
    )
    info = json.loads(raw.decode("utf-8"))
    streams = info.get("streams", [])
    duration = float(info.get("format", {}).get("duration", 0.0))
    return streams, duration


def optimize_audio_dir(*, bitrate_kbps: int, dry_run: bool, force: bool) -> tuple[int, int, int]:
    """Strip embedded cover art and re-encode `assets/audio/*.mp3` cleanly."""
    orig_tot = new_tot = count = 0
    for mp3_path in sorted(AUDIO_DIR.glob("*.mp3")):
        orig_size = mp3_path.stat().st_size
        streams, orig_dur = _probe_mp3(mp3_path)
        has_video = any(s.get("codec_type") != "audio" for s in streams)
        audio_streams = [s for s in streams if s.get("codec_type") == "audio"]
        cur_br = int(audio_streams[0].get("bit_rate") or 0) if audio_streams else 0

        if not has_video and 0 < cur_br <= (bitrate_kbps + 8) * 1000 and not force:
            orig_tot += orig_size
            new_tot += orig_size
            continue

        count += 1
        orig_tot += orig_size
        if dry_run:
            est_size = int(orig_dur * bitrate_kbps * 1000 / 8)
            new_tot += est_size
            continue

        tmp_path = mp3_path.with_name(f".{mp3_path.name}.tmp.mp3")
        try:
            subprocess.run(
                [
                    "ffmpeg",
                    "-y",
                    "-v",
                    "error",
                    "-i",
                    str(mp3_path),
                    "-map",
                    "0:a:0",
                    "-vn",
                    "-map_metadata",
                    "-1",
                    "-c:a",
                    "libmp3lame",
                    "-b:a",
                    f"{bitrate_kbps}k",
                    str(tmp_path),
                ],
                check=True,
            )
            new_streams, new_dur = _probe_mp3(tmp_path)
            if len(new_streams) != 1 or new_streams[0].get("codec_type") != "audio":
                raise RuntimeError(f"Unexpected stream layout after ffmpeg on {mp3_path.name}: {new_streams}")
            if abs(new_dur - orig_dur) > 0.35:
                raise RuntimeError(
                    f"Duration drift on {mp3_path.name}: {orig_dur:.2f}s -> {new_dur:.2f}s"
                )
            new_size = tmp_path.stat().st_size
            os.replace(tmp_path, mp3_path)
            new_tot += new_size
        except Exception:
            if tmp_path.exists():
                tmp_path.unlink()
            raise

    return orig_tot, new_tot, count


def sync_manifest(*, update_concepts_to_webp: bool, dry_run: bool) -> None:
    """Update `assets/models/manifest.json` fileSizeBytes and optional `.webp` conceptPath."""
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    for entry in manifest.get("pieces", []):
        model_rel = str(entry.get("modelPath", "")).lstrip("/")
        model_path = REPO_ROOT / model_rel
        if model_path.is_file():
            entry["fileSizeBytes"] = model_path.stat().st_size
        if update_concepts_to_webp:
            cp = str(entry.get("conceptPath", ""))
            if cp.endswith(".png"):
                cand = cp[:-4] + ".webp"
                if dry_run or (REPO_ROOT / cand.lstrip("/")).is_file():
                    entry["conceptPath"] = cand

    if not dry_run:
        _write_atomic(MANIFEST_PATH, (json.dumps(manifest, indent=2) + "\n").encode("utf-8"))


def main() -> int:
    parser = argparse.ArgumentParser(description="Optimize Chess3D runtime assets.")
    parser.add_argument("--normal-mode", choices=("lossless", "lossy"), default="lossless")
    parser.add_argument("--rm-mode", choices=("lossless", "lossy"), default="lossless")
    parser.add_argument("--normal-quality", type=int, default=90)
    parser.add_argument("--rm-quality", type=int, default=90)
    parser.add_argument("--color-quality", type=int, default=85)
    parser.add_argument("--concept-quality", type=int, default=85)
    parser.add_argument("--webp-method", type=int, default=5)
    parser.add_argument("--mp3-bitrate", type=int, default=128)
    parser.add_argument("--only", default="glb,textures,concepts,audio")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--force", action="store_true")
    args = parser.parse_args()

    targets = {t.strip().lower() for t in args.only.split(",") if t.strip()}
    mb = 1024 * 1024

    print(
        f"=== Chess3D Asset Optimizer ({'DRY-RUN' if args.dry_run else 'APPLY'}) ===\n"
        f"normal={args.normal_mode}(q={args.normal_quality}) "
        f"rm={args.rm_mode}(q={args.rm_quality}) "
        f"color=lossy(q={args.color_quality}) mp3={args.mp3_bitrate}k"
    )

    if "glb" in targets:
        glb_orig = glb_new = 0
        for p in sorted(MODELS_DIR.glob("*.glb")):
            o, n, status = optimize_glb_file(
                p,
                normal_mode=args.normal_mode,
                rm_mode=args.rm_mode,
                normal_quality=args.normal_quality,
                rm_quality=args.rm_quality,
                color_quality=args.color_quality,
                method=args.webp_method,
                dry_run=args.dry_run,
                force=args.force,
            )
            glb_orig += o
            glb_new += n
            print(f"  [GLB] {p.name:18s} {o/mb:5.2f} MB -> {n/mb:5.2f} MB ({status})")
        print(f"  [GLB TOTAL] {glb_orig/mb:5.2f} MB -> {glb_new/mb:5.2f} MB")

    if "textures" in targets:
        o, n, cnt = optimize_textures_dir(
            normal_mode=args.normal_mode,
            rm_mode=args.rm_mode,
            normal_quality=args.normal_quality,
            rm_quality=args.rm_quality,
            color_quality=args.color_quality,
            method=args.webp_method,
            dry_run=args.dry_run,
        )
        print(f"  [TEXTURES] {cnt} files: {o/mb:5.2f} MB -> {n/mb:5.2f} MB")

    if "concepts" in targets:
        o, n, cnt = optimize_concepts_dir(
            quality=args.concept_quality,
            method=args.webp_method,
            dry_run=args.dry_run,
        )
        print(f"  [CONCEPTS] {cnt} files: {o/mb:5.2f} MB -> {n/mb:5.2f} MB")

    if "glb" in targets or "concepts" in targets:
        sync_manifest(update_concepts_to_webp=("concepts" in targets), dry_run=args.dry_run)
        print("  [MANIFEST] assets/models/manifest.json synced")

    if "audio" in targets:
        o, n, cnt = optimize_audio_dir(
            bitrate_kbps=args.mp3_bitrate,
            dry_run=args.dry_run,
            force=args.force,
        )
        print(f"  [AUDIO] {cnt} re-encoded: {o/mb:5.2f} MB -> {n/mb:5.2f} MB")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
