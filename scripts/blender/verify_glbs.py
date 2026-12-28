#!/usr/bin/env python3
"""Standalone Python 3.13 GLB & Manifest verifier for Chess3D (NO `bpy` required).

Run:
  python3 scripts/blender/verify_glbs.py
"""

from __future__ import annotations

import json
from pathlib import Path
import sys
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from scripts.blender.common.export_glb import inspect_glb_bytes

MODELS_DIR = REPO_ROOT / "assets" / "models"
MANIFEST_PATH = MODELS_DIR / "manifest.json"

THEMES = ("white", "black")
PIECE_ORDER = ("pawn", "rook", "knight", "bishop", "queen", "king")
REQUIRED_CLIPS = ("idle", "move", "attack", "shatter")
REQUIRED_MANIFEST_KEYS = (
    "id",
    "theme",
    "pieceType",
    "label",
    "themeLabel",
    "modelPath",
    "conceptPath",
    "fileSizeBytes",
    "triangleCount",
    "jointCount",
    "animations",
    "bbox",
)

MIN_FILE_BYTES = 10 * 1024
MAX_FILE_BYTES = 8 * 1024 * 1024
MAX_RECOMMENDED_TRIS = 50_000


def verify_all() -> int:
    errors: list[str] = []
    warnings: list[str] = []
    inspected: dict[str, dict[str, Any]] = {}

    print("=== Chess3D GLB Asset Verification ===")

    # 1. Verify all 12 GLB files directly from binary chunks
    for theme in THEMES:
        for piece_type in PIECE_ORDER:
            piece_id = f"{theme}_{piece_type}"
            glb_path = MODELS_DIR / f"{piece_id}.glb"

            if not glb_path.is_file():
                errors.append(f"[{piece_id}] Missing GLB file: {glb_path}")
                continue

            try:
                info = inspect_glb_bytes(glb_path)
            except Exception as exc:  # noqa: BLE001
                errors.append(f"[{piece_id}] Failed to parse GLB: {exc}")
                continue

            inspected[piece_id] = info
            size_b = info["file_size_bytes"]
            tris = info["triangle_count"]
            bbox = info["bbox"]
            clips = set(info["animation_names"])
            mat_count = info["material_count"]
            skin_count = info["skin_count"]
            joint_count = len(info["joint_names"])

            piece_errs: list[str] = []
            if size_b <= MIN_FILE_BYTES:
                piece_errs.append(f"file too small ({size_b} B <= {MIN_FILE_BYTES} B)")
            if size_b >= MAX_FILE_BYTES:
                piece_errs.append(f"file too large ({size_b} B >= {MAX_FILE_BYTES} B)")
            if tris < 500:
                piece_errs.append(f"triangle count too low ({tris})")
            elif tris > MAX_RECOMMENDED_TRIS:
                piece_errs.append(f"triangle count exceeds budget ({tris} > {MAX_RECOMMENDED_TRIS})")
            elif tris > 35_000:
                warnings.append(f"[{piece_id}] High triangle count: {tris:,} (>35k target)")

            missing_clips = [c for c in REQUIRED_CLIPS if c not in clips]
            if missing_clips:
                piece_errs.append(f"missing animation clips: {missing_clips}")

            if abs(bbox["minY"]) >= 0.03:
                piece_errs.append(f"grounding violation: minY={bbox['minY']:.5f} (|minY| >= 0.03)")

            horiz = max(bbox["width"], bbox["depth"])
            if bbox["height"] <= horiz * 0.9:
                piece_errs.append(
                    f"not upright: height={bbox['height']:.3f} <= 0.9 * max(w={bbox['width']:.3f}, d={bbox['depth']:.3f})"
                )
            if min(bbox["width"], bbox["depth"]) < 0.45 or horiz > 1.50:
                piece_errs.append(
                    f"unexpected horizontal footprint: W={bbox['width']:.3f} D={bbox['depth']:.3f}"
                )

            if mat_count < 2:
                piece_errs.append(f"material_count={mat_count} (< 2)")
            if skin_count < 1:
                piece_errs.append(f"skin_count={skin_count} (< 1)")
            if joint_count < 6:
                piece_errs.append(f"joint_count={joint_count} (< 6)")
            for webp_err in info.get("webp_texture_errors", []):
                piece_errs.append(f"EXT_texture_webp: {webp_err}")

            status = "PASS" if not piece_errs else "FAIL"
            print(
                f"  [{status}] {piece_id:13s} | {size_b / 1024:7.1f} KB | "
                f"{tris:6,d} tris | mats={mat_count} skins={skin_count} joints={joint_count} | "
                f"H={bbox['height']:.3f} W={bbox['width']:.3f} D={bbox['depth']:.3f} minY={bbox['minY']:+.4f} | "
                f"clips={','.join(info['animation_names'])}"
            )
            for pe in piece_errs:
                errors.append(f"[{piece_id}] {pe}")

    # 2. Verify height progression per theme: pawn < rook <= knight < bishop < queen < king
    for theme in THEMES:
        ids = [f"{theme}_{p}" for p in PIECE_ORDER]
        if all(pid in inspected for pid in ids):
            h = {p: inspected[f"{theme}_{p}"]["bbox"]["height"] for p in PIECE_ORDER}
            ok_prog = (
                h["pawn"] < h["rook"] <= h["knight"] < h["bishop"] < h["queen"] < h["king"]
            )
            if ok_prog:
                print(
                    f"  [PASS] {theme:5s} height progression: "
                    + " < ".join(f"{p}={h[p]:.3f}" for p in PIECE_ORDER)
                )
            else:
                errors.append(
                    f"[{theme}] Height progression failed: "
                    + ", ".join(f"{p}={h[p]:.3f}" for p in PIECE_ORDER)
                )

    # 3. Verify manifest.json schema & consistency
    if not MANIFEST_PATH.is_file():
        errors.append(f"[manifest] Missing manifest file: {MANIFEST_PATH}")
    else:
        try:
            manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
        except Exception as exc:  # noqa: BLE001
            errors.append(f"[manifest] Invalid JSON: {exc}")
            manifest = None

        if isinstance(manifest, dict):
            pieces_list = manifest.get("pieces")
            if not isinstance(pieces_list, list) or len(pieces_list) != 12:
                errors.append(
                    f"[manifest] Expected 12 entries in `pieces`, got {len(pieces_list) if isinstance(pieces_list, list) else type(pieces_list)}"
                )
            else:
                by_id = {item.get("id"): item for item in pieces_list if isinstance(item, dict)}
                for theme in THEMES:
                    for piece_type in PIECE_ORDER:
                        pid = f"{theme}_{piece_type}"
                        item = by_id.get(pid)
                        if item is None:
                            errors.append(f"[manifest] Missing piece entry: {pid}")
                            continue
                        missing_keys = [k for k in REQUIRED_MANIFEST_KEYS if k not in item]
                        if missing_keys:
                            errors.append(f"[manifest:{pid}] Missing keys: {missing_keys}")
                        concept_rel = str(item.get("conceptPath", "")).lstrip("/")
                        if concept_rel and not (REPO_ROOT / concept_rel).is_file():
                            errors.append(f"[manifest:{pid}] conceptPath missing on disk: {concept_rel}")
                        model_rel = str(item.get("modelPath", "")).lstrip("/")
                        if model_rel and not (REPO_ROOT / model_rel).is_file():
                            errors.append(f"[manifest:{pid}] modelPath missing on disk: {model_rel}")
                        if pid in inspected:
                            if item.get("triangleCount") != inspected[pid]["triangle_count"]:
                                errors.append(
                                    f"[manifest:{pid}] triangleCount mismatch: {item.get('triangleCount')} vs {inspected[pid]['triangle_count']}"
                                )
                            if item.get("fileSizeBytes") != inspected[pid]["file_size_bytes"]:
                                errors.append(
                                    f"[manifest:{pid}] fileSizeBytes mismatch: {item.get('fileSizeBytes')} vs {inspected[pid]['file_size_bytes']}"
                                )
                print(f"  [PASS] manifest.json validated ({len(pieces_list)} entries)")

    if warnings:
        print("\nWarnings:")
        for w in warnings:
            print(f"  ! {w}")

    if errors:
        print(f"\nFAILED with {len(errors)} error(s):")
        for e in errors:
            print(f"  - {e}")
        return 1

    print("\nALL 12 GLBs + manifest.json PASSED VERIFICATION!")
    return 0


if __name__ == "__main__":
    raise SystemExit(verify_all())
