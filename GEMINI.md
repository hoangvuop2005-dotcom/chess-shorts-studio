# Chess Shorts Studio — Agent Context (`GEMINI.md`)

This repository contains the complete, self-contained **Viral Vertical Chess Shorts & Reels Production Suite** (`1080x1920 @ 30fps, <20MB H.264/AAC`). If you are a fresh Antigravity Agent starting in a new conversation, Cloud VM, Google account, or local machine, read this file + `docs/HANDOFF_HISTORY.md` + `.agents/skills/chess-edit-studio/SKILL.md` first.

---

## 1. Environment Bootstrap (First Thing in a Fresh Workspace)

`node_modules/`, `bin/stockfish19` (103 MB, exceeds GitHub's 100 MB file limit), and `assets/music/studio/*.wav` are excluded from Git and regenerated automatically by:

```bash
./setup.sh
```

What `./setup.sh` sets up idempotently:
- Installs Node dependencies (`npm ci` — `chess.js`, `gsap`, `playwright-core`, `three`).
- Checks/installs Python audio deps (`numpy`, `scipy`, `soundfile`, `librosa`, `Pillow`).
- Downloads official **Stockfish 19** (`sf_19` universal Linux binary) into `bin/stockfish19` and verifies `uci`.
- Regenerates `assets/sfx_studio/` (24 WAVs @ 48kHz via `studio/audio/sfx_bank.py`) if absent, and `assets/music/studio/*.wav` (3 stems + beat maps via `studio/audio/music_studio.py`).
- Optional: `./setup.sh --with-ref-skills` clones the 7 third-party motion/GSAP/Three.js reference skill repos into `.agents/skills/`.

---

## 2. Two Co-Existing Video Systems

### System 1 (Primary): **Chess Edit Studio (`studio/`)**
Modular 2.5D/3D/VFX/Audio toolkit modeled from analyzing three viral Chess Reels styles, adapted with zero-plagiarism original assets & public-domain classical arrangements:
- **Archetype A (`arcade_hunt`)** — *Arcade Boss-Hunt Hybrid*: B&W manga radial speedlines intro (`manga_intro`) -> 2.5D tilted tabletop (`tiltX: 14..18`) + 5-pawn Target Hunt HUD (`✕` eliminations + countdown timer ring) -> full-screen `glass_shatter` / `katana_slash` over HUD -> multi-palette shifts (`neutral_slate`, `sage_green`, `crimson_rage`) -> 3D crimson spotlight Boss Phase (`6/6 HP` -> `1/6 HP`) + physically toppled Black King (`king_topple`).
- **Archetype B (`cosmic_3d`)** — *3D Cosmic Space Sacrifice*: Pure WebGL2 Three.js Staunton board in an 850-star void -> vertical/diagonal 3D `threatBeam` -> staggered **`boardDissolve`** fading 64 tiles into cosmic space -> per-move color washes (`emerald_space`, `magenta_neon`, `golden_finale`) -> jagged multi-branch lightning + ripple shockwaves -> monochrome/sepia legend `tribute_outro`.
- **Archetype C (`classical_combo`)** — *Classical Music-Synced 2.5D Virtual Camera*: Bottom-cropped opening hook (`zoom: 1.48`) + vertical cyan beam zoom-out -> VS matchup pill -> orange `pins` laser beam + padlock (`PINNED.`) -> white radial `starburst` rays + solid crimson hanging piece (`hanging_q` `?`) on brilliant sacrifices (`25. Bf6!!`) -> escalating `CHECK xN` / `COMBO xN` + `MATERIAL` HUD + `dizzy` King -> organic mid-video `LIKE & SUBSCRIBE` pill -> zoom-out resignation with `white_flag` & speech bubble (`ok. enough ;(`).

### System 2 (Legacy / Preserved): **Cinematic Game Recap Pipeline (`src/`)**
Contains progressive iterations V1–V11 (`src/template.html`..`template_v11.html`, `src/render_v11.mjs`, `src/build_v11_data.mjs`, `src/audio_mix_v11.py`, `src/stockfish19_analyze.py`, `src/parse_chesscom_review.py`) culminating in **V11 Geneva Championship Cinema** and **V10 Story EN** for *Sindarov vs Gukesh (FIDE Candidates 2026 Game 13)*. **Keep `src/` untouched** unless the user explicitly asks to update V10/V11.

---

## 3. Repository & File Map

| Path | Purpose |
| :--- | :--- |
| `studio/templates/unified_chess_edit.html` | Unified 1080x1920 compositing stage (`manga_intro`, `25d`, `3d`, `tribute_outro`, local fonts, pooled 32 SVG piece nodes, foreground `#vfx-top-canvas` above HUD) |
| `studio/engine/camera25d.mjs` | Keyframed 2.5D virtual camera (`zoom`, `focusFile`, `focusRank`, `tiltX`, `dutchDeg`, velocity `whipBlur`, exponential trauma `shakeEvents`) |
| `studio/engine/vfx2d.mjs` | 9 procedural 2D canvas effects (`drawMangaSpeedLines`, `drawGlassShatter`, `drawKatanaSlash`, `drawLightningBolt`, `drawStarburstRays`, `drawMotionTrail`, `drawRippleRing`, `drawPinLaser`, `drawElectricAura`) |
| `studio/engine/hud_overlays.mjs` | 10 `BOARD_THEMES`, Chess.com vector classification badges (`getBadgeSvg`), comic piece overlays (`dizzy`, `sweat`, `crown`, `hanging_q`, `padlock`, `white_flag`), Target Hunt HUD, Boss HP HUD, Combo HUD, Organic CTA |
| `studio/engine/scene3d.mjs` | Three.js WebGL2 3D Staunton stage (`preserveDrawingBuffer: true`, 512x512 shadows, cached sub-geometries, pooled pieces/highlights, 64 dissolving space tiles, 850 stars, overhead spotlight cone, 3D threat laser, physical topple) |
| `studio/engine/browser_launch.mjs` | Ephemeral `127.0.0.1:0` static HTTP server (fixes ES module `file://` CORS + returns 204 for `/favicon.ico`) + SwiftShader Chrome launcher |
| `studio/tools/analyze_game.mjs` | Unbiased Stockfish 19 (`MultiPV 3`) analyzer + ray-cast pin detector, hanging-piece detector, sacrifice-en-prise `brilliant` classifier, checkStreak/combo tracker |
| `studio/tools/build_demo_showcase.mjs` | Generates `out/studio_showcase_script.json` (24s, 12 capabilities using real Torre vs Lasker 1925 FENs) |
| `studio/preview_edit.mjs` | Captures 12 preview timestamps into a `6x2` JPEG contact sheet (`out/studio_showcase_sheet.jpg`) |
| `studio/render_edit.mjs` | Parallel 2-worker CDP `Page.captureScreenshot` -> FFmpeg pipe -> concat + AAC 192k MP4 renderer (`1080x1920 @ 30fps, <20MB`) |
| `studio/audio/{sfx_bank.py,music_studio.py,mix_edit.py}` | 24 procedural 48kHz SFX, 3 public-domain beat-mapped stems (`fur_elise_edit`, `vivaldi_winter_boss`, `dark_phonk_pulse`), and EBU R128 `-14 LUFS` automated riser/pocket mixer |
| `studio/demos/torre_lasker_1925.pgn` | Verified 43-move (85-ply) Carlos Torre Repetto vs Emanuel Lasker (Moscow 1925, `1-0`) PGN |
| `specs/game13_chesscom_raw.txt` & `out/game13_chesscom_exact.json` | Exact Chess.com depth-58 Game 13 data (Sindarov vs Gukesh) |
| `out/torre_lasker_analyzed.json` | Pre-computed Stockfish 19 depth-14 analysis of Torre vs Lasker 1925 |
| `assets/` | Local TTF fonts (`Anton`, `Oswald`, `Inter`, `JetBrainsMono`), vector chess pieces (`{w,b}{K,Q,R,B,N,P}.svg`), official FIDE/real portraits, SFX WAVs, and music MP3s |
| `.agents/skills/` | Tracked custom skills (`chess-edit-studio`, `chess-viral-director`, `beat-sync-ref`, `video-sfx-designer`) |
| `docs/` | `HANDOFF_HISTORY.md`, `viral_chess_edit_studio_blueprint.md`, `studio_showcase_sheet.jpg`, and `walkthrough*.md` |

---

## 4. Non-Negotiable Rules & Learned Constraints

1. **Languages**: Always reply to the user in **Vietnamese**; keep on-screen video text, banners, badges, and move notations in **English** unless the user requests Vietnamese on-screen text.
2. **Exact Algebraic Casing**: NEVER apply CSS `text-transform: uppercase` to SAN notation (`25. Bf6!!`, `1. d4`, `43. g3`). Piece letters (`K,Q,R,B,N`) are uppercase and pawn/target files (`a-h`) lowercase.
3. **Visual QA Gate First**: Always run `node studio/preview_edit.mjs <script.json> <sheet.jpg>` and visually inspect the 12-tile contact sheet via `view_file` BEFORE launching `render_edit.mjs`.
4. **SwiftShader Headless Performance**: Keep Chrome flags `--use-gl=angle --use-angle=swiftshader --enable-webgl --enable-unsafe-swiftshader --disable-gpu-compositing --disable-gpu-rasterization` in `browser_launch.mjs`, keep `Scene3DStage(canvas3d, 540, 960)` upscaled smoothly with `canvas3d.style.display = 'none'` off-3D segments, and NEVER use `backdrop-filter: blur(...)` in DOM overlays (causes full-screen software readbacks). Always register `SIGINT`/`SIGTERM` handlers when spawning Chromium so no orphan Chrome processes stay behind.
5. **Pure Stockfish / Verified PGN Only**: Never fabricate moves, eval numbers, or move classifications; run `studio/tools/analyze_game.mjs` or use verified raw Chess.com data (`specs/game13_chesscom_raw.txt`).
6. **Originality / Anti-Plagiarism**: Borrow kinetic visual grammar and beat-sync pacing, never copy third-party narration text or copyrighted audio tracks.

---

## 5. Immediate Next Steps for Resuming

If the user simply says "tiep tuc" or picks an option in a new chat:
1. Run `./setup.sh` if `node_modules/` or `bin/stockfish19` is not present in the new environment.
2. Confirm with the user (already queued at the end of the previous session):
   - Which **game / PGN / puzzle** to produce next (e.g., full 34s *Torre vs Lasker 1925* Windmill Short, *Sindarov vs Gukesh Game 13* remastered in Studio style, or a new user-supplied PGN).
   - Which **archetype** to use (`A` Arcade Boss-Hunt, `B` 3D Cosmic Sacrifice, `C` Classical Combo, or Hybrid).
