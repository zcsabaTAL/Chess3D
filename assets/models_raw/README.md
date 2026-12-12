# Raw Sculpted GLB Staging (`assets/models_raw/`)

Drop raw AI-generated or hand-sculpted `.glb` chess pieces (from Tripo3D, Hunyuan3D / `hy3d.dev`, Meshy, or Blender) into this folder, then run `scripts/blender/import_sculpted.py` via headless Blender 5.3 to convert them into game-ready Chess3D assets.

## Expected Filenames (for `--all` Auto-Discovery)

| Theme | Filenames |
| :--- | :--- |
| White (The Old / Human Artisanal) | `white_pawn.glb`, `white_rook.glb`, `white_knight.glb`, `white_bishop.glb`, `white_queen.glb`, `white_king.glb` |
| Black (The Modern / HumanxAI Symbiote) | `black_pawn.glb`, `black_rook.glb`, `black_knight.glb`, `black_bishop.glb`, `black_queen.glb`, `black_king.glb` |

## Official Piece Height Ladder

Every imported sculpture is automatically grounded (`minY = 0.0000` in Three.js Y-up), centered on its pedestal, and scaled to the exact official height:

- `pawn`: `1.15`
- `rook`: `1.45`
- `knight`: `1.55`
- `bishop`: `1.70`
- `queen`: `1.95`
- `king`: `2.15`

## CLI Usage

### 1. Import a Single Piece

```bash
/Applications/Blender.app/Contents/MacOS/Blender --background --python-exit-code 1 \
  --python scripts/blender/import_sculpted.py -- \
  --input assets/models_raw/white_king.glb \
  --piece white_king \
  --update-manifest
```

### 2. Batch-Import All Staged Pieces (`--all`)

Processes every matching `{white,black}_{piece}.glb` found in `assets/models_raw/` and updates `assets/models/manifest.json` once at the end:

```bash
/Applications/Blender.app/Contents/MacOS/Blender --background --python-exit-code 1 \
  --python scripts/blender/import_sculpted.py -- \
  --all --update-manifest
```

### 3. Common Options

- `--target-tris 16000`: Decimate high-poly sculpts via UV-preserving `COLLAPSE` to keep browser frame rates smooth (default `16000`). Textures larger than `1024x1024` are downscaled automatically.
- `--yaw <degrees>`: Rotate around Blender Z-up before grounding if the source generator faces the wrong direction (Chess3D pieces face `-Y` in Blender / `+Z` in Three.js; try `--yaw 180`, `--yaw 90`, or `--yaw -90`).
- `--keep-source-base` (default): Preserves the AI sculpture's own round pedestal, clamped to the chess tile footprint (`<= 0.88`).
- `--replace-base`: Trims the bottom 13% of an uneven AI base and seats the statue onto Chess3D's procedural lathe pedestal.
- `--mode auto|textured|untextured`:
  - `auto` (default) inspects Principled BSDF Base Color for an image texture.
  - `textured` preserves imported PBR maps (Tripo3D) and renames materials to `Mat_White_Marble_Sculpt` / `Mat_Black_Obsidian_Sculpt` so Three.js applies the museum Fresnel rim and Black half-hologram cyan wireframe overlay automatically.
  - `untextured` generates box UVs if missing and applies Chess3D's procedural marble/gold or obsidian/cyan PBR materials (`hy3d.dev` raw meshes).
- `--update-manifest`: Syncs `fileSizeBytes`, `triangleCount`, `jointCount`, `animations`, and `bbox` in `assets/models/manifest.json`.

## Safe Backups & Verification

Before overwriting any existing file in `assets/models/<piece>.glb`, the pipeline automatically saves the original procedural GLB to `assets/models_procedural_backup/<piece>.glb` (if no backup exists yet), so reverting is a simple file copy.

After importing into `assets/models/`, run the standalone GLB verifier:

```bash
python3 scripts/blender/verify_glbs.py
```
