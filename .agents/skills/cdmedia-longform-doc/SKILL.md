---
name: cdmedia-longform-doc
description: "End-to-end 16:9 (1920x1080 @ 30fps) cinematic documentary & video-essay pipeline built on an Infinite-World Canvas 2D Camera (V2 world_v2 engine), synthesizing Moh4696/cinematic-skill, heygen-com/hyperframes motion-doctrine/seam-craft, and madhavsomani/case-file-explainer. Uses WordBoundary word-level TTS sync (edge-tts), real Natural Earth GeoJSON maps with animated region fills & routes, pinned archival photo prints with Ken Burns motion, paper dossier clippings with word-synced highlighter sweeps, slamming rubber stamps with camera shake, taut evidence strings, big animated counters, dynamic music ducking (-14 LUFS), and zero third-party channel watermarks."
---

# Long-Form Cinematic Documentary Pipeline V2 (`longform/`)

Programmatic **16:9 (`1920×1080 @ 30fps`)** documentary engine located in `longform/`, completely isolated from legacy `src/` and vertical Chess Shorts `studio/`.

Built by synthesizing the best open-source agent video skills (installed locally in `.agents/skills/`):
- **`.agents/skills/cinematic-film/`** (`Moh4696/cinematic-skill`) — One continuous camera gliding over one designed documentary wall of real maps, photos, clippings, stamps, evidence strings, and big numbers, with every visual hit timed to the exact spoken word (`W(beat, "word")`).
- **`.agents/skills/hyperframes-motion/`** (`heygen-com/hyperframes`) — Vector continuity law, stillness before climax, no idle slide wobble, opaque stage-ground white-flash guard.
- **`.agents/skills/case-file-explainer/`** (`madhavsomani/animation-skills`) — Dark evidence-room restraint, single crimson/amber evidence accent, archival photo borders, glowing routes, and date stamps.

---

## 1. Non-Negotiable Documentary Rules (V2)

1. **ZERO foreign channel watermarks.** Never stamp `"CD MEDIA"`, `"VOX"`, or any third-party channel name onto the rendered canvas. Leave corners clean (or only render the user's own channel name when explicitly requested).
2. **ZERO PowerPoint bullet-point slides.** Never render `• point 1 / • point 2 / • point 3` cards. Every beat is pure visual cinema: full-bleed photos, pinned prints, real GeoJSON maps, newspaper clippings with highlighter sweeps, rubber stamps, taut red strings, and monumental counters.
3. **One continuous camera, purposeful move every 2–4 seconds.** Drive motion via smooth monotone/Catmull-Rom spline shots (`cameraShots[]`), gliding along routes and strings from cluster to cluster. No 15–20s static holds.
4. **Word-level synchronization (`WordBoundary`).** `tts_voiceover.py` emits exact per-word timestamps (`audio/vo/<id>.words.json` and `audio/vo_durations.json`). Stamps slam, highlighter strokes sweep, routes launch, and big stats count up on the exact spoken word.
5. **Real geography only.** Map scenes project real country polygons from `longform/assets/world.geojson` (177 countries). Never draw fake trapezoid continents.
6. **Verify facts & cite archival prints.** Credit real photos discreetly on the print caption (`Photo: FIDE Official`, etc.). Never invent fake documents that masquerade as real quotes without clear editorial labeling.
7. **Always build & watch a 45–60s pilot first.** Visually inspect `preview_sheet.jpg` and render a short pilot before committing to a 10+ minute render.

---

## 2. Engine Architecture (`meta.engine: "world_v2"`)

- **Stage Renderer**: `longform/templates/doc_world_16x9.html` (Canvas 2D, `1920×1080`, deterministic `window.__initDoc` + `window.__seekTo(frame)`).
- **World Item Primitives**:
  - `full_bleed_opening` — Full-screen dark-graded Ken Burns opening with word-timed condensed headline hits, dissolving seamlessly into the live world wall.
  - `geo_map` — Pre-projected real GeoJSON country polygons (`features[]`), animated `regionFills[]`, curved `routes[]` with glowing head dots, pulsing city `pins[]`.
  - `photo_print` — Pinned off-white bordered photographic print with drop shadow, pushpin, slow inner Ken Burns zoom, optional B&W→Color transition.
  - `paper_clipping` — Aged cream editorial dossier card with masthead, date, headline, realistic grey body-copy bars, and animated left-to-right yellow highlighter sweep synced to spoken words.
  - `stamp` — Rough double-border rubber seal slamming from `2.3× → 1.0×` over `0.16s` with brief exponential camera trauma shake.
  - `string_line` — Taut crimson/amber evidence thread with brass pins at both endpoints, drawing progressively and optionally fading after its beat.
  - `big_stat` — Monumental condensed counter with smooth count-up and optional visual ratio bars directly on the wall.
  - `word_captions` — Optional bottom-center short-phrase documentary captions driven by `WordBoundary`.

---

## 3. Pipeline Commands (V2)

```bash
# 1. Generate VO MP3s + WordBoundary timestamps + SRT/ASS
python3 longform/tools/tts_voiceover.py <episode/script.json>

# 2. Build Infinite-World timeline (routes, cameraShots, word-synced items)
node <episode/build_world.mjs>

# 3. Master audio (-14 LUFS, 30ms fades, dynamic music ducking + SFX)
python3 longform/tools/audio_master.py <episode/world_timeline.json> <episode/audio/master_audio.wav>

# 4. Capture 12-frame preview contact sheet (auto-routes to doc_world_16x9.html)
CHROME_PATH="$PREFIX/bin/chromium-browser" PLAYWRIGHT_BROWSERS_PATH="$HOME/.cache/ms-playwright" \
  node longform/preview_doc.mjs <episode/world_timeline.json> <episode/preview_sheet.jpg>

# 5. Resumable parallel 1080p render (2 workers recommended on Termux)
CHROME_PATH="$PREFIX/bin/chromium-browser" PLAYWRIGHT_BROWSERS_PATH="$HOME/.cache/ms-playwright" \
  node longform/render_doc.mjs <episode/world_timeline.json> <episode/final.mp4> <episode/audio/master_audio.wav> --workers 2

# 6. Automated QA audit
python3 longform/tools/qa_doc.py <episode/final.mp4> <episode/world_timeline.json>
```

Legacy slide-based episodes still work via `doc_stage_16x9.html` when `meta.engine` is omitted.
