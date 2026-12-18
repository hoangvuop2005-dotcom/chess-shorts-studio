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
| **D. Drive-Grade Viral Phonk / Cinema** | `ref_game12.mp4` / `viral_phonk_cinema.html` | World-class blitz/championship tactics & sacrifices | Persistent 3D tilt (`rotateX 5-8°`, `rotateY ±3°`, `rotateZ ±1.5°`) + kick bass pump (`1.8-2.8%`) + multi-axis trauma shake (`X+Y+rotateZ`, `28-36px / ±3.1° / 0.64s` on drops) + `#vfx-canvas` (`1080×1920`) full-screen shatter crack webs overflowing board edges over `#000000` + `1.6s` glowing neon vector beam + RGB chromatic glitch split + B&W/single-tint full-bleed portraits with diagonal scrolling name watermarks & focus-rack blur + real Brazilian/Drift Phonk or Opera-Bass breakdown->drop tracks |

## 2. Production Workflow (7 Mandatory Steps)

### Step 1 — Run Stockfish 19 Tactical Extractor (Minimum `--depth 20`)
```bash
node studio/tools/analyze_game.mjs \
  --pgn studio/demos/torre_lasker_1925.pgn \
  --depth 20 --workers 4 --multipv 2 --threads 4 --hash 256 \
  --archetype classical_combo \
  --out out/analyzed_game.json
```
Extracts `evalCp`/`mate`/`winPctWhite`/`epLoss` at **Stockfish 19 depth >= 20** (never run < depth 20 for final shorts unless verified raw Chess.com Game Review depth >= 20 exists), auto-detects **Opening Book depth** from `[ECOUrl]` (`meta.bookPlies` & `meta.outOfBookPly`, falling back to `--opening-plies` if omitted), classifies every ply across all 10 Chess.com tiers (`book`, `brilliant`, `great`, `best`, `excellent`, `good`, `inaccuracy`, `mistake`, `miss`, `blunder` with automatic en-prise sacrifice upgrading), ray-casts `pins[]`, detects `hanging[]`, tracks `checkStreak`, `combo`, `materialDeltaWhite`, and computes `focusSq` & `recommendedZoom`.

### Step 2 — Choose Music Style (`studio/audio/music_catalog.json`) & SFX Keys
- **6 Viral Chess Shorts Styles** (always cross-check `studio/audio/music_catalog.json` & `pairingMatrix` before picking):
  1. **`brazilian_phonk`** — `assets/music/phonk/favela_bass_48s_scc.wav` (`130.8 BPM`, Breakdown -> Drop) & `favela_bass_brazilian_phonk.mp3` (SCC blitz/bullet, double sacrifices).
  2. **`dark_drift_phonk`** — `assets/music/phonk/lite_saturation_phonk_beat.mp3` (`161.5 BPM`), `soundore_tiktok_phonk.mp3`, `studio/dark_phonk_pulse.wav` (use LPF breakdown pockets so mid-tempo loops stay dynamic).
  3. **`classical_bass_remix`** — `assets/music/remixes/mozart_requiem_bass_58s.mp3` (`90 BPM`), `vivaldi_winter_mvt1.mp3`, `vivaldi_summer_presto.mp3`, `studio/vivaldi_winter_boss.wav` (Classical / Candidates / legends).
  4. **`dark_synthwave_cyberpunk`** — Sleek sci-fi synth bass for SCC Neon / calculation mysteries (Chosic/StockTune candidates listed in `music_catalog.json`).
  5. **`epic_hybrid_orchestral`** — `assets/music/scott_buckley_ignis.mp3`, `scott_buckley_legionnaire.mp3`, `black_vortex.mp3`, `clash_defiant.mp3` (Knockouts & Armageddon deciders).
  6. **`high_bpm_bullet_electronic`** — `assets/music/volatile_reaction.mp3` (`140 BPM`) & 160+ BPM Trap-Electro (1+1 Bullet & time-trouble scrambles).
