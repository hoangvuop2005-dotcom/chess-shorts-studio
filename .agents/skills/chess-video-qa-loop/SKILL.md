---
name: chess-video-qa-loop
description: "Mandatory post-render video & audio verification gate and watch-fix-loop workflow for Chess Shorts (1080x1920 @ 30fps, <20MB). Trigger whenever rendering, inspecting, auditing, or delivering any rendered Chess Short MP4."
---

# Chess Video QA & Mandatory Watch-Fix-Loop

Never judge or deliver a Chess Short from static preview sheets or numeric RMS logs alone. A video is ONLY ready for user delivery when BOTH the automated audio-visual audit (`studio/qa_audio_visual.py`) AND direct end-to-end human-like watching + listening of the final rendered MP4 (`view_file` directly on the `.mp4`) pass cleanly via `studio/qa_harness.mjs`.

---

## Rule 1 — Pre-Render Preview vs Post-Render Delivery Gate
- `node studio/preview_edit.mjs <script.json> <sheet.jpg>` (12-tile JPEG contact sheet) is **strictly a fast pre-render layout & safe-zone sanity check**.
- It NEVER checks audio sync, motion smoothness, beat-locked cuts, flash timing, or overall watchability. Passing `preview_edit.mjs` never clears a video for delivery.

---

## Rule 2 — Mandatory Audio-First Audition Before Locking Music
Before building a 58s choreography script on a new music track (or custom remix):
1. Cut a 20–28s low-res audition clip (`/tmp/audition_*.mp4`) using FFmpeg (`color=c=black:s=360x640:r=10` + timestamp text + exact track window).
2. Call `view_file` **directly on ONE audition MP4 per turn** (multiple videos in one turn may omit media!) and listen by ear.
3. Verify the music sounds musical, clean-mixed, free of off-beat drum clashes, and has a genuine breakdown → drop structure before building visuals around its beat grid.

---

## Rule 3 — Mandatory Post-Render Watch-Fix-Loop (`studio/qa_harness.mjs`)

Every final MP4 MUST complete this exact state-machine loop:

1. **Automated Audio-Visual & Hygiene Gate (`audit`)**
   ```bash
   node studio/qa_harness.mjs audit <out.mp4> <script.json>
   ```
   - Checks FFprobe container (`1080x1920`, `30fps`, `h264`/`aac` 48kHz stereo, `<=59s`, `<20MB`), EBU R128 loudness (`-16.5..-12.0 LUFS`, True Peak `<= -0.5 dBTP`), zero unintentional dead-silence (`>0.75s`), `librosa` BPM match & drop onset/RMS jumps, 5fps motion/black/white/freeze health, YouTube Shorts safe zone + full-bleed cutaway verification (zero boxed card borders), zero orphan Chrome processes, and empty `git diff --stat src/`.
   - **Exit `2` (`AUTO_FAILED`)**: Inspect `out/<name>.qa_ledger.json`, fix the failing code/audio/script, re-render, and re-run `audit`.
   - **Exit `10` (`PENDING_DIRECT_WATCH`)**: Automated checks passed; proceed to Step 2.

2. **Direct MP4 Watch & Listen (`view_file`)**
   - Call `view_file` **directly on `<out.mp4>` ALONE in its turn** (never bundle multiple `.mp4` files in the same turn so the platform loads full video + audio!).
   - Also inspect the generated supplementary visual sheets (`out/<name>_qa_1fps.jpg` and `out/<name>_qa_drop_6fps.jpg`) for frame-exact HUD/arrow/SAN checks.

3. **Record Brutally Honest Verdict (`record-watch`)**
   Write `<verdict.json>` referencing the **exact current `videoSha256`** from the ledger:
   ```json
   {
     "videoSha256": "<sha256-from-ledger>",
     "watchedDirectlyViaViewFile": true,
     "timelineObservations": [
       { "range": "0.0s-5.0s", "visualNotes": "...", "audioNotes": "..." },
       "... (>= 6 chronological entries covering <=3s through >=duration-4s)"
     ],
     "rubric": {
       "audio_music_cohesion": { "pass": true, "notes": "..." },
       "beat_sync_and_drops": { "pass": true, "notes": "..." },
       "photo_cutaways_full_bleed": { "pass": true, "notes": "..." },
       "transitions_and_motion": { "pass": true, "notes": "..." },
       "arrows_and_move_readability": { "pass": true, "notes": "..." },
       "hud_cleanliness_and_safe_zone": { "pass": true, "notes": "..." },
       "chess_data_and_san_accuracy": { "pass": true, "notes": "..." },
       "hook_pacing_and_replay_appeal": { "pass": true, "notes": "..." }
     },
     "defects": [
       {
         "timestamp": "12.5s",
         "severity": "blocker|major|minor",
         "category": "visual|audio|sync|data",
         "description": "...",
         "fixPlan": "..."
       }
     ]
   }
   ```
   Submit to the harness:
   ```bash
   node studio/qa_harness.mjs record-watch out/<name>.qa_ledger.json --verdict-file <verdict.json>
   ```

