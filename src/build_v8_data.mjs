#!/usr/bin/env node
/**
 * build_v8_data.mjs
 * Builds the 52.0s V8 SF19 D24 Viral Prestige Timeline for Game 13 (Sindarov vs Gukesh).
 *
 * All 7 user fixes baked cleanly into data & choreography:
 * 1. Official Stockfish 19 depth-24 analysis (out/game13_sf19_d24.json) — unbiased CAPS2 10-tier taxonomy.
 * 2. Official WCC 2026 ratings (Sindarov 2782 vs Gukesh 2710).
 * 3. Diverse authentic FIDE Game 13 & Championship photography (10+ distinct photos, zero landscape center-crop).
 * 4. Move 50 (50. Nxe6!): 1.85s cutaway with backwards-spinning clock, cutting BACK to 2D board 0.22s BEFORE
 *    the 0.42s visible d8->e6 Knight flight!
 * 5. Move 54 (54... d1=Q): 0.58s smooth camera pre-pan onto d2-d1 BEFORE pawn moves -> 0.40s pawn march ->
 *    0.42s true Pawn-to-Queen Morph + crown burst!
 * 6. Move 56 (56. Qxd1!): crisp portrait cutaway (sindarov-g2.jpg, NO cropped chessboard!) -> cuts back 0.24s
 *    BEFORE White Queen sweeps down d7->d1 over 0.42s -> shatter explosion on d1!
 * 7. Full Chess.com 10-tier classification badges & data-driven 56... Qe4+ miss/mistake arrow if flagged by SF19.
 */
import fs from 'fs';
import path from 'path';
import { Chess } from 'chess.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const PGN_PATH = path.join(ROOT, 'out/game13_pgn_only.json');
const SF_PATH = path.join(ROOT, 'out/game13_sf19_d24.json');
const BEAT_PATH = path.join(ROOT, 'out/ignis_beat_map_52s.json');
const OUT_PATH = path.join(ROOT, 'out/v8_timeline.json');

const FPS = 30;
const DURATION = 52.0;
const TOTAL_FRAMES = Math.round(DURATION * FPS);

const pgnDoc = JSON.parse(fs.readFileSync(PGN_PATH, 'utf8'));
const sf = JSON.parse(fs.readFileSync(SF_PATH, 'utf8'));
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

// 1. Replay PGN legally with chess.js & fuse SF19 D24 per-ply data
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
  epLoss: 0,
  epGap: 0,
  bestUci: null,
  bestSan: null,
  depth: sf0 ? sf0.depth : 24,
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
    epLoss: sfPly.epLoss ?? 0,
    epGap: sfPly.epGap ?? 0,
    bestUci: sfPly.bestUci || null,
    bestSan: sfPly.bestSan || null,
    depth: sfPly.depth ?? 24,
    accuracy: sfPly.accuracy ?? 96,
    pieces: boardToPieces(replay),
  });
}

// 2. Beat-Locked 52.0s Anchors from Ignis Beat Map
const drops = beatsData.drops;
const T_INTRO_SPLIT = snapTo(1.56, allBeats, 0.22);
const T_BOARD_IN = drops[0].t_sec;       // Drop #1 (~3.529s)
const T_STAT_FLASH = drops[1].t_sec;     // Drop #2 (~12.098s)
const T_QB5_LAND = drops[2].t_sec;       // Drop #3 (~18.855s — 43. Qb5)
const T_NXE6_LAND = drops[3].t_sec;      // Drop #4 (~27.469s — 50. Nxe6)

// Move 50: 0.42s visible Knight flight d8->e6 BEFORE landing on Drop #4!
// Cutaway ends 0.22s BEFORE Knight starts flying!
const T_NXE6_START = Number((T_NXE6_LAND - 0.42).toFixed(3));
const T_NXE6_CUT_END = Number((T_NXE6_START - 0.22).toFixed(3));
const T_NXE6_CUT_START = Number((T_NXE6_CUT_END - 1.85).toFixed(3)); // Full 1.85s clock-spin cutaway!

