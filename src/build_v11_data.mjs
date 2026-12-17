#!/usr/bin/env node
/**
 * build_v11_data.mjs
 * Builds V11 (58.0s, 1080x1920 @ 30fps) — Combo 1 "Geneva Championship Cinema"
 * for World Chess Championship 2026 Game 13: Javokhir Sindarov (2782) vs Gukesh D (2710), 1/2-1/2.
 *
 * Key upgrades over V10:
 * - Zero plagiarized tilted outline marquee anywhere (Hero & Time Trouble replaced with Style B cinema)
 * - Diagonal Shutter Wipe (Sindarov -> Gukesh @ 1.974s) -> Diagonal VS Face-Off (@ 3.878s)
 *   -> Carried Portrait Parting + Tilted 3D Board Rise & Geneva First-Move Ghost (@ 4.365 -> 4.923s Drop #1)
 * - Clock Zoom-Through into Burning FIDE Countdown Dial (47.620 -> 50.420s)
 * - Diagonal Golden Light Sweep into 2-Beat Coronation Outro (52.940 -> 58.000s) with 0.85s G3 end-hold
 * - 100% authentic Chess.com Game Review data & FIDE official tournament clocks from game13_chesscom_exact.json
 */
import fs from 'fs';
import path from 'path';
import { Chess } from 'chess.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const PGN_PATH = path.join(ROOT, 'out/game13_pgn_only.json');
const CC_PATH = path.join(ROOT, 'out/game13_chesscom_exact.json');
const BEAT_PATH = path.join(ROOT, 'out/ignis_beat_map_58s.json');
const OUT_PATH = path.join(ROOT, 'out/v11_timeline.json');

const FPS = 30;
const DURATION = 58.0;
const TOTAL_FRAMES = Math.round(DURATION * FPS);

const pgnDoc = JSON.parse(fs.readFileSync(PGN_PATH, 'utf8'));
const cc = JSON.parse(fs.readFileSync(CC_PATH, 'utf8'));
const beatsData = JSON.parse(fs.readFileSync(BEAT_PATH, 'utf8'));

const allBeats = beatsData.beats.map((b) => b.t_sec);
const drops = beatsData.drops;

function snapTo(t, list, maxDelta = 0.25) {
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

// 1. Replay all 137 plies legally via chess.js & bind Chess.com exact review + real FIDE clocks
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
  if (cp >= 9000) return 100.0;
  if (cp <= -9000) return 0.0;
  const clamped = Math.max(-1000, Math.min(1000, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

const states = [];
const cc0 = cc.plies[0];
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
  rawClass: 'book',
  epLoss: 0,
  bestUci: null,
  bestSan: null,
  depth: cc0.depth,
  accuracy: 100,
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
  const ccPly = cc.plies[i + 1];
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
    rawClass: ccPly.rawClass,
    epLoss: ccPly.epLoss,
    bestUci: ccPly.bestUci,
    bestSan: ccPly.bestSan,
    depth: ccPly.depth,
    accuracy: ccPly.accuracy,
    whiteClock: ccPly.whiteClock,
    blackClock: ccPly.blackClock,
    whiteClockSec: ccPly.whiteClockSec,
    blackClockSec: ccPly.blackClockSec,
    pieces: boardToPieces(replay),
  });
}

// 2. Beat-Locked Structural Anchors (58.0s Ignis Viral Window)
const T_INTRO_GUKESH = snapTo(1.974, allBeats, 0.15);     // 1.974s (exact beat -> Diagonal Shutter Wipe!)
const T_GUKESH_CALLOUT = snapTo(2.926, allBeats, 0.15);   // 2.926s (exact beat)
const T_VS_SPLIT_START = snapTo(3.878, allBeats, 0.15);   // 3.878s (exact beat -> Diagonal VS Face-Off!)
const T_VS_PART_START = snapTo(4.365, allBeats, 0.15);    // 4.365s (exact beat -> Portraits part & tilted 3D board rises!)
const T_BOARD_IN = Number(drops[0].t_sec.toFixed(3));     // 4.923s (exact Drop #1 lock-in!)