- **Mandatory Audio Rule**: Always ear-audition arranged stems via `view_file` on a 20–28s clip before locking a choreography script.
- **24 Procedural SFX** (`assets/sfx_studio/`, regenerate via `python3 studio/audio/sfx_bank.py`):
  `wood_move`, `wood_capture`, `check_sting`, `glass_shatter`, `katana_slash`, `lightning_strike`, `boss_hp_tick`, `pin_lock`, `king_topple`, `sub_drop`, `whip_whoosh`, `riser_850ms`, `combo_01`..`combo_12`.

### Step 3 — Assemble `edit_script.json` (Themes, Micro-Climax Pacing, Full Classifications & King End Badges)
Schema sections consumed by `studio/templates/viral_phonk_cinema.html` (or `unified_chess_edit.html`) and `studio/audio/mix_a1.py` / `mix_edit.py`:
- `meta`: `{ fps: 30, width: 1080, height: 1920, duration, flipped, boardTheme, showAllMoveBadges: true, title, music }` — enabling `showAllMoveBadges: true` renders crisp vector SVG classification icons (`BOOK`, `★ BEST`, `✓ EXCELLENT`/`GOOD`, `?!`, `?`, `✕`, `??`, `!`, `!!`) on **every** destination square & footer, while Outro Beat A displays all 10 tiers in a `5×2` Game Review grid.
- `previewTimes`: Optional array of 12 timestamps (seconds) for the `6×2` QA sheet.
- `audio`: `{ track, windowStartSec, bedGain, cutaways[], pockets: [{ tStart, tEnd, gain }] }`
- `camera25d` / `camera3d` / `shakes`: Keyframed camera ramps + exponential trauma impacts.
- `boardSegments[]`, `calloutSpans[]`, & `timeline[]`:
  - **Opening Book → Out-of-Book Story Beat**: Keep book moves clearly grouped with the brown open-book icon (`BOOK`), then trigger an explicit **`OUT OF BOOK!`** story beat (`>= 1.2s`) on `meta.outOfBookPly` showing the exact move theory ends.
  - **Breathable Tactical Dwell Rule**: Give viewers clear reading time on key evaluations instead of rushing through tactical swings — hold `Out of Book` / `Inaccuracy` `>= 1.2s`, `Mistake` `>= 1.6s–2.0s`, and `Blunder` / `Brilliant` `>= 2.2s–2.9s`.
  - Visual VFX: `shatter` (full-screen `#vfx-canvas` crack web), `neonBeam`, `lightning`, `starburst`, `glitch`, `electricAura`, `lasers`, `arrows`, `altArrow`, `pinLockSq`.
  - Anti-boredom micro-climax hooks: `calloutPill` (per-segment) & `calloutSpans` (zero-flicker sustained flow banners), `evalSurge` (animated eval bar sweep), `beatPunch` (rhythmic camera pulse during opening `flow`), `focusSq` + `zoom`.
  - End-of-game King badges: `gameEnd: { result: "1-0" | "0-1" | "1/2-1/2", reason: "checkmate" | "resignation" | "timeout" | "abandoned" | "stalemate" }` (or `showGameEnd: true` reading top-level `SCRIPT.gameEnd`) automatically placing Chess.com-style `win_crown`, `loss_checkmate (#)`, `loss_resign (🏳)`, `loss_timeout (⏱)`, `loss_abandoned (✕)`, or `draw_half (½)` badges on both Kings.
- `moves[]` & `sfxEvents[]`: Drive synchronized board ticks, risers (`riser_850ms`), silence pockets (`80ms`), and sub impacts.

**19 Board Themes (`studio/engine/board_themes.mjs`)** — *Rule: Pick 1 consistent tournament theme per game; never cycle colors randomly per move*:
- **Chess.com & Tournament Presets (9)**: `scc_broadcast` (SCC Slate × Amber), `scc_neon_cyber` (SCC Cyan × Obsidian), `chesscom_green` (`#EEEED2`/`#769656`), `chesscom_tournament` (Deep Championship Green), `chesscom_icy_sea`, `chesscom_walnut` (FIDE Classical Wood), `chesscom_glass_midnight`, `chesscom_purple_bullet` (Bullet Brawl), `titled_tuesday_gold`.
- **Legacy Studio Presets (10)**: `neutral_slate`, `sage_green`, `crimson_rage`, `cyber_cyan`, `dark_spotlight`, `golden_finale`, `emerald_space`, `magenta_neon`, `classic_wood`, `space_charcoal`.