4. **Fix Loop on `NEEDS_FIX_LOOP` (Exit `3`)**
   - Any `pass: false` rubric item OR any `blocker` / `major` defect triggers exit `3` (`NEEDS_FIX_LOOP`).
   - Fix **all** `blocker` and `major` defects in template/builder/mixer, re-render the MP4, re-run `audit` (new SHA-256!), **re-watch the new MP4 directly via `view_file`**, and re-run `record-watch` (up to 3 full iterations).

5. **Pre-Delivery Lock (`status`)**
   Before replying to the user with final links, verify:
   ```bash
   node studio/qa_harness.mjs status out/<name>.qa_ledger.json
   ```
   Must exit `0` (`PASSED_VERIFIED` with matching on-disk SHA-256).

---

## Rule 4 — Mandatory Title, Description, Hashtags & Pinned Comment Delivery
A delivered Chess Short is NOT complete until the assistant also writes `out/<name>.metadata.md` and includes directly in the final response:
1. **3 Viral Title Options** (with 1 marked recommended, using only verified PGN/engine facts).
2. **Full Video Description** (verified matchup, clock/eval facts, question CTA, and hashtags).
3. **Pinned Comment** engagement prompt.

---

## Mandatory 8-Point Honest Watch Rubric
1. **`audio_music_cohesion`**: Music fits championship/blitz intensity and matches the tournament theme/mood pairing in `studio/audio/music_catalog.json` with full sub-bass weight, crisp breakdown -> drop contrast (never thin repetitive loops without emotional build), and SFX/wood taps blend organically without clipping (`<= -0.5 dBTP`).
2. **`beat_sync_and_drops`**: Intro wipes, board drops, hero impacts, and outro cuts hit crisp musical beats and breakdown→drop energy transitions.
3. **`photo_cutaways_full_bleed`**: Player/celebration photos fill the vertical canvas dramatically (B&W/single-accent Cinema grade + diagonal name watermark behind subject, soft feathered vignette/masks — never framed in boxed rectangles).
4. **`transitions_and_motion`**: Board maintains lively 3D tilt + kick bass pump, multi-axis trauma shake (`X+Y+rotateZ`) is visibly felt on captures/checks/drops, shatter crack webs radiate past board edges over `#000` backdrop, neon beams & RGB glitch punch cleanly, sustained `calloutSpans` update cleanly without flicker, an anti-boredom pattern interrupt (`calloutPill`, `evalSurge`, `focusSq` zoom, tactical laser, `beatPunch`, or cutaway) fires every **3–5 seconds** (zero dead flat `flow` stretches > 5.5s), and tactical moments have breathable dwell (`Out of Book` / `Inaccuracy >= 1.2s`, `Mistake >= 1.6s`, `Blunder` / `Brilliant >= 2.2s–2.9s`; flag any `<1.0s` flashed blunder/mistake/brilliant as a `major` defect).
5. **`arrows_and_move_readability`**: Uses 1 cohesive Chess.com / Tournament board theme (`studio/engine/board_themes.mjs`) with sharp piece contrast; arrows guide the eye cleanly; SAN/best-move callouts are legible; **`meta.showAllMoveBadges: true`** renders full **10-classification crisp vector SVG badges** (Brilliant, Great, Best, Excellent, Good, Book, Inaccuracy, Mistake, Miss, Blunder) on every move alongside real `[ECOUrl]` Opening Book detection (`OUT OF BOOK!` highlight at `meta.outOfBookPly`); and final game moves display clear **Chess.com-style end-of-game King badges** (`win_crown`, `loss_checkmate #`, `loss_resign 🏳`, `loss_timeout ⏱`, `loss_abandoned ✕`, or `draw_half ½`) matching the actual termination.
6. **`hud_cleanliness_and_safe_zone`**: Clean minimalist header + optional transient `#callout-pill` (above commentary via `calloutSpans`) + 1 concise bottom commentary bar inside `y = 136..1564` (no stacked pill clutter).
7. **`chess_data_and_san_accuracy`**: All evals, clocks, classifications, accuracies, Opening Book bounds (`bookPlies` / `outOfBookPly`), termination reasons, and exact SAN uppercase/lowercase notation match verified **Stockfish depth >= 20** (`--workers 4 --multipv 2`) or official Chess.com deep review sources with zero fabricated claims.
8. **`hook_pacing_and_replay_appeal`**: First 2 seconds hook attention immediately, recurring micro-climaxes prevent mid-video drop-off, puzzle tension holds before the drop, and climax + decisive termination + outro **`5×2` 10-tier Game Review table** + accuracy stats compel replays.
