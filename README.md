# Chess3D: Sanctum Dichotomy

**Play Live:** [https://zcsabatal.github.io/Chess3D/](https://zcsabatal.github.io/Chess3D/)

A browser-based 3D chess experience set inside a split Gothic cathedral arena, contrasting two sculptural factions: **The Old / Human Artisanal** (carved ivory-marble and antique gold) against **The Modern / Human x AI Symbiote** (fractured obsidian and bioluminescent cyan). Built with TypeScript, Three.js, headless Blender 5.3, Web Workers, and Firebase.

---

## Highlights

- **12 AAA 3D Chess Pieces:** Custom sculpted faction roster ("The Old / Human Artisanal" carved ivory-marble and antique gold vs. "The Modern / Human x AI Symbiote" split obsidian and bioluminescent cyan) produced through a headless Blender 5.3 + Tripo3D Pro PBR asset pipeline with embedded animations (`idle`, `move`, `attack`, `shatter`).
- **Split Gothic Cathedral Arena:** Real-time Three.js environment featuring a monumental marble-and-obsidian altar board, planar reflections, HDR selective bloom, 3D shatter combat physics on captures, and procedural Web Audio sound effects.
- **7-Tier Web Worker Chess AI:** Off-main-thread search engine spanning seven calibrated tiers from Beginner (400) to Grandmaster (1950), paired with 0-start authentic Elo scoring.
- **36 Classical Openings Trainer:** Interactive repertoire trainer worth up to 108 stars across Guided (annotated step-by-step) and Drill (memory recall) modes.
- **80 Engine-Verified Tactics Puzzles & Puzzle Rush:** Curated tactical training worth up to 240 stars, featuring randomized Puzzle Rush runs, smart under-3-star retry queues, and dedicated under-1000 Elo progression.
- **12-Track Original Instrumental Soundtrack:** Custom Suno orchestral and dark-ambient score organized into a dedicated Menu loop, 8 shuffled Arena battle tracks, and 3 shuffled Puzzle tracks.
- **Guest Mode, Cloud Sync & Leaderboard:** Jump straight in with zero-friction Guest Mode, or connect optional Google Sign-In (Firebase Auth and Firestore) for cross-device profile sync and the Global Top 50 Leaderboard.

---

## Tech Stack

- **3D Rendering & Physics:** Three.js (`0.170`), EffectComposer HDR selective bloom, planar floor reflections, custom `ShatterSystem` fracture debris
- **Chess Engine & Training:** `chess.js`, dedicated TypeScript Web Worker AI (`src/chess/ai.worker.ts`), opening book & verified tactics suite
- **3D Asset Pipeline:** Headless Blender 5.3 Python scripts + Tripo3D Pro PBR `.glb` rig & verification tooling (`scripts/blender/`)
- **Audio:** Dual-layer Web Audio procedural SFX (`SoundEngine`) + multi-playlist HTML5/Web Audio music controller (`MusicPlayer`)
- **Cloud & Deployment:** Firebase Auth & Firestore (optional sync and leaderboard), Vite 6, GitHub Actions -> GitHub Pages

---

## Local Development

Prerequisites: Node.js 22 LTS and npm.

```bash
# 1. Install dependencies
npm install

# 2. Start the Vite dev server (http://localhost:5173)
npm run dev

# 3. Run the chess, openings, puzzles, scoring, and audio unit tests
npm test

# 4. Type-check and create the production bundle in dist/
npm run build

# 5. Preview the production build locally
npm run preview
```

---

## Licensing & Attribution

Created by **Zoltán CSABA** (**CSABA Zoltán**).

This repository uses a dual noncommercial license structure:

- **Source Code (`src/`, `scripts/`, config, and build files):** Licensed under the **PolyForm Noncommercial License 1.0.0**. See [`LICENSE`](./LICENSE).
- **Creative Assets (`assets/` : 3D `.glb` models, textures, concept art, and original Suno `.mp3` soundtrack):** Licensed under **Creative Commons Attribution-NonCommercial 4.0 International (CC BY-NC 4.0)**. See [`LICENSE-ASSETS`](./LICENSE-ASSETS).

### Attribution Template

If you share, adapt, or showcase assets or noncommercial derivative work from this project, include:

> Chess3D: Sanctum Dichotomy by Zoltán CSABA (https://github.com/zcsabaTAL/Chess3D), licensed under CC BY-NC 4.0.

For commercial licensing inquiries (code or creative assets), please reach out via [https://github.com/zcsabaTAL/Chess3D](https://github.com/zcsabaTAL/Chess3D).
