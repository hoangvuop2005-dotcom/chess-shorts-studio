#!/usr/bin/env node
/**
 * studio/kinetic_puzzle/build_kinetic_script.mjs
 *
 * V2 pixel-faithful choreography builder for Kinetic Tactical Puzzle Shorts:
 * - Fluid continuous prelude camera glides
 * - Exact CLOCKWISE (+8.5 deg) drop tilt + pump-and-reset beat slams
 * - Persistent center-expanding cyan/green neon accent bar spans + edge waveform spikes
 * - Pawn leap-tilt on 5. g6+ and 0.40s pawn hold before green promotion whip-slam on g8=Q#
 * - Exact CLOCKWISE (+18 -> +21.5 deg) checkmate zoom-out & 4-square crimson mate glow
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
  const bx = flipped ? (7 - f + 0.5) : (f + 0.5);
  const by = flipped ? (r + 0.5) : (7 - r + 0.5);
  return { x: bx, y: by };
}

function parseArgs(argv) {
  const args = {
    puzzle: null,
    beats: null,
    style: 'replica',
    aspect: '1:1',
    watermark: '',
    out: null,
  };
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

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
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
  // Ensure 4-square crimson/coral glow like REF 19s (e.g. h7, g7, h8, + diagonal adjacent g6)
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

  // 1. Opening full-board frame -> fluid glide into prelude moves
  cameraKeys.push({ t: 0.0, zoom: 1.0, fx: 4.0, fy: 4.0, tiltDeg: 0.0, ease: 'linear' });

  // 2. Prelude moves (fluid continuous cubicInOut glides + subtle drift between squares like REF 1s!)
  puzzle.preludeMoves.forEach((mv, i) => {
    const t = anc.moveTimes[i];
    const tEnd = i + 1 < puzzle.preludeMoves.length ? anc.moveTimes[i + 1] : anc.missTime;
    const nextMv = i + 1 < puzzle.preludeMoves.length ? puzzle.preludeMoves[i + 1] : null;
    const isKing = mv.piece === 'k';
    const isPromo = mv.isPromotion;
    const zoom = isKing ? 1.88 : isPromo ? 2.12 : 2.15;
    const pt = sqToBoardXY(mv.to, flipped);
    const { fx, fy } = safeFocus(pt, zoom);
    const tilt = isKing ? 3.0 : (i === 2 ? -2.0 : (i % 2 === 0 ? 0.0 : -1.5));

    // Exact REF badge placement: top-right for prelude moves
    events.push({
      type: 'move',
      phase: 'prelude',
      t,
      tMoveDur: 0.24,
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

    cameraKeys.push({ t: Math.max(0.02, t + 0.04), zoom: i === 0 ? 1.08 : zoom * 0.88, fx, fy, tiltDeg: tilt * 0.4, ease: 'cubicInOut' });
    cameraKeys.push({ t: Number((t + 0.38).toFixed(4)), zoom, fx, fy, tiltDeg: tilt, ease: 'cubicOut' });
    if (nextMv) {
      const nPt = sqToBoardXY(nextMv.to, flipped);
      const midFocus = safeFocus({ x: fx * 0.68 + nPt.x * 0.32, y: fy * 0.68 + nPt.y * 0.32 }, zoom * 0.90);
      cameraKeys.push({ t: Number(Math.max(t + 0.45, tEnd - 0.04).toFixed(4)), zoom: Number((zoom * 0.86).toFixed(3)), fx: midFocus.fx, fy: midFocus.fy, tiltDeg: tilt * 0.65, ease: 'cubicInOut' });
    }
    shakes.push({ t, amp: isPromo ? 8 : 3.5, dur: 0.14 });
    beatAlignedCues.push({ t, label: `prelude_${mv.san}` });
  });

  // 3. Tempting Miss branch (red × + check glow) + clean full-board reveal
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

  cameraKeys.push({ t: missT, zoom: 1.28, fx: 4.0, fy: 3.92, tiltDeg: 0.0, ease: 'cubicOut' });
  cameraKeys.push({ t: Number((missT + 0.38).toFixed(4)), zoom: 1.0, fx: 4.0, fy: 4.0, tiltDeg: 0.0, ease: 'cubicInOut' });
  shakes.push({ t: missT, amp: 6, dur: 0.18 });
  beatAlignedCues.push({ t: missT, label: `miss_${miss.san}` });

  // 4. Pure-White Macro-Headline "Mistake" editorial flash montage
  events.push({
    type: 'mistakeMontage',
    tStart: anc.montageStart,
    tEnd: anc.montageEnd,
    keyword: puzzle.keyword || 'Mistake',
    cutDur: 0.14,
  });
  cameraKeys.push({ t: anc.montageEnd, zoom: 1.0, fx: 4.0, fy: 4.0, tiltDeg: 0.0, ease: 'linear' });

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

  // 6. Giant Piece Clockwise Battering-Ram Wind-up across glowing cyan corridor
  const br = puzzle.brilliantMove;
  const brFromPt = sqToBoardXY(br.from, flipped);
  const brToPt = sqToBoardXY(br.to, flipped);
  const corMid = safeFocus({
    x: (brFromPt.x + brToPt.x) * 0.5,
    y: (brFromPt.y + brToPt.y) * 0.5,
  }, 1.98);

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
  cameraKeys.push({ t: anc.windupStart + 0.14, zoom: 1.56, fx: corMid.fx, fy: corMid.fy, tiltDeg: 0.0, ease: 'cubicOut' });
  cameraKeys.push({ t: Number((anc.dropTime - 0.14).toFixed(4)), zoom: 2.08, fx: safeFocus({ x: brToPt.x - (flipped ? -0.9 : 0.9), y: brToPt.y + 0.1 }, 2.08).fx, fy: corMid.fy, tiltDeg: 0.0, ease: 'quadInOut' });

  // 7. MAIN BASS DROP: Brilliant Move Smash + CLOCKWISE (+8.5°) Tilt + Pump-and-Reset Beat Slams!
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

  // Persistent glowing CYAN top/bottom bars + edge waveform fringe across entire Brilliant sequence!
  accentBarSpans.push({
    tStart: dropT,
    tEnd: firstFinT,
    color: '#00F5FF',
    pulseBeats: [dropT, ...(anc.dropPulseBeats || [])],
  });

  // Initial main drop white-out directional/zoom whip slam!
  whipFlashes.push({ t: dropT, dur: 0.24, color: '#00F5FF', strength: 1.0, dirX: flipped ? -1 : 1, dirY: -0.25, whiteOut: true });
  shakes.push({ t: dropT, amp: 20, dur: 0.36 });
  beatAlignedCues.push({ t: dropT, label: `brilliant_${br.san}` });

  // Shifted cleanly so e6..h6 + crimson h7 + dark void drop shadow sit on right side EXACTLY like REF 13s!
  const brShiftX = flipped ? 1.88 : 6.12;
  const brShiftY = flipped ? 4.80 : 3.20;
  cameraKeys.push({ t: dropT, zoom: 1.18, fx: brShiftX, fy: brShiftY, tiltDeg: 8.5, ease: 'snap' });
  cameraKeys.push({ t: Number((dropT + 0.36).toFixed(4)), zoom: 1.44, fx: brShiftX, fy: brShiftY, tiltDeg: 8.5, ease: 'expoOut' });

  // Pump-and-reset beat slams across consecutive downbeats
  const pulseBeats = anc.dropPulseBeats || [];
  const pumpTargets = [1.50, 1.62, 1.76, 1.98];
  pulseBeats.forEach((bt, idx) => {
    const nextBt = idx + 1 < pulseBeats.length ? pulseBeats[idx + 1] : firstFinT;
    const isLast = idx === pulseBeats.length - 1;
    const targetZ = pumpTargets[Math.min(idx, pumpTargets.length - 1)];

    whipFlashes.push({
      t: bt,
      dur: isLast ? 0.20 : 0.24,
      color: '#00F5FF',
      strength: isLast ? 0.92 : 1.0,
      dirX: idx % 2 === 0 ? 1 : -1,
      dirY: 0.22,
      whiteOut: true,
    });
    shakes.push({ t: bt, amp: isLast ? 14 : 18, dur: 0.22 });
    beatAlignedCues.push({ t: bt, label: `brilliant_pulse_${idx + 1}` });

    if (!isLast) {
      // Reset zoom OUT to 1.16 on slam, then pump smoothly IN before next beat slam!
      cameraKeys.push({ t: bt, zoom: 1.16, fx: brShiftX, fy: brShiftY, tiltDeg: 8.5, ease: 'snap' });
      cameraKeys.push({ t: Number(Math.max(bt + 0.18, nextBt - 0.05).toFixed(4)), zoom: targetZ, fx: brShiftX, fy: brShiftY, tiltDeg: 8.5, ease: 'expoOut' });
    } else {
      // Final drop beat pumps straight into tight upright close-up on Rh6+!!
      const closeFocus = safeFocus({ x: brToPt.x - (flipped ? -0.6 : 0.6), y: brToPt.y + 0.2 }, 1.96);
      cameraKeys.push({ t: bt, zoom: 1.32, fx: brShiftX, fy: brShiftY, tiltDeg: 5.5, ease: 'snap' });
      cameraKeys.push({ t: Number(Math.max(bt + 0.22, nextBt - 0.06).toFixed(4)), zoom: 1.98, fx: closeFocus.fx, fy: closeFocus.fy, tiltDeg: 1.5, ease: 'cubicOut' });
    }
  });

  // 8. Forced & mate finish sequence (persistent GREEN neon bars from g6+ onward!)
  if (anc.finishTimes.length >= 2) {
    accentBarSpans.push({
      tStart: anc.finishTimes[1],
      tEnd: Number((Math.min(dur, (anc.promoMorphTime || anc.mateTime) + 0.55)).toFixed(4)),
      color: '#24FF44',
      pulseBeats: anc.finishTimes.slice(1).concat(anc.promoMorphTime ? [anc.promoMorphTime] : []),
    });
  }

  puzzle.finishMoves.forEach((fm, i) => {
    const ft = anc.finishTimes[i];
    const nextT = i + 1 < puzzle.finishMoves.length ? anc.finishTimes[i + 1] : dur;
    const fPt = sqToBoardXY(fm.to, flipped);
    const isGreenSlam = fm.classification === 'best' && fm.inCheck && !fm.isCheckmate && i === 1;
    const isMate = fm.isCheckmate;
    // Always flip badges to top-left on screen column 7 (file h when unflipped) so ZERO badges clip!
    const onRightEdge = fPt.x >= 7.0;
    const badgeSide = (onRightEdge || (fm.inCheck && !isMate)) ? 'left' : 'right';

    const ev = {
      type: 'move',
      phase: isMate ? 'mate' : 'finish',
      t: ft,
      tMoveDur: fm.isPromotion ? 0.24 : (isGreenSlam ? 0.34 : 0.22),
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
    };
    events.push(ev);

    if (isMate) {
      const mPt = sqToBoardXY(fm.kingInCheckSq || fm.to, flipped);
      const mf = safeFocus({ x: mPt.x - (flipped ? -0.45 : 0.45), y: mPt.y + 0.35 }, 1.96);
      const morphT = anc.promoMorphTime || (ft + 0.40);
      // Green promotion whip-slam morph into Queen!
      whipFlashes.push({ t: morphT, dur: 0.24, color: '#24FF44', strength: 1.0, dirX: 1, dirY: -0.15, whiteOut: true });
      shakes.push({ t: morphT, amp: 18, dur: 0.32 });
      cameraKeys.push({ t: ft, zoom: 2.02, fx: mf.fx, fy: mf.fy, tiltDeg: 0.0, ease: 'cubicOut' });
      cameraKeys.push({ t: Number((morphT + 0.26).toFixed(4)), zoom: 1.96, fx: mf.fx, fy: mf.fy, tiltDeg: 2.5, ease: 'linear' });
      // EXACT CLOCKWISE (+18.5 -> +19.5 deg) checkmate zoom-out keeping ALL 4 corners & toppled King inside!
      cameraKeys.push({ t: Number(Math.min(dur - 0.14, morphT + 1.38).toFixed(4)), zoom: 0.78, fx: 4.05, fy: 3.95, tiltDeg: 18.5, ease: 'cubicInOut' });
      cameraKeys.push({ t: dur, zoom: 0.75, fx: 4.05, fy: 3.95, tiltDeg: 19.5, ease: 'linear' });
      events.push({
        type: 'kingTopple',
        tStart: Number((morphT + 0.22).toFixed(4)),
        tEnd: dur,
        kingSq: fm.kingInCheckSq,
        kingColor: fm.color === 'w' ? 'b' : 'w',
      });
      beatAlignedCues.push({ t: ft, label: `mate_${fm.san}` });
    } else if (isGreenSlam) {
      // 0.34s pawn-leap prelude into GREEN WHIP SLAM on g6+ landing!
      const slamT = Number((ft + 0.30).toFixed(4));
      const pf = safeFocus({ x: fPt.x, y: fPt.y }, 1.92);
      whipFlashes.push({ t: slamT, dur: 0.24, color: '#24FF44', strength: 1.0, dirX: -1, dirY: 0.18, whiteOut: true });
      shakes.push({ t: slamT, amp: 16, dur: 0.26 });
      cameraKeys.push({ t: ft, zoom: 2.08, fx: pf.fx, fy: pf.fy, tiltDeg: 0.0, ease: 'linear' });
      cameraKeys.push({ t: slamT, zoom: 1.62, fx: pf.fx, fy: pf.fy, tiltDeg: 2.0, ease: 'snap' });
      cameraKeys.push({ t: Number((slamT + 0.30).toFixed(4)), zoom: 1.94, fx: pf.fx, fy: pf.fy, tiltDeg: 0.0, ease: 'cubicOut' });
      beatAlignedCues.push({ t: ft, label: `finish_green_${fm.san}` });
    } else {
      const zoom = fm.classification === 'forced' ? 1.88 : 1.96;
      const pf = safeFocus({ x: fPt.x, y: fPt.y }, zoom);
      cameraKeys.push({ t: ft, zoom, fx: pf.fx, fy: pf.fy, tiltDeg: 0.0, ease: 'cubicOut' });
      shakes.push({ t: ft, amp: fm.captured ? 10 : 5, dur: 0.16 });
      beatAlignedCues.push({ t: ft, label: `finish_${fm.san}` });
    }
  });

  cameraKeys.sort((a, b) => a.t - b.t);
  events.sort((a, b) => (a.t ?? a.tStart ?? 0) - (b.t ?? b.tStart ?? 0));

  const previewTimes = [
    0.05,
    anc.moveTimes[1] ? Number((anc.moveTimes[1] + 0.35).toFixed(2)) : 1.4,
    anc.moveTimes[Math.max(0, anc.moveTimes.length - 1)] ? Number((anc.moveTimes[anc.moveTimes.length - 1] + 0.35).toFixed(2)) : 4.5,
    Number((anc.missTime + 0.42).toFixed(2)),
    Number((anc.montageStart + 0.78).toFixed(2)),
    Number((anc.rewindStart + 0.20).toFixed(2)),
    Number((anc.windupStart + (anc.dropTime - anc.windupStart) * 0.52).toFixed(2)),
    Number((anc.dropTime + 0.04).toFixed(2)),
    Number((anc.dropTime + 0.85).toFixed(2)),
    anc.finishTimes[0] ? Number((anc.finishTimes[0] + 0.35).toFixed(2)) : Number((anc.dropTime + 2.8).toFixed(2)),
    anc.finishTimes[1] ? Number((anc.finishTimes[1] + 0.33).toFixed(2)) : Number((anc.mateTime - 1.2).toFixed(2)),
    Number((dur - 0.30).toFixed(2)),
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
  console.log(`[build_kinetic_script] Built V2 ${args.style} (${width}x${height}, ${dur}s, ${cameraKeys.length} cam keys, ${whipFlashes.length} whip flashes, ${accentBarSpans.length} bar spans) -> ${outPath}`);
}

main();