// Story anchors synced to beats & drops
const T_DROP2 = Number(drops[1].t_sec.toFixed(3));        // 12.887s (Drop #2)
const T_COUNT_3 = snapTo(27.353, allBeats, 0.20);         // 27.353s (beat -> "3")
const T_COUNT_2 = snapTo(28.305, allBeats, 0.20);         // 28.305s (beat -> "2")
const T_COUNT_1 = snapTo(29.257, allBeats, 0.20);         // 29.257s (beat -> "1")
const T_PUZZLE_START = Number((T_COUNT_3 - 0.15).toFixed(3)); // 27.203s
const T_NXE6_START = snapTo(30.697, allBeats, 0.10);      // 30.697s (beat -> Knight launches!)
const T_NXE6_LAND = Number(drops[2].t_sec.toFixed(3));    // 31.115s (exact Drop #3 -> Knight lands!)
const T_PUZZLE_END = T_NXE6_START;                        // countdown cleanly exits as Knight launches!

const T_QXD1_LAND = Number(drops[3].t_sec.toFixed(3));    // 38.754s (exact Drop #4!)
const T_QXD1_START = Number((T_QXD1_LAND - 0.40).toFixed(3)); // 38.354s (400ms sweep d7->d1)

const T_H4_LAND = Number(drops[4].t_sec.toFixed(3));      // 45.465s (exact Drop #5!)
const T_H4_START = Number((T_H4_LAND - 0.28).toFixed(3)); // 45.185s

const T_TT_ZOOM_IN_START = 47.620;
const T_TT_START = snapTo(47.926, allBeats, 0.20);        // 47.926s (exact beat -> Gukesh Time Trouble cutaway)
const T_TT_ZOOM_OUT_START = 50.060;
const T_TT_END = snapTo(50.318, allBeats, 0.20);          // 50.318s (exact beat -> Cut back to board)

const T_OUTRO_SWEEP_START = 52.940;
const T_OUTRO_START = snapTo(53.197, allBeats, 0.20);     // 53.197s (exact beat -> Outro 6A Handshake)
const T_OUTRO_CROWN_WIPE_START = 55.440;
const T_OUTRO_CROWN = snapTo(55.589, allBeats, 0.20);     // 55.589s (exact beat -> Outro 6B Closing Crown)

// 3. Build Story-Driven Monotonic Schedule (137 plies, steady chapters + crisp Story Beats!)
const schedule = [];

function addFlowRange(plyStart, plyEnd, tStart, tEnd, chapter, moveDur = 0.145) {
  const count = plyEnd - plyStart + 1;
  if (count <= 0) return;
  const span = tEnd - tStart;
  const step = span / count;
  const dur = Number(Math.min(moveDur, step * 0.80).toFixed(3));
  for (let i = 0; i < count; i++) {
    const ply = plyStart + i;
    const t0 = Number((tStart + i * step).toFixed(3));
    const t1 = Number((t0 + dur).toFixed(3));
    const extraArrow =
      ply === 90 ? { arrows: [{ from: 'd5', to: 'd4', color: '#F97316' }] } :
      ply === 94 ? { arrows: [{ from: 'd4', to: 'd3', color: '#EF4444' }] } :
      ply === 96 ? { arrows: [{ from: 'e4', to: 'e1', color: '#EF4444' }] } :
      {};
    schedule.push({
      ply,
      tStart: t0,
      tLand: t1,
      tier: 'flow',
      chapterHeadline: chapter.headline,
      chapterSubline: chapter.subline,
      chapterMood: chapter.mood || 'neutral',
      ...extraArrow,
    });
  }
}

function addStoryBeat(cfg) {
  schedule.push({
    tier: 'story',
    ...cfg,
  });
}

// ── ACT 2: OPENING & MIDDLEGAME (5.06s -> 22.20s, plies 1..84) ──
addFlowRange(1, 16, 5.060, 7.620, {
  headline: 'SINDAROV vs GUKESH',
  subline: 'ALAPIN SICILIAN DEFENSE • WORLD CHAMPIONSHIP GAME 13',
  mood: 'emerald',
}, 0.135);

