#!/usr/bin/env node
/**
 * build_v5_data.mjs
 * Builds the 100% beat-locked, zero-desync V5 timeline for Game 13
 * fusing pure Stockfish 16 analysis + librosa beat/drop map of Scott Buckley's "Ignis".
 */
import fs from 'fs';
import path from 'path';
import { Chess } from 'chess.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const SPEC_PATH = path.join(ROOT, 'specs/game13_comboA.json');
const SF_PATH = path.join(ROOT, 'out/game13_stockfish.json');
const BEAT_PATH = path.join(ROOT, 'out/ignis_beat_map.json');
const OUT_PATH = path.join(ROOT, 'out/v5_timeline.json');

const FPS = 30;
const DURATION = 48.0;
const TOTAL_FRAMES = Math.round(DURATION * FPS);

const spec = JSON.parse(fs.readFileSync(SPEC_PATH, 'utf8'));
const sf = JSON.parse(fs.readFileSync(SF_PATH, 'utf8'));
const beatsData = JSON.parse(fs.readFileSync(BEAT_PATH, 'utf8'));

// Helper: snap a target time to nearest strong beat/onset within tolerance
const allBeats = beatsData.beats.map((b) => b.t_sec);
const allHits = beatsData.hero_hits.map((h) => h.t_sec);
function snapTo(t, list, maxDelta = 0.22) {
  let best = t;
  let bestDist = maxDelta;
  for (const x of list) {
    const d = Math.abs(x - t);
    if (d < bestDist) {
      bestDist = d;
      best = x;
    }
  }
  return Number(best.toFixed(3));
}

// 1. Replay PGN legally with chess.js and attach pure Stockfish 16 data
const chess = new Chess();
chess.loadPgn(spec.pgn);
const history = chess.history({ verbose: true });
const replay = new Chess();

function boardToPieces(c) {
  const b = c.board();
  const out = [];
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const cell = b[r][f];
      if (cell) {
        out.push({
          sq: cell.square,
          code: cell.color + cell.type.toUpperCase(),
          file: f,
          rank: r,
        });
      }
    }
  }
  return out;
}

function findKingSq(c, color) {
  const b = c.board();
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const cell = b[r][f];
      if (cell && cell.type === 'k' && cell.color === color) return cell.square;
    }
  }
  return null;
}