// Move 54 (54... d1=Q): Smooth 0.58s camera pre-pan -> 0.40s pawn march -> 0.42s Pawn->Queen morph!
const T_PROMO_PAN_START = 31.720;
const T_PROMO_START = 32.320;
const T_PROMO_LAND = 32.720;
const T_PROMO_MORPH_END = 33.140;
const T_PROMO_HOLD_UNTIL = 33.760;

// Move 55
const T_NXG5_START = 33.820;
const T_NXG5_LAND = 34.120;
const T_HXG5_START = 34.480;
const T_HXG5_LAND = 34.720;

// Move 56 (56. Qxd1!): Crisp portrait cutaway (1.06s) -> cuts back 0.24s BEFORE White Queen sweeps d7->d1 (0.42s)!
const T_QXD1_CUT_START = Number((T_HXG5_LAND + 0.28).toFixed(3)); // 35.000
const T_QXD1_CUT_END = Number((T_QXD1_CUT_START + 1.06).toFixed(3)); // 36.060
const T_QXD1_START = Number((T_QXD1_CUT_END + 0.24).toFixed(3)); // 36.300
let T_QXD1_LAND = snapTo(T_QXD1_START + 0.42, allHits, 0.16);
if (T_QXD1_LAND < T_QXD1_START + 0.36) T_QXD1_LAND = Number((T_QXD1_START + 0.42).toFixed(3));

const T_PERPETUAL_DROP = drops[4].t_sec; // Drop #5 (~40.867s)
const T_OUTRO_START = snapTo(43.65, allBeats, 0.24);
const T_FLAG_CUT = snapTo(46.50, allBeats, 0.24);
const T_TROPHY_CUT = snapTo(49.25, allBeats, 0.24);

// Data-driven check for ply 112 (56... Qe4+ vs best move e.g. Bf8)
const st112 = states[112];
const highlightPly112 = st112 && (
  ['miss', 'mistake', 'blunder', 'inaccuracy'].includes(st112.classification) ||
  st112.epLoss >= 7.5 ||
  (st112.bestSan && st112.bestSan !== st112.san && st112.epGap >= 8.0)
);

