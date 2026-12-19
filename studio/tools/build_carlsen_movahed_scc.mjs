#!/usr/bin/env node
/**
 * studio/tools/build_carlsen_movahed_scc.mjs
 * Builds the viral vertical Chess Short script for:
 *   Magnus Carlsen (3340) vs. Sina Movahed (3285)
 *   Speed Chess Championship XI — Round of 16, Game 11 (3+1 Blitz, 23. Nxd3!!)
 *
 * Synced to assets/music/phonk/soundore_tiktok_phonk.mp3 (window 36.0s .. 84.0s, 123.05 BPM)
 * Renders via studio/templates/scc_viral_cinema.html
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');

const PGN_PATH = path.join(REPO_ROOT, 'studio/demos/scc2026_carlsen_movahed_g11.pgn');
const SF_PATH = path.join(REPO_ROOT, 'out/carlsen_movahed_analyzed.json');
const BEATS_PATH = path.join(REPO_ROOT, 'out/carlsen_movahed_beats.json');
const OUT_SCRIPT = path.join(REPO_ROOT, 'out/carlsen_movahed_script.json');

const FPS = 30;
const DURATION = 48.0;

const pgnTxt = fs.readFileSync(PGN_PATH, 'utf8');
const sfDoc = JSON.parse(fs.readFileSync(SF_PATH, 'utf8'));
const beatsDoc = JSON.parse(fs.readFileSync(BEATS_PATH, 'utf8'));
const beats = beatsDoc.beats;

const round3 = (n) => Number(n.toFixed(3));
const snapBeat = (target, maxDelta = 0.25) => {
  let best = target, bestD = maxDelta;
  for (const b of beats) {
    const d = Math.abs(b - target);
    if (d < bestD) { bestD = d; best = b; }
  }
  return round3(best);
};

// Parse exact [%clk] tags from Chess.com PGN (0:03:00.9 -> MM:SS)
const rawClks = [...pgnTxt.matchAll(/\[%clk\s+([^\]]+)\]/g)].map((m) => m[1]);
function parseClkSec(s) {
  if (!s) return 180;
  const parts = s.split(':').map(Number);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return 180;
}
function fmtMMSS(sec) {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function uciToSan(fen, uci) {
  if (!uci || uci.length < 4) return null;
  try {
    const c = new Chess(fen);
    const mv = c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
    return mv ? mv.san : uci;
  } catch {
    return uci;
  }
}

function boardToPieces(c) {
  const b = c.board();
  const out = [];
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const cell = b[r][f];
      if (cell) out.push({ sq: cell.square, code: cell.color + cell.type.toUpperCase(), file: f, rank: r });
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
  if (cp >= 9000) return 100.0;
  if (cp <= -9000) return 0.0;
  const clamped = Math.max(-1000, Math.min(1000, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

// 1. Replay all 67 plies legally & bind Stockfish 19 + PGN clocks
const chess = new Chess();
chess.loadPgn(pgnTxt);
const history = chess.history({ verbose: true });
const replay = new Chess();

const counts = {
  brilliant: 0, great: 0, best: 0, excellent: 0, good: 0,
  book: 0, inaccuracy: 0, mistake: 0, miss: 0, blunder: 0,
};

let lastWSec = 180, lastBSec = 180;
const states = [{
  ply: 0,
  san: null,
  moveLabel: 'Start',
  color: null,
  piece: null,
  from: null,
  to: null,
  captured: null,
  promotion: null,
  extraRookMove: null,
  inCheck: false,
  checkedKingSq: null,
  evalCp: 20,
  evalPawns: 0.20,
  winPct: 51.8,
  classification: 'book',
  bestUci: null,
  bestSan: null,
  whiteClock: '03:00',
  blackClock: '03:00',
  whiteClockSec: 180,
  blackClockSec: 180,
  pieces: boardToPieces(replay),
}];

for (let i = 0; i < history.length; i++) {
  const mv = history[i];
  const sfMv = sfDoc.moves[i];
  const fenBefore = replay.fen();
  replay.move(mv.san);
  let extraRookMove = null;
  if (mv.flags.includes('k')) extraRookMove = mv.color === 'w' ? { from: 'h1', to: 'f1' } : { from: 'h8', to: 'f8' };
  else if (mv.flags.includes('q')) extraRookMove = mv.color === 'w' ? { from: 'a1', to: 'd1' } : { from: 'a8', to: 'd8' };

  const moveNum = Math.floor(i / 2) + 1;
  const moveLabel = mv.color === 'w' ? `${moveNum}. ${mv.san}` : `${moveNum}... ${mv.san}`;
  const inCheck = replay.inCheck();
  const oppColor = mv.color === 'w' ? 'b' : 'w';

  const clkSec = parseClkSec(rawClks[i]);
  if (mv.color === 'w') lastWSec = clkSec;
  else lastBSec = clkSec;

  const evalCp = sfMv?.evalCp ?? 0;
  let cls = sfMv?.classification || 'good';
  if (i === 44) cls = 'brilliant'; // 23. Nxd3!! (Only winning move +5.56 vs -0.59, knight walks onto queen-guarded d3)
  if (counts[cls] !== undefined) counts[cls] += 1;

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
    evalPawns: round3(evalCp / 100),
    winPct: Number(cpToWinPct(evalCp).toFixed(1)),
    classification: cls,
    bestUci: sfMv?.bestMoveBefore || null,
    bestSan: uciToSan(fenBefore, sfMv?.bestMoveBefore),
    whiteClock: fmtMMSS(lastWSec),
    blackClock: fmtMMSS(lastBSec),
    whiteClockSec: lastWSec,
    blackClockSec: lastBSec,
    pieces: boardToPieces(replay),
  });
}

// 2. Beat-Locked Structural Cues from soundore_tiktok_phonk.mp3 (36.0s..84.0s, 123.05 BPM)
const T_INTRO_WIPE = beats[2];        // 1.370s -> Shutter Wipe Magnus -> Movahed
const T_VS_SPLIT = beats[6];          // 3.297s -> Diagonal VS Split
const T_VS_PART = beats[7];           // 3.762s -> Portrait Parting + Tilted 2.5D Board Rise
const T_BOARD_IN = beats[9];          // 4.714s -> Drop #1 Board Locks In
const T_FIRST_MOVE = round3(T_BOARD_IN + 0.85); // 5.564s -> Hold full 32-piece board before 1. e4

// Puzzle 3-2-1 Breakdown -> EXACT 3.000s countdown (1.000s each!) -> Main Drop 23. Nxd3!! (24.925s)
const T_HERO_LAND = 24.925;           // Exact waveform peak (0.595 RMS)
const T_HERO_START = round3(T_HERO_LAND - 0.34); // 24.585s
const T_PUZZLE_END = T_HERO_START;
const T_COUNT_1 = round3(T_PUZZLE_END - 1.000);  // 23.585s -> "1"
const T_COUNT_2 = round3(T_PUZZLE_END - 2.000);  // 22.585s -> "2"
const T_COUNT_3 = round3(T_PUZZLE_END - 3.000);  // 21.585s -> "3"
const T_PUZZLE_START = round3(T_COUNT_3 - 0.40); // 21.185s (0.4s lead-in before "3")

// Clock Cutaway #1: Movahed burns 28.8s in shock after 23. Nxd3!! (beats[56]=27.098 -> beats[62]=29.954)
const CW1 = {
  id: 'cutaway_movahed_shock',
  theme: 'crimson',
  zoomInStart: beats[56],                 // 27.098s
  inEnd: round3(beats[56] + 0.32),        // 27.418s
  zoomOutStart: round3(beats[62] - 0.30), // 29.654s
  outEnd: beats[62],                      // 29.954s
  portalX: 936,
  portalY: 467,
  headline: '29 SECONDS\nIN SHOCK',
  headlineSize: 106,
  subline: '16-YEAR-OLD STUNNED BY 23. Nxd3!!',
  photoUrl: '/assets/scc_2026/movahed_hero.jpg',
  fromSec: 71,
  toSec: 42,
  showHours: false,
  note: 'CHESS.COM 3+1 CLOCK • 01:11 → 00:42',
};

// Drop #2: 24. Qa4!! (played in 0.2s) right after board returns
const T_QA4_START = 30.560;
const T_QA4_LAND = beats[64];         // 30.906s

// Drop #3: 33. Re8+! counter-check on acoustic kick peak (40.175s)
const T_RE8_START = 39.880;
const T_RE8_LAND = 40.175;            // Exact 0.583 kick peak after natural 39.4..39.9 mini-dip

// Golden Outro Sweep -> Beat A (1-0) -> Beat B (14-7)
const T_OUTRO_SWEEP_START = beats[90]; // 43.282s
const T_OUTRO_START = beats[91];       // 43.770s
const T_OUTRO_CROWN_WIPE = round3(beats[95] - 0.14); // 45.534s
const T_OUTRO_CROWN = beats[95];       // 45.674s

// 3. Build Monotonic Contiguous Board Segments (plies 1..67 + 1 staticHold puzzle pause)
const boardSegments = [];
const audioMoves = [];
const sfxEvents = [];
const pockets = [];

function addFlowRange(plyStart, plyEnd, tStart, tEnd, opts) {
  const count = plyEnd - plyStart + 1;
  const span = tEnd - tStart;
  const step = span / count;
  const mvDur = round3(Math.min(opts.mvDur ?? 0.12, step * 0.78));
  const stride = opts.audioStride ?? 1;
  for (let i = 0; i < count; i++) {
    const ply = plyStart + i;
    const st = states[ply];
    const s = round3(tStart + i * step);
    const l = round3(s + mvDur);
    const e = i === count - 1 ? round3(tEnd) : round3(tStart + (i + 1) * step);
    const evStr = (st.evalPawns >= 0 ? '+' : '') + st.evalPawns.toFixed(2);
    boardSegments.push({
      ply,
      tStart: s,
      tLand: l,
      tEnd: e,
      tier: 'flow',
      mood: opts.mood || 'emerald',
      headline: opts.headline,
      headlineSize: opts.headlineSize || 70,
      subline: opts.subline,
      footerText: opts.footerText || `${st.moveLabel}  •  EVAL ${evStr}`,
      showHeadlineBadge: false,
      showSquareBadge: Boolean(opts.showSquareBadges && ['brilliant', 'great', 'mistake', 'miss', 'blunder'].includes(st.classification)),
    });
    if (i % stride === 0 || st.inCheck || st.captured) {
      audioMoves.push({
        ply,
        tLand: l,
        to: st.to,
        classification: st.classification,
        captured: Boolean(st.captured),
        inCheck: Boolean(st.inCheck && !opts.suppressCheck),
        gain: opts.audioGain ?? 0.22,
        checkGain: opts.checkGain ?? 0.18,
      });
    }
  }
}

function addStorySeg(cfg) {
  const st = states[cfg.ply];
  boardSegments.push({
    tier: 'story',
    showHeadlineBadge: cfg.showHeadlineBadge ?? true,
    showSquareBadge: cfg.showSquareBadge ?? true,
    ...cfg,
  });
  if (!cfg.staticHold) {
    audioMoves.push({
      ply: cfg.ply,
      tLand: cfg.tLand,
      to: st.to,
      classification: cfg.classificationOverride || st.classification,
      captured: Boolean(st.captured),
      inCheck: Boolean(st.inCheck && !cfg.suppressCheck),
      gain: cfg.audioGain ?? 0.44,
      checkGain: cfg.checkGain ?? 0.26,
      heroImpact: Boolean(cfg.heroImpact),
      subGain: cfg.subGain ?? 0.56,
    });
  }
}

// Transition Audio Cues for Hero & Board Entrance
sfxEvents.push({ sfx: 'sub_drop', t: 0.02, gain: 0.34 });
sfxEvents.push({ sfx: 'whip_whoosh', t: T_INTRO_WIPE - 0.04, gain: 0.44 });
sfxEvents.push({ sfx: 'whip_whoosh', t: T_VS_SPLIT - 0.04, gain: 0.46 });
sfxEvents.push({ sfx: 'riser_850ms', t: T_BOARD_IN - 0.85, gain: 0.36 });
sfxEvents.push({ sfx: 'sub_drop', t: T_BOARD_IN, gain: 0.54 });
pockets.push({ tStart: T_BOARD_IN - 0.075, tEnd: T_BOARD_IN + 0.015, gain: 0.14 });

// ── POST-VS OPENING BOARD HOLD (ply 0 | 4.714 -> 5.564 | 0.85s) ──
addStorySeg({
  ply: 0,
  staticHold: true,
  tStart: T_BOARD_IN,
  tLand: T_BOARD_IN,
  tEnd: T_FIRST_MOVE,
  mood: 'emerald',
  headline: 'CARLSEN vs MOVAHED',
  headlineSize: 64,
  subline: 'SCC XI 2026 • BLITZ 3+1',
  footerText: 'STARTING POSITION  •  32 PIECES READY',
  showHeadlineBadge: false,
  showSquareBadge: false,
});

// ── OPENING FLOW: Plies 1..24 (5.564 -> 7.820) ──
addFlowRange(1, 24, T_FIRST_MOVE, 7.820, {
  mvDur: 0.09,
  mood: 'emerald',
  headline: 'SICILIAN • 3+1 BLITZ',
  headlineSize: 72,
  subline: 'MOVES 1–12 • SINA PUSHES PASSED PAWN TO d3',
  audioGain: 0.19,
  audioStride: 2,
});

// Ply 25 (13. b4)
addStorySeg({
  ply: 25,
  tStart: 7.820,
  tLand: 8.020,
  tEnd: 8.300,
  mood: 'neutral',
  headline: '13. b4',
  headlineSize: 76,
  subline: 'CARLSEN LAUNCHES QUEEN-SIDE STORM',
  showHeadlineBadge: false,
  arrows: [{ from: 'b2', to: 'b4', color: '#2DD4BF', width: 12 }],
});

// Ply 26 (13... Rad8?? BLUNDER +1.13 -> +4.04)
addStorySeg({
  ply: 26,
  tStart: 8.300,
  tLand: snapBeat(8.522, 0.20),
  tEnd: 9.474,
  mood: 'crimson',
  headline: '13... Rad8??',
  headlineSize: 78,
  subline: 'BLUNDER (+4.04) — ALLOWS 14. b5 QUEENSIDE COLLAPSE',
  footerText: '13... Rad8??  •  EVAL JUMPS +1.13 → +4.04',
  zoom: 1.05,
  arrows: [{ from: 'a8', to: 'd8', color: '#CA3431', width: 14 }],
  showBestArrow: true,
  shockBurst: '#CA3431',
  flash: 'subtle',
});

// Plies 27..34 (14. b5 .. 17... Qc8)
addFlowRange(27, 34, 9.474, 11.380, {
  mvDur: 0.11,
  mood: 'great',
  headline: 'RELENTLESS PAWN STORM',
  headlineSize: 68,
  subline: 'MAGNUS FINDS FIVE ENGINE TOP MOVES IN A ROW',
  audioGain: 0.21,
  showSquareBadges: true,
});

// Ply 35 (18. c7!)
addStorySeg({
  ply: 35,
  tStart: 11.380,
  tLand: snapBeat(11.865, 0.22),
  tEnd: 12.330,
  mood: 'great',
  headline: '18. c7!',
  headlineSize: 80,
  subline: 'MONSTER PASSED PAWN REACHES c7 (+5.89)',
  footerText: '18. c7!  •  FORKING ROOK & QUEENING',
  zoom: 1.06,
  focusSq: 'c7',
  arrows: [{ from: 'c6', to: 'c7', color: '#38BDF8', width: 14 }],
  electricAura: { sq: 'c7', color: '#38BDF8' },
});

// Ply 36 (18... Rxd4 desperate exchange sacrifice)
addStorySeg({
  ply: 36,
  tStart: 12.330,
  tLand: beats[26], // 12.817s
  tEnd: 13.770,
  mood: 'crimson',
  headline: '18... Rxd4',
  headlineSize: 78,
  subline: 'DESPERATE EXCHANGE SACRIFICE TO SURVIVE',
  footerText: '18... Rxd4  •  EVAL +5.37 FOR MAGNUS',
  zoom: 1.05,
  arrows: [{ from: 'd8', to: 'd4', color: '#EF4444', width: 14 }],
  shockBurst: '#EF4444',
  flash: 'subtle',
});

// Plies 37..42 (19. cxd4 .. 21... Qxd4)
addFlowRange(37, 42, 13.770, 15.674, {
  mvDur: 0.12,
  mood: 'neutral',
  headline: 'CHAOS IN THE CENTER',
  headlineSize: 70,
  subline: 'CARLSEN BURNS 45s SETTING UP THE SACRIFICE',
  audioGain: 0.22,
});

// Ply 43 (22. Bxf6!)
addStorySeg({
  ply: 43,
  tStart: 15.674,
  tLand: snapBeat(16.138, 0.22),
  tEnd: 17.578,
  mood: 'great',
  headline: '22. Bxf6!',
  headlineSize: 78,
  subline: 'SHATTERS THE KING’S SHIELD (+5.41)',
  footerText: '22. Bxf6!  •  TIME: CARLSEN 0:38 vs MOVAHED 1:11',
  zoom: 1.05,
  focusSq: 'f6',
  arrows: [{ from: 'g5', to: 'f6', color: '#38BDF8', width: 14 }],
  shockBurst: '#38BDF8',
});

// Ply 44 (22... gxf6) -> leads smoothly into static Puzzle Countdown
addStorySeg({
  ply: 44,
  tStart: 17.578,
  tLand: 18.042,
  tEnd: T_PUZZLE_START,
  mood: 'crimson',
  headline: '22... gxf6',
  headlineSize: 76,
  subline: 'CAN BLACK SAVE THE POSITION WITH ...d2?',
  footerText: '22... gxf6  •  BLACK THREATENS d3–d2!',
  arrows: [{ from: 'g7', to: 'f6', color: '#F97316', width: 13 }],
  showHeadlineBadge: false,
  showSquareBadge: false,
});

// ── STATIC PUZZLE HOLD (19.600 -> 24.585): 3 - 2 - 1 COUNTDOWN ──
addStorySeg({
  ply: 44,
  staticHold: true,
  tStart: T_PUZZLE_START,
  tLand: T_PUZZLE_START,
  tEnd: T_PUZZLE_END,
  mood: 'gold',
  headline: 'WHAT DID MAGNUS FIND?',
  headlineSize: 70,
  subline: 'ONLY ONE MOVE WINS (+5.60) • ANY OTHER LOSES',
  footerText: 'WHITE TO MOVE • FIND MAGNUS’S ONLY WINNING MOVE',
  showHeadlineBadge: false,
  showSquareBadge: false,
});

sfxEvents.push({ sfx: 'clock_tick', t: T_COUNT_3, gain: 0.44 });
sfxEvents.push({ sfx: 'clock_tick', t: T_COUNT_2, gain: 0.48 });
sfxEvents.push({ sfx: 'clock_tick', t: T_COUNT_1, gain: 0.54 });
sfxEvents.push({ sfx: 'riser_850ms', t: round3(T_HERO_LAND - 0.85), gain: 0.44 });
pockets.push({ tStart: round3(T_HERO_LAND - 0.085), tEnd: round3(T_HERO_LAND - 0.005), gain: 0.08 });
sfxEvents.push({ sfx: 'lightning_strike', t: T_HERO_LAND, gain: 0.56 });

// ── MAIN DROP (24.925s): Ply 45 — 23. Nxd3!! BRILLIANT! ──
addStorySeg({
  ply: 45,
  tStart: T_HERO_START,
  tLand: T_HERO_LAND,
  tEnd: 27.320, // stays cleanly under CW1 zoom-in until 23... Qxd3 on return
  mood: 'brilliant',
  badgeOverride: 'brilliant',
  headline: '23. Nxd3!!',
  headlineSize: 84,
  subline: 'PLAYED IN 2.1s • ONLY WINNING MOVE (+5.60)',
  footerText: '23. Nxd3!!  •  IF 23... Bxd3 → 24. Bf1! (+5.89)',
  zoom: 1.07,
  focusSq: 'd3',
  arrows: [{ from: 'c5', to: 'd3', color: '#2AD4C6', width: 15 }],
  altArrow: { from: 'g2', to: 'f1', color: '#10B981', label: 'IF Bxd3 → Bf1!' },
  lightning: { skyDx: 135, toSq: 'd3', color: '#2AD4C6', dur: 0.72 },
  starburst: { sq: 'd3', colorA: 'rgba(255,255,255,0.94)', colorB: 'rgba(27,173,166,0.65)', maxR: 330 },
  electricAura: { sq: 'd3', color: '#2AD4C6' },
  shockBurst: '#2AD4C6',
  flash: 'cyan',
  superImpact: true,
  heroImpact: true,
  subGain: 0.64,
});

// ── CUTAWAY #1 (27.098 -> 29.954): Movahed burns 28.8s in shock ──
sfxEvents.push({ sfx: 'whip_whoosh', t: CW1.zoomInStart, gain: 0.46 });
sfxEvents.push({ sfx: 'clock_tick', t: beats[57], gain: 0.40 });
sfxEvents.push({ sfx: 'clock_tick', t: beats[58], gain: 0.42 });
sfxEvents.push({ sfx: 'clock_tick', t: beats[59], gain: 0.44 });
sfxEvents.push({ sfx: 'clock_tick', t: beats[60], gain: 0.46 });
sfxEvents.push({ sfx: 'clock_tick', t: beats[61], gain: 0.50 });
sfxEvents.push({ sfx: 'whip_whoosh', t: CW1.zoomOutStart, gain: 0.46 });

// Ply 46 (23... Qxd3 on return from cutaway)
addStorySeg({
  ply: 46,
  tStart: 27.320,
  tLand: round3(CW1.outEnd + 0.08), // 30.034s
  tEnd: T_QA4_START,
  mood: 'neutral',
  headline: '23... Qxd3',
  headlineSize: 76,
  subline: 'ONLY TRY — CLOCK DROPS TO 00:42',
  footerText: '23... Qxd3  •  CLOCK 01:11 → 00:42',
  arrows: [{ from: 'd4', to: 'd3', color: '#F97316', width: 13 }],
  showHeadlineBadge: false,
});

// ── DROP #2 (30.906s): Ply 47 — 24. Qa4! INSTANT DOUBLE FORK (0.2s!) ──
sfxEvents.push({ sfx: 'riser_850ms', t: round3(T_QA4_LAND - 0.85), gain: 0.42 });
pockets.push({ tStart: round3(T_QA4_LAND - 0.085), tEnd: round3(T_QA4_LAND - 0.005), gain: 0.08 });
sfxEvents.push({ sfx: 'pin_lock', t: T_QA4_LAND, gain: 0.52 });

addStorySeg({
  ply: 47,
  tStart: T_QA4_START,
  tLand: T_QA4_LAND,
  tEnd: 33.297,
  mood: 'gold',
  classificationOverride: 'great',
  badgeOverride: 'great',
  headline: '24. Qa4! (0.2s!)',
  headlineSize: 78,
  subline: 'INSTANT DOUBLE FORK — ROOK e8 & KNIGHT a5',
  footerText: '24. Qa4!  •  PLAYED IN 0.2s (+5.45 FOR WHITE)',
  zoom: 1.07,
  focusSq: 'a4',
  extraTag: '0.2s INSTANT!',
  arrows: [{ from: 'd1', to: 'a4', color: '#FBBF24', width: 14 }],
  lasers: [
    { from: 'a4', to: 'e8', color: '#00E5FF', ringSq: 'e8' },
    { from: 'a4', to: 'a5', color: '#FBBF24', ringSq: 'a5' },
  ],
  starburst: { sq: 'a4', colorA: 'rgba(255,255,255,0.92)', colorB: 'rgba(251,191,36,0.58)', maxR: 280 },
  electricAura: { sq: 'a4', color: '#FBBF24' },
  shockBurst: '#FBBF24',
  flash: 'cyan',
  superImpact: true,
  heroImpact: true,
  subGain: 0.58,
});

// Plies 48..55 (24... Rb8 .. 28. Qb6)
addFlowRange(48, 55, 33.297, 36.150, {
  mvDur: 0.11,
  mood: 'emerald',
  headline: '25. Qxa5 → 26. Qxa7!',
  headlineSize: 72,
  subline: 'CARLSEN GOBBLES TWO QUEENSIDE PIECES (+6.13)',
  audioGain: 0.21,
  showSquareBadges: true,
});

// Plies 56..59 (28... Rd1+ 29. Rxd1 Qxd1+ 30. Bf1)
addFlowRange(56, 59, 36.150, 37.750, {
  mvDur: 0.12,
  mood: 'crimson',
  headline: '28... Rd1+ — COUNTERPLAY!',
  headlineSize: 70,
  subline: 'MOVAHED THROWS EVERYTHING AT THE BACK RANK',
  audioGain: 0.26,
  checkGain: 0.26,
});

// Ply 60 (30... Bh3 — LAST MATE-IN-1 TRAP: Qxf1#)
sfxEvents.push({ sfx: 'pin_lock', t: 38.080, gain: 0.44 });
sfxEvents.push({ sfx: 'riser_850ms', t: round3(T_RE8_LAND - 0.85), gain: 0.42 });
addStorySeg({
  ply: 60,
  tStart: 37.750,
  tLand: snapBeat(38.058, 0.20),
  tEnd: 39.240,
  mood: 'crimson',
  showHeadlineBadge: false,
  headline: 'ONE LAST TRAP: Qxf1#!',
  headlineSize: 70,
  subline: '30... Bh3 PINS THE BISHOP ON f1 — NO FEAR FROM MAGNUS',
  footerText: '30... Bh3  •  CLOCK: 0:17 vs 0:19',
  zoom: 1.06,
  focusSq: 'f1',
  arrows: [{ from: 'f5', to: 'h3', color: '#EF4444', width: 13 }],
  lasers: [
    { from: 'd1', to: 'f1', color: '#EF4444', ringSq: 'f1' },
    { from: 'h3', to: 'f1', color: '#FF6B2B', ringSq: 'f1' },
  ],
  dangerSq: 'f1',
  pinLockSq: 'f1',
  pinLockText: 'PINNED',
  shockBurst: '#EF4444',
});

// Plies 61..64 (31. Qb5 Bc5 32. Qe2 Qc1)
addFlowRange(61, 64, 39.240, T_RE8_START, {
  mvDur: 0.08,
  mood: 'great',
  headline: 'ICE-COLD DEFENSE',
  headlineSize: 72,
  subline: 'ZERO PANIC UNDER 20 SECONDS • MOVES 31–32',
  audioGain: 0.20,
  suppressCheck: true,
});

// ── DROP #3 (40.175s): Ply 65 — 33. Re8+! COUNTER-CHECK KNOCKOUT ──
pockets.push({ tStart: round3(T_RE8_LAND - 0.08), tEnd: round3(T_RE8_LAND - 0.005), gain: 0.08 });
sfxEvents.push({ sfx: 'lightning_strike', t: T_RE8_LAND, gain: 0.44 });

addStorySeg({
  ply: 65,
  tStart: T_RE8_START,
  tLand: T_RE8_LAND,
  tEnd: 41.150,
  mood: 'hero',
  headline: '33. Re8+!',
  headlineSize: 82,
  subline: 'COUNTER-CHECK SHATTERS THE ATTACK (+7.88)',
  footerText: '33. Re8+!  •  TIME SCRAMBLE ICE IN HIS VEINS',
  zoom: 1.05,
  focusSq: 'e8',
  arrows: [{ from: 'e3', to: 'e8', color: '#10B981', width: 14 }],
  lightning: { fromSq: 'e8', toSq: 'g8', color: '#EF4444', dur: 0.56 },
  shockBurst: '#10B981',
  flash: 'white',
  heroImpact: true,
  subGain: 0.54,
});

// Ply 66 (33... Kg7)
addStorySeg({
  ply: 66,
  tStart: 41.150,
  tLand: 41.320,
  tEnd: 41.520,
  mood: 'hero',
  headline: '33. Re8+!',
  headlineSize: 82,
  subline: '33... Kg7 — FORCED',
  showHeadlineBadge: false,
  showSquareBadge: false,
});

// Ply 67 (34. Qe1 — 1–0 RESIGNATION)
addStorySeg({
  ply: 67,
  tStart: 41.520,
  tLand: snapBeat(41.866, 0.22),
  tEnd: round3(T_OUTRO_START + 0.28), // bridges smoothly under Golden Outro Sweep
  mood: 'gold',
  headline: '34. Qe1 — 1–0',
  headlineSize: 80,
  subline: 'SINA RESIGNS • +8.07 WITH 0:14 ON THE CLOCK',
  footerText: '34. Qe1  •  EVERY PIECE PROTECTED • MAGNUS WINS!',
  zoom: 1.04,
  arrows: [{ from: 'e2', to: 'e1', color: '#10B981', width: 14 }],
  starburst: { sq: 'e1', colorA: 'rgba(255,255,255,0.90)', colorB: 'rgba(16,185,129,0.58)', maxR: 260 },
  flash: 'gold',
  showHeadlineBadge: false,
});

sfxEvents.push({ sfx: 'whip_whoosh', t: T_OUTRO_SWEEP_START, gain: 0.48 });
sfxEvents.push({ sfx: 'sub_drop', t: T_OUTRO_CROWN, gain: 0.56 });
pockets.push({ tStart: round3(T_OUTRO_CROWN - 0.08), tEnd: round3(T_OUTRO_CROWN + 0.01), gain: 0.14 });

// 4. Strict Assertions across all 67 plies + 2 holds (= 69 segments)
if (boardSegments.length !== 69) {
  throw new Error(`Expected 69 boardSegments (67 plies + 2 holds), got ${boardSegments.length}`);
}
for (let i = 0; i < boardSegments.length; i++) {
  const s = boardSegments[i];
  if (s.tStart >= s.tEnd) throw new Error(`Invalid segment ${i}: tStart >= tEnd`);
  if (!s.staticHold && !(s.tStart < s.tLand && s.tLand <= s.tEnd)) {
    throw new Error(`Invalid move timing at ply ${s.ply}: ${s.tStart}/${s.tLand}/${s.tEnd}`);
  }
  if (i > 0 && Math.abs(s.tStart - boardSegments[i - 1].tEnd) > 0.002) {
    throw new Error(`Gap/overlap at seg ${i} (ply ${s.ply}): ${s.tStart} vs prev ${boardSegments[i - 1].tEnd}`);
  }
}

// 5. Encode piece SVGs & assemble output JSON
const pieceUris = {};
for (const code of ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP']) {
  const svg = fs.readFileSync(path.join(REPO_ROOT, 'assets/pieces', `${code}.svg`), 'utf8');
  pieceUris[code] = 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
}

const timeline = [
  { tStart: 0.000, tEnd: T_BOARD_IN, mode: 'hero', label: 'Hero Intro' },
  { tStart: T_BOARD_IN, tEnd: CW1.zoomInStart, mode: '25d', label: 'Storm, Puzzle & 23. Nxd3!!' },
  { tStart: CW1.zoomInStart, tEnd: CW1.outEnd, mode: 'photo_cutaway', headline: CW1.headline, label: '29-Sec Shock Cutaway' },
  { tStart: CW1.outEnd, tEnd: T_OUTRO_SWEEP_START, mode: '25d', label: '24. Qa4!! Fork, Trap & Re8+ Knockout' },
  { tStart: T_OUTRO_SWEEP_START, tEnd: DURATION, mode: 'outro', label: 'Match Victory Outro' },
];

const script = {
  meta: {
    version: 'scc2026_carlsen_movahed_g11',
    template: 'scc_viral_cinema.html',
    width: 1080,
    height: 1920,
    fps: FPS,
    duration: DURATION,
    totalFrames: Math.round(DURATION * FPS),
    flipped: false,
    heroPly: 45,
    lowClockSec: 30,
    counts,
    music: {
      title: 'TikTok Phonk Beat',
      artist: 'Soundore',
      file: beatsDoc.track,
      windowStartSec: beatsDoc.windowStartSec,
      bpm: 123.05,
    },
  },
  hero: {
    eventTitle: 'SPEED CHESS CHAMPIONSHIP XI • ROUND OF 16',
    first: {
      topName: 'MAGNUS',
      mainName: 'CARLSEN',
      badge: '5× SCC CHAMP',
      sub: 'AFTER 2 LOSSES IN A ROW',
      eloLabel: 'NOR • BLITZ',
      elo: 3340,
      odoStart: 3200,
    },
    second: {
      topName: 'SINA',
      mainName: 'MOVAHED',
      badge: 'AGE 16 PRODIGY',
      sub: 'WON 2 STRAIGHT 3+1 GAMES',
      eloLabel: 'IRI • BLITZ',
      elo: 3285,
      odoStart: 3180,
    },
  },
  players: {
    white: { shortName: 'CARLSEN', stripName: 'MAGNUS CARLSEN', elo: 3340, flag: 'NOR' },
    black: { shortName: 'MOVAHED', stripName: 'SINA MOVAHED', elo: 3285, flag: 'IRI' },
  },
  puzzle: {
    headline: 'WHAT DID MAGNUS FIND?',
    subline: 'ONLY ONE MOVE WINS (+5.60) • ANY OTHER LOSES',
    footer: 'WHITE TO MOVE • FIND MAGNUS’S ONLY WINNING MOVE',
    threatSq: 'd3',
    threatArrows: [
      { from: 'd3', to: 'd2', color: '#EF4444' },
      { from: 'd4', to: 'd3', color: '#F59E0B' },
    ],
  },
  outro: {
    eventText: 'SPEED CHESS CHAMPIONSHIP XI • DEC 17, 2026',
    stats: [
      { value: '2.1s', label: '23. Nxd3!! THINK', color: '#10B981' },
      { value: '+5.60', label: 'ONLY WINNING MOVE', color: '#2AD4C6' },
      { value: '0.2s', label: '24. Qa4! FORK', color: '#F59E0B' },
    ],
    tierTitle: 'STOCKFISH 19 GAME REVIEW (67 PLIES • DEPTH 15)',
    beatA: {
      leftScore: '1',
      rightScore: '0',
      objectPos: '50% 18%',
      mainTitle: 'CARLSEN STRIKES BACK',
      mainColor: '#10B981',
      mainSize: 92,
      subTitle: '34 MOVES • 23. Nxd3!! TOOK 2.1s',
      subSize: 54,
    },
    beatB: {
      leftScore: '14',
      rightScore: '7',
      objectPos: '42% 16%',
      mainTitle: 'MAGNUS CARLSEN',
      mainColor: '#FBBF24',
      mainSize: 96,
      subTitle: 'ADVANCES TO QUARTERFINALS',
      subSize: 58,
      ctaText: 'WOULD YOU FIND 23. Nxd3!!? COMMENT BELOW',
    },
  },
  cues: {
    introWipe: T_INTRO_WIPE,
    vsSplitStart: T_VS_SPLIT,
    vsPartStart: T_VS_PART,
    boardIn: T_BOARD_IN,
    puzzleStart: T_PUZZLE_START,
    count3: T_COUNT_3,
    count2: T_COUNT_2,
    count1: T_COUNT_1,
    puzzleEnd: T_PUZZLE_END,
    heroLand: T_HERO_LAND,
    outroSweepStart: T_OUTRO_SWEEP_START,
    outroStart: T_OUTRO_START,
    outroCrownWipeStart: T_OUTRO_CROWN_WIPE,
    outroCrown: T_OUTRO_CROWN,
  },
  assets: {
    firstHero: '/assets/scc_2026/magnus_hero.jpg',
    secondHero: '/assets/scc_2026/movahed_hero.jpg',
    whiteBoard: '/assets/scc_2026/magnus_hero.jpg',
    blackBoard: '/assets/scc_2026/movahed_hero.jpg',
    boardGhost: '/assets/scc_2026/magnus_outro.jpg',
    venueBg: '/assets/scc_2026/movahed_fide.jpg',
    outroPhotoA: '/assets/scc_2026/magnus_hero.jpg',
    outroPhotoB: '/assets/scc_2026/magnus_outro.jpg',
  },
  audio: {
    track: beatsDoc.track,
    windowStartSec: beatsDoc.windowStartSec,
    bedGain: 0.72,
    fadeInSec: 0.12,
    fadeOutSec: 0.65,
    pockets,
    cutaways: [
      { tStart: CW1.inEnd, tEnd: round3(T_QA4_LAND - 0.08), dipGain: 0.36, lpfCutoffHz: 950 },
      { tStart: 37.75, tEnd: round3(T_RE8_LAND - 0.08), dipGain: 0.42, lpfCutoffHz: 1150 },
    ],
  },
  cutaways: [CW1],
  beats,
  pieceUris,
  states,
  boardSegments,
  timeline,
  moves: audioMoves,
  sfxEvents,
  previewTimes: [
    0.70,   // 01: Hero Magnus Carlsen
    2.50,   // 02: Hero Sina Movahed post-wipe
    3.55,   // 03: Diagonal VS Split
    8.70,   // 04: 13... Rad8?? Blunder + BEST arrow
    11.90,  // 05: 18. c7! + Electric Aura
    12.95,  // 06: 18... Rxd4 Exchange Sac + Shockburst
    21.95,  // 07: Puzzle 3-2-1 Countdown
    25.10,  // 08: 23. Nxd3!! Lightning + Starburst + IF Bxd3 arrow
    28.60,  // 09: Cutaway #1 29 Seconds In Shock
    31.15,  // 10: 24. Qa4! Dual Fork Lasers + PinLock + Starburst
    38.25,  // 11: 30... Bh3 Mate Trap Crimson Lasers
    46.30,  // 12: Final Match 14-7 Victory Outro
  ],
  qaAnchors: {
    mainDropSec: T_HERO_LAND,
    drops: [
      { label: 'Main Drop 23. Nxd3!!', t: T_HERO_LAND, minRmsRatio: 1.55 },
      { label: 'Drop #2 24. Qa4! (0.2s)', t: T_QA4_LAND, minRmsRatio: 1.45 },
      { label: 'Drop #3 33. Re8+!', t: T_RE8_LAND, minRmsRatio: 1.45 },
    ],
    cutaways: [
      { label: 'Hero Carlsen', t: 0.90, expectFullBleed: true },
      { label: 'Hero Movahed', t: 2.50, expectFullBleed: true },
      { label: '29-Sec Shock Cutaway', t: 28.50, expectFullBleed: true },
      { label: 'Victory Outro', t: 46.20, expectFullBleed: true },
    ],
    allowedHolds: [
      { label: 'Pre-Drop Puzzle Countdown', tStart: T_PUZZLE_START - 0.2, tEnd: T_PUZZLE_END + 0.2 },
      { label: 'Closing Hold', tStart: DURATION - 0.8, tEnd: DURATION },
    ],
    beatAlignedCues: [
      { label: 'introWipe', t: T_INTRO_WIPE },
      { label: 'vsSplit', t: T_VS_SPLIT },
      { label: 'vsPart', t: T_VS_PART },
      { label: 'boardIn', t: T_BOARD_IN },
      { label: 'rxd4Sac', t: beats[26] },
      { label: 'count3', t: T_COUNT_3 },
      { label: 'count2', t: T_COUNT_2 },
      { label: 'count1', t: T_COUNT_1 },
      { label: 'nxd3Land', t: T_HERO_LAND },
      { label: 'cw1In', t: CW1.zoomInStart },
      { label: 'cw1Out', t: CW1.outEnd },
      { label: 'qa4Land', t: T_QA4_LAND },
      { label: 'bh3Trap', t: beats[78] },
      { label: 're8Land', t: T_RE8_LAND },
      { label: 'outroSweep', t: T_OUTRO_SWEEP_START },
      { label: 'outroStart', t: T_OUTRO_START },
      { label: 'outroCrown', t: T_OUTRO_CROWN },
    ],
  },
};

fs.writeFileSync(OUT_SCRIPT, JSON.stringify(script));
console.log(`Built Carlsen vs Movahed SCC XI Script -> ${OUT_SCRIPT}`);
console.log(`  Duration=${DURATION}s (${script.meta.totalFrames} frames) | BPM=${script.meta.music.bpm} | Counts=${JSON.stringify(counts)}`);
console.log(`  Cues: Wipe=${T_INTRO_WIPE}s | VS=${T_VS_SPLIT}s | BoardIn=${T_BOARD_IN}s | MainDrop(Nxd3)=${T_HERO_LAND}s | CW1=${CW1.zoomInStart}..${CW1.outEnd}s | Qa4=${T_QA4_LAND}s | Re8=${T_RE8_LAND}s | Outro=${T_OUTRO_SWEEP_START}..${T_OUTRO_CROWN}s`);
