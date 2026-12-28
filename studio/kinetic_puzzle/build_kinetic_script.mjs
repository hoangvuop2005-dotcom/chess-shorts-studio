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

function buildHyperNeonConfig(puzzle, events, anc, fps, refTrack, dur) {
  const fToT = (f) => Number((f / fps).toFixed(4));
  const missEv = events.find((e) => e.type === 'miss');
  const montageEv = events.find((e) => e.type === 'mistakeMontage');
  const windupEv = events.find((e) => e.type === 'giantWindup');
  const dropEv = events.find((e) => e.type === 'brilliantDrop');
  const mateEv = events.find((e) => e.type === 'move' && e.isCheckmate);
  const toppleEv = events.find((e) => e.type === 'kingTopple');
  const preludeMoves = events.filter((e) => e.type === 'move' && e.phase === 'prelude');
  const finishMoves = events.filter((e) => e.type === 'move' && (e.phase === 'finish' || e.phase === 'mate'));

  const dropT = dropEv?.t ?? anc.dropTime ?? (anc.dropFrame != null ? fToT(anc.dropFrame) : 10.67);
  const greenSlamT = anc.greenSlamFrame != null
    ? fToT(anc.greenSlamFrame)
    : (anc.greenSlamTime ?? finishMoves[1]?.t ?? dropT + 4.0);
  const mateMorphT = mateEv?.promoMorphTime ?? mateEv?.t ?? anc.mateTime ?? Math.max(0, dur - 2.0);
  const toppleT = toppleEv?.tStart ?? (mateMorphT + 0.25);

  const phases = {
    missTime: missEv?.t ?? 5.4,
    montageStart: montageEv?.tStart ?? 6.2,
    montageEnd: montageEv?.tEnd ?? 9.35,
    windupStart: windupEv?.tStart ?? 9.5,
    dropTime: dropT,
    greenSlamTime: greenSlamT,
    mateMorphTime: mateMorphT,
    toppleTime: toppleT,
  };

  const lightnings = [];
  const shatters = [];
  const slashes = [];
  const starbursts = [];
  const rgbSplits = [];
  const sparkBursts = [];
  let seedCtr = 101;
  const nextSeed = () => (seedCtr += 17);

  // Prelude landing sparks + promotion surge
  preludeMoves.forEach((mv) => {
    const landT = mv.t + (mv.tMoveDur || 0.16);
    const isPromo = Boolean(mv.promotion || mv.isPromotion);
    sparkBursts.push({
      t: Number(landT.toFixed(4)),
      dur: isPromo ? 0.44 : 0.28,
      sq: mv.to,
      count: isPromo ? 18 : 10,
      color: isPromo ? '#00F5FF' : '#63E6BE',
      seed: nextSeed(),
    });
    if (isPromo) {
      rgbSplits.push({ t: Number(landT.toFixed(4)), dur: 0.16, amp: 7, alpha: 0.18 });
    }
  });

  // Miss branch crimson arc + RGB split
  if (missEv) {
    const mLand = missEv.t + (missEv.tMoveDur || 0.15);
    if (missEv.kingInCheckSq) {
      lightnings.push({
        t: Number(mLand.toFixed(4)),
        dur: 0.42,
        fromSq: missEv.to,
        toSq: missEv.kingInCheckSq,
        color: '#FF2E54',
        width: 6,
        branches: 2,
        jitter: 40,
        seed: nextSeed(),
      });
    }
    sparkBursts.push({ t: Number(mLand.toFixed(4)), dur: 0.36, sq: missEv.to, count: 16, color: '#FF2E54', seed: nextSeed() });
    rgbSplits.push({ t: Number(mLand.toFixed(4)), dur: 0.18, amp: 8, alpha: 0.20 });
  }

  // Mistake montage RGB glitch pulses on every cut
  if (montageEv) {
    if (Array.isArray(montageEv.cutFrames) && montageEv.cutFrames.length > 0) {
      montageEv.cutFrames.forEach((cf) => {
        rgbSplits.push({ t: fToT(cf), dur: 0.09, amp: 7, alpha: 0.16 });
      });
    } else {
      const step = montageEv.cutDur || 0.17;
      for (let ct = montageEv.tStart; ct < montageEv.tEnd; ct += step) {
        rgbSplits.push({ t: Number(ct.toFixed(4)), dur: 0.09, amp: 7, alpha: 0.16 });
      }
    }
  }

  // MAIN DROP (Rh6+!!): 3 cyan bolts, glass shatter, starburst, RGB split, spark explosion
  if (dropEv) {
    lightnings.push({
      t: dropT, dur: 0.36, fromSq: dropEv.from, toSq: dropEv.to,
      color: '#00F5FF', width: 14, branches: 4, jitter: 58, seed: nextSeed(),
    });
    lightnings.push({
      t: dropT, dur: 0.42, fromSky: true, toSq: dropEv.to,
      color: '#00F5FF', width: 15, branches: 4, jitter: 68, seed: nextSeed(),
    });
    if (dropEv.kingInCheckSq) {
      lightnings.push({
        t: dropT, dur: 0.44, fromSq: dropEv.to, toSq: dropEv.kingInCheckSq,
        color: '#6BFFFF', width: 11, branches: 3, jitter: 40, seed: nextSeed(),
      });
    }
    shatters.push({
      t: dropT, dur: 0.56, sq: dropEv.to, rays: 20, rings: 4, shards: 32, color: '#00F5FF', seed: nextSeed(),
    });
    starbursts.push({
      t: dropT, dur: 0.44, sq: dropEv.to, maxR: 340, rays: 24,
      colorA: 'rgba(255,255,255,0.92)', colorB: 'rgba(0,245,255,0.58)', seed: nextSeed(),
    });
    rgbSplits.push({ t: dropT, dur: 0.24, amp: 14, alpha: 0.28 });
    sparkBursts.push({ t: dropT, dur: 0.56, sq: dropEv.to, count: 40, color: '#00F5FF', seed: nextSeed() });

    // Beat-locked drop re-strikes
    (dropEv.pulseBeats || []).forEach((bt) => {
      lightnings.push(dropEv.kingInCheckSq
        ? { t: bt, dur: 0.30, fromSq: dropEv.to, toSq: dropEv.kingInCheckSq, color: '#00F5FF', width: 11, branches: 3, jitter: 42, seed: nextSeed() }
        : { t: bt, dur: 0.30, fromSky: true, toSq: dropEv.to, color: '#00F5FF', width: 11, branches: 3, jitter: 50, seed: nextSeed() });
      rgbSplits.push({ t: bt, dur: 0.16, amp: 10, alpha: 0.24 });
      sparkBursts.push({ t: bt, dur: 0.38, sq: dropEv.to, count: 20, color: '#00F5FF', seed: nextSeed() });
    });
  }

  // First finish capture (e.g. gxh6) -> Katana slash
  const firstCap = finishMoves.find((m) => m.captured);
  if (firstCap) {
    const cT = firstCap.t + (firstCap.tMoveDur || 0.16) * 0.5;
    slashes.push({ t: Number(cT.toFixed(4)), dur: 0.32, sq: firstCap.to, color: '#00F5FF', angleDeg: -35, width: 22, lenScale: 2.30 });
    sparkBursts.push({ t: Number(cT.toFixed(4)), dur: 0.42, sq: firstCap.to, count: 26, color: '#00F5FF', seed: nextSeed() });
  }

  // Green slam (g6+)
  const greenEv = finishMoves[1] || finishMoves[0];
  if (greenEv) {
    lightnings.push(greenEv.kingInCheckSq
      ? { t: greenSlamT, dur: 0.40, fromSq: greenEv.to, toSq: greenEv.kingInCheckSq, color: '#2DFF64', width: 13, branches: 4, jitter: 46, seed: nextSeed() }
      : { t: greenSlamT, dur: 0.40, fromSky: true, toSq: greenEv.to, color: '#2DFF64', width: 13, branches: 4, jitter: 56, seed: nextSeed() });
    slashes.push({ t: greenSlamT, dur: 0.34, sq: greenEv.to, color: '#2DFF64', angleDeg: 32, width: 22, lenScale: 2.25 });
    starbursts.push({
      t: greenSlamT, dur: 0.42, sq: greenEv.to, maxR: 320, rays: 22,
      colorA: 'rgba(255,255,255,0.90)', colorB: 'rgba(45,255,100,0.56)', seed: nextSeed(),
    });
    rgbSplits.push({ t: greenSlamT, dur: 0.22, amp: 12, alpha: 0.26 });
    sparkBursts.push({ t: greenSlamT, dur: 0.48, sq: greenEv.to, count: 32, color: '#2DFF64', seed: nextSeed() });
  }

  // Checkmate morph supernova (g8=Q#)
  if (mateEv) {
    lightnings.push({
      t: mateMorphT, dur: 0.48, fromSky: true, toSq: mateEv.to,
      color: '#FFD700', width: 15, branches: 4, jitter: 64, seed: nextSeed(),
    });
    if (mateEv.kingInCheckSq) {
      lightnings.push({
        t: mateMorphT, dur: 0.50, fromSq: mateEv.to, toSq: mateEv.kingInCheckSq,
        color: '#FF2E54', width: 13, branches: 3, jitter: 42, seed: nextSeed(),
      });
    }
    starbursts.push({
      t: mateMorphT, dur: 0.55, sq: mateEv.to, maxR: 380, rays: 26,
      colorA: 'rgba(255,255,255,0.95)', colorB: 'rgba(255,215,0,0.62)', seed: nextSeed(),
    });
    slashes.push({ t: mateMorphT, dur: 0.36, sq: mateEv.to, color: '#FFD700', angleDeg: -42, width: 22, lenScale: 2.35 });
    rgbSplits.push({ t: mateMorphT, dur: 0.26, amp: 15, alpha: 0.28 });
    sparkBursts.push({ t: mateMorphT, dur: 0.62, sq: mateEv.to, count: 44, color: '#FFD700', seed: nextSeed() });
  }

  // King topple shatter
  if (toppleEv && toppleEv.kingSq) {
    shatters.push({
      t: toppleT, dur: 0.56, sq: toppleEv.kingSq, rays: 18, rings: 4, shards: 30, color: '#FF5A5A', seed: nextSeed(),
    });
    rgbSplits.push({ t: toppleT, dur: 0.20, amp: 11, alpha: 0.24 });
    sparkBursts.push({ t: toppleT, dur: 0.52, sq: toppleEv.kingSq, count: 30, color: '#FF2E54', seed: nextSeed() });
  }

  // Hero SAN Slams (exact algebraic casing preserved! Never uppercase SAN)
  const heroTitles = [];
  if (dropEv) {
    const firstFinT = finishMoves[0]?.t ?? (dropT + 3.0);
    const brSanRaw = dropEv.san || 'Rh6+';
    const brSan = brSanRaw.includes('!') ? brSanRaw : `${brSanRaw}!!`;
    heroTitles.push({
      tStart: dropT,
      tEnd: Number((firstFinT - 0.12).toFixed(4)),
      san: brSan,
      subtitle: 'BRILLIANT',
      color: '#00F5FF',
      color2: '#3A86FF',
      pulseBeats: dropEv.pulseBeats || [],
      seed: nextSeed(),
    });
  }
  if (greenEv) {
    const nextAfterGreen = finishMoves[2]?.t ?? (greenSlamT + 1.0);
    heroTitles.push({
      tStart: greenSlamT,
      tEnd: Number(Math.max(greenSlamT + 0.90, nextAfterGreen + 0.12).toFixed(4)),
      san: greenEv.san || 'g6+',
      subtitle: 'FORCED WIN',
      color: '#2DFF64',
      color2: '#00F5A0',
      pulseBeats: [greenSlamT],
      seed: nextSeed(),
    });
  }
  if (mateEv) {
    const hardCutT = anc.hardCutTime ?? (anc.hardCutFrame != null ? fToT(anc.hardCutFrame) : dur);
    heroTitles.push({
      tStart: mateMorphT,
      tEnd: Number(Math.max(mateMorphT + 0.70, hardCutT - 0.04).toFixed(4)),
      san: mateEv.san || 'g8=Q#',
      subtitle: 'CHECKMATE',
      color: '#FFD700',
      color2: '#FF2E54',
      pulseBeats: [mateMorphT, toppleT],
      seed: nextSeed(),
    });
  }

  // Momentum micro-SAN callouts on prelude & non-hero finish moves
  const microSans = [];
  preludeMoves.forEach((mv) => {
    microSans.push({
      t: Number((mv.t + (mv.tMoveDur || 0.2) * 0.55).toFixed(4)),
      dur: 0.72,
      sq: mv.to,
      san: mv.san,
      side: mv.badgeSide === 'right' ? 'left' : 'right',
      color: mv.classification === 'inaccuracy' ? '#FFD93D' : (mv.promotion || mv.isPromotion ? '#00F5FF' : '#63E6BE'),
    });
  });
  if (missEv) {
    microSans.push({
      t: Number((missEv.t + (missEv.tMoveDur || 0.15) * 0.6).toFixed(4)),
      dur: 0.68,
      sq: missEv.to,
      san: missEv.san,
      side: 'left',
      color: '#FF2E54',
    });
  }
  finishMoves.forEach((fm, idx) => {
    if (idx === 1 || fm.isCheckmate) return; // covered by Hero SAN slam
    microSans.push({
      t: Number((fm.t + (fm.tMoveDur || 0.2) * 0.45).toFixed(4)),
      dur: 0.62,
      sq: fm.to,
      san: fm.san,
      side: fm.badgeSide === 'right' ? 'left' : 'right',
      color: fm.mutedCheck ? '#FF9F43' : (fm.captured ? '#00F5FF' : '#2DFF64'),
    });
  });

  // Barrel Fisheye Impact Pulses (fast concentric-ring lens punch)
  const fisheyePulses = [];
  if (dropEv) {
    fisheyePulses.push({ t: dropT, dur: 0.26, sq: dropEv.to, strength: 0.13, radiusScale: 0.66, color: '#00F5FF' });
  }
  if (greenEv) {
    fisheyePulses.push({ t: greenSlamT, dur: 0.24, sq: greenEv.to, strength: 0.11, radiusScale: 0.62, color: '#2DFF64' });
  }
  if (mateEv) {
    fisheyePulses.push({ t: mateMorphT, dur: 0.26, sq: mateEv.to, strength: 0.14, radiusScale: 0.68, color: '#FFD700' });
  }
  if (toppleEv && toppleEv.kingSq) {
    fisheyePulses.push({ t: toppleT, dur: 0.24, sq: toppleEv.kingSq, strength: 0.11, radiusScale: 0.58, color: '#FF2E54' });
  }

  // Diagonal Volumetric Spotlight Cones
  const spotlights = [];
  if (dropEv) {
    spotlights.push({
      tStart: dropT,
      tEnd: Number((finishMoves[0]?.t ?? (dropT + 3.0)).toFixed(4)),
      sq: dropEv.to,
      fromX: 0.22,
      color: '#00F5FF',
      alpha: 0.22,
      widthScale: 1.55,
    });
  }
  if (mateEv) {
    const hardCutT = anc.hardCutTime ?? (anc.hardCutFrame != null ? fToT(anc.hardCutFrame) : dur);
    spotlights.push({
      tStart: mateMorphT,
      tEnd: hardCutT,
      sq: mateEv.kingInCheckSq || mateEv.to,
      fromX: 0.35,
      color: '#FFD700',
      alpha: 0.26,
      widthScale: 1.65,
    });
  }

  // Shape-Carry Match Cut Bridges (g6 red -> Mistake yellow strip -> d6-h6 cyan railgun)
  const bridges = [];
  if (missEv && montageEv) {
    bridges.push({
      tStart: Number(Math.max(0, montageEv.tStart - 0.10).toFixed(4)),
      tEnd: Number((montageEv.tStart + 0.24).toFixed(4)),
      fromSq: missEv.to,
      toSq: null, // Mistake horizontal bar
      colorA: '#FF2E54',
      colorB: '#F7F052',
    });
  }
  if (montageEv && windupEv && dropEv) {
    const corSqs = dropEv.corridorSquares || [dropEv.from, dropEv.to];
    bridges.push({
      tStart: Number(Math.max(0, montageEv.tEnd - 0.08).toFixed(4)),
      tEnd: Number((windupEv.tStart + 0.20).toFixed(4)),
      fromSq: null, // Mistake horizontal bar
      toSq: corSqs[0] || dropEv.from,
      toEndSq: corSqs[corSqs.length - 1] || dropEv.to,
      colorA: '#F7F052',
      colorB: '#00F5FF',
    });
  }

  return {
    phases, lightnings, shatters, slashes, starbursts, rgbSplits, sparkBursts,
    heroTitles, microSans, fisheyePulses, spotlights, bridges,
  };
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

  const isHyper = args.style === 'hyper_neon';
  // Exact badge delay frames measured from s0..s5 contact sheets
  const preludeBadgeDelays = [22, 16, 12, 12, 8]; // e3@f22, Ke6@f56, e2@f82, Kf7@f119, e1Q@f143
  const preludeMoveDurs = isHyper ? [8, 9, 9, 8, 9] : [4, 6, 6, 5, 6];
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

  // Sleek cyan top/bottom bars f320..f406, emerald f461..f554, Royal Gold f555..f584 (replica keeps original 2 bars)
  const accentBarSpans = isHyper
    ? [
      {
        tStart: dropT,
        tEnd: fToT(406),
        color: '#00F5FF',
        pulseBeats: [dropT, ...anc.dropPulseFrames.map(fToT)],
      },
      {
        tStart: fToT(anc.greenSlamFrame),
        tEnd: fToT(anc.promoMorphFrame - 1),
        color: '#2DFF64',
        pulseBeats: [fToT(anc.greenSlamFrame)],
      },
      {
        tStart: fToT(anc.promoMorphFrame),
        tEnd: fToT(584),
        color: '#FFD700',
        pulseBeats: [fToT(anc.promoMorphFrame), fToT(563)],
      },
    ]
    : [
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
      tMoveDur: fToT(
        isHyper
          ? (i === 0 ? 7 : isGreenSlam ? 9 : isMate ? 10 : i === 4 ? 7 : 8)
          : (i === 0 ? 5 : isGreenSlam ? 7 : isMate ? 8 : i === 4 ? 4 : 5)
      ),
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

  const previewTimes = isHyper
    ? [0.14, 1.50, 4.65, 5.60, 6.95, 10.15, 10.72, 11.45, 14.04, 15.46, 18.58, 18.92]
    : [0.0, 0.9, 2.0, 3.0, 4.9, 5.9, 7.2, 10.2, 10.67, 11.15, 14.2, 15.7, 19.0].slice(0, 12);
  const hardCutT = fToT(anc.hardCutFrame);
  const hyperNeon = isHyper ? buildHyperNeonConfig(puzzle, events, anc, fps, refTrack, dur) : null;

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
    hyperNeon,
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

  const isHyper = args.style === 'hyper_neon';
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
      type: 'move', phase: 'prelude', t, tMoveDur: isHyper ? 0.30 : 0.20, tBadgeEnd: tEnd - 0.02,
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
    type: 'miss', phase: 'miss', t: anc.missTime, tMoveDur: isHyper ? 0.26 : 0.20, tEnd: anc.rewindStart,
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
  accentBarSpans.push({ tStart: dropT, tEnd: firstFinT - 0.15, color: isHyper ? '#00F5FF' : '#149c97', pulseBeats: [dropT, ...(anc.dropPulseBeats || [])] });
  whipFlashes.push({ t: dropT, dur: 0.22, color: isHyper ? '#00F5FF' : '#149c97', strength: 1.0, whiteOut: true });
  cameraKeys.push({ t: dropT, zoom: 1.38, fx: brShiftX, fy: brShiftY, tiltDeg: 6.6, ease: 'snap' });
  (anc.dropPulseBeats || []).forEach((bt, idx) => {
    const tilt = idx % 2 === 0 ? -7.1 : 6.9;
    whipFlashes.push({ t: bt, dur: 0.20, color: isHyper ? '#00F5FF' : '#149c97', strength: 0.95, whiteOut: true });
    cameraKeys.push({ t: bt, zoom: 1.36 + idx * 0.05, fx: brShiftX, fy: brShiftY, tiltDeg: tilt, ease: 'snap' });
  });

  const greenStart = anc.greenSlamTime || anc.finishTimes[1] || dropT + 4.0;
  const mateMorphAuto = anc.promoMorphTime || (anc.finishTimes[anc.finishTimes.length - 1] + 0.6);
  if (isHyper) {
    accentBarSpans.push({ tStart: greenStart, tEnd: Math.max(greenStart + 0.2, mateMorphAuto - 0.03), color: '#2DFF64', pulseBeats: [greenStart] });
    accentBarSpans.push({ tStart: mateMorphAuto, tEnd: dur - 0.35, color: '#FFD700', pulseBeats: [mateMorphAuto, mateMorphAuto + 0.22] });
  } else {
    accentBarSpans.push({ tStart: greenStart, tEnd: dur - 0.35, color: '#30d536', pulseBeats: [greenStart, anc.promoMorphTime].filter(Boolean) });
  }
  puzzle.finishMoves.forEach((fm, i) => {
    const ft = anc.finishTimes[i];
    const nextT = i + 1 < puzzle.finishMoves.length ? anc.finishTimes[i + 1] : (anc.hardCutTime || dur);
    const fPt = sqToBoardXY(fm.to, flipped);
    const isMate = fm.isCheckmate;
    events.push({
      type: 'move', phase: isMate ? 'mate' : 'finish', t: ft, tMoveDur: isHyper ? 0.30 : 0.22, tBadgeEnd: nextT,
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
      whipFlashes.push({ t: morphT, dur: 0.22, color: isHyper ? '#FFD700' : '#30d536', strength: 1.0, whiteOut: true });
      cameraKeys.push({ t: morphT + 0.2, zoom: 1.43, fx: flipped ? 2.46 : 5.54, fy: flipped ? 5.54 : 2.46, tiltDeg: 0.0, ease: 'cubicOut' });
      cameraKeys.push({ t: (anc.hardCutTime || dur) - 0.1, zoom: 0.98, fx: flipped ? 3.0 : 5.0, fy: flipped ? 5.0 : 3.0, tiltDeg: 14.9, ease: 'cubicInOut' });
      events.push({ type: 'kingTopple', tStart: morphT + 0.22, tEnd: dur, kingSq: fm.kingInCheckSq, kingColor: fm.color === 'w' ? 'b' : 'w' });
    }
  });

  cameraKeys.sort((a, b) => a.t - b.t);
  events.sort((a, b) => (a.t ?? a.tStart ?? 0) - (b.t ?? b.tStart ?? 0));
  const hyperNeon = isHyper ? buildHyperNeonConfig(puzzle, events, anc, 30, null, dur) : null;
  return {
    meta: {
      template: 'kinetic_puzzle_edit.html', mode: 'kinetic_puzzle', style: args.style,
      aspect: args.aspect, pieceSet, width, height, fps: 30, duration: dur,
      fullBleedBoard: true, flipped, watermark: args.watermark, title: puzzle.title,
      puzzleId: puzzle.id, family: puzzle.family, verifiedBy: puzzle.verifiedBy,
    },
    music: { bpm: beats.bpm, track: beats.track, dropTime: dropT },
    puzzle, anchors: anc, cameraKeys, events, shakes, whipFlashes, accentBarSpans, hyperNeon,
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