// Helper to create human classification subbadge
const CLS_TITLE = {
  book: 'BOOK MOVE',
  brilliant: 'BRILLIANT !!',
  great: 'GREAT ONLY-MOVE',
  best: 'BEST ENGINE MOVE',
  excellent: 'EXCELLENT MOVE',
  good: 'SOLID MOVE',
  inaccuracy: 'INACCURACY ?!',
  mistake: 'MISTAKE ?',
  miss: 'MISSED WIN ✕',
  blunder: 'BLUNDER ??',
};
const CLS_COLOR = {
  book: '#A88865',
  brilliant: '#1BADA6',
  great: '#38BDF8',
  best: '#81B64C',
  excellent: '#96BC4B',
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

const ply18 = schedule.find((s) => s.ply === 18);
const T_OPEN_END_START = ply18 ? Number((ply18.tLand + 0.02).toFixed(3)) : 6.60;
const T_OPEN_END_FINISH = Number((T_OPEN_END_START + 0.94).toFixed(3));

// Ply 85 (43. Qb5)
const st85 = states[85];
schedule.push({
  ply: 85,
  tStart: Number((T_QB5_LAND - 0.36).toFixed(3)),
  tLand: T_QB5_LAND,
  tier: 'turning_2d_zoom',
  zoom: 1.52,
  tiltDeg: -2.4,
  focusSq: 'b5',
  badge: st85.moveLabel + (st85.classification === 'great' ? '!' : ''),
  subBadge: `${CLS_TITLE[st85.classification] || 'KEY MOVE'} • QUEEN COUNTERPLAY`,
  clsTag: st85.classification.toUpperCase(),
  accent: CLS_COLOR[st85.classification] || '#38BDF8',
  holdUntil: Number((T_QB5_LAND + 0.88).toFixed(3)),
});

// Plies 86..98: rhythmic endgame squeeze
addRange(86, 98, T_QB5_LAND + 0.94, T_NXE6_CUT_START - 0.20, 0.58);

// Ply 99 (50. Nxe6) — 1.85s clock-spin cutaway -> cuts back BEFORE 0.42s d8->e6 Knight flight!
const st99 = states[99];
schedule.push({
  ply: 99,
  tStart: T_NXE6_START,
  tLand: T_NXE6_LAND,
  tier: 'turning_2d_cutaway',
  cutawayStart: T_NXE6_CUT_START,
  cutawayEnd: T_NXE6_CUT_END,
  cutawayPlayer: 'sindarov',
  cutawayTitle: 'TIME SCRAMBLE',
  cutawaySub: 'SINDAROV • CLOCK BURNING DOWN',
  hasClockSpin: true,
  clockStartSec: 225, // 03:45
  clockEndSec: 15,    // 00:15
  zoom: 1.48,
  tiltDeg: 2.4,
  focusFromSq: 'd8',
  focusSq: 'e6',
  badge: st99.moveLabel + (st99.classification === 'great' ? '!' : ''),
  subBadge: `${CLS_TITLE[st99.classification] || 'KNIGHT STRIKE'} • d8 → e6`,
  clsTag: st99.classification.toUpperCase(),
  accent: CLS_COLOR[st99.classification] || '#38BDF8',
  holdUntil: Number((T_NXE6_LAND + 0.92).toFixed(3)),
});

// Plies 100..107: ends cleanly before prePanStart (31.720s)
addRange(100, 107, T_NXE6_LAND + 0.98, T_PROMO_PAN_START - 0.08, 0.60);

// Ply 108 (54... d1=Q) — smooth pre-pan + visible 0.40s pawn march + 0.42s Pawn->Queen morph!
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
  subBadge: 'PAWN PROMOTES TO SECOND QUEEN!',
  clsTag: states[108].classification.toUpperCase(),
  accent: '#EF4444',
});

// Ply 109 (55. Nxg5+)
schedule.push({
  ply: 109,
  tStart: T_NXG5_START,
  tLand: T_NXG5_LAND,
  tier: 'tactical_check',
  zoom: 1.32,
  tiltDeg: 1.4,
  focusSq: 'g5',
  badge: '55. Nxg5+',
  subBadge: 'IMMEDIATE COUNTER-CHECK!',
  clsTag: states[109].classification.toUpperCase(),
  accent: '#EF4444',
  holdUntil: Number((T_NXG5_LAND + 0.34).toFixed(3)),
});

// Ply 110 (55... hxg5)
schedule.push({
  ply: 110,
  tStart: T_HXG5_START,
  tLand: T_HXG5_LAND,
  tier: 'tactical',
});

// Ply 111 (56. Qxd1) — Crisp portrait cutaway (NO chessboard crop!) -> cuts back BEFORE 0.42s d7->d1 Queen sweep!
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
  badge: st111.moveLabel + (['great', 'brilliant'].includes(st111.classification) ? '!' : ''),
  subBadge: `${CLS_TITLE[st111.classification] || 'QUEEN CAPTURE'} • d7 → d1 SHATTER`,
  clsTag: st111.classification.toUpperCase(),
  accent: CLS_COLOR[st111.classification] || '#10B981',
  holdUntil: Number((T_QXD1_LAND + 0.92).toFixed(3)),
});

