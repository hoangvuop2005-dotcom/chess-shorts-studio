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
2. **Pure Stockfish analysis** (no hardcoded overrides):
   `python3 src/stockfish_analyze.py ...`
3. **Deterministic GSAP frame render**:
   Load `node_modules/gsap/dist/gsap.min.js`, drive `window.__tl.seek(t)` per frame at 30fps, alternate Wide Board / Macro 2.3x 3x3 Tactical Zoom / 0.6–0.9s Authentic FIDE Cutaways / Carried-Object Match Cuts.
4. **Riser -> 0.3s Silence Pocket -> Hero Impact (+4dB) Audio Mix** via FFmpeg filtergraph.
5. **Automated Motion & Sync QA**:
   `python3 .agents/skills/motionmaxxing/scripts/look.py <out.mp4> --out out/look_audit --expect <dur> --expect-audio`
