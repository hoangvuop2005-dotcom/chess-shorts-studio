#!/usr/bin/env node
/**
 * studio/tools/build_caruana_sindarov_scc.mjs
 * Builds the Drive-grade viral vertical Chess Short script for:
 *   Javokhir Sindarov (3239) vs. Fabiano Caruana (3210)
 *   Speed Chess Championship XI — Round of 16, Game 9 (3+1 Blitz, Dec 16, 2026)
 *   Two genuine Stockfish 19 Brilliant Queen Sacrifices: 31... R4xe5!! & 33... Qe1+!!
 *
 * Synced to assets/music/phonk/favela_bass_48s_scc.wav (130.814 BPM, Breakdown -> Drop 2)
 * Renders via studio/templates/viral_phonk_cinema.html (flipped: true, Black perspective)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');

const PGN_PATH = path.join(REPO_ROOT, 'studio/demos/scc2026_caruana_sindarov_g9.pgn');
const SF_PATH = path.join(REPO_ROOT, 'out/caruana_sindarov_analyzed.json');
const BEATS_PATH = path.join(REPO_ROOT, 'out/sindarov_caruana_beats.json');
const OUT_SCRIPT = path.join(REPO_ROOT, 'out/caruana_sindarov_script.json');

const FPS = 30;
const DURATION = 48.0;

const pgnTxt = fs.readFileSync(PGN_PATH, 'utf8');
const sfDoc = JSON.parse(fs.readFileSync(SF_PATH, 'utf8'));
const beatsDoc = JSON.parse(fs.readFileSync(BEATS_PATH, 'utf8'));
const beats = beatsDoc.beats;

const round3 = (n) => Number(n.toFixed(3));
const snapBeat = (target, maxDelta = 0.25) => {
  let best = target;
  let bestD = maxDelta;
  for (const b of beats) {
    const d = Math.abs(b - target);
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return round3(best);
};

// Parse exact [%clk] tags from Chess.com PGN (0:03:00.7 -> MM:SS)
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

// 1. Replay all 66 plies legally & bind Stockfish 19 + exact PGN clocks
const chess = new Chess();
chess.loadPgn(pgnTxt);
const history = chess.history({ verbose: true });
const replay = new Chess();

const counts = {
  brilliant: 0, great: 0, best: 0, excellent: 0, good: 0,
  book: 0, inaccuracy: 0, mistake: 0, miss: 0, blunder: 0,
};

let lastWSec = 180;
let lastBSec = 180;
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
  const cls = sfMv?.classification || 'good';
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

// 2. Beat-Locked Structural Cues from favela_bass_48s_scc.wav (130.814 BPM)
const T_INTRO_WIPE = round3(beats[3]);                            // 1.387s -> Shutter Wipe Sindarov -> Caruana
const T_VS_SPLIT = round3(beats[6]);                              // 2.763s -> Diagonal VS Split
const T_VS_PART = round3(beats[7]);                               // 3.232s -> Parting + Tilted 2.5D Board Rise
const T_BOARD_IN = round3(beats[8]);                              // 3.691s -> Drop #0 (right on outDrop1Sec 3.553s)
const T_FIRST_MOVE = round3(T_BOARD_IN + 0.85);                   // 4.541s -> Hold full 32-piece board before 1. e4

// Drop #1 (31... R4xe5!!) & Panic Cutaway
const T_DROP1_START = 18.348;
const T_DROP1_LAND = round3(beats[40]);                           // 18.688s -> 31... R4xe5!! (0.9s!)

const CW1 = {
  id: 'cutaway_caruana_panic',
  theme: 'crimson',
  zoomInStart: round3(beats[48]),                                 // 22.379s
  inEnd: round3(beats[48] + 0.32),                                // 22.699s
  zoomOutStart: round3(beats[55] - 0.30),                         // 25.311s
  outEnd: round3(beats[55]),                                      // 25.611s
  portalX: 936,                                                   // TOP-RIGHT white clock (#b-clock) when flipped: true
  portalY: 467,
  headline: 'CARUANA\nIN PANIC',
  headlineSize: 106,
  subline: 'BURNS 4.6s WITH ONLY 8 SECONDS LEFT',
  photoUrl: '/assets/scc_2026/caruana_cinema.jpg',
  watermarkWord: 'CARUANA',
  fromSec: 8,
  toSec: 4,
  showHours: false,
  note: 'CHESS.COM 3+1 CLOCK • 00:08 → 00:04',
};

// Phonk Breakdown -> EXACT 3.000s 3-2-1 Countdown (1.000s each!) -> Main Drop #2 (33... Qe1+!! on 33.510s)
const T_BREAK_START = round3(beatsDoc.anchors.outBreakStartSec);  // 26.051s
const T_HERO_LAND = round3(beatsDoc.anchors.outDrop2Sec);         // 33.510s -> Exact Main Drop peak!
const T_HERO_START = round3(T_HERO_LAND - 0.34);                  // 33.170s
const T_PUZZLE_END = T_HERO_START;
const T_COUNT_1 = round3(T_PUZZLE_END - 1.000);                   // 32.170s -> "1"
const T_COUNT_2 = round3(T_PUZZLE_END - 2.000);                   // 31.170s -> "2"
const T_COUNT_3 = round3(T_PUZZLE_END - 3.000);                   // 30.170s -> "3"
const T_PUZZLE_START = round3(T_COUNT_3 - 0.35);                  // 29.820s (0.35s lead-in before "3")
const T_BREAK_END = T_HERO_LAND;

// Resignation beat & Golden Outro Sweep
const T_RESIGN_BEAT = round3(beats[85]);                          // 39.189s -> "0-1 • CARUANA RESIGNS"
const T_OUTRO_SWEEP_START = round3(beats[90]);                    // 41.483s
const T_OUTRO_START = round3(beats[91]);                          // 41.952s
const T_OUTRO_CROWN = round3(beats[97]);                          // 44.725s -> 13.5 - 8.5 Quarterfinals
const T_OUTRO_CROWN_WIPE = round3(T_OUTRO_CROWN - 0.14);          // 44.585s

// 3. Build Monotonic Contiguous Board Segments (66 legal plies + 1 puzzle hold + 1 resign hold = 68 segments)
const boardSegments = [];
const audioMoves = [];
const sfxEvents = [];
const pockets = [];

function addFlowRange(plyStart, plyEnd, tStart, tEnd, opts) {
  const count = plyEnd - plyStart + 1;
  const span = tEnd - tStart;
  const step = span / count;
  const mvDur = round3(Math.min(opts.mvDur ?? 0.11, step * 0.78));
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
      headlineSize: opts.headlineSize || 68,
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
        gain: opts.audioGain ?? 0.20,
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
      checkGain: cfg.checkGain ?? 0.28,
      heroImpact: Boolean(cfg.heroImpact),
      subGain: cfg.subGain ?? 0.56,
    });
  }
}

// Transition SFX for Intro & Drop #0 Board Entrance
sfxEvents.push({ sfx: 'sub_drop', t: 0.03, gain: 0.36 });
sfxEvents.push({ sfx: 'whip_whoosh', t: round3(T_INTRO_WIPE - 0.04), gain: 0.46 });
sfxEvents.push({ sfx: 'whip_whoosh', t: round3(T_VS_SPLIT - 0.04), gain: 0.48 });
sfxEvents.push({ sfx: 'riser_850ms', t: round3(T_BOARD_IN - 0.85), gain: 0.38 });
sfxEvents.push({ sfx: 'sub_drop', t: T_BOARD_IN, gain: 0.54 });
pockets.push({ tStart: round3(T_BOARD_IN - 0.075), tEnd: round3(T_BOARD_IN + 0.015), gain: 0.14 });

// ── POST-VS OPENING BOARD HOLD (ply 0 | 3.691 -> 4.541 | 0.85s) ──
addStorySeg({
  ply: 0,
  staticHold: true,
  tStart: T_BOARD_IN,
  tLand: T_BOARD_IN,
  tEnd: T_FIRST_MOVE,
  mood: 'emerald',
  headline: 'CARUANA vs SINDAROV',
  headlineSize: 64,
  subline: 'SCC XI 2026 • BLITZ 3+1',
  footerText: 'STARTING POSITION  •  32 PIECES READY',
  showHeadlineBadge: false,
  showSquareBadge: false,
});

// ── OPENING FLOW: Plies 1..52 (1. e4 .. 26... Bxd5 | 4.541 -> 11.755) ──
addFlowRange(1, 52, T_FIRST_MOVE, 11.755, {
  mvDur: 0.08,
  mood: 'emerald',
  headline: 'RUY LOPEZ • 3+1 BLITZ',
  headlineSize: 70,
  subline: '6 DAYS AFTER GENEVA • SINDAROV STRIKES BACK',
  audioGain: 0.18,
  audioStride: 3,
});

// ── PLY 53 (27. b4?? BLUNDER +0.35 -> -3.30) ──
addStorySeg({
  ply: 53,
  tStart: 11.755,
  tLand: round3(beats[26]), // 12.224s
  tEnd: 12.683,             // beats[27]
  mood: 'crimson',
  headline: '27. b4??',
  headlineSize: 80,
  subline: 'BLUNDER (-3.30) — SINDAROV SEIZES THE INITIATIVE',
  footerText: '27. b4??  •  BOTH CLOCKS DROP BELOW 0:25',
  zoom: 1.05,
  focusSq: 'b4',
  arrows: [{ from: states[53].from, to: states[53].to, color: '#CA3431', width: 14 }],
  showBestArrow: true,
  shatter: { sq: 'b4', color: '#EF4444', rays: 11, maxR: 780, dur: 1.0 },
  shockBurst: '#CA3431',
  glitch: true,
  flash: 'subtle',
});

// ── FLOW: Plies 54..57 (27... cxb4 28. Qxb4 Qxd3 29. Bxe5 | 12.683 -> 13.611) ──
addFlowRange(54, 57, 12.683, 13.611, {
  mvDur: 0.10,
  mood: 'neutral',
  headline: '28... Qxd3!',
  headlineSize: 74,
  subline: 'BLACK’S QUEEN INVADES • ROOKS ENTER THE ATTACK',
  audioGain: 0.22,
});

// ── PLY 58 (29... Rc4! Chasing Caruana's Queen) ──
addStorySeg({
  ply: 58,
  tStart: 13.611,
  tLand: round3(beats[30]), // 14.069s
  tEnd: 14.528,             // beats[31]
  mood: 'great',
  headline: '29... Rc4!',
  headlineSize: 78,
  subline: 'HUNTING THE WHITE QUEEN DOWN TO 12 SECONDS',
  footerText: '29... Rc4!  •  CLOCK: CARUANA 0:12 vs SINDAROV 0:12',
  zoom: 1.05,
  focusSq: 'c4',
  arrows: [{ from: 'c8', to: 'c4', color: '#38BDF8', width: 14 }],
  lasers: [{ from: 'c4', to: 'b4', color: '#F97316', ringSq: 'b4' }],
  shockBurst: '#38BDF8',
});

// ── PLY 59..60 (30. Qd6?! -> 30... Re4! | 14.528 -> 15.456) ──
addFlowRange(59, 60, 14.528, 15.456, {
  mvDur: 0.12,
  mood: 'great',
  headline: '30... Re4!',
  headlineSize: 76,
  subline: 'ALL BLACK PIECES SWARM THE KING',
  audioGain: 0.24,
  showSquareBadges: true,
});

// ── PLY 61 (31. Red1?? BLUNDER -5.45) ──
addStorySeg({
  ply: 61,
  tStart: 15.456,
  tLand: round3(beats[34]), // 15.915s
  tEnd: T_DROP1_START,      // 18.348s
  mood: 'crimson',
  headline: '31. Red1??',
  headlineSize: 80,
  subline: 'BLUNDER (-5.45) — ATTACKS BLACK’S QUEEN ON d3',
  footerText: '31. Red1??  •  WHITE THREATENS Rxd3 • ONLY 0:08 LEFT',
  zoom: 1.06,
  focusSq: 'd3',
  dangerSq: 'd3',
  arrows: [{ from: 'e1', to: 'd1', color: '#CA3431', width: 15 }],
  lasers: [{ from: 'd1', to: 'd3', color: '#EF4444', ringSq: 'd3' }],
  showBestArrow: true,
  shatter: { sq: 'd1', color: '#EF4444', rays: 12, maxR: 860, dur: 1.40 },
  shockBurst: '#CA3431',
  glitch: true,
  flash: 'subtle',
});

// Buildup SFX before Drop #1 (31... R4xe5!!)
sfxEvents.push({ sfx: 'riser_850ms', t: round3(T_DROP1_LAND - 0.85), gain: 0.44 });
pockets.push({ tStart: round3(T_DROP1_LAND - 0.085), tEnd: round3(T_DROP1_LAND - 0.005), gain: 0.08 });
sfxEvents.push({ sfx: 'lightning_strike', t: T_DROP1_LAND, gain: 0.54 });

// ── DROP #1 (18.688s): Ply 62 — 31... R4xe5!! BRILLIANT QUEEN SAC #1 ──
addStorySeg({
  ply: 62,
  tStart: T_DROP1_START,    // 18.348s
  tLand: T_DROP1_LAND,      // 18.688s
  tEnd: 25.550,             // covered cleanly by CW1 from 22.699 -> 25.311, then zooms out briefly before 32. f4
  mood: 'brilliant',
  badgeOverride: 'brilliant',
  headline: '31... R4xe5!!',
  headlineSize: 84,
  subline: 'PLAYED IN 0.9s — IGNORES HANGING QUEEN ON d3!',
  footerText: '31... R4xe5!!  •  IF 32. Rxd3 → Re1+ → Rxe1#',
  extraTag: '0.9s INSTANT!',
  zoom: 1.07,
  focusSq: 'e5',
  dangerSq: 'd3',
  arrows: [{ from: states[62].from, to: states[62].to, color: '#2AD4C6', width: 15 }],
  altArrow: { from: 'd1', to: 'd3', color: '#EF4444', label: 'IF Rxd3 → Re1#' },
  neonBeam: { fromSq: states[62].from, toSq: states[62].to, color: '#2AD4C6', width: 28, dur: 2.1 },
  shatter: { sq: 'e5', color: '#2AD4C6', rays: 14, maxR: 920, dur: 1.75 },
  starburst: { sq: 'e5', colorA: 'rgba(255,255,255,0.95)', colorB: 'rgba(42,212,198,0.68)', maxR: 340 },
  electricAura: { sq: 'd3', color: '#EF4444' },
  lightning: { skyDx: 130, toSq: 'e5', color: '#2AD4C6', dur: 0.72 },
  shockBurst: '#2AD4C6',
  glitch: true,
  beatGlitch: true,
  flash: 'cyan',
  superImpact: true,
  heroImpact: true,
  subGain: 0.64,
});

// ── CUTAWAY #1 SFX (22.379 -> 25.611): Caruana burns 4.6s down to 00:04 ──
sfxEvents.push({ sfx: 'whip_whoosh', t: CW1.zoomInStart, gain: 0.46 });
sfxEvents.push({ sfx: 'clock_tick', t: round3(beats[49]), gain: 0.40 });
sfxEvents.push({ sfx: 'clock_tick', t: round3(beats[50]), gain: 0.42 });
sfxEvents.push({ sfx: 'clock_tick', t: round3(beats[51]), gain: 0.45 });
sfxEvents.push({ sfx: 'clock_tick', t: round3(beats[52]), gain: 0.48 });
sfxEvents.push({ sfx: 'clock_tick', t: round3(beats[53]), gain: 0.50 });
sfxEvents.push({ sfx: 'clock_tick', t: round3(beats[54]), gain: 0.54 });
sfxEvents.push({ sfx: 'whip_whoosh', t: CW1.zoomOutStart, gain: 0.46 });

// ── PLY 63 (32. f4? MISTAKE -#4) landing right on Phonk Breakdown Start (26.051s) ──
addStorySeg({
  ply: 63,
  tStart: 25.550,
  tLand: T_BREAK_START,     // 26.051s
  tEnd: 27.100,
  mood: 'mistake',
  headline: '32. f4?',
  headlineSize: 80,
  subline: 'TIME SCRAMBLE MISTAKE (-#4) — CLOCK DOWN TO 00:04',
  footerText: '32. f4?  •  BLACK HAS FORCED CHECKMATE IN 4',
  arrows: [{ from: 'f2', to: 'f4', color: '#E6912C', width: 14 }],
  showBestArrow: true,
  shockBurst: '#E6912C',
});

// ── PLY 64 (32... Qe3+! CHECK) ──
addStorySeg({
  ply: 64,
  tStart: 27.100,
  tLand: round3(beats[59]), // 27.413s
  tEnd: 28.520,
  mood: 'crimson',
  headline: '32... Qe3+!',
  headlineSize: 82,
  subline: 'CHECK! THE QUEEN ENTERS THE BACK RANK (-#3)',
  footerText: '32... Qe3+!  •  FORCED REPLY 33. Kh1',
  zoom: 1.06,
  focusSq: 'e3',
  arrows: [{ from: 'd3', to: 'e3', color: '#EF4444', width: 14 }],
  lightning: { fromSq: 'e3', toSq: 'g1', color: '#EF4444', dur: 0.62 },
  shatter: { sq: 'e3', color: '#EF4444', rays: 12, maxR: 840, dur: 1.1 },
  shockBurst: '#EF4444',
  flash: 'subtle',
});

// ── PLY 65 (33. Kh1) leading into Puzzle 3-2-1 Breakdown ──
addStorySeg({
  ply: 65,
  tStart: 28.520,
  tLand: round3(beats[62]), // 28.800s
  tEnd: T_PUZZLE_START,     // 29.259s
  mood: 'neutral',
  headline: '33. Kh1',
  headlineSize: 78,
  subline: 'ONLY LEGAL MOVE — CAN YOU FIND MATE IN 2?',
  footerText: '33. Kh1  •  BLACK TO MOVE AND WIN ON THE SPOT',
  arrows: [{ from: 'g1', to: 'h1', color: '#94A3B8', width: 12 }],
  showHeadlineBadge: false,
  showSquareBadge: false,
});

// ── STATIC PUZZLE HOLD (29.259 -> 33.170): 3 - 2 - 1 COUNTDOWN ──
addStorySeg({
  ply: 65,
  staticHold: true,
  tStart: T_PUZZLE_START,
  tLand: T_PUZZLE_START,
  tEnd: T_PUZZLE_END,
  mood: 'gold',
  headline: 'MATE IN 2 — 0.6 SECONDS',
  headlineSize: 70,
  subline: 'JUST 6 DAYS AFTER HIS GENEVA QUEEN SACRIFICE',
  footerText: 'BLACK TO MOVE • FIND SINDAROV’S KNOCKOUT',
  showHeadlineBadge: false,
  showSquareBadge: false,
});

sfxEvents.push({ sfx: 'clock_tick', t: T_COUNT_3, gain: 0.44 });
sfxEvents.push({ sfx: 'clock_tick', t: T_COUNT_2, gain: 0.48 });
sfxEvents.push({ sfx: 'clock_tick', t: T_COUNT_1, gain: 0.54 });
sfxEvents.push({ sfx: 'riser_850ms', t: round3(T_HERO_LAND - 0.85), gain: 0.46 });
pockets.push({ tStart: round3(T_HERO_LAND - 0.085), tEnd: round3(T_HERO_LAND - 0.005), gain: 0.08 });
sfxEvents.push({ sfx: 'lightning_strike', t: T_HERO_LAND, gain: 0.60 });

// ── MAIN DROP #2 (33.510s): Ply 66 — 33... Qe1+!! SECOND BRILLIANT QUEEN SAC ──
addStorySeg({
  ply: 66,
  tStart: T_HERO_START,     // 33.170s
  tLand: T_HERO_LAND,       // 33.510s (exact outDrop2Sec peak!)
  tEnd: T_RESIGN_BEAT,      // 39.189s
  mood: 'gold',
  badgeOverride: 'brilliant',
  headline: '33... Qe1+!!',
  headlineSize: 88,
  subline: '2ND QUEEN SAC IN 6 DAYS! PLAYED IN 0.6s (-#2)',
  footerText: '33... Qe1+!!  •  IF 34. Rxe1 → Rxe1+ → Rxe1#',
  extraTag: '0.6s MATE IN 2!',
  zoom: 1.08,
  focusSq: 'e1',
  arrows: [{ from: 'e3', to: 'e1', color: '#FBBF24', width: 16 }],
  altArrow: { from: 'e5', to: 'e1', color: '#2AD4C6', label: 'IF Rxe1 → Rxe1#' },
  neonBeam: { fromSq: 'e3', toSq: 'e1', color: '#FBBF24', width: 32, dur: 2.4 },
  shatter: { sq: 'e1', color: '#FBBF24', rays: 15, maxR: 980, dur: 1.95 },
  starburst: { sq: 'e1', colorA: 'rgba(255,255,255,0.92)', colorB: 'rgba(251,191,36,0.68)', maxR: 220 },
  electricAura: { sq: 'e1', color: '#FBBF24' },
  lasers: [
    { from: 'd5', to: 'h1', color: '#EF4444', ringSq: 'g2' },
    { from: 'e5', to: 'e1', color: '#2AD4C6', ringSq: 'e1' },
  ],
  pinLockSq: 'g2',
  pinLockText: 'PINNED',
  lightning: { skyDx: -125, toSq: 'e1', color: '#FBBF24', dur: 0.78 },
  shockBurst: '#FBBF24',
  glitch: true,
  beatGlitch: true,
  flash: 'gold',
  superImpact: true,
  heroImpact: true,
  subGain: 0.68,
});

// ── RESIGNATION BEAT HOLD (39.189 -> 42.232): 0-1 CARUANA RESIGNS ──
addStorySeg({
  ply: 66,
  staticHold: true,
  tStart: T_RESIGN_BEAT,
  tLand: T_RESIGN_BEAT,
  tEnd: round3(T_OUTRO_START + 0.28), // bridges cleanly under Golden Outro Sweep
  mood: 'gold',
  badgeOverride: 'brilliant',
  headline: '0–1 • CARUANA RESIGNS',
  headlineSize: 74,
  subline: 'FORCED MATE IN 2 • 34. Rxe1 Rxe1+ 35. Rxe1 Rxe1#',
  footerText: '0–1 RESIGNATION  •  CARUANA 0:05 vs SINDAROV 0:11',
  zoom: 1.05,
  focusSq: 'e1',
  arrows: [{ from: 'e5', to: 'e1', color: '#10B981', width: 15 }],
  altArrow: { from: 'd5', to: 'h1', color: '#EF4444', label: 'BACK-RANK MATE' },
  electricAura: { sq: 'e1', color: '#10B981' },
  lasers: [
    { from: 'd5', to: 'h1', color: '#EF4444', ringSq: 'g2' },
    { from: 'e5', to: 'e1', color: '#2AD4C6', ringSq: 'e1' },
  ],
  pinLockSq: 'g2',
  pinLockText: 'PINNED',
  beatGlitch: true,
  showHeadlineBadge: true,
  showSquareBadge: false,
});

sfxEvents.push({ sfx: 'whip_whoosh', t: T_OUTRO_SWEEP_START, gain: 0.48 });
sfxEvents.push({ sfx: 'sub_drop', t: T_OUTRO_CROWN, gain: 0.56 });
pockets.push({ tStart: round3(T_OUTRO_CROWN - 0.08), tEnd: round3(T_OUTRO_CROWN + 0.01), gain: 0.14 });

// 4. Strict Assertions across all 66 plies + 3 holds (= 69 segments)
if (boardSegments.length !== 69) {
  throw new Error(`Expected 69 boardSegments (66 plies + 3 holds), got ${boardSegments.length}`);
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
  { tStart: T_BOARD_IN, tEnd: CW1.zoomInStart, mode: '25d', label: 'Ruy Lopez, 31. Red1?? & Drop #1 31... R4xe5!!' },
  { tStart: CW1.zoomInStart, tEnd: CW1.outEnd, mode: 'photo_cutaway', headline: CW1.headline, label: 'Caruana Time Scramble Cutaway' },
  { tStart: CW1.outEnd, tEnd: T_OUTRO_SWEEP_START, mode: '25d', label: 'Breakdown, 3-2-1 Puzzle & Drop #2 33... Qe1+!!' },
  { tStart: T_OUTRO_SWEEP_START, tEnd: DURATION, mode: 'outro', label: 'Sindarov Victory Outro' },
];

const script = {
  meta: {
    version: 'scc2026_caruana_sindarov_g9',
    template: 'viral_phonk_cinema.html',
    width: 1080,
    height: 1920,
    fps: FPS,
    duration: DURATION,
    totalFrames: Math.round(DURATION * FPS),
    flipped: true,
    heroPly: 66,
    lowClockSec: 15,
    counts,
    music: {
      title: 'Favela Bass — SCC XI Edit',
      artist: 'Chess Edit Studio Phonk Mix',
      file: beatsDoc.track,
      windowStartSec: beatsDoc.windowStartSec,
      bpm: beatsDoc.bpm,
    },
  },
  hero: {
    eventTitle: 'SPEED CHESS CHAMPIONSHIP XI • ROUND OF 16',
    first: {
      topName: 'JAVOKHIR',
      mainName: 'SINDAROV',
      badge: 'WORLD CHAMPION',
      sub: '6 DAYS AFTER GENEVA 33... Qe2+!!',
      eloLabel: 'UZB • BLITZ',
      elo: 3239,
      odoStart: 3120,
    },
    second: {
      topName: 'FABIANO',
      mainName: 'CARUANA',
      badge: 'WORLD #2',
      sub: '3+1 BLITZ • GAME 9 CLASH',
      eloLabel: 'USA • BLITZ',
      elo: 3210,
      odoStart: 3100,
    },
  },
  players: {
    white: { shortName: 'CARUANA', stripName: 'FABIANO CARUANA', elo: 3210, flag: 'USA' },
    black: { shortName: 'SINDAROV', stripName: 'JAVOKHIR SINDAROV', elo: 3239, flag: 'UZB' },
  },
  puzzle: {
    headline: 'MATE IN 2 — 0.6 SECONDS',
    subline: 'JUST 6 DAYS AFTER HIS GENEVA QUEEN SACRIFICE',
    footer: 'BLACK TO MOVE • FIND SINDAROV’S KNOCKOUT',
    threatSq: 'e1',
    threatArrows: [
      { from: 'e3', to: 'e1', color: '#FBBF24' },
      { from: 'd5', to: 'g2', color: '#EF4444' },
    ],
  },
  outro: {
    eventText: 'SPEED CHESS CHAMPIONSHIP XI • DEC 16, 2026',
    watermarkWord: 'SINDAROV',
    stats: [
      { value: '0.9s', label: '31... R4xe5!!', color: '#2AD4C6' },
      { value: '0.6s', label: '33... Qe1+!!', color: '#FBBF24' },
      { value: '2!!', label: 'QUEEN SACS', color: '#10B981' },
    ],
    tierTitle: 'STOCKFISH 19 GAME REVIEW (66 PLIES • DEPTH 15)',
    beatA: {
      leftScore: '0',
      rightScore: '1',
      leftColor: '#94A3B8',
      rightColor: '#10B981',
      objectPos: '50% 18%',
      mainTitle: 'DOUBLE QUEEN SAC',
      mainColor: '#10B981',
      mainSize: 92,
      subTitle: '31... R4xe5!!  &  33... Qe1+!!',
      subSize: 54,
    },
    beatB: {
      leftScore: '13.5',
      rightScore: '8.5',
      leftColor: '#10B981',
      rightColor: '#F8FAFC',
      objectPos: '50% 16%',
      mainTitle: 'JAVOKHIR SINDAROV',
      mainColor: '#FBBF24',
      mainSize: 94,
      subTitle: 'DEFEATS CARUANA • QUARTERFINALS',
      subSize: 56,
      ctaText: 'WHICH SAC WAS COLDER: Qe2+ OR Qe1+?',
    },
  },
  cues: {
    introWipe: T_INTRO_WIPE,
    vsSplitStart: T_VS_SPLIT,
    vsPartStart: T_VS_PART,
    boardIn: T_BOARD_IN,
    breakStart: T_BREAK_START,
    breakEnd: T_BREAK_END,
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
    firstHero: '/assets/portraits_real/sindarov_hero.jpg',
    secondHero: '/assets/scc_2026/caruana_hero.jpg',
    whiteBoard: '/assets/scc_2026/caruana_hero.jpg',
    blackBoard: '/assets/portraits_real/sindarov_hero.jpg',
    boardGhost: '/assets/scc_2026/sindarov_trophy_cinema.jpg',
    venueBg: '/assets/scc_2026/caruana_cinema.jpg',
    outroPhotoA: '/assets/portraits_real/sindarov_hero.jpg',
    outroPhotoB: '/assets/scc_2026/sindarov_trophy_cinema.jpg',
  },
  audio: {
    track: beatsDoc.track,
    windowStartSec: beatsDoc.windowStartSec,
    bedGain: 0.72,
    fadeInSec: 0.12,
    fadeOutSec: 0.65,
    pockets,
    cutaways: [
      { tStart: 16.050, tEnd: round3(T_DROP1_LAND - 0.085), dipGain: 0.36, lpfCutoffHz: 950 },
      { tStart: CW1.inEnd, tEnd: round3(CW1.outEnd - 0.05), dipGain: 0.50, lpfCutoffHz: 1050 },
      { tStart: 30.200, tEnd: round3(T_HERO_LAND - 0.085), dipGain: 0.62, lpfCutoffHz: 1450 },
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
    0.70,   // 01: Hero Sindarov (3239) B&W + Watermark
    2.05,   // 02: Hero Caruana (3210) B&W + Watermark
    2.95,   // 03: Diagonal VS Split
    12.35,  // 04: 27. b4?? Blunder + Crimson Shatter + Tilt
    16.05,  // 05: 31. Red1?? + BEST Bc3 + Laser + Shatter
    18.85,  // 06: Drop #1 31... R4xe5!! Neon Beam + Cyan Shatter + Starburst
    24.00,  // 07: Cutaway #1 CARUANA IN PANIC (00:08 -> 00:04)
    27.55,  // 08: 32... Qe3+! Check Lightning + Shatter
    31.20,  // 09: Static Puzzle 3-2-1 Countdown
    33.68,  // 10: Main Drop #2 33... Qe1+!! Gold Shatter + Beam + RGB Glitch + Tilt
    39.40,  // 11: 0-1 Caruana Resigns + Pinned Lasers
    45.60,  // 12: Final Outro 13.5 - 8.5 + Sindarov Trophy
  ],
  qaAnchors: {
    mainDropSec: T_HERO_LAND,
    drops: [
      { label: 'Drop #1 31... R4xe5!!', t: T_DROP1_LAND, minRmsRatio: 1.50 },
      { label: 'Main Drop 33... Qe1+!!', t: T_HERO_LAND, minRmsRatio: 1.55 },
    ],
    cutaways: [
      { label: 'Hero Sindarov', t: 0.70, expectFullBleed: true },
      { label: 'Hero Caruana', t: 2.05, expectFullBleed: true },
      { label: 'Caruana In Panic Cutaway', t: 24.00, expectFullBleed: true },
      { label: 'Victory Outro', t: 45.60, expectFullBleed: true },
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
      { label: 'b4Blunder', t: round3(beats[26]) },
      { label: 'rc4Chase', t: round3(beats[30]) },
      { label: 'red1Blunder', t: round3(beats[34]) },
      { label: 'r4xe5Drop', t: T_DROP1_LAND },
      { label: 'cw1In', t: CW1.zoomInStart },
      { label: 'cw1Out', t: CW1.outEnd },
      { label: 'f4Break', t: T_BREAK_START },
      { label: 'qe3Check', t: round3(beats[59]) },
      { label: 'kh1Only', t: round3(beats[62]) },
      { label: 'count3', t: T_COUNT_3 },
      { label: 'count2', t: T_COUNT_2 },
      { label: 'count1', t: T_COUNT_1 },
      { label: 'qe1Drop', t: T_HERO_LAND },
      { label: 'resignBeat', t: T_RESIGN_BEAT },
      { label: 'outroSweep', t: T_OUTRO_SWEEP_START },
      { label: 'outroStart', t: T_OUTRO_START },
      { label: 'outroCrown', t: T_OUTRO_CROWN },
    ],
  },
};

fs.writeFileSync(OUT_SCRIPT, JSON.stringify(script));
console.log(`Built Sindarov vs Caruana SCC XI Script -> ${OUT_SCRIPT}`);
console.log(`  Duration=${DURATION}s (${script.meta.totalFrames} frames) | Flipped=${script.meta.flipped} | BPM=${script.meta.music.bpm} | Counts=${JSON.stringify(counts)}`);
console.log(`  Cues: Wipe=${T_INTRO_WIPE}s | VS=${T_VS_SPLIT}s | BoardIn=${T_BOARD_IN}s | Drop1(R4xe5)=${T_DROP1_LAND}s | CW1=${CW1.zoomInStart}..${CW1.outEnd}s | Drop2(Qe1)=${T_HERO_LAND}s | Outro=${T_OUTRO_SWEEP_START}..${T_OUTRO_CROWN}s`);