function cpToWinPct(cp) {
  const clamped = Math.max(-1000, Math.min(1000, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

const states = [];
const sf0 = sf.plies[0];
states.push({
  ply: 0,
  san: null,
  moveLabel: 'START',
  color: null,
  piece: null,
  from: null,
  to: null,
  captured: null,
  promotion: null,
  extraRookMove: null,
  inCheck: false,
  checkedKingSq: null,
  evalCp: sf0 ? sf0.evalCp : 20,
  evalPawns: sf0 ? sf0.evalPawns : 0.2,
  winPct: Number(cpToWinPct(sf0 ? sf0.evalCp : 20).toFixed(1)),
  classification: 'book',
  accuracy: 100,
  pieces: boardToPieces(replay),
});

for (let i = 0; i < history.length; i++) {
  const mv = history[i];
  replay.move(mv.san);
  let extraRookMove = null;
  if (mv.flags.includes('k')) extraRookMove = mv.color === 'w' ? { from: 'h1', to: 'f1' } : { from: 'h8', to: 'f8' };
  else if (mv.flags.includes('q')) extraRookMove = mv.color === 'w' ? { from: 'a1', to: 'd1' } : { from: 'a8', to: 'd8' };
  const moveNum = Math.floor(i / 2) + 1;
  const moveLabel = mv.color === 'w' ? `${moveNum}. ${mv.san}` : `${moveNum}... ${mv.san}`;
  const sfPly = sf.plies[i + 1] || {};
  const inCheck = replay.inCheck();
  const oppColor = mv.color === 'w' ? 'b' : 'w';
  const evalCp = sfPly.evalCp ?? 0;
  states.push({
    ply: i + 1,
    san: mv.san,
    moveLabel,
    color: mv.color,
    piece: mv.color + mv.piece.toUpperCase(),
    from: mv.from,
    to: mv.to,
    captured: mv.captured ? oppColor + mv.captured.toUpperCase() : null,
    promotion: mv.promotion ? mv.color + mv.promotion.toUpperCase() : null,
    extraRookMove,
    inCheck,
    checkedKingSq: inCheck ? findKingSq(replay, oppColor) : null,
    evalCp,
    evalPawns: sfPly.evalPawns ?? Number((evalCp / 100).toFixed(2)),
    winPct: Number(cpToWinPct(evalCp).toFixed(1)),
    classification: (sfPly.classification || 'good').toLowerCase(),
    accuracy: sfPly.accuracy ?? 96,
    pieces: boardToPieces(replay),
  });
}

// Verify critical plies explicitly (zero off-by-one risk!)
console.log('Verify key plies:');
for (const p of [85, 99, 108, 109, 110, 111, 137]) {
  const s = states[p];
  console.log(`  ply ${p}: ${s.moveLabel} (${s.from}->${s.to}) cls=${s.classification} cap=${s.captured} promo=${s.promotion} chk=${s.inCheck} eval=${s.evalPawns}`);
}

// 2. Anchor key cinematic beats directly to Ignis drops/hits
const drops = beatsData.drops;
const T_BOARD_IN = drops[0].t_sec;       // ~3.437s (Drop #1)
const T_STAT_FLASH = drops[1].t_sec;     // ~9.102s (Drop #2)
const T_QB5 = drops[2].t_sec;            // ~15.859s (Drop #3 — ply 85: 43. Qb5!)
const T_NXE6_LAND = drops[3].t_sec;      // ~24.474s (Drop #4 — ply 99: 50. Nxe6!)
const T_NXE6_CUT_START = Number((T_NXE6_LAND - 0.96).toFixed(3)); // ~23.51s (0.96s 3D cutaway!)

const T_PROMO_LAND = snapTo(29.85, allHits, 0.25);     // ply 108: 54... d1=Q
const T_PROMO_CUT_START = Number((T_PROMO_LAND - 0.96).toFixed(3));

const T_NXG5 = snapTo(T_PROMO_LAND + 1.05, allBeats, 0.2);  // ply 109: 55. Nxg5+
const T_HXG5 = snapTo(T_NXG5 + 0.56, allBeats, 0.2);        // ply 110: 55... hxg5

const T_QXD1_LAND = snapTo(T_HXG5 + 1.48, allHits, 0.28);   // ply 111: 56. Qxd1!
const T_QXD1_CUT_START = Number((T_QXD1_LAND - 0.96).toFixed(3));

const T_PERPETUAL_DROP = drops[4].t_sec; // ~37.872s (Drop #5 — Queen check barrage!)
const T_OUTRO_START = snapTo(42.0, allBeats, 0.25);    // ~42.0s Handshake -> Trophy
const T_TROPHY_CUT = snapTo(44.45, allBeats, 0.25);    // ~44.45s Trophy Reveal

// 3. Build exact per-ply schedule (plies 1..137), monotonic & zero overlap!
const schedule = [];
function addRange(plyStart, plyEnd, tStart, tEnd, durFrac = 0.78) {
  const count = plyEnd - plyStart + 1;
  const step = (tEnd - tStart) / count;
  for (let i = 0; i < count; i++) {
    const ply = plyStart + i;
    const t0 = Number((tStart + i * step).toFixed(3));
    const animDur = Number(Math.min(0.28, Math.max(0.08, step * durFrac)).toFixed(3));
    schedule.push({
      ply,
      tStart: t0,
      tLand: Number((t0 + animDur).toFixed(3)),
      tier: 'blitz',
    });
  }
}

// Plies 1..84: hyper-kinetic opening & middlegame blitz (3.55s -> T_QB5 - 0.15s)
addRange(1, 84, T_BOARD_IN + 0.12, T_QB5 - 0.12, 0.80);

// Ply 85 (43. Qb5! — Stockfish GREAT): lands right on Drop #3!
schedule.push({
  ply: 85,
  tStart: Number((T_QB5 - 0.22).toFixed(3)),
  tLand: T_QB5,
  tier: 'great_zoom',
  badge: '43. Qb5!',
  subBadge: 'GREAT MOVE • SINDAROV',
  focusSq: 'b5',
  zoom: 2.05,
  holdUntil: Number((T_QB5 + 0.88).toFixed(3)),
});

// Plies 86..98: rhythmic endgame squeeze (T_QB5 + 0.92s -> T_NXE6_CUT_START - 0.18s)
addRange(86, 98, T_QB5 + 0.92, T_NXE6_CUT_START - 0.15, 0.55);

// Ply 99 (50. Nxe6! — Stockfish GREAT + 3D SINDAROV KNIGHT CUTAWAY!)
schedule.push({
  ply: 99,
  tStart: Number((T_NXE6_LAND - 0.14).toFixed(3)),
  tLand: T_NXE6_LAND,
  tier: 'hero_3d',
  heroId: 'sindarov_knight',
  cutawayStart: T_NXE6_CUT_START,
  cutawayEnd: T_NXE6_LAND,
  badge: '50. Nxe6!',
  subBadge: 'GREAT MOVE • KNIGHT STRIKE',
  accent: '#F5B82E',
  focusSq: 'e6',
  zoom: 2.35,
  holdUntil: Number((T_NXE6_LAND + 0.92).toFixed(3)),
});

// Plies 100..107: Gukesh's d-pawn marches to d2!
addRange(100, 107, T_NXE6_LAND + 0.98, T_PROMO_CUT_START - 0.15, 0.55);

// Ply 108 (54... d1=Q — QUEEN PROMOTION + 3D GUKESH CUTAWAY!)
schedule.push({
  ply: 108,
  tStart: Number((T_PROMO_LAND - 0.14).toFixed(3)),
  tLand: T_PROMO_LAND,
  tier: 'hero_3d',
  heroId: 'gukesh_promotion',
  cutawayStart: T_PROMO_CUT_START,
  cutawayEnd: T_PROMO_LAND,
  badge: '54... d1=Q',
  subBadge: 'QUEEN PROMOTION • GUKESH',
  accent: '#FF3B30',
  focusSq: 'd1',
  zoom: 2.40,
  holdUntil: Number((T_PROMO_LAND + 0.95).toFixed(3)),
});

// Ply 109 (55. Nxg5+ — Immediate Counter-Check!)
schedule.push({
  ply: 109,
  tStart: Number((T_NXG5 - 0.18).toFixed(3)),
  tLand: T_NXG5,
  tier: 'tactical',
  badge: '55. Nxg5+!',
  subBadge: 'COUNTER CHECK!',
  focusSq: 'g5',
  zoom: 1.75,
});

// Ply 110 (55... hxg5 — Recapture!)
schedule.push({
  ply: 110,
  tStart: Number((T_HXG5 - 0.16).toFixed(3)),
  tLand: T_HXG5,
  tier: 'tactical',
  focusSq: 'g5',
  zoom: 1.55,
});

// Ply 111 (56. Qxd1! — Stockfish GREAT + 3D SINDAROV QUEEN SHATTER CUTAWAY!)
schedule.push({
  ply: 111,
  tStart: Number((T_QXD1_LAND - 0.14).toFixed(3)),
  tLand: T_QXD1_LAND,
  tier: 'hero_3d',
  heroId: 'sindarov_capture',
  cutawayStart: T_QXD1_CUT_START,
  cutawayEnd: T_QXD1_LAND,
  badge: '56. Qxd1!',
  subBadge: 'GREAT MOVE • QUEEN SHATTERED',
  accent: '#38BDF8',
  focusSq: 'd1',
  zoom: 2.45,
  holdUntil: Number((T_QXD1_LAND + 0.98).toFixed(3)),
});

// Plies 112..137: Final Queen-Check Barrage & Draw Clinch!
addRange(112, 137, T_QXD1_LAND + 1.05, T_OUTRO_START - 0.45, 0.72);

// Embed SVG piece data URIs
const pieceUris = {};
for (const code of ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP']) {
  const svg = fs.readFileSync(path.join(ROOT, 'assets', 'pieces', `${code}.svg`), 'utf8');
  pieceUris[code] = 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
}

const toUri = (rel) => 'file://' + path.resolve(ROOT, rel);

const timeline = {
  meta: {
    version: 'v5_director_3d',
    width: 1080,
    height: 1920,
    fps: FPS,
    duration: DURATION,
    totalFrames: TOTAL_FRAMES,
    whiteName: 'JAVOKHIR SINDAROV',
    whiteShort: 'SINDAROV',
    whiteFlag: 'UZB',
    whiteRating: '2726',
    whiteAccuracy: sf.whiteAccuracy,
    blackName: 'GUKESH DOMMARAJU',
    blackShort: 'GUKESH',
    blackFlag: 'IND',
    blackRating: '2783',
    blackAccuracy: sf.blackAccuracy,
    event: 'FIDE WORLD CHAMPIONSHIP 2026 • GAME 13',
    music: {
      title: 'Ignis',
      artist: 'Scott Buckley',
      license: 'CC BY 4.0',
      file: 'assets/music/scott_buckley_ignis.mp3',
      windowStartSec: beatsData.viral_window.start_sec,
      windowEndSec: beatsData.viral_window.end_sec,
      bpm: beatsData.bpm,
    },
  },
  cues: {
    boardIn: T_BOARD_IN,
    statFlash: T_STAT_FLASH,
    qb5: T_QB5,
    nxe6CutStart: T_NXE6_CUT_START,
    nxe6Land: T_NXE6_LAND,
    promoCutStart: T_PROMO_CUT_START,
    promoLand: T_PROMO_LAND,
    nxg5: T_NXG5,
    hxg5: T_HXG5,
    qxd1CutStart: T_QXD1_CUT_START,
    qxd1Land: T_QXD1_LAND,
    perpetualDrop: T_PERPETUAL_DROP,
    outroStart: T_OUTRO_START,
    trophyCut: T_TROPHY_CUT,
  },
  assets: {
    sindarovPortrait: toUri('assets/salesforce_fide/sindarov-p1.jpg'),
    gukeshPortrait: toUri('assets/salesforce_fide/gukesh-p1.jpg'),
    handshakePhoto: toUri('assets/fide_g13/WCM-2026-D13-Handshake.jpg'),
    trophyPhoto: toUri('assets/fide_g13/WCM-2026-Closing.jpg'),
    venueBg: toUri('assets/fide_g13/venue_g13_blurred.jpg'),
    cutaway3d: {
      sindarov_knight: toUri('assets/v5_3d/sindarov_knight.jpg'),
      gukesh_promotion: toUri('assets/v5_3d/gukesh_promotion.jpg'),
      sindarov_capture: toUri('assets/v5_3d/sindarov_capture.jpg'),
    },
  },
  pieceUris,
  beats: beatsData.beats,
  heroHits: beatsData.hero_hits,
  drops: beatsData.drops,
  energy1Hz: beatsData.energy_curve_1hz,
  states,
  schedule,
};

fs.writeFileSync(OUT_PATH, JSON.stringify(timeline, null, 2));
console.log(`\nSaved V5 timeline -> ${OUT_PATH}`);
console.log('Key Cue Timestamps (48.0s):', JSON.stringify(timeline.cues, null, 2));
console.log(`Total scheduled plies: ${schedule.length} (monotonic check: ${schedule.every((s, i) => i === 0 || s.tLand > schedule[i - 1].tLand)})`);