// Ply 112 (56... Qe4+): highlight with unbiased SF19 D24 classification + best move arrow if flagged!
let nextStart = Number((T_QXD1_LAND + 1.00).toFixed(3));
if (highlightPly112) {
  const missEnd = Number((nextStart + 0.28).toFixed(3));
  schedule.push({
    ply: 112,
    tStart: nextStart,
    tLand: missEnd,
    tier: 'turning_2d_miss',
    showBestArrow: true,
    zoom: 1.34,
    tiltDeg: -1.5,
    focusSq: 'e4',
    badge: st112.moveLabel,
    subBadge: `${CLS_TITLE[st112.classification] || 'CRITICAL MOMENT'} • BEST WAS ${st112.bestSan}`,
    clsTag: st112.classification.toUpperCase(),
    accent: CLS_COLOR[st112.classification] || '#FF7769',
    holdUntil: Number((missEnd + 0.78).toFixed(3)),
  });
  addRange(113, 137, Number((missEnd + 0.84).toFixed(3)), Number((T_OUTRO_START - 0.35).toFixed(3)), 0.70);
} else {
  addRange(112, 137, nextStart, Number((T_OUTRO_START - 0.35).toFixed(3)), 0.70);
}

// Sanity checks (fail fast if any overlap!)
if (schedule.length !== 137) {
  throw new Error(`Expected 137 plies in schedule, got ${schedule.length}`);
}
for (let i = 0; i < schedule.length; i++) {
  const s = schedule[i];
  if (!(s.tStart < s.tLand)) throw new Error(`Invalid timing at ply ${s.ply}: ${s.tStart} >= ${s.tLand}`);
  if (i > 0 && !(s.tStart > schedule[i - 1].tLand)) {
    throw new Error(`Overlap between ply ${schedule[i - 1].ply} (tLand=${schedule[i - 1].tLand}) and ply ${s.ply} (tStart=${s.tStart})`);
  }
  if (s.cutawayEnd && !(s.cutawayEnd <= s.tStart - 0.18)) {
    throw new Error(`Cutaway does not exit early enough before move launch on ply ${s.ply}: cutEnd=${s.cutawayEnd}, tStart=${s.tStart}`);
  }
}

// Embed Crisp SVG pieces
const pieceUris = {};
for (const code of ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP']) {
  const svg = fs.readFileSync(path.join(ROOT, 'assets', 'pieces', `${code}.svg`), 'utf8');
  pieceUris[code] = 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
}
const toUri = (rel) => 'file://' + path.resolve(ROOT, rel);

const timeline = {
  meta: {
    version: 'v8_sf19_d24_viral_prestige',
    width: 1080,
    height: 1920,
    fps: FPS,
    duration: DURATION,
    totalFrames: TOTAL_FRAMES,
    whiteName: 'JAVOKHIR SINDAROV',
    whiteShort: 'SINDAROV',
    whiteFlag: 'UZB',
    whiteRating: '2782',
    whiteAccuracy: sf.whiteAccuracy,
    blackName: 'GUKESH DOMMARAJU',
    blackShort: 'GUKESH',
    blackFlag: 'IND',
    blackRating: '2710',
    blackAccuracy: sf.blackAccuracy,
    engineName: sf.engineName || 'Stockfish 19',
    engineLabel: `SF19 D${sf.medianDepth || 24}`,
    minDepth: sf.minDepth || 24,
    medianDepth: sf.medianDepth || 24,
    maxDepth: sf.maxDepth || 24,
    counts: sf.counts || {},
    whiteCounts: sf.whiteCounts || {},
    blackCounts: sf.blackCounts || {},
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
console.log(`Saved V8 SF19 timeline -> ${OUT_PATH}`);
console.log(`Schedule monotonic OK (137 plies, 52.0s @ 30fps)`);
console.log('Key Turning Points:');
for (const s of schedule.filter((x) => x.tier && (x.tier.startsWith('turning') || x.tier === 'tactical_check'))) {
  console.log(`  ply ${s.ply}: ${s.badge} (${s.tier}) cls=${s.clsTag} cut=${s.cutawayStart ?? '-'}..${s.cutawayEnd ?? '-'} move=${s.tStart}->${s.tLand}`);
}
