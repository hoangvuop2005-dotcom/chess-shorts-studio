#!/usr/bin/env node
/**
 * studio/kinetic_puzzle/build_kinetic_script.mjs
 *
 * V3 Alight-Motion-grade continuous camera choreography builder matching REF:
 * - Opening full-board zoom-in (0.0s zoom 1.0 -> 0.50s zoom 2.32 on e3)
 * - Full-bleed prelude clamping (no ugly black bars during 0s-5.3s) + continuous glides between moves
 * - Continuous zoom-out & drift during Mistake montage (1.48 -> 1.00) eliminating dead freeze
 * - Exact REF 11.5s-13.0s drop framing (+6.5 deg clockwise, fx=6.65, zoom 1.12 -> 31% dark right void!)
 * - Immediate cyan corridor shutoff at dropTime
 * - Continuous rising tension zoom push through finish (1.52 -> 2.46) + g6+ leap-tilt + green slam
 * - Exact REF 19.0s clockwise checkmate finale + hardCutEnd (19.48s -> 20.08s)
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

// Keep camera strictly inside board edges during full-bleed prelude so NO thick black bars show!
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
      for (const s of ['h7', 'g7', 'h8', 'g6']) {
        if (!base.includes(s)) base.push(s);
      }
    }
  }
  return base;
}

function parseArgs(argv) {
  const args = { puzzle: null, beats: null, style: 'replica', aspect: '1:1', watermark: '', out: null };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--puzzle') args.puzzle = argv[++i];
    else if (a === '--beats') args.beats = argv[++i];
    else if (a === '--style') args.style = argv[++i];
    else if (a === '--aspect') args.aspect = argv[++i];
    else if (a === '--watermark') args.watermark = argv[++i];
    else if (a === '--out') args.out = argv[++i];
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv);
  if (!args.puzzle || !args.beats || !args.out) {
    console.error('Usage: node studio/kinetic_puzzle/build_kinetic_script.mjs --puzzle <p.json> --beats <b.json> --style <replica|hyper_neon> --aspect <1:1|9:16> --out <script.json>');
    process.exit(1);
  }
  const puzzle = JSON.parse(fs.readFileSync(args.puzzle, 'utf8'));
  const beats = JSON.parse(fs.readFileSync(args.beats, 'utf8'));
  const anc = beats.anchors;
  const dur = beats.duration;
  const flipped = puzzle.perspective === 'b';
  const width = 1080;
  const height = args.aspect === '9:16' ? 1920 : 1080;

  const events = [];
  const cameraKeys = [];
  const shakes = [];
  const whipFlashes = [];
  const accentBarSpans = [];
  const beatAlignedCues = [];

  // 1. Opening full-board frame -> launches smoothly into first move!
  cameraKeys.push({ t: 0.0, zoom: 1.0, fx: 4.0, fy: 4.0, tiltDeg: 0.0, ease: 'linear' });

  // 2. Full-bleed continuous prelude camera (ZERO thick black borders, ALWAYS moving!)
  puzzle.preludeMoves.forEach((mv, i) => {
    const t = anc.moveTimes[i];
    const tEnd = i + 1 < puzzle.preludeMoves.length ? anc.moveTimes[i + 1] : anc.missTime;
    const nextMv = i + 1 < puzzle.preludeMoves.length ? puzzle.preludeMoves[i + 1] : null;
    const isKing = mv.piece === 'k';
    const isPromo = mv.isPromotion;
    const zoom = isKing ? 2.02 : isPromo ? 2.28 : 2.34;
    const pt = sqToBoardXY(mv.to, flipped);
    const tilt = isKing ? 2.4 : (i === 2 ? -1.8 : (i % 2 === 0 ? 0.0 : -1.0));
    const fb = clampFullBleedFocus(pt.x, pt.y, zoom, tilt);

    events.push({
      type: 'move',
      phase: 'prelude',
      t,
      tMoveDur: 0.22,
      tBadgeEnd: tEnd - 0.02,
      badgeSide: 'right',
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

    if (i === 0) {
      // Dramatic opening swoop from full board (0.0s zoom 1.0) into e3 (0.50s zoom 2.32)!
      cameraKeys.push({ t: 0.50, zoom: 2.32, fx: fb.fx, fy: fb.fy, tiltDeg: 0.0, ease: 'cubicOut' });
    } else {
      cameraKeys.push({ t: Number((t + 0.04).toFixed(4)), zoom: Number((zoom * 0.94).toFixed(3)), fx: fb.fx, fy: fb.fy, tiltDeg: tilt, ease: 'cubicOut' });
      cameraKeys.push({ t: Number((t + 0.42).toFixed(4)), zoom, fx: fb.fx, fy: fb.fy, tiltDeg: tilt * 1.1, ease: 'quadInOut' });
    }

    // Start gliding smoothly toward next move 0.35s before cut so BOTH squares show mid-pan (REF 1.5s)!
    if (nextMv) {
      const nPt = sqToBoardXY(nextMv.to, flipped);
      const midZ = Number((zoom * 0.80).toFixed(3));
      const midFb = clampFullBleedFocus(pt.x * 0.45 + nPt.x * 0.55, pt.y * 0.45 + nPt.y * 0.55, midZ, tilt * 0.3);
      cameraKeys.push({ t: Number(Math.max(t + 0.54, tEnd - 0.02).toFixed(4)), zoom: midZ, fx: midFb.fx, fy: midFb.fy, tiltDeg: tilt * 0.3, ease: 'cubicInOut' });
    }
    shakes.push({ t, amp: isPromo ? 9 : 4.5, dur: 0.14 });
    beatAlignedCues.push({ t, label: `prelude_${mv.san}` });
  });

  // 3. Tempting Miss branch (red × larger + check glow) + CONTINUOUS slow zoom-out
  const miss = puzzle.missMove;
  const missT = anc.missTime;
  events.push({
    type: 'miss',
    phase: 'miss',
    t: missT,
    tMoveDur: 0.22,
    tEnd: anc.rewindStart,
    badgeSide: 'right',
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

  // Never freeze! Pull continuously 1.48 -> 1.24 -> 1.08 -> 1.00 across Mistake montage!
  cameraKeys.push({ t: missT, zoom: 1.48, fx: 4.15, fy: 3.65, tiltDeg: 0.0, ease: 'cubicOut' });
  cameraKeys.push({ t: anc.montageStart, zoom: 1.24, fx: 4.05, fy: 3.82, tiltDeg: 0.4, ease: 'quadInOut' });
  cameraKeys.push({ t: Number(((anc.montageStart + anc.montageEnd) * 0.52).toFixed(4)), zoom: 1.08, fx: 3.96, fy: 3.94, tiltDeg: -0.4, ease: 'linear' });
  cameraKeys.push({ t: anc.montageEnd, zoom: 1.00, fx: 4.0, fy: 4.0, tiltDeg: 0.0, ease: 'linear' });
  shakes.push({ t: missT, amp: 7, dur: 0.18 });
  beatAlignedCues.push({ t: missT, label: `miss_${miss.san}` });

  // 4. Photographic Depth-of-Field "Mistake" editorial flash montage
  events.push({
    type: 'mistakeMontage',
    tStart: anc.montageStart,
    tEnd: anc.montageEnd,
    keyword: puzzle.keyword || 'Mistake',
    cutDur: 0.135,
  });

  // 5. Rewind snap back to critical position
  events.push({
    type: 'rewind',
    tStart: anc.rewindStart,
    tEnd: anc.rewindEnd,
    from: miss.to,
    to: miss.from,
    piece: miss.piece,
    color: miss.color,
    fenBeforeMiss: miss.fenBefore,
  });

  // 6. Giant Rook Clockwise Battering-Ram Wind-up across glowing cyan corridor
  const br = puzzle.brilliantMove;
  const brFromPt = sqToBoardXY(br.from, flipped);
  const brToPt = sqToBoardXY(br.to, flipped);
  const corMid = safeFocus({ x: (brFromPt.x + brToPt.x) * 0.5, y: (brFromPt.y + brToPt.y) * 0.5 }, 1.98);

  events.push({
    type: 'giantWindup',
    tStart: anc.windupStart,
    tEnd: anc.dropTime,
    from: br.from,
    to: br.to,
    piece: br.piece,
    color: br.color,
    corridorSquares: br.corridorSquares || [br.from, br.to],
    fen: br.fenBefore,
  });
  cameraKeys.push({ t: anc.windupStart + 0.12, zoom: 1.48, fx: corMid.fx, fy: corMid.fy, tiltDeg: 0.0, ease: 'cubicOut' });
  cameraKeys.push({ t: Number((anc.dropTime - 0.10).toFixed(4)), zoom: 2.12, fx: safeFocus({ x: brToPt.x - (flipped ? -0.9 : 0.9), y: brToPt.y + 0.1 }, 2.12).fx, fy: corMid.fy, tiltDeg: 0.0, ease: 'quadInOut' });

  // 7. MAIN BASS DROP: EXACT REF 11.5s-13.0s composition (+6.5 deg clockwise, fx=6.65, zoom 1.12 -> 31% dark right void!)
  const dropT = anc.dropTime;
  const firstFinT = anc.finishTimes[0];
  events.push({
    type: 'brilliantDrop',
    t: dropT,
    tEnd: firstFinT - 0.02,
    badgeSide: flipped ? 'right' : 'left',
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
    pulseBeats: anc.dropPulseBeats || [],
  });

  // Persistent razor-sleek 5px glowing CYAN bars + real pixel edge warp fringe
  accentBarSpans.push({
    tStart: dropT,
    tEnd: firstFinT,
    color: '#00F5FF',
    pulseBeats: [dropT, ...(anc.dropPulseBeats || [])],
  });

  whipFlashes.push({ t: dropT, dur: 0.22, color: '#00F5FF', strength: 1.0, dirX: flipped ? -1 : 1, dirY: -0.18, whiteOut: true });
  shakes.push({ t: dropT, amp: 20, dur: 0.34 });
  beatAlignedCues.push({ t: dropT, label: `brilliant_${br.san}` });

  const brShiftX = flipped ? 1.35 : 6.65;
  const brShiftY = flipped ? 4.90 : 3.10;
  cameraKeys.push({ t: dropT, zoom: 1.12, fx: brShiftX, fy: brShiftY, tiltDeg: 6.5, ease: 'snap' });
  cameraKeys.push({ t: Number((dropT + 0.38).toFixed(4)), zoom: 1.42, fx: brShiftX, fy: brShiftY, tiltDeg: 6.5, ease: 'expoOut' });

  const pulseBeats = anc.dropPulseBeats || [];
  const pumpTargets = [1.46, 1.54, 1.66, 1.88, 2.18];
  pulseBeats.forEach((bt, idx) => {
    const nextBt = idx + 1 < pulseBeats.length ? pulseBeats[idx + 1] : firstFinT;
    const isLast = idx === pulseBeats.length - 1;
    const targetZ = pumpTargets[Math.min(idx, pumpTargets.length - 1)];

    // Skip blur on very final beat so viewer sees crisp close-up before gxh6!
    if (idx < pulseBeats.length - 1) {
      whipFlashes.push({
        t: bt,
        dur: 0.22,
        color: '#00F5FF',
        strength: idx % 2 === 0 ? 1.0 : 0.92,
        dirX: idx % 2 === 0 ? 1 : -1,
        dirY: 0.16,
        whiteOut: true,
      });
    }
    shakes.push({ t: bt, amp: isLast ? 10 : 16, dur: 0.20 });
    beatAlignedCues.push({ t: bt, label: `brilliant_pulse_${idx + 1}` });

    if (!isLast) {
      cameraKeys.push({ t: bt, zoom: 1.12, fx: brShiftX, fy: brShiftY, tiltDeg: 6.5, ease: 'snap' });
      cameraKeys.push({ t: Number(Math.max(bt + 0.16, nextBt - 0.04).toFixed(4)), zoom: targetZ, fx: brShiftX, fy: brShiftY, tiltDeg: 6.5, ease: 'expoOut' });
    } else {
      const closeFocus = safeFocus({ x: brToPt.x - (flipped ? -0.55 : 0.55), y: brToPt.y + 0.20 }, 2.15);
      cameraKeys.push({ t: bt, zoom: 1.48, fx: brShiftX, fy: brShiftY, tiltDeg: 4.0, ease: 'snap' });
      cameraKeys.push({ t: Number(Math.max(bt + 0.24, nextBt - 0.04).toFixed(4)), zoom: 2.18, fx: closeFocus.fx, fy: closeFocus.fy, tiltDeg: 0.8, ease: 'cubicOut' });
    }
  });

  // 8. Continuous Rising Tension Finish Sequence (1.52 -> 2.46, NEVER stops moving!)
  const greenStart = anc.greenSlamTime || anc.finishTimes[1] || anc.dropTime + 4.0;
  accentBarSpans.push({
    tStart: greenStart - 0.05,
    tEnd: Number((Math.min(dur, (anc.promoMorphTime || anc.mateTime) + 0.65)).toFixed(4)),
    color: '#24FF44',
    pulseBeats: anc.finishTimes.slice(1).concat([greenStart, anc.promoMorphTime].filter(Boolean)),
  });

  const risingZooms = [1.52, 1.72, 1.96, 2.12, 2.28, 2.46];
  puzzle.finishMoves.forEach((fm, i) => {
    const ft = anc.finishTimes[i];
    const nextT = i + 1 < puzzle.finishMoves.length ? anc.finishTimes[i + 1] : (anc.hardCutTime || dur);
    const fPt = sqToBoardXY(fm.to, flipped);
    const isGreenSlam = fm.classification === 'best' && fm.inCheck && !fm.isCheckmate && i === 1;
    const isMate = fm.isCheckmate;
    const onRightEdge = fPt.x >= 7.0;
    const badgeSide = (onRightEdge || (fm.inCheck && !isMate)) ? 'left' : 'right';
    const baseZ = risingZooms[Math.min(i, risingZooms.length - 1)];

    events.push({
      type: 'move',
      phase: isMate ? 'mate' : 'finish',
      t: ft,
      tMoveDur: fm.isPromotion ? 0.30 : (isGreenSlam ? 0.40 : 0.22),
      tBadgeEnd: nextT,
      badgeSide,
      leapTilt: isGreenSlam,
      hopBounce: fm.piece === 'p' && !isGreenSlam && !isMate,
      san: fm.san,
      from: fm.from,
      to: fm.to,
      piece: fm.piece,
      color: fm.color,
      captured: fm.captured,
      promotion: fm.promotion,
      isPromotion: Boolean(fm.isPromotion),
      promoMorphTime: fm.isPromotion && anc.promoMorphTime ? anc.promoMorphTime : null,
      inCheck: fm.inCheck,
      isCheckmate: isMate,
      kingInCheckSq: fm.kingInCheckSq,
      escapeSquares: isMate ? computeCheckmateGlow4(fm) : [],
      classification: fm.classification,
      fenBefore: fm.fenBefore,
      fenAfter: fm.fenAfter,
    });

    if (isMate) {
      const mPt = sqToBoardXY(fm.kingInCheckSq || fm.to, flipped);
      const mf = safeFocus({ x: mPt.x - (flipped ? -0.6 : 0.6), y: mPt.y + 0.35 }, 1.98);
      const morphT = anc.promoMorphTime || (ft + 0.85);
      const cutT = anc.hardCutTime || (dur - 0.55);

      whipFlashes.push({ t: morphT, dur: 0.22, color: '#24FF44', strength: 1.0, dirX: 1, dirY: -0.06, whiteOut: true });
      shakes.push({ t: morphT, amp: 18, dur: 0.30 });
      cameraKeys.push({ t: ft, zoom: 2.38, fx: mf.fx, fy: mf.fy, tiltDeg: 0.0, ease: 'cubicOut' });
      cameraKeys.push({ t: morphT, zoom: 2.15, fx: mf.fx, fy: mf.fy, tiltDeg: 0.0, ease: 'linear' });
      // BIG & BOLD REF 19.0s checkmate finale (zoom 1.95 -> 1.02, +15.5 deg clockwise!)
      cameraKeys.push({ t: Number((morphT + 0.12).toFixed(4)), zoom: 1.95, fx: mf.fx, fy: mf.fy, tiltDeg: 1.0, ease: 'cubicOut' });
      cameraKeys.push({ t: cutT, zoom: 1.02, fx: flipped ? 3.45 : 4.55, fy: flipped ? 4.30 : 3.70, tiltDeg: 15.5, ease: 'cubicInOut' });
      cameraKeys.push({ t: dur, zoom: 1.00, fx: flipped ? 3.45 : 4.55, fy: flipped ? 4.30 : 3.70, tiltDeg: 16.0, ease: 'linear' });
      events.push({
        type: 'kingTopple',
        tStart: Number((morphT + 0.16).toFixed(4)),
        tEnd: dur,
        kingSq: fm.kingInCheckSq,
        kingColor: fm.color === 'w' ? 'b' : 'w',
      });
      beatAlignedCues.push({ t: ft, label: `mate_${fm.san}` });
    } else if (isGreenSlam) {
      const slamT = anc.greenSlamTime || Number((ft + 0.42).toFixed(4));
      const pf = safeFocus({ x: fPt.x - 0.15, y: fPt.y + 0.1 }, baseZ);
      whipFlashes.push({ t: slamT, dur: 0.24, color: '#24FF44', strength: 1.0, dirX: -1, dirY: 0.12, whiteOut: true });
      shakes.push({ t: slamT, amp: 16, dur: 0.24 });
      cameraKeys.push({ t: ft, zoom: baseZ * 0.90, fx: pf.fx, fy: pf.fy, tiltDeg: -0.6, ease: 'cubicOut' });
      cameraKeys.push({ t: slamT, zoom: baseZ * 1.12, fx: pf.fx, fy: pf.fy, tiltDeg: 1.2, ease: 'snap' });
      cameraKeys.push({ t: Number((nextT - 0.04).toFixed(4)), zoom: baseZ * 1.06, fx: pf.fx, fy: pf.fy, tiltDeg: 0.0, ease: 'cubicOut' });
      beatAlignedCues.push({ t: ft, label: `finish_green_${fm.san}` });
    } else {
      const pf = safeFocus({ x: fPt.x - (fPt.x > 6 ? 0.55 : 0.1), y: fPt.y + 0.15 }, baseZ);
      const sway = i % 2 === 0 ? 0.8 : -0.8;
      cameraKeys.push({ t: ft, zoom: baseZ, fx: pf.fx, fy: pf.fy, tiltDeg: sway, ease: 'cubicOut' });
      cameraKeys.push({ t: Number(Math.max(ft + 0.18, nextT - 0.04).toFixed(4)), zoom: Number((baseZ + 0.14).toFixed(3)), fx: pf.fx, fy: Number((pf.fy - 0.12).toFixed(3)), tiltDeg: -sway * 0.5, ease: 'linear' });
      shakes.push({ t: ft, amp: fm.captured ? 10 : 5.5, dur: 0.16 });
      beatAlignedCues.push({ t: ft, label: `finish_${fm.san}` });
    }
  });

  cameraKeys.sort((a, b) => a.t - b.t);
  events.sort((a, b) => (a.t ?? a.tStart ?? 0) - (b.t ?? b.tStart ?? 0));

  const previewTimes = [
    0.04, 1.50, 4.55, Number((anc.missTime + 0.25).toFixed(2)),
    Number((anc.montageStart + 1.05).toFixed(2)), Number((anc.rewindStart + 0.18).toFixed(2)),
    Number((anc.windupStart + (anc.dropTime - anc.windupStart) * 0.58).toFixed(2)),
    Number((anc.dropTime + 0.03).toFixed(2)), Number((anc.dropTime + 1.35).toFixed(2)),
    anc.finishTimes[0] ? Number((anc.finishTimes[0] + 0.30).toFixed(2)) : 14.0,
    anc.greenSlamTime ? Number((anc.greenSlamTime + 0.03).toFixed(2)) : 15.0,
    Number(((anc.hardCutTime || dur) - 0.20).toFixed(2)),
  ];

  const boardSegments = [
    { tStart: 0.0, tEnd: anc.missTime, tier: 'story', san: puzzle.preludeMoves[0]?.san || '' },
    { tStart: anc.missTime, tEnd: anc.dropTime, tier: 'story', san: miss.san, calloutPill: puzzle.keyword || 'Mistake' },
    { tStart: anc.dropTime, tEnd: anc.mateTime, tier: 'story', san: br.san, superImpact: true },
    { tStart: anc.mateTime, tEnd: dur, tier: 'story', san: puzzle.finishMoves[puzzle.finishMoves.length - 1]?.san || '', gameEnd: true },
  ];

  const script = {
    meta: {
      template: 'kinetic_puzzle_edit.html',
      mode: 'kinetic_puzzle',
      style: args.style,
      aspect: args.aspect,
      width,
      height,
      fps: 30,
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
      bpm: beats.bpm,
      track: beats.track,
      dropTime: anc.dropTime,
    },
    puzzle,
    anchors: anc,
    cameraKeys,
    events,
    shakes,
    whipFlashes,
    accentBarSpans,
    hardCutEnd: anc.hardCutTime ? { tCut: anc.hardCutTime } : null,
    previewTimes,
    boardSegments,
    timeline: [{ tStart: 0.0, tEnd: dur, mode: 'kinetic_puzzle' }],
    qaAnchors: {
      drops: [{ t: anc.dropTime, label: 'brilliant_drop', minRmsRatio: 1.25 }],
      beatAlignedCues: beatAlignedCues.slice(0, 20),
      cutaways: [],
    },
  };

  const outPath = path.isAbsolute(args.out) ? args.out : path.join(REPO_ROOT, args.out);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(script, null, 2));
  console.log(`[build_kinetic_script] Built V3 ${args.style} (${width}x${height}, ${dur}s, ${cameraKeys.length} cam keys, ${whipFlashes.length} whip flashes, hardCut@${anc.hardCutTime}) -> ${outPath}`);
}

main();
