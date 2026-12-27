#!/usr/bin/env node
/**
 * studio/kinetic_puzzle/build_kinetic_script.mjs
 *
 * Builds an exact frame-deterministic edit_script.json for studio/templates/kinetic_puzzle_edit.html
 * from a Stockfish-19 verified puzzle JSON + beat-locked audio anchors JSON.
 *
 * Usage:
 *   node studio/kinetic_puzzle/build_kinetic_script.mjs \
 *     --puzzle out/kinetic_replica_v1_puzzle.json \
 *     --beats out/kinetic_replica_v1_beats.json \
 *     --style replica --aspect 1:1 \
 *     --out out/kinetic_replica_v1_script.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');
const FILES = 'abcdefgh';

function sqToBoardXY(sq, flipped = false) {
  const f = FILES.indexOf(sq[0]);
  const r = parseInt(sq[1], 10) - 1;
  // Returns square CENTER in board-grid units [0.5 .. 7.5] (y top=0, bottom=8)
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
  // Keep focus reasonable near board edges while still allowing dramatic corner zoom
  const pad = zoom >= 1.8 ? 1.55 : zoom >= 1.3 ? 1.85 : 2.5;
  return {
    fx: Number(clamp(pt.x, pad, 8 - pad).toFixed(3)),
    fy: Number(clamp(pt.y, pad, 8 - pad).toFixed(3)),
  };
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
  const beatAlignedCues = [];

  // 1. Opening full-board frame -> zoom onto first move
  cameraKeys.push({ t: 0.0, zoom: 1.0, fx: 4.0, fy: 4.0, tiltDeg: 0.0, ease: 'linear' });

  // 2. Prelude moves
  puzzle.preludeMoves.forEach((mv, i) => {
    const t = anc.moveTimes[i];
    const tEnd = i + 1 < puzzle.preludeMoves.length ? anc.moveTimes[i + 1] : anc.missTime;
    const isKing = mv.piece === 'k';
    const isPromo = mv.isPromotion;
    const zoom = isKing ? 1.92 : isPromo ? 2.30 : 2.28;
    const pt = sqToBoardXY(mv.to, flipped);
    const { fx, fy } = safeFocus(pt, zoom);
    const tilt = isKing ? (i % 2 === 1 ? 3.2 : -3.0) : (i % 2 === 0 ? 0.0 : -2.2);

    events.push({
      type: 'move',
      phase: 'prelude',
      t,
      tMoveDur: 0.24,
      tBadgeEnd: tEnd - 0.04,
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

    cameraKeys.push({ t: Math.max(0.01, t), zoom: i === 0 ? 1.12 : zoom * 0.90, fx, fy, tiltDeg: tilt * 0.4, ease: 'expoOut' });
    cameraKeys.push({ t: Number((t + 0.30).toFixed(4)), zoom, fx, fy, tiltDeg: tilt, ease: 'cubicOut' });
    cameraKeys.push({ t: Number(Math.max(t + 0.35, tEnd - 0.08).toFixed(4)), zoom: Number((zoom * 1.03).toFixed(3)), fx, fy, tiltDeg: tilt, ease: 'linear' });
    shakes.push({ t, amp: isPromo ? 9 : 4, dur: 0.16 });
    beatAlignedCues.push({ t, label: `prelude_${mv.san}` });
  });

  // 3. Tempting Miss branch (red × + check glow) + camera pull-back revealing full board
  const miss = puzzle.missMove;
  const missT = anc.missTime;
  const missPt = sqToBoardXY(miss.to, flipped);
  const missFocus = safeFocus({ x: (missPt.x + 4.0) * 0.5, y: 3.6 }, 1.25);

  events.push({
    type: 'miss',
    phase: 'miss',
    t: missT,
    tMoveDur: 0.22,
    tEnd: anc.rewindStart,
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

  cameraKeys.push({ t: missT, zoom: 1.32, fx: 4.0, fy: 3.9, tiltDeg: 0.0, ease: 'cubicOut' });
  cameraKeys.push({ t: Number((missT + 0.36).toFixed(4)), zoom: 0.98, fx: 4.0, fy: 4.0, tiltDeg: 0.0, ease: 'cubicInOut' });
  shakes.push({ t: missT, amp: 8, dur: 0.22 });
  beatAlignedCues.push({ t: missT, label: `miss_${miss.san}` });

  // 4. Rapid semi-transparent "Mistake" editorial flash montage during breakdown
  events.push({
    type: 'mistakeMontage',
    tStart: anc.montageStart,
    tEnd: anc.montageEnd,
    keyword: puzzle.keyword || 'Mistake',
    cutDur: 0.135,
  });
  cameraKeys.push({ t: anc.montageEnd, zoom: 0.98, fx: 4.0, fy: 4.0, tiltDeg: 0.0, ease: 'linear' });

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

  // 6. Giant Piece Wind-up + full cyan corridor beam
  const br = puzzle.brilliantMove;
  const brFromPt = sqToBoardXY(br.from, flipped);
  const brToPt = sqToBoardXY(br.to, flipped);
  const corMid = safeFocus({
    x: (brFromPt.x + brToPt.x) * 0.5,
    y: (brFromPt.y + brToPt.y) * 0.5,
  }, 2.05);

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
  cameraKeys.push({ t: anc.windupStart + 0.12, zoom: 1.65, fx: corMid.fx, fy: corMid.fy, tiltDeg: 0.0, ease: 'cubicOut' });
  cameraKeys.push({ t: Number((anc.dropTime - 0.12).toFixed(4)), zoom: 2.18, fx: corMid.fx, fy: corMid.fy, tiltDeg: 0.0, ease: 'quadInOut' });

  // 7. MAIN BASS DROP: Brilliant Move Smash + Cyan Neon Edge Bars + Beat-Whip Pulses
  const dropT = anc.dropTime;
  const firstFinT = anc.finishTimes[0];
  events.push({
    type: 'brilliantDrop',
    t: dropT,
    tEnd: firstFinT - 0.02,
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

  // Main slam whip-blur + slit-scan glitch + cyan top/bottom bars
  whipFlashes.push({ t: dropT, dur: 0.24, color: '#00F0FF', strength: 1.0, dirX: flipped ? -1 : 1, dirY: -0.22 });
  shakes.push({ t: dropT, amp: 24, dur: 0.42 });
  beatAlignedCues.push({ t: dropT, label: `brilliant_${br.san}` });

  const brFocusBase = safeFocus({ x: brToPt.x - (flipped ? -0.45 : 0.45), y: brToPt.y + 0.25 }, 1.48);
  cameraKeys.push({ t: dropT, zoom: 1.46, fx: brFocusBase.fx, fy: brFocusBase.fy, tiltDeg: -7.5, ease: 'snap' });

  // Progressive beat-whip zoom-ins across consecutive downbeats on the !! move
  const pulseZooms = [1.58, 1.72, 1.90, 2.12, 2.34];
  (anc.dropPulseBeats || []).forEach((bt, idx) => {
    const pz = pulseZooms[Math.min(idx, pulseZooms.length - 1)];
    const pf = safeFocus({ x: brToPt.x - (flipped ? -0.35 : 0.35), y: brToPt.y + 0.12 }, pz);
    const tilt = idx < 3 ? -6.2 : -1.5;
    cameraKeys.push({ t: Number((bt - 0.02).toFixed(4)), zoom: Number((pz - 0.08).toFixed(3)), fx: pf.fx, fy: pf.fy, tiltDeg: tilt, ease: 'expoOut' });
    cameraKeys.push({ t: Number((bt + 0.18).toFixed(4)), zoom: pz, fx: pf.fx, fy: pf.fy, tiltDeg: tilt, ease: 'cubicOut' });
    whipFlashes.push({ t: bt, dur: 0.15, color: '#00F0FF', strength: 0.85, dirX: idx % 2 === 0 ? 1 : -1, dirY: 0.18 });
    shakes.push({ t: bt, amp: 14, dur: 0.22 });
    beatAlignedCues.push({ t: bt, label: `brilliant_pulse_${idx + 1}` });
  });

  // 8. Forced & mate finish sequence
  puzzle.finishMoves.forEach((fm, i) => {
    const ft = anc.finishTimes[i];
    const nextT = i + 1 < puzzle.finishMoves.length ? anc.finishTimes[i + 1] : dur;
    const fPt = sqToBoardXY(fm.to, flipped);
    const isBestCheck = fm.classification === 'best' && fm.inCheck && !fm.isCheckmate;
    const isMate = fm.isCheckmate;

    events.push({
      type: 'move',
      phase: isMate ? 'mate' : 'finish',
      t: ft,
      tMoveDur: fm.isPromotion ? 0.18 : 0.22,
      tBadgeEnd: nextT,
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
      escapeSquares: fm.escapeSquares || [],
      classification: fm.classification,
      fenBefore: fm.fenBefore,
      fenAfter: fm.fenAfter,
    });

    if (isMate) {
      const mPt = sqToBoardXY(fm.kingInCheckSq || fm.to, flipped);
      const mf = safeFocus({ x: mPt.x - (flipped ? -0.4 : 0.4), y: mPt.y + 0.35 }, 1.92);
      const morphT = anc.promoMorphTime || ft + 0.16;
      whipFlashes.push({ t: morphT, dur: 0.20, color: '#22FF44', strength: 0.95, dirX: 1, dirY: -0.1 });
      shakes.push({ t: morphT, amp: 20, dur: 0.36 });
      cameraKeys.push({ t: ft, zoom: 2.02, fx: mf.fx, fy: mf.fy, tiltDeg: 0.0, ease: 'cubicOut' });
      cameraKeys.push({ t: Number((morphT + 0.30).toFixed(4)), zoom: 1.96, fx: mf.fx, fy: mf.fy, tiltDeg: -1.5, ease: 'linear' });
      cameraKeys.push({ t: Number(Math.min(dur - 0.15, morphT + 1.55).toFixed(4)), zoom: 0.74, fx: 4.0, fy: 4.0, tiltDeg: -19.5, ease: 'cubicInOut' });
      cameraKeys.push({ t: dur, zoom: 0.72, fx: 4.0, fy: 4.0, tiltDeg: -19.5, ease: 'linear' });
      events.push({
        type: 'kingTopple',
        tStart: Number((morphT + 0.22).toFixed(4)),
        tEnd: dur,
        kingSq: fm.kingInCheckSq,
        kingColor: fm.color === 'w' ? 'b' : 'w',
      });
      beatAlignedCues.push({ t: ft, label: `mate_${fm.san}` });
    } else if (isBestCheck && i === 1) {
      // First winning pawn check after capture: green neon bars + whip flash!
      const pf = safeFocus({ x: fPt.x, y: fPt.y }, 1.90);
      whipFlashes.push({ t: ft, dur: 0.19, color: '#22FF44', strength: 0.95, dirX: -1, dirY: 0.12 });
      shakes.push({ t: ft, amp: 16, dur: 0.26 });
      cameraKeys.push({ t: ft, zoom: 1.88, fx: pf.fx, fy: pf.fy, tiltDeg: 0.0, ease: 'snap' });
      beatAlignedCues.push({ t: ft, label: `finish_green_${fm.san}` });
    } else {
      const zoom = fm.classification === 'forced' ? 1.86 : 1.96;
      const pf = safeFocus({ x: fPt.x, y: fPt.y }, zoom);
      cameraKeys.push({ t: ft, zoom, fx: pf.fx, fy: pf.fy, tiltDeg: 0.0, ease: 'cubicOut' });
      shakes.push({ t: ft, amp: fm.captured ? 12 : 6, dur: 0.18 });
      beatAlignedCues.push({ t: ft, label: `finish_${fm.san}` });
    }
  });

  cameraKeys.sort((a, b) => a.t - b.t);
  events.sort((a, b) => (a.t ?? a.tStart ?? 0) - (b.t ?? b.tStart ?? 0));

  // Build 12 strategic preview timestamps spanning every iconic phase
  const previewTimes = [
    0.18,
    anc.moveTimes[1] ? Number((anc.moveTimes[1] + 0.35).toFixed(2)) : 1.2,
    anc.moveTimes[Math.max(0, anc.moveTimes.length - 1)] ? Number((anc.moveTimes[anc.moveTimes.length - 1] + 0.35).toFixed(2)) : 4.2,
    Number((anc.missTime + 0.42).toFixed(2)),
    Number((anc.montageStart + 0.72).toFixed(2)),
    Number((anc.rewindStart + 0.20).toFixed(2)),
    Number(((anc.windupStart + anc.dropTime) * 0.5).toFixed(2)),
    Number((anc.dropTime + 0.04).toFixed(2)),
    Number((anc.dropTime + 0.65).toFixed(2)),
    anc.finishTimes[0] ? Number((anc.finishTimes[0] + 0.32).toFixed(2)) : Number((anc.dropTime + 2.8).toFixed(2)),
    anc.finishTimes[1] ? Number((anc.finishTimes[1] + 0.04).toFixed(2)) : Number((anc.mateTime - 1.2).toFixed(2)),
    Number((dur - 0.35).toFixed(2)),
  ];

  // Minimal boardSegments summary for qa_audio_visual compatibility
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
  console.log(`[build_kinetic_script] Built ${args.style} (${width}x${height}, ${dur}s, ${cameraKeys.length} cam keys, ${whipFlashes.length} whip flashes) -> ${outPath}`);
}

main();