// Ply 17 (9. Bxc6+! — Great Move!)
addStoryBeat({
  ply: 17,
  tStart: 7.720,
  tLand: 7.980,
  holdUntil: 8.760,
  headline: '9. Bxc6+!',
  subline: "GREAT MOVE — SHATTERS BLACK'S PAWN STRUCTURE",
  mood: 'great',
  zoom: 1.05,
  arrows: [{ from: 'b5', to: 'c6', color: '#38BDF8' }],
  flash: 'subtle',
});

addFlowRange(18, 34, 8.820, 11.420, {
  headline: 'MIDDLEGAME BATTLE',
  subline: 'STRATEGIC MANEUVERING FOR CENTER CONTROL',
  mood: 'neutral',
}, 0.130);

// Ply 35 (18. Qe2? — Exact Chess.com Mistake, eval drops 0.00 -> -0.73)
addStoryBeat({
  ply: 35,
  tStart: 11.480,
  tLand: 11.780,
  holdUntil: T_DROP2 - 0.06, // ~12.827s (~1.05s hold!)
  headline: '18. Qe2?',
  subline: 'SINDAROV SLIPS — GUKESH SEIZES THE ADVANTAGE (-0.73)',
  mood: 'mistake',
  zoom: 1.06,
  arrows: [{ from: 'c4', to: 'e3', color: '#E6912C', dashed: true }],
});

addFlowRange(36, 37, T_DROP2, 13.260, {
  headline: 'GUKESH STRIKES BACK',
  subline: 'BLACK POUNCES ON THE SLIP',
  mood: 'danger',
}, 0.150);

// Ply 38 (19... Nxe3! — Great Move!)
addStoryBeat({
  ply: 38,
  tStart: 13.320,
  tLand: 13.620,
  holdUntil: 14.470,
  headline: '19... Nxe3!',
  subline: 'GUKESH CLAIMS THE BISHOP PAIR & DARK-SQUARE CONTROL',
  mood: 'danger',
  zoom: 1.05,
  arrows: [{ from: 'c4', to: 'e3', color: '#38BDF8' }],
});

addFlowRange(39, 54, 14.530, 16.930, {
  headline: 'THE PRESSURE BUILDS',
  subline: 'ROOKS COLLIDE DOWN THE c-FILE',
  mood: 'danger',
}, 0.130);

// Ply 55 (28. g4?! — Peak Eval -0.89)
addStoryBeat({
  ply: 55,
  tStart: 16.990,
  tLand: 17.270,
  holdUntil: 18.120,
  headline: '28. g4?!',
  subline: 'PEAK DANGER — GUKESH PUSHES HARD FOR THE WIN (-0.89)',
  mood: 'danger',
  zoom: 1.05,
  arrows: [{ from: 'g2', to: 'g4', color: '#F7C631' }],
});

addFlowRange(56, 84, 18.180, 22.180, {
  headline: 'ENDGAME SQUEEZE',
  subline: 'ROOKS TRADED — QUEENS & PASSED PAWN REMAIN',
  mood: 'neutral',
}, 0.120);

// ── ACT 3: PASSED PAWN RACE & 3-2-1 PUZZLE (22.24s -> 32.65s, plies 85..99) ──
// Ply 85 (43. Qb5! — Great Move!)
addStoryBeat({
  ply: 85,
  tStart: 22.240,
  tLand: 22.560,
  holdUntil: 23.510,
  headline: '43. Qb5!',
  subline: 'GREAT MOVE — COUNTER-ATTACK SAVES THE GAME (0.00)',
  mood: 'great',
  zoom: 1.06,
  arrows: [{ from: 'e2', to: 'b5', color: '#38BDF8' }],
  flash: 'subtle',
});

addFlowRange(86, 97, 23.570, 26.090, {
  headline: 'THE RACE BEGINS',
  subline: 'GUKESH LAUNCHES HIS PASSED d-PAWN!',
  mood: 'danger',
}, 0.170);

