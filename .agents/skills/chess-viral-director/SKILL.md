---
name: chess-viral-director
description: Directs high-impact vertical (1080x1920 @ 30fps, <20MB) Chess Shorts with audio-first librosa beat/onset synchronization, GSAP motion choreography, macro 3x3 board push-ins + real-photo cutaways, riser-silence-impact SFX hierarchy, pure unbiased Stockfish evaluations, and automated motionmaxxing look.py QA.
---

# Chess Viral Director (Project Mirror)

Mirrored project skill synthesizing:
- `.agents/skills/motionmaxxing`
- `.agents/skills/viral-video-edit-skills`
- `.agents/skills/motionboard`
- `.agents/skills/gsap-skills`
- `.agents/skills/video-sfx-designer`
- `.agents/skills/beat-sync-ref`

## Core Pipeline Commands
1. **Audio-first beat & drop extraction**:
   `python3 src/beat_analyze.py <audio_path> --dur 52 --fps 30 --out out/beat_map.json`
2. **Pure Stockfish analysis (minimum depth >= 20)** (no hardcoded overrides):
   `node studio/tools/analyze_game.mjs --pgn <file.pgn> --depth 20 --workers 4 --multipv 2 --out out/analyzed.json`
3. **Deterministic GSAP frame render**:
   Load `node_modules/gsap/dist/gsap.min.js`, drive `window.__tl.seek(t)` per frame at 30fps, alternate Wide Board / Macro 2.3x 3x3 Tactical Zoom / 0.6–0.9s Authentic FIDE Cutaways / Carried-Object Match Cuts.
4. **Riser -> 0.3s Silence Pocket -> Hero Impact (+4dB) Audio Mix** via FFmpeg filtergraph.
5. **Automated Motion & Sync QA**:
   `python3 .agents/skills/motionmaxxing/scripts/look.py <out.mp4> --out out/look_audit --expect <dur> --expect-audio`

## Studio V2 Choreography & Visual Rules
- **Tournament-Matched Board Themes (`studio/engine/board_themes.mjs`)**: Pick 1 consistent board theme per short (`scc_broadcast`, `scc_neon_cyber`, `chesscom_green`, `chesscom_tournament`, `chesscom_walnut`, `chesscom_icy_sea`, `chesscom_glass_midnight`, `chesscom_purple_bullet`, `titled_tuesday_gold`). Never randomly alternate board palettes per move.
- **Full 10-Classification Badges & Real Book Exit**: Always extract `[ECOUrl]` book depth via `analyze_game.mjs`, enable `meta.showAllMoveBadges: true` so every move shows its vector icon (`BOOK`, `BEST`, `EXCELLENT`, `GOOD`, `INACCURACY`, `MISTAKE`, `MISS`, `BLUNDER`, `GREAT`, `BRILLIANT`), trigger an explicit **`OUT OF BOOK!`** story beat at `meta.outOfBookPly`, and render all 10 categories in Outro Beat A's `5×2` Game Review table.
- **Breathable Tactical Dwell Minimums**: Hold `Out of Book` / `Inaccuracy` `>= 1.2s`, `Mistake` `>= 1.6s–2.0s`, and `Blunder` / `Brilliant` `>= 2.2s–2.9s` so viewers can read the classification, `BEST` arrow, and eval swing cleanly.
- **3–5s Anti-Boredom Pattern Interrupts**: Avoid flat opening/middlegame `flow` spans > 5s; inject `calloutPill`/`calloutSpans` (novelty/trap note), `evalSurge`, `focusSq` push-in, `beatPunch`, tactical laser, or mini clock cutaway every 3–5s.
- **6-Style Music Pairing (`studio/audio/music_catalog.json`)**: Match visual tone with `brazilian_phonk`, `dark_drift_phonk`, `classical_bass_remix`, `dark_synthwave_cyberpunk`, `epic_hybrid_orchestral`, or `high_bpm_bullet_electronic` (using breakdown → drop arrangement).
- **Mandatory End-of-Game King Badges (`gameEnd`)**: Display Chess.com-style `win_crown` + loser icon (`#` checkmate, flag resign, clock timeout, `✕` abandoned, or `½` draw) directly on both Kings on the final board position before transitioning out.

