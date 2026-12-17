---
name: chess-edit-studio
description: "Production toolkit and visual grammar for viral vertical Chess Shorts (1080x1920 @ 30fps, <20MB) covering three signature archetypes: (1) Arcade Boss-Hunt Hybrid (manga speedlines, glass shatter, target HUD, katana slash, palette shifts, 3D king topple), (2) 3D Cosmic Space Sacrifice (Three.js Staunton board, red threat beam, starfield board dissolve, lightning/shockwaves, legend tribute outro), and (3) Classical Music-Synced 2.5D Combo (bottom-crop hook, beat-locked classical stems, pin laser, starburst hanging queen, escalating CHECK/COMBO counters). Use when building, choreographing, or rendering dramatic 2.5D/3D viral chess reels, music-synced tactical combos, or boss-hunt puzzles."
---

# Chess Edit Studio — Viral 2.5D/3D Short Production Pipeline

Modular vertical video studio located in `/home/antigravity/chess-shorts-pipeline/studio/` built for **1080×1920 @ 30fps (<20 MB H.264)** Shorts & Reels. Never modify legacy `src/` files unless explicitly requested; author new productions inside `studio/` and `out/`.

## 1. The Three Viral Archetypes & Visual Grammar

| Archetype | Style Reference | Best Suited For | Signature Toolkit Calls |
|---|---|---|---|
| **A. Arcade Boss-Hunt Hybrid** | Knut Ravn (`1 ROOK Hunts 5 Pawns`) | Lopsided endgames, rook/queen hunts, puzzle challenges | `mode: "manga_intro"` -> `25d` tilted tabletop (`tiltX: 14..18`) + `hud.targetHunt` -> `glass_shatter` / `katana_slash` + palette rotation (`neutral_slate` -> `sage_green` -> `crimson_rage`) -> `mode: "3d"` + `hud.bossHp` + `spotlightSq` + `topples` (`king_topple.wav`) |
| **B. 3D Cosmic Space Sacrifice** | Heeramani (`Mate in 8`) | Sacrifices, forcing mates, dark hyper-stylized reels | `mode: "3d"` (`space_charcoal`) + `threatBeam` -> `boardDissolve: 0.96` into 850-star void -> `boardWash` (emerald/gold/crimson) + `lightning` (`lightning_strike.wav`) + `badges` -> `mode: "tribute_outro"` |
| **C. Classical Music-Synced Combo** | Beats of Chess (`Torre vs Lasker`) | Historical attacking games, windmills, sharp tactical arcs | `camera25d` bottom-crop zoom (`zoom: 1.48`) + `vertical_beam` reveal + `hud.matchup` -> `pins` + `padlock` -> `starburst` + red `highlights` + `hanging_q` -> `hud.combo` + `dizzy` + `hud.organicCta` -> zoom-out `hud.speech` + `white_flag` |

## 2. Production Workflow (5 Mandatory Steps)

### Step 1 — Run Stockfish 19 Tactical Extractor
```bash
node studio/tools/analyze_game.mjs \
  --pgn studio/demos/torre_lasker_1925.pgn \
  --depth 14 \
  --archetype classical_combo \
  --out out/analyzed_game.json
```
Extracts `evalCp`/`mate`/`winPctWhite`/`epLoss`, classifies every ply (`book`, `brilliant`, `great`, `best`, `excellent`, `good`, `inaccuracy`, `mistake`, `miss`, `blunder` with automatic en-prise sacrifice upgrading), ray-casts `pins[]`, detects `hanging[]`, tracks `checkStreak`, `combo`, `materialDeltaWhite`, and computes `focusSq` & `recommendedZoom`.

### Step 2 — Choose Audio Stems & SFX Keys
- **Original / Public-Domain Stems** (`assets/music/studio/`, generate if missing via `python3 studio/audio/music_studio.py`):
  - `fur_elise_edit.wav` (`38.0s @ 132 BPM` — Classical combo Beethoven arrangement)
  - `vivaldi_winter_boss.wav` (`58.0s @ 140 BPM` — Urgent baroque strings boss chase)
  - `dark_phonk_pulse.wav` (`46.0s @ 134 BPM` — 808 sub + distorted bell cosmic 3D)
  - Corresponding beat maps: `*_beats.json` (`beats`, `downbeats`, `phrases`, `drops`).