// Ply 98 (49... d2 — Best, 1 square from promotion! Black clock 09:44!)
addStoryBeat({
  ply: 98,
  tStart: 26.150,
  tLand: 26.500,
  holdUntil: T_PUZZLE_START - 0.04,
  headline: '49... d2',
  subline: 'ONE STEP FROM A SECOND QUEEN! (CLOCK 09:44)',
  mood: 'danger',
  zoom: 1.06,
  arrows: [{ from: 'd2', to: 'd1', color: '#EF4444', dashed: true }],
});

// >>> PUZZLE PAUSE (27.203s -> 30.697s): Board freezes on ply 98 with breathing zoom + 3-2-1 countdown! <<<
// Headline: WHITE TO MOVE / ONLY 1 MOVE SAVES THE WORLD TITLE

// Ply 99 (50. Nxe6 — Best Depth 55! Launches at 30.697s beat, lands on Drop #3 at 31.115s!)
addStoryBeat({
  ply: 99,
  tStart: T_NXE6_START, // 30.697
  tLand: T_NXE6_LAND,   // 31.115 (418ms Knight arc!)
  holdUntil: 32.680,    // 1.56s hero hold!
  headline: '50. Nxe6',
  subline: 'THE ONLY MOVE! ANY OTHER MOVE LOSES THE TITLE',
  mood: 'hero',
  zoom: 1.08,
  arrows: [
    { from: 'd8', to: 'e6', color: '#10B981' },
    { from: 'e6', to: 'g7', color: '#38BDF8', dashed: true },
  ],
  flash: 'gold',
});

// ── ACT 4: DOUBLE-QUEEN CHAOS (32.74s -> 42.20s, plies 100..112) ──
addFlowRange(100, 107, 32.740, 34.420, {
  headline: 'PERPETUAL TENSION',
  subline: 'GUKESH REFUSES TO SETTLE FOR A DRAW...',
  mood: 'neutral',
}, 0.170);

// Ply 108 (54... d1=Q — Promotion + 0.42s morph)
addStoryBeat({
  ply: 108,
  tStart: 34.480,
  tLand: 34.880,   // 400ms heavy pawn march d2->d1
  morphEnd: 35.300, // +420ms Pawn->Queen crown morph
  holdUntil: 35.950,
  headline: '54... d1=Q',
  subline: 'GUKESH PROMOTES A SECOND QUEEN!',
  mood: 'danger',
  zoom: 1.07,
  arrows: [{ from: 'd2', to: 'd1', color: '#EF4444' }],
  flash: 'gold',
});

// Ply 109 (55. Nxg5+ — EXACT Chess.com MISS X, -1.09, BEST WAS 55. Qxd1!)
addStoryBeat({
  ply: 109,
  tStart: 36.010,
  tLand: 36.350,   // 340ms Knight arc e6->g5
  holdUntil: 37.600, // 1.25s clear hold
  headline: '55. Nxg5+',
  subline: 'CHESS.COM MISS — SINDAROV MISSED 55. Qxd1!',
  mood: 'miss',
  zoom: 1.02,      // Keep FULL 8x8 board 100% unclipped so d7->d1 BEST Qxd1 arrow is crystal clear!
  showBestArrow: true,
  arrows: [{ from: 'e6', to: 'g5', color: '#FF7769' }],
});

// Ply 110 (55... hxg5 — Best)
addStoryBeat({
  ply: 110,
  tStart: 37.660,
  tLand: 37.960,
  holdUntil: 38.290,
  headline: '55... hxg5',
  subline: "WHITE'S KNIGHT FALLS — TWO QUEENS RULE THE BOARD",
  mood: 'danger',
  zoom: 1.04,
  arrows: [{ from: 'h6', to: 'g5', color: '#EF4444' }],
});

