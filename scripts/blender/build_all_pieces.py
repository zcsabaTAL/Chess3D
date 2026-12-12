"""Build and export all 12 Chess3D GLB assets + `assets/models/manifest.json` (Blender 5.3).

Run via headless Blender:
  /Applications/Blender.app/Contents/MacOS/Blender --background \
    --python-exit-code 1 --python scripts/blender/build_all_pieces.py
"""

from __future__ import annotations

from datetime import datetime, timezone
import json
from pathlib import Path
import sys
import time
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from scripts.blender.common import (
    ensure_textures,
    export_scene_to_glb,
    inspect_glb_bytes,
)
from scripts.blender.pieces import (
    PIECE_METADATA,
    PIECE_ORDER,
    THEME_LABELS,
)
from scripts.blender.pieces import bishop, king, knight, pawn, queen, rook

BUILDERS = {
    "pawn": pawn.build_piece,
    "rook": rook.build_piece,
    "knight": knight.build_piece,
    "bishop": bishop.build_piece,
    "queen": queen.build_piece,
    "king": king.build_piece,
}

THEMES: tuple[str, ...] = ("white", "black")
MODELS_DIR = REPO_ROOT / "assets" / "models"


def build_all() -> dict[str, Any]:
    t0 = time.perf_counter()
    MODELS_DIR.mkdir(parents=True, exist_ok=True)

    print("[Chess3D] Ensuring 1K PBR textures...")
    tex_paths = ensure_textures()
    print(f"[Chess3D] Ready: {len(tex_paths)} PBR texture maps.")

    entries: list[dict[str, Any]] = []

    for theme in THEMES:
        for piece_type in PIECE_ORDER:
            pt0 = time.perf_counter()
            piece_id = f"{theme}_{piece_type}"
            out_glb = MODELS_DIR / f"{piece_id}.glb"
            pmeta = PIECE_METADATA[piece_type]

            print(f"[Chess3D] Building {piece_id} (target_h={pmeta['target_height']:.2f})...")
            armature, meshes, _meta = BUILDERS[piece_type](theme)

            # Pieces are already strictly grounded at Z=0, centered on pedestal (0,0), and scaled
            # to exact target height via `scale_and_ground_centered`.
            export_scene_to_glb(
                out_glb,
                armature_obj=armature,
                mesh_objs=meshes,
                normalize=False,
            )

            info = inspect_glb_bytes(out_glb)
            elapsed = time.perf_counter() - pt0

            entry = {
                "id": piece_id,
                "theme": theme,
                "pieceType": piece_type,
                "label": pmeta["label"],
                "themeLabel": THEME_LABELS[theme],
                "modelPath": f"/assets/models/{piece_id}.glb",
                "conceptPath": f"/assets/concepts/{pmeta['concept_file']}",
                "fileSizeBytes": info["file_size_bytes"],
                "triangleCount": info["triangle_count"],
                "jointCount": len(info["joint_names"]),
                "animations": info["animation_names"],
                "bbox": info["bbox"],
            }
            entries.append(entry)

            print(
                f"  -> {out_glb.name}: {info['triangle_count']:,} tris | "
                f"{info['file_size_bytes'] / 1024:.1f} KB | "
                f"H={info['bbox']['height']:.3f} minY={info['bbox']['minY']:.4f} | "
                f"clips={info['animation_names']} ({elapsed:.2f}s)"
            )

    manifest = {
        "version": 1,
        "generatedAt": datetime.now(timezone.utc).isoformat(),
        "themes": [
            {"id": t, "label": THEME_LABELS[t]} for t in THEMES
        ],
        "pieceOrder": list(PIECE_ORDER),
        "pieces": entries,
    }

    manifest_path = MODELS_DIR / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")

    total_time = time.perf_counter() - t0
    print(f"[Chess3D] Exported {len(entries)} GLBs + {manifest_path.name} in {total_time:.2f}s.")
    return manifest


if __name__ == "__main__":
    build_all()