- **24 Procedural SFX** (`assets/sfx_studio/`, regenerate via `python3 studio/audio/sfx_bank.py`):
  `wood_move`, `wood_capture`, `check_sting`, `glass_shatter`, `katana_slash`, `lightning_strike`, `boss_hp_tick`, `pin_lock`, `king_topple`, `sub_drop`, `whip_whoosh`, `riser_850ms`, `combo_01`..`combo_12`.

### Step 3 — Assemble `edit_script.json`
Schema sections consumed by `studio/templates/unified_chess_edit.html` and `studio/audio/mix_edit.py`:
- `meta`: `{ fps: 30, width: 1080, height: 1920, duration, flipped, title }`
- `previewTimes`: Optional array of 12 timestamps (seconds) for the `6×2` QA sheet.
- `audio`: `{ track, windowStartSec, bedGain, pockets: [{ tStart, tEnd, gain }] }`
- `camera25d`: Keyframes `{ t, zoom, focusFile, focusRank, tiltX, dutchDeg, offsetX, offsetY, ease }` (`linear`, `quadInOut`, `cubicInOut`, `cubicOut`, `expoOut`, `backOut`, `snap`). Whip-pan blur triggers automatically from velocity.
- `camera3d`: Keyframes `{ t, radius, azimuthDeg, elevationDeg, focusFile, focusRank, fov, ease }`.
- `shakes`: `[{ t, amp, dur }]`.
- `timeline[]`: Segments `{ tStart, tEnd, mode: "manga_intro"|"25d"|"3d"|"tribute_outro", theme, fenBefore, fenAfter, move, highlights, pins, badges, pieceOverlays, topples, boardWash, boardDissolve, threatBeam, spotlightSq, vfx[], hud }`.
- `moves[]` & `sfxEvents[]`: Drive synchronized board ticks, risers (`riser_850ms`), silence pockets (`pocket: true`), and ascending `combo_01..12` tones in `mix_edit.py`.

Available **10 Board Themes** (`BOARD_THEMES`):
`neutral_slate`, `sage_green`, `crimson_rage`, `cyber_cyan`, `dark_spotlight`, `golden_finale`, `emerald_space`, `magenta_neon`, `classic_wood`, `space_charcoal`.

### Step 4 — Generate & Visually Inspect 12-Tile QA Sheet + Audio Mix
```bash
node studio/preview_edit.mjs out/edit_script.json out/preview_sheet.jpg
python3 studio/audio/mix_edit.py out/edit_script.json out/edit_audio.wav
```
**Mandatory Check**: Always view `out/preview_sheet.jpg` using `view_file` to verify fonts, contrast scrims, 3D starfield framing, HUD spacing, and exact move casing before full MP4 rendering.

### Step 5 — Render Parallel MP4 (`1080×1920 @ 30fps, <20MB`)
```bash
node studio/render_edit.mjs out/edit_script.json out/final_short.mp4 out/edit_audio.wav
```
Uses 2 parallel SwiftShader WebGL2 workers over ephemeral localhost HTTP, encodes H.264 (`crf 21`, `maxrate 2300k`, `yuv420p`, `aac 192k`, `-movflags +faststart`), and verifies cleanly with `ffprobe`.

## 3. Anti-Plagiarism & Editorial Rules
1. Never use CSS `text-transform: uppercase` on SAN notation (`25. Bf6!!`, `1. d4`, `43. g3`) — keep exact piece-letter casing (`K, Q, R, B, N` uppercase, pawn files `a-h` lowercase).
2. Adapt editing structures and kinetic grammar to your own original games, Stockfish 19 telemetry, procedural SFX, and public-domain/original stems — never copy proprietary scripts word-for-word or reuse third-party copyrighted audio.
3. Verify the showcase reference end-to-end anytime with `node studio/tools/build_demo_showcase.mjs`.
