---
name: chess-cinematic-shorts
description: Programmatic 9:16 chess recap Shorts pipeline cloned from @infoeduUZ style (1080x1920, 30fps, 3D-tilted board, kinetic hero posters, time-trouble interlude, 3-2-1 puzzle countdown, impact flash, procedural SFX, and automated Visual QA).
---

# Chess Cinematic Shorts Pipeline (Agent Skill)

Use this skill to turn any chess game PGN + narrative JSON spec into a publish-ready 1080x1920 vertical YouTube Short / TikTok / Reel with zero manual video editing.

## Architecture (Claude Code / HyperFrames Pattern)
1. **Input Contract (`specs/*.json`)**: Full legal PGN, player metadata, timed scene beats, Stockfish eval points, clock values, tactical arrows, and localized titles/captions.
2. **Deterministic Seekable Renderer (`src/template.html` + `src/render.mjs`)**:
   - Uses `chess.js` to precompute exact legal board states and smooth cubic-bezier piece slide trajectories between every ply.
   - Exposes `window.__seekTo(frame)` — pure deterministic function of frame index (`0..totalFrames-1`). Zero `setTimeout` / `requestAnimationFrame` drift.
   - Renders in parallel Headless Chrome workers via Playwright CDP screenshots piped directly into FFmpeg.
3. **Audio-Synced Procedural Sound Engine (`src/audio_synth.py`)**:
   - Reads the exact same `spec.json` beat timeline to place wooden move clacks, capture snaps, check chimes, clock ticks, `3-2-1` countdown tones, impact boom on sacrifice flash, and dark pulsing cinematic synth score at 48kHz stereo.
   - Mastered via FFmpeg `loudnorm` to `-14 LUFS / -1 dBTP`.
4. **Mandatory Visual QA Loop (`src/verify_qa.mjs`)**:
   - Probes output MP4 stream integrity (1080x1920, 30fps, duration, audio track).
   - Extracts a 4x3 high-res QA contact sheet covering every Act and keyframe beat for visual inspection before delivery.

## 10 Non-Negotiable Motion Design Rules
1. Never use linear easing — use `easeOutExpo`, `easeOutBack`, and spring curves for all piece slides, zoom punches, and title entrances.
2. Entrances combine 2-3 properties (`opacity + translateY + scale`).
3. 3D-tilted floating chessboard (`perspective(1100px) rotateX(11deg)`) with dynamic subtle camera zoom punches on critical moves (`!`, `!!`, sacrifices).
4. Color-coded semantic accents: Teal (`#00E5A0`) for White/Brilliant, Orange (`#FF6B2B`) for Black/Attack, Crimson (`#E63939`) for Time Trouble/Danger, Gold (`#F5C542`) for Thinking/Puzzle/Draw.
5. Five-layer poster stack: Radial aura → tilted hollow kinetic marquee type → high-contrast B&W rim-lit portrait → typography + glowing HUD pill → subtle film grain + vignette.
6. Live vertical evaluation bar glued to the left edge of the board, smoothly interpolating between Stockfish centipawn values.
7. Live digital clocks with tabular monospace numerals; turn pulsing crimson when remaining time drops under 6 minutes.
8. Explicit impact white-flash frame (decaying over 0.35s) on game-saving sacrifices or tactical bombs.
9. All timing derives strictly from `spec.fps` and `spec.durationSec`.
10. Never ship unverified — always run `node src/verify_qa.mjs` and inspect `out/qa_contact_sheet.png`.

## One-Command Execution
```bash
node src/pipeline.mjs specs/game7_uz.json
# Or Vietnamese edition:
node src/pipeline.mjs specs/game7_vi.json
```
