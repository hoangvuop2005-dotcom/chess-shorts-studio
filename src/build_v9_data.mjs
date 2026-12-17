#!/usr/bin/env node
/**
 * build_v9_data.mjs
 * Builds the 52.0s V9 — 100% EXACT Chess.com Game Review Edition for Game 13 (Sindarov 2782 vs Gukesh 2710).
 *
 * Uses the user-supplied authentic Chess.com Game Review export (out/game13_chesscom_exact.json):
 * - 100% exact Chess.com evals, per-ply depths (D16..D58), PV1 best moves, and 10-tier classifications
 * - 100% authentic FIDE tournament clocks on every single ply (live countdown on both player strips!)
 * - Exact climax choreography:
 *     ply 9   (5. d4)      -> End of Opening Book wave (exact Chess.com book cutoff!)
 *     ply 85  (43. Qb5!)   -> Great Move zoom
 *     ply 99  (50. Nxe6)   -> 1.85s backwards-spinning clock cutaway (real match clock burn 36:35 -> 22:07)
 *                             cutting back 0.22s BEFORE 0.42s visible d8->e6 Knight flight!
 *     ply 108 (54... d1=Q) -> Smooth 0.60s pre-pan + 0.40s pawn march + 0.42s Pawn->Queen Morph!
 *     ply 109 (55. Nxg5+)  -> Exact Chess.com MISS (✕, -1.09, BEST Qxd1 arrow!)
 *     ply 111 (56. Qxd1)   -> Crisp portrait cutaway -> cuts back 0.24s BEFORE 0.42s d7->d1 Queen sweep!
 *     ply 112 (56... Qe4+) -> Exact Chess.com MISTAKE (?, -1.09 -> -0.29, dashed emerald BEST Bf8 arrow!)
 */
import fs from 'fs';
import path from 'path';
import { Chess } from 'chess.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const PGN_PATH = path.join(ROOT, 'out/game13_pgn_only.json');
const CC_PATH = path.join(ROOT, 'out/game13_chesscom_exact.json');
const BEAT_PATH = path.join(ROOT, 'out/ignis_beat_map_52s.json');
const OUT_PATH = path.join(ROOT, 'out/v9_timeline.json');

const FPS = 30;
const DURATION = 52.0;
const TOTAL_FRAMES = Math.round(DURATION * FPS);

const pgnDoc = JSON.parse(fs.readFileSync(PGN_PATH, 'utf8'));
const cc = JSON.parse(fs.readFileSync(CC_PATH, 'utf8'));
const beatsData = JSON.parse(fs.readFileSync(BEAT_PATH, 'utf8'));

const allBeats = beatsData.beats.map((b) => b.t_sec);
const allHits = beatsData.hero_hits.map((h) => h.t_sec);