// Ply 111 (56. Qxd1 — Exact Drop #4 at 38.754s! Full-screen white flash impact!)
addStoryBeat({
  ply: 111,
  tStart: T_QXD1_START, // 38.354 (400ms full-file sweep d7->d1)
  tLand: T_QXD1_LAND,   // 38.754 (Drop #4!)
  holdUntil: 40.100,    // 1.35s hold
  headline: '56. Qxd1',
  subline: 'THE NEW QUEEN IS DESTROYED ON d1!',
  mood: 'hero',
  zoom: 1.07,
  arrows: [{ from: 'd7', to: 'd1', color: '#10B981' }],
  flash: 'white',
});

// Ply 112 (56... Qe4+? — EXACT Chess.com MISTAKE ?, -1.09 -> -0.29, BEST WAS 56... Bf8!)
addStoryBeat({
  ply: 112,
  tStart: 40.160,
  tLand: 40.480,   // 320ms Queen glide e5->e4
  holdUntil: 42.200, // 1.72s hold
  headline: '56... Qe4+?',
  subline: 'MISTAKE — GUKESH MISSES 56... Bf8 (-1.09 → -0.29)',
  mood: 'mistake',
  zoom: 1.02,      // Keep FULL 8x8 board 100% unclipped so g7->f8 BEST Bf8 arrow is crystal clear!
  showBestArrow: true,
  arrows: [{ from: 'e5', to: 'e4', color: '#E6912C' }],
});

// ── ACT 5: THE 4 GREAT DEFENSES & TIME-TROUBLE CLIMAX (42.26s -> 53.197s) ──
// Ply 113 (57. f3! — Great)
addStoryBeat({
  ply: 113,
  tStart: 42.260,
  tLand: 42.520,
  holdUntil: 43.100,
  headline: '57. f3!',
  subline: 'GREAT MOVE — ICE-COLD BLOCKADE',
  mood: 'great',
  zoom: 1.05,
  arrows: [{ from: 'f2', to: 'f3', color: '#38BDF8' }],
});

// Ply 114 (57... Qd4)
schedule.push({
  ply: 114, tStart: 43.160, tLand: 43.400, tier: 'flow',
  chapterHeadline: '57. f3!', chapterSubline: 'GREAT MOVE — ICE-COLD BLOCKADE', chapterMood: 'great',
});

// Ply 115 (58. Qc2+! — Great)
addStoryBeat({
  ply: 115,
  tStart: 43.460,
  tLand: 43.720,
  holdUntil: 44.320,
  headline: '58. Qc2+!',
  subline: 'GREAT MOVE — FORCES THE BLACK KING BACK',
  mood: 'great',
  zoom: 1.05,
  arrows: [{ from: 'd1', to: 'c2', color: '#38BDF8' }],
});

// Ply 116 (58... Kh6)
schedule.push({
  ply: 116, tStart: 44.380, tLand: 44.620, tier: 'flow',
  chapterHeadline: '58. Qc2+!', chapterSubline: 'GREAT MOVE — FORCES THE BLACK KING BACK', chapterMood: 'great',
});

// Ply 117 (59. h4! — Great, lands right on Drop #5 = 45.465s!)
addStoryBeat({
  ply: 117,
  tStart: T_H4_START, // 45.185
  tLand: T_H4_LAND,   // 45.465 (Drop #5!)
  holdUntil: 46.125,
  headline: '59. h4!',
  subline: "GREAT MOVE — SHATTERS BLACK'S KING SHIELD!",
  mood: 'great',
  zoom: 1.06,
  arrows: [{ from: 'h3', to: 'h4', color: '#38BDF8' }],
  flash: 'subtle',
});

addFlowRange(118, 126, 46.185, 47.580, {
  headline: 'TIME SCRAMBLE',
  subline: 'BOTH PLAYERS UNDER 7 MINUTES IN GENEVA',
  mood: 'danger',
}, 0.140);

// >>> AUTHENTIC TIME-TROUBLE CUTAWAY (T_TT_ZOOM_IN 47.620s -> T_TT_START 47.926s -> T_TT_END 50.318s) <<<
// Clock Zoom-Through into Burning FIDE Countdown Ring (06:49 -> 02:20)!

