#!/usr/bin/env node
/**
 * studio/tools/build_keymer_abdusattorov_scc.mjs
 * Builds the 58.00s breathable vertical Chess Short script for:
 *   Vincent Keymer (3203) vs. Nodirbek Abdusattorov (3127)
 *   Speed Chess Championship XI — Round of 16, Game 18 (60+1 Bullet, Dec 17, 2026)
 *   Stockfish 19 Depth 20 + ECOUrl Real Opening Book Detection:
 *     - Plies 1..17 (1. Nf3 .. 9. Qe2): BOOK (17 plies, King's Indian Attack)
 *     - Ply 18 (9... Rd8): OUT OF BOOK! (EXCELLENT)
 *     - 15... Qb6?! (INACCURACY), 17... c4? (MISTAKE +2.69), 18. Nxh6+?? (BLUNDER +0.20)
 *     - 21. Ng5? (MISTAKE -1.02), 23. Ne4?? (20.5s THINK -> BLUNDER -4.68)
 *     - 25... Nf3+! & 27... Qd4! (GREAT), 29... Ne5!! & 30... d1=Q+!! (BRILLIANT, 2.8s dwell each)
 *     - 32... Qf3+ (GOOD 0.8s Queen Sac finale -> 0-1 Keymer resigns)
 *
 * Synced to assets/music/phonk/drift_bullet_58s_scc.wav (165.441 BPM, Breakdown -> Drop 2)
 * Renders via studio/templates/viral_phonk_cinema.html with showAllMoveBadges: true, scc_broadcast, gameEnd badges & 5x2 review grid.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');

const PGN_PATH = path.join(REPO_ROOT, 'studio/demos/scc2026_keymer_abdusattorov_g18.pgn');
const SF_PATH = path.join(REPO_ROOT, 'out/keymer_abdusattorov_analyzed.json');
const BEATS_PATH = path.join(REPO_ROOT, 'out/keymer_abdusattorov_beats_58s.json');
const OUT_SCRIPT = path.join(REPO_ROOT, 'out/keymer_abdusattorov_script.json');

const FPS = 30;
const DURATION = 58.0;

const pgnTxt = fs.readFileSync(PGN_PATH, 'utf8');
const sfDoc = JSON.parse(fs.readFileSync(SF_PATH, 'utf8'));
const beatsDoc = JSON.parse(fs.readFileSync(BEATS_PATH, 'utf8'));
const beats = beatsDoc.beats;

const round3 = (n) => Number(n.toFixed(3));

// Parse exact [%clk] tags from Chess.com PGN (0:01:00.9 -> MM:SS)
const rawClks = [...pgnTxt.matchAll(/\[%clk\s+([^\]]+)\]/g)].map((m) => m[1]);
function parseClkSec(s) {
  if (!s) return 60;
  const parts = s.split(':').map(Number);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return 60;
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

const CLS_NAMES = {
  brilliant: 'BRILLIANT',
  great: 'GREAT',
  best: 'BEST',
  excellent: 'EXCELLENT',
  good: 'GOOD',
  book: 'BOOK',
  inaccuracy: 'INACCURACY',
  mistake: 'MISTAKE',
  miss: 'MISS',
  blunder: 'BLUNDER',
};

// 1. Replay all 64 plies legally & bind Stockfish 19 Depth 20 + exact PGN clocks
const chess = new Chess();
chess.loadPgn(pgnTxt);
const history = chess.history({ verbose: true });
const replay = new Chess();

const counts = {
  brilliant: 0, great: 0, best: 0, excellent: 0, good: 0,
  book: 0, inaccuracy: 0, mistake: 0, miss: 0, blunder: 0,
};

let lastWSec = 60;
let lastBSec = 60;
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
  whiteClock: '01:00',
  blackClock: '01:00',
  whiteClockSec: 60,
  blackClockSec: 60,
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

// 2. Beat-Locked Structural Cues from drift_bullet_58s_scc.wav (Drop1=4.2491s, Break=39.7367s, Drop2=46.7756s)
const T_INTRO_WIPE = round3(beats[3]);                            // 1.461s -> Shutter Wipe Abdusattorov -> Keymer
const T_VS_SPLIT = round3(beats[7]);                              // 2.880s -> Diagonal VS Split
const T_VS_PART = round3(beats[9]);                               // 3.541s -> Parting + Tilted 2.5D Board Rise
const T_BOARD_IN = round3(beats[11]);                             // 4.267s -> Drop #1 Board Slam (right on 4.2491s!)
const T_FIRST_MOVE = round3(T_BOARD_IN + 0.85);                   // 5.117s -> 0.85s hold showing full 32-piece board before 1. Nf3

const T_BREAK_START = round3(beatsDoc.anchors.outBreakStartSec);  // 39.737s (Right after 30... d1=Q+!!)

const CW1 = {
  id: 'cutaway_keymer_trouble',
  theme: 'crimson',
  zoomInStart: 41.050,                                            // Tight cutaway right before exact 3.000s countdown
  inEnd: 41.320,
  zoomOutStart: 42.580,
  outEnd: 42.850,
  portalX: 936,                                                   // TOP-RIGHT White clock (#b-clock) when flipped: true
  portalY: 467,
  headline: 'KEYMER\nDOWN TO 15s',
  headlineSize: 98,
  subline: '30. Qf6 BURNS 5.7s • FACING TWO QUEENS',
  photoUrl: '/assets/scc_2026/keymer_cinema.jpg',
  watermarkWord: 'KEYMER',
  fromSec: 20,
  toSec: 15,
  showHours: false,
  note: 'CHESS.COM 60+1 BULLET CLOCK • 00:20 → 00:15',
};

// Cowbell Breakdown -> EXACT 3.000s 3-2-1 Countdown (1.000s each!) -> Main Drop #2 (32... Qf3+ on outDrop2Sec 46.7756s)
const T_HERO_LAND = round3(beatsDoc.anchors.outDrop2Sec);         // 46.776s -> Exact Main Drop peak!
const T_HERO_START = round3(T_HERO_LAND - 0.332);                 // 46.444s
const T_PUZZLE_END = T_HERO_START;
const T_COUNT_1 = round3(T_PUZZLE_END - 1.000);                   // 45.444s -> "1" (exact 1.000s)
const T_COUNT_2 = round3(T_PUZZLE_END - 2.000);                   // 44.444s -> "2" (exact 1.000s)
const T_COUNT_3 = round3(T_PUZZLE_END - 3.000);                   // 43.444s -> "3" (exact 1.000s)
const T_PUZZLE_START = T_COUNT_3;                                 // 43.444s -> EXACT 3.000s countdown!
const T_BREAK_END = T_HERO_LAND;

// Resignation beat & 2-Beat Golden Outro
const T_RESIGN_BEAT = round3(beats[140]);                         // 50.091s -> "0-1 • KEYMER RESIGNS" + gameEnd badges
const T_OUTRO_SWEEP_START = round3(beats[147]);                   // 52.523s
const T_OUTRO_START = round3(beats[148]);                         // 52.885s (2.44s Beat A: 5x2 Review Grid)
const T_OUTRO_CROWN = round3(beats[155]);                         // 55.328s (2.67s Beat B: 16.5-7.5 Win Streak)
const T_OUTRO_CROWN_WIPE = round3(T_OUTRO_CROWN - 0.14);          // 55.188s

// 3. Build Monotonic Contiguous Board Segments (64 plies + 1 puzzle hold + 1 resign hold = 66 segments)
const boardSegments = [];
const audioMoves = [];
const sfxEvents = [];
const pockets = [];
const calloutSpans = [];

function addFlowRange(plyStart, plyEnd, tStart, tEnd, opts) {
  const count = plyEnd - plyStart + 1;
  const span = tEnd - tStart;
  const step = span / count;
  const mvDur = round3(Math.min(opts.mvDur ?? 0.095, step * 0.76));
  const stride = opts.audioStride ?? 1;
  for (let i = 0; i < count; i++) {
    const ply = plyStart + i;
    const st = states[ply];
    const s = round3(tStart + i * step);
    const l = round3(s + mvDur);
    const e = i === count - 1 ? round3(tEnd) : round3(tStart + (i + 1) * step);
    const evStr = (st.evalPawns >= 0 ? '+' : '') + st.evalPawns.toFixed(2);
    const clsName = CLS_NAMES[st.classification] || String(st.classification || '').toUpperCase();
    const isSurgeHere = opts.evalSurgeAtIdx === i && opts.evalSurge;
    boardSegments.push({
      ply,
      tStart: s,
      tLand: l,
      tEnd: e,
      tier: 'flow',
      mood: opts.mood || 'neutral',
      headline: opts.headline,
      headlineSize: opts.headlineSize || 68,
      subline: opts.subline,
      footerText: opts.footerText || `${st.moveLabel}  •  ${clsName}  •  EVAL ${evStr}`,
      showHeadlineBadge: Boolean(opts.showHeadlineBadge),
      showSquareBadge: true,
      beatPunch: Boolean(opts.beatPunch),
      ...(isSurgeHere ? { evalSurge: opts.evalSurge } : {}),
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
  if (opts.calloutSpanText) {
    calloutSpans.push({
      tStart: round3(tStart + 0.08),
      tEnd: round3(tEnd - 0.06),
      text: opts.calloutSpanText,
      color: opts.calloutSpanColor || '#F59E0B',
    });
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

// Transition SFX for Intro & Drop #1 Board Slam
sfxEvents.push({ sfx: 'sub_drop', t: 0.03, gain: 0.36 });
sfxEvents.push({ sfx: 'whip_whoosh', t: round3(T_INTRO_WIPE - 0.04), gain: 0.46 });
sfxEvents.push({ sfx: 'whip_whoosh', t: round3(T_VS_SPLIT - 0.04), gain: 0.48 });
sfxEvents.push({ sfx: 'riser_850ms', t: round3(T_BOARD_IN - 0.85), gain: 0.38 });
sfxEvents.push({ sfx: 'sub_drop', t: T_BOARD_IN, gain: 0.56 });
pockets.push({ tStart: round3(T_BOARD_IN - 0.085), tEnd: round3(T_BOARD_IN - 0.005), gain: 0.09 });

// ── POST-VS OPENING BOARD HOLD (ply 0 | 4.267 -> 5.117 | 0.85s) ──
// Lets the 2.5D board rise & settle with all 32 pieces visible before 1. Nf3 moves!
addStorySeg({
  ply: 0,
  staticHold: true,
  tStart: T_BOARD_IN,
  tLand: T_BOARD_IN,
  tEnd: T_FIRST_MOVE,
  mood: 'neutral',
  headline: 'KEYMER vs ABDUSATTOROV',
  headlineSize: 60,
  subline: 'SCC XI 2026 • BULLET 1+1 • GAME 18',
  footerText: 'STARTING POSITION  •  32 PIECES READY',
  showHeadlineBadge: false,
  showSquareBadge: false,
});

// ── OPENING BOOK: Plies 1..17 (1. Nf3 .. 9. Qe2 | 5.117 -> 7.925 | 2.81s) ──
addFlowRange(1, 17, T_FIRST_MOVE, round3(beats[21]), {
  mvDur: 0.11,
  mood: 'neutral',
  headline: 'OPENING BOOK',
  headlineSize: 70,
  subline: 'KING’S INDIAN ATTACK • THEORY THROUGH 9. Qe2',
  showHeadlineBadge: true,
  beatPunch: true,
  calloutSpanText: 'BOOK THEORY • 17 PLIES',
  calloutSpanColor: '#A88865',
  audioGain: 0.16,
  audioStride: 2,
});

// ── PLY 18 (9... Rd8 — OUT OF BOOK! | 7.925 -> 9.269 | 1.34s) ──
addStorySeg({
  ply: 18,
  tStart: round3(beats[21]),   // 7.925s
  tLand: round3(beats[22]),    // 8.256s
  tEnd: round3(beats[25]),     // 9.269s
  mood: 'emerald',
  headline: '9... Rd8',
  headlineSize: 80,
  subline: 'OUT OF BOOK! THEORY ENDS AFTER 9. Qe2',
  footerText: '9... Rd8  •  EXCELLENT  •  OUT OF BOOK (+0.07)',
  zoom: 1.04,
  focusSq: 'd8',
  arrows: [{ from: 'f8', to: 'd8', color: '#81B64C', width: 14 }],
  shockBurst: '#81B64C',
  calloutPill: { text: 'OUT OF BOOK! • 9... Rd8', color: '#81B64C' },
});

// ── FLOW MIDGAME: Plies 19..29 (10. e5 .. 15. Ng4 | 9.269 -> 11.829 | 2.56s) ──
addFlowRange(19, 29, round3(beats[25]), round3(beats[32]), {
  mvDur: 0.10,
  mood: 'emerald',
  headline: 'QUEENSIDE EXPANSION',
  headlineSize: 66,
  subline: '14... Ba6 EYES THE d3 WEAKNESS',
  beatPunch: true,
  evalSurgeAtIdx: 9,
  evalSurge: { color: '#10B981', dur: 0.65 },
  calloutSpanText: 'MIDGAME FIGHT • EVAL +0.11',
  calloutSpanColor: '#10B981',
  audioGain: 0.18,
  audioStride: 2,
});

// ── PLY 30 (15... Qb6?! INACCURACY | 11.829 -> 13.173 | 1.34s) ──
addStorySeg({
  ply: 30,
  tStart: round3(beats[32]),   // 11.829s
  tLand: round3(beats[33]),    // 12.149s
  tEnd: round3(beats[36]),     // 13.173s
  mood: 'mistake',
  headline: '15... Qb6?!',
  headlineSize: 78,
  subline: 'INACCURACY (+0.83) — ENGINE: 15... Rfc8',
  footerText: '15... Qb6?!  •  INACCURACY  •  EVAL +0.83',
  zoom: 1.04,
  focusSq: 'b6',
  arrows: [{ from: 'c7', to: 'b6', color: '#F7C631', width: 13 }],
  showBestArrow: true,
  shockBurst: '#F7C631',
  calloutPill: { text: 'INACCURACY (+0.83)', color: '#F7C631' },
});

// ── FLOW: Plies 31..33 (16. h5 .. 17. Qd2 | 13.173 -> 14.261 | 1.09s) ──
addFlowRange(31, 33, round3(beats[36]), round3(beats[39]), {
  mvDur: 0.12,
  mood: 'neutral',
  headline: '16. h5 • 17. Qd2',
  headlineSize: 70,
  subline: 'KEYMER BUILDS KINGSIDE PRESSURE',
  beatPunch: true,
  audioGain: 0.20,
});

// ── PLY 34 (17... c4? MISTAKE +2.69 | 14.261 -> 15.979 | 1.72s) ──
addStorySeg({
  ply: 34,
  tStart: round3(beats[39]),   // 14.261s
  tLand: round3(beats[40]),    // 14.571s
  tEnd: round3(beats[44]),     // 15.979s
  mood: 'mistake',
  headline: '17... c4?',
  headlineSize: 80,
  subline: 'MISTAKE (+2.69) — WHITE HAS A WINNING KINGSIDE ATTACK',
  footerText: '17... c4?  •  MISTAKE  •  WHITE JUMPS TO +2.69',
  zoom: 1.05,
  focusSq: 'c4',
  arrows: [{ from: 'c5', to: 'c4', color: '#E6912C', width: 14 }],
  showBestArrow: true,
  shockBurst: '#E6912C',
  calloutPill: { text: 'MISTAKE! WHITE AT +2.69', color: '#E6912C' },
  evalSurge: { color: '#E6912C', dur: 0.72 },
});

// ── PLY 35 (18. Nxh6+?? BLUNDER +2.69 -> +0.20 | 15.979 -> 18.176 | 2.20s) ──
addStorySeg({
  ply: 35,
  tStart: round3(beats[44]),   // 15.979s
  tLand: round3(beats[45]),    // 16.341s
  tEnd: round3(beats[50]),     // 18.176s
  mood: 'crimson',
  headline: '18. Nxh6+??',
  headlineSize: 80,
  subline: 'BLUNDER (+2.69 → +0.20) — 18. Bxh6 WAS CRUSHING!',
  footerText: '18. Nxh6+??  •  BLUNDER  •  THROWS AWAY +2.69 EDGE',
  zoom: 1.06,
  focusSq: 'h6',
  arrows: [{ from: 'g4', to: 'h6', color: '#CA3431', width: 14 }],
  showBestArrow: true,
  shatter: { sq: 'h6', color: '#EF4444', rays: 11, maxR: 740, dur: 1.0 },
  shockBurst: '#CA3431',
  glitch: true,
  flash: 'subtle',
  calloutPill: { text: 'BLUNDER! +2.69 → +0.20', color: '#EF4444' },
  evalSurge: { color: '#EF4444', dur: 0.75 },
});

// ── FLOW: Plies 36..40 (18... gxh6! .. 20... Bf8 | 18.176 -> 19.883 | 1.71s) ──
addFlowRange(36, 40, round3(beats[50]), round3(beats[55]), {
  mvDur: 0.12,
  mood: 'great',
  headline: '18... gxh6! • 20. Qf4!',
  headlineSize: 68,
  subline: 'ABDUSATTOROV SURVIVES WITH 20... Bf8',
  beatPunch: true,
  calloutSpanText: 'ATTACK NEUTRALIZED • +0.21',
  calloutSpanColor: '#38BDF8',
  audioGain: 0.22,
});

// ── PLY 41 (21. Ng5? MISTAKE -1.02 | 19.883 -> 21.707 | 1.82s) ──
addStorySeg({
  ply: 41,
  tStart: round3(beats[55]),   // 19.883s
  tLand: round3(beats[56]),    // 20.245s
  tEnd: round3(beats[60]),     // 21.707s
  mood: 'mistake',
  headline: '21. Ng5?',
  headlineSize: 80,
  subline: 'MISTAKE (-1.02) — ABDUSATTOROV SEIZES THE INITIATIVE',
  footerText: '21. Ng5?  •  MISTAKE  •  EVAL FLIPS TO -1.02',
  zoom: 1.05,
  focusSq: 'g5',
  arrows: [{ from: 'f3', to: 'g5', color: '#E6912C', width: 14 }],
  showBestArrow: true,
  shockBurst: '#E6912C',
  calloutPill: { text: 'MISTAKE! BLACK TAKES OVER (-1.02)', color: '#E6912C' },
  evalSurge: { color: '#E6912C', dur: 0.72 },
});

// ── FLOW: Plies 42..44 (21... Ndxe5 .. 22... Rxf8! | 21.707 -> 23.168 | 1.46s) ──
addFlowRange(42, 44, round3(beats[60]), round3(beats[64]), {
  mvDur: 0.13,
  mood: 'great',
  headline: '22... Rxf8! (-0.37)',
  headlineSize: 72,
  subline: 'BLACK CONSOLIDATES BEFORE KEYMER’S LONG THINK',
  beatPunch: true,
  audioGain: 0.22,
});

// ── PLY 45 (23. Ne4?? BLUNDER — Burns 20.5s -> -4.68! | 23.168 -> 25.973 | 2.81s) ──
addStorySeg({
  ply: 45,
  tStart: round3(beats[64]),   // 23.168s
  tLand: round3(beats[65]),    // 23.531s
  tEnd: round3(beats[72]),     // 25.973s
  mood: 'crimson',
  headline: '23. Ne4??',
  headlineSize: 82,
  subline: 'BURNED 20.5 SECONDS — HANGS A FULL KNIGHT!',
  footerText: '23. Ne4??  •  BLUNDER  •  EVAL CRASHES TO -4.68',
  zoom: 1.07,
  focusSq: 'e4',
  arrows: [{ from: 'g5', to: 'e4', color: '#CA3431', width: 15 }],
  showBestArrow: true,
  shatter: { sq: 'e4', color: '#EF4444', rays: 12, maxR: 820, dur: 1.3 },
  shockBurst: '#CA3431',
  glitch: true,
  flash: 'subtle',
  calloutPill: { text: '20.5s THINK → BLUNDER (-4.68)!', color: '#EF4444' },
  evalSurge: { color: '#EF4444', dur: 0.90 },
});

// ── FLOW: Plies 46..49 (23... dxe4! .. 25. Qf6 | 25.973 -> 27.765 | 1.79s) ──
addFlowRange(46, 49, round3(beats[72]), round3(beats[77]), {
  mvDur: 0.12,
  mood: 'great',
  headline: '23... dxe4! (-4.52)',
  headlineSize: 72,
  subline: '24. Qg5+ Kh7! 25. Qf6 — FULL PIECE AHEAD',
  beatPunch: true,
  calloutSpanText: '23... dxe4! • CLEAN PIECE UP',
  calloutSpanColor: '#38BDF8',
  audioGain: 0.24,
});

// ── PLY 50 (25... Nf3+! GREAT CHECK | 27.765 -> 29.515 | 1.75s) ──
addStorySeg({
  ply: 50,
  tStart: round3(beats[77]),   // 27.765s
  tLand: round3(beats[78]),    // 28.064s
  tEnd: round3(beats[82]),     // 29.515s
  mood: 'great',
  headline: '25... Nf3+!',
  headlineSize: 80,
  subline: 'GREAT COUNTER-CHECK SHATTERS THE KINGSIDE (-5.20)',
  footerText: '25... Nf3+!  •  GREAT  •  EVAL -5.20',
  zoom: 1.06,
  focusSq: 'f3',
  arrows: [{ from: 'e5', to: 'f3', color: '#5C8BB0', width: 15 }],
  lightning: { fromSq: 'f3', toSq: 'g1', color: '#38BDF8', dur: 0.6 },
  shockBurst: '#38BDF8',
  calloutPill: { text: 'CHECK! KEYMER DOWN TO 0:22', color: '#38BDF8' },
});

// ── FLOW: Plies 51..53 (26. Bxf3 exf3! 27. h6?! | 29.515 -> 30.976 | 1.46s) ──
addFlowRange(51, 53, round3(beats[82]), round3(beats[86]), {
  mvDur: 0.13,
  mood: 'great',
  headline: '26... exf3! • 27. h6?!',
  headlineSize: 70,
  subline: 'MONSTER PASSED PAWN REACHES f3 (-8.18)',
  beatPunch: true,
  audioGain: 0.24,
});

// ── PLY 54 (27... Qd4! GREAT PIN LASER | 30.976 -> 32.683 | 1.71s) ──
addStorySeg({
  ply: 54,
  tStart: round3(beats[86]),   // 30.976s
  tLand: round3(beats[87]),    // 31.339s
  tEnd: round3(beats[91]),     // 32.683s
  mood: 'great',
  headline: '27... Qd4!',
  headlineSize: 80,
  subline: '0.4s SNAP MOVE — PINS f2 TO THE KING (-8.30)',
  footerText: '27... Qd4!  •  GREAT  •  PINNED ON THE f2 DIAGONAL',
  zoom: 1.06,
  focusSq: 'd4',
  arrows: [{ from: 'b6', to: 'd4', color: '#5C8BB0', width: 14 }],
  lasers: [{ from: 'd4', to: 'g1', color: '#F97316', ringSq: 'f2' }],
  pinLockSq: 'f2',
  pinLockText: 'PINNED',
  shockBurst: '#F97316',
  calloutPill: { text: '0.4s SNAP PIN • f2 FROZEN!', color: '#F97316' },
});

// ── FLOW: Plies 55..57 (28. Qxf3 d2 29. Re4 | 32.683 -> 33.749 | 1.07s) ──
addFlowRange(55, 57, round3(beats[91]), round3(beats[94]), {
  mvDur: 0.11,
  mood: 'neutral',
  headline: '28. Qxf3 • 28... d2 • 29. Re4',
  headlineSize: 64,
  subline: 'WHITE ATTACKS d4 — PAWN ONE STEP FROM PROMOTION',
  beatPunch: true,
  audioGain: 0.24,
});

// ── PLY 58 (29... Ne5!! BRILLIANT DECOY SAC | 33.749 -> 36.587 | 2.84s) ──
addStorySeg({
  ply: 58,
  tStart: round3(beats[94]),   // 33.749s
  tLand: round3(beats[95]),    // 34.101s
  tEnd: round3(beats[102]),    // 36.587s
  mood: 'brilliant',
  headline: '29... Ne5!!',
  headlineSize: 84,
  subline: 'BRILLIANT DECOY! LEAVES QUEEN EN PRISE ON d4 (-9.15)',
  footerText: '29... Ne5!!  •  BRILLIANT  •  IF 30. Rxd4 → Nxf3+!',
  extraTag: '2.0s BRILLIANT!',
  zoom: 1.07,
  focusSq: 'e5',
  dangerSq: 'd4',
  arrows: [{ from: 'c6', to: 'e5', color: '#1BADA6', width: 15 }],
  altArrow: { from: 'e4', to: 'd4', color: '#EF4444', label: 'IF Rxd4 → Nxf3+' },
  neonBeam: { fromSq: 'c6', toSq: 'e5', color: '#2AD4C6', width: 26, dur: 1.5 },
  shatter: { sq: 'e5', color: '#2AD4C6', rays: 13, maxR: 780, dur: 1.4 },
  starburst: { sq: 'e5', colorA: 'rgba(255,255,255,0.94)', colorB: 'rgba(42,212,198,0.68)', maxR: 260 },
  electricAura: { sq: 'd4', color: '#EF4444' },
  shockBurst: '#2AD4C6',
  glitch: true,
  flash: 'cyan',
  calloutPill: { text: 'BRILLIANT DECOY! (-9.15)', color: '#2AD4C6' },
  evalSurge: { color: '#2AD4C6', dur: 0.85 },
});

// ── PLY 59 (30. Qf6 Burns 5.7s -> 0:15! | 36.587 -> 37.312 | 0.73s) ──
addStorySeg({
  ply: 59,
  tStart: round3(beats[102]),  // 36.587s
  tLand: round3(beats[103]),   // 36.949s
  tEnd: round3(beats[104]),    // 37.312s
  mood: 'neutral',
  headline: '30. Qf6',
  headlineSize: 78,
  subline: 'BURNS 5.7s DOWN TO 0:15 — ALLOWS PROMOTION!',
  footerText: '30. Qf6  •  GOOD  •  CLOCK HITS 00:15',
  arrows: [{ from: 'f3', to: 'f6', color: '#6F8F5C', width: 13 }],
  showHeadlineBadge: true,
  calloutPill: { text: 'CLOCK: 00:15 LEFT!', color: '#F59E0B' },
});

// Mini-drop SFX before 30... d1=Q+!! (on beats[105] = 37.675s!)
sfxEvents.push({ sfx: 'riser_850ms', t: round3(beats[105] - 0.85), gain: 0.42 });
pockets.push({ tStart: round3(beats[105] - 0.085), tEnd: round3(beats[105] - 0.005), gain: 0.06 });
sfxEvents.push({ sfx: 'promotion_chime', t: round3(beats[105]), gain: 0.56 });
sfxEvents.push({ sfx: 'sub_drop', t: round3(beats[105]), gain: 0.58 });

// ── PLY 60 (30... d1=Q+!! BRILLIANT 2-QUEEN PROMOTION | 37.312 -> 40.085 | 2.77s) ──
addStorySeg({
  ply: 60,
  tStart: round3(beats[104]),  // 37.312s
  tLand: round3(beats[105]),   // 37.675s
  tEnd: round3(beats[112]),    // 40.085s
  mood: 'brilliant',
  headline: '30... d1=Q+!!',
  headlineSize: 84,
  subline: '0.6s PROMOTION WITH CHECK! TWO QUEENS ON BOARD (-16.58)',
  footerText: '30... d1=Q+!!  •  BRILLIANT  •  TWO BLACK QUEENS!',
  extraTag: '2 QUEENS!',
  zoom: 1.08,
  focusSq: 'd1',
  dangerSq: 'd4',
  arrows: [{ from: 'd2', to: 'd1', color: '#1BADA6', width: 16 }],
  neonBeam: { fromSq: 'd2', toSq: 'd1', color: '#FBBF24', width: 28, dur: 1.4 },
  shatter: { sq: 'd1', color: '#2AD4C6', rays: 14, maxR: 820, dur: 1.55 },
  starburst: { sq: 'd1', colorA: 'rgba(255,255,255,0.96)', colorB: 'rgba(251,191,36,0.75)', maxR: 280 },
  lightning: { skyDx: 110, toSq: 'd1', color: '#2AD4C6', dur: 0.68 },
  shockBurst: '#FBBF24',
  glitch: true,
  flash: 'cyan',
  superImpact: true,
  heroImpact: true,
  subGain: 0.60,
  calloutPill: { text: '2 BLACK QUEENS! (-16.58)', color: '#FBBF24' },
  evalSurge: { color: '#FBBF24', dur: 0.90 },
});

// ── PLY 61 (31. Rxd1 | 40.085 -> 40.821 | 0.74s) ──
addStorySeg({
  ply: 61,
  tStart: round3(beats[112]),  // 40.085s
  tLand: round3(beats[113]),   // 40.448s
  tEnd: round3(beats[114]),    // 40.821s
  mood: 'neutral',
  headline: '31. Rxd1',
  headlineSize: 78,
  subline: 'WHITE CAPTURES THE PROMOTED QUEEN',
  footerText: '31. Rxd1  •  BEST  •  ONE QUEEN STILL ON d4',
  arrows: [{ from: 'a1', to: 'd1', color: '#81B64C', width: 12 }],
  showHeadlineBadge: true,
});

// ── PLY 62 (31... Qxd1+! 0.1s PREMOVE CHECK x2 | 40.821 -> 42.850 covered cleanly by CW1 41.050..42.850) ──
addStorySeg({
  ply: 62,
  tStart: round3(beats[114]),  // 40.821s
  tLand: 40.980,
  tEnd: CW1.outEnd,            // 42.850s
  mood: 'great',
  headline: '31... Qxd1+!',
  headlineSize: 82,
  subline: '0.1s PREMOVE CHECK! (-14.05 • CHECK x2)',
  footerText: '31... Qxd1+!  •  GREAT  •  FORCES 32. Kg2',
  zoom: 1.06,
  focusSq: 'd1',
  arrows: [{ from: 'd4', to: 'd1', color: '#5C8BB0', width: 15 }],
  lightning: { fromSq: 'd1', toSq: 'g1', color: '#38BDF8', dur: 0.65 },
  shockBurst: '#38BDF8',
  flash: 'subtle',
  calloutPill: { text: '0.1s PREMOVE CHECK x2!', color: '#38BDF8' },
});

// ── CUTAWAY #1 SFX (41.050 -> 42.850): Keymer clocks down to 00:15 ──
sfxEvents.push({ sfx: 'whip_whoosh', t: CW1.zoomInStart, gain: 0.44 });
sfxEvents.push({ sfx: 'clock_tick', t: 41.400, gain: 0.42 });
sfxEvents.push({ sfx: 'clock_tick', t: 41.700, gain: 0.44 });
sfxEvents.push({ sfx: 'clock_tick', t: 42.000, gain: 0.46 });
sfxEvents.push({ sfx: 'clock_tick', t: 42.300, gain: 0.48 });
sfxEvents.push({ sfx: 'whip_whoosh', t: CW1.zoomOutStart, gain: 0.44 });

// ── PLY 63 (32. Kg2 | 42.850 -> 43.444 | 0.59s) ──
addStorySeg({
  ply: 63,
  tStart: CW1.outEnd,          // 42.850s
  tLand: 43.100,
  tEnd: T_PUZZLE_START,        // 43.444s
  mood: 'neutral',
  headline: '32. Kg2',
  headlineSize: 78,
  subline: 'THE KING STEPS UP — CAN YOU SPOT THE FINISHER?',
  footerText: '32. Kg2  •  BEST  •  BLACK TO MOVE (-16.95)',
  arrows: [{ from: 'g1', to: 'g2', color: '#81B64C', width: 12 }],
  showHeadlineBadge: true,
});

// ── STATIC PUZZLE HOLD (45.088 -> 46.444): 3 - 2 - 1 COUNTDOWN ──
addStorySeg({
  ply: 63,
  staticHold: true,
  tStart: T_PUZZLE_START,
  tLand: T_PUZZLE_START,
  tEnd: T_PUZZLE_END,
  mood: 'gold',
  headline: '0.8s QUEEN SAC FINALE',
  headlineSize: 70,
  subline: 'ONLY 16 SECONDS LEFT — FIND THE KNOCKOUT!',
  footerText: 'BLACK TO MOVE • WHAT WOULD YOU PLAY?',
  showHeadlineBadge: false,
  showSquareBadge: false,
});

sfxEvents.push({ sfx: 'clock_tick', t: T_COUNT_3, gain: 0.46 });
sfxEvents.push({ sfx: 'clock_tick', t: T_COUNT_2, gain: 0.50 });
sfxEvents.push({ sfx: 'clock_tick', t: T_COUNT_1, gain: 0.56 });
sfxEvents.push({ sfx: 'riser_850ms', t: round3(T_HERO_LAND - 0.85), gain: 0.48 });
pockets.push({ tStart: round3(T_HERO_LAND - 0.085), tEnd: round3(T_HERO_LAND - 0.005), gain: 0.07 });
sfxEvents.push({ sfx: 'lightning_strike', t: T_HERO_LAND, gain: 0.62 });

// ── MAIN DROP #2 (46.776s): Ply 64 — 32... Qf3+ 0.8s QUEEN SAC FINALE (3.65s) ──
addStorySeg({
  ply: 64,
  tStart: T_HERO_START,      // 46.444s
  tLand: T_HERO_LAND,        // 46.776s (exact outDrop2Sec peak!)
  tEnd: T_RESIGN_BEAT,       // 50.091s
  mood: 'gold',
  headline: '32... Qf3+',
  headlineSize: 80,
  subline: '0.8s QUEEN SAC CHECK! WINS A FULL ROOK (-9.35)',
  footerText: '32... Qf3+  •  GOOD  •  IF 33. Qxf3 → Nxf3 → Bb7 (-9.18)',
  extraTag: '0.8s QUEEN SAC!',
  showHeadlineBadge: false,
  showSquareBadge: true,
  zoom: 1.09,
  focusSq: 'f3',
  arrows: [{ from: 'd1', to: 'f3', color: '#FBBF24', width: 16 }],
  altArrow: { from: 'e5', to: 'f3', color: '#2AD4C6', label: 'IF Qxf3 → Nxf3 → Bb7' },
  neonBeam: { fromSq: 'd1', toSq: 'f3', color: '#FBBF24', width: 32, dur: 2.2 },
  shatter: { sq: 'f3', color: '#FBBF24', rays: 14, maxR: 780, dur: 1.95 },
  starburst: { sq: 'f3', colorA: 'rgba(255,255,255,0.94)', colorB: 'rgba(251,191,36,0.72)', maxR: 220 },
  electricAura: { sq: 'f3', color: '#FBBF24' },
  lasers: [
    { from: 'f3', to: 'g2', color: '#EF4444', ringSq: 'g2' },
    { from: 'f3', to: 'f6', color: '#2AD4C6', ringSq: 'f6' },
  ],
  pinLockSq: 'g2',
  pinLockText: 'CHECK x3',
  lightning: { skyDx: -120, toSq: 'f3', color: '#FBBF24', dur: 0.78 },
  shockBurst: '#FBBF24',
  glitch: true,
  beatGlitch: true,
  flash: 'gold',
  superImpact: true,
  heroImpact: true,
  subGain: 0.68,
  calloutPill: { text: 'QUEEN SAC CHECK x3!', color: '#FBBF24' },
  evalSurge: { color: '#FBBF24', dur: 0.90 },
});

// ── RESIGNATION BEAT HOLD (50.091 -> 53.135): 0-1 KEYMER RESIGNS + GAME-END KING BADGES ──
addStorySeg({
  ply: 64,
  staticHold: true,
  showGameEnd: true,
  tStart: T_RESIGN_BEAT,
  tLand: T_RESIGN_BEAT,
  tEnd: round3(T_OUTRO_START + 0.25), // bridges cleanly under Golden Outro Sweep
  mood: 'gold',
  headline: '0–1 • KEYMER RESIGNS',
  headlineSize: 74,
  subline: '33. Qxf3 Nxf3 34. Kxf3 Bb7 WINS THE e4 ROOK (-9.18)',
  footerText: '0–1 RESIGNATION  •  KEYMER 0:15 vs ABDUSATTOROV 0:16',
  zoom: 1.04,
  focusSq: 'f3',
  arrows: [{ from: 'a6', to: 'b7', color: '#10B981', width: 15 }],
  electricAura: { sq: 'e4', color: '#10B981' },
  lasers: [
    { from: 'b7', to: 'f3', color: '#10B981', ringSq: 'e4' },
  ],
  beatGlitch: true,
  showHeadlineBadge: false,
  showSquareBadge: false,
  calloutPill: { text: '8 WINS IN A ROW!', color: '#10B981' },
});

sfxEvents.push({ sfx: 'whip_whoosh', t: T_OUTRO_SWEEP_START, gain: 0.48 });
sfxEvents.push({ sfx: 'sub_drop', t: T_OUTRO_CROWN, gain: 0.56 });
pockets.push({ tStart: round3(T_OUTRO_CROWN - 0.08), tEnd: round3(T_OUTRO_CROWN + 0.01), gain: 0.14 });

// 4. Strict Assertions across all 64 plies + 3 holds (opening board rise + exact 3s puzzle + resign = 67 segments)
if (boardSegments.length !== 67) {
  throw new Error(`Expected 67 boardSegments (64 plies + 3 holds), got ${boardSegments.length}`);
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

let curFlat = 0;
let maxFlat = 0;
for (const seg of boardSegments) {
  const hasK = seg.tier !== 'flow' || Boolean(seg.calloutPill || seg.evalSurge || seg.beatPunch || seg.zoom || seg.lasers?.length || seg.shatter || seg.lightning);
  curFlat = hasK ? 0 : curFlat + (seg.tEnd - seg.tStart);
  if (curFlat > maxFlat) maxFlat = curFlat;
}
if (maxFlat > 5.0) {
  throw new Error(`Anti-boredom flat flow exceeded 5.0s: ${maxFlat.toFixed(2)}s`);
}

// 5. Encode piece SVGs & assemble output JSON
const pieceUris = {};
for (const code of ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP']) {
  const svg = fs.readFileSync(path.join(REPO_ROOT, 'assets/pieces', `${code}.svg`), 'utf8');
  pieceUris[code] = 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
}

const timeline = [
  { tStart: 0.000, tEnd: T_BOARD_IN, mode: 'hero', label: 'Hero Intro' },
  { tStart: T_BOARD_IN, tEnd: CW1.zoomInStart, mode: '25d', label: 'Book -> Out of Book -> Mistakes, Blunders & Double Brilliant' },
  { tStart: CW1.zoomInStart, tEnd: CW1.outEnd, mode: 'photo_cutaway', headline: CW1.headline, label: 'Keymer Clock Scramble Cutaway' },
  { tStart: CW1.outEnd, tEnd: T_OUTRO_SWEEP_START, mode: '25d', label: '3-2-1 Puzzle, Drop #2 32... Qf3+ & GameEnd Badges' },
  { tStart: T_OUTRO_SWEEP_START, tEnd: DURATION, mode: 'outro', label: 'Abdusattorov Victory Outro (10-Tier Review + 16.5-7.5)' },
];

const script = {
  meta: {
    version: 'scc2026_keymer_abdusattorov_g18_v2_58s',
    template: 'viral_phonk_cinema.html',
    boardTheme: 'scc_broadcast',
    showAllMoveBadges: true,
    width: 1080,
    height: 1920,
    fps: FPS,
    duration: DURATION,
    totalFrames: Math.round(DURATION * FPS),
    flipped: true,
    heroPly: 64,
    lowClockSec: 16,
    bookPlies: sfDoc.meta.bookPlies,
    outOfBookPly: sfDoc.meta.outOfBookPly,
    counts,
    music: {
      title: 'Phonk Beat — Bullet Mix (58s)',
      artist: 'Lite Saturation (CC-BY-NC-ND)',
      file: beatsDoc.track,
      windowStartSec: beatsDoc.windowStartSec,
      bpm: beatsDoc.bpm,
    },
  },
  gameEnd: {
    result: '0-1',
    reason: 'resignation',
  },
  hero: {
    eventTitle: 'SPEED CHESS CHAMPIONSHIP XI • ROUND OF 16',
    first: {
      topName: 'NODIRBEK',
      mainName: 'ABDUSATTOROV',
      badge: 'BULLET DEMON',
      sub: 'GAME 18 • 8-GAME WIN STREAK BEGINS',
      eloLabel: 'UZB • BULLET',
      elo: 3127,
      odoStart: 3010,
    },
    second: {
      topName: 'VINCENT',
      mainName: 'KEYMER',
      badge: 'GERMAN #1',
      sub: '60+1 BULLET • ROUND OF 16',
      eloLabel: 'GER • BULLET',
      elo: 3203,
      odoStart: 3090,
    },
  },
  players: {
    white: { shortName: 'KEYMER', stripName: 'VINCENT KEYMER', elo: 3203, flag: 'GER' },
    black: { shortName: 'ABDUSATTOROV', stripName: 'NODIRBEK ABDUSATTOROV', elo: 3127, flag: 'UZB' },
  },
  puzzle: {
    headline: '0.8s QUEEN SAC FINALE',
    subline: 'ONLY 16 SECONDS LEFT — FIND THE KNOCKOUT!',
    footer: 'BLACK TO MOVE • WHAT WOULD YOU PLAY?',
    threatSq: 'f3',
    threatArrows: [
      { from: 'd1', to: 'f3', color: '#FBBF24' },
      { from: 'a6', to: 'f1', color: '#2AD4C6' },
    ],
  },
  outro: {
    eventText: 'SPEED CHESS CHAMPIONSHIP XI • DEC 17, 2026',
    watermarkWord: 'ABDUSATTOROV',
    stats: [
      { value: '2.0s', label: '29... Ne5!!', color: '#2AD4C6' },
      { value: '0.6s', label: '30... d1=Q+!!', color: '#FBBF24' },
      { value: '0.8s', label: '32... Qf3+', color: '#10B981' },
    ],
    tierTitle: 'STOCKFISH 19 GAME REVIEW (64 PLIES • DEPTH 20 • 17 BOOK)',
    beatA: {
      leftScore: '0',
      rightScore: '1',
      leftColor: '#94A3B8',
      rightColor: '#10B981',
      objectPos: '50% 18%',
      mainTitle: '2 BLACK QUEENS!!',
      mainColor: '#10B981',
      mainSize: 88,
      subTitle: '29... Ne5!! • 30... d1=Q+!! • 32... Qf3+',
      subSize: 48,
    },
    beatB: {
      leftScore: '16.5',
      rightScore: '7.5',
      leftColor: '#10B981',
      rightColor: '#F8FAFC',
      objectPos: '50% 15%',
      mainTitle: 'NODIRBEK ABDUSATTOROV',
      mainColor: '#FBBF24',
      mainSize: 80,
      subTitle: '8 WINS IN A ROW • FACES CARLSEN NEXT',
      subSize: 50,
      ctaText: 'DROP A 🔥 IF YOU SAW 30... d1=Q+!!',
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
    firstHero: '/assets/scc_2026/abdusattorov_hero.jpg',
    secondHero: '/assets/scc_2026/keymer_hero.jpg',
    whiteBoard: '/assets/scc_2026/keymer_hero.jpg',
    blackBoard: '/assets/scc_2026/abdusattorov_hero.jpg',
    boardGhost: '/assets/scc_2026/abdusattorov_outro.jpg',
    venueBg: '/assets/scc_2026/keymer_cinema.jpg',
    outroPhotoA: '/assets/scc_2026/abdusattorov_hero.jpg',
    outroPhotoB: '/assets/scc_2026/abdusattorov_outro.jpg',
  },
  audio: {
    track: beatsDoc.track,
    windowStartSec: beatsDoc.windowStartSec,
    bedGain: 0.72,
    fadeInSec: 0.12,
    fadeOutSec: 0.65,
    pockets,
    cutaways: [
      { tStart: CW1.inEnd, tEnd: round3(CW1.outEnd - 0.05), dipGain: 0.45, lpfCutoffHz: 1100 },
      { tStart: T_PUZZLE_START, tEnd: round3(T_HERO_LAND - 0.085), dipGain: 0.66, lpfCutoffHz: 1650 },
    ],
  },
  cutaways: [CW1],
  calloutSpans,
  beats,
  pieceUris,
  states,
  boardSegments,
  timeline,
  moves: audioMoves,
  sfxEvents,
  previewTimes: [
    6.10,   // 01: Opening Book (vector brown BOOK icon + footer)
    8.60,   // 02: 9... Rd8 OUT OF BOOK! (EXCELLENT badge)
    14.90,  // 03: 17... c4? (MISTAKE +2.69 + BEST Rfc8)
    16.90,  // 04: 18. Nxh6+?? (BLUNDER +0.20 + crimson shatter)
    20.60,  // 05: 21. Ng5? (MISTAKE -1.02)
    24.40,  // 06: 23. Ne4?? (20.5s THINK -> BLUNDER -4.68)
    34.80,  // 07: 29... Ne5!! (BRILLIANT decoy sac + cyan starburst)
    38.40,  // 08: 30... d1=Q+!! (BRILLIANT 2 Black Queens promotion)
    42.80,  // 09: Cutaway #1 KEYMER DOWN TO 15s
    47.30,  // 10: Main Drop #2 32... Qf3+ (GOOD square/footer + Gold Shatter)
    51.30,  // 11: 0-1 Keymer Resigns + Chess.com win_crown & loss_resign badges
    53.90,  // 12: Outro Beat A (Full 10-classification 5x2 Game Review grid!)
  ],
  qaAnchors: {
    mainDropSec: T_HERO_LAND,
    drops: [
      { label: 'Drop #1 Board Slam', t: T_BOARD_IN, minRmsRatio: 1.50 },
      { label: 'Main Drop 32... Qf3+', t: T_HERO_LAND, minRmsRatio: 1.55 },
    ],
    cutaways: [
      { label: 'Hero Abdusattorov', t: 0.70, expectFullBleed: true },
      { label: 'Hero Keymer', t: 2.10, expectFullBleed: true },
      { label: 'Keymer Down To 15s Cutaway', t: 42.80, expectFullBleed: true },
      { label: 'Victory Outro', t: 56.20, expectFullBleed: true },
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
      { label: 'outOfBook', t: round3(beats[22]) },
      { label: 'qb6Inacc', t: round3(beats[33]) },
      { label: 'c4Mistake', t: round3(beats[40]) },
      { label: 'nxh6Blunder', t: round3(beats[45]) },
      { label: 'ng5Mistake', t: round3(beats[56]) },
      { label: 'ne4Blunder', t: round3(beats[65]) },
      { label: 'nf3Check', t: round3(beats[78]) },
      { label: 'qd4Pin', t: round3(beats[87]) },
      { label: 'ne5Brilliant', t: round3(beats[95]) },
      { label: 'd1qPromotion', t: round3(beats[105]) },
      { label: 'qxd1Check', t: round3(beats[115]) },
      { label: 'cw1In', t: CW1.zoomInStart },
      { label: 'cw1Out', t: CW1.outEnd },
      { label: 'count3', t: T_COUNT_3 },
      { label: 'count2', t: T_COUNT_2 },
      { label: 'count1', t: T_COUNT_1 },
      { label: 'qf3Drop', t: T_HERO_LAND },
      { label: 'resignBeat', t: T_RESIGN_BEAT },
      { label: 'outroSweep', t: T_OUTRO_SWEEP_START },
      { label: 'outroStart', t: T_OUTRO_START },
      { label: 'outroCrown', t: T_OUTRO_CROWN },
    ],
  },
};

fs.writeFileSync(OUT_SCRIPT, JSON.stringify(script));
console.log(`Built 58s Breathable Keymer vs Abdusattorov Script -> ${OUT_SCRIPT}`);
console.log(`  Duration=${DURATION}s (${script.meta.totalFrames} frames) | BookPlies=${script.meta.bookPlies} | OutOfBook=${script.meta.outOfBookPly} | MaxFlatFlow=${maxFlat.toFixed(2)}s`);
console.log(`  Counts10=${JSON.stringify(counts)}`);
console.log(`  Cues: BoardIn=${T_BOARD_IN}s | OutOfBook=${beats[22]}s | 18Nxh6=${beats[45]}s | 23Ne4=${beats[65]}s | 29Ne5=${beats[95]}s | 30d1Q=${beats[105]}s | CW1=${CW1.zoomInStart}..${CW1.outEnd}s | Drop2(Qf3)=${T_HERO_LAND}s | Outro=${T_OUTRO_START}..${T_OUTRO_CROWN}s`);
