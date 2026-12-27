#!/usr/bin/env node
/**
 * studio/kinetic_puzzle/build_kinetic_script.mjs
 *
 * V4 Kinetic Tactical Puzzle choreography builder:
 *   - Supports --ref-track <ref_track.json> for exact 1:1 CV-tracked cameraFrames,
 *     blurFrames, sampled palette, Mistake cut frames, and frame-exact key_poses tracks.
 *   - Supports --piece-set <neo_png|svg> (defaults to neo_png for replica).
 *   - Preserves full --auto support when --ref-track is omitted.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');
const FILES = 'abcdefgh';

function sqToCoords(sq) {
  return { f: FILES.indexOf(sq[0]), r: parseInt(sq[1], 10) - 1 };
}

function sqToBoardXY(sq, flipped = false) {
  const f = FILES.indexOf(sq[0]);
  const r = parseInt(sq[1], 10) - 1;
  return {
    x: flipped ? (7 - f + 0.5) : (f + 0.5),
    y: flipped ? (r + 0.5) : (7 - r + 0.5),
  };
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function clampFullBleedFocus(fx, fy, zoom, tiltDeg = 0) {
  const rad = Math.abs(tiltDeg) * Math.PI / 180;
  const effHalf = (4.0 / Math.max(1.0, zoom)) * (Math.cos(rad) + Math.sin(rad) * 0.45);
  const pad = clamp(effHalf, 1.5, 4.0);
  return {
    fx: Number(clamp(fx, pad, 8 - pad).toFixed(3)),
    fy: Number(clamp(fy, pad, 8 - pad).toFixed(3)),
  };
}

function safeFocus(pt, zoom) {
  const pad = zoom >= 2.0 ? 1.48 : zoom >= 1.6 ? 1.75 : zoom >= 1.25 ? 2.05 : 2.6;
  return {
    fx: Number(clamp(pt.x, pad, 8 - pad).toFixed(3)),
    fy: Number(clamp(pt.y, pad, 8 - pad).toFixed(3)),
  };
}

function computeCheckmateGlow4(mateMove) {
  const base = Array.isArray(mateMove.escapeSquares) ? [...mateMove.escapeSquares] : [];
  if (mateMove.kingInCheckSq && mateMove.to) {
    const kc = sqToCoords(mateMove.kingInCheckSq);
    const tc = sqToCoords(mateMove.to);
    if (kc.f === 7 && kc.r === 6 && tc.f === 6 && tc.r === 7) {
      return ['h7', 'h8', 'g7', 'g6'];
    }
  }
  return base;
}

function parseArgs(argv) {
  const args = {
    puzzle: null, beats: null, refTrack: null, pieceSet: null,
    style: 'replica', aspect: '1:1', watermark: '', out: null,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--puzzle') args.puzzle = argv[++i];
    else if (a === '--beats') args.beats = argv[++i];
    else if (a === '--ref-track') args.refTrack = argv[++i];
    else if (a === '--piece-set') args.pieceSet = argv[++i];
    else if (a === '--style') args.style = argv[++i];
    else if (a === '--aspect') args.aspect = argv[++i];
    else if (a === '--watermark') args.watermark = argv[++i];
    else if (a === '--out') args.out = argv[++i];
  }
  return args;
}

function buildRefSyncedScript(args, puzzle, beats, refTrack) {
  const fps = refTrack.fps || 30;
  const numFrames = refTrack.numFrames || 601;
  const dur = Number((numFrames / fps).toFixed(4));
  const anc = refTrack.anchors;
  const flipped = puzzle.perspective === 'b';
  const width = 1080;
  const height = args.aspect === '9:16' ? 1920 : 1080;
  const pieceSet = args.pieceSet || 'neo_png';
  const pal = refTrack.palette || {};
  const fToT = (f) => Number((f / fps).toFixed(4));

  const events = [];
  const beatAlignedCues = [];

  // Exact badge delay frames measured from s0..s5 contact sheets
  const preludeBadgeDelays = [22, 16, 12, 12, 8]; // e3@f22, Ke6@f56, e2@f82, Kf7@f119, e1Q@f143
  const preludeMoveDurs = [4, 6, 6, 5, 6];
  const preludeFrames = [0, 40, 70, 107, 135];

  puzzle.preludeMoves.forEach((mv, i) => {
    const fStart = preludeFrames[i];
    const fEnd = i + 1 < preludeFrames.length ? preludeFrames[i + 1] : anc.missFrame;
    const t = fToT(fStart);
    events.push({
      type: 'move',
      phase: 'prelude',
      t,
      tMoveDur: fToT(preludeMoveDurs[i]),
      tBadgeEnd: fToT(fEnd - 1),
      badgeSide: 'right',
      badgeDelaySec: fToT(preludeBadgeDelays[i]),
      highlightFadeInSec: i === 0 ? fToT(12) : 0,
      fadeOriginAfter: 0.62,
      san: mv.san,
      from: mv.from,
      to: mv.to,
      piece: mv.piece,
      color: mv.color,
      captured: mv.captured,
      promotion: mv.promotion,
      inCheck: mv.inCheck,
      kingInCheckSq: mv.kingInCheckSq,
      classification: mv.classification,
      fenBefore: mv.fenBefore,
      fenAfter: mv.fenAfter,
    });
    beatAlignedCues.push({ t, label: `prelude_${mv.san}` });
  });

  // Tempting Miss branch (g6+ at f163, x badge pops f177, keep g5 origin visible across Mistake!)
  const miss = puzzle.missMove;
  const missT = fToT(anc.missFrame);
  events.push({
    type: 'miss',
    phase: 'miss',
    t: missT,
    tMoveDur: fToT(4),
    tEnd: fToT(anc.rewindStartFrame),
    badgeSide: 'right',
    badgeDelaySec: fToT(14),
    fadeOriginAfter: 2.5,
    san: miss.san,
    from: miss.from,
    to: miss.to,
    piece: miss.piece,
    color: miss.color,
    captured: miss.captured,
    promotion: miss.promotion,
    inCheck: miss.inCheck,
    kingInCheckSq: miss.kingInCheckSq,
    classification: miss.classification || 'miss',
    fenBefore: miss.fenBefore,
    fenAfter: miss.fenAfter,
  });
  beatAlignedCues.push({ t: missT, label: `miss_${miss.san}` });

  // Editorial newsprint DoF "Mistake" cut montage (exact 16 cut frames)
  events.push({
    type: 'mistakeMontage',
    tStart: fToT(anc.montageStartFrame),
    tEnd: fToT(anc.montageEndFrame),
    keyword: puzzle.keyword || 'Mistake',
    cutFrames: refTrack.mistakeCutFrames || [],
    cutDur: 0.17,
  });

  // Rewind g6 -> g5 (f282..f286)
  events.push({
    type: 'rewind',
    tStart: fToT(anc.rewindStartFrame),
    tEnd: fToT(anc.rewindEndFrame),
    from: miss.to,
    to: miss.from,
    piece: miss.piece,
    color: miss.color,
    fenBeforeMiss: miss.fenBefore,
  });

  // Giant White Rook battering-ram wind-up (EXACT key_poses.jpg trajectory f286..f319!)
  const br = puzzle.brilliantMove;
  const windupTrack = [
    { f: 286, x: 3.50, y: 2.50, scale: 1.00, rotDeg: -62, ease: 'linear' },
    { f: 292, x: 4.55, y: 2.52, scale: 1.56, rotDeg: -36, ease: 'cubicOut' },
    { f: 298, x: 5.05, y: 2.54, scale: 2.15, rotDeg: 36, ease: 'cubicInOut' },
    { f: 306, x: 5.20, y: 2.54, scale: 2.26, rotDeg: 45, ease: 'quadInOut' },
    { f: 312, x: 5.55, y: 2.52, scale: 2.24, rotDeg: 85, ease: 'quadInOut' },
    { f: 316, x: 5.88, y: 2.52, scale: 1.88, rotDeg: 145, ease: 'cubicInOut' },
    { f: 317, x: 6.32, y: 2.50, scale: 1.48, rotDeg: 0, snap: true },
    { f: 318, x: 6.82, y: 2.50, scale: 1.38, rotDeg: 38, ease: 'linear' },
    { f: 319, x: 7.36, y: 2.50, scale: 1.08, rotDeg: 78, ease: 'linear' },
  ];
  events.push({
    type: 'giantWindup',
    tStart: fToT(anc.windupStartFrame),
    tEnd: fToT(anc.dropFrame),
    from: br.from,
    to: br.to,
    piece: br.piece,
    color: br.color,
    corridorSquares: br.corridorSquares || [br.from, br.to],
    fen: br.fenBefore,
    windupTrack,
  });

  // Main drop: Rh6+!! (f320) + 4 alternating-tilt beat pulses (f338, f355, f373, f391)
  const dropT = fToT(anc.dropFrame);
  const firstFinT = fToT(417);
  events.push({
    type: 'brilliantDrop',
    t: dropT,
    tEnd: firstFinT - 0.01,
    badgeSide: flipped ? 'right' : 'left',
    badgeDelaySec: 0,
    san: br.san,
    from: br.from,
    to: br.to,
    piece: br.piece,
    color: br.color,
    captured: br.captured,
    inCheck: br.inCheck,
    kingInCheckSq: br.kingInCheckSq,
    corridorSquares: br.corridorSquares || [br.from, br.to],
    fenBefore: br.fenBefore,
    fenAfter: br.fenAfter,
    pulseBeats: anc.dropPulseFrames.map(fToT),
  });
  beatAlignedCues.push({ t: dropT, label: `brilliant_${br.san}` });
  anc.dropPulseFrames.forEach((pf, idx) => beatAlignedCues.push({ t: fToT(pf), label: `brilliant_pulse_${idx + 1}` }));

  // Sleek cyan top/bottom bars f320..f406, then green bars f461..f583
  const accentBarSpans = [
    {
      tStart: dropT,
      tEnd: fToT(406),
      color: pal.brilliantBar || '#149c97',
      pulseBeats: [dropT, ...anc.dropPulseFrames.map(fToT)],
    },
    {
      tStart: fToT(anc.greenSlamFrame),
      tEnd: fToT(584),
      color: pal.greenBar || '#30d536',
      pulseBeats: [fToT(anc.greenSlamFrame), fToT(anc.promoMorphFrame)],
    },
  ];

  // Finish sequence exact frames: [417 gxh6, 431 g6+, 483 Kh8, 505 g7+, 526 Kh7, 538 g8=Q#]
  const r3FinishFrames = [417, 431, 483, 505, 526, 538];
  const finBadgeDelays = [5, 8, 4, 6, 4, 8];
  puzzle.finishMoves.forEach((fm, i) => {
    const fStart = r3FinishFrames[i];
    const ft = fToT(fStart);
    const nextF = i + 1 < r3FinishFrames.length ? r3FinishFrames[i + 1] : anc.hardCutFrame;
    const isGreenSlam = i === 1; // g6+
    const isMutedCheck = i === 3; // g7+ warm brownish check fading olive-grey
    const isMate = fm.isCheckmate;
    const badgeSide = (i === 0 || i === 1 || i === 2) ? 'left' : 'right';

    const ev = {
      type: 'move',
      phase: isMate ? 'mate' : 'finish',
      t: ft,
      tMoveDur: fToT(i === 0 ? 5 : isGreenSlam ? 7 : isMate ? 8 : i === 4 ? 4 : 5),
      tBadgeEnd: fToT(i === 3 ? 529 : nextF),
      badgeSide,
      badgeDelaySec: isGreenSlam ? fToT(30) : fToT(finBadgeDelays[i]),
      fadeOriginAfter: isGreenSlam ? 1.5 : isMate ? 0.90 : 0.65,
      hopBounce: fm.piece === 'p' && !isGreenSlam && !isMate,
      mutedCheck: isMutedCheck,
      checkRevealTime: isGreenSlam ? fToT(anc.greenSlamFrame) : null,
      san: fm.san,
      from: fm.from,
      to: fm.to,
      piece: fm.piece,
      color: fm.color,
      captured: fm.captured,
      promotion: fm.promotion,
      isPromotion: Boolean(fm.isPromotion),
      promoMorphTime: fm.isPromotion ? fToT(anc.promoMorphFrame) : null,
      inCheck: fm.inCheck,
      isCheckmate: isMate,
      kingInCheckSq: fm.kingInCheckSq,
      escapeSquares: isMate ? computeCheckmateGlow4(fm) : [],
      classification: fm.classification,
      fenBefore: fm.fenBefore,
      fenAfter: fm.fenAfter,
    };

    // Exact g6+ white pawn spin track measured from key_poses.jpg (f445..f460)
    if (isGreenSlam) {
      ev.leapStartOffset = fToT(10);
      ev.leapEndOffset = fToT(30);
      ev.leapTrack = [
        { f: 441, dx: 0, dy: 0, scale: 1.00, rotDeg: 0, ease: 'linear' },
        { f: 445, dx: 0, dy: -0.02, scale: 1.04, rotDeg: 48, ease: 'cubicOut' },
        { f: 451, dx: 0, dy: -0.02, scale: 1.08, rotDeg: -105, ease: 'cubicInOut' },
        { f: 457, dx: 0, dy: 0, scale: 1.12, rotDeg: 38, ease: 'cubicInOut' },
        { f: 459, dx: 0, dy: 0, scale: 1.16, rotDeg: -58, ease: 'cubicInOut' },
        { f: 461, dx: 0, dy: 0, scale: 1.00, rotDeg: 0, snap: true },
      ];
    }
    events.push(ev);
    beatAlignedCues.push({ t: ft, label: isMate ? `mate_${fm.san}` : `finish_${fm.san}` });

    if (isMate) {
      events.push({
        type: 'kingTopple',
        tStart: fToT(563),
        tEnd: dur,
        kingSq: fm.kingInCheckSq,
        kingColor: fm.color === 'w' ? 'b' : 'w',
        toppleTrack: [
          { f: 563, rotDeg: 0, scale: 1.00, ease: 'linear' },
          { f: 567, rotDeg: -58, scale: 0.96, ease: 'cubicOut' },
          { f: 571, rotDeg: -105, scale: 0.94, ease: 'cubicOut' },
          { f: 579, rotDeg: -108, scale: 0.94, ease: 'linear' },
          { f: 600, rotDeg: -108, scale: 0.94, ease: 'linear' },
        ],
      });
    }
  });

  events.sort((a, b) => (a.t ?? a.tStart ?? 0) - (b.t ?? b.tStart ?? 0));

  const previewTimes = [0.0, 0.9, 2.0, 3.0, 4.9, 5.9, 7.2, 10.2, 10.67, 11.15, 14.2, 15.7, 19.0].slice(0, 12);
  const hardCutT = fToT(anc.hardCutFrame);

  return {
    meta: {
      template: 'kinetic_puzzle_edit.html',
      mode: 'kinetic_puzzle',
      style: args.style,
      aspect: args.aspect,
      pieceSet,
      width,
      height,
      fps,
      duration: dur,
      fullBleedBoard: true,
      flipped,
      watermark: args.watermark,
      title: puzzle.title,
      puzzleId: puzzle.id,
      family: puzzle.family,
      verifiedBy: puzzle.verifiedBy,
    },
    music: {
      bpm: refTrack.bpm || 103.4,
      track: beats.track,
      dropTime: dropT,
    },
    palette: pal,
    puzzle,
    anchors: anc,
    cameraFrames: refTrack.cameraFrames,
    hardCameraCuts: refTrack.hardCameraCuts || [],
    blurFrames: refTrack.blurFrames || {},
    events,
    shakes: [],
    whipFlashes: [],
    accentBarSpans,
    hardCutEnd: { tCut: hardCutT },
    previewTimes,
    boardSegments: [
      { tStart: 0.0, tEnd: missT, tier: 'story', san: puzzle.preludeMoves[0]?.san || '' },
      { tStart: missT, tEnd: dropT, tier: 'story', san: miss.san, calloutPill: puzzle.keyword || 'Mistake' },
      { tStart: dropT, tEnd: fToT(anc.mateFrame), tier: 'story', san: br.san, superImpact: true },
      { tStart: fToT(anc.mateFrame), tEnd: dur, tier: 'story', san: puzzle.finishMoves[puzzle.finishMoves.length - 1]?.san || '', gameEnd: true },
    ],
    timeline: [{ tStart: 0.0, tEnd: dur, mode: 'kinetic_puzzle' }],
    qaAnchors: {
      drops: [{ t: dropT, label: 'brilliant_drop', minRmsRatio: 1.25 }],
      beatAlignedCues: beatAlignedCues.slice(0, 20),
      allowedHolds: [{ tStart: hardCutT, tEnd: dur }],
      cutaways: [],
    },
  };
}

function buildAutoScript(args, puzzle, beats) {
  const anc = beats.anchors;
  const dur = beats.duration;
  const flipped = puzzle.perspective === 'b';
  const width = 1080;
  const height = args.aspect === '9:16' ? 1920 : 1080;
  const pieceSet = args.pieceSet || 'neo_png';

  const events = [];
  const cameraKeys = [];
  const shakes = [];
  const whipFlashes = [];
  const accentBarSpans = [];
  const beatAlignedCues = [];

  cameraKeys.push({ t: 0.0, zoom: 0.94, fx: 4.0, fy: 4.0, tiltDeg: 0.0, ease: 'linear' });
  puzzle.preludeMoves.forEach((mv, i) => {
    const t = anc.moveTimes[i];
    const tEnd = i + 1 < puzzle.preludeMoves.length ? anc.moveTimes[i + 1] : anc.missTime;
    const isKing = mv.piece === 'k';
    const zoom = isKing ? 1.54 : mv.isPromotion ? 2.06 : 2.38;
    const pt = sqToBoardXY(mv.to, flipped);
    const tilt = isKing ? 2.8 : (i === 2 ? -2.2 : 0.0);
    const fb = clampFullBleedFocus(pt.x, pt.y, zoom, tilt);

    events.push({
      type: 'move', phase: 'prelude', t, tMoveDur: 0.20, tBadgeEnd: tEnd - 0.02,
      badgeSide: 'right', badgeDelaySec: 0.22,
      san: mv.san, from: mv.from, to: mv.to, piece: mv.piece, color: mv.color,
      captured: mv.captured, promotion: mv.promotion, inCheck: mv.inCheck,
      kingInCheckSq: mv.kingInCheckSq, classification: mv.classification,
      fenBefore: mv.fenBefore, fenAfter: mv.fenAfter,
    });
    cameraKeys.push({ t: Number((t + 0.45).toFixed(4)), zoom, fx: fb.fx, fy: fb.fy, tiltDeg: tilt, ease: 'cubicOut' });
    shakes.push({ t, amp: mv.isPromotion ? 8 : 4, dur: 0.14 });
    beatAlignedCues.push({ t, label: `prelude_${mv.san}` });
  });

  const miss = puzzle.missMove;
  events.push({
    type: 'miss', phase: 'miss', t: anc.missTime, tMoveDur: 0.20, tEnd: anc.rewindStart,
    badgeSide: 'right', badgeDelaySec: 0.30,
    san: miss.san, from: miss.from, to: miss.to, piece: miss.piece, color: miss.color,
    captured: miss.captured, promotion: miss.promotion, inCheck: miss.inCheck,
    kingInCheckSq: miss.kingInCheckSq, classification: miss.classification || 'miss',
    fenBefore: miss.fenBefore, fenAfter: miss.fenAfter,
  });
  cameraKeys.push({ t: anc.missTime + 0.15, zoom: 1.24, fx: 5.2, fy: 3.05, tiltDeg: 0.0, ease: 'cubicOut' });
  cameraKeys.push({ t: anc.montageEnd, zoom: 1.24, fx: 5.2, fy: 3.05, tiltDeg: 0.0, ease: 'linear' });
  events.push({ type: 'mistakeMontage', tStart: anc.montageStart, tEnd: anc.montageEnd, keyword: puzzle.keyword || 'Mistake', cutDur: 0.17 });
  events.push({ type: 'rewind', tStart: anc.rewindStart, tEnd: anc.rewindEnd, from: miss.to, to: miss.from, piece: miss.piece, color: miss.color, fenBeforeMiss: miss.fenBefore });

  const br = puzzle.brilliantMove;
  const brFromPt = sqToBoardXY(br.from, flipped);
  const brToPt = sqToBoardXY(br.to, flipped);
  const corMid = safeFocus({ x: (brFromPt.x + brToPt.x) * 0.5, y: (brFromPt.y + brToPt.y) * 0.5 }, 1.85);
  events.push({
    type: 'giantWindup', tStart: anc.windupStart, tEnd: anc.dropTime,
    from: br.from, to: br.to, piece: br.piece, color: br.color,
    corridorSquares: br.corridorSquares || [br.from, br.to], fen: br.fenBefore,
  });
  cameraKeys.push({ t: anc.windupStart + 0.2, zoom: 1.65, fx: corMid.fx, fy: corMid.fy, tiltDeg: 0.0, ease: 'cubicOut' });

  const dropT = anc.dropTime;
  const firstFinT = anc.finishTimes[0];
  const brShiftX = flipped ? 1.2 : 6.8;
  const brShiftY = flipped ? 5.5 : 2.5;
  events.push({
    type: 'brilliantDrop', t: dropT, tEnd: firstFinT - 0.02, badgeSide: flipped ? 'right' : 'left',
    san: br.san, from: br.from, to: br.to, piece: br.piece, color: br.color, captured: br.captured,
    inCheck: br.inCheck, kingInCheckSq: br.kingInCheckSq, corridorSquares: br.corridorSquares || [br.from, br.to],
    fenBefore: br.fenBefore, fenAfter: br.fenAfter, pulseBeats: anc.dropPulseBeats || [],
  });
  accentBarSpans.push({ tStart: dropT, tEnd: firstFinT - 0.15, color: '#149c97', pulseBeats: [dropT, ...(anc.dropPulseBeats || [])] });
  whipFlashes.push({ t: dropT, dur: 0.22, color: '#149c97', strength: 1.0, whiteOut: true });
  cameraKeys.push({ t: dropT, zoom: 1.38, fx: brShiftX, fy: brShiftY, tiltDeg: 6.6, ease: 'snap' });
  (anc.dropPulseBeats || []).forEach((bt, idx) => {
    const tilt = idx % 2 === 0 ? -7.1 : 6.9;
    whipFlashes.push({ t: bt, dur: 0.20, color: '#149c97', strength: 0.95, whiteOut: true });
    cameraKeys.push({ t: bt, zoom: 1.36 + idx * 0.05, fx: brShiftX, fy: brShiftY, tiltDeg: tilt, ease: 'snap' });
  });

  const greenStart = anc.greenSlamTime || anc.finishTimes[1] || dropT + 4.0;
  accentBarSpans.push({ tStart: greenStart, tEnd: dur - 0.35, color: '#30d536', pulseBeats: [greenStart, anc.promoMorphTime].filter(Boolean) });
  puzzle.finishMoves.forEach((fm, i) => {
    const ft = anc.finishTimes[i];
    const nextT = i + 1 < puzzle.finishMoves.length ? anc.finishTimes[i + 1] : (anc.hardCutTime || dur);
    const fPt = sqToBoardXY(fm.to, flipped);
    const isMate = fm.isCheckmate;
    events.push({
      type: 'move', phase: isMate ? 'mate' : 'finish', t: ft, tMoveDur: 0.22, tBadgeEnd: nextT,
      badgeSide: fPt.x >= 6.5 ? 'left' : 'right', san: fm.san, from: fm.from, to: fm.to,
      piece: fm.piece, color: fm.color, captured: fm.captured, promotion: fm.promotion,
      isPromotion: Boolean(fm.isPromotion), promoMorphTime: fm.isPromotion ? (anc.promoMorphTime || ft + 0.5) : null,
      inCheck: fm.inCheck, isCheckmate: isMate, kingInCheckSq: fm.kingInCheckSq,
      escapeSquares: isMate ? computeCheckmateGlow4(fm) : [], classification: fm.classification,
      fenBefore: fm.fenBefore, fenAfter: fm.fenAfter,
    });
    const pf = safeFocus(fPt, 1.65);
    cameraKeys.push({ t: ft, zoom: 1.55 + i * 0.08, fx: pf.fx, fy: pf.fy, tiltDeg: 0.0, ease: 'cubicOut' });
    if (isMate) {
      const morphT = anc.promoMorphTime || (ft + 0.6);
      whipFlashes.push({ t: morphT, dur: 0.22, color: '#30d536', strength: 1.0, whiteOut: true });
      cameraKeys.push({ t: morphT + 0.2, zoom: 1.43, fx: flipped ? 2.46 : 5.54, fy: flipped ? 5.54 : 2.46, tiltDeg: 0.0, ease: 'cubicOut' });
      cameraKeys.push({ t: (anc.hardCutTime || dur) - 0.1, zoom: 0.98, fx: flipped ? 3.0 : 5.0, fy: flipped ? 5.0 : 3.0, tiltDeg: 14.9, ease: 'cubicInOut' });
      events.push({ type: 'kingTopple', tStart: morphT + 0.22, tEnd: dur, kingSq: fm.kingInCheckSq, kingColor: fm.color === 'w' ? 'b' : 'w' });
    }
  });

  cameraKeys.sort((a, b) => a.t - b.t);
  events.sort((a, b) => (a.t ?? a.tStart ?? 0) - (b.t ?? b.tStart ?? 0));
  return {
    meta: {
      template: 'kinetic_puzzle_edit.html', mode: 'kinetic_puzzle', style: args.style,
      aspect: args.aspect, pieceSet, width, height, fps: 30, duration: dur,
      fullBleedBoard: true, flipped, watermark: args.watermark, title: puzzle.title,
      puzzleId: puzzle.id, family: puzzle.family, verifiedBy: puzzle.verifiedBy,
    },
    music: { bpm: beats.bpm, track: beats.track, dropTime: dropT },
    puzzle, anchors: anc, cameraKeys, events, shakes, whipFlashes, accentBarSpans,
    hardCutEnd: anc.hardCutTime ? { tCut: anc.hardCutTime } : null,
    previewTimes: [0.05, 1.5, 3.0, 4.8, 7.0, 9.8, 10.7, 11.4, 14.0, 15.6, 17.8, 19.0],
    boardSegments: [
      { tStart: 0.0, tEnd: anc.missTime, tier: 'story', san: puzzle.preludeMoves[0]?.san || '' },
      { tStart: anc.missTime, tEnd: dropT, tier: 'story', san: miss.san, calloutPill: puzzle.keyword || 'Mistake' },
      { tStart: dropT, tEnd: anc.mateTime, tier: 'story', san: br.san, superImpact: true },
      { tStart: anc.mateTime, tEnd: dur, tier: 'story', san: puzzle.finishMoves[puzzle.finishMoves.length - 1]?.san || '', gameEnd: true },
    ],
    timeline: [{ tStart: 0.0, tEnd: dur, mode: 'kinetic_puzzle' }],
    qaAnchors: {
      drops: [{ t: dropT, label: 'brilliant_drop', minRmsRatio: 1.25 }],
      beatAlignedCues: beatAlignedCues.slice(0, 20),
      allowedHolds: anc.hardCutTime ? [{ tStart: anc.hardCutTime, tEnd: dur }] : [],
      cutaways: [],
    },
  };
}

function main() {
  const args = parseArgs(process.argv);
  if (!args.puzzle || !args.beats || !args.out) {
    console.error('Usage: node studio/kinetic_puzzle/build_kinetic_script.mjs --puzzle <p.json> --beats <b.json> [--ref-track <r.json>] [--piece-set neo_png|svg] --out <script.json>');
    process.exit(1);
  }
  const puzzle = JSON.parse(fs.readFileSync(args.puzzle, 'utf8'));
  const beats = JSON.parse(fs.readFileSync(args.beats, 'utf8'));
  const refTrack = args.refTrack
    ? JSON.parse(fs.readFileSync(path.isAbsolute(args.refTrack) ? args.refTrack : path.join(REPO_ROOT, args.refTrack), 'utf8'))
    : null;

  const script = refTrack ? buildRefSyncedScript(args, puzzle, beats, refTrack) : buildAutoScript(args, puzzle, beats);
  const outPath = path.isAbsolute(args.out) ? args.out : path.join(REPO_ROOT, args.out);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(script, null, 2));
  console.log(`[build_kinetic_script] Built V4 ${refTrack ? 'REF-TRACKED' : 'AUTO'} ${args.style} (${script.meta.width}x${script.meta.height}, ${script.meta.duration}s, pieceSet=${script.meta.pieceSet}) -> ${outPath}`);
}

main();