// Ply 127 (64. Kf1! — Great, launches right after clock pull-back to board!)
addStoryBeat({
  ply: 127,
  tStart: Number((T_TT_END + 0.14).toFixed(3)), // 50.458
  tLand: Number((T_TT_END + 0.42).toFixed(3)),  // 50.738
  holdUntil: Number((T_TT_END + 1.02).toFixed(3)), // 51.338
  headline: '64. Kf1!',
  subline: 'FORTRESS LOCKED — THE CROWN IS SECONDS AWAY',
  mood: 'great',
  zoom: 1.05,
  arrows: [{ from: 'g2', to: 'f1', color: '#10B981' }],
});

addFlowRange(128, 136, Number((T_TT_END + 1.08).toFixed(3)), 52.080, {
  headline: 'PERPETUAL CHECKS',
  subline: 'ZERO ERRORS IN EXTREME TIME TROUBLE',
  mood: 'emerald',
}, 0.085);

// Ply 137 (69. Kf2 — Draw Agreed 1/2 - 1/2!)
addStoryBeat({
  ply: 137,
  tStart: 52.120,
  tLand: 52.340,
  holdUntil: T_OUTRO_START,
  headline: '½ – ½',
  subline: 'DRAW AGREED • 69 MOVES • 97.7% ACCURACY',
  mood: 'gold',
  zoom: 1.02,
  arrows: [{ from: 'f1', to: 'f2', color: '#F5C542' }],
});

// ── STRICT VERIFICATION ──
if (schedule.length !== 137) throw new Error(`Expected 137 plies, got ${schedule.length}`);
for (let i = 0; i < schedule.length; i++) {
  const s = schedule[i];
  if (!(s.tStart < s.tLand)) throw new Error(`Invalid ply ${s.ply}: tStart >= tLand`);
  if (i > 0 && !(s.tStart > schedule[i - 1].tLand)) {
    throw new Error(`Overlap at ply ${s.ply}: tStart=${s.tStart} <= prev.tLand=${schedule[i - 1].tLand}`);
  }
  if (s.ply === 99 && !(s.tStart >= T_PUZZLE_END)) {
    throw new Error(`Puzzle overlap with ply 99`);
  }
  if (s.ply === 126 && !(s.tLand < T_TT_ZOOM_IN_START)) {
    throw new Error(`Ply 126 (tLand=${s.tLand}) overlaps Time-Trouble zoom-in (${T_TT_ZOOM_IN_START})`);
  }
  if (s.ply === 127 && !(s.tStart > T_TT_END)) {
    throw new Error(`Ply 127 starts before Time-Trouble cutaway ends`);
  }
}
if (schedule[136].tLand >= T_OUTRO_SWEEP_START) {
  throw new Error(`Final ply overlaps Outro sweep start`);
}

// Encode pieces & stage asset paths
const pieceUris = {};
for (const code of ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP']) {
  const svg = fs.readFileSync(path.join(ROOT, 'assets', 'pieces', `${code}.svg`), 'utf8');
  pieceUris[code] = 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
}
const relUri = (rel) => '../' + rel;

