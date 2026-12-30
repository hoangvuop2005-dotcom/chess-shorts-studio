#!/usr/bin/env node
/**
 * studio/kinetic_puzzle/clone_pipeline/build_clone_script.mjs
 *
 * Stage 3 of the Pixel-Exact Chess Clone & Cross-Puzzle Retargeting Pipeline:
 *   --mode exact    : Compiles 100% frame-for-frame procedural clone script from exact_telemetry.json
 *                     (zero raw video pixels copied, zero third-party watermark!)
 *   --mode retarget : Retargets the extracted camera offset curves, breathing radial vignette,
 *                     2D slam blur profile, accent bars, Mistake editorial timing, and Batida audio
 *                     onto ANY new Stockfish-verified puzzle JSON.
 */
import fs from 'node:fs';
import path from 'node:path';

const FILES = 'abcdefgh';

function parseArgs(argv) {
  const args = {
    puzzle: null,
    telemetry: null,
    audioMeta: null,
    mode: 'exact',
    aspect: '1:1',
    pieceSet: 'neo_png',
    watermark: '',
    fxPack: 'none',
    out: null,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--puzzle') args.puzzle = argv[++i];
    else if (a === '--telemetry') args.telemetry = argv[++i];
    else if (a === '--audio-meta') args.audioMeta = argv[++i];
    else if (a === '--mode') args.mode = argv[++i];
    else if (a === '--aspect') args.aspect = argv[++i];
    else if (a === '--piece-set') args.pieceSet = argv[++i];
    else if (a === '--watermark') args.watermark = argv[++i];
    else if (a === '--fx-pack') args.fxPack = argv[++i];
    else if (a === '--out') args.out = argv[++i];
  }
  if (!args.puzzle || !args.telemetry || !args.out) {
    console.error('Usage: node build_clone_script.mjs --puzzle <p.json> --telemetry <t.json> [--audio-meta <a.json>] [--mode exact|retarget] [--aspect 1:1|9:16] [--fx-pack none|electric_cinema] --out <script.json>');
    process.exit(1);
  }
  return args;
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

function sqToBoardXY(sq, flipped = false) {
  const f = FILES.indexOf(sq[0]);
  const r = parseInt(sq[1], 10) - 1;
  return {
    x: (flipped ? (7 - f) : f) + 0.5,
    y: (flipped ? r : (7 - r)) + 0.5,
  };
}

function buildEventsFromTelemetry(puzzle, tel, fToT) {
  const mt = tel.moveTimings || {};
  const events = [];
  const cues = [];
  const mTrack = tel.mistakeTrack || {};
  const hardCutF = tel.hardCutFrame ?? 589;
  const numFrames = tel.numFrames ?? 601;
  const dur = fToT(numFrames);

  const preFallback = [[0, 4], [40, 43], [70, 76], [105, 110], [135, 140]];
  (puzzle.preludeMoves || []).forEach((mv, i) => {
    const rec = mt[`pre_${i}`];
    const [dfS, dfE] = preFallback[i] || [i * 30, i * 30 + 5];
    const fS = rec ? rec.startFrame : dfS;
    const fE = rec ? rec.landFrame : dfE;
    events.push({
      type: 'move',
      phase: 'prelude',
      t: fToT(fS),
      tMoveDur: fToT(Math.max(1, fE - fS)),
      san: mv.san,
      from: mv.from,
      to: mv.to,
      piece: mv.piece,
      color: mv.color,
      captured: mv.captured || null,
      promotion: mv.promotion || null,
      isPromotion: Boolean(mv.isPromotion),
      inCheck: Boolean(mv.inCheck),
      kingInCheckSq: mv.kingInCheckSq || null,
      classification: mv.classification || 'best',
      fenBefore: mv.fenBefore,
      fenAfter: mv.fenAfter,
    });
    cues.push({ t: fToT(fS), label: `prelude_${mv.san}` });
  });

  const miss = puzzle.missMove;
  if (miss) {
    const rec = mt.miss;
    const fS = rec ? rec.startFrame : 162;
    const fE = rec ? rec.landFrame : 164;
    events.push({
      type: 'miss',
      phase: 'miss',
      t: fToT(fS),
      tMoveDur: fToT(Math.max(1, fE - fS)),
      tEnd: fToT(282),
      san: miss.san,
      from: miss.from,
      to: miss.to,
      piece: miss.piece,
      color: miss.color,
      captured: miss.captured || null,
      promotion: miss.promotion || null,
      inCheck: Boolean(miss.inCheck),
      kingInCheckSq: miss.kingInCheckSq || null,
      classification: miss.classification || 'miss',
      fenBefore: miss.fenBefore,
      fenAfter: miss.fenAfter,
    });
    cues.push({ t: fToT(fS), label: `miss_${miss.san}` });

    events.push({
      type: 'mistakeMontage',
      tStart: fToT(mTrack.tStartFrame ?? 187),
      tEnd: fToT(mTrack.tEndFrame ?? 281),
      keyword: mTrack.keyword || puzzle.keyword || 'Mistake',
      cutFrames: mTrack.cutFrames || [],
      cutDur: 0.17,
    });
    const rw = mt.rewind;
    events.push({
      type: 'rewind',
      tStart: fToT(rw ? rw.startFrame : 181),
      tEnd: fToT(rw ? rw.landFrame : 216),
      from: miss.to,
      to: miss.from,
      piece: miss.piece,
      color: miss.color,
      fenBeforeMiss: miss.fenBefore,
    });
  }

  const br = puzzle.brilliantMove;
  if (br) {
    events.push({
      type: 'giantWindup',
      tStart: fToT(286),
      tEnd: fToT(320),
      from: br.from,
      to: br.to,
      piece: br.piece,
      color: br.color,
      corridorSquares: br.corridorSquares || [br.from, br.to],
      fen: br.fenBefore,
    });
    events.push({
      type: 'brilliantDrop',
      t: fToT(320),
      tEnd: fToT(410),
      san: br.san,
      from: br.from,
      to: br.to,
      piece: br.piece,
      color: br.color,
      captured: br.captured || null,
      inCheck: Boolean(br.inCheck),
      kingInCheckSq: br.kingInCheckSq || null,
      corridorSquares: br.corridorSquares || [br.from, br.to],
      fenBefore: br.fenBefore,
      fenAfter: br.fenAfter,
      pulseBeats: [338, 355, 373, 390].map(fToT),
    });
    cues.push({ t: fToT(320), label: `brilliant_${br.san}` });
  }

  const finFallback = [[410, 429], [434, 460], [481, 494], [498, 512], [516, 533], [536, 551]];
  (puzzle.finishMoves || []).forEach((fm, i) => {
    const rec = mt[`fin_${i}`];
    const [dfS, dfE] = finFallback[i] || [415 + i * 24, 429 + i * 24];
    const fS = rec ? rec.startFrame : dfS;
    const fE = rec ? rec.landFrame : dfE;
    const isMate = Boolean(fm.isCheckmate);
    events.push({
      type: 'move',
      phase: isMate ? 'mate' : 'finish',
      t: fToT(fS),
      tMoveDur: fToT(Math.max(1, fE - fS)),
      san: fm.san,
      from: fm.from,
      to: fm.to,
      piece: fm.piece,
      color: fm.color,
      captured: fm.captured || null,
      promotion: fm.promotion || null,
      isPromotion: Boolean(fm.isPromotion),
      promoMorphTime: fm.isPromotion ? fToT(555) : null,
      inCheck: Boolean(fm.inCheck),
      isCheckmate: isMate,
      kingInCheckSq: fm.kingInCheckSq || null,
      escapeSquares: fm.escapeSquares || [],
      classification: fm.classification || 'best',
      fenBefore: fm.fenBefore,
      fenAfter: fm.fenAfter,
    });
    cues.push({ t: fToT(fS), label: isMate ? `mate_${fm.san}` : `finish_${fm.san}` });
    if (isMate) {
      events.push({
        type: 'kingTopple',
        tStart: fToT(563),
        tEnd: dur,
        kingSq: fm.kingInCheckSq,
        kingColor: fm.color === 'w' ? 'b' : 'w',
      });
    }
  });

  events.sort((a, b) => (a.t ?? a.tStart ?? 0) - (b.t ?? b.tStart ?? 0));
  return { events, cues, hardCutT: fToT(hardCutF) };
}

function parseFenBoard(fen) {
  const board = {};
  const rows = fen.split(' ')[0].split('/');
  for (let ry = 0; ry < 8; ry++) {
    let f = 0;
    for (const ch of rows[ry]) {
      if (ch >= '1' && ch <= '8') f += parseInt(ch, 10);
      else {
        board[FILES[f] + String(8 - ry)] = ch;
        f++;
      }
    }
  }
  return board;
}

function findCheckingSquares(fen, kingSq, moverColor) {
  if (!fen || !kingSq) return [];
  const board = parseFenBoard(fen);
  const kf = FILES.indexOf(kingSq[0]);
  const kr = parseInt(kingSq[1], 10);
  const isMine = (ch) => ch && (moverColor === 'w' ? ch === ch.toUpperCase() : ch === ch.toLowerCase());
  const checkers = [];
  const addIf = (f, r, matchLower) => {
    if (f < 0 || f > 7 || r < 1 || r > 8) return;
    const sq = FILES[f] + String(r);
    const ch = board[sq];
    if (isMine(ch) && ch.toLowerCase() === matchLower) checkers.push(sq);
  };
  // Pawn checks
  const pr = moverColor === 'w' ? kr - 1 : kr + 1;
  addIf(kf - 1, pr, 'p');
  addIf(kf + 1, pr, 'p');
  // Knight checks
  for (const [df, dr] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]) {
    addIf(kf + df, kr + dr, 'n');
  }
  // Sliding rays (rook/queen + bishop/queen)
  const rays = [
    [1, 0, 'r'], [-1, 0, 'r'], [0, 1, 'r'], [0, -1, 'r'],
    [1, 1, 'b'], [1, -1, 'b'], [-1, 1, 'b'], [-1, -1, 'b'],
  ];
  for (const [df, dr, kind] of rays) {
    let f = kf + df;
    let r = kr + dr;
    while (f >= 0 && f <= 7 && r >= 1 && r <= 8) {
      const sq = FILES[f] + String(r);
      const ch = board[sq];
      if (ch) {
        if (isMine(ch)) {
          const lo = ch.toLowerCase();
          if (lo === kind || lo === 'q') checkers.push(sq);
        }
        break;
      }
      f += df;
      r += dr;
    }
  }
  return checkers;
}