function snapTo(t, list, maxDelta = 0.24) {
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

// 1. Replay PGN legally with chess.js & fuse exact Chess.com per-ply data + real clocks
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

// 2. Beat-Locked 52.0s Anchors from Ignis Beat Map
const drops = beatsData.drops;
const T_INTRO_SPLIT = snapTo(1.56, allBeats, 0.22);
const T_BOARD_IN = drops[0].t_sec;       // Drop #1 (~3.529s)
const T_STAT_FLASH = drops[1].t_sec;     // Drop #2 (~12.098s)
const T_QB5_LAND = drops[2].t_sec;       // Drop #3 (~18.855s — 43. Qb5! Great Move)
const T_NXE6_LAND = drops[3].t_sec;      // Drop #4 (~27.469s — 50. Nxe6 Best Move)

// Move 50: 1.85s real-clock spin cutaway -> cuts back 0.22s BEFORE 0.42s visible d8->e6 Knight flight!
const T_NXE6_START = Number((T_NXE6_LAND - 0.42).toFixed(3));
const T_NXE6_CUT_END = Number((T_NXE6_START - 0.22).toFixed(3));
const T_NXE6_CUT_START = Number((T_NXE6_CUT_END - 1.85).toFixed(3));

// Move 54 (54... d1=Q): Smooth 0.60s pre-pan -> 0.40s pawn march -> 0.42s Pawn->Queen Morph!
const T_PROMO_PAN_START = 31.650;
const T_PROMO_START = 32.250;
const T_PROMO_LAND = 32.650;
const T_PROMO_MORPH_END = 33.070;
const T_PROMO_HOLD_UNTIL = 33.620;

// Move 55: 55. Nxg5+ (EXACT Chess.com MISS ✕ -1.09, BEST Qxd1!) -> 55... hxg5
const T_NXG5_START = 33.680;
const T_NXG5_LAND = 33.980;
const T_NXG5_HOLD = 34.480;
const T_HXG5_START = 34.540;
const T_HXG5_LAND = 34.760;

// Move 56 (56. Qxd1): Crisp portrait cutaway (1.02s) -> cuts back 0.24s BEFORE 0.42s d7->d1 Queen sweep!
const T_QXD1_CUT_START = Number((T_HXG5_LAND + 0.24).toFixed(3)); // 35.000
const T_QXD1_CUT_END = Number((T_QXD1_CUT_START + 1.02).toFixed(3)); // 36.020
const T_QXD1_START = Number((T_QXD1_CUT_END + 0.24).toFixed(3)); // 36.260
let T_QXD1_LAND = snapTo(T_QXD1_START + 0.42, allHits, 0.16);
if (T_QXD1_LAND < T_QXD1_START + 0.36) T_QXD1_LAND = Number((T_QXD1_START + 0.42).toFixed(3));

// Move 56... Qe4+ (EXACT Chess.com MISTAKE ? -1.09 -> -0.29, BEST WAS 56... Bf8!)
const T_QE4_START = Number((T_QXD1_LAND + 0.90).toFixed(3));
const T_QE4_LAND = Number((T_QE4_START + 0.28).toFixed(3));
const T_QE4_HOLD = Number((T_QE4_LAND + 0.92).toFixed(3));

const T_PERPETUAL_DROP = drops[4].t_sec; // Drop #5 (~40.867s)
const T_OUTRO_START = snapTo(43.65, allBeats, 0.24);
const T_FLAG_CUT = snapTo(46.50, allBeats, 0.24);
const T_TROPHY_CUT = snapTo(49.25, allBeats, 0.24);

const CLS_TITLE = {
  book: 'BOOK MOVE',
  brilliant: 'BRILLIANT !!',
  great: 'GREAT MOVE !',
  best: 'BEST MOVE ★',
  excellent: 'EXCELLENT MOVE',
  good: 'GOOD MOVE',
  inaccuracy: 'INACCURACY ?!',
  mistake: 'MISTAKE ?',
  miss: 'MISS ✕',
  blunder: 'BLUNDER ??',
};
const CLS_COLOR = {
  book: '#A88865',
  brilliant: '#1BADA6',
  great: '#38BDF8',
  best: '#81B64C',
  excellent: '#63B346',
  good: '#95B776',
  inaccuracy: '#F7C631',
  mistake: '#E6912C',
  miss: '#FF7769',
  blunder: '#CA3431',
};

// 3. Build monotonic schedule (plies 1..137)
const schedule = [];
function addRange(plyStart, plyEnd, tStart, tEnd, durFrac = 0.72) {
  const count = plyEnd - plyStart + 1;
  if (count <= 0) return;
  const step = (tEnd - tStart) / count;
  for (let i = 0; i < count; i++) {
    const ply = plyStart + i;
    const t0 = Number((tStart + i * step).toFixed(3));
    const animDur = Number(Math.min(0.28, Math.max(0.08, step * durFrac)).toFixed(3));
    const extra = ply === 54 ? { tier: 'pressure_shift' } : { tier: 'blitz' };
    schedule.push({
      ply,
      tStart: t0,
      tLand: Number((t0 + animDur).toFixed(3)),
      ...extra,
    });
  }
}

// Plies 1..84: kinetic Opening & Middlegame
addRange(1, 84, T_BOARD_IN + 0.14, T_QB5_LAND - 0.50, 0.74);

// Exact Chess.com end of Opening Book = ply 9 (5. d4)!
const ply9 = schedule.find((s) => s.ply === 9);
const T_OPEN_END_START = ply9 ? Number((ply9.tLand + 0.02).toFixed(3)) : 5.20;
const T_OPEN_END_FINISH = Number((T_OPEN_END_START + 0.90).toFixed(3));

// Ply 85 (43. Qb5! — Chess.com GREAT MOVE)
const st85 = states[85];
schedule.push({
  ply: 85,
  tStart: Number((T_QB5_LAND - 0.36).toFixed(3)),
  tLand: T_QB5_LAND,
  tier: 'turning_2d_zoom',
  zoom: 1.52,
  tiltDeg: -2.4,
  focusSq: 'b5',
  badge: '43. Qb5!',
  subBadge: 'ONLY MOVE TO HOLD 0.00',
  clsTag: 'GREAT',
  accent: CLS_COLOR.great,
  holdUntil: Number((T_QB5_LAND + 0.88).toFixed(3)),
});

// Plies 86..98: rhythmic endgame squeeze
addRange(86, 98, T_QB5_LAND + 0.94, T_NXE6_CUT_START - 0.20, 0.58);

// Ply 99 (50. Nxe6 — Chess.com BEST D55! Only move; PV2 is -7.47!)
// Real tournament clock burn on cutaway: Sindarov 36:35 -> 22:07 (exact real clock at move 50!)
const st99 = states[99];
schedule.push({
  ply: 99,
  tStart: T_NXE6_START,
  tLand: T_NXE6_LAND,
  tier: 'turning_2d_cutaway',
  cutawayStart: T_NXE6_CUT_START,
  cutawayEnd: T_NXE6_CUT_END,
  cutawayPlayer: 'sindarov',
  cutawayTitle: 'ONLY MOVE',
  cutawaySub: 'SINDAROV • 22:07 LEFT • PV2 IS -7.47',
  hasClockSpin: true,
  clockStartSec: 2195, // 36:35 (real clock at move 40)
  clockEndSec: 1327,   // 22:07 (exact real clock at 50. Nxe6!)
  zoom: 1.48,
  tiltDeg: 2.4,
  focusFromSq: 'd8',
  focusSq: 'e6',
  badge: '50. Nxe6',
  subBadge: 'ONLY MOVE (D55) • d8 → e6',
  clsTag: st99.classification.toUpperCase(),
  accent: '#38BDF8',
  holdUntil: Number((T_NXE6_LAND + 0.92).toFixed(3)),
});

// Plies 100..107
addRange(100, 107, T_NXE6_LAND + 0.98, T_PROMO_PAN_START - 0.08, 0.60);

// Ply 108 (54... d1=Q — Chess.com BEST D46! Smooth pre-pan + 0.40s march + 0.42s Pawn->Queen Morph!)
schedule.push({
  ply: 108,
  prePanStart: T_PROMO_PAN_START,
  tStart: T_PROMO_START,
  tLand: T_PROMO_LAND,
  morphEnd: T_PROMO_MORPH_END,
  holdUntil: T_PROMO_HOLD_UNTIL,
  tier: 'turning_2d_promo',
  zoom: 1.56,
  tiltDeg: -2.8,
  focusFromSq: 'd2',
  focusSq: 'd1',
  badge: '54... d1=Q',
  subBadge: 'SECOND QUEEN PROMOTED!',
  clsTag: states[108].classification.toUpperCase(),
  accent: '#EF4444',
});

// Ply 109 (55. Nxg5+ — EXACT Chess.com MISS ✕ -1.09, BEST WAS 55. Qxd1!)
schedule.push({
  ply: 109,
  tStart: T_NXG5_START,
  tLand: T_NXG5_LAND,
  tier: 'tactical_check',
  showBestArrow: true,
  zoom: 1.32,
  tiltDeg: 1.4,
  focusSq: 'g5',
  badge: '55. Nxg5+',
  subBadge: 'EVAL -1.09 • BEST WAS 55. Qxd1',
  clsTag: states[109].classification.toUpperCase(),
  accent: CLS_COLOR.miss,
  holdUntil: T_NXG5_HOLD,
});

// Ply 110 (55... hxg5 — BEST)
schedule.push({
  ply: 110,
  tStart: T_HXG5_START,
  tLand: T_HXG5_LAND,
  tier: 'tactical',
});

// Ply 111 (56. Qxd1 — Chess.com BEST D21! Crisp portrait cutaway -> visible d7->d1 Queen sweep!)
const st111 = states[111];
schedule.push({
  ply: 111,
  tStart: T_QXD1_START,
  tLand: T_QXD1_LAND,
  tier: 'turning_2d_cutaway',
  cutawayStart: T_QXD1_CUT_START,
  cutawayEnd: T_QXD1_CUT_END,
  cutawayPlayer: 'climax',
  cutawayTitle: 'THE NEW QUEEN FALLS',
  cutawaySub: 'SINDAROV ANSWERS 56. Qxd1',
  cutawayBadge: '56. Qxd1',
  hasClockSpin: false,
  zoomStart: 1.24,
  zoom: 1.60,
  tiltDeg: 2.6,
  focusFromSq: 'd7',
  focusSq: 'd1',
  badge: '56. Qxd1',
  subBadge: 'PROMOTED QUEEN SHATTERED (d7 → d1)',
  clsTag: st111.classification.toUpperCase(),
  accent: '#10B981',
  holdUntil: Number((T_QXD1_LAND + 0.84).toFixed(3)),
});

// Ply 112 (56... Qe4+ — EXACT Chess.com MISTAKE ? -1.09 -> -0.29, BEST WAS 56... Bf8!)
const st112 = states[112];
schedule.push({
  ply: 112,
  tStart: T_QE4_START,
  tLand: T_QE4_LAND,
  tier: 'turning_2d_miss',
  showBestArrow: true,
  zoom: 1.32,
  tiltDeg: -1.6,
  focusSq: 'f6',
  badge: '56... Qe4+?',
  subBadge: `EVAL -1.09 → -0.29 • BEST WAS 56... ${st112.bestSan}`,
  clsTag: st112.classification.toUpperCase(),
  accent: CLS_COLOR.mistake,
  holdUntil: T_QE4_HOLD,
});

// Plies 113..137: Final Great Moves (57. f3!, 58. Qc2+!, 59. h4!, 64. Kf1!) & Perpetual Draw Clinch!
addRange(113, 137, Number((T_QE4_HOLD + 0.06).toFixed(3)), Number((T_OUTRO_START - 0.35).toFixed(3)), 0.70);

// Strict schedule verification
if (schedule.length !== 137) throw new Error(`Expected 137 plies, got ${schedule.length}`);
for (let i = 0; i < schedule.length; i++) {
  const s = schedule[i];
  if (!(s.tStart < s.tLand)) throw new Error(`Invalid timing at ply ${s.ply}: ${s.tStart} >= ${s.tLand}`);
  if (i > 0 && !(s.tStart > schedule[i - 1].tLand)) {
    throw new Error(`Overlap between ply ${schedule[i - 1].ply} (${schedule[i - 1].tLand}) and ply ${s.ply} (${s.tStart})`);
  }
  if (s.cutawayEnd && !(s.cutawayEnd <= s.tStart - 0.18)) {
    throw new Error(`Cutaway does not exit early enough on ply ${s.ply}`);
  }
}

const pieceUris = {};
for (const code of ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP']) {
  const svg = fs.readFileSync(path.join(ROOT, 'assets', 'pieces', `${code}.svg`), 'utf8');
  pieceUris[code] = 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
}
const toUri = (rel) => 'file://' + path.resolve(ROOT, rel);

const timeline = {
  meta: {
    version: 'v9_chesscom_exact_viral',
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
    engineLabel: 'CHESS.COM',
    minDepth: cc.minDepth,
    medianDepth: cc.medianDepth,
    maxDepth: cc.maxDepth,
    counts: cc.counts,
    whiteCounts: cc.whiteCounts,
    blackCounts: cc.blackCounts,
    event: 'SALESFORCE FIDE WORLD CHAMPIONSHIP 2026 • GAME 13',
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
    introSplitCut: T_INTRO_SPLIT,
    boardIn: T_BOARD_IN,
    openingEndStart: T_OPEN_END_START,
    openingEndFinish: T_OPEN_END_FINISH,
    statFlash: T_STAT_FLASH,
    qb5Land: T_QB5_LAND,
    nxe6CutStart: T_NXE6_CUT_START,
    nxe6CutEnd: T_NXE6_CUT_END,
    nxe6Start: T_NXE6_START,
    nxe6Land: T_NXE6_LAND,
    promoPanStart: T_PROMO_PAN_START,
    promoStart: T_PROMO_START,
    promoLand: T_PROMO_LAND,
    promoMorphEnd: T_PROMO_MORPH_END,
    qxd1CutStart: T_QXD1_CUT_START,
    qxd1CutEnd: T_QXD1_CUT_END,
    qxd1Start: T_QXD1_START,
    qxd1Land: T_QXD1_LAND,
    qe4Land: T_QE4_LAND,
    perpetualDrop: T_PERPETUAL_DROP,
    outroStart: T_OUTRO_START,
    flagCut: T_FLAG_CUT,
    trophyCut: T_TROPHY_CUT,
  },
  assets: {
    sindarovOpen: toUri('assets/salesforce_fide/sindarov-p3.jpg'),
    gukeshOpen: toUri('assets/salesforce_fide/gukesh-p3.jpg'),
    sindarovMid: toUri('assets/salesforce_fide/sindarov-p1.jpg'),
    gukeshMid: toUri('assets/salesforce_fide/gukesh-p1.jpg'),
    sindarovCrisis: toUri('assets/salesforce_fide/sindarov-p2.jpg'),
    gukeshCrisis: toUri('assets/salesforce_fide/gukesh-p2.jpg'),
    climaxPortrait: toUri('assets/salesforce_fide/sindarov-g2.jpg'),
    gukeshChair: toUri('assets/salesforce_fide/gukesh-g2.jpg'),
    duelWide: toUri('assets/fide_g13/WCM-2026-D13-Sindarov-Gukesh-01.jpg'),
    handshakePhoto: toUri('assets/fide_g13/WCM-2026-D13-Handshake.jpg'),
    flagPhoto: toUri('assets/fide_g13/WCM-2026-D13-Sindarov.jpg'),
    trophyPhoto: toUri('assets/fide_g13/WCM-2026-Closing.jpg'),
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
console.log(`Saved V9 Exact Chess.com timeline -> ${OUT_PATH}`);
console.log(`Schedule monotonic OK (137 plies, 52.0s @ 30fps)`);
console.log('Key Turning Points:');
for (const s of schedule.filter((x) => x.tier && (x.tier.startsWith('turning') || x.tier === 'tactical_check'))) {
  const st = states[s.ply];
  console.log(`  ply ${s.ply}: ${s.badge} (${s.tier}) cls=${st.classification} d=${st.depth} eval=${st.evalPawns} best=${st.bestSan} cut=${s.cutawayStart ?? '-'}..${s.cutawayEnd ?? '-'} move=${s.tStart}->${s.tLand}`);
}