**Mandatory 3–5s Anti-Boredom Pattern Interrupt Rule**:
Never leave a flat `flow` sequence running longer than **5.0 seconds** without inserting a genuine chess visual event (`calloutPill`/`calloutSpans` for novelties/threats, `evalSurge` on eval swings >= 1.5, `focusSq` zoom push-in, `beatPunch`, tactical laser, `00:0X` clock cutaway, or micro-climax capture).

### Step 4 — Generate & Visually Inspect 12-Tile QA Sheet + Audio Mix
```bash
node studio/preview_edit.mjs out/edit_script.json out/preview_sheet.jpg
python3 studio/audio/mix_a1.py out/edit_script.json out/edit_audio.wav
```
**Mandatory Check**: Always view `out/preview_sheet.jpg` using `view_file` to verify fonts, tournament board contrast, flipped coordinates, shatter cracks overflowing past the board, end-of-game King badges, HUD spacing, and exact move casing before full MP4 rendering.

### Step 5 — Render Parallel MP4 (`1080×1920 @ 30fps, <20MB`)
```bash
node studio/render_edit.mjs out/edit_script.json out/final_short.mp4 out/edit_audio.wav
```
Uses 4 isolated Chromium SwiftShader browser workers (`--workers N`, default 4 on 4-core hosts) over ephemeral localhost HTTP, encodes H.264 (`crf 21`, `maxrate 2300k`, `yuv420p`, `aac 192k`, `-movflags +faststart`), and verifies cleanly with `ffprobe`.

### Step 6 — Mandatory Post-Render Watch-Fix-Loop (`chess-video-qa-loop`)
Never deliver a rendered MP4 without completing the full `studio/qa_harness.mjs` gate:
1. `node studio/qa_harness.mjs audit out/final_short.mp4 out/edit_script.json` (must pass automated container/LUFS/BPM/drop/motion/cutaway/hygiene checks and reach `PENDING_DIRECT_WATCH`).
2. Call `view_file` **directly on `out/final_short.mp4` alone** in a turn to watch and listen end-to-end.
3. Write an honest structured verdict JSON and submit `node studio/qa_harness.mjs record-watch out/final_short.qa_ledger.json --verdict-file <verdict.json>`. If `NEEDS_FIX_LOOP`, fix and re-render until `node studio/qa_harness.mjs status out/final_short.qa_ledger.json` exits `0` (`PASSED_VERIFIED`).

### Step 7 — Mandatory Video Title, Description, Hashtags & Pinned Comment Delivery
Every final Chess Short delivery MUST:
1. Write `out/<slug>.metadata.md` containing:
   - **3 English Title options** (with 1 explicitly marked recommended, punchy hook grounded strictly in verified chess telemetry).
   - **Full Description** summarizing the match context, verified move sequence/clock times, Stockfish 19 eval/mate facts, engagement question CTA, and relevant **Hashtags** (`#chess #chessshorts ...`).
   - **Pinned Comment** teaser for viewer engagement.
2. Quote the full **Titles, Description, Hashtags, and Pinned Comment** directly in the final response to the user alongside clickable `file://` links so the user can copy-paste straight onto YouTube Shorts / Reels / TikTok.

## 3. Anti-Plagiarism & Editorial Rules
1. Never use CSS `text-transform: uppercase` on SAN notation (`25. Bf6!!`, `1. d4`, `43. g3`) — keep exact piece-letter casing (`K, Q, R, B, N` uppercase, pawn files `a-h` lowercase).
2. Adapt editing structures and kinetic grammar to your own original games, Stockfish 19 telemetry, procedural SFX, and public-domain/cleared stems — never copy proprietary scripts word-for-word or reuse third-party copyrighted audio.
3. Verify the showcase reference end-to-end anytime with `node studio/tools/build_demo_showcase.mjs`.
