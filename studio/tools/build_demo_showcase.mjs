#!/usr/bin/env node
/**
 * Builds `out/studio_showcase_script.json` exercising all 12 core Chess Edit Studio
 * capabilities across Archetype A (Knut Ravn), Archetype B (Heeramani 3D Cosmic),
 * and Archetype C (Beats of Chess Torre vs Lasker 1925), ready for preview_edit,
 * render_edit, and mix_edit audio generation.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..');

const analyzedPath = path.join(REPO_ROOT, 'out', 'torre_lasker_analyzed.json');
if (!fs.existsSync(analyzedPath)) {
  console.error(`Missing ${analyzedPath}. Run analyze_game.mjs first.`);
  process.exit(1);
}
const analyzed = JSON.parse(fs.readFileSync(analyzedPath, 'utf8'));
const byPly = Object.fromEntries(analyzed.moves.map((m) => [m.ply, m]));

const ENDGAME_HUNT_BEFORE = '8/5p2/6k1/8/1p2p1p1/8/1R3PPP/6K1 w - - 0 40';
const ENDGAME_HUNT_AFTER = '8/5p2/6k1/8/1R2p1p1/8/5PPP/6K1 b - - 0 40';
const ENDGAME_BOSS_FEN = '6kR/5pp1/8/8/4K3/8/5PPP/8 b - - 0 48';

const ply5 = byPly[5];   // 3. Bg5 (Pin on f6)
const ply49 = byPly[49]; // 25. Bf6!!
const ply51 = byPly[51]; // 26. Rxg7+
const ply61 = byPly[61]; // 31. Rg5+
const ply85 = byPly[85]; // 43. g3

const script = {
  meta: {
    fps: 30,
    width: 1080,
    height: 1920,
    duration: 24.0,
    flipped: false,
    title: 'Chess Edit Studio — 12-Capability Showcase',
  },
  previewTimes: [1.0, 3.0, 5.0, 7.0, 9.0, 11.0, 13.0, 15.0, 17.0, 19.0, 21.0, 23.0],
  audio: {
    track: 'assets/music/studio/fur_elise_edit.wav',
    windowStartSec: 0.0,
    bedGain: 0.72,
    pockets: [
      { tStart: 18.2, tEnd: 18.55, gain: 0.16 },
    ],
  },
  camera25d: [
    { t: 0.0, zoom: 1.0, focusFile: 3.5, focusRank: 3.5, tiltX: 0, dutchDeg: 0 },
    { t: 2.0, zoom: 1.08, focusFile: 3.0, focusRank: 3.0, tiltX: 16, dutchDeg: -2.8, ease: 'expoOut' },
    { t: 4.0, zoom: 1.14, focusFile: 3.5, focusRank: 3.5, tiltX: 14, dutchDeg: 2.2, ease: 'cubicInOut' },
    { t: 16.0, zoom: 1.48, focusFile: 3.5, focusRank: 2.0, tiltX: 6, dutchDeg: 0 },
    { t: 17.2, zoom: 1.02, focusFile: 4.0, focusRank: 4.4, tiltX: 5, dutchDeg: -1.5, ease: 'expoOut' },
    { t: 18.6, zoom: 1.20, focusFile: 5.2, focusRank: 4.2, tiltX: 8, dutchDeg: -2.0, ease: 'snap' },
    { t: 20.6, zoom: 1.26, focusFile: 5.8, focusRank: 5.6, tiltX: 9, dutchDeg: 2.4, ease: 'snap' },
    { t: 22.8, zoom: 0.96, focusFile: 3.5, focusRank: 3.5, tiltX: 0, dutchDeg: 0, ease: 'cubicInOut' },
  ],
  camera3d: [
    { t: 6.0, radius: 10.6, azimuthDeg: 10, elevationDeg: 40, focusFile: 6.3, focusRank: 6.4, fov: 38 },
    { t: 7.8, radius: 10.6, azimuthDeg: 10, elevationDeg: 40, focusFile: 6.3, focusRank: 6.4, fov: 38 },
    { t: 8.2, radius: 11.4, azimuthDeg: -14, elevationDeg: 38, focusFile: 4.2, focusRank: 3.2, fov: 40 },
    { t: 10.4, radius: 9.4, azimuthDeg: 22, elevationDeg: 32, focusFile: 5.2, focusRank: 5.0, fov: 40, ease: 'cubicInOut' },
    { t: 12.6, radius: 8.8, azimuthDeg: -12, elevationDeg: 36, focusFile: 5.8, focusRank: 5.6, fov: 38, ease: 'snap' },
  ],
  shakes: [
    { t: 2.65, amp: 14, dur: 0.35 },
    { t: 4.95, amp: 10, dur: 0.25 },
    { t: 10.8, amp: 15, dur: 0.40 },
    { t: 12.8, amp: 15, dur: 0.40 },
    { t: 18.6, amp: 18, dur: 0.45 },
    { t: 20.6, amp: 14, dur: 0.35 },
  ],
  timeline: [
    // 1. Archetype A: Manga Intro
    {
      tStart: 0.0, tEnd: 2.0,
      mode: 'manga_intro',
      theme: 'neutral_slate',
      title: '1 ROOK VS 5 PAWNS',
      subtitle: 'CAN ONE ROOK STOP THEM ALL?',
    },
    // 2. Archetype A: 2.5D Tilted + Target Hunt HUD + Glass Shatter
    {
      tStart: 2.0, tEnd: 4.0,
      mode: '25d',
      theme: 'neutral_slate',
      fenBefore: ENDGAME_HUNT_BEFORE,
      fenAfter: ENDGAME_HUNT_AFTER,
      move: { from: 'b2', to: 'b4', tStart: 2.25, tEnd: 2.55, piece: 'r', color: 'w', trailColor: '#00F0FF' },
      highlights: [{ sq: 'b4', color: '#00E5FF', opacity: 0.55 }],
      badges: [{ sq: 'b4', type: 'best' }],
      vfx: [
        { type: 'glass_shatter', tStart: 2.55, tEnd: 3.55, sq: 'b4', seed: 7 },
        { type: 'ripple', tStart: 2.55, tEnd: 3.25, sq: 'b4', color: '#00F0FF' },
      ],
      hud: {
        targetHunt: { label: 'HUNT', totalTargets: 5, eliminated: 3, timerProgress: 0.72 },
        banner: { text: 'GLASS SHATTER BREAK', pos: 'bottom', color: '#FFFFFF', accent: '#00F0FF' },
      },
    },
    // 3. Archetype A: Sage Green Palette Shift + Katana Slash
    {
      tStart: 4.0, tEnd: 6.0,
      mode: '25d',
      theme: 'sage_green',
      fen: ENDGAME_HUNT_AFTER,
      highlights: [{ sq: 'b4', color: '#A9E34B', opacity: 0.55 }],
      vfx: [
        { type: 'katana_slash', tStart: 4.7, tEnd: 5.4, x1: 560, y1: 195, x2: 735, y2: 72, color: '#00F0FF', width: 20 },
      ],
      hud: {
        targetHunt: { label: 'HUNT', totalTargets: 5, eliminated: 4, slashIndex: 4, timerProgress: 0.36 },
        banner: { text: 'KATANA HUD SLASH', pos: 'bottom', color: '#FFFFFF', accent: '#A9E34B' },
      },
    },
    // 4. Archetype A: Crimson Boss Phase + 3D Spotlight + Toppled Black King
    {
      tStart: 6.0, tEnd: 8.0,
      mode: '3d',
      theme: 'crimson_rage',
      fen: ENDGAME_BOSS_FEN,
      spotlightSq: 'g8',
      boardWash: { color: '#FF2E3B', amount: 0.25 },
      topples: [{ sq: 'g8', tStart: 6.3, tEnd: 6.9, dir: 0.45 }],
      highlights: [{ sq: 'g8', color: '#FF2E3B', opacity: 0.78 }, { sq: 'h8', color: '#FFD43B', opacity: 0.5 }],
      badges: [{ sq: 'h8', type: 'checkmate' }, { sq: 'e4', type: 'crown' }],
      hud: {
        bossHp: { title: 'BOSS PHASE: BLACK KING', hp: 1, maxHp: 6 },
        banner: { text: '3D TOPPLE & SPOTLIGHT', pos: 'bottom', color: '#FFE3E3', accent: '#FF3B30' },
      },
    },
    // 5. Archetype B: 3D Cosmic Charcoal + Red Threat Beam
    {
      tStart: 8.0, tEnd: 10.0,
      mode: '3d',
      theme: 'space_charcoal',
      fen: ply49.fenBefore,
      threatBeam: { fromSq: 'b5', toSq: 'g1', color: '#FF2E3B', thickness: 1.35 },
      highlights: [{ sq: 'b5', color: '#FF2E3B', opacity: 0.72 }, { sq: 'g1', color: '#FF2E3B', opacity: 0.85 }],
      hud: {
        banner: { text: 'HIS QUEEN IS COMING FOR THE KING...', pos: 'top', color: '#FF4D4D', accent: '#FF2E3B' },
      },
    },
    // 6. Archetype B: Starfield Board Dissolve + Emerald Neon + Lightning
    {
      tStart: 10.0, tEnd: 12.0,
      mode: '3d',
      theme: 'emerald_space',
      fenBefore: ply49.fenBefore,
      fenAfter: ply49.fenAfter,
      move: { from: 'g5', to: 'f6', tStart: 10.35, tEnd: 10.75, piece: 'b', color: 'w', trailColor: '#20C997' },
      boardDissolve: 0.98,
      spotlightSq: 'f6',
      highlights: [{ sq: 'f6', color: '#20C997', opacity: 0.68 }],
      badges: [{ sq: 'f6', type: 'brilliant' }],
      vfx: [
        { type: 'lightning', tStart: 10.7, tEnd: 11.45, toSq: 'f6', color: '#00F0FF', width: 13, seed: 21 },
      ],
      hud: {
        banner: { text: 'STARFIELD BOARD DISSOLVE', sub: '25. Bf6!!', pos: 'bottom', color: '#FFFFFF', accent: '#20C997' },
      },
    },
    // 7. Archetype B: Golden Checkmate Windmill Lightning Arcs
    {
      tStart: 12.0, tEnd: 14.0,
      mode: '3d',
      theme: 'golden_finale',
      fenBefore: ply51.fenBefore,
      fenAfter: ply51.fenAfter,
      move: { from: 'g3', to: 'g7', tStart: 12.3, tEnd: 12.65, piece: 'r', color: 'w' },
      boardWash: { color: '#FFD43B', amount: 0.34 },
      highlights: [{ sq: 'g7', color: '#FFD43B', opacity: 0.72 }, { sq: 'g8', color: '#FF3B30', opacity: 0.65 }],
      badges: [{ sq: 'g7', type: 'great' }],
      vfx: [
        { type: 'lightning', tStart: 12.65, tEnd: 13.45, fromSq: 'g3', toSq: 'g7', color: '#FFD43B', width: 12, seed: 31 },
        { type: 'lightning', tStart: 12.68, tEnd: 13.45, fromSq: 'f6', toSq: 'g8', color: '#FF922B', width: 11, seed: 32 },
      ],
      hud: {
        banner: { text: 'TWIN CHECKMATE ARCS', sub: '26. Rxg7+', pos: 'top', color: '#FFE066', accent: '#FF922B' },
      },
    },
    // 8. Archetype B: Monochrome Immortal Tribute Outro
    {
      tStart: 14.0, tEnd: 16.0,
      mode: 'tribute_outro',
      theme: 'classic_wood',
      outro: {
        name: 'CARLOS TORRE',
        quote: 'WHEN YOUR OPPONENT GRABS YOUR QUEEN, LET THE WINDMILL SPIN.',
      },
    },
    // 9. Archetype C: 1.d4 Reveal + Matchup Pill + Orange Pin Laser
    {
      tStart: 16.0, tEnd: 18.0,
      mode: '25d',
      theme: 'classic_wood',
      fenBefore: ply5.fenBefore,
      fenAfter: ply5.fenAfter,
      move: { from: 'c1', to: 'g5', tStart: 16.25, tEnd: 16.65, piece: 'b', color: 'w', trailColor: '#00F0FF' },
      pins: [{ pinnerSq: 'g5', pinnedSq: 'f6', targetSq: 'd8', color: '#FF8C1A' }],
      pieceOverlays: [{ sq: 'f6', type: 'padlock' }],
      highlights: [{ sq: 'g5', color: '#FF8C1A', opacity: 0.45 }, { sq: 'f6', color: '#FF8C1A', opacity: 0.42 }],
      vfx: [{ type: 'vertical_beam', sq: 'd4', color: '#00E5FF', alpha: 0.45, tStart: 16.0, tEnd: 18.0 }],
      hud: {
        matchup: { white: 'TORRE', black: 'LASKER', event: 'MOSCOW 1925' },
        banner: { text: 'PINNED.', sub: '3. Bg5', pos: 'bottom', color: '#FFFFFF', accent: '#FF8C1A' },
      },
    },
    // 10. Archetype C: 25. Bf6!! Starburst + Solid Red Hanging Queen + ?
    {
      tStart: 18.0, tEnd: 20.0,
      mode: '25d',
      theme: 'cyber_cyan',
      fenBefore: ply49.fenBefore,
      fenAfter: ply49.fenAfter,
      move: { from: 'g5', to: 'f6', tStart: 18.2, tEnd: 18.55, piece: 'b', color: 'w', trailColor: '#00F0FF' },
      highlights: [{ sq: 'h5', color: '#FF2E3B', opacity: 0.88 }, { sq: 'f6', color: '#00F0FF', opacity: 0.55 }],
      badges: [{ sq: 'f6', type: 'brilliant' }],
      pieceOverlays: [{ sq: 'h5', type: 'hanging_q' }],
      vfx: [
        { type: 'starburst', tStart: 18.5, tEnd: 19.8, sq: 'f6', maxR: 310, colorA: '#FFFFFF', colorB: '#2AD4C6' },
        { type: 'ripple', tStart: 18.55, tEnd: 19.5, sq: 'f6', color: '#00F0FF' },
        { type: 'electric_aura', sq: 'h5', color: '#FF2E3B' },
      ],
      hud: {
        banner: { text: 'HE LEFT HIS QUEEN HANGING.', sub: '25. Bf6!!', pos: 'bottom', color: '#FFFFFF', accent: '#00F0FF' },
      },
    },
    // 11. Archetype C: Windmill CHECK x6 / COMBO x7 + Dizzy King + Organic CTA
    {
      tStart: 20.0, tEnd: 22.0,
      mode: '25d',
      theme: 'dark_spotlight',
      fenBefore: ply61.fenBefore,
      fenAfter: ply61.fenAfter,
      move: { from: 'g7', to: 'g5', tStart: 20.2, tEnd: 20.52, piece: 'r', color: 'w', trailColor: '#FFD43B' },
      highlights: [{ sq: 'g5', color: '#FFD43B', opacity: 0.62 }, { sq: 'h8', color: '#FF2E3B', opacity: 0.72 }],
      badges: [{ sq: 'g5', type: 'brilliant' }],
      pieceOverlays: [{ sq: 'h8', type: 'dizzy' }],
      vfx: [
        { type: 'electric_aura', sq: 'h8', color: '#FFD43B' },
        { type: 'ripple', tStart: 20.52, tEnd: 21.4, sq: 'g5', color: '#FFD43B' },
      ],
      hud: {
        combo: { label: 'COMBO', combo: 7, materialText: '+5' },
        organicCta: { text: 'ENJOYING THIS COMBO? LIKE & SUBSCRIBE' },
      },
    },
    // 12. Archetype C: Resignation Zoom-Out + White Flag ("ok. enough ;(")
    {
      tStart: 22.0, tEnd: 24.0,
      mode: '25d',
      theme: 'sage_green',
      fen: ply85.fenAfter,
      highlights: [{ sq: 'g3', color: '#69DB7C', opacity: 0.55 }],
      pieceOverlays: [{ sq: 'g5', type: 'white_flag' }],
      hud: {
        matchup: { white: 'TORRE', black: 'LASKER', event: '1-0' },
        speech: { sq: 'g5', text: 'ok. enough ;(' },
        banner: { text: 'LASKER RESIGNS.', sub: 'TORRE WINS 1-0', pos: 'bottom', color: '#FFFFFF', accent: '#69DB7C' },
      },
    },
  ],
  moves: [
    { tLand: 2.55, to: 'b4', classification: 'best', captured: 'p', inCheck: false },
    { tLand: 10.75, to: 'f6', classification: 'brilliant', captured: null, inCheck: false, heroImpact: true },
    { tLand: 12.65, to: 'g7', classification: 'great', captured: 'p', inCheck: true },
    { tLand: 16.65, to: 'g5', classification: 'book', captured: null, inCheck: false },
    { tLand: 18.55, to: 'f6', classification: 'brilliant', captured: null, inCheck: false, heroImpact: true },
    { tLand: 20.52, to: 'g5', classification: 'brilliant', captured: 'p', inCheck: true, comboCount: 7 },
  ],
  sfxEvents: [
    { t: 2.0, sfx: 'whip_whoosh', gain: 0.72 },
    { t: 2.55, sfx: 'glass_shatter', gain: 0.90, pocket: true },
    { t: 4.90, sfx: 'katana_slash', gain: 0.85 },
    { t: 6.30, sfx: 'boss_hp_tick', gain: 0.82 },
    { t: 6.50, sfx: 'king_topple', gain: 0.92 },
    { t: 10.70, sfx: 'lightning_strike', gain: 0.90 },
    { t: 12.65, sfx: 'lightning_strike', gain: 0.92 },
    { t: 16.65, sfx: 'pin_lock', gain: 0.82 },
    { t: 17.75, sfx: 'riser_850ms', gain: 0.78 },
    { t: 18.55, sfx: 'sub_drop', gain: 0.95, pocket: true },
  ],
};

const outPath = path.join(REPO_ROOT, 'out', 'studio_showcase_script.json');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(script, null, 2));
console.log(`[build_demo_showcase] Wrote ${outPath} (${script.timeline.length} capabilities, ${script.meta.duration}s)`);