const timeline = {
  meta: {
    version: 'v11_geneva_cinema',
    width: 1080,
    height: 1920,
    fps: FPS,
    duration: DURATION,
    totalFrames: TOTAL_FRAMES,
    whiteName: 'JAVOKHIR SINDAROV',
    whiteShort: 'SINDAROV',
    whiteFlag: 'UZB',
    whiteRating: '2782',
    whiteAccuracy: cc.whiteAccuracy,
    blackName: 'GUKESH DOMMARAJU',
    blackShort: 'GUKESH',
    blackFlag: 'IND',
    blackRating: '2710',
    blackAccuracy: cc.blackAccuracy,
    engineName: 'Chess.com Game Review',
    minDepth: cc.minDepth,
    maxDepth: cc.maxDepth,
    counts: cc.counts,
    whiteCounts: cc.whiteCounts,
    blackCounts: cc.blackCounts,
    event: 'WORLD CHESS CHAMPIONSHIP 2026 • GAME 13',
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
    introGukesh: T_INTRO_GUKESH,
    gukeshCallout: T_GUKESH_CALLOUT,
    vsSplitStart: T_VS_SPLIT_START,
    vsPartStart: T_VS_PART_START,
    boardIn: T_BOARD_IN,
    drop2: T_DROP2,
    puzzleStart: T_PUZZLE_START,
    count3: T_COUNT_3,
    count2: T_COUNT_2,
    count1: T_COUNT_1,
    puzzleEnd: T_PUZZLE_END,
    nxe6Start: T_NXE6_START,
    nxe6Land: T_NXE6_LAND,
    qxd1Start: T_QXD1_START,
    qxd1Land: T_QXD1_LAND,
    h4Start: T_H4_START,
    h4Land: T_H4_LAND,
    ttZoomInStart: T_TT_ZOOM_IN_START,
    ttStart: T_TT_START,
    ttZoomOutStart: T_TT_ZOOM_OUT_START,
    ttEnd: T_TT_END,
    outroSweepStart: T_OUTRO_SWEEP_START,
    outroStart: T_OUTRO_START,
    outroCrownWipeStart: T_OUTRO_CROWN_WIPE_START,
    outroCrown: T_OUTRO_CROWN,
  },
  assets: {
    sindarovIntro: relUri('assets/salesforce_fide/sindarov-p1.jpg'),
    gukeshIntro: relUri('assets/salesforce_fide/gukesh-p1.jpg'),
    sindarovBoard: relUri('assets/salesforce_fide/sindarov-p3.jpg'),
    sindarovCrisis: relUri('assets/salesforce_fide/sindarov-p2.jpg'),
    gukeshBoard: relUri('assets/salesforce_fide/gukesh-p3.jpg'),
    gukeshTimeTrouble: relUri('assets/salesforce_fide/gukesh-p2.jpg'),
    handshakePhoto: relUri('assets/fide_g13/WCM-2026-D13-Handshake.jpg'),
    closingPhoto: relUri('assets/fide_g13/WCM-2026-Closing.jpg'),
    firstMovePhoto: relUri('assets/fide_g13/WCM-2026-D13-First-Move.jpg'),
    venueBlur: relUri('assets/fide_g13/venue_g13_blurred.jpg'),
  },
  pieceUris,
  beats: beatsData.beats,
  heroHits: beatsData.hero_hits,
  drops: beatsData.drops,
  states,
  schedule,
};

fs.writeFileSync(OUT_PATH, JSON.stringify(timeline, null, 2));
console.log(`Saved V11 Geneva Cinema Timeline -> ${OUT_PATH}`);
console.log(`137 plies verified monotonic | Duration=${DURATION}s (${TOTAL_FRAMES} frames)`);
console.log('Key Story Anchors & Transition Syncs:');
console.log(`  Intro Wipe: ${T_INTRO_GUKESH}s | VS Split: ${T_VS_SPLIT_START}s | Parting: ${T_VS_PART_START}s | Board Drop #1: ${T_BOARD_IN}s`);
console.log(`  Puzzle: ${T_PUZZLE_START}s [3@${T_COUNT_3}s, 2@${T_COUNT_2}s, 1@${T_COUNT_1}s] -> 50. Nxe6 land (Drop #3): ${T_NXE6_LAND}s`);
console.log(`  56. Qxd1 land (Drop #4): ${T_QXD1_LAND}s | 59. h4! land (Drop #5): ${T_H4_LAND}s`);
console.log(`  Time-Trouble Zoom: ${T_TT_ZOOM_IN_START}s -> ${T_TT_START}s .. ${T_TT_ZOOM_OUT_START}s -> ${T_TT_END}s`);
console.log(`  Outro: Sweep ${T_OUTRO_SWEEP_START}s -> 6A @ ${T_OUTRO_START}s | Crown Wipe ${T_OUTRO_CROWN_WIPE_START}s -> 6B @ ${T_OUTRO_CROWN}s`);
