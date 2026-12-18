#!/usr/bin/env node
/**
 * build_game13_viral_edit.mjs
 * Builds the upgraded Full-Game (Moves 1..69, 137 plies, 57.80s @ 30fps) Vertical Cinema Short
 * for World Chess Championship 2026 Game 13: Javokhir Sindarov (2782) vs Gukesh D (2710), 1/2-1/2.
 *
 * Outputs BOTH:
 *   1) out/game13_viral_edit_script.json        -> Self-Remixed Mozart Requiem x 90 BPM Orchestral Phonk
 *   2) out/game13_viral_edit_phonk_script.json  -> Real Phonk (Soundore TikTok Phonk drop-aligned @ 40.000s)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..');

const PGN_PATH = path.join(REPO_ROOT, 'out', 'game13_pgn_only.json');
const CC_PATH = path.join(REPO_ROOT, 'out', 'game13_chesscom_exact.json');
const REMIX_BEATS_PATH = path.join(REPO_ROOT, 'out', 'game13_opera_bass_beats.json');

const OUT_MAIN = path.join(REPO_ROOT, 'out', 'game13_viral_edit_script.json');
const OUT_PHONK = path.join(REPO_ROOT, 'out', 'game13_viral_edit_phonk_script.json');

const pgnDoc = JSON.parse(fs.readFileSync(PGN_PATH, 'utf8'));
const ccDoc = JSON.parse(fs.readFileSync(CC_PATH, 'utf8'));
const remixBeatsDoc = JSON.parse(fs.readFileSync(REMIX_BEATS_PATH, 'utf8'));

// 1. Replay all 137 plies legally via chess.js
const fullChess = new Chess();
fullChess.loadPgn(pgnDoc.pgn);
const history = fullChess.history({ verbose: true });
if (history.length !== 137) {
  throw new Error(`Expected 137 plies in Game 13 PGN, got ${history.length}`);
}

const replay = new Chess();
const plies = [];
for (let i = 0; i < history.length; i++) {
  const mv = history[i];
  const fenBefore = replay.fen();
  replay.move(mv.san);
  const fenAfter = replay.fen();
  const opp = mv.color === 'w' ? 'b' : 'w';
  let checkedKingSq = null;
  if (replay.inCheck()) {
    const b = replay.board();
    for (let r = 0; r < 8; r++) {
      for (let f = 0; f < 8; f++) {
        if (b[r][f] && b[r][f].type === 'k' && b[r][f].color === opp) {
          checkedKingSq = b[r][f].square;
        }
      }
    }
  }
  const moveNum = Math.floor(i / 2) + 1;
  const moveLabel = mv.color === 'w' ? `${moveNum}. ${mv.san}` : `${moveNum}... ${mv.san}`;
  const cc = ccDoc.plies[i + 1];
  const prevCc = ccDoc.plies[i];

  let castleRook = null;
  if (mv.flags.includes('k')) {
    castleRook = mv.color === 'w' ? { from: 'h1', to: 'f1' } : { from: 'h8', to: 'f8' };
  } else if (mv.flags.includes('q')) {
    castleRook = mv.color === 'w' ? { from: 'a1', to: 'd1' } : { from: 'a8', to: 'd8' };
  }

  plies.push({
    ply: i + 1,
    san: mv.san,
    moveLabel,
    color: mv.color,
    piece: mv.piece,
    from: mv.from,
    to: mv.to,
    castleRook,
    captured: mv.captured || null,
    promotion: mv.promotion || null,
    inCheck: replay.inCheck(),
    checkedKingSq,
    fenBefore,
    fenAfter,
    evalCpPrev: prevCc.evalCp,
    evalCp: cc.evalCp,
    evalText: cc.evalCp === 0 ? '0.00' : (cc.evalCp / 100).toFixed(2),
    classification: cc.classification,
    bestSan: cc.bestSan,
    bestUci: cc.bestUci,
    wClk: cc.whiteClock,
    bClk: cc.blackClock,
    wClkSec: cc.whiteClockSec,
    bClkSec: cc.blackClockSec,
  });
}

const byPly = Object.fromEntries(plies.map((p) => [p.ply, p]));

const FPS = 30;
const DURATION = 57.8;

function round3(x) {
  return Number(x.toFixed(3));
}

function progressForPly(plyNum) {
  return Math.max(0, Math.min(100, (plyNum / 137) * 100));
}

function defaultTicker(p, extra = {}) {
  const cls = p.classification === 'book' ? 'good' : p.classification;
  let evalColor = '#34D399';
  if (p.evalCp <= -80) evalColor = '#EF4444';
  else if (p.evalCp < 0) evalColor = '#F59E0B';
  return {
    moveText: p.moveLabel,
    badge: cls,
    evalText: p.evalText,
    evalColor,
    accent: extra.accent || (p.evalCp <= -80 ? '#EF4444' : 'rgba(148,163,184,0.42)'),
    streakTag: extra.streakTag || null,
  };
}

function twoQueensActive(plyNum) {
  return plyNum >= 108 && plyNum <= 110;
}

function moveSegBase(p, tStart, tEnd, opts = {}) {
  const mvStart = opts.mvStart ?? tStart;
  const mvEnd = opts.mvEnd ?? Math.min(tEnd, mvStart + (opts.mvDur ?? Math.min(0.22, (tEnd - tStart) * 0.78)));
  const hlColor = opts.hlColor || (p.color === 'w' ? '#34D399' : '#F59E0B');
  const nextTurn = opts.nextTurn ?? (p.color === 'w' ? 'b' : 'w');

  return {
    tStart: round3(tStart),
    tEnd: round3(tEnd),
    mode: opts.mode || '25d',
    mood: opts.mood || 'emerald',
    eyebrow: opts.eyebrow || 'WORLD CHESS CHAMPIONSHIP 2026 • GAME 13',
    headline: opts.headline ?? p.moveLabel,
    headlinePopAt: opts.headlinePopAt ?? round3(mvStart),
    headlineColor: opts.headlineColor || '#FFFFFF',
    headlineSize: opts.headlineSize || null,
    headline2: opts.headline2 || null,
    headline2At: opts.headline2At ?? null,
    headline2Color: opts.headline2Color || null,
    callout: opts.callout ?? null,
    calloutAccent: opts.calloutAccent || '#10B981',
    calloutColor: opts.calloutColor || '#F1F5F9',
    speedTag: opts.speedTag || null,
    analysis: opts.analysis || null,
    analysisAccent: opts.analysisAccent || null,
    fenBefore: p.fenBefore,
    fenAfter: p.fenAfter,
    move: {
      from: p.from,
      to: p.to,
      castleRook: p.castleRook || null,
      tStart: round3(mvStart),
      tEnd: round3(mvEnd),
      piece: p.piece,
      color: p.color,
      promotion: p.promotion,
      trail: opts.trail ?? false,
      trailColor: opts.trailColor || '#10B981',
    },
    highlights: opts.highlights || [
      { sq: p.from, color: hlColor, opacity: 0.28 },
      { sq: p.to, color: hlColor, opacity: 0.50 },
    ],
    checkedKingSq: p.checkedKingSq,
    badges: opts.badges !== undefined
      ? opts.badges
      : (opts.showBadge ? [{ sq: p.to, type: p.classification, tStart: round3(mvEnd) }] : []),
    arrows: opts.arrows || [],
    vfx: opts.vfx || [],
    topples: opts.topples || [],
    spotlightSq: opts.spotlightSq || null,
    wClk: p.wClk,
    bClk: p.bClk,
    wLowClock: p.wClkSec <= 240,
    bLowClock: p.bClkSec <= 240,
    activeTurn: nextTurn,
    twoQueens: opts.twoQueens ?? twoQueensActive(p.ply),
    evalCpPrev: p.evalCpPrev,
    evalCp: p.evalCp,
    progressPct: progressForPly(p.ply),
    countdown: opts.countdown || null,
    ticker: opts.ticker || defaultTicker(p, opts.tickerExtra),
  };
}

const timeline = [];
const movesAudio = [];
const sfxEvents = [];
const shakes = [];

function registerMoveAudio(p, tLand, audioOpts = {}) {
  movesAudio.push({
    tLand: round3(tLand),
    to: p.to,
    captured: Boolean(p.captured),
    inCheck: audioOpts.suppressCheck ? false : p.inCheck,
    classification: p.classification,
    autoImpact: false,
    heroImpact: Boolean(audioOpts.heroImpact),
    checkGain: audioOpts.checkGain ?? 0.14,
    pocketDip: audioOpts.pocketDip ?? 0.0,
    pocketPreMs: audioOpts.pocketPreMs ?? 70,
    subGain: audioOpts.subGain ?? 0.42,
    gain: audioOpts.gain ?? (p.captured ? 0.34 : 0.24),
  });
}

function addBurstPlies(plyFrom, plyTo, t0, t1, opts = {}) {
  const count = plyTo - plyFrom + 1;
  const span = t1 - t0;
  for (let i = 0; i < count; i++) {
    const p = byPly[plyFrom + i];
    const segStart = round3(t0 + (i / count) * span);
    const segEnd = i === count - 1 ? round3(t1) : round3(t0 + ((i + 1) / count) * span);
    const dur = segEnd - segStart;
    const mvDur = Math.min(opts.mvDur ?? 0.14, dur * 0.80);
    const midHead = typeof opts.segmenter === 'function' ? opts.segmenter(p, segStart, segEnd) : {};
    const vfxList = [];
    if (i === 0 && opts.flashAtStart) {
      vfxList.push({ type: 'flash', tStart: segStart, tEnd: round3(segStart + 0.14), color: '#FFFFFF', alpha: 0.30 });
    }
    timeline.push(moveSegBase(p, segStart, segEnd, {
      mvStart: segStart,
      mvDur,
      mood: opts.mood || 'emerald',
      headline: midHead.headline ?? opts.headline,
      headlineSize: midHead.headlineSize ?? opts.headlineSize ?? 68,
      headlinePopAt: midHead.headlinePopAt ?? t0,
      headlineColor: opts.headlineColor || '#FFFFFF',
      callout: midHead.callout ?? opts.callout,
      calloutAccent: opts.calloutAccent || '#10B981',
      speedTag: opts.speedTag || null,
      analysis: midHead.analysis ?? opts.analysis,
      analysisAccent: opts.analysisAccent || 'rgba(16,185,129,0.45)',
      showBadge: false,
      vfx: vfxList,
      ...opts.extraSeg,
    }));
    const stride = opts.audioStride ?? 1;
    if (i % stride === 0) {
      registerMoveAudio(p, segStart + mvDur, {
        gain: opts.audioGain ?? 0.14,
        suppressCheck: Boolean(opts.suppressCheck),
        checkGain: opts.checkGain ?? 0.08,
        pocketDip: 0.0,
      });
    }
  }
}

// =========================================================================
// 1. 0.000s - 2.667s: SHARP HOOK MATCHUP PHOTO + 2-BEAT TITLE REVEAL
// =========================================================================
timeline.push({
  tStart: 0.000,
  tEnd: 2.667,
  mode: 'photo_cutaway',
  mood: 'gold',
  eyebrow: 'WORLD CHESS CHAMPIONSHIP 2026 • GAME 13',
  headline: 'CHAMPIONSHIP MATCH POINT',
  headlinePopAt: 0.000,
  headlineSize: 64,
  headlineColor: '#FFFFFF',
  headline2: '137 PLIES. 97.7% ACCURACY.',
  headline2At: 1.333,
  headline2Color: '#FDE68A',
  callout: 'SINDAROV (7.0)  VS  GUKESH (5.0)',
  calloutAccent: '#F59E0B',
  hideLowerStrip: true,
  photo: {
    url: '../../assets/fide_g13/WCM-2026-D13-Sindarov-Gukesh-01.jpg',
    objectPosition: '50% 30%',
    cardTop: 380,
    cardHeight: 620,
    zoomFrom: 1.02,
    zoomTo: 1.09,
    borderColor: '#F59E0B',
    captionLeft: 'SINDAROV • 2782 (WHITE)',
    captionRight: 'GUKESH • 2710 (BLACK)',
    lowerNote: 'ONLY A DRAW NEEDED FOR THE WORLD TITLE',
  },
  vfx: [
    { type: 'flash', tStart: 0.000, tEnd: 0.160, color: '#FDE68A', alpha: 0.34 },
  ],
});
sfxEvents.push({ sfx: 'sub_drop', t: 0.000, gain: 0.38, pocket: false });

// =========================================================================
// 2. 2.667s - 5.333s: OPENING MOVES 1..2 (PLIES 1..4) LIVE BOARD
// =========================================================================
for (let k = 0; k < 4; k++) {
  const p = byPly[1 + k];
  const s = round3(2.667 + k * 0.6667);
  const e = k === 3 ? 5.333 : round3(2.667 + (k + 1) * 0.6667);
  timeline.push(moveSegBase(p, s, e, {
    mvStart: s + 0.03,
    mvDur: 0.22,
    mood: 'emerald',
    headline: 'SICILIAN ALAPIN',
    headlinePopAt: 2.667,
    headlineSize: 72,
    callout: 'SINDAROV PLAYS SOLID FOR THE TITLE',
    calloutAccent: '#10B981',
    analysis: 'Game 13 begins — 1. e4 c5 2. c3 Nf6',
    analysisAccent: 'rgba(16,185,129,0.45)',
    showBadge: false,
  }));
  registerMoveAudio(p, s + 0.25, { gain: 0.22, pocketDip: 0.0 });
}

// =========================================================================
// 3. 5.333s - 8.000s: GROOVE BEGINS — FAST OPENING BURST (PLIES 5..16, MOVES 3-8)
// =========================================================================
addBurstPlies(5, 16, 5.333, 8.000, {
  mvDur: 0.14,
  mood: 'emerald',
  headline: 'THE BATTLE BEGINS',
  headlineSize: 70,
  callout: 'MOVES 3–8',
  speedTag: 'FAST 4×',
  analysis: 'Sharp central pawn tension builds',
  flashAtStart: true,
  audioGain: 0.14,
  audioStride: 1,
});
sfxEvents.push({ sfx: 'sub_drop', t: 5.333, gain: 0.36, pocket: false });
shakes.push({ t: 5.333, amp: 8, dur: 0.20 });

// =========================================================================
// 4. 8.000s - 9.333s: HERO STOP — 9. Bxc6+! (PLY 17)
// =========================================================================
const p17 = byPly[17];
timeline.push(moveSegBase(p17, 8.000, 9.333, {
  mvStart: 8.06,
  mvDur: 0.24,
  mood: 'cyan',
  headline: '9. Bxc6+!',
  headlineSize: 74,
  headlineColor: '#38BDF8',
  callout: 'GREAT MOVE • SHATTERS PAWN STRUCTURE',
  calloutAccent: '#38BDF8',
  analysis: 'Doubles Black’s c-pawns before castling',
  analysisAccent: '#38BDF8',
  showBadge: true,
  trail: true,
  trailColor: '#38BDF8',
  vfx: [
    { type: 'ripple', sq: 'c6', tStart: 8.30, tEnd: 8.95, color: '#38BDF8', maxR: 165 },
  ],
}));
registerMoveAudio(p17, 8.30, { heroImpact: false, gain: 0.38, checkGain: 0.16, pocketDip: 0.25 });

// =========================================================================
// 5. 9.333s - 13.333s: FAST MIDDLEGAME BURST (PLIES 18..34, MOVES 9-17)
// =========================================================================
addBurstPlies(18, 34, 9.333, 13.333, {
  mvDur: 0.15,
  mood: 'emerald',
  headline: 'BOTH SIDES MANEUVER',
  headlineSize: 68,
  callout: 'MOVES 9–17',
  speedTag: 'FAST 4×',
  analysis: '16... h6! & 17... Nc4 challenge White’s center',
  audioGain: 0.14,
  audioStride: 1,
});

// =========================================================================
// 6. 13.333s - 17.333s: TURNING POINT — 18. Qe2?, 19. b3 (17m THINK), 19... Nxe3!
// =========================================================================
const p35 = byPly[35]; // 18. Qe2? (Mistake)
timeline.push(moveSegBase(p35, 13.333, 14.333, {
  mvStart: 13.36,
  mvDur: 0.22,
  mood: 'crimson',
  headline: '18. Qe2?',
  headlineSize: 74,
  headlineColor: '#F59E0B',
  callout: 'FIRST MISTAKE • EVAL DROPS TO -0.73',
  calloutAccent: '#F59E0B',
  analysis: 'Gukesh immediately seizes the initiative',
  analysisAccent: '#F59E0B',
  showBadge: true,
  hlColor: '#F59E0B',
}));
registerMoveAudio(p35, 13.58, { gain: 0.32, pocketDip: 0.18 });

const p36 = byPly[36]; // 18... Be7
timeline.push(moveSegBase(p36, 14.333, 15.000, {
  mvStart: 14.35,
  mvDur: 0.20,
  mood: 'crimson',
  headline: '18. Qe2?',
  headlinePopAt: 13.36,
  headlineSize: 74,
  headlineColor: '#F59E0B',
  callout: 'BLACK TAKES CONTROL (-0.73)',
  calloutAccent: '#F59E0B',
  analysis: 'Gukesh prepares to hunt the dark squares',
  analysisAccent: '#F59E0B',
  showBadge: false,
}));
registerMoveAudio(p36, 14.55, { gain: 0.20, pocketDip: 0.0 });

const p37 = byPly[37]; // 19. b3 (17m 46s think)
timeline.push(moveSegBase(p37, 15.000, 15.667, {
  mvStart: 15.02,
  mvDur: 0.20,
  mood: 'cyan',
  headline: '19. b3 — 17-MIN THINK',
  headlineSize: 66,
  headlineColor: '#7DD3FC',
  callout: 'SINDAROV BURNS 17m 46s',
  calloutAccent: '#38BDF8',
  analysis: 'White’s clock drops from 1:21:46 to 1:04:00',
  analysisAccent: '#38BDF8',
  showBadge: false,
}));
registerMoveAudio(p37, 15.22, { gain: 0.22, pocketDip: 0.0 });

const p38 = byPly[38]; // 19... Nxe3! (Great)
timeline.push(moveSegBase(p38, 15.667, 16.667, {
  mvStart: 15.70,
  mvDur: 0.22,
  mood: 'crimson',
  headline: '19... Nxe3!',
  headlineSize: 74,
  headlineColor: '#38BDF8',
  callout: 'GREAT MOVE • BISHOP PAIR SECURED',
  calloutAccent: '#EF4444',
  analysis: 'Black eliminates White’s key bishop',
  analysisAccent: '#EF4444',
  showBadge: true,
  trail: true,
  trailColor: '#EF4444',
  vfx: [
    { type: 'ripple', sq: 'e3', tStart: 15.92, tEnd: 16.55, color: '#EF4444', maxR: 160 },
  ],
}));
registerMoveAudio(p38, 15.92, { gain: 0.38, pocketDip: 0.22 });

const p39 = byPly[39]; // 20. Qxe3
timeline.push(moveSegBase(p39, 16.667, 17.333, {
  mvStart: 16.68,
  mvDur: 0.20,
  mood: 'crimson',
  headline: '19... Nxe3!',
  headlinePopAt: 15.70,
  headlineSize: 74,
  headlineColor: '#38BDF8',
  callout: 'BISHOP PAIR & INITIATIVE FOR BLACK',
  calloutAccent: '#EF4444',
  analysis: '20. Qxe3 leaves White defending',
  analysisAccent: '#EF4444',
  showBadge: false,
}));
registerMoveAudio(p39, 16.88, { gain: 0.22, pocketDip: 0.0 });

// =========================================================================
// 7. 17.333s - 22.333s: FAST BURST MOVES 20..27 (PLIES 40..54)
// =========================================================================
addBurstPlies(40, 54, 17.333, 22.333, {
  mvDur: 0.16,
  mood: 'emerald',
  headline: 'GUKESH TURNS UP THE HEAT',
  headlineSize: 66,
  callout: 'MOVES 20–27',
  speedTag: 'FAST 3×',
  analysis: 'Rooks traded on c8 — Black holds -0.62 edge',
  audioGain: 0.14,
  audioStride: 1,
  suppressCheck: true,
});

// =========================================================================
// 8. 22.333s - 28.000s: 28. g4 -> 39-MINUTE THINK CUTAWAY -> 28... g6!
// =========================================================================
const p55 = byPly[55]; // 28. g4
timeline.push(moveSegBase(p55, 22.333, 24.000, {
  mvStart: 22.38,
  mvDur: 0.24,
  mood: 'cyan',
  headline: '28. g4 — BOLD KING-SIDE PUSH',
  headlineSize: 62,
  callout: 'GUKESH STOPS TO CALCULATE EVERYTHING',
  calloutAccent: '#38BDF8',
  analysis: 'Black sits at 1:14:08 and enters a huge think',
  analysisAccent: '#38BDF8',
  showBadge: false,
}));
registerMoveAudio(p55, 22.62, { gain: 0.28, pocketDip: 0.0 });

// 24.000s - 27.333s: Digital Clock Cutaway — 39m 48s Deep Think (matches musical clock dip!)
timeline.push({
  tStart: 24.000,
  tEnd: 27.333,
  mode: 'photo_cutaway',
  mood: 'cyan',
  eyebrow: 'FIDE TIME MANAGEMENT • MOVE 28',
  headline: '39 MINUTES ON ONE MOVE',
  headlinePopAt: 24.000,
  headlineSize: 66,
  headlineColor: '#7DD3FC',
  callout: 'LONGEST THINK OF GAME 13',
  calloutAccent: '#38BDF8',
  hideLowerStrip: true,
  photo: {
    url: '../../assets/salesforce_fide/gukesh-p3.jpg',
    objectPosition: '50% 18%',
    cardTop: 332,
    cardHeight: 800,
    zoomFrom: 1.02,
    zoomTo: 1.09,
    borderColor: '#38BDF8',
    captionLeft: 'GUKESH D • 2710',
    captionRight: 'BEFORE 28... g6',
    clockAnim: {
      fromSec: 4448,
      toSec: 2060,
      label: 'GUKESH • FIDE OFFICIAL CLOCK',
      sublabel: '1:14:08  →  34:20  (39 MIN 48 SEC BURNED)',
      urgent: false,
    },
  },
  vfx: [
    { type: 'flash', tStart: 24.000, tEnd: 24.160, color: '#BAE6FD', alpha: 0.28 },
  ],
});
sfxEvents.push({ sfx: 'whip_whoosh', t: 23.98, gain: 0.30, pocket: false });
sfxEvents.push({ sfx: 'clock_tick', t: 24.667, gain: 0.20, pocket: false });
sfxEvents.push({ sfx: 'clock_tick', t: 25.333, gain: 0.20, pocket: false });
sfxEvents.push({ sfx: 'clock_tick', t: 26.000, gain: 0.22, pocket: false });
sfxEvents.push({ sfx: 'clock_tick', t: 26.667, gain: 0.24, pocket: false });

const p56 = byPly[56]; // 28... g6
timeline.push(moveSegBase(p56, 27.333, 28.000, {
  mvStart: 27.36,
  mvDur: 0.20,
  mood: 'emerald',
  headline: '28... g6',
  headlineSize: 74,
  callout: 'GAME ON • CLOCKS PLUNGE',
  calloutAccent: '#10B981',
  analysis: 'Gukesh commits — endgame fight intensifies',
  vfx: [
    { type: 'flash', tStart: 27.333, tEnd: 27.47, color: '#FFFFFF', alpha: 0.30 },
  ],
}));
registerMoveAudio(p56, 27.56, { gain: 0.32, pocketDip: 0.15 });
shakes.push({ t: 27.333, amp: 8, dur: 0.18 });

// =========================================================================
// 9. 28.000s - 32.000s: ULTRA-FAST BURST PLIES 57..96 (40 PLIES @ 0.100s/PLY)
// =========================================================================
addBurstPlies(57, 96, 28.000, 32.000, {
  mvDur: 0.075,
  mood: 'emerald',
  audioGain: 0.10,
  audioStride: 2, // crisp rhythmic tick every 0.20s -> avoids woodpecker mud!
  suppressCheck: true,
  segmenter: (p) => {
    if (p.ply <= 76) {
      return {
        headline: 'THE ENDGAME ERUPTS',
        headlineSize: 70,
        headlinePopAt: 28.000,
        callout: 'MOVES 29–38',
        speedTag: 'FAST 6×',
        analysis: 'Queens invade — every pawn becomes lethal',
      };
    }
    return {
      headline: 'THE PASSED d-PAWN RUNS!',
      headlineSize: 66,
      headlinePopAt: 30.000,
      callout: 'MOVES 39–48 • 5 GREAT MOVES BY SINDAROV',
      speedTag: 'FAST 6×',
      analysis: 'd5 → d4 → d3! White walks a razor’s edge',
    };
  },
});

// =========================================================================
// 10. 32.000s - 40.000s: 8-SECOND OPERA BREAKDOWN + PUZZLE QUESTION!
// =========================================================================
const p97 = byPly[97]; // 49. Kg2!
timeline.push(moveSegBase(p97, 32.000, 33.333, {
  mvStart: 32.04,
  mvDur: 0.22,
  mood: 'cyan',
  headline: '49. Kg2!',
  headlineSize: 74,
  headlineColor: '#38BDF8',
  callout: 'ESCAPES CHECK • ONE SQUARE LEFT',
  calloutAccent: '#38BDF8',
  analysis: 'Black’s pawn sits on d3, two steps from a Queen',
  analysisAccent: '#38BDF8',
  showBadge: true,
}));
registerMoveAudio(p97, 32.26, { gain: 0.28, pocketDip: 0.0 });

const p98 = byPly[98]; // 49... d2 (Threatens d1=Q!)
timeline.push(moveSegBase(p98, 33.333, 35.333, {
  mvStart: 33.38,
  mvDur: 0.26,
  mood: 'crimson',
  headline: 'ONE STEP FROM A 2ND QUEEN',
  headlineSize: 62,
  headlineColor: '#FCA5A5',
  callout: 'BLACK THREATENS d1=Q',
  calloutAccent: '#EF4444',
  analysis: 'Every move except ONE loses instantly (-9.47)',
  analysisAccent: '#EF4444',
  hlColor: '#EF4444',
  arrows: [
    { from: 'd2', to: 'd1', color: '#EF4444', dashed: true, pulse: true, width: 14 },
  ],
  vfx: [
    { type: 'ripple', sq: 'd2', tStart: 33.64, tEnd: 34.40, color: '#EF4444', maxR: 165 },
  ],
}));
registerMoveAudio(p98, 33.64, { gain: 0.34, subGain: 0.42, pocketDip: 0.15 });

// 35.333s - 37.333s: Sindarov Photo Cutaway (22:13 -> 22:07, played in 6 seconds!)
timeline.push({
  tStart: 35.333,
  tEnd: 37.333,
  mode: 'photo_cutaway',
  mood: 'crimson',
  eyebrow: 'CRITICAL MOMENT • MOVE 50',
  headline: 'ONE MISTAKE LOSES IT ALL',
  headlinePopAt: 35.333,
  headlineSize: 64,
  headlineColor: '#FCA5A5',
  callout: 'ONLY ONE SAVING MOVE EXISTS',
  calloutAccent: '#EF4444',
  hideLowerStrip: true,
  photo: {
    url: '../../assets/fide_g13/WCM-2026-D13-Sindarov.jpg',
    objectPosition: '50% 18%',
    cardTop: 332,
    cardHeight: 800,
    zoomFrom: 1.03,
    zoomTo: 1.09,
    borderColor: '#EF4444',
    captionLeft: 'JAVOKHIR SINDAROV',
    captionRight: '22:13 ON THE CLOCK',
    clockAnim: {
      fromSec: 1333,
      toSec: 1327,
      label: 'SINDAROV • UNDER FIRE',
      sublabel: 'PLAYED IN 6 SECONDS — PURE CALCULATION',
      urgent: true,
    },
  },
  vfx: [
    { type: 'radar_ring', tStart: 35.333, tEnd: 37.333, color: '#EF4444' },
  ],
});
sfxEvents.push({ sfx: 'whip_whoosh', t: 35.32, gain: 0.32, pocket: false });

// 37.333s - 40.000s: Puzzle Countdown — "WHAT DID SINDAROV FIND?"
timeline.push({
  tStart: 37.333,
  tEnd: 40.000,
  mode: '25d',
  mood: 'crimson',
  eyebrow: 'PAUSE & SOLVE • WHITE TO MOVE',
  headline: 'WHAT DID SINDAROV FIND?',
  headlinePopAt: 37.333,
  headlineSize: 66,
  headlineColor: '#FDE68A',
  callout: 'WHITE TO MOVE • FIND THE ONLY SAVE',
  calloutAccent: '#F59E0B',
  analysis: 'Hint: Black’s e6 pawn shields the King...',
  analysisAccent: '#F59E0B',
  fenBefore: p98.fenAfter,
  fenAfter: p98.fenAfter,
  move: null,
  highlights: [
    { sq: 'd2', color: '#EF4444', opacity: 0.56 },
    { sq: 'd8', color: '#F59E0B', opacity: 0.34 },
  ],
  checkedKingSq: null,
  badges: [],
  arrows: [
    { from: 'd2', to: 'd1', color: '#EF4444', dashed: true, pulse: true, width: 14 },
  ],
  vfx: [
    { type: 'radar_ring', tStart: 37.333, tEnd: 39.94, color: '#F59E0B' },
  ],
  wClk: p98.wClk,
  bClk: p98.bClk,
  wLowClock: false,
  bLowClock: false,
  activeTurn: 'w',
  twoQueens: false,
  evalCpPrev: 0,
  evalCp: 0,
  progressPct: progressForPly(98),
  countdown: { tStart: 37.333, tEnd: 39.94, prompt: 'ONLY ONE MOVE HOLDS 0.00' },
  ticker: null,
});
sfxEvents.push({ sfx: 'clock_tick', t: 37.333, gain: 0.24, pocket: false });
sfxEvents.push({ sfx: 'clock_tick', t: 38.200, gain: 0.28, pocket: false });
sfxEvents.push({ sfx: 'clock_tick', t: 39.067, gain: 0.32, pocket: false });

// =========================================================================
// 11. 40.000s - 41.667s: MAIN CLIMAX DROP — 50. Nxe6! (PLY 99)
// =========================================================================
const p99 = byPly[99]; // 50. Nxe6
timeline.push(moveSegBase(p99, 40.000, 41.667, {
  mvStart: 40.000,
  mvDur: 0.20,
  mood: 'emerald',
  headline: '50. Nxe6!',
  headlinePopAt: 40.000,
  headlineSize: 78,
  headlineColor: '#34D399',
  callout: 'THE ONLY SAVING MOVE • 0.00',
  calloutAccent: '#10B981',
  analysis: 'Threatens Qg7# — stops d1=Q cold!',
  analysisAccent: '#10B981',
  trail: true,
  trailColor: '#10B981',
  showBadge: true,
  arrows: [
    { from: 'e6', to: 'g7', color: '#10B981', width: 12 },
  ],
  vfx: [
    { type: 'flash', tStart: 40.000, tEnd: 40.200, color: '#FFFFFF', alpha: 0.65 },
    { type: 'chromatic_hit', tStart: 40.000, tEnd: 40.260, intensity: 1.0 },
    { type: 'lightning', toSq: 'e6', tStart: 40.000, tEnd: 40.420, color: '#34D399', width: 11, seed: 50 },
    { type: 'ripple', sq: 'e6', tStart: 40.000, tEnd: 40.680, color: '#10B981', maxR: 215 },
    { type: 'edge_speedlines', tStart: 40.000, tEnd: 41.667, alpha: 0.24, color: '#6EE7B7' },
  ],
}));
registerMoveAudio(p99, 40.20, { heroImpact: true, subGain: 0.50, pocketDip: 0.15, gain: 0.44 });
shakes.push({ t: 40.000, amp: 14, dur: 0.34 });

// =========================================================================
// 12. 41.667s - 43.333s: ENDLESS QUEEN CHECKS (PLIES 100..107)
// =========================================================================
addBurstPlies(100, 107, 41.667, 43.333, {
  mvDur: 0.14,
  mood: 'emerald',
  headline: 'ENDLESS QUEEN CHECKS',
  headlineSize: 68,
  callout: 'MOVES 50–54 • CHECK ×4',
  speedTag: 'FAST 2×',
  analysis: 'Gukesh tries to shake White’s King loose',
  audioGain: 0.18,
  audioStride: 1,
  suppressCheck: true,
});

// =========================================================================
// 13. 43.333s - 44.500s: TWO QUEENS! 54... d1=Q (PLY 108)
// =========================================================================
const p108 = byPly[108]; // 54... d1=Q
timeline.push(moveSegBase(p108, 43.333, 44.500, {
  mvStart: 43.36,
  mvDur: 0.24,
  mood: 'crimson',
  headline: '54... d1=Q — TWO QUEENS!',
  headlineSize: 64,
  headlinePopAt: 43.60,
  headlineColor: '#EF4444',
  callout: 'GUKESH PROMOTES A SECOND QUEEN',
  calloutAccent: '#EF4444',
  analysis: 'Two Black Queens on the board!',
  analysisAccent: '#EF4444',
  hlColor: '#EF4444',
  twoQueens: true,
  vfx: [
    { type: 'flash', tStart: 43.60, tEnd: 43.78, color: '#FCA5A5', alpha: 0.50 },
    { type: 'lightning', toSq: 'd1', tStart: 43.60, tEnd: 44.05, color: '#EF4444', width: 12, seed: 54 },
    { type: 'ripple', sq: 'd1', tStart: 43.60, tEnd: 44.28, color: '#EF4444', maxR: 210 },
  ],
}));
registerMoveAudio(p108, 43.60, { heroImpact: true, subGain: 0.45, gain: 0.42 });
sfxEvents.push({ sfx: 'promotion_chime', t: 43.60, gain: 0.34, pocket: false });
shakes.push({ t: 43.60, amp: 13, dur: 0.28 });

// =========================================================================
// 14. 44.500s - 45.333s: 55. Nxg5+ (MISS) -> 55... hxg5 (PLIES 109..110)
// =========================================================================
const p109 = byPly[109]; // 55. Nxg5+
timeline.push(moveSegBase(p109, 44.500, 45.000, {
  mvStart: 44.52,
  mvDur: 0.20,
  mood: 'crimson',
  headline: '55. Nxg5+ — KNIGHT SACRIFICE',
  headlineSize: 60,
  headlineColor: '#F97316',
  callout: 'MISS • OPENS THE d1 QUEEN!',
  calloutAccent: '#F97316',
  analysis: 'Sacrifices the Knight to recapture on d1',
  analysisAccent: '#F97316',
  showBadge: true,
  twoQueens: true,
}));
registerMoveAudio(p109, 44.72, { gain: 0.32, suppressCheck: true });

const p110 = byPly[110]; // 55... hxg5
timeline.push(moveSegBase(p110, 45.000, 45.333, {
  mvStart: 45.02,
  mvDur: 0.18,
  mood: 'crimson',
  headline: '55. Nxg5+ — KNIGHT SACRIFICE',
  headlinePopAt: 44.52,
  headlineSize: 60,
  headlineColor: '#F97316',
  callout: 'FORCED CAPTURE • OPENS THE FILE',
  calloutAccent: '#F97316',
  analysis: '55... hxg5 — now look down the d-file!',
  analysisAccent: '#F97316',
  twoQueens: true,
}));
registerMoveAudio(p110, 45.20, { gain: 0.24 });

// =========================================================================
// 15. 45.333s - 47.333s: 3D SPOTLIGHT HERO — 56. Qxd1 DESTROYS 2ND QUEEN!
// =========================================================================
const p111 = byPly[111]; // 56. Qxd1
timeline.push(moveSegBase(p111, 45.333, 47.333, {
  mode: '3d',
  mood: 'emerald',
  mvStart: 45.45,
  mvDur: 0.50,
  headline: '56. Qxd1 — 2ND QUEEN FALLS',
  headlineSize: 64,
  headlinePopAt: 45.95,
  headlineColor: '#34D399',
  callout: 'BLACK STILL BETTER • -1.09',
  calloutAccent: '#10B981',
  analysis: 'White wins back the 2nd Queen — eval -1.09',
  analysisAccent: '#10B981',
  spotlightSq: 'd1',
  twoQueens: false,
  highlights: [
    { sq: 'd7', color: '#10B981', opacity: 0.38 },
    { sq: 'd1', color: '#34D399', opacity: 0.85 },
  ],
  threatBeam: { from: 'd7', to: 'd1', color: '#10B981', tStart: 45.333, tEnd: 46.15 },
  topples: [
    { sq: 'd1', color: 'b', injectType: 'q', tStart: 45.95, tEnd: 46.75, dir: 0.65, vanishOnEnd: true },
  ],
  vfx: [
    { type: 'flash', tStart: 45.95, tEnd: 46.15, color: '#FFFFFF', alpha: 0.62 },
    { type: 'chromatic_hit', tStart: 45.95, tEnd: 46.22, intensity: 1.0 },
    { type: 'lightning', fromSq: 'd7', toSq: 'd1', tStart: 45.95, tEnd: 46.42, color: '#34D399', width: 13, seed: 56 },
    { type: 'ripple', sq: 'd1', tStart: 45.95, tEnd: 46.70, color: '#10B981', maxR: 250 },
  ],
}));
registerMoveAudio(p111, 45.95, { heroImpact: true, subGain: 0.50, pocketDip: 0.12, gain: 0.44 });
shakes.push({ t: 45.95, amp: 16, dur: 0.36 });

// =========================================================================
// 16. 47.333s - 49.333s: TRIPLE GREAT DEFENSE (PLIES 112..118: 57. f3!, 58. Qc2+!, 59. h4!)
// =========================================================================
const triplePlan = [
  { ply: 112, dur: 0.25, badge: false, streak: null },
  { ply: 113, dur: 0.35, badge: true, streak: 'GREAT ×1' },
  { ply: 114, dur: 0.25, badge: false, streak: 'GREAT ×1' },
  { ply: 115, dur: 0.35, badge: true, streak: 'GREAT ×2' },
  { ply: 116, dur: 0.25, badge: false, streak: 'GREAT ×2' },
  { ply: 117, dur: 0.35, badge: true, streak: 'GREAT ×3' },
  { ply: 118, dur: 0.183, badge: false, streak: 'GREAT ×3' },
];
let tCursor = 47.333;
for (let i = 0; i < triplePlan.length; i++) {
  const item = triplePlan[i];
  const p = byPly[item.ply];
  const s = round3(tCursor);
  const e = i === triplePlan.length - 1 ? 49.333 : round3(tCursor + item.dur);
  tCursor = e;
  timeline.push(moveSegBase(p, s, e, {
    mvStart: s + 0.01,
    mvDur: Math.min(0.18, (e - s) * 0.72),
    mood: 'emerald',
    headline: 'ICE-COLD FORTRESS DEFENSE',
    headlineSize: 66,
    headlinePopAt: 47.333,
    headlineColor: '#6EE7B7',
    callout: '57. f3!  •  58. Qc2+!  •  59. h4!',
    calloutAccent: '#10B981',
    analysis: '3 straight Great Moves seal the draw',
    analysisAccent: '#10B981',
    showBadge: item.badge,
    tickerExtra: item.streak ? { streakTag: item.streak } : {},
    vfx: item.badge ? [{ type: 'ripple', sq: p.to, tStart: s + 0.14, tEnd: s + 0.34, color: '#38BDF8', maxR: 135 }] : [],
  }));
  registerMoveAudio(p, s + Math.min(0.18, (e - s) * 0.72), {
    gain: item.badge ? 0.30 : 0.18,
    suppressCheck: !item.badge,
  });
}

// =========================================================================
// 17. 49.333s - 52.000s: FINAL TIME SCRAMBLE (PLIES 119..136, GUKESH 02:20!)
// =========================================================================
addBurstPlies(119, 136, 49.333, 52.000, {
  mvDur: 0.11,
  mood: 'crimson',
  headline: 'FINAL TIME SCRAMBLE',
  headlineSize: 70,
  headlineColor: '#FCA5A5',
  callout: 'MOVES 60–68 • GUKESH DOWN TO 02:20',
  calloutAccent: '#EF4444',
  speedTag: 'FAST 4×',
  analysis: 'Clocks plunge under 5 minutes — pure precision',
  analysisAccent: '#EF4444',
  audioGain: 0.14,
  audioStride: 2,
  suppressCheck: true,
});

// =========================================================================
// 18. 52.000s - 53.333s: DRAW SLAM! 69. Kf2 (PLY 137)
// =========================================================================
const p137 = byPly[137];
timeline.push(moveSegBase(p137, 52.000, 53.333, {
  mvStart: 52.000,
  mvDur: 0.20,
  mood: 'gold',
  headline: '69. Kf2 — DRAW AGREED!',
  headlinePopAt: 52.000,
  headlineSize: 70,
  headlineColor: '#FDE68A',
  callout: '½ – ½  •  THE TITLE IS DECIDED',
  calloutAccent: '#F59E0B',
  analysis: '97.7% vs 97.7% — an immortal championship game',
  analysisAccent: '#F59E0B',
  trail: true,
  trailColor: '#FBBF24',
  showBadge: true,
  vfx: [
    { type: 'flash', tStart: 52.000, tEnd: 52.18, color: '#FEF3C7', alpha: 0.62 },
    { type: 'chromatic_hit', tStart: 52.000, tEnd: 52.24, intensity: 1.0 },
    { type: 'ripple', sq: 'f2', tStart: 52.000, tEnd: 52.68, color: '#FBBF24', maxR: 225 },
    { type: 'gold_sweep', tStart: 52.15, tEnd: 52.75, color: '#FDE68A' },
  ],
}));
registerMoveAudio(p137, 52.20, { heroImpact: true, subGain: 0.48, pocketDip: 0.12, gain: 0.44 });
shakes.push({ t: 52.000, amp: 14, dur: 0.30 });

// =========================================================================
// 19. 53.333s - 57.800s: TWO-BEAT CORONATION FINALE (HANDSHAKE -> TROPHY)
// =========================================================================
timeline.push({
  tStart: 53.333,
  tEnd: 55.500,
  mode: 'photo_cutaway',
  mood: 'emerald',
  eyebrow: 'GAME 13 OFFICIAL RESULT • GENEVA',
  headline: 'RESPECT OF CHAMPIONS',
  headlinePopAt: 53.333,
  headlineSize: 68,
  headlineColor: '#6EE7B7',
  callout: '97.7% ACCURACY BY BOTH PLAYERS',
  calloutAccent: '#10B981',
  hideLowerStrip: true,
  photo: {
    variant: 'coronation',
    url: '../../assets/fide_g13/WCM-2026-D13-Handshake.jpg',
    objectPosition: '42% 28%',
    cardTop: 374,
    cardHeight: 650,
    zoomFrom: 1.02,
    zoomTo: 1.07,
    borderColor: '#10B981',
    captionLeft: 'MOVE 69 • DRAW AGREED',
    captionRight: '½ – ½',
    bigTitle: '½ – ½',
    bigColor: '#10B981',
    subTitle: 'FINAL SCORE: 7.5 – 5.5',
    statBadge: 'ZERO BLUNDERS • 137 PLIES',
  },
  vfx: [
    { type: 'gold_sweep', tStart: 53.333, tEnd: 53.75, color: '#A7F3D0' },
  ],
});

timeline.push({
  tStart: 55.500,
  tEnd: DURATION,
  mode: 'photo_cutaway',
  mood: 'gold',
  eyebrow: 'WORLD CHESS CHAMPIONSHIP 2026',
  headline: 'NEW WORLD CHAMPION',
  headlinePopAt: 55.500,
  headlineSize: 68,
  headlineColor: '#FDE68A',
  callout: '19TH UNDISPUTED WORLD CHAMPION',
  calloutAccent: '#F59E0B',
  hideLowerStrip: true,
  photo: {
    variant: 'coronation',
    url: '../../assets/fide_g13/WCM-2026-Closing.jpg',
    objectPosition: '46% 24%',
    cardTop: 374,
    cardHeight: 650,
    zoomFrom: 1.02,
    zoomTo: 1.08,
    borderColor: '#F59E0B',
    captionLeft: 'GENEVA 2026',
    captionRight: 'CHAMPION',
    bigTitle: 'SINDAROV',
    bigColor: '#FDE68A',
    subTitle: 'JAVOKHIR SINDAROV • 7.5 – 5.5',
    statBadge: 'COMMENT THE MOVE THAT SHOCKED YOU MOST',
  },
  vfx: [
    { type: 'flash', tStart: 55.500, tEnd: 55.68, color: '#FEF3C7', alpha: 0.42 },
    { type: 'gold_sweep', tStart: 55.500, tEnd: 56.10, color: '#FDE68A' },
  ],
});
sfxEvents.push({ sfx: 'sub_drop', t: 55.500, gain: 0.40, pocket: false });

// Assert contiguous zero-gap timeline across full 57.80s and verify all 137 plies are mapped
if (Math.abs(timeline[0].tStart) > 0.001) {
  throw new Error(`Timeline starts at ${timeline[0].tStart}, expected 0`);
}
for (let i = 0; i < timeline.length - 1; i++) {
  const diff = Math.abs(timeline[i].tEnd - timeline[i + 1].tStart);
  if (diff > 0.002) {
    throw new Error(`Timeline gap/overlap at index ${i}: ${timeline[i].tEnd} -> ${timeline[i + 1].tStart}`);
  }
}
if (Math.abs(timeline[timeline.length - 1].tEnd - DURATION) > 0.002) {
  throw new Error(`Timeline ends at ${timeline[timeline.length - 1].tEnd}, expected ${DURATION}`);
}

const baseScript = {
  meta: {
    template: 'viral_chess_cinema.html',
    fps: FPS,
    width: 1080,
    height: 1920,
    duration: DURATION,
    flipped: false,
    title: 'Game 13 Full Game — Sindarov vs Gukesh (Mozart Requiem Remix)',
  },
  previewTimes: [
    0.60,   // Hook Matchup Portrait + Championship Match Point
    3.50,   // 1. e4 c5 live board opening
    8.60,   // 9. Bxc6+! Great move cyan ripple
    13.80,  // 18. Qe2? Mistake
    16.00,  // 19... Nxe3! Great move
    25.60,  // 39-min FIDE Clock Cutaway (Gukesh)
    30.80,  // Passed d-pawn fast burst (Moves 39-48)
    34.40,  // 49... d2 threatens d1=Q
    38.60,  // What did Sindarov find? Countdown puzzle
    40.40,  // DROP: 50. Nxe6! Only Saving Move
    46.10,  // 3D Spotlight: 56. Qxd1 destroys 2nd Queen
    56.40,  // Coronation Finale: New World Champion
  ],
  audio: {
    track: 'assets/music/remixes/mozart_requiem_bass_58s.mp3',
    windowStartSec: remixBeatsDoc.windowStartSec ?? 0.0,
    bedGain: 0.78,
    fadeInSec: 0.02,
    fadeOutSec: 0.35,
    pockets: [
      { tStart: 5.25, tEnd: 5.333, gain: 0.55 },
      { tStart: 45.24, tEnd: 45.333, gain: 0.48 },
      { tStart: 51.90, tEnd: 52.000, gain: 0.45 },
    ],
  },
  camera25d: [
    { t: 0.0, zoom: 1.00, focusFile: 3.5, focusRank: 3.5, tiltX: 0, dutchDeg: 0 },
    { t: 5.3, zoom: 1.00, focusFile: 3.5, focusRank: 3.5, tiltX: 1.8, dutchDeg: 0 },
    { t: 8.3, zoom: 1.028, focusFile: 3.1, focusRank: 4.1, tiltX: 3.2, dutchDeg: -0.4, ease: 'quadInOut' },
    { t: 13.5, zoom: 1.01, focusFile: 3.5, focusRank: 3.5, tiltX: 2.2, dutchDeg: 0.0 },
    { t: 16.0, zoom: 1.032, focusFile: 3.8, focusRank: 3.0, tiltX: 3.5, dutchDeg: 0.5, ease: 'quadInOut' },
    { t: 22.6, zoom: 1.02, focusFile: 4.2, focusRank: 3.4, tiltX: 2.6, dutchDeg: 0.0 },
    { t: 31.8, zoom: 1.005, focusFile: 3.5, focusRank: 3.5, tiltX: 2.0, dutchDeg: 0.0 },
    { t: 35.0, zoom: 1.038, focusFile: 3.5, focusRank: 3.2, tiltX: 3.6, dutchDeg: -0.6, ease: 'quadInOut' },
    { t: 39.8, zoom: 1.045, focusFile: 3.6, focusRank: 3.3, tiltX: 3.8, dutchDeg: -0.6, ease: 'cubicInOut' },
    { t: 40.3, zoom: 1.012, focusFile: 3.5, focusRank: 3.5, tiltX: 2.5, dutchDeg: 0.0, ease: 'expoOut' },
    { t: 43.8, zoom: 1.040, focusFile: 3.4, focusRank: 2.9, tiltX: 3.8, dutchDeg: 0.6, ease: 'snap' },
    { t: 48.0, zoom: 1.018, focusFile: 3.6, focusRank: 3.4, tiltX: 2.6, dutchDeg: 0.0, ease: 'cubicOut' },
    { t: 52.0, zoom: 1.032, focusFile: 3.8, focusRank: 3.2, tiltX: 3.0, dutchDeg: 0.0, ease: 'snap' },
    { t: 53.3, zoom: 1.00, focusFile: 3.5, focusRank: 3.5, tiltX: 0, dutchDeg: 0, ease: 'cubicOut' },
  ],
  camera3d: [
    { t: 45.20, radius: 12.6, azimuthDeg: 18, elevationDeg: 43, focusFile: 3.1, focusRank: 3.0, fov: 40 },
    { t: 45.95, radius: 10.2, azimuthDeg: -12, elevationDeg: 35, focusFile: 3.0, focusRank: 1.50, fov: 38, ease: 'snap' },
    { t: 47.33, radius: 10.6, azimuthDeg: -26, elevationDeg: 33, focusFile: 3.1, focusRank: 1.65, fov: 38, ease: 'cubicOut' },
  ],
  shakes,
  moves: movesAudio,
  sfxEvents,
  timeline,
};

const phonkScript = {
  ...baseScript,
  meta: {
    ...baseScript.meta,
    title: 'Game 13 Full Game — Sindarov vs Gukesh (Phonk Drop @ 40.0s)',
  },
  audio: {
    track: 'assets/music/phonk/soundore_tiktok_phonk.mp3',
    windowStartSec: 20.90,
    bedGain: 0.68,
    fadeInSec: 0.05,
    fadeOutSec: 1.50,
    pockets: [
      { tStart: 39.91, tEnd: 40.00, gain: 0.12 },
      { tStart: 45.24, tEnd: 45.333, gain: 0.35 },
      { tStart: 51.90, tEnd: 52.000, gain: 0.38 },
    ],
  },
};

fs.mkdirSync(path.dirname(OUT_MAIN), { recursive: true });
fs.writeFileSync(OUT_MAIN, JSON.stringify(baseScript, null, 2));
fs.writeFileSync(OUT_PHONK, JSON.stringify(phonkScript, null, 2));

console.log(`Built Game 13 Main (Mozart Remix) -> ${OUT_MAIN}`);
console.log(`Built Game 13 Phonk Alternate   -> ${OUT_PHONK}`);
console.log(`Duration: ${DURATION}s (${Math.round(DURATION * FPS)} frames), Segments: ${timeline.length}, Audio moves: ${movesAudio.length}, SFX: ${sfxEvents.length}`);