const easeOutCubic = (p) => 1 - Math.pow(1 - clamp(p, 0, 1), 3);
const easeInOutCubic = (p) => {
  const x = clamp(p, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};
const easeOutBack = (p, c1 = 1.70158) => {
  const x = clamp(p, 0, 1) - 1;
  return 1 + (c1 + 1) * x * x * x + c1 * x * x;
};
const expoOut = (p, g = 2.8) => {
  const x = clamp(p, 0, 1);
  return x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.pow(1 - x, g);
};

function buildRetargetExactClonePayload(puzzle, tel, fps, fxPackName = 'none') {
  const N = tel.numFrames || 601;
  const flipped = puzzle.perspective === 'b';
  const srcCams = tel.cameraFrames || [];
  const srcPreMvs = puzzle.preludeMoves || [];
  const srcFinMvs = puzzle.finishMoves || [];
  const miss = puzzle.missMove;
  const br = puzzle.brilliantMove;
  const fToT = (f) => Number((f / fps).toFixed(4));
  const pieceCode = (color, piece) => (color === 'w' ? 'w' : 'b') + String(piece).toUpperCase();
  const badgeSide = (sq) => (sqToBoardXY(sq, flipped).x >= 6.0 ? 'left' : 'right');

  const clsColor = (cls) => {
    switch (cls) {
      case 'best': return [80, 202, 81];
      case 'great': return [154, 170, 237];
      case 'inaccuracy': return [248, 239, 131];
      case 'mistake': return [242, 165, 68];
      case 'miss': return [245, 138, 140];
      case 'brilliant': return [82, 208, 207];
      case 'forced': return [162, 178, 164];
      default: return [104, 226, 110];
    }
  };

  // V3 Smooth frame schedule across the 601-frame Batida blueprint
  const preN = srcPreMvs.length;
  const preSlots = [];
  if (preN > 0) {
    const spanS = 8;
    const spanE = 152;
    const step = (spanE - spanS) / preN;
    for (let i = 0; i < preN; i++) {
      const fS = Math.round(spanS + i * step);
      const fDur = clamp(Math.round(step * 0.62), 18, 28);
      preSlots.push({ fS, fE: Math.min(spanE, fS + fDur), fDur });
    }
  }

  const missFS = 160;
  const missFE = 179; // 19f smooth glide f160..f178, lands f179
  const missRef = miss?.refutationLine?.[0] || null;
  const rwStart = missRef ? 240 : 181;
  const rwEnd = missRef ? 276 : 216; // 36f chrono rewind or 35f immediate rewind

  const windupFS = 286;
  const dropF = 320;

  const finN = srcFinMvs.length;
  const finSlots = [];
  if (finN === 1) {
    finSlots.push({ fS: 535, fE: 555, coilFS: 512, fDur: 20, isMateSlot: Boolean(srcFinMvs[0].isCheckmate) });
  } else if (finN === 2) {
    finSlots.push({ fS: 410, fE: 436, coilFS: null, fDur: 26, isMateSlot: false });
    finSlots.push({ fS: 535, fE: 555, coilFS: 512, fDur: 20, isMateSlot: true });
  } else if (finN >= 3) {
    const finSpanS = 410;
    const finSpanE = 532;
    const step = (finSpanE - finSpanS) / (finN - 1);
    for (let i = 0; i < finN - 1; i++) {
      const fS = Math.round(finSpanS + i * step);
      const fDur = clamp(Math.round(step * 0.68), 14, 24);
      finSlots.push({ fS, fE: Math.min(533, fS + fDur), coilFS: null, fDur, isMateSlot: false });
    }
    finSlots.push({ fS: 537, fE: 555, coilFS: 525, fDur: 18, isMateSlot: Boolean(srcFinMvs[finN - 1].isCheckmate) });
  }

  const fenByFrame = {};
  const squareFxFrames = {};
  const badgeFrames = {};
  const pieceTracks = {};
  const hiddenSquaresByFrame = {};
  const events = [];
  const cues = [];

  const addHide = (f, sq) => {
    if (f < 0 || f >= N || !sq) return;
    const k = String(f);
    if (!hiddenSquaresByFrame[k]) hiddenSquaresByFrame[k] = [];
    if (!hiddenSquaresByFrame[k].includes(sq)) hiddenSquaresByFrame[k].push(sq);
  };
  const addTrack = (f, obj) => {
    if (f < 0 || f >= N) return;
    const k = String(f);
    if (!pieceTracks[k]) pieceTracks[k] = [];
    pieceTracks[k].push(obj);
  };
  const pushHl = (fS, fE, spec, fadeIn = 5, fadeOut = 7) => {
    const baseA = spec.alpha ?? 0.78;
    const lastF = fE === null ? N - 1 : Math.min(N - 1, fE);
    for (let f = Math.max(0, fS); f <= lastF; f++) {
      if (tel.outroFrames?.[String(f)] !== undefined) continue;
      const aIn = fadeIn > 0 ? easeOutCubic((f - fS + 1) / fadeIn) : 1.0;
      const aOut = (fE !== null && fadeOut > 0) ? easeOutCubic((lastF - f + 1) / fadeOut) : 1.0;
      const alpha = Number((baseA * Math.min(aIn, aOut)).toFixed(4));
      if (alpha <= 0.01) continue;
      const k = String(f);
      if (!squareFxFrames[k]) squareFxFrames[k] = [];
      squareFxFrames[k].push({ ...spec, alpha });
    }
  };
  const pushBadge = (fInS, fInE, fOutS, fOutE, spec) => {
    const endF = fOutE === null ? N - 1 : Math.min(N - 1, fOutE);
    for (let f = Math.max(0, fInS); f <= endF; f++) {
      if (tel.outroFrames?.[String(f)] !== undefined) continue;
      let alpha = 1.0;
      let scale = 1.0;
      if (f <= fInE) {
        const p = clamp((f - fInS + 1) / Math.max(1, fInE - fInS + 1), 0, 1);
        alpha = easeOutCubic(p);
        scale = lerp(0.38, 1.0, easeOutBack(p));
      } else if (fOutS !== null && f >= fOutS) {
        const p = clamp((f - fOutS + 1) / Math.max(1, endF - fOutS + 1), 0, 1);
        alpha = 1.0 - easeOutCubic(p);
        scale = lerp(1.0, 0.88, easeOutCubic(p));
      }
      if (alpha <= 0.01) continue;
      const k = String(f);
      if (!badgeFrames[k]) badgeFrames[k] = [];
      badgeFrames[k].push({ ...spec, alpha: Number(alpha.toFixed(4)), scale: Number(scale.toFixed(4)) });
    }
  };

  // --- Base FEN per frame (clean continuous state transitions) ---
  for (let f = 0; f < N; f++) {
    if (tel.outroFrames?.[String(f)] !== undefined) continue;
    let activeFen = puzzle.startFen;
    if (f < missFS) {
      for (let i = 0; i < preN; i++) {
        if (f >= preSlots[i].fE) activeFen = srcPreMvs[i].fenAfter;
      }
    } else if (f < windupFS && miss) {
      if (f < missFE) activeFen = miss.fenBefore;
      else if (f < rwEnd) activeFen = miss.fenAfter;
      else activeFen = miss.fenBefore;
    } else if (f < dropF && br) {
      activeFen = br.fenBefore;
    } else if (f < 410 && br) {
      activeFen = br.fenAfter;
    } else {
      activeFen = br ? br.fenAfter : puzzle.startFen;
      for (let i = 0; i < finN; i++) {
        if (f >= finSlots[i].fE) activeFen = srcFinMvs[i].fenAfter;
      }
    }
    fenByFrame[String(f)] = activeFen;
  }

  // --- 1. Prelude moves (18-28f smooth expoOut glides + Knight parabolic lift + overlapping badges) ---
  const fxTrails = [];
  const fxLasers = [];
  const fxImpacts = [];
  const fxAuras = [];
  const fxBolts = [];
  const fxSlashes = [];
  const fxRgbPulses = [];

  srcPreMvs.forEach((mv, i) => {
    const { fS, fE, fDur } = preSlots[i];
    const nextFS = i + 1 < preN ? preSlots[i + 1].fS : missFS;
    const p0 = sqToBoardXY(mv.from, flipped);
    const p1 = sqToBoardXY(mv.to, flipped);
    const isKnight = mv.piece === 'n';
    const [r, g, b] = clsColor(mv.classification);

    events.push({
      type: 'move', phase: 'prelude', t: fToT(fS), tMoveDur: fToT(fDur),
      san: mv.san, from: mv.from, to: mv.to, piece: mv.piece, color: mv.color,
      captured: mv.captured || null, promotion: mv.promotion || null, inCheck: Boolean(mv.inCheck),
      kingInCheckSq: mv.kingInCheckSq || null,
      classification: mv.classification || 'best', fenBefore: mv.fenBefore, fenAfter: mv.fenAfter,
    });
    cues.push({ t: fToT(fS), label: `prelude_${mv.san}` });

    pushHl(fS, nextFS + 4, { sq: mv.from, r, g, b, alpha: 0.36, glowPx: 6 }, 5, 7);
    pushHl(fS, nextFS + 6, { sq: mv.to, r, g, b, alpha: 0.72, glowPx: 14 }, 5, 7);
    if (mv.inCheck && mv.kingInCheckSq) {
      pushHl(fE - 4, nextFS + 8, { sq: mv.kingInCheckSq, r: 235, g: 76, b: 84, alpha: 0.80, glowPx: 18 }, 4, 8);
      const checkers = findCheckingSquares(mv.fenAfter, mv.kingInCheckSq, mv.color);
      const laserSrcs = checkers.length ? checkers : [mv.to];
      laserSrcs.forEach((srcSq, ci) => {
        fxLasers.push({
          fStart: fE - 4, fEnd: nextFS + 8, from: srcSq, to: mv.kingInCheckSq,
          color: ci === 0 ? '#FF4D5A' : '#00F0FF', width: checkers.length > 1 ? 8 : 6, alpha: 0.92,
        });
      });
      fxImpacts.push({ f: fE - 1, dur: 18, sq: mv.kingInCheckSq, color: '#FF4D5A', maxR: 210, lineW: 8 });
      if (checkers.length > 1) {
        // Double-check climax accent!
        fxAuras.push({ fStart: fE, fEnd: nextFS + 12, sq: mv.to, color: '#FF9838', radiusTile: 0.50, alpha: 0.90 });
        fxBolts.push({ fStart: fE - 3, fEnd: fE + 12, from: 'SKY', to: mv.kingInCheckSq, color: '#00E5FF', seed: 31 + i, segments: 13, jitterTile: 0.42 });
      }
    }

    pushBadge(fE - 4, fE + 6, nextFS + 2, nextFS + 10, {
      sq: mv.to, cls: mv.classification || 'best', side: badgeSide(mv.to),
    });

    for (let f = fS; f < fE; f++) {
      const p = (f - fS) / Math.max(1, fDur);
      const u = expoOut(p, 2.8);
      addHide(f, mv.from);
      if (mv.captured) {
        addHide(f, mv.to);
        if (f < fS + 10) {
          const cp = (f - fS) / 10;
          addTrack(f, {
            code: pieceCode(mv.color === 'w' ? 'b' : 'w', mv.captured),
            x: p1.x, y: p1.y, scale: lerp(1.0, 0.35, cp), rotDeg: lerp(0, 48, cp), alpha: 1.0 - cp,
          });
        }
      }
      const arc = isKnight ? Math.sin(Math.PI * p) : 0;
      addTrack(f, {
        code: pieceCode(mv.color, mv.piece),
        x: lerp(p0.x, p1.x, u),
        y: lerp(p0.y, p1.y, u) - 0.28 * arc,
        scale: 1.0 + 0.14 * arc,
        rotDeg: 0,
        alpha: 1.0,
      });
    }
    fxTrails.push({
      fStart: fS, fEnd: fE - 1, from: mv.from, to: mv.to,
      color: mv.color === 'w' ? '#00E5FF' : '#3DF59C',
      isArc: isKnight, width: isKnight ? 20 : 16,
    });
  });

  // --- 2. Miss move + V3 Mistake Text Match Cut + Ghost Refutation + Chrono Rewind ---
  if (miss) {
    const p0 = sqToBoardXY(miss.from, flipped);
    const p1 = sqToBoardXY(miss.to, flipped);
    const [r, g, b] = clsColor(miss.classification || 'miss');
    events.push({
      type: 'miss', phase: 'miss', t: fToT(missFS), tMoveDur: fToT(missFE - missFS), tEnd: fToT(282),
      san: miss.san, from: miss.from, to: miss.to, piece: miss.piece, color: miss.color,
      inCheck: Boolean(miss.inCheck), kingInCheckSq: miss.kingInCheckSq || null,
      classification: miss.classification || 'miss', fenBefore: miss.fenBefore, fenAfter: miss.fenAfter,
    });
    cues.push({ t: fToT(missFS), label: `miss_${miss.san}` });
    events.push({
      type: 'mistakeMontage',
      tStart: fToT(tel.mistakeTrack?.tStartFrame ?? 187),
      tEnd: fToT(tel.mistakeTrack?.tEndFrame ?? 281),
      keyword: puzzle.keyword || 'Mistake',
      cutFrames: tel.mistakeTrack?.cutFrames || [],
    });
    events.push({
      type: 'rewind', tStart: fToT(rwStart), tEnd: fToT(rwEnd),
      from: miss.to, to: miss.from, piece: miss.piece, color: miss.color, fenBeforeMiss: miss.fenBefore,
    });

    pushHl(missFS, 285, { sq: miss.from, r, g, b, alpha: 0.36, glowPx: 8 }, 5, 12);
    pushHl(missFS, 285, { sq: miss.to, r, g, b, alpha: 0.78, glowPx: 16 }, 5, 12);
    if (miss.kingInCheckSq) {
      pushHl(missFE - 4, 285, { sq: miss.kingInCheckSq, r: 235, g: 92, b: 96, alpha: 0.80, glowPx: 18 }, 4, 12);
    }
    pushBadge(168, 176, 276, 283, {
      sq: miss.to, cls: miss.classification || 'miss', side: badgeSide(miss.to),
    });

    for (let f = missFS; f < missFE; f++) {
      const p = (f - missFS) / Math.max(1, missFE - missFS);
      const u = expoOut(p, 2.8);
      addHide(f, miss.from);
      addTrack(f, {
        code: pieceCode(miss.color, miss.piece),
        x: lerp(p0.x, p1.x, u), y: lerp(p0.y, p1.y, u), scale: 1.0, rotDeg: 0, alpha: 1.0,
      });
    }
    for (let f = rwStart; f < rwEnd; f++) {
      const p = (f - rwStart) / Math.max(1, rwEnd - rwStart);
      const u = easeInOutCubic(p);
      addHide(f, miss.to);
      addTrack(f, {
        code: pieceCode(miss.color, miss.piece),
        x: lerp(p1.x, p0.x, u), y: lerp(p1.y, p0.y, u),
        scale: 1.0 + 0.08 * Math.sin(Math.PI * p),
        rotDeg: -12 * Math.sin(Math.PI * p),
        alpha: 1.0,
      });
    }
    fxTrails.push({ fStart: missFS, fEnd: missFE - 1, from: miss.from, to: miss.to, color: '#FF4058', isArc: miss.piece === 'n', width: 20 });
    fxImpacts.push({ f: missFE - 1, dur: 20, sq: miss.to, color: '#FF3048', maxR: 225, lineW: 9 });
    fxSlashes.push({ fStart: missFE - 2, fEnd: missFE + 13, sq: miss.to, color: '#FF3048', angleDeg: -38, spanTile: 1.7, width: 15 });
  }

  // --- 3. Giant Corridor Windup (f286..f319) + Brilliant Drop (f320..f409) ---
  if (br) {
    const p0 = sqToBoardXY(br.from, flipped);
    const p1 = sqToBoardXY(br.to, flipped);
    const corr = br.corridorSquares || [br.from, br.to];
    events.push({
      type: 'giantWindup', tStart: fToT(windupFS), tEnd: fToT(dropF),
      from: br.from, to: br.to, piece: br.piece, color: br.color, corridorSquares: corr, fen: br.fenBefore,
    });
    events.push({
      type: 'brilliantDrop', t: fToT(dropF), tEnd: fToT(410),
      san: br.san, from: br.from, to: br.to, piece: br.piece, color: br.color,
      captured: br.captured || null, inCheck: Boolean(br.inCheck), kingInCheckSq: br.kingInCheckSq || null,
      corridorSquares: corr, fenBefore: br.fenBefore, fenAfter: br.fenAfter,
      pulseBeats: [338, 355, 373, 390].map(fToT),
    });
    cues.push({ t: fToT(dropF), label: `brilliant_${br.san}` });

    corr.forEach((sq) => {
      pushHl(windupFS, dropF + 2, { sq, r: 82, g: 208, b: 207, alpha: 0.50, glowPx: 14 }, 6, 4);
    });
    for (let f = windupFS; f < dropF; f++) {
      const wp = (f - windupFS) / Math.max(1, dropF - windupFS);
      const posP = Math.pow(wp, 1.32);
      const sc = lerp(1.0, 1.08, wp) + 1.22 * Math.sin(Math.PI * wp);
      const rotDeg = wp < 0.22
        ? lerp(0, -58, Math.sin((wp / 0.22) * Math.PI * 0.5))
        : lerp(-58, 360, Math.pow((wp - 0.22) / 0.78, 1.15));
      addHide(f, br.from);
      addTrack(f, {
        code: pieceCode(br.color, br.piece),
        x: lerp(p0.x, p1.x, posP),
        y: lerp(p0.y, p1.y, posP),
        scale: Number(sc.toFixed(4)),
        rotDeg: Number(rotDeg.toFixed(2)),
        alpha: 1.0,
      });
    }
    // Smooth landing settle f320..f326 (C0 continuous scale into upright piece)
    for (let f = dropF; f < dropF + 6; f++) {
      const sp = (f - dropF) / 6;
      addHide(f, br.to);
      addTrack(f, {
        code: pieceCode(br.color, br.piece),
        x: p1.x, y: p1.y,
        scale: Number(lerp(1.18, 1.0, easeOutCubic(sp)).toFixed(4)),
        rotDeg: 0, alpha: 1.0,
      });
    }
    pushHl(dropF, 412, { sq: br.to, r: 82, g: 208, b: 207, alpha: 0.80, glowPx: 22 }, 3, 6);
    if (br.inCheck && br.kingInCheckSq) {
      pushHl(dropF, 416, { sq: br.kingInCheckSq, r: 235, g: 98, b: 102, alpha: 0.82, glowPx: 22 }, 3, 8);
      fxLasers.push({ fStart: dropF, fEnd: 410, from: br.to, to: br.kingInCheckSq, color: '#00F0FF', width: 9, alpha: 0.95 });
      fxBolts.push({ fStart: dropF, fEnd: dropF + 14, from: br.to, to: br.kingInCheckSq, color: '#FFFFFF', seed: 47, segments: 10, jitterTile: 0.25 });
    }
    pushBadge(dropF, dropF + 7, 412, 418, { sq: br.to, cls: 'brilliant', side: badgeSide(br.to) });
    fxTrails.push({ fStart: windupFS, fEnd: dropF - 1, from: br.from, to: br.to, color: '#00F0FF', isArc: br.piece === 'n', width: 24 });
    fxImpacts.push({
      f: dropF, dur: 28, sq: br.to, starburst: true, rays: 26,
      color: '#00F0FF', colorA: 'rgba(255,255,255,0.92)', colorB: 'rgba(0,224,255,0.58)',
      maxR: 290, starR: 480, lineW: 11, alpha: 0.90,
    });
    fxAuras.push({ fStart: windupFS, fEnd: dropF - 1, from: br.from, to: br.to, color: '#00F0FF', radiusTile: 0.56, alpha: 0.94 });
    fxAuras.push({ fStart: dropF, fEnd: 409, sq: br.to, color: '#00F0FF', radiusTile: 0.50, alpha: 0.88 });
    fxBolts.push({ fStart: dropF - 2, fEnd: dropF + 18, from: 'SKY', to: br.to, color: '#00F0FF', seed: 19, segments: 15, jitterTile: 0.50 });
    fxSlashes.push({ fStart: dropF - 2, fEnd: dropF + 14, sq: br.to, color: '#00F0FF', angleDeg: -42, spanTile: 2.1, width: 18 });
    fxRgbPulses.push({ f: dropF, dur: 9, shiftPx: 14 });
  }

  // --- 4. Finish moves (shrink/spin capture + accelerating CW spiral mate + continuous hold/topple) ---
  srcFinMvs.forEach((fm, i) => {
    const { fS, fE, coilFS, fDur, isMateSlot } = finSlots[i];
    const nextFS = i + 1 < finN ? finSlots[i + 1].fS : null;
    const p0 = sqToBoardXY(fm.from, flipped);
    const p1 = sqToBoardXY(fm.to, flipped);
    const [r, g, b] = clsColor(fm.classification);
    const isKnight = fm.piece === 'n';
    const isMate = Boolean(fm.isCheckmate);

    events.push({
      type: 'move', phase: isMate ? 'mate' : 'finish', t: fToT(fS), tMoveDur: fToT(fDur),
      san: fm.san, from: fm.from, to: fm.to, piece: fm.piece, color: fm.color,
      captured: fm.captured || null, promotion: fm.promotion || null, inCheck: Boolean(fm.inCheck),
      isCheckmate: isMate, kingInCheckSq: fm.kingInCheckSq || null,
      escapeSquares: fm.escapeSquares || [],
      classification: fm.classification || 'best', fenBefore: fm.fenBefore, fenAfter: fm.fenAfter,
    });
    cues.push({ t: fToT(fS), label: isMate ? `mate_${fm.san}` : `finish_${fm.san}` });

    const hlEnd = isMate ? null : (nextFS ? nextFS + 4 : null);
    pushHl(fS, hlEnd, { sq: fm.from, r, g, b, alpha: 0.36, glowPx: 8 }, 4, 8);
    pushHl(isMate ? fE : fS, hlEnd, { sq: fm.to, r, g, b, alpha: 0.82, glowPx: 20 }, 4, 8);

    if (i === 0 && fm.captured) {
      // Captured brilliant piece shrinks & spins CW underneath
      const capCode = pieceCode(fm.color === 'w' ? 'b' : 'w', fm.captured);
      for (let f = fS; f <= fS + 11 && f < fE; f++) {
        const cp = (f - fS) / 11;
        addHide(f, fm.to);
        addTrack(f, {
          code: capCode, x: p1.x, y: p1.y,
          scale: Number(lerp(1.0, 0.28, easeOutCubic(cp)).toFixed(4)),
          rotDeg: Number(lerp(0, 78, easeOutCubic(cp)).toFixed(2)),
          alpha: Number((1.0 - cp).toFixed(4)),
        });
      }
      fxSlashes.push({ fStart: fS, fEnd: fS + 16, sq: fm.to, color: '#42F59E', angleDeg: 35, spanTile: 1.85, width: 16 });
      fxBolts.push({ fStart: fS + 1, fEnd: fS + 14, from: fm.from, to: fm.to, color: '#45F5A2', seed: 61, segments: 12, jitterTile: 0.36 });
      fxImpacts.push({ f: fE - 1, dur: 20, sq: fm.to, color: '#42F59E', maxR: 225, lineW: 9 });
    }

    if (coilFS !== null && isMateSlot) {
      // Charge coil right on fm.from before spiral launch
      for (let f = coilFS; f < fS; f++) {
        const cp = (f - coilFS) / Math.max(1, fS - coilFS);
        addHide(f, fm.from);
        addTrack(f, {
          code: pieceCode(fm.color, fm.piece),
          x: p0.x, y: p0.y,
          scale: Number(lerp(1.0, 1.32, easeOutCubic(cp)).toFixed(4)),
          rotDeg: Number(lerp(0, -25, easeOutCubic(cp)).toFixed(2)),
          alpha: 1.0,
        });
      }
      for (let f = fS; f < fE; f++) {
        const p = (f - fS) / Math.max(1, fDur);
        const u = Math.pow(p, 1.7);
        const arc = isKnight ? Math.sin(Math.PI * p) : 0;
        addHide(f, fm.from);
        addTrack(f, {
          code: pieceCode(fm.color, fm.piece),
          x: lerp(p0.x, p1.x, u),
          y: lerp(p0.y, p1.y, u) - 0.35 * arc,
          scale: Number(lerp(1.32, 1.08, u).toFixed(4)),
          rotDeg: Number(lerp(-25, 360, u).toFixed(2)),
          alpha: 1.0,
        });
      }
      fxAuras.push({ fStart: coilFS, fEnd: fS - 1, sq: fm.from, color: '#FFD84A', radiusTile: 0.56, alpha: 0.92 });
      fxAuras.push({ fStart: fS, fEnd: fE - 1, from: fm.from, to: fm.to, color: '#FFD84A', radiusTile: 0.52, alpha: 0.94 });
      fxTrails.push({ fStart: fS, fEnd: fE - 1, from: fm.from, to: fm.to, color: '#FFD84A', ease: 'pow', isArc: isKnight, width: 24 });
    } else {
      for (let f = fS; f < fE; f++) {
        const p = (f - fS) / Math.max(1, fDur);
        const u = expoOut(p, 2.8);
        const arc = isKnight ? Math.sin(Math.PI * p) : 0;
        addHide(f, fm.from);
        addTrack(f, {
          code: pieceCode(fm.color, fm.piece),
          x: lerp(p0.x, p1.x, u),
          y: lerp(p0.y, p1.y, u) - 0.28 * arc,
          scale: 1.0 + 0.14 * arc,
          rotDeg: 0, alpha: 1.0,
        });
      }
      if (i > 0 || !fm.captured) {
        fxTrails.push({ fStart: fS, fEnd: fE - 1, from: fm.from, to: fm.to, color: fm.color === 'w' ? '#00E5FF' : '#3DF59C', isArc: isKnight, width: 18 });
      }
    }

    if (isMate) {
      // Smooth landing settle f555..f561
      for (let f = fE; f < fE + 6; f++) {
        const sp = (f - fE) / 6;
        addHide(f, fm.to);
        addTrack(f, {
          code: pieceCode(fm.color, fm.piece),
          x: p1.x, y: p1.y,
          scale: Number(lerp(1.12, 1.0, easeOutCubic(sp)).toFixed(4)),
          rotDeg: 0, alpha: 1.0,
        });
      }
      // Continuous best checkmate badge f555..f588 & f600 (zero blink!)
      pushBadge(fE, fE + 7, null, null, { sq: fm.to, cls: fm.classification || 'best', side: badgeSide(fm.to) });
      fxAuras.push({ fStart: fE, fEnd: 588, sq: fm.to, color: '#FFD84A', radiusTile: 0.48, alpha: 0.85 });
      fxImpacts.push({
        f: fE, dur: 30, sq: fm.to, starburst: true, rays: 28,
        color: '#FFD84A', colorA: 'rgba(255,248,200,0.96)', colorB: 'rgba(62,245,155,0.58)',
        maxR: 320, starR: 520, lineW: 12, alpha: 0.92,
      });
      fxRgbPulses.push({ f: fE, dur: 11, shiftPx: 16 });

      if (fm.kingInCheckSq) {
        const kSq = fm.kingInCheckSq;
        const kPt = sqToBoardXY(kSq, flipped);
        const toppleDir = kPt.x >= 6.0 ? -1 : 1; // Tip inward toward board center on h-file
        events.push({
          type: 'kingTopple', tStart: fToT(563), tEnd: fToT(N),
          kingSq: kSq, kingColor: fm.color === 'w' ? 'b' : 'w',
        });
        pushHl(fE, null, { sq: kSq, r: 224, g: 58, b: 64, alpha: 0.86, glowPx: 24 }, 3, 0);
        fxLasers.push({ fStart: fE, fEnd: N - 1, from: fm.to, to: kSq, color: '#FFD84A', width: 9, alpha: 0.96 });
        fxBolts.push({ fStart: fE - 1, fEnd: fE + 21, from: 'SKY', to: kSq, color: '#FFD84A', seed: 73, segments: 16, jitterTile: 0.50 });
        fxBolts.push({ fStart: fE, fEnd: fE + 15, from: fm.to, to: kSq, color: '#00F0FF', seed: 89, segments: 10, jitterTile: 0.30 });
        fxSlashes.push({ fStart: fE - 1, fEnd: fE + 15, sq: kSq, color: '#FFD84A', angleDeg: -38, spanTile: 2.2, width: 18 });
        fxSlashes.push({ fStart: fE + 1, fEnd: fE + 17, sq: kSq, color: '#FFFFFF', angleDeg: 48, spanTile: 1.9, width: 14 });
        fxImpacts.push({ f: 563, dur: 25, sq: kSq, color: '#FF4058', maxR: 280, lineW: 11 });
        fxRgbPulses.push({ f: 563, dur: 7, shiftPx: 10 });

        // Monotonic King topple f563..f577 held through f588 & f600
        for (let f = 563; f < N; f++) {
          if (tel.outroFrames?.[String(f)] !== undefined) continue;
          const tp = clamp((f - 563) / 14.0, 0, 1);
          const rot = toppleDir * 115 * easeOutCubic(tp);
          addHide(f, kSq);
          addTrack(f, {
            code: pieceCode(fm.color === 'w' ? 'b' : 'w', 'k'),
            x: kPt.x + toppleDir * 0.06 * easeOutCubic(tp),
            y: kPt.y,
            scale: lerp(1.0, 0.94, easeOutCubic(tp)),
            rotDeg: Number(rot.toFixed(2)),
            alpha: 1.0,
          });
        }
      }
    } else {
      const bOutS = nextFS ? Math.min(nextFS + 2, 509) : 509;
      const bInS = i === 0 ? Math.max(fS + 12, 422) : fE - 4;
      pushBadge(bInS, bInS + 8, bOutS, bOutS + 7, {
        sq: fm.to, cls: fm.classification || 'best', side: badgeSide(fm.to),
      });
      if (fm.inCheck && fm.kingInCheckSq) {
        pushHl(fE - 4, nextFS ? nextFS + 6 : null, { sq: fm.kingInCheckSq, r: 224, g: 72, b: 72, alpha: 0.82, glowPx: 18 }, 4, 8);
        fxLasers.push({ fStart: fE - 4, fEnd: nextFS ? nextFS + 6 : 555, from: fm.to, to: fm.kingInCheckSq, color: '#FF4D5A', width: 7, alpha: 0.92 });
      }
    }
  });

  // --- 5. Low-pass smoothed camera retarget inheriting REF tiltDeg & zoom breathing ---
  const rawTargets = [];
  for (let f = 0; f < N; f++) {
    let x = 4.0;
    let y = 4.0;
    if (f < 10) {
      x = 4.0; y = 4.0;
    } else if (f < missFS && preN > 0) {
      let idx = 0;
      for (let i = 0; i < preN; i++) if (f >= preSlots[i].fS) idx = i;
      const mv = srcPreMvs[idx];
      const { fS, fE, fDur } = preSlots[idx];
      if (f < fE) {
        const p0 = sqToBoardXY(mv.from, flipped);
        const p1 = sqToBoardXY(mv.to, flipped);
        const u = expoOut((f - fS) / Math.max(1, fDur), 2.2);
        x = lerp(p0.x, p1.x, u);
        y = lerp(p0.y, p1.y, u);
      } else {
        const p1 = sqToBoardXY(mv.to, flipped);
        x = p1.x; y = p1.y;
      }
    } else if (f < 186 && miss) {
      const p1 = sqToBoardXY(miss.to, flipped);
      const blend = f < missFE ? 0.85 : lerp(0.85, 0.0, (f - missFE) / 7);
      x = lerp(4.0, p1.x, blend);
      y = lerp(4.0, p1.y, blend);
    } else if (f < windupFS) {
      x = 4.0; y = 4.0;
    } else if (f < dropF && br) {
      const wp = (f - windupFS) / Math.max(1, dropF - windupFS);
      const p0 = sqToBoardXY(br.from, flipped);
      const p1 = sqToBoardXY(br.to, flipped);
      x = lerp(p0.x, p1.x, wp * 0.85);
      y = lerp(p0.y, p1.y, wp * 0.85);
    } else if (f < 555) {
      const last = srcFinMvs[finN - 1];
      const kSq = br?.kingInCheckSq || last?.kingInCheckSq || br?.to || 'e5';
      const anchorSq = br?.to || kSq;
      const pA = sqToBoardXY(anchorSq, flipped);
      const pK = sqToBoardXY(kSq, flipped);
      x = lerp(pA.x, pK.x, 0.45);
      y = lerp(pA.y, pK.y, 0.45);
      if (f >= 410 && finN > 0) {
        let idx = 0;
        for (let i = 0; i < finN; i++) if (f >= finSlots[i].fS) idx = i;
        const pF = sqToBoardXY(srcFinMvs[idx].to, flipped);
        x = lerp(x, pF.x, 0.35);
        y = lerp(y, pF.y, 0.35);
      }
    } else {
      const p = clamp((f - 555) / 24, 0, 1);
      const last = srcFinMvs[finN - 1];
      const pK = sqToBoardXY(last?.kingInCheckSq || 'e5', flipped);
      x = lerp(pK.x, 4.0, easeOutCubic(p));
      y = lerp(pK.y, 4.0, easeOutCubic(p));
    }
    rawTargets.push({ x, y });
  }

  // Gaussian low-pass (radius 7) keeping full-board Mistake span locked dead-center
  const smoothTargets = rawTargets.map((_, f) => {
    if (f < 10 || (f >= 186 && f < windupFS)) return { x: 4.0, y: 4.0 };
    let wx = 0, wy = 0, ws = 0;
    for (let k = -7; k <= 7; k++) {
      const j = clamp(f + k, 0, N - 1);
      const w = Math.exp(-(k * k) / 14.0);
      wx += rawTargets[j].x * w;
      wy += rawTargets[j].y * w;
      ws += w;
    }
    return { x: wx / ws, y: wy / ws };
  });

  const clampSafe = (x, y, z) => {
    if (z <= 1.05) return { fx: 4.0, fy: 4.0 };
    const half = Math.min(4.0, 4.0 / z);
    return {
      fx: clamp(x, half, 8.0 - half),
      fy: clamp(y, half, 8.0 - half),
    };
  };

  const cameraFrames = [];
  for (let f = 0; f < N; f++) {
    const srcC = srcCams[Math.min(f, srcCams.length - 1)] || { zoom: 1.0, tiltDeg: 0.0 };
    let z;
    if (f < 10) {
      z = clamp(srcC.zoom, 0.90, 1.02);
    } else if (f >= 185 && f < windupFS) {
      z = clamp(srcC.zoom, 0.94, 1.02);
    } else if (f >= 555) {
      const p = clamp((f - 555) / 26, 0, 1);
      z = lerp(1.38, 0.96, easeOutCubic(p));
    } else {
      z = clamp(srcC.zoom * 0.90, 0.96, 1.88);
    }
    const tgt = smoothTargets[f];
    const sf = clampSafe(tgt.x, tgt.y, z);
    cameraFrames.push({
      f,
      zoom: Number(z.toFixed(5)),
      tiltDeg: Number((srcC.tiltDeg || 0).toFixed(4)),
      fx: Number(sf.fx.toFixed(5)),
      fy: Number(sf.fy.toFixed(5)),
      score: 1.0,
      src: 'retarget_v3',
    });
  }

  let fxPack = null;
  let blurFrames = tel.blurFrames || {};
  if (fxPackName === 'electric_cinema') {
    const lastFin = srcFinMvs[finN - 1];
    const mateKingSq = lastFin?.kingInCheckSq || puzzle.finalMate?.matedKingSq || 'h8';
    fxPack = {
      preset: 'electric_cinema',
      beatPulses: [320, 338, 355, 373, 390, 435, 535, 555, 563],
      windup: br ? {
        fStart: windupFS, fEnd: dropF, from: br.from, to: br.to,
        corridorSquares: br.corridorSquares || [br.from, br.to], color: '#00F0FF',
      } : null,
      trails: fxTrails,
      lasers: fxLasers,
      ghostRefutation: missRef ? {
        fStart: 192, fLand: 214, fEnd: 236,
        from: missRef.from, to: missRef.to,
        pieceCode: pieceCode(missRef.color, missRef.piece),
      } : null,
      rewind: miss ? { fStart: rwStart, fEnd: rwEnd, from: miss.to, to: miss.from } : null,
      impacts: fxImpacts,
      auras: fxAuras,
      bolts: fxBolts,
      slashes: fxSlashes,
      rgbPulses: fxRgbPulses,
      shatter: { fStart: 555, fEnd: 588, sq: mateKingSq, seed: 19, rays: 18, rings: 3, shards: 28 },
    };
    // Crisp beat-synced micro-slam blur (<=24px) keeps pieces, badges, bolts & starbursts razor-sharp
    blurFrames = {
      '320': { lengthPx: 22, angleDeg: 14, tearAmp: 0 },
      '321': { lengthPx: 10, angleDeg: 14, tearAmp: 0 },
      '338': { lengthPx: 14, angleDeg: 162, tearAmp: 0 },
      '339': { lengthPx: 7, angleDeg: 162, tearAmp: 0 },
      '355': { lengthPx: 14, angleDeg: 18, tearAmp: 0 },
      '356': { lengthPx: 7, angleDeg: 18, tearAmp: 0 },
      '373': { lengthPx: 14, angleDeg: 164, tearAmp: 0 },
      '390': { lengthPx: 12, angleDeg: 12, tearAmp: 0 },
      '555': { lengthPx: 24, angleDeg: -32, tearAmp: 0 },
      '556': { lengthPx: 11, angleDeg: -32, tearAmp: 0 },
      '563': { lengthPx: 16, angleDeg: 8, tearAmp: 0 },
      '564': { lengthPx: 8, angleDeg: 8, tearAmp: 0 },
    };
  }

  const ecObj = {
    mode: 'retarget',
    pieceOffsetY: tel.pieceOffsetY ?? -1.0,
    fenByFrame,
    hiddenSquaresByFrame,
    pieceTracks,
    squareFxFrames,
    badgeFrames,
    lightingFrames: tel.lightingFrames || {},
    blurFrames,
    barFrames: tel.barFrames || {},
    mistakeTrack: { ...(tel.mistakeTrack || {}), keyword: puzzle.keyword || 'Mistake' },
    outroFrames: tel.outroFrames || {},
  };
  if (fxPack) ecObj.fxPack = fxPack;

  return {
    events,
    cues,
    hardCutT: fToT(tel.hardCutFrame ?? 589),
    exactClone: ecObj,
    cameraFrames,
  };
}

function main() {
  const args = parseArgs(process.argv);
  const puzzle = JSON.parse(fs.readFileSync(args.puzzle, 'utf8'));
  const tel = JSON.parse(fs.readFileSync(args.telemetry, 'utf8'));
  const audioMeta = args.audioMeta && fs.existsSync(args.audioMeta)
    ? JSON.parse(fs.readFileSync(args.audioMeta, 'utf8'))
    : null;

  const fps = tel.fps || 30;
  const numFrames = tel.numFrames || 601;
  const dur = Number((numFrames / fps).toFixed(4));
  const width = 1080;
  const height = args.aspect === '9:16' ? 1920 : 1080;
  const flipped = puzzle.perspective === 'b';
  const fToT = (f) => Number((f / fps).toFixed(4));

  let scriptObj;
  if (args.mode === 'retarget') {
    const ret = buildRetargetExactClonePayload(puzzle, tel, fps, args.fxPack);
    scriptObj = {
      meta: {
        template: 'kinetic_puzzle_edit.html',
        mode: 'kinetic_puzzle',
        style: 'exact_clone',
        cloneMode: 'retarget',
        fxPack: args.fxPack !== 'none' ? args.fxPack : undefined,
        aspect: args.aspect,
        pieceSet: args.pieceSet,
        width,
        height,
        fps,
        duration: dur,
        fullBleedBoard: true,
        flipped,
        watermark: args.watermark || '',
        title: puzzle.title,
        puzzleId: puzzle.id,
        family: puzzle.family,
        verifiedBy: puzzle.verifiedBy,
      },
      music: {
        bpm: 103.07,
        track: audioMeta?.out_wav || 'out/kinetic_exact_clone_v1_batida_audio.wav',
        dropTime: fToT(320),
      },
      palette: tel.palette,
      puzzle,
      cameraFrames: ret.cameraFrames,
      hardCameraCuts: tel.hardCameraCuts || [],
      exactClone: ret.exactClone,
      events: ret.events,
      shakes: [],
      whipFlashes: [],
      accentBarSpans: [],
      hyperNeon: null,
      hardCutEnd: { tCut: ret.hardCutT },
      previewTimes: [0.53, 3.07, 5.67, 7.07, 8.60, 10.13, 10.73, 11.83, 14.00, 17.60, 18.20, 19.20],
      boardSegments: [
        { tStart: 0.0, tEnd: fToT(160), tier: 'story', san: puzzle.preludeMoves?.[0]?.san || '' },
        { tStart: fToT(160), tEnd: fToT(320), tier: 'story', san: puzzle.missMove?.san || '', calloutPill: puzzle.keyword || 'Mistake' },
        { tStart: fToT(320), tEnd: fToT(535), tier: 'story', san: puzzle.brilliantMove?.san || '', superImpact: true },
        { tStart: fToT(535), tEnd: dur, tier: 'story', san: puzzle.finishMoves?.[puzzle.finishMoves.length - 1]?.san || '', gameEnd: true },
      ],
      timeline: [{ tStart: 0.0, tEnd: dur, mode: 'kinetic_puzzle' }],
      qaAnchors: {
        drops: [{ t: fToT(320), label: 'brilliant_drop', minRmsRatio: 1.25 }],
        beatAlignedCues: ret.cues.slice(0, 20),
        allowedHolds: [{ tStart: ret.hardCutT, tEnd: dur }],
        cutaways: [],
      },
    };
  } else {
    // EXACT CLONE mode: frame-exact FEN map from measured moveTimings + exact telemetry
    const mt = tel.moveTimings || {};
    const land = (k, def) => (mt[k]?.landFrame != null ? mt[k].landFrame : def);
    const finMvs = puzzle.finishMoves || [];
    const buildPreMorphFen = (fm) => {
      const rows = fm.fenAfter.split(' ')[0].split('/');
      const grid = [];
      for (const r of rows) {
        const line = [];
        for (const ch of r) {
          if (ch >= '1' && ch <= '8') for (let k = 0; k < parseInt(ch, 10); k++) line.push('');
          else line.push(ch);
        }
        grid.push(line);
      }
      const bx = FILES.indexOf(fm.to[0]);
      const by = 8 - parseInt(fm.to[1], 10);
      grid[by][bx] = fm.color === 'w' ? fm.piece.toUpperCase() : fm.piece.toLowerCase();
      return grid.map((line) => {
        let s = ''; let em = 0;
        for (const c of line) {
          if (!c) em++;
          else { if (em) { s += em; em = 0; } s += c; }
        }
        if (em) s += em;
        return s;
      }).join('/') + ' b - - 0 1';
    };
    const lastFin = finMvs[finMvs.length - 1];
    const preMorphFen = lastFin?.isPromotion ? buildPreMorphFen(lastFin) : (lastFin?.fenAfter || puzzle.finalFen);

    const fenByFrame = tel.fenByFrame || (() => {
      const m = {};
      for (let f = 0; f < numFrames; f++) {
        if (f < land('pre_0', 36)) m[String(f)] = puzzle.startFen;
        else if (f < land('pre_1', 66)) m[String(f)] = puzzle.preludeMoves[0].fenAfter;
        else if (f < land('pre_2', 96)) m[String(f)] = puzzle.preludeMoves[1].fenAfter;
        else if (f < land('pre_3', 128)) m[String(f)] = puzzle.preludeMoves[2].fenAfter;
        else if (f < land('pre_4', 148)) m[String(f)] = puzzle.preludeMoves[3].fenAfter;
        else if (f < land('miss', 178)) m[String(f)] = puzzle.preludeMoves[4].fenAfter;
        else if (f < land('rewind', 216)) m[String(f)] = puzzle.missMove.fenAfter;
        else if (f < 320) m[String(f)] = puzzle.missMove.fenBefore;
        else if (f < land('fin_0', 429)) m[String(f)] = puzzle.brilliantMove.fenAfter;
        else if (f < land('fin_1', 460)) m[String(f)] = finMvs[0].fenAfter;
        else if (f < land('fin_2', 494)) m[String(f)] = finMvs[1].fenAfter;
        else if (f < land('fin_3', 512)) m[String(f)] = finMvs[2].fenAfter;
        else if (f < land('fin_4', 533)) m[String(f)] = finMvs[3].fenAfter;
        else if (f < land('fin_5', 551)) m[String(f)] = finMvs[4].fenAfter;
        else if (f < 555) m[String(f)] = preMorphFen;
        else m[String(f)] = lastFin.fenAfter;
      }
      return m;
    })();

    const built = buildEventsFromTelemetry(puzzle, tel, fToT);
    scriptObj = {
      meta: {
        template: 'kinetic_puzzle_edit.html',
        mode: 'kinetic_puzzle',
        style: 'exact_clone',
        cloneMode: 'exact',
        aspect: args.aspect,
        pieceSet: args.pieceSet,
        width,
        height,
        fps,
        duration: dur,
        fullBleedBoard: true,
        flipped,
        watermark: args.watermark || '',
        title: puzzle.title,
        puzzleId: puzzle.id,
        family: puzzle.family,
        verifiedBy: puzzle.verifiedBy,
      },
      music: {
        bpm: 103.07,
        track: audioMeta?.out_wav || 'out/kinetic_exact_clone_v1_batida_audio.wav',
        dropTime: fToT(320),
      },
      palette: tel.palette,
      puzzle,
      cameraFrames: tel.cameraFrames,
      hardCameraCuts: tel.hardCameraCuts || [],
      exactClone: {
        mode: 'exact',
        pieceOffsetY: tel.pieceOffsetY ?? -1.0,
        fenByFrame,
        hiddenSquaresByFrame: tel.hiddenSquaresByFrame || {},
        pieceTracks: tel.pieceTracks || {},
        squareFxFrames: tel.squareFxFrames || {},
        badgeFrames: tel.badgeFrames || {},
        lightingFrames: tel.lightingFrames || {},
        blurFrames: tel.blurFrames || {},
        barFrames: tel.barFrames || {},
        mistakeTrack: tel.mistakeTrack || {},
        outroFrames: tel.outroFrames || {},
      },
      events: built.events,
      shakes: [],
      whipFlashes: [],
      accentBarSpans: [],
      hyperNeon: null,
      hardCutEnd: { tCut: built.hardCutT },
      previewTimes: [0.0, 0.5, 1.0, 2.0, 3.0, 5.93, 7.67, 10.63, 11.17, 15.83, 17.5, 19.6],
      boardSegments: [
        { tStart: 0.0, tEnd: fToT(163), tier: 'story', san: puzzle.preludeMoves[0]?.san || '' },
        { tStart: fToT(163), tEnd: fToT(320), tier: 'story', san: puzzle.missMove?.san || '', calloutPill: puzzle.keyword || 'Mistake' },
        { tStart: fToT(320), tEnd: fToT(537), tier: 'story', san: puzzle.brilliantMove?.san || '', superImpact: true },
        { tStart: fToT(537), tEnd: dur, tier: 'story', san: lastFin?.san || '', gameEnd: true },
      ],
      timeline: [{ tStart: 0.0, tEnd: dur, mode: 'kinetic_puzzle' }],
      qaAnchors: {
        drops: [{ t: fToT(320), label: 'brilliant_drop', minRmsRatio: 1.25 }],
        beatAlignedCues: built.cues.slice(0, 20),
        allowedHolds: [{ tStart: built.hardCutT, tEnd: dur }],
        cutaways: [],
      },
    };
  }

  fs.mkdirSync(path.dirname(path.resolve(args.out)), { recursive: true });
  fs.writeFileSync(args.out, JSON.stringify(scriptObj));
  const kb = (fs.statSync(args.out).size / 1024).toFixed(1);
  console.log(`[build_clone_script] Wrote ${args.mode} script (${width}x${height}, ${dur}s, ${numFrames}f) -> ${args.out} (${kb} KB)`);
}

main();
