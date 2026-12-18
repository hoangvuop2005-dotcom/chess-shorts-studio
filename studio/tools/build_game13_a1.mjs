#!/usr/bin/env node
/**
 * studio/tools/build_game13_a1.mjs
 * Builds the Game 13 "A + 1" Viral Cinema Script:
 *   - 100% locked to exact librosa beats & waveform kick transients of
 *     assets/music/phonk/lite_saturation_phonk_beat.mp3 (window 34.296s .. 92.296s, 123.05 BPM)
 *   - V11 Full-Bleed Hero Intro (Shutter Wipe -> Diagonal VS -> Carried Parting + 2.5D Board Rise)
 *   - Clean Viral 2.5D Board (arrows on every move, BEST Qxd1 / BEST Bf8 arrows, radial shockbursts)
 *   - Two Reusable Full-Bleed Clock Zoom-Through Cutaways (39-Min Think + Time Trouble 06:49 -> 02:20)
 *   - Golden Light Sweep into 2-Beat Full-Bleed Coronation Outro
 *   - Strict 137-ply Chess.com exact telemetry + QA harness anchors
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');

const PGN_PATH = path.join(REPO_ROOT, 'out/game13_pgn_only.json');
const CC_PATH = path.join(REPO_ROOT, 'out/game13_chesscom_exact.json');
const BEATS_PATH = path.join(REPO_ROOT, 'out/game13_a1_beats.json');
const OUT_SCRIPT = path.join(REPO_ROOT, 'out/game13_a1_script.json');

const FPS = 30;
const DURATION = 58.0;

const pgnDoc = JSON.parse(fs.readFileSync(PGN_PATH, 'utf8'));
const ccDoc = JSON.parse(fs.readFileSync(CC_PATH, 'utf8'));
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

// 1. Replay all 137 plies legally via chess.js & bind Chess.com exact review + FIDE clocks
const chess = new Chess();
chess.loadPgn(pgnDoc.pgn);
const history = chess.history({ verbose: true });
const replay = new Chess();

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

const states = [];
const cc0 = ccDoc.plies[0];
states.push({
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
  evalCp: cc0.evalCp,
  evalPawns: cc0.evalPawns,
  winPct: Number(cpToWinPct(cc0.evalCp).toFixed(1)),
  classification: 'book',
  bestUci: null,
  bestSan: null,
  whiteClock: cc0.whiteClock,
  blackClock: cc0.blackClock,
  whiteClockSec: cc0.whiteClockSec,
  blackClockSec: cc0.blackClockSec,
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
  const ccPly = ccDoc.plies[i + 1];
  const inCheck = replay.inCheck();
  const oppColor = mv.color === 'w' ? 'b' : 'w';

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
    evalCp: ccPly.evalCp,
    evalPawns: ccPly.evalPawns,
    winPct: Number(cpToWinPct(ccPly.evalCp).toFixed(1)),
    classification: ccPly.classification,
    bestUci: ccPly.bestUci,
    bestSan: ccPly.bestSan,
    whiteClock: ccPly.whiteClock,
    blackClock: ccPly.blackClock,
    whiteClockSec: ccPly.whiteClockSec,
    blackClockSec: ccPly.blackClockSec,
    pieces: boardToPieces(replay),
  });
}

// 2. Beat-Locked Structural Cues from lite_saturation_phonk_beat.mp3 (34.296s .. 92.296s)
const T_INTRO_WIPE = beats[3];       // 1.463s -> Diagonal Shutter Wipe Sindarov -> Gukesh (balanced ~1.5s each)
const T_VS_SPLIT = beats[7];         // 3.413s -> Diagonal VS Face-Off Split
const T_VS_PART = beats[8];          // 3.901s -> Carried Portrait Parting + Tilted Board Rise
const T_BOARD_IN = beats[10];        // 4.876s -> Drop #1 Board Locks In!

const T_DROP2_STOPCUT = beats[22];   // 10.751s -> Track drums cut out (18. Qe2?)
const T_DROP2_SLIP = 12.525;         // Exact 5.42x Drop #2 kick -> 19... Nxe3! lands!

// Cutaway #1: 39-Min Think (beats[35]=17.067 .. beats[41]=19.992)
const CW1 = {
  id: 'cutaway_39min',
  theme: 'cyan',
  zoomInStart: beats[35],            // 17.067s
  inEnd: round3(beats[35] + 0.34),   // 17.407s
  zoomOutStart: round3(beats[41] - 0.32), // 19.672s
  outEnd: beats[41],                 // 19.992s
  headline: '39 MINUTES\nON ONE MOVE',
  headlineSize: 108,
  subline: 'GUKESH STOPS TO CALCULATE — MOVE 28',
  photoUrl: '/assets/salesforce_fide/gukesh-p3.jpg',
  fromSec: 4448,
  toSec: 2060,
  showHours: true,
  note: 'FIDE OFFICIAL CLOCK • 1:14:08 → 0:34:20',
};

// Breakdown (beats[54]=26.331) -> Puzzle Countdown -> Main Drop (50. Nxe6!)
const T_BREAKDOWN = beats[54];       // 26.331s -> Drums stop out into haunting breakdown
const T_PUZZLE_START = 28.050;
const T_COUNT_3 = beats[59];         // 28.770s -> "3"
const T_COUNT_2 = beats[61];         // 29.745s -> "2"
const T_COUNT_1 = beats[63];         // 30.743s -> "1"
const T_NXE6_LAND = 32.025;          // Exact Main Drop slam!
const T_NXE6_START = round3(T_NXE6_LAND - 0.34); // 31.685s
const T_PUZZLE_END = T_NXE6_START;

// Double-Queen Stop-Cut (beats[85]=41.587) -> Drop #4 (56. Qxd1)
const T_QXD1_LAND = 43.725;          // Exact Brass-Phonk Drop #2 slam!
const T_QXD1_START = round3(T_QXD1_LAND - 0.40); // 43.325s

// Cutaway #2: Burning Time Trouble (beats[101]=49.273 .. beats[105]=51.223)
const CW2 = {
  id: 'cutaway_time_trouble',
  theme: 'crimson',
  zoomInStart: beats[101],           // 49.273s
  inEnd: round3(beats[101] + 0.32),  // 49.593s
  zoomOutStart: round3(beats[105] - 0.30), // 50.923s
  outEnd: beats[105],                // 51.223s
  headline: 'TIME TROUBLE',
  headlineSize: 124,
  subline: 'GUKESH DOWN TO 2 MINUTES IN GENEVA',
  photoUrl: '/assets/salesforce_fide/gukesh-p2.jpg',
  fromSec: 435,
  toSec: 140,
  showHours: false,
  note: 'FIDE REAL CLOCK • 07:15 → 02:20',
};

// Golden Outro Sweep -> Beat 6A Handshake -> Beat 6B Coronation
const T_OUTRO_SWEEP_START = beats[110]; // 53.661s
const T_OUTRO_START = beats[111];       // 54.149s
const T_OUTRO_CROWN_WIPE = round3(beats[114] - 0.14); // 55.472s
const T_OUTRO_CROWN = beats[114];       // 55.612s

// 3. Build Monotonic Contiguous Board Segments (1..137 plies)
const boardSegments = [];
const audioMoves = [];
const sfxEvents = [];
const pockets = [];

function addFlowRange(plyStart, plyEnd, tStart, tEnd, opts) {
  const count = plyEnd - plyStart + 1;
  const span = tEnd - tStart;
  const step = span / count;
  const mvDur = round3(Math.min(opts.mvDur ?? 0.14, step * 0.78));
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
      showSquareBadge: Boolean(opts.showSquareBadges && ['great', 'mistake', 'miss'].includes(st.classification)),
      twoQueens: Boolean(opts.twoQueens),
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
        checkGain: opts.checkGain ?? 0.16,
        autoImpact: false,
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
      classification: st.classification,
      captured: Boolean(st.captured),
      inCheck: Boolean(st.inCheck && !cfg.suppressCheck),
      gain: cfg.audioGain ?? 0.42,
      checkGain: cfg.checkGain ?? 0.26,
      autoImpact: Boolean(cfg.autoImpact),
      heroImpact: Boolean(cfg.heroImpact),
      subGain: cfg.subGain ?? 0.55,
      pocketDip: cfg.pocketDip ?? 0.14,
    });
  }
}

// Transition Whooshes for Hero & Board Entrance
sfxEvents.push({ sfx: 'sub_drop', t: 0.02, gain: 0.34, pocket: false });
sfxEvents.push({ sfx: 'whip_whoosh', t: T_INTRO_WIPE - 0.04, gain: 0.42, pocket: false });
sfxEvents.push({ sfx: 'whip_whoosh', t: T_VS_SPLIT - 0.04, gain: 0.44, pocket: false });
sfxEvents.push({ sfx: 'riser_850ms', t: T_BOARD_IN - 0.85, gain: 0.34, pocket: false });
sfxEvents.push({ sfx: 'sub_drop', t: T_BOARD_IN, gain: 0.52, pocket: true });
pockets.push({ tStart: T_BOARD_IN - 0.075, tEnd: T_BOARD_IN + 0.015, gain: 0.14 });

// ── ACT 2: OPENING & MIDDLEGAME (4.876 -> 17.067) ──
addFlowRange(1, 16, T_BOARD_IN, 7.120, {
  mvDur: 0.11,
  mood: 'emerald',
  headline: 'GAME 13 BEGINS',
  headlineSize: 74,
  subline: 'ALAPIN SICILIAN DEFENSE • MOVES 1–8',
  audioGain: 0.20,
});

addStorySeg({
  ply: 17,
  tStart: 7.120,
  tLand: snapBeat(7.314, 0.20),
  tEnd: 8.280,
  mood: 'great',
  headline: '9. Bxc6+!',
  headlineSize: 78,
  subline: 'GREAT MOVE — SHATTERS BLACK’S PAWNS',
  footerText: '9. Bxc6+!  •  DOUBLES c-PAWNS BEFORE CASTLING',
  zoom: 1.05,
  arrows: [{ from: 'b5', to: 'c6', color: '#38BDF8', width: 14 }],
  flash: 'subtle',
});

addFlowRange(18, 34, 8.280, T_DROP2_STOPCUT, {
  mvDur: 0.11,
  mood: 'neutral',
  headline: 'MIDDLEGAME TENSION',
  headlineSize: 72,
  subline: 'FIGHTING FOR THE CENTER • MOVES 9–17',
  audioGain: 0.20,
  suppressCheck: true,
});

// Ply 35 (18. Qe2? Mistake during the 2s stop-cut break!)
addStorySeg({
  ply: 35,
  tStart: T_DROP2_STOPCUT,
  tLand: 11.020,
  tEnd: 11.750,
  mood: 'mistake',
  headline: '18. Qe2?',
  headlineSize: 78,
  subline: 'SINDAROV SLIPS — EVAL DROPS TO -0.73',
  footerText: '18. Qe2?  •  MISTAKE (-0.73) — GUKESH TAKES OVER',
  zoom: 1.06,
  arrows: [{ from: 'd1', to: 'e2', color: '#E6912C', width: 14 }],
  shockBurst: '#E6912C',
});

addFlowRange(36, 37, 11.750, 12.280, {
  mvDur: 0.14,
  mood: 'crimson',
  headline: '19. b3 — 17-MIN THINK',
  headlineSize: 70,
  subline: 'SINDAROV BURNS 1:21:46 → 1:04:00',
  audioGain: 0.22,
});

// Ply 38 (19... Nxe3! lands EXACTLY on 5.42x Drop #2 at 12.525s!)
addStorySeg({
  ply: 38,
  tStart: 12.280,
  tLand: T_DROP2_SLIP,
  tEnd: 13.780,
  mood: 'great',
  headline: '19... Nxe3!',
  headlineSize: 78,
  subline: 'GREAT MOVE — BLACK SEIZES DARK SQUARES',
  footerText: '19... Nxe3!  •  BISHOP PAIR SECURED (-0.73)',
  zoom: 1.06,
  arrows: [{ from: 'c4', to: 'e3', color: '#38BDF8', width: 14 }],
  shockBurst: '#38BDF8',
  flash: 'white',
  heroImpact: true,
  subGain: 0.56,
  pocketDip: 0.12,
});
pockets.push({ tStart: T_DROP2_SLIP - 0.08, tEnd: T_DROP2_SLIP + 0.01, gain: 0.12 });

addFlowRange(39, 54, 13.780, 16.200, {
  mvDur: 0.11,
  mood: 'crimson',
  headline: 'GUKESH TURNS UP THE HEAT',
  headlineSize: 68,
  subline: 'ROOKS COLLIDE ON c8 • MOVES 20–27',
  audioGain: 0.20,
  suppressCheck: true,
});

// Ply 55 (28. g4?! right before 39-Min Cutaway)
addStorySeg({
  ply: 55,
  tStart: 16.200,
  tLand: 16.460,
  tEnd: 19.720, // stays on ply 55 through CW1 zoom-in/hold until CW1 zoom-out starts moving 28... g6!
  mood: 'crimson',
  headline: '28. g4?!',
  headlineSize: 76,
  subline: 'PEAK DANGER (-0.89) — GUKESH ENTERS 39-MIN THINK',
  footerText: '28. g4?!  •  CLOCK AT 1:14:08 BEFORE 28... g6',
  zoom: 1.05,
  arrows: [{ from: 'g2', to: 'g4', color: '#F7C631', width: 13 }],
});

// ── CUTAWAY #1: 17.067 -> 19.992 (Clock Zoom-Through 39-Min Think) ──
sfxEvents.push({ sfx: 'whip_whoosh', t: CW1.zoomInStart, gain: 0.44, pocket: false });
sfxEvents.push({ sfx: 'clock_tick', t: beats[37], gain: 0.34, pocket: false });
sfxEvents.push({ sfx: 'clock_tick', t: beats[38], gain: 0.36, pocket: false });
sfxEvents.push({ sfx: 'clock_tick', t: beats[39], gain: 0.38, pocket: false });
sfxEvents.push({ sfx: 'clock_tick', t: beats[40], gain: 0.40, pocket: false });
sfxEvents.push({ sfx: 'whip_whoosh', t: CW1.zoomOutStart, gain: 0.44, pocket: false });

// Ply 56 (28... g6 right as board returns at 19.992)
addStorySeg({
  ply: 56,
  tStart: 19.720,
  tLand: round3(CW1.outEnd + 0.06),
  tEnd: 20.720,
  mood: 'emerald',
  headline: '28... g6',
  headlineSize: 76,
  subline: 'AFTER 39 MIN 48 SEC — GAME ON',
  footerText: '28... g6  •  GUKESH CLOCK DROPS TO 34:20',
  zoom: 1.04,
  arrows: [{ from: 'g7', to: 'g6', color: '#F97316', width: 13 }],
  showHeadlineBadge: false,
});

// ── ACT 3: ENDGAME SPRINT + PASSED PAWN RACE (20.720 -> 26.331) ──
addFlowRange(57, 84, 20.720, 24.140, {
  mvDur: 0.095,
  mood: 'neutral',
  headline: 'ENDGAME SQUEEZE',
  headlineSize: 72,
  subline: 'ROOKS TRADED — QUEENS & PASSED PAWN REMAIN',
  audioGain: 0.16,
  audioStride: 2,
  suppressCheck: true,
});

addStorySeg({
  ply: 85,
  tStart: 24.140,
  tLand: 24.400,
  tEnd: 24.980,
  mood: 'great',
  headline: '43. Qb5!',
  headlineSize: 78,
  subline: 'GREAT MOVE — COUNTER-ATTACK SAVES THE GAME',
  footerText: '43. Qb5!  •  EVAL RETURNS TO 0.00',
  zoom: 1.05,
  arrows: [{ from: 'e2', to: 'b5', color: '#38BDF8', width: 14 }],
});

addFlowRange(86, 97, 24.980, 26.520, {
  mvDur: 0.10,
  mood: 'crimson',
  headline: 'THE PASSED d-PAWN RUNS!',
  headlineSize: 68,
  subline: '5 GREAT MOVES KEEP SINDAROV ALIVE • MOVES 44–49',
  audioGain: 0.18,
  suppressCheck: true,
});

// ── ACT 4: 5.7-SECOND BREAKDOWN -> 3-2-1 PUZZLE -> 50. Nxe6! MAIN DROP (26.520 -> 33.620) ──
addStorySeg({
  ply: 98,
  tStart: 26.520,
  tLand: 26.860,
  tEnd: T_PUZZLE_START,
  mood: 'crimson',
  headline: '49... d2',
  headlineSize: 78,
  subline: 'ONE STEP FROM A 2ND QUEEN! (09:44 LEFT)',
  footerText: '49... d2  •  BLACK THREATENS d1=Q',
  zoom: 1.06,
  arrows: [
    { from: 'd3', to: 'd2', color: '#F97316', width: 12 },
    { from: 'd2', to: 'd1', color: '#EF4444', dashed: true, width: 13 },
  ],
  showHeadlineBadge: false,
});

// Puzzle Pause Hold on ply 98 (28.050 -> 31.685) with beat-synced 3 - 2 - 1
boardSegments.push({
  ply: 98,
  tStart: T_PUZZLE_START,
  tLand: T_PUZZLE_START,
  tEnd: T_PUZZLE_END,
  staticHold: true,
  tier: 'story',
  mood: 'gold',
  headline: 'WHAT DID SINDAROV FIND?',
  headlineSize: 68,
  subline: 'WHITE TO MOVE • ONLY 1 MOVE SAVES THE TITLE',
  footerText: 'EVERY OTHER MOVE LOSES (-9.47)',
});
sfxEvents.push({ sfx: 'clock_tick', t: T_COUNT_3, gain: 0.36, pocket: false });
sfxEvents.push({ sfx: 'clock_tick', t: T_COUNT_2, gain: 0.40, pocket: false });
sfxEvents.push({ sfx: 'clock_tick', t: T_COUNT_1, gain: 0.44, pocket: false });
sfxEvents.push({ sfx: 'riser_850ms', t: T_NXE6_LAND - 0.85, gain: 0.42, pocket: false });

// Ply 99 (50. Nxe6 — SLAMS AT 32.025s ON MAIN DROP!)
addStorySeg({
  ply: 99,
  tStart: T_NXE6_START, // 31.685
  tLand: T_NXE6_LAND,   // 32.025
  tEnd: 33.620,
  mood: 'hero',
  headline: '50. Nxe6',
  headlineSize: 80,
  subline: 'THE ONLY MOVE! ANY OTHER MOVE LOSES (-9.47)',
  footerText: '50. Nxe6  •  PLAYED IN 6 SECONDS (22:13 → 22:07)',
  zoom: 1.08,
  arrows: [
    { from: 'd8', to: 'e6', color: '#10B981', width: 14 },
    { from: 'e6', to: 'g7', color: '#38BDF8', dashed: true, width: 11 },
  ],
  shockBurst: '#FBBF24',
  flash: 'gold',
  heroImpact: true,
  subGain: 0.65,
  pocketDip: 0.10,
});
pockets.push({ tStart: T_NXE6_LAND - 0.085, tEnd: T_NXE6_LAND + 0.015, gain: 0.10 });

// ── ACT 5: DOUBLE-QUEEN CHAOS -> 56. Qxd1 DROP #4 (33.620 -> 45.100) ──
addFlowRange(100, 107, 33.620, 35.650, {
  mvDur: 0.15,
  mood: 'neutral',
  headline: 'RELENTLESS CHECKS',
  headlineSize: 72,
  subline: 'GUKESH REFUSES TO SETTLE FOR A DRAW',
  audioGain: 0.24,
  checkGain: 0.22,
});

// Ply 108 (54... d1=Q Promotion + Morph)
addStorySeg({
  ply: 108,
  tStart: 35.650,
  tLand: 36.050,
  tEnd: 38.050,
  mood: 'crimson',
  headline: '54... d1=Q',
  headlineSize: 80,
  subline: 'GUKESH PROMOTES A SECOND QUEEN!',
  footerText: '54... d1=Q  •  TWO BLACK QUEENS ON THE BOARD',
  zoom: 1.07,
  twoQueens: true,
  arrows: [{ from: 'd2', to: 'd1', color: '#EF4444', width: 14 }],
  shockBurst: '#FBBF24',
  flash: 'gold',
});
sfxEvents.push({ sfx: 'promotion_chime', t: 36.21, gain: 0.44, pocket: false });

// Ply 109 (55. Nxg5+ — CHESS.COM MISS X, BEST Qxd1!)
addStorySeg({
  ply: 109,
  tStart: 38.050,
  tLand: 38.400,
  tEnd: 40.950,
  mood: 'miss',
  headline: '55. Nxg5+',
  headlineSize: 78,
  subline: 'CHESS.COM MISS — SINDAROV MISSED 55. Qxd1!',
  footerText: '55. Nxg5+  •  MISS (-1.09) — BEST WAS 55. Qxd1',
  zoom: 1.02, // Unclipped so d7->d1 BEST arrow stays crystal clear
  twoQueens: true,
  arrows: [{ from: 'e6', to: 'g5', color: '#FF7769', width: 14 }],
  showBestArrow: true,
  suppressCheck: true,
});

// Ply 110 (55... hxg5 during track's 2.2s stop-cut 41.58..43.72!)
addStorySeg({
  ply: 110,
  tStart: 40.950,
  tLand: 41.280,
  tEnd: T_QXD1_START, // 43.325s
  mood: 'crimson',
  headline: '55... hxg5',
  headlineSize: 78,
  subline: 'TWO QUEENS RULE — LOOK DOWN THE d-FILE!',
  footerText: '55... hxg5  •  THE d-FILE JUST OPENED',
  zoom: 1.04,
  twoQueens: true,
  arrows: [{ from: 'h6', to: 'g5', color: '#EF4444', width: 14 }],
  showHeadlineBadge: false,
});

// Ply 111 (56. Qxd1 — DROP #4 AT 43.725s!)
addStorySeg({
  ply: 111,
  tStart: T_QXD1_START, // 43.325
  tLand: T_QXD1_LAND,   // 43.725
  tEnd: 45.100,
  mood: 'hero',
  headline: '56. Qxd1',
  headlineSize: 80,
  subline: '2ND QUEEN DESTROYED! BLACK STILL -1.09',
  footerText: '56. Qxd1  •  WHITE RECAPTURES ON d1 (-1.09)',
  zoom: 1.08,
  twoQueens: false,
  arrows: [{ from: 'd7', to: 'd1', color: '#10B981', width: 15 }],
  shockBurst: '#34D399',
  flash: 'white',
  heroImpact: true,
  subGain: 0.68,
  pocketDip: 0.08,
});
pockets.push({ tStart: T_QXD1_LAND - 0.09, tEnd: T_QXD1_LAND + 0.015, gain: 0.08 });

// ── ACT 6: TRIPLE GREAT DEFENSE + TIME TROUBLE + ½-½ DRAW (45.100 -> 53.661) ──
// Ply 112 (56... Qe4+? MISTAKE, BEST Bf8!)
addStorySeg({
  ply: 112,
  tStart: 45.100,
  tLand: 45.420,
  tEnd: 46.700,
  mood: 'mistake',
  headline: '56... Qe4+?',
  headlineSize: 76,
  subline: 'MISTAKE — GUKESH MISSES 56... Bf8 (-1.09 → -0.29)',
  footerText: '56... Qe4+?  •  MISTAKE (-0.29) — BEST WAS Bf8',
  zoom: 1.02, // Unclipped so g7->f8 BEST Bf8 arrow stays crystal clear
  arrows: [{ from: 'e5', to: 'e4', color: '#E6912C', width: 14 }],
  showBestArrow: true,
});

// Plies 113..117: Triple Great Defense (57. f3!, 58. Qc2+!, 59. h4!)
const tripleDefs = [
  { ply: 113, s: 46.700, l: 46.900, e: 47.180, story: true, hl: '57. f3!', sub: 'GREAT DEFENSE (1 OF 3) — ICE-COLD BLOCKADE', ar: [{ from: 'f2', to: 'f3', color: '#38BDF8', width: 13 }] },
  { ply: 114, s: 47.180, l: 47.280, e: 47.360, story: false, hl: '57. f3!', sub: 'GREAT DEFENSE (1 OF 3) — ICE-COLD BLOCKADE' },
  { ply: 115, s: 47.360, l: 47.540, e: 47.820, story: true, hl: '58. Qc2+!', sub: 'GREAT DEFENSE (2 OF 3) — FORCES BLACK KING BACK', ar: [{ from: 'd1', to: 'c2', color: '#38BDF8', width: 13 }] },
  { ply: 116, s: 47.820, l: 47.900, e: 47.980, story: false, hl: '58. Qc2+!', sub: 'GREAT DEFENSE (2 OF 3) — FORCES BLACK KING BACK' },
  { ply: 117, s: 47.980, l: 48.160, e: 48.440, story: true, hl: '59. h4!', sub: 'GREAT DEFENSE (3 OF 3) — LOCKS THE FORTRESS', ar: [{ from: 'h3', to: 'h4', color: '#38BDF8', width: 13 }] },
];
for (const d of tripleDefs) {
  if (d.story) {
    addStorySeg({
      ply: d.ply, tStart: d.s, tLand: d.l, tEnd: d.e,
      mood: 'great', headline: d.hl, headlineSize: 76, subline: d.sub,
      footerText: `${states[d.ply].moveLabel}  •  GREAT MOVE (${states[d.ply].evalPawns.toFixed(2)})`,
      zoom: 1.04, arrows: d.ar, audioGain: 0.34,
    });
  } else {
    addFlowRange(d.ply, d.ply, d.s, d.e, {
      mvDur: 0.10, mood: 'great', headline: d.hl, headlineSize: 76, subline: d.sub, audioGain: 0.20,
    });
  }
}

addFlowRange(118, 125, 48.440, 49.140, {
  mvDur: 0.08,
  mood: 'crimson',
  headline: 'TIME SCRAMBLE',
  headlineSize: 74,
  subline: 'UNDER 7 MINUTES IN GENEVA • MOVES 60–63',
  audioGain: 0.16,
  audioStride: 2,
  suppressCheck: true,
});
addStorySeg({
  ply: 126,
  tStart: 49.140,
  tLand: 49.240,
  tEnd: 50.960, // holds cleanly through CW2 zoom-in/cutaway until CW2 zoom-out starts moving 64. Kf1!
  mood: 'crimson',
  headline: 'TIME SCRAMBLE',
  headlineSize: 74,
  subline: 'UNDER 7 MINUTES IN GENEVA • MOVES 60–63',
  footerText: `${states[126].moveLabel}  •  CLOCK 07:15 → 02:20`,
  showHeadlineBadge: false,
  showSquareBadge: false,
  audioGain: 0.16,
  suppressCheck: true,
});

// ── CUTAWAY #2: 49.273 -> 51.223 (Clock Zoom-Through Time Trouble 06:49 -> 02:20) ──
sfxEvents.push({ sfx: 'whip_whoosh', t: CW2.zoomInStart, gain: 0.46, pocket: false });
sfxEvents.push({ sfx: 'clock_tick', t: beats[102], gain: 0.40, pocket: false });
sfxEvents.push({ sfx: 'clock_tick', t: beats[103], gain: 0.44, pocket: false });
sfxEvents.push({ sfx: 'clock_tick', t: beats[104], gain: 0.48, pocket: false });
sfxEvents.push({ sfx: 'whip_whoosh', t: CW2.zoomOutStart, gain: 0.44, pocket: false });

// Ply 127 (64. Kf1! Great Move right as board returns at 51.223)
addStorySeg({
  ply: 127,
  tStart: 50.960,
  tLand: round3(CW2.outEnd + 0.08),
  tEnd: 51.820,
  mood: 'great',
  headline: '64. Kf1!',
  headlineSize: 78,
  subline: 'FORTRESS LOCKED — THE CROWN IS SECONDS AWAY',
  footerText: '64. Kf1!  •  GREAT MOVE (0.00)',
  zoom: 1.05,
  arrows: [{ from: 'g2', to: 'f1', color: '#10B981', width: 14 }],
});

addFlowRange(128, 136, 51.820, 52.860, {
  mvDur: 0.09,
  mood: 'emerald',
  headline: 'ZERO ERRORS UNDER PRESSURE',
  headlineSize: 66,
  subline: 'GUKESH PUSHES TO THE FINAL MOVE • 02:20 LEFT',
  audioGain: 0.16,
  audioStride: 2,
  suppressCheck: true,
});

// Ply 137 (69. Kf2 — Draw Agreed ½ - ½!)
addStorySeg({
  ply: 137,
  tStart: 52.860,
  tLand: snapBeat(53.174, 0.18),
  tEnd: T_OUTRO_START + 0.28, // bridges seamlessly under Outro Diagonal Light Sweep!
  mood: 'gold',
  headline: '69. Kf2 — ½ – ½',
  headlineSize: 76,
  subline: 'DRAW AGREED • THE WORLD TITLE IS DECIDED',
  footerText: '69. Kf2  •  97.7% vs 97.7% ACCURACY (ZERO BLUNDERS)',
  zoom: 1.02,
  arrows: [{ from: 'f1', to: 'f2', color: '#FBBF24', width: 14 }],
  showHeadlineBadge: false,
  showSquareBadge: false,
  flash: 'gold',
});

sfxEvents.push({ sfx: 'whip_whoosh', t: T_OUTRO_SWEEP_START, gain: 0.48, pocket: false });
sfxEvents.push({ sfx: 'sub_drop', t: T_OUTRO_CROWN, gain: 0.56, pocket: true });
pockets.push({ tStart: T_OUTRO_CROWN - 0.08, tEnd: T_OUTRO_CROWN + 0.01, gain: 0.14 });

// 4. Strict Assertions over 137 plies
if (boardSegments.length !== 138) { // 137 plies + 1 staticHold puzzle segment
  throw new Error(`Expected 138 boardSegments (137 plies + 1 puzzle hold), got ${boardSegments.length}`);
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

// 5. Encode piece SVGs & assemble timeline + qaAnchors
const pieceUris = {};
for (const code of ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP']) {
  const svg = fs.readFileSync(path.join(REPO_ROOT, 'assets/pieces', `${code}.svg`), 'utf8');
  pieceUris[code] = 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
}

const timeline = [
  { tStart: 0.000, tEnd: T_BOARD_IN, mode: 'hero', label: 'Hero Intro' },
  { tStart: T_BOARD_IN, tEnd: CW1.zoomInStart, mode: '25d', label: 'Opening & Middlegame' },
  { tStart: CW1.zoomInStart, tEnd: CW1.outEnd, mode: 'photo_cutaway', headline: CW1.headline, label: '39-Min Think Cutaway' },
  { tStart: CW1.outEnd, tEnd: CW2.zoomInStart, mode: '25d', label: 'Endgame, Puzzle & Climax' },
  { tStart: CW2.zoomInStart, tEnd: CW2.outEnd, mode: 'photo_cutaway', headline: CW2.headline, label: 'Time Trouble Cutaway' },
  { tStart: CW2.outEnd, tEnd: T_OUTRO_SWEEP_START, mode: '25d', label: 'Final Scramble & Draw' },
  { tStart: T_OUTRO_SWEEP_START, tEnd: DURATION, mode: 'outro', label: 'Coronation Outro' },
];

const script = {
  meta: {
    version: 'game13_a1_geneva_cinema',
    template: 'geneva_viral_cinema.html',
    width: 1080,
    height: 1920,
    fps: FPS,
    duration: DURATION,
    totalFrames: Math.round(DURATION * FPS),
    flipped: false,
    counts: ccDoc.counts,
    music: {
      title: 'Phonk Beat',
      artist: 'Lite Saturation',
      file: beatsDoc.track,
      windowStartSec: beatsDoc.windowStartSec,
      bpm: beatsDoc.bpm,
    },
  },
  cues: {
    introWipe: T_INTRO_WIPE,
    vsSplitStart: T_VS_SPLIT,
    vsPartStart: T_VS_PART,
    boardIn: T_BOARD_IN,
    drop2: T_DROP2_SLIP,
    puzzleStart: T_PUZZLE_START,
    count3: T_COUNT_3,
    count2: T_COUNT_2,
    count1: T_COUNT_1,
    puzzleEnd: T_PUZZLE_END,
    nxe6Land: T_NXE6_LAND,
    qxd1Land: T_QXD1_LAND,
    outroSweepStart: T_OUTRO_SWEEP_START,
    outroStart: T_OUTRO_START,
    outroCrownWipeStart: T_OUTRO_CROWN_WIPE,
    outroCrown: T_OUTRO_CROWN,
  },
  assets: {
    sindarovIntro: '/assets/salesforce_fide/sindarov-p1.jpg',
    gukeshIntro: '/assets/salesforce_fide/gukesh-p1.jpg',
    sindarovBoard: '/assets/salesforce_fide/sindarov-p3.jpg',
    sindarovCrisis: '/assets/salesforce_fide/sindarov-p2.jpg',
    gukeshBoard: '/assets/salesforce_fide/gukesh-p3.jpg',
    gukeshTimeTrouble: '/assets/salesforce_fide/gukesh-p2.jpg',
    handshakePhoto: '/assets/fide_g13/WCM-2026-D13-Handshake.jpg',
    closingPhoto: '/assets/fide_g13/WCM-2026-Closing.jpg',
    firstMovePhoto: '/assets/fide_g13/WCM-2026-D13-First-Move.jpg',
    venueBlur: '/assets/fide_g13/venue_g13_blurred.jpg',
  },
  audio: {
    track: beatsDoc.track,
    windowStartSec: beatsDoc.windowStartSec,
    bedGain: 0.72,
    fadeInSec: 0.12,
    fadeOutSec: 0.65,
    pockets,
    cutaways: [
      { tStart: CW1.inEnd, tEnd: CW1.zoomOutStart, dipGain: 0.68, lpfCutoffHz: 1100 },
      { tStart: CW2.inEnd, tEnd: CW2.zoomOutStart, dipGain: 0.65, lpfCutoffHz: 1050 },
    ],
  },
  cutaways: [CW1, CW2],
  beats,
  pieceUris,
  states,
  boardSegments,
  timeline,
  moves: audioMoves,
  sfxEvents,
  previewTimes: [
    0.80,   // Hero Sindarov
    2.60,   // Hero Gukesh post-wipe
    3.65,   // Diagonal VS Split
    5.60,   // Board Opening with arrows
    12.80,  // 19... Nxe3! Drop #2 + shockburst
    18.80,  // Cutaway #1 39-Min Think full-bleed
    29.80,  // Puzzle 3-2-1 Countdown
    32.15,  // 50. Nxe6! Main Drop hit
    40.00,  // 55. Nxg5+ MISS + BEST Qxd1 arrow
    43.85,  // 56. Qxd1 Drop #4 + shockburst
    50.30,  // Cutaway #2 Time Trouble 06:49 -> 02:20
    56.70,  // Beat 6B Coronation Outro full-bleed
  ],
  qaAnchors: {
    mainDropSec: T_NXE6_LAND,
    drops: [
      { label: 'Drop #2 19... Nxe3!', t: T_DROP2_SLIP, minRmsRatio: 1.50 },
      { label: 'Main Drop 50. Nxe6!', t: T_NXE6_LAND, minRmsRatio: 1.45 },
      { label: 'Drop #4 56. Qxd1', t: T_QXD1_LAND, minRmsRatio: 1.40 },
    ],
    cutaways: [
      { label: 'Hero Sindarov', t: 1.00, expectFullBleed: true },
      { label: 'Hero Gukesh', t: 2.60, expectFullBleed: true },
      { label: '39-Min Think Cutaway', t: 18.70, expectFullBleed: true },
      { label: 'Time Trouble Cutaway', t: 50.20, expectFullBleed: true },
      { label: 'Coronation Outro', t: 56.60, expectFullBleed: true },
    ],
    allowedHolds: [
      { label: 'Pre-Drop Puzzle Freeze', tStart: T_PUZZLE_START - 0.2, tEnd: T_PUZZLE_END + 0.2 },
      { label: 'Closing Hold', tStart: DURATION - 0.8, tEnd: DURATION },
    ],
    beatAlignedCues: [
      { label: 'introWipe', t: T_INTRO_WIPE },
      { label: 'vsSplit', t: T_VS_SPLIT },
      { label: 'vsPart', t: T_VS_PART },
      { label: 'boardIn', t: T_BOARD_IN },
      { label: 'drop2', t: T_DROP2_SLIP },
      { label: 'cw1In', t: CW1.zoomInStart },
      { label: 'cw1Out', t: CW1.outEnd },
      { label: 'breakdown', t: T_BREAKDOWN },
      { label: 'count3', t: T_COUNT_3 },
      { label: 'count2', t: T_COUNT_2 },
      { label: 'count1', t: T_COUNT_1 },
      { label: 'nxe6Land', t: T_NXE6_LAND },
      { label: 'qxd1Land', t: T_QXD1_LAND },
      { label: 'cw2In', t: CW2.zoomInStart },
      { label: 'cw2Out', t: CW2.outEnd },
      { label: 'outroSweep', t: T_OUTRO_SWEEP_START },
      { label: 'outroStart', t: T_OUTRO_START },
      { label: 'outroCrown', t: T_OUTRO_CROWN },
    ],
  },
};

fs.writeFileSync(OUT_SCRIPT, JSON.stringify(script));
console.log(`Built Game 13 A+1 Cinema -> ${OUT_SCRIPT}`);
console.log(`  Duration=${DURATION}s (${script.meta.totalFrames} frames) | Beat BPM=${beatsDoc.bpm}`);
console.log(`  Cues: Wipe=${T_INTRO_WIPE}s | VS=${T_VS_SPLIT}s | BoardIn=${T_BOARD_IN}s | Drop2=${T_DROP2_SLIP}s | CW1=${CW1.zoomInStart}..${CW1.outEnd}s`);
console.log(`        MainDrop(Nxe6)=${T_NXE6_LAND}s | Drop4(Qxd1)=${T_QXD1_LAND}s | CW2=${CW2.zoomInStart}..${CW2.outEnd}s | Crown=${T_OUTRO_CROWN}s`);
