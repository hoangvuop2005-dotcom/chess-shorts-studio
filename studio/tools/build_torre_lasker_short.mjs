#!/usr/bin/env node
/**
 * build_torre_lasker_short.mjs
 * Builds a high-retention 32.73s Archetype C vertical Short (1080x1920 @ 30fps)
 * for Carlos Torre Repetto vs Emanuel Lasker (Moscow 1925, 1-0 — "The Windmill Immortal").
 *
 * Implements the Viral Retention Formula:
 * - 0.00s Cold Open directly on 25. Bf6!! (no static portrait / logo delay)
 * - 132 BPM Fur Elise arrangement starting at windowStartSec=3.636 (Drop #1 at 0.000s)
 * - 3-Gear Pacing (Origin Pin -> Turbo Montage -> Beat-Locked Setup -> Hero Sac -> 6-Check Windmill -> Legal Collapse -> Resignation Loop)
 * - Exact algebraic casing preserved throughout (25. Bf6!!, 24... Qb5??, 26. Rxg7+, 43. g3)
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

const r3 = (n) => Number(n.toFixed(3));

const timeline = [];
const moves = [];
const sfxEvents = [];

function pushMoveSeg(ply, cfg) {
  const m = byPly[ply];
  if (!m) throw new Error(`Missing ply ${ply} in torre_lasker_analyzed.json`);
  const tStart = r3(cfg.tStart);
  const tEnd = r3(cfg.tEnd);
  const mStart = r3(cfg.moveStart ?? tStart + 0.02);
  const mEnd = r3(cfg.moveEnd ?? Math.min(tEnd, mStart + 0.24));

  timeline.push({
    tStart,
    tEnd,
    mode: '25d',
    theme: cfg.theme || 'classic_wood',
    fenBefore: m.fenBefore,
    fenAfter: m.fenAfter,
    move: {
      from: m.from,
      to: m.to,
      tStart: mStart,
      tEnd: mEnd,
      piece: m.piece,
      color: m.color,
      trailColor: cfg.trailColor || (m.color === 'w' ? '#00F0FF' : '#FF5A5F'),
    },
    highlights: cfg.highlights || [],
    pins: cfg.pins || [],
    arrows: cfg.arrows || [],
    badges: cfg.badges || [],
    pieceOverlays: cfg.pieceOverlays || [],
    vfx: cfg.vfx || [],
    hud: cfg.hud || {},
  });

  if (!cfg.skipAudioMove) {
    moves.push({
      tLand: mEnd,
      to: m.to,
      classification: cfg.audioClass || m.classification,
      captured: m.captured || null,
      inCheck: cfg.inCheck ?? Boolean(m.inCheck),
      comboCount: cfg.comboCount || 0,
      heroImpact: Boolean(cfg.heroImpact),
      ...(cfg.moveGain !== undefined ? { gain: cfg.moveGain } : {}),
    });
  }
}

// =====================================================================
// ACT 0: 0.000s - 1.818s (4 beats) — COLD OPEN ON 25. Bf6!!
// Immediately drops viewer into the hanging-Queen paradox at frame 0.
// =====================================================================
pushMoveSeg(49, {
  tStart: 0.0,
  tEnd: 1.818,
  moveStart: 0.06,
  moveEnd: 0.34,
  theme: 'cyber_cyan',
  trailColor: '#00F0FF',
  highlights: [
    { sq: 'h5', color: '#FF2E3B', opacity: 0.88 },
    { sq: 'f6', color: '#00F0FF', opacity: 0.56 },
  ],
  arrows: [
    { from: 'b5', to: 'h5', color: '#FF2E3B', dashed: true, width: 12 },
  ],
  badges: [
    { sq: 'f6', type: 'brilliant', tStart: 0.34 },
  ],
  pieceOverlays: [
    { sq: 'h5', type: 'hanging_q', tStart: 0.34 },
  ],
  vfx: [
    { type: 'starburst', tStart: 0.32, tEnd: 1.65, sq: 'f6', maxR: 320, colorA: '#FFFFFF', colorB: '#2AD4C6' },
    { type: 'ripple', tStart: 0.34, tEnd: 1.25, sq: 'f6', color: '#00F0FF', maxR: 185 },
    { type: 'electric_aura', tStart: 0.34, tEnd: 1.75, sq: 'h5', color: '#FF2E3B' },
    { type: 'flash', tStart: 0.34, tEnd: 0.54, color: '#FFFFFF', alpha: 0.44 },
    { type: 'flash', tStart: 1.66, tEnd: 1.818, color: '#00F0FF', alpha: 0.52 },
  ],
  hud: {
    banner: { text: 'HE HUNG HIS QUEEN?!', sub: 'MOSCOW 1925 • 25. Bf6!!', pos: 'top', color: '#FFFFFF', accent: '#00F0FF' },
  },
  heroImpact: true,
});
sfxEvents.push({ t: 1.62, sfx: 'whip_whoosh', gain: 0.72 });

// =====================================================================
// ACT 1: 1.818s - 5.455s (8 beats) — ORIGIN PIN & GEAR-3 FAST FORWARD
// =====================================================================
pushMoveSeg(5, {
  tStart: 1.818,
  tEnd: 3.636,
  moveStart: 1.90,
  moveEnd: 2.273,
  theme: 'classic_wood',
  trailColor: '#FF8C1A',
  pins: [{ pinnerSq: 'g5', pinnedSq: 'f6', targetSq: 'd8', color: '#FF8C1A' }],
  highlights: [
    { sq: 'g5', color: '#FF8C1A', opacity: 0.46 },
    { sq: 'f6', color: '#FF8C1A', opacity: 0.44 },
  ],
  pieceOverlays: [{ sq: 'f6', type: 'padlock', tStart: 2.273 }],
  vfx: [
    { type: 'vertical_beam', tStart: 1.818, tEnd: 2.65, sq: 'd4', color: '#00E5FF', alpha: 0.42 },
    { type: 'ripple', tStart: 2.273, tEnd: 3.05, sq: 'g5', color: '#FF8C1A', maxR: 150 },
  ],
  hud: {
    matchup: { white: 'TORRE', black: 'LASKER', event: 'MOSCOW 1925' },
    banner: { text: 'THE TRAP BEGINS.', sub: '3. Bg5 • PINNED', pos: 'bottom', color: '#FFFFFF', accent: '#FF8C1A' },
  },
});
sfxEvents.push({ t: 2.273, sfx: 'pin_lock', gain: 0.80 });

const montagePlies = [
  { ply: 19, tStart: 3.636, tEnd: 3.939 },
  { ply: 35, tStart: 3.939, tEnd: 4.242 },
  { ply: 37, tStart: 4.242, tEnd: 4.545 },
  { ply: 39, tStart: 4.545, tEnd: 4.848 },
  { ply: 42, tStart: 4.848, tEnd: 5.152 },
  { ply: 43, tStart: 5.152, tEnd: 5.455, arrows: [{ from: 'g3', to: 'g7', color: '#FF2E3B', dashed: true, width: 10 }] },
];
for (const mp of montagePlies) {
  pushMoveSeg(mp.ply, {
    tStart: mp.tStart,
    tEnd: mp.tEnd,
    moveStart: mp.tStart + 0.015,
    moveEnd: mp.tEnd - 0.045,
    theme: 'neutral_slate',
    arrows: mp.arrows || [],
    highlights: mp.ply === 43 ? [{ sq: 'g3', color: '#00E5FF', opacity: 0.50 }] : [],
    hud: {
      matchup: { white: 'TORRE', black: 'LASKER', event: 'MOSCOW 1925' },
      banner: { text: 'BUILDING THE BATTERY', sub: 'FAST FORWARD • 20 MOVES', pos: 'bottom', color: '#FFFFFF', accent: '#00E5FF' },
    },
    moveGain: 0.18,
    audioClass: 'good',
  });
}

// =====================================================================
// ACT 2: 5.455s - 10.680s — GEAR-2 TENSION BUILD & LASKER'S BLUNDER
// =====================================================================
pushMoveSeg(44, {
  tStart: 5.455,
  tEnd: 6.364,
  moveStart: 5.52,
  moveEnd: 5.82,
  theme: 'neutral_slate',
  badges: [{ sq: 'h6', type: 'inaccuracy', tStart: 5.82 }],
  highlights: [{ sq: 'h6', color: '#E6B422', opacity: 0.45 }],
  hud: {
    matchup: { white: 'TORRE', black: 'LASKER', event: 'MOSCOW 1925' },
    banner: { text: 'LASKER KICKS THE BISHOP', sub: '22... h6', pos: 'bottom', color: '#FFFFFF', accent: '#E6B422' },
  },
  audioClass: 'good',
});

pushMoveSeg(45, {
  tStart: 6.364,
  tEnd: 7.273,
  moveStart: 6.42,
  moveEnd: 6.72,
  theme: 'neutral_slate',
  badges: [{ sq: 'c4', type: 'great', tStart: 6.72 }],
  arrows: [{ from: 'c4', to: 'f5', color: '#00E5FF', dashed: true }],
  highlights: [{ sq: 'c4', color: '#00E5FF', opacity: 0.45 }],
  hud: {
    matchup: { white: 'TORRE', black: 'LASKER', event: 'MOSCOW 1925' },
    banner: { text: 'TORRE IGNORES IT!', sub: '23. Nc4!', pos: 'bottom', color: '#FFFFFF', accent: '#00E5FF' },
  },
  audioClass: 'good',
});

pushMoveSeg(46, {
  tStart: 7.273,
  tEnd: 7.727,
  moveStart: 7.28,
  moveEnd: 7.56,
  theme: 'neutral_slate',
  highlights: [{ sq: 'd5', color: '#FF5A5F', opacity: 0.42 }],
  hud: {
    matchup: { white: 'TORRE', black: 'LASKER', event: 'MOSCOW 1925' },
    banner: { text: 'CHASING THE QUEEN', sub: '23... Qd5', pos: 'bottom', color: '#FFFFFF', accent: '#00E5FF' },
  },
  audioClass: 'good',
});

pushMoveSeg(47, {
  tStart: 7.727,
  tEnd: 8.182,
  moveStart: 7.74,
  moveEnd: 8.05,
  theme: 'neutral_slate',
  badges: [{ sq: 'e3', type: 'great', tStart: 8.05 }],
  arrows: [{ from: 'e3', to: 'd5', color: '#00E5FF', dashed: true }],
  highlights: [{ sq: 'e3', color: '#00E5FF', opacity: 0.45 }],
  hud: {
    matchup: { white: 'TORRE', black: 'LASKER', event: 'MOSCOW 1925' },
    banner: { text: 'CHASING THE QUEEN', sub: '24. Ne3!', pos: 'bottom', color: '#FFFFFF', accent: '#00E5FF' },
  },
  audioClass: 'good',
});

// Fatal Blunder: 24... Qb5??
pushMoveSeg(48, {
  tStart: 8.182,
  tEnd: 9.545,
  moveStart: 8.24,
  moveEnd: 8.636,
  theme: 'crimson_rage',
  trailColor: '#FF2E3B',
  pins: [{ pinnerSq: 'g3', pinnedSq: 'g7', targetSq: 'g8', color: '#FF8C1A' }],
  highlights: [
    { sq: 'b5', color: '#FF2E3B', opacity: 0.72 },
    { sq: 'g7', color: '#FF8C1A', opacity: 0.45 },
  ],
  badges: [{ sq: 'b5', type: 'blunder', tStart: 8.636 }],
  pieceOverlays: [{ sq: 'g7', type: 'padlock', tStart: 8.636 }],
  vfx: [
    { type: 'ripple', tStart: 8.636, tEnd: 9.35, sq: 'b5', color: '#FF2E3B', maxR: 170 },
  ],
  hud: {
    matchup: { white: 'TORRE', black: 'LASKER', event: 'MOSCOW 1925' },
    banner: { text: 'ONE MISTAKE. GAME OVER.', sub: '24... Qb5?? • BLUNDER', pos: 'bottom', color: '#FFE3E3', accent: '#FF3B30' },
  },
  audioClass: 'blunder',
});
sfxEvents.push({ t: 8.636, sfx: 'sub_drop', gain: 0.65, pocket: false });

// 1.135s Static Tension Hold before 25. Bf6!!
timeline.push({
  tStart: 9.545,
  tEnd: 10.680,
  mode: '25d',
  theme: 'crimson_rage',
  fen: byPly[48].fenAfter,
  pins: [{ pinnerSq: 'g3', pinnedSq: 'g7', targetSq: 'g8', color: '#FF8C1A' }],
  highlights: [
    { sq: 'g5', color: '#00F0FF', opacity: 0.50 },
    { sq: 'h5', color: '#FF2E3B', opacity: 0.55 },
  ],
  arrows: [{ from: 'b5', to: 'h5', color: '#FF2E3B', dashed: true, width: 10 }],
  pieceOverlays: [{ sq: 'g7', type: 'padlock' }],
  vfx: [
    { type: 'electric_aura', tStart: 9.545, tEnd: 10.680, sq: 'g5', color: '#00F0FF' },
  ],
  hud: {
    matchup: { white: 'TORRE', black: 'LASKER', event: 'MOSCOW 1925' },
    banner: { text: 'CAN YOU FIND IT?', sub: 'WHITE TO MOVE', pos: 'bottom', color: '#FFFFFF', accent: '#00F0FF' },
  },
});
sfxEvents.push({ t: 10.02, sfx: 'riser_850ms', gain: 0.80 });

// =====================================================================
// ACT 3: 10.680s - 14.320s — THE IMMORTAL SACRIFICE 25. Bf6!!
// Move launches inside silence pocket (10.68) and LANDS ON DOWNBEAT 10.909!
// =====================================================================
pushMoveSeg(49, {
  tStart: 10.680,
  tEnd: 12.727,
  moveStart: 10.680,
  moveEnd: 10.909,
  theme: 'cyber_cyan',
  trailColor: '#00F0FF',
  pins: [{ pinnerSq: 'g3', pinnedSq: 'g7', targetSq: 'g8', color: '#FF8C1A' }],
  highlights: [
    { sq: 'h5', color: '#FF2E3B', opacity: 0.88 },
    { sq: 'f6', color: '#00F0FF', opacity: 0.58 },
  ],
  arrows: [{ from: 'b5', to: 'h5', color: '#FF2E3B', dashed: true, width: 11 }],
  badges: [{ sq: 'f6', type: 'brilliant', tStart: 10.909 }],
  pieceOverlays: [
    { sq: 'h5', type: 'hanging_q', tStart: 10.909 },
    { sq: 'g7', type: 'padlock', tStart: 10.909 },
  ],
  vfx: [
    { type: 'starburst', tStart: 10.90, tEnd: 12.50, sq: 'f6', maxR: 340, colorA: '#FFFFFF', colorB: '#2AD4C6' },
    { type: 'ripple', tStart: 10.909, tEnd: 11.85, sq: 'f6', color: '#00F0FF', maxR: 200 },
    { type: 'lightning', tStart: 10.909, tEnd: 11.50, toSq: 'f6', color: '#00F0FF', width: 12, seed: 25 },
    { type: 'electric_aura', tStart: 10.909, tEnd: 12.70, sq: 'h5', color: '#FF2E3B' },
    { type: 'flash', tStart: 10.909, tEnd: 11.14, color: '#FFFFFF', alpha: 0.52 },
  ],
  hud: {
    banner: { text: 'HE SACRIFICED HIS QUEEN!', sub: '25. Bf6!! • BRILLIANT', pos: 'bottom', color: '#FFFFFF', accent: '#00F0FF' },
  },
  heroImpact: true,
});

pushMoveSeg(50, {
  tStart: 12.727,
  tEnd: 14.320,
  moveStart: 12.76,
  moveEnd: 13.12,
  theme: 'dark_spotlight',
  trailColor: '#FF2E3B',
  highlights: [{ sq: 'h5', color: '#FF2E3B', opacity: 0.72 }],
  arrows: [{ from: 'g3', to: 'g7', color: '#00F0FF', dashed: true, width: 11 }],
  vfx: [
    { type: 'ripple', tStart: 13.12, tEnd: 13.85, sq: 'h5', color: '#FF2E3B', maxR: 165 },
  ],
  hud: {
    matchup: { white: 'TORRE', black: 'LASKER', event: 'MATERIAL -9' },
    banner: { text: 'NOW WATCH THE WINDMILL.', sub: '25... Qxh5', pos: 'bottom', color: '#FFFFFF', accent: '#00F0FF' },
  },
  audioClass: 'best',
});
sfxEvents.push({ t: 13.68, sfx: 'riser_850ms', gain: 0.84 });

// =====================================================================
// ACT 4: 14.320s - 25.455s — THE 6-CHECK WINDMILL (BEAT-LOCKED!)
// Drop #3 hits at 14.545s (26. Rxg7+); Drop #4 hits at 21.818s (31. Rg5+!!)
// =====================================================================
pushMoveSeg(51, {
  tStart: 14.320,
  tEnd: 15.220,
  moveStart: 14.320,
  moveEnd: 14.545,
  theme: 'dark_spotlight',
  highlights: [
    { sq: 'g7', color: '#00F0FF', opacity: 0.60 },
    { sq: 'g8', color: '#FF2E3B', opacity: 0.65 },
  ],
  badges: [{ sq: 'g7', type: 'great', tStart: 14.545 }],
  pieceOverlays: [{ sq: 'g8', type: 'sweat', tStart: 14.545 }],
  vfx: [
    { type: 'lightning', tStart: 14.545, tEnd: 15.10, fromSq: 'g3', toSq: 'g7', color: '#00F0FF', width: 12, seed: 51 },
    { type: 'ripple', tStart: 14.545, tEnd: 15.18, sq: 'g7', color: '#00F0FF', maxR: 185 },
    { type: 'flash', tStart: 14.545, tEnd: 14.76, color: '#00F0FF', alpha: 0.42 },
  ],
  hud: {
    combo: { label: 'CHECK', combo: 1, materialText: '-8' },
    banner: { text: 'THE WINDMILL STARTS!', sub: '26. Rxg7+', pos: 'bottom', color: '#FFFFFF', accent: '#00F0FF' },
  },
  inCheck: true,
  comboCount: 1,
  heroImpact: true,
});

pushMoveSeg(52, {
  tStart: 15.220,
  tEnd: 16.140,
  moveStart: 15.24,
  moveEnd: 15.455,
  theme: 'dark_spotlight',
  highlights: [{ sq: 'h8', color: '#FF2E3B', opacity: 0.55 }],
  pieceOverlays: [{ sq: 'h8', type: 'sweat' }],
  hud: {
    combo: { label: 'CHECK', combo: 1, materialText: '-8' },
  },
});

pushMoveSeg(53, {
  tStart: 16.140,
  tEnd: 17.050,
  moveStart: 16.140,
  moveEnd: 16.364,
  theme: 'dark_spotlight',
  highlights: [
    { sq: 'f7', color: '#00F0FF', opacity: 0.58 },
    { sq: 'h8', color: '#FF2E3B', opacity: 0.65 },
  ],
  arrows: [{ from: 'f6', to: 'h8', color: '#00F0FF', dashed: true, width: 10 }],
  badges: [{ sq: 'f7', type: 'brilliant', tStart: 16.364 }],
  pieceOverlays: [{ sq: 'h8', type: 'sweat' }],
  vfx: [
    { type: 'ripple', tStart: 16.364, tEnd: 16.98, sq: 'f7', color: '#00F0FF', maxR: 165 },
  ],
  hud: {
    combo: { label: 'CHECK', combo: 2, materialText: '-7' },
    banner: { text: 'DISCOVERED CHECK!', sub: '27. Rxf7+!!', pos: 'bottom', color: '#FFFFFF', accent: '#00F0FF' },
  },
  inCheck: true,
  comboCount: 2,
  audioClass: 'best',
});

pushMoveSeg(54, {
  tStart: 17.050,
  tEnd: 17.960,
  moveStart: 17.06,
  moveEnd: 17.273,
  theme: 'dark_spotlight',
  highlights: [{ sq: 'g8', color: '#FF2E3B', opacity: 0.52 }],
  pieceOverlays: [{ sq: 'g8', type: 'sweat' }],
  hud: {
    combo: { label: 'CHECK', combo: 2, materialText: '-7' },
  },
});

pushMoveSeg(55, {
  tStart: 17.960,
  tEnd: 18.640,
  moveStart: 17.960,
  moveEnd: 18.182,
  theme: 'dark_spotlight',
  highlights: [
    { sq: 'g7', color: '#00F0FF', opacity: 0.55 },
    { sq: 'g8', color: '#FF2E3B', opacity: 0.62 },
  ],
  badges: [{ sq: 'g7', type: 'great', tStart: 18.182 }],
  pieceOverlays: [{ sq: 'g8', type: 'sweat' }],
  vfx: [
    { type: 'ripple', tStart: 18.182, tEnd: 18.62, sq: 'g7', color: '#00F0FF', maxR: 155 },
  ],
  hud: {
    combo: { label: 'CHECK', combo: 3, materialText: '-7' },
  },
  inCheck: true,
  comboCount: 3,
  audioClass: 'best',
});

pushMoveSeg(56, {
  tStart: 18.640,
  tEnd: 19.320,
  moveStart: 18.65,
  moveEnd: 18.864,
  theme: 'dark_spotlight',
  pieceOverlays: [{ sq: 'h8', type: 'sweat' }],
  hud: {
    combo: { label: 'CHECK', combo: 3, materialText: '-7' },
  },
});

pushMoveSeg(57, {
  tStart: 19.320,
  tEnd: 20.230,
  moveStart: 19.320,
  moveEnd: 19.545,
  theme: 'cyber_cyan',
  highlights: [
    { sq: 'b7', color: '#00F0FF', opacity: 0.62 },
    { sq: 'h8', color: '#FF2E3B', opacity: 0.66 },
  ],
  arrows: [{ from: 'f6', to: 'h8', color: '#00F0FF', dashed: true, width: 10 }],
  badges: [{ sq: 'b7', type: 'best', tStart: 19.545 }],
  pieceOverlays: [{ sq: 'h8', type: 'dizzy', tStart: 19.545 }],
  vfx: [
    { type: 'ripple', tStart: 19.545, tEnd: 20.18, sq: 'b7', color: '#00F0FF', maxR: 175 },
  ],
  hud: {
    combo: { label: 'CHECK', combo: 4, materialText: '-4' },
    banner: { text: 'FREE BISHOP!', sub: '29. Rxb7+', pos: 'bottom', color: '#FFFFFF', accent: '#00F0FF' },
  },
  inCheck: true,
  comboCount: 4,
});

pushMoveSeg(58, {
  tStart: 20.230,
  tEnd: 20.690,
  moveStart: 20.24,
  moveEnd: 20.455,
  theme: 'cyber_cyan',
  pieceOverlays: [{ sq: 'g8', type: 'dizzy' }],
  hud: {
    combo: { label: 'CHECK', combo: 4, materialText: '-4' },
  },
});

pushMoveSeg(59, {
  tStart: 20.690,
  tEnd: 21.140,
  moveStart: 20.690,
  moveEnd: 20.909,
  theme: 'cyber_cyan',
  highlights: [
    { sq: 'g7', color: '#00F0FF', opacity: 0.56 },
    { sq: 'g8', color: '#FF2E3B', opacity: 0.62 },
  ],
  badges: [{ sq: 'g7', type: 'great', tStart: 20.909 }],
  pieceOverlays: [{ sq: 'g8', type: 'dizzy' }],
  vfx: [
    { type: 'ripple', tStart: 20.909, tEnd: 21.14, sq: 'g7', color: '#00F0FF', maxR: 150 },
  ],
  hud: {
    combo: { label: 'CHECK', combo: 5, materialText: '-4' },
  },
  inCheck: true,
  comboCount: 5,
  audioClass: 'best',
});

pushMoveSeg(60, {
  tStart: 21.140,
  tEnd: 21.600,
  moveStart: 21.15,
  moveEnd: 21.364,
  theme: 'cyber_cyan',
  pieceOverlays: [{ sq: 'h8', type: 'dizzy' }],
  hud: {
    combo: { label: 'CHECK', combo: 5, materialText: '-4' },
  },
});

// 31. Rg5+!! lands on DROP #4 (21.818s)
pushMoveSeg(61, {
  tStart: 21.600,
  tEnd: 22.500,
  moveStart: 21.600,
  moveEnd: 21.818,
  theme: 'crimson_rage',
  trailColor: '#FFD43B',
  highlights: [
    { sq: 'g5', color: '#FFD43B', opacity: 0.62 },
    { sq: 'h8', color: '#FF2E3B', opacity: 0.72 },
  ],
  arrows: [
    { from: 'f6', to: 'h8', color: '#FFD43B', dashed: true, width: 10 },
    { from: 'g5', to: 'h5', color: '#FF2E3B', width: 12 },
  ],
  badges: [{ sq: 'g5', type: 'brilliant', tStart: 21.818 }],
  pieceOverlays: [{ sq: 'h8', type: 'dizzy' }],
  vfx: [
    { type: 'lightning', tStart: 21.818, tEnd: 22.40, fromSq: 'g7', toSq: 'g5', color: '#FFD43B', width: 12, seed: 61 },
    { type: 'electric_aura', tStart: 21.818, tEnd: 22.50, sq: 'h8', color: '#FFD43B' },
    { type: 'flash', tStart: 21.818, tEnd: 22.02, color: '#FFD43B', alpha: 0.40 },
  ],
  hud: {
    combo: { label: 'CHECK', combo: 6, materialText: '-4' },
    banner: { text: 'NOW FOR THE QUEEN!', sub: '31. Rg5+!!', pos: 'bottom', color: '#FFE066', accent: '#FFD43B' },
  },
  inCheck: true,
  comboCount: 6,
  heroImpact: true,
});

pushMoveSeg(62, {
  tStart: 22.500,
  tEnd: 23.400,
  moveStart: 22.51,
  moveEnd: 22.727,
  theme: 'crimson_rage',
  highlights: [{ sq: 'h5', color: '#FF2E3B', opacity: 0.62 }],
  pieceOverlays: [{ sq: 'h7', type: 'dizzy' }],
  hud: {
    combo: { label: 'CHECK', combo: 6, materialText: '-4' },
  },
});

// 32. Rxh5 — Queen Recapture Gold Finale!
pushMoveSeg(63, {
  tStart: 23.400,
  tEnd: 25.455,
  moveStart: 23.400,
  moveEnd: 23.636,
  theme: 'golden_finale',
  trailColor: '#FFD43B',
  highlights: [
    { sq: 'h5', color: '#FFD43B', opacity: 0.72 },
    { sq: 'h7', color: '#FF2E3B', opacity: 0.56 },
  ],
  badges: [{ sq: 'h5', type: 'crown', tStart: 23.636 }],
  pieceOverlays: [{ sq: 'h7', type: 'dizzy' }],
  vfx: [
    { type: 'starburst', tStart: 23.636, tEnd: 24.95, sq: 'h5', maxR: 330, colorA: '#FFFFFF', colorB: '#FFD43B' },
    { type: 'ripple', tStart: 23.636, tEnd: 24.55, sq: 'h5', color: '#FFD43B', maxR: 205 },
    { type: 'flash', tStart: 23.636, tEnd: 23.86, color: '#FFFFFF', alpha: 0.48 },
  ],
  hud: {
    combo: { label: 'COMBO', combo: 8, materialText: '+5' },
    organicCta: { text: 'GENIUS COMBO? LIKE & SUBSCRIBE' },
  },
  comboCount: 8,
  heroImpact: true,
});

// =====================================================================
// ACT 5: 25.455s - 32.730s — CONTIGUOUS ENDGAME COLLAPSE + RESIGNATION LOOP
// Plies 64..84 play sequentially (0.162s/ply) with zero teleporting,
// then 43. g3 lands right on DROP #5 (29.091s)!
// =====================================================================
const collapseStart = 25.455;
const collapseEnd = 28.864;
const collapsePlies = [];
for (let p = 64; p <= 84; p++) collapsePlies.push(p);
const stepDur = (collapseEnd - collapseStart) / collapsePlies.length;

for (let i = 0; i < collapsePlies.length; i++) {
  const ply = collapsePlies[i];
  const m = byPly[ply];
  const t0 = collapseStart + i * stepDur;
  const t1 = t0 + stepDur;
  const matStr = m.materialDeltaWhite >= 0 ? `+${m.materialDeltaWhite}` : String(m.materialDeltaWhite);
  const evStr = (m.evalCp / 100).toFixed(2);
  const subTxt = ply >= 81
    ? `UP ${m.materialDeltaWhite} PAWNS • +${evStr}`
    : `ENDGAME COLLAPSE • MATERIAL ${matStr}`;

  pushMoveSeg(ply, {
    tStart: t0,
    tEnd: t1,
    moveStart: t0 + 0.01,
    moveEnd: t1 - 0.03,
    theme: 'sage_green',
    highlights: [{ sq: m.to, color: '#A9E34B', opacity: 0.42 }],
    hud: {
      matchup: { white: 'TORRE', black: 'LASKER', event: 'MOSCOW 1925' },
      banner: { text: 'COMPLETELY CRUSHED.', sub: subTxt, pos: 'bottom', color: '#FFFFFF', accent: '#69DB7C' },
    },
    moveGain: m.inCheck ? 0.28 : 0.18,
    audioClass: 'good',
  });
}

// DROP #5 FINALE: 43. g3 (lands at 29.091s) -> White Flag + "ok. enough ;("
pushMoveSeg(85, {
  tStart: 28.864,
  tEnd: 31.364,
  moveStart: 28.864,
  moveEnd: 29.091,
  theme: 'sage_green',
  trailColor: '#69DB7C',
  highlights: [{ sq: 'g3', color: '#69DB7C', opacity: 0.58 }],
  pieceOverlays: [{ sq: 'g5', type: 'white_flag', tStart: 29.22 }],
  vfx: [
    { type: 'ripple', tStart: 29.091, tEnd: 29.88, sq: 'g3', color: '#69DB7C', maxR: 165 },
  ],
  hud: {
    matchup: { white: 'TORRE', black: 'LASKER', event: '1-0' },
    speech: { sq: 'g5', text: 'ok. enough ;(' },
    banner: { text: 'LASKER RESIGNS.', sub: '43. g3 • TORRE WINS 1-0', pos: 'bottom', color: '#FFFFFF', accent: '#69DB7C' },
  },
  audioClass: 'best',
});

// Seamless Loop Lead-In (31.364s -> 32.730s) back to Cold Open 25. Bf6!!
timeline.push({
  tStart: 31.364,
  tEnd: 32.730,
  mode: '25d',
  theme: 'sage_green',
  fen: byPly[85].fenAfter,
  highlights: [{ sq: 'g3', color: '#69DB7C', opacity: 0.52 }],
  pieceOverlays: [{ sq: 'g5', type: 'white_flag' }],
  hud: {
    matchup: { white: 'TORRE', black: 'LASKER', event: '1-0' },
    speech: { sq: 'g5', text: 'ok. enough ;(' },
    banner: { text: 'WATCH THAT SAC AGAIN...', sub: 'THE WINDMILL IMMORTAL', pos: 'bottom', color: '#FFE066', accent: '#FFD43B' },
  },
});

// =====================================================================
// 2.5D VIRTUAL CAMERA KEYFRAMES & IMPACT SHAKES
// OffsetY keeps board cleanly centered between top HUD and bottom banners.
// =====================================================================
const camera25d = [
  { t: 0.00, zoom: 1.11, focusFile: 4.1, focusRank: 4.5, tiltX: 7, dutchDeg: -1.8, offsetY: 20 },
  { t: 0.34, zoom: 1.15, focusFile: 4.2, focusRank: 4.5, tiltX: 8, dutchDeg: -2.2, offsetY: 25, ease: 'snap' },
  { t: 1.66, zoom: 1.12, focusFile: 4.1, focusRank: 4.5, tiltX: 7, dutchDeg: -1.5, offsetY: 15, ease: 'linear' },
  { t: 1.82, zoom: 0.96, focusFile: 3.5, focusRank: 3.5, tiltX: 4, dutchDeg: 0.0, offsetY: -35, ease: 'expoOut' },
  { t: 3.64, zoom: 0.98, focusFile: 3.5, focusRank: 3.5, tiltX: 5, dutchDeg: 1.0, offsetY: -40, ease: 'cubicInOut' },
  { t: 5.45, zoom: 1.00, focusFile: 3.7, focusRank: 3.7, tiltX: 6, dutchDeg: -1.0, offsetY: -55, ease: 'cubicInOut' },
  { t: 8.64, zoom: 1.06, focusFile: 4.0, focusRank: 4.0, tiltX: 7, dutchDeg: 1.5, offsetY: -135, ease: 'snap' },
  { t: 10.68, zoom: 1.10, focusFile: 4.4, focusRank: 4.1, tiltX: 7, dutchDeg: 0.0, offsetY: -165, ease: 'cubicInOut' },
  { t: 10.91, zoom: 1.12, focusFile: 4.4, focusRank: 4.2, tiltX: 8, dutchDeg: -1.8, offsetY: -180, ease: 'snap' },
  { t: 12.73, zoom: 1.09, focusFile: 4.5, focusRank: 4.2, tiltX: 7, dutchDeg: 1.2, offsetY: -175, ease: 'cubicInOut' },
  { t: 14.55, zoom: 1.10, focusFile: 4.8, focusRank: 4.2, tiltX: 8, dutchDeg: -1.6, offsetY: -175, ease: 'snap' },
  { t: 19.55, zoom: 1.05, focusFile: 3.7, focusRank: 4.2, tiltX: 7, dutchDeg: 1.6, offsetY: -165, ease: 'snap' },
  { t: 21.82, zoom: 1.12, focusFile: 4.9, focusRank: 4.2, tiltX: 8, dutchDeg: -1.8, offsetY: -180, ease: 'snap' },
  { t: 23.64, zoom: 1.14, focusFile: 5.0, focusRank: 4.3, tiltX: 8, dutchDeg: 1.6, offsetY: -175, ease: 'snap' },
  { t: 25.45, zoom: 0.95, focusFile: 3.5, focusRank: 3.5, tiltX: 0, dutchDeg: 0.0, offsetY: -50, ease: 'cubicInOut' },
  { t: 29.09, zoom: 0.95, focusFile: 3.5, focusRank: 3.5, tiltX: 0, dutchDeg: 0.0, offsetY: -50, ease: 'expoOut' },
  { t: 31.36, zoom: 0.95, focusFile: 3.5, focusRank: 3.5, tiltX: 0, dutchDeg: 0.0, offsetY: -50, ease: 'linear' },
  { t: 32.73, zoom: 1.03, focusFile: 4.0, focusRank: 4.0, tiltX: 3, dutchDeg: -1.0, offsetY: -15, ease: 'cubicInOut' },
];

const shakes = [
  { t: 0.34, amp: 16, dur: 0.38 },
  { t: 8.636, amp: 12, dur: 0.28 },
  { t: 10.909, amp: 20, dur: 0.45 },
  { t: 14.545, amp: 18, dur: 0.40 },
  { t: 16.364, amp: 13, dur: 0.28 },
  { t: 18.182, amp: 11, dur: 0.24 },
  { t: 19.545, amp: 15, dur: 0.32 },
  { t: 20.909, amp: 11, dur: 0.24 },
  { t: 21.818, amp: 18, dur: 0.42 },
  { t: 23.636, amp: 20, dur: 0.46 },
];

const script = {
  meta: {
    fps: 30,
    width: 1080,
    height: 1920,
    duration: 32.73,
    flipped: false,
    title: 'Torre vs Lasker (Moscow 1925) — The Windmill Immortal',
  },
  previewTimes: [0.50, 2.50, 5.25, 8.85, 11.20, 13.35, 14.80, 16.60, 19.75, 22.05, 23.95, 30.10],
  audio: {
    track: 'assets/music/studio/fur_elise_edit.wav',
    windowStartSec: 3.636,
    bedGain: 0.76,
    fadeInSec: 0.03,
    fadeOutSec: 0.35,
    pockets: [
      { tStart: 10.65, tEnd: 10.90, gain: 0.10 },
      { tStart: 14.30, tEnd: 14.54, gain: 0.10 },
      { tStart: 23.40, tEnd: 23.63, gain: 0.12 },
    ],
  },
  camera25d,
  shakes,
  timeline,
  moves,
  sfxEvents,
};

const outPath = path.join(REPO_ROOT, 'out', 'torre_lasker_short_script.json');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(script, null, 2));
console.log(`[build_torre_lasker_short] Wrote ${outPath} (${timeline.length} segs, ${moves.length} audio moves, ${script.meta.duration}s)`);
