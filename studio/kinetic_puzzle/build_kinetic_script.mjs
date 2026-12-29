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
import { Chess } from 'chess.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');
const FILES = 'abcdefgh';

function formatEvalShort(sc) {
  if (!sc || sc.moverType == null || sc.moverVal == null) return null;
  if (sc.moverType === 'mate') {
    const v = Number(sc.moverVal);
    return `${v >= 0 ? '+' : '-'}M${Math.abs(v)}`;
  }
  const pawns = Number(sc.moverVal) / 100;
  return `${pawns >= 0 ? '+' : ''}${pawns.toFixed(1)}`;
}

function resolveRefutationSteps(miss) {
  if (!miss) return [];
  if (Array.isArray(miss.refutationLine) && miss.refutationLine.length > 0) {
    return miss.refutationLine.map((m) => ({
      san: m.san,
      from: m.from,
      to: m.to,
      piece: m.piece,
      color: m.color,
      captured: m.captured || null,
      promotion: m.promotion || null,
      inCheck: Boolean(m.inCheck),
      kingInCheckSq: m.kingInCheckSq || null,
    }));
  }
  if (miss.refutationSan && miss.fenAfter) {
    try {
      const ch = new Chess(miss.fenAfter);
      const m = ch.move(miss.refutationSan);
      if (m) {
        let kingInCheckSq = null;
        if (ch.inCheck()) {
          const turn = ch.turn();
          const board = ch.board();
          for (let r = 0; r < 8; r++) {
            for (let f = 0; f < 8; f++) {
              const sq = board[r][f];
              if (sq && sq.type === 'k' && sq.color === turn) kingInCheckSq = sq.square;
            }
          }
        }
        return [{
          san: m.san,
          from: m.from,
          to: m.to,
          piece: m.piece,
          color: m.color,
          captured: m.captured || null,
          promotion: m.promotion || null,
          inCheck: ch.inCheck(),
          kingInCheckSq,
        }];
      }
    } catch {}
  }
  return [];
}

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

function calcSmoothMoveDur(from, to, maxGap = 1.2) {
  const a = sqToCoords(from);
  const b = sqToCoords(to);
  const dist = Math.hypot(b.f - a.f, b.r - a.r);
  // Silky unhurried V8 glide: 0.58s (1 sq) -> 0.84s (long Queen/Rook slide)
  const raw = clamp(0.54 + dist * 0.052, 0.58, 0.84);
  const cap = maxGap > 0.42 ? Math.max(0.42, maxGap * 0.74) : Math.max(0.30, maxGap * 0.86);
  return Number(Math.min(raw, cap).toFixed(4));
}

function clampFullBleedFocus(fx, fy, zoom, tiltDeg = 0, extraPad = 0) {
  const rad = Math.abs(tiltDeg) * Math.PI / 180;
  const effHalf = (4.0 / Math.max(1.0, zoom)) * (Math.cos(rad) + Math.sin(rad) * 0.45);
  const pad = clamp(effHalf + extraPad, 1.5, 4.0);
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
  const fToT = (f) => Number((Math.floor((f / fps) * 10000 + 1e-9) / 10000).toFixed(4));
  const missEv = events.find((e) => e.type === 'miss');
  const montageEv = events.find((e) => e.type === 'mistakeMontage');
  const windupEv = events.find((e) => e.type === 'giantWindup');
  const dropEv = events.find((e) => e.type === 'brilliantDrop');
  const mateEv = events.find((e) => e.type === 'move' && e.isCheckmate);
  const toppleEv = events.find((e) => e.type === 'kingTopple');
  const preludeMoves = events.filter((e) => e.type === 'move' && e.phase === 'prelude');
  const finishMoves = events.filter((e) => e.type === 'move' && (e.phase === 'finish' || e.phase === 'mate'));

  const dropT = dropEv?.t ?? anc.dropTime ?? (anc.dropFrame != null ? fToT(anc.dropFrame) : 10.6666);
  const greenSlamT = anc.greenSlamFrame != null
    ? fToT(anc.greenSlamFrame)
    : (anc.greenSlamTime ?? (finishMoves.length <= 2 ? 9999 : (finishMoves[1]?.t ?? dropT + 4.0)));
  const mateMorphT = mateEv?.promoMorphTime
    ?? (mateEv ? Number((mateEv.t + (mateEv.tMoveDur || 0)).toFixed(4)) : (anc.mateTime ?? Math.max(0, dur - 2.0)));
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
  const beatJolts = [];
  const pulseFisheyes = [];
  const promotions = [];
  const anamorphicFlares = [];
  const speedLineWindows = [];
  let endKingBadges = null;
  let seedCtr = 101;
  const nextSeed = () => (seedCtr += 17);

  const findPieceSqInFen = (fen, targetChar) => {
    if (!fen) return null;
    const rows = fen.split(' ')[0].split('/');
    for (let rIdx = 0; rIdx < 8; rIdx++) {
      let f = 0;
      for (const ch of rows[rIdx]) {
        if (ch >= '1' && ch <= '8') f += parseInt(ch, 10);
        else {
          if (ch === targetChar) return `${FILES[f]}${8 - rIdx}`;
          f++;
        }
      }
    }
    return null;
  };

  // Prelude promotion (e1=Q): crisp emerald-gold ascension sparks right at landing beat when impactOnBeat
  preludeMoves.forEach((mv) => {
    const isPromo = Boolean(mv.promotion || mv.isPromotion);
    if (isPromo) {
      const promoT = mv.impactOnBeat
        ? Number((mv.t + (mv.tMoveDur || 0.5714)).toFixed(4))
        : Number((mv.t + (mv.tMoveDur || 0.30) * 0.44).toFixed(4));
      sparkBursts.push({
        t: promoT,
        dur: 0.38,
        sq: mv.to,
        count: 20,
        color: '#4DFF88',
        seed: nextSeed(),
      });
      sparkBursts.push({
        t: promoT,
        dur: 0.42,
        sq: mv.to,
        count: 14,
        color: '#FFD700',
        seed: nextSeed(),
      });
      rgbSplits.push({ t: promoT, dur: 0.16, amp: 8, alpha: 0.22 });
      promotions.push({
        kind: 'instant',
        sq: mv.to,
        color: '#4DFF88',
        accent: '#FFD700',
        tStart: promoT,
        tEnd: Number((promoT + 0.36).toFixed(4)),
      });
    }
  });

  // Miss branch crimson arc + RGB split (synced to exact slow-glide arrival on Kick/Snare beat)
  if (missEv) {
    const mLand = missEv.impactOnBeat
      ? (missEv.t + (missEv.tMoveDur || 0.5714))
      : (missEv.t + (missEv.tMoveDur || 0.5714) * 0.98);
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

  // Windup inward radial speed-lines
  if (windupEv) {
    speedLineWindows.push({
      tStart: windupEv.tStart,
      tEnd: dropT,
      mode: 'inward',
      color: '#00F5FF',
      intensity: 0.72,
    });
  }

  // MAIN DROP (Rh6+!!): crisp restrained cyan bolts, sleek small shatter & subtle starburst so Rook stays razor-sharp
  if (dropEv) {
    beatJolts.push({ f: Math.round(dropT * fps), durF: 5, intensity: 0.96, color: '#00F5FF', dirSign: 1 });
    anamorphicFlares.push({ t: dropT, dur: 0.20, sq: dropEv.to, color: '#00F5FF', strength: 0.72 });
    speedLineWindows.push({ tStart: dropT, tEnd: Number((dropT + 0.24).toFixed(4)), mode: 'outward', color: '#00F5FF', intensity: 0.85 });
    lightnings.push({
      t: dropT, dur: 0.24, fromSq: dropEv.from, toSq: dropEv.to,
      color: '#00F5FF', width: 8, branches: 2, jitter: 42, seed: nextSeed(),
    });
    if (dropEv.kingInCheckSq) {
      lightnings.push({
        t: dropT, dur: 0.24, fromSq: dropEv.to, toSq: dropEv.kingInCheckSq,
        color: '#6BFFFF', width: 8, branches: 2, jitter: 30, seed: nextSeed(),
      });
    }
    shatters.push({
      t: dropT, dur: 0.24, sq: dropEv.to, rays: 10, rings: 2, shards: 12, color: '#00F5FF', seed: nextSeed(),
    });
    starbursts.push({
      t: dropT, dur: 0.18, sq: dropEv.to, maxR: 185, rays: 12, alpha: 0.26,
      colorA: 'rgba(255,255,255,0.72)', colorB: 'rgba(0,245,255,0.40)', seed: nextSeed(),
    });
    rgbSplits.push({ t: dropT, dur: 0.16, amp: 14, alpha: 0.22 });
    sparkBursts.push({ t: dropT, dur: 0.34, sq: dropEv.to, count: 18, color: '#00F5FF', seed: nextSeed() });

    // Beat-locked drop re-strikes (mild crisp pulses, zero Rook obscuring!)
    (dropEv.pulseBeats || []).forEach((bt, idx) => {
      beatJolts.push({
        f: Math.round(bt * fps),
        durF: 5,
        intensity: idx === 3 ? 0.90 : 0.86,
        color: '#00F5FF',
        dirSign: idx % 2 === 0 ? -1 : 1,
      });
      anamorphicFlares.push({ t: bt, dur: 0.18, sq: dropEv.to, color: '#00F5FF', strength: 0.62 });
      pulseFisheyes.push({ t: bt, dur: 0.16, sq: dropEv.to, strength: 0.06, radiusScale: 0.56, color: '#00F5FF' });
      lightnings.push(dropEv.kingInCheckSq
        ? { t: bt, dur: 0.18, fromSq: dropEv.to, toSq: dropEv.kingInCheckSq, color: '#00F5FF', width: 7, branches: 2, jitter: 28, seed: nextSeed() }
        : { t: bt, dur: 0.18, fromSky: true, toSq: dropEv.to, color: '#00F5FF', width: 7, branches: 2, jitter: 34, seed: nextSeed() });
      rgbSplits.push({ t: bt, dur: 0.14, amp: 12, alpha: 0.20 });
      sparkBursts.push({ t: bt, dur: 0.26, sq: dropEv.to, count: 12, color: '#00F5FF', seed: nextSeed() });
    });
  }

  // First finish capture (e.g. gxh6) -> tighter Katana slash centered on capture arrival
  const firstCap = finishMoves.find((m) => m.captured);
  if (firstCap) {
    const cT = firstCap.impactOnBeat
      ? (firstCap.t + (firstCap.tMoveDur || 0.5714))
      : (firstCap.t + (firstCap.tMoveDur ? firstCap.tMoveDur * 0.85 : fToT(4)));
    slashes.push({ t: Number(cT.toFixed(4)), dur: 0.22, sq: firstCap.to, color: '#00F5FF', angleDeg: -35, width: 12, lenScale: 1.15 });
    sparkBursts.push({ t: Number(cT.toFixed(4)), dur: 0.30, sq: firstCap.to, count: 14, color: '#00F5FF', seed: nextSeed() });
  }

  // Green slam (g6+) — skip on short <= 2-move finishes where mate arrives immediately
  const greenEv = (finishMoves.length > 2 && greenSlamT < mateMorphT - 0.15)
    ? (finishMoves[1] || finishMoves[0])
    : null;
  if (greenEv) {
    speedLineWindows.push({ tStart: Number((greenSlamT - 0.50).toFixed(4)), tEnd: greenSlamT, mode: 'inward', color: '#2DFF64', intensity: 0.55 });
    speedLineWindows.push({ tStart: greenSlamT, tEnd: Number((greenSlamT + 0.24).toFixed(4)), mode: 'outward', color: '#2DFF64', intensity: 0.80 });
    anamorphicFlares.push({ t: greenSlamT, dur: 0.20, sq: greenEv.to, color: '#2DFF64', strength: 0.72 });
    beatJolts.push({ f: Math.round(greenSlamT * fps), durF: 5, intensity: 0.94, color: '#2DFF64', dirSign: -1 });
    lightnings.push(greenEv.kingInCheckSq
      ? { t: greenSlamT, dur: 0.24, fromSq: greenEv.to, toSq: greenEv.kingInCheckSq, color: '#2DFF64', width: 8, branches: 2, jitter: 32, seed: nextSeed() }
      : { t: greenSlamT, dur: 0.24, fromSky: true, toSq: greenEv.to, color: '#2DFF64', width: 8, branches: 2, jitter: 38, seed: nextSeed() });
    slashes.push({ t: greenSlamT, dur: 0.22, sq: greenEv.to, color: '#2DFF64', angleDeg: 32, width: 12, lenScale: 1.45 });
    starbursts.push({
      t: greenSlamT, dur: 0.18, sq: greenEv.to, maxR: 185, rays: 12, alpha: 0.24,
      colorA: 'rgba(255,255,255,0.70)', colorB: 'rgba(45,255,100,0.36)', seed: nextSeed(),
    });
    rgbSplits.push({ t: greenSlamT, dur: 0.16, amp: 14, alpha: 0.22 });
    sparkBursts.push({ t: greenSlamT, dur: 0.34, sq: greenEv.to, count: 16, color: '#2DFF64', seed: nextSeed() });
  }

  // Checkmate morph supernova (g8=Q#) + clean Royal Gold promotion ascension
  if (mateEv) {
    if (mateEv.isPromotion) {
      promotions.push({
        kind: 'charged',
        sq: mateEv.to,
        color: '#FFD700',
        accent: '#4DFF88',
        tChargeStart: mateEv.impactOnBeat
          ? Number((mateEv.t + (mateEv.tMoveDur || 0.5029)).toFixed(4))
          : Number((mateEv.t + fToT(10)).toFixed(4)),
        tMorph: mateMorphT,
        tEnd: Number((mateMorphT + 0.45).toFixed(4)),
      });
    }
    speedLineWindows.push({ tStart: mateMorphT, tEnd: Number((mateMorphT + 0.26).toFixed(4)), mode: 'outward', color: '#FFD700', intensity: 0.85 });
    anamorphicFlares.push({ t: mateMorphT, dur: 0.22, sq: mateEv.to, color: '#FFD700', strength: 0.78 });
    beatJolts.push({ f: Math.round(mateMorphT * fps), durF: 5, intensity: 0.96, color: '#FFD700', dirSign: 1 });
    lightnings.push({
      t: mateMorphT, dur: 0.26, fromSky: true, toSq: mateEv.to,
      color: '#FFD700', width: 9, branches: 2, jitter: 42, seed: nextSeed(),
    });
    if (mateEv.kingInCheckSq) {
      lightnings.push({
        t: mateMorphT, dur: 0.26, fromSq: mateEv.to, toSq: mateEv.kingInCheckSq,
        color: '#FF2E54', width: 8, branches: 2, jitter: 30, seed: nextSeed(),
      });
    }
    starbursts.push({
      t: mateMorphT, dur: 0.18, sq: mateEv.to, maxR: 200, rays: 12, alpha: 0.26,
      colorA: 'rgba(255,255,255,0.74)', colorB: 'rgba(255,215,0,0.40)', seed: nextSeed(),
    });
    slashes.push({ t: mateMorphT, dur: 0.22, sq: mateEv.to, color: '#FFD700', angleDeg: -42, width: 12, lenScale: 1.55 });
    rgbSplits.push({ t: mateMorphT, dur: 0.16, amp: 14, alpha: 0.22 });
    sparkBursts.push({ t: mateMorphT, dur: 0.38, sq: mateEv.to, count: 20, color: '#FFD700', seed: nextSeed() });

    const winnerKingChar = mateEv.color === 'w' ? 'K' : 'k';
    const winnerSq = findPieceSqInFen(mateEv.fenAfter, winnerKingChar);
    if (winnerSq && mateEv.kingInCheckSq) {
      const loserFile = FILES.indexOf((mateEv.kingInCheckSq || 'h7')[0]);
      const loserOnRightEdge = puzzle.perspective === 'b' ? (loserFile === 0) : (loserFile === 7);
      endKingBadges = {
        tStart: Number((toppleT + 0.17).toFixed(4)),
        winnerSq,
        winnerSide: 'left',
        loserSq: mateEv.kingInCheckSq,
        loserSide: loserOnRightEdge ? 'left' : 'right',
        loserCls: mateEv.color === 'w' ? 'checkmate_black' : 'checkmate_white',
      };
    }
  }

  // King topple shatter (noBlur/noFlash keeps promoted Queen razor-sharp at f563..f565!)
  if (toppleEv && toppleEv.kingSq) {
    beatJolts.push({ f: Math.round(toppleT * fps), durF: 4, intensity: 0.36, color: '#FF2E54', dirSign: -1, noBlur: true, noFlash: true });
    shatters.push({
      t: toppleT, dur: 0.30, sq: toppleEv.kingSq, rays: 10, rings: 2, shards: 14, color: '#FF5A5A', seed: nextSeed(),
    });
    sparkBursts.push({ t: toppleT, dur: 0.36, sq: toppleEv.kingSq, count: 18, color: '#FF2E54', seed: nextSeed() });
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
    const matePulses = [mateMorphT, toppleT];
    if (finishMoves.length === 2 && mateMorphT < 18.0 && hardCutT > 18.8) {
      matePulses.push(18.6488);
    }
    heroTitles.push({
      tStart: mateMorphT,
      tEnd: Number(Math.max(mateMorphT + 0.70, hardCutT - 0.04).toFixed(4)),
      san: mateEv.san || 'g8=Q#',
      subtitle: 'CHECKMATE',
      color: '#FFD700',
      color2: '#FF2E54',
      pulseBeats: matePulses,
      seed: nextSeed(),
    });
  }

  // Decluttered in Hyper-Neon V3: zero frantic popping micro-SAN pills on Prelude/Finish moves
  const microSans = [];

  // Barrel Fisheye Impact Pulses (fast concentric-ring lens punch)
  const fisheyePulses = [...pulseFisheyes];
  if (dropEv) {
    fisheyePulses.push({ t: dropT, dur: 0.26, sq: dropEv.to, strength: 0.18, radiusScale: 0.66, color: '#00F5FF' });
  }
  if (greenEv) {
    fisheyePulses.push({ t: greenSlamT, dur: 0.24, sq: greenEv.to, strength: 0.16, radiusScale: 0.62, color: '#2DFF64' });
  }
  if (mateEv) {
    fisheyePulses.push({ t: mateMorphT, dur: 0.26, sq: mateEv.to, strength: 0.18, radiusScale: 0.68, color: '#FFD700' });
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
      alpha: 0.14,
      widthScale: 1.45,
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
      alpha: 0.15,
      widthScale: 1.55,
    });
  }

  // Disabled in Hyper-Neon V4 (eliminates orange Mistake box and green rewind box)
  const bridges = [];

  // Hyper-Neon V7: Blunder/Miss Impact + Stockfish Ghost Refutation + Chrono Time-Rewind
  const rewindEv = events.find((e) => e.type === 'rewind');
  const evalBeforeLabel = formatEvalShort(puzzle.missMove?.evalBeforeMover)
    || (puzzle.brilliantMove?.mateIn ? `+M${puzzle.brilliantMove.mateIn}` : '+M4');
  const evalAfterLabel = formatEvalShort(puzzle.missMove?.evalAfterMover) || '-10.0';

  let missImpact = null;
  if (missEv) {
    const tLand = Number((
      missEv.impactOnBeat
        ? (missEv.t + (missEv.tMoveDur || 0.5714))
        : (missEv.t + (missEv.tMoveDur || 0.5714) * 0.98)
    ).toFixed(4));
    const tEnd = Number((rewindEv ? rewindEv.tEnd : missEv.tEnd).toFixed(4));
    missImpact = {
      sq: missEv.to,
      from: missEv.from,
      tLand,
      tEnd,
      shakeDur: 0.36,
      crackDur: 0.95,
      slashDur: 0.34,
      evalBeforeLabel,
      evalAfterLabel,
      color: '#FF2E54',
      seed: nextSeed(),
    };
  }

  let ghostRefutation = null;
  const rawRefSteps = resolveRefutationSteps(puzzle.missMove);
  if (missEv && rawRefSteps.length >= 1) {
    // V12: launch Ghost Refutation immediately as "Mistake" appears (+0.06s), gliding smoothly for 1 full beat!
    const gStart = montageEv
      ? Number((montageEv.tStart + 0.08).toFixed(4))
      : Number(((missImpact?.tLand ?? (missEv.t + 0.5714)) + 0.24).toFixed(4));
    const gEnd = refTrack
      ? (rewindEv ? rewindEv.tStart : fToT(272))
      : (rewindEv ? Number((rewindEv.tStart - 0.14).toFixed(4)) : (anc.refutationEnd ?? Number((gStart + 2.75).toFixed(4))));
    const step0 = rawRefSteps[0];
    const ghostDur = anc.beatDur
      ? clamp(anc.beatDur, 0.44, 0.50)
      : clamp(calcSmoothMoveDur(step0.from, step0.to, Math.max(0.95, gEnd - gStart)), 0.50, 0.64);
    const steps = [{
      ...step0,
      tStart: gStart,
      tMoveDur: Number(ghostDur.toFixed(4)),
      tEnd: gEnd,
      label: `${step0.san}!  ${evalAfterLabel}`,
    }];
    const checkSqBroken = (missEv.kingInCheckSq && step0.from === missEv.kingInCheckSq)
      ? missEv.kingInCheckSq
      : null;
    if (checkSqBroken) {
      shatters.push({
        t: Number((gStart + 0.06).toFixed(4)),
        dur: 0.28,
        sq: checkSqBroken,
        rays: 8,
        rings: 2,
        shards: 10,
        color: '#FF2E54',
        seed: nextSeed(),
      });
    }
    ghostRefutation = {
      tStart: gStart,
      tEnd: gEnd,
      missSq: missEv.to,
      missFrom: missEv.from,
      checkSqBroken,
      evalBeforeLabel,
      evalAfterLabel,
      steps,
    };
  }

  let timeRewind = null;
  if (rewindEv) {
    timeRewind = {
      tStart: rewindEv.tStart,
      tEnd: rewindEv.tEnd,
      missFrom: rewindEv.to,
      missTo: rewindEv.from,
      missPiece: rewindEv.piece,
      missColor: rewindEv.color,
      ghostSteps: ghostRefutation?.steps || [],
      centerSq: missEv?.to || rewindEv.from,
      seed: nextSeed(),
    };
    rgbSplits.push({
      t: rewindEv.tStart,
      dur: Number(Math.max(0.18, rewindEv.tEnd - rewindEv.tStart).toFixed(4)),
      amp: 14,
      alpha: 0.28,
    });
  }

  return {
    phases, lightnings, shatters, slashes, starbursts, rgbSplits, sparkBursts,
    heroTitles, microSans, fisheyePulses, spotlights, bridges, beatJolts,
    promotions, endKingBadges, anamorphicFlares, speedLineWindows,
    missImpact, ghostRefutation, timeRewind,
  };
}

function buildRefSyncedScript(args, puzzle, beats, refTrack) {
  const fps = refTrack.fps || 30;
  const isHyper = args.style === 'hyper_neon';
  const baseNumFrames = refTrack.numFrames || 601;
  const numFrames = (isHyper && beats?.duration && beats.duration > baseNumFrames / fps + 0.05)
    ? Math.round(beats.duration * fps)
    : baseNumFrames;
  const dur = Number((numFrames / fps).toFixed(4));
  const anc = refTrack.anchors;
  const hardCutFrameEff = (isHyper && numFrames > baseNumFrames)
    ? Math.round((beats?.anchors?.hardCutTime ?? (dur - 0.3667)) * fps)
    : anc.hardCutFrame;
  const flipped = puzzle.perspective === 'b';
  const width = 1080;
  const height = args.aspect === '9:16' ? 1920 : 1080;
  const pieceSet = args.pieceSet || 'neo_png';
  const pal = refTrack.palette || {};
  const fToTRep = (f) => Number((f / fps).toFixed(4));
  const fToTFloor = (f) => Number((Math.floor((f / fps) * 10000 + 1e-9) / 10000).toFixed(4));
  const fToT = isHyper ? fToTFloor : fToTRep;

  const events = [];
  const beatAlignedCues = [];

  // Exact badge delay frames measured from s0..s5 contact sheets
  const preludeBadgeDelays = isHyper ? [16, 8, 5, 5, 5] : [22, 16, 12, 12, 8];
  const preludeMoveDurs = isHyper ? [18, 16, 16, 16, 14] : [4, 6, 6, 5, 6];
  const preludeFrames = isHyper ? [0, 40, 71, 105, 133] : [0, 40, 70, 107, 135];
  const preludeBadgeFadeOutF = [43, 72, 105, 134, 164];
  const preludeBadgeEndF = [53, 82, 115, 144, 174];

  puzzle.preludeMoves.forEach((mv, i) => {
    const fStart = preludeFrames[i];
    const fEnd = i + 1 < preludeFrames.length ? preludeFrames[i + 1] : anc.missFrame;
    const t = fToT(fStart);
    events.push({
      type: 'move',
      phase: 'prelude',
      t,
      tMoveDur: fToT(preludeMoveDurs[i]),
      tBadgeEnd: isHyper ? fToT(preludeBadgeEndF[i]) : fToT(fEnd - 1),
      badgeSide: 'right',
      badgeDelaySec: fToT(preludeBadgeDelays[i]),
      ...(isHyper ? {
        badgeRevealSec: 0.54,
        badgeFadeOutAt: fToT(preludeBadgeFadeOutF[i]),
        badgeFadeOutSec: 0.30,
      } : {}),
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

  // Tempting Miss branch (g6+ at f163 in hyper_neon: silky 16f glide -> Mistake at f185 -> Ghost Kh6! launches immediately with Mistake!)
  const miss = puzzle.missMove;
  const missT = fToT(anc.missFrame);
  events.push({
    type: 'miss',
    phase: 'miss',
    t: isHyper ? fToT(163) : missT,
    tMoveDur: fToT(isHyper ? 16 : 4),
    tEnd: fToT(isHyper ? 272 : anc.rewindStartFrame),
    badgeSide: 'right',
    badgeDelaySec: fToT(isHyper ? 8 : 14),
    ...(isHyper ? {
      badgeRevealSec: 0.54,
      badgeFadeOutAt: fToT(215),
      badgeFadeOutSec: 0.34,
    } : {}),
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

  // Editorial newsprint DoF "Mistake" cut montage (appears at f185 -> Ghost Refutation starts immediately with Mistake!)
  events.push({
    type: 'mistakeMontage',
    tStart: isHyper ? fToT(185) : fToT(anc.montageStartFrame),
    tEnd: isHyper ? fToT(262) : fToT(anc.montageEndFrame),
    keyword: puzzle.keyword || 'Mistake',
    cutFrames: isHyper ? null : (refTrack.mistakeCutFrames || []),
    cutDur: isHyper ? 0.0714 : 0.17,
    ...(isHyper ? { fadeInSec: 0.07, fadeOutSec: 0.09 } : {}),
  });

  // Rewind g6 -> g5 (silky 13f f272..f285 in hyper_neon, f282..f286 in replica)
  events.push({
    type: 'rewind',
    tStart: fToT(isHyper ? 272 : anc.rewindStartFrame),
    tEnd: fToT(isHyper ? 285 : anc.rewindEndFrame),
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

  // Main drop: Rh6+!! (f320) + 4 alternating-tilt beat pulses (f338, f355, f373, f390 in hyper_neon)
  const dropT = fToT(anc.dropFrame);
  const dropPulseFrames = isHyper ? [338, 355, 373, 390] : anc.dropPulseFrames;
  const greenSlamFrame = isHyper ? 460 : anc.greenSlamFrame;
  const firstFinT = fToT(417);
  events.push({
    type: 'brilliantDrop',
    t: dropT,
    tEnd: firstFinT - 0.01,
    badgeSide: flipped ? 'right' : 'left',
    badgeDelaySec: isHyper ? fToT(3) : 0,
    ...(isHyper ? {
      tBadgeEnd: fToT(420),
      badgeRevealSec: 0.42,
      badgeFadeOutAt: fToT(414),
      badgeFadeOutSec: 0.18,
    } : {}),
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
    pulseBeats: dropPulseFrames.map(fToT),
  });
  beatAlignedCues.push({ t: dropT, label: `brilliant_${br.san}` });
  dropPulseFrames.forEach((pf, idx) => beatAlignedCues.push({ t: fToT(pf), label: `brilliant_pulse_${idx + 1}` }));

  // Sleek cyan top/bottom bars f320..f406, emerald f460..f554, Royal Gold f555..f584 (replica keeps original 2 bars)
  const accentBarSpans = isHyper
    ? [
      {
        tStart: dropT,
        tEnd: fToT(406),
        color: '#00F5FF',
        pulseBeats: [dropT, ...dropPulseFrames.map(fToT)],
      },
      {
        tStart: fToT(greenSlamFrame),
        tEnd: fToT(anc.promoMorphFrame - 1),
        color: '#2DFF64',
        pulseBeats: [fToT(greenSlamFrame)],
      },
      {
        tStart: fToT(anc.promoMorphFrame),
        tEnd: fToT(numFrames > baseNumFrames ? (hardCutFrameEff - 4) : 584),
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

  // Finish sequence exact frames: REF-aligned in hyper_neon ([415 gxh6, 430 g6+, 480 Kh8, 498 g7+, 517 Kh7, 535 g8=Q#])
  const r3FinishFrames = isHyper ? [415, 430, 480, 498, 517, 535] : [417, 431, 483, 505, 526, 538];
  const finBadgeDelays = [5, 8, 4, 6, 4, 8];
  const hyperFinMoveDurs = [13, 12, 14, 14, 12, 16];
  const hyperFinBadgeSides = ['left', 'left', 'left', 'left', 'right', 'right'];
  const hyperFinBadgeDelays = [1, 21, 4, 3, 4, 4];
  const hyperFinRevealSecs = [0.34, 0.56, 0.32, 0.46, 0.43, 0.42];
  const hyperFinFadeOutF = [437, 483, 501, 530, 538, null];
  const hyperFinFadeOutSecs = [0.50, 0.43, 0.27, 0.30, 0.23, 0.0];
  const hyperFinBadgeEndF = [453, 497, 510, 540, 546, hardCutFrameEff];

  puzzle.finishMoves.forEach((fm, i) => {
    const fStart = r3FinishFrames[i];
    const ft = fToT(fStart);
    const nextF = i + 1 < r3FinishFrames.length ? r3FinishFrames[i + 1] : hardCutFrameEff;
    const isGreenSlam = i === 1; // g6+
    const isMutedCheck = i === 3; // g7+ warm brownish check fading olive-grey
    const isMate = fm.isCheckmate;
    const badgeSide = isHyper ? hyperFinBadgeSides[i] : ((i === 0 || i === 1 || i === 2) ? 'left' : 'right');

    const ev = {
      type: 'move',
      phase: isMate ? 'mate' : 'finish',
      t: ft,
      tMoveDur: fToT(
        isHyper
          ? hyperFinMoveDurs[i]
          : (i === 0 ? 5 : isGreenSlam ? 7 : isMate ? 8 : i === 4 ? 4 : 5)
      ),
      tBadgeEnd: isHyper ? fToT(hyperFinBadgeEndF[i]) : fToT(i === 3 ? 529 : nextF),
      badgeSide,
      badgeDelaySec: isHyper ? fToT(hyperFinBadgeDelays[i]) : (isGreenSlam ? fToT(30) : fToT(finBadgeDelays[i])),
      ...(isHyper ? {
        badgeRevealSec: hyperFinRevealSecs[i],
        badgeFadeOutAt: hyperFinFadeOutF[i] != null ? fToT(hyperFinFadeOutF[i]) : null,
        badgeFadeOutSec: hyperFinFadeOutSecs[i],
        ...(i === 0 ? { capturePreFadeSec: fToT(3) } : {}),
      } : {}),
      fadeOriginAfter: isGreenSlam ? 1.5 : isMate ? 0.90 : 0.65,
      hopBounce: fm.piece === 'p' && !isGreenSlam && !isMate,
      mutedCheck: isMutedCheck,
      checkRevealTime: isGreenSlam ? fToT(greenSlamFrame) : null,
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

    // Exact g6+ white pawn spin track: monotonic accelerating clockwise 360° in hyper_neon (REF exact!)
    if (isGreenSlam) {
      if (isHyper) {
        ev.leapStartOffset = fToT(5); // f435
        ev.leapEndOffset = fToT(30);  // f460
        ev.leapTrack = [
          { f: 435, dx: 0, dy: 0, scale: 1.00, rotDeg: 6, ease: 'linear' },
          { f: 439, dx: 0, dy: 0, scale: 1.00, rotDeg: 28, ease: 'quadInOut' },
          { f: 445, dx: 0, dy: 0, scale: 1.02, rotDeg: 52, ease: 'linear' },
          { f: 449, dx: 0, dy: 0, scale: 1.04, rotDeg: 90, ease: 'linear' },
          { f: 453, dx: 0, dy: 0, scale: 1.08, rotDeg: 136, ease: 'linear' },
          { f: 455, dx: 0, dy: 0, scale: 1.10, rotDeg: 164, ease: 'linear' },
          { f: 457, dx: 0, dy: 0, scale: 1.15, rotDeg: 208, ease: 'linear' },
          { f: 459, dx: 0, dy: 0, scale: 1.24, rotDeg: 282, ease: 'linear' },
          { f: 460, dx: 0, dy: 0, scale: 1.00, rotDeg: 360, ease: 'linear' },
        ];
      } else {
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
        toppleTrack: isHyper
          ? [
            { f: 563, rotDeg: 0, scale: 1.00, ease: 'linear' },
            { f: 566, rotDeg: 36, scale: 0.98, ease: 'cubicOut' },
            { f: 569, rotDeg: 78, scale: 0.95, ease: 'cubicOut' },
            { f: 573, rotDeg: 95, scale: 0.94, ease: 'cubicOut' },
            { f: numFrames - 1, rotDeg: 95, scale: 0.94, ease: 'linear' },
          ]
          : [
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
    ? [0.30, 1.65, 4.70, 5.72, 6.22, 6.68, 8.10, 9.28, 10.68, 15.42, 18.62, Math.min(dur - 0.6, 20.80)]
    : [0.0, 0.9, 2.0, 3.0, 4.9, 5.9, 7.2, 10.2, 10.67, 11.15, 14.2, 15.7, 19.0].slice(0, 12);
  const hardCutT = fToT(hardCutFrameEff);
  const effectiveAnc = isHyper ? { ...anc, dropPulseFrames, greenSlamFrame, hardCutFrame: hardCutFrameEff } : anc;
  const hyperNeon = isHyper ? buildHyperNeonConfig(puzzle, events, effectiveAnc, fps, refTrack, dur) : null;

  let cameraFramesOut = refTrack.cameraFrames;
  let hardCutsOut = refTrack.hardCameraCuts || [];
  let blurFramesOut = refTrack.blurFrames || {};

  if (isHyper && Array.isArray(refTrack.cameraFrames)) {
    cameraFramesOut = refTrack.cameraFrames.map((cf) => ({ ...cf }));
    blurFramesOut = { ...(refTrack.blurFrames || {}) };
    const cutSet = new Set(hardCutsOut);

    // Patch CV 1-frame camera glitch at f163 (fy jumped 5.69 -> 2.44 -> 5.08)
    if (cameraFramesOut.length > 165) {
      const a = cameraFramesOut[162];
      const b = cameraFramesOut[164];
      cameraFramesOut[163] = {
        f: 163,
        zoom: Number(((a.zoom + b.zoom) * 0.5).toFixed(5)),
        fx: Number(((a.fx + b.fx) * 0.5).toFixed(5)),
        fy: Number(((a.fy + b.fy) * 0.5).toFixed(5)),
        tiltDeg: Number((((a.tiltDeg || 0) + (b.tiltDeg || 0)) * 0.5).toFixed(4)),
        score: 0,
        src: 'v4_interp',
      };
      cutSet.delete(163);
      cutSet.delete(164);
    }

    if (cameraFramesOut.length > 320 && blurFramesOut['319']) {
      cameraFramesOut[319] = { f: 319, zoom: 2.34, tiltDeg: -6.1, fx: 6.38, fy: 2.49, score: 0, src: 'v3_interp' };
      delete blurFramesOut['319'];
      cutSet.delete(319);
      cutSet.add(320);
    }

    // Patch early-snap CV blur/tilt anticipation frames on drop pulses 1, 2, 3
    if (cameraFramesOut.length > 338 && blurFramesOut['337']) {
      cameraFramesOut[337] = { f: 337, zoom: 1.92, fx: 6.826, fy: 2.468, tiltDeg: 2.65, score: 0, src: 'v5_anticipation' };
      delete blurFramesOut['337'];
      cutSet.delete(337);
      cutSet.add(338);
    }
    if (cameraFramesOut.length > 355 && blurFramesOut['354']) {
      cameraFramesOut[354] = { f: 354, zoom: 1.86, fx: 6.827, fy: 2.465, tiltDeg: -3.25, score: 0, src: 'v5_anticipation' };
      delete blurFramesOut['354'];
      cutSet.delete(354);
      cutSet.add(355);
    }
    if (cameraFramesOut.length > 373 && blurFramesOut['372']) {
      cameraFramesOut[372] = { f: 372, zoom: 1.93, fx: 6.830, fy: 2.466, tiltDeg: 2.68, score: 0, src: 'v5_anticipation' };
      delete blurFramesOut['372'];
      cutSet.delete(372);
      cutSet.add(373);
    }
    cutSet.add(390);

    // Patch CV 1-frame zoom spike at f459 (zoom spiked 1.72 -> 1.99 -> 1.79)
    if (cameraFramesOut.length > 460) {
      const a = cameraFramesOut[458];
      const b = cameraFramesOut[460];
      cameraFramesOut[459] = {
        ...cameraFramesOut[459],
        zoom: Number(((a.zoom + b.zoom) * 0.5).toFixed(4)),
        fx: Number(((a.fx + b.fx) * 0.5).toFixed(4)),
        fy: Number(((a.fy + b.fy) * 0.5).toFixed(4)),
        src: 'v4_interp',
      };
    }
    cutSet.add(460);

    if (cameraFramesOut.length > 555 && blurFramesOut['554']) {
      cameraFramesOut[554] = { ...cameraFramesOut[553], f: 554, src: 'v3_interp' };
      delete blurFramesOut['554'];
      cutSet.delete(554);
      cutSet.add(555);
    }

    // V9 extended finale: stretch abrupt f574..f588 spin-out into a graceful 2.7s pull-back through hardCutFrameEff
    if (numFrames > baseNumFrames && cameraFramesOut.length > 574) {
      const startF = 574;
      const endF = Math.max(startF + 20, hardCutFrameEff - 1);
      const a = cameraFramesOut[startF];
      const b = { zoom: 0.96, fx: 4.55, fy: 3.35, tiltDeg: 13.5 };
      while (cameraFramesOut.length < numFrames) {
        cameraFramesOut.push({ f: cameraFramesOut.length, ...b, score: 0, src: 'v9_finale_hold' });
      }
      for (let f = startF; f < numFrames; f++) {
        const p = clamp((f - startF) / Math.max(1, endF - startF), 0, 1);
        const u = p * p * (3 - 2 * p);
        cameraFramesOut[f] = {
          f,
          zoom: Number((a.zoom + (b.zoom - a.zoom) * u).toFixed(5)),
          fx: Number((a.fx + (b.fx - a.fx) * u).toFixed(5)),
          fy: Number((a.fy + (b.fy - a.fy) * u).toFixed(5)),
          tiltDeg: Number(((a.tiltDeg || 0) + (b.tiltDeg - (a.tiltDeg || 0)) * u).toFixed(4)),
          score: 0,
          src: 'v9_finale_glide',
        };
        cutSet.delete(f);
      }
    }
    hardCutsOut = [...cutSet].sort((a, b) => a - b);
  }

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
    cameraFrames: cameraFramesOut,
    hardCameraCuts: hardCutsOut,
    blurFrames: blurFramesOut,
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
  const beatDur = beats.beatDur || (beats.bpm ? (60.0 / beats.bpm) : 0.5714286);
  const isBeatLocked = Boolean(beats.beatLocked);

  const events = [];
  const cameraKeys = [];
  const shakes = [];
  const whipFlashes = [];
  const accentBarSpans = [];
  const beatAlignedCues = [];

  const isHyper = args.style === 'hyper_neon';
  const isImpactOnBeat = Boolean(isHyper && isBeatLocked && anc.impactOnBeat);
  let prevCamPose = { zoom: isHyper ? 0.96 : 0.94, fx: 4.0, fy: 4.0, tiltDeg: 0.0 };
  cameraKeys.push({ t: 0.0, ...prevCamPose, ease: 'linear' });
  puzzle.preludeMoves.forEach((mv, i) => {
    const t = anc.moveTimes[i];
    const tEnd = i + 1 < puzzle.preludeMoves.length ? anc.moveTimes[i + 1] : anc.missTime;
    const tLand = (isImpactOnBeat && anc.moveLandTimes?.[i] != null) ? anc.moveLandTimes[i] : t;
    const nextLand = isImpactOnBeat ? (anc.moveLandTimes?.[i + 1] ?? anc.missLandTime ?? tEnd) : tEnd;
    const isKing = mv.piece === 'k';
    const zoom = isHyper
      ? (height === width
        ? (isKing ? 1.54 : mv.isPromotion ? 1.72 : 1.82)
        : (isKing ? 1.38 : mv.isPromotion ? 1.62 : 1.72))
      : (isKing ? 1.54 : mv.isPromotion ? 2.06 : 2.38);
    const fromPt = sqToBoardXY(mv.from, flipped);
    const pt = sqToBoardXY(mv.to, flipped);
    const focusRaw = isImpactOnBeat
      ? { x: fromPt.x * 0.22 + pt.x * 0.78, y: fromPt.y * 0.22 + pt.y * 0.78 }
      : pt;
    const tilt = isHyper
      ? (isKing ? 2.4 : (mv.isPromotion ? 0.0 : (i === 2 ? -2.0 : 0.0)))
      : (isKing ? 2.8 : (i === 2 ? -2.2 : 0.0));
    const fb = clampFullBleedFocus(focusRaw.x, focusRaw.y, zoom, tilt, (isHyper && height === width) ? 0.0 : 0);
    const moveDur = isHyper
      ? (isImpactOnBeat
        ? Number(Math.max(0.28, tLand - t).toFixed(4))
        : (isBeatLocked
          ? Number(Math.min(beatDur, Math.max(0.46, (tEnd - t) - 0.0333)).toFixed(4))
          : calcSmoothMoveDur(mv.from, mv.to, tEnd - t)))
      : 0.20;

    events.push({
      type: 'move', phase: 'prelude', t, tMoveDur: moveDur,
      ...(isImpactOnBeat ? {
        impactOnBeat: true,
        promoMorphTime: null,
        tBadgeEnd: Number((nextLand - 0.02).toFixed(4)),
        badgeSide: pt.x >= 6.5 ? 'left' : 'right',
        badgeDelaySec: 0.03,
        badgeRevealSec: 0.48,
        badgeFadeOutAt: Number((nextLand - 0.22).toFixed(4)),
        badgeFadeOutSec: 0.20,
      } : {
        tBadgeEnd: isHyper ? Number((tEnd + 0.28).toFixed(4)) : tEnd - 0.02,
        badgeSide: 'right', badgeDelaySec: isHyper ? (isBeatLocked ? Number((beatDur * 0.35).toFixed(4)) : 0.18) : 0.22,
        ...(isHyper ? { badgeRevealSec: 0.50, badgeFadeOutAt: tEnd, badgeFadeOutSec: 0.28 } : {}),
      }),
      san: mv.san, from: mv.from, to: mv.to, piece: mv.piece, color: mv.color,
      captured: mv.captured, promotion: mv.promotion, inCheck: mv.inCheck,
      kingInCheckSq: mv.kingInCheckSq, classification: mv.classification,
      fenBefore: mv.fenBefore, fenAfter: mv.fenAfter,
    });
    if (isImpactOnBeat) {
      // Smooth leading camera: Move 1 holds full-board 0.96 -> 0.12s then glides in; Moves 2-5 lead 0.16s before launch!
      const lastCamT = cameraKeys[cameraKeys.length - 1].t;
      const launchT = i === 0
        ? 0.12
        : Math.max(lastCamT + 0.04, Number((t - 0.16).toFixed(4)));
      if (launchT > lastCamT + 0.02) {
        cameraKeys.push({ t: launchT, ...prevCamPose, ease: 'linear' });
      }
      prevCamPose = { zoom, fx: fb.fx, fy: fb.fy, tiltDeg: tilt };
      cameraKeys.push({
        t: Number((tLand + (i === 0 ? 0.15 : 0.12)).toFixed(4)),
        ...prevCamPose,
        ease: 'cubicInOut',
      });
    } else {
      cameraKeys.push({
        t: Number((t + (isHyper ? beatDur * 0.45 : 0.45)).toFixed(4)),
        zoom, fx: fb.fx, fy: fb.fy, tiltDeg: tilt,
        ease: isHyper ? 'cubicInOut' : 'cubicOut',
      });
    }
    if (!isHyper) shakes.push({ t, amp: mv.isPromotion ? 8 : 4, dur: 0.14 });
    beatAlignedCues.push({ t: tLand, label: `prelude_${mv.san}` });
  });

  const miss = puzzle.missMove;
  const missLandAuto = (isImpactOnBeat && anc.missLandTime != null)
    ? anc.missLandTime
    : null;
  const missMoveDur = isHyper
    ? (isImpactOnBeat && missLandAuto != null
      ? Number(Math.max(0.32, missLandAuto - anc.missTime).toFixed(4))
      : (isBeatLocked
        ? Number(beatDur.toFixed(4))
        : Number(Math.min(0.64, calcSmoothMoveDur(miss.from, miss.to, 1.1)).toFixed(4))))
    : 0.20;
  const missLand = missLandAuto ?? Number((anc.missTime + missMoveDur * 0.98).toFixed(4));
  // Mistake montage: slow readable pace (~231ms/card half-beat @ 130 BPM on RUGADA) so Ghost Refutation & Rewind read clearly
  const mistakeStartAuto = isHyper
    ? ((isBeatLocked && anc.montageStart != null) ? anc.montageStart : Number((missLand + 0.16).toFixed(4)))
    : anc.montageStart;
  const mistakeEndAuto = isHyper
    ? ((isBeatLocked && anc.montageEnd != null) ? anc.montageEnd : Number((anc.rewindStart - 0.34).toFixed(4)))
    : anc.montageEnd;
  events.push({
    type: 'miss', phase: 'miss', t: anc.missTime, tMoveDur: missMoveDur, tEnd: anc.rewindStart,
    ...(isImpactOnBeat ? { impactOnBeat: true, tBadgeEnd: anc.rewindStart } : {}),
    badgeSide: 'right', badgeDelaySec: isImpactOnBeat ? 0.03 : (isHyper ? 0.20 : 0.30),
    ...(isHyper ? { badgeRevealSec: 0.48, badgeFadeOutAt: Number((anc.rewindStart - 0.30).toFixed(4)), badgeFadeOutSec: 0.28 } : {}),
    san: miss.san, from: miss.from, to: miss.to, piece: miss.piece, color: miss.color,
    captured: miss.captured, promotion: miss.promotion, inCheck: miss.inCheck,
    kingInCheckSq: miss.kingInCheckSq, classification: miss.classification || 'miss',
    fenBefore: miss.fenBefore, fenAfter: miss.fenAfter,
  });
  beatAlignedCues.push({ t: missLand, label: `miss_${miss.san}` });
  const missZoom = isHyper ? 1.00 : 1.24;
  const missFb = isHyper ? { fx: 4.0, fy: 4.0 } : { fx: 5.2, fy: 3.05 };
  if (isImpactOnBeat) {
    const missLaunchT = Math.max(cameraKeys[cameraKeys.length - 1].t + 0.04, Number((anc.missTime - 0.18).toFixed(4)));
    cameraKeys.push({ t: missLaunchT, ...prevCamPose, ease: 'linear' });
  }
  cameraKeys.push({
    t: isImpactOnBeat ? Number((missLand + 0.06).toFixed(4)) : Number((anc.missTime + (isHyper ? 0.22 : 0.15)).toFixed(4)),
    zoom: missZoom, fx: missFb.fx, fy: missFb.fy, tiltDeg: 0.0,
    ease: isHyper ? 'cubicInOut' : 'cubicOut',
  });
  cameraKeys.push({ t: isHyper ? anc.windupStart : anc.montageEnd, zoom: missZoom, fx: missFb.fx, fy: missFb.fy, tiltDeg: 0.0, ease: 'linear' });
  events.push({
    type: 'mistakeMontage',
    tStart: mistakeStartAuto,
    tEnd: mistakeEndAuto,
    keyword: puzzle.keyword || 'Mistake',
    cutDur: anc.mistakeCutDur ?? (isHyper ? 0.2308 : 0.17),
    ...(isHyper ? { fadeInSec: anc.mistakeFadeIn ?? 0.14, fadeOutSec: anc.mistakeFadeOut ?? 0.22 } : {}),
  });
  events.push({ type: 'rewind', tStart: anc.rewindStart, tEnd: anc.rewindEnd, from: miss.to, to: miss.from, piece: miss.piece, color: miss.color, fenBeforeMiss: miss.fenBefore });

  const br = puzzle.brilliantMove;
  const brFromPt = sqToBoardXY(br.from, flipped);
  const brToPt = sqToBoardXY(br.to, flipped);
  const windupSpan = Math.max(0.25, anc.dropTime - anc.windupStart);
  const wKf = (wp, frac, scale, rotDeg, ease = 'cubicInOut') => ({
    f: Math.round((anc.windupStart + wp * windupSpan) * 30),
    x: Number((brFromPt.x + (brToPt.x - brFromPt.x) * frac).toFixed(3)),
    y: Number((brFromPt.y + (brToPt.y - brFromPt.y) * frac).toFixed(3)),
    scale,
    rotDeg,
    ease,
  });
  // Exact REF battering-ram windup silhouette: Rook swells massively (2.26x) and stays giant (1.72x) into impact!
  const windupTrack = isHyper ? [
    wKf(0.00, 0.00, 1.00, -62, 'linear'),
    wKf(0.18, 0.26, 1.56, -36, 'cubicOut'),
    wKf(0.36, 0.39, 2.15, 36, 'cubicInOut'),
    wKf(0.60, 0.44, 2.26, 52, 'quadInOut'),
    wKf(0.78, 0.55, 2.24, 85, 'quadInOut'),
    wKf(0.90, 0.68, 2.05, 115, 'cubicInOut'),
    wKf(0.96, 0.84, 1.88, 78, 'linear'),
    wKf(1.00, 0.96, 1.72, 82, 'linear'),
  ] : undefined;
  const corMid = safeFocus({ x: (brFromPt.x + brToPt.x) * 0.5, y: (brFromPt.y + brToPt.y) * 0.5 }, isHyper ? 1.75 : 1.85);
  events.push({
    type: 'giantWindup', tStart: anc.windupStart, tEnd: anc.dropTime,
    from: br.from, to: br.to, piece: br.piece, color: br.color,
    corridorSquares: br.corridorSquares || [br.from, br.to], fen: br.fenBefore,
    ...(windupTrack ? { windupTrack } : {}),
  });
  if (isHyper) {
    cameraKeys.push({
      t: Number((anc.windupStart + 0.04).toFixed(4)),
      zoom: 1.04, fx: 4.0, fy: 4.0, tiltDeg: 0.0, ease: 'linear',
    });
    cameraKeys.push({
      t: Number((anc.windupStart + 0.45).toFixed(4)),
      zoom: 1.75, fx: corMid.fx, fy: corMid.fy, tiltDeg: -2.0, ease: 'cubicInOut',
    });
    cameraKeys.push({
      t: Number((anc.dropTime - 0.06).toFixed(4)),
      zoom: 2.16,
      fx: Number(clamp(brToPt.x - 1.25, 2.0, 6.25).toFixed(3)),
      fy: Number(clamp(brToPt.y, 2.2, 5.8).toFixed(3)),
      tiltDeg: brToPt.x < 4.0 ? 5.2 : -5.2,
      ease: 'cubicInOut',
    });
  } else {
    cameraKeys.push({
      t: Number((anc.windupStart + 0.18).toFixed(4)),
      zoom: 1.65, fx: corMid.fx, fy: corMid.fy, tiltDeg: 0.0,
      ease: 'cubicOut',
    });
  }

  const dropT = anc.dropTime;
  const firstFinT = anc.finishTimes[0];
  const brFocus = isHyper
    ? {
      fx: Number(clamp(brToPt.x >= 4.0 ? brToPt.x - 1.05 : brToPt.x + 1.05, 1.55, 6.45).toFixed(3)),
      fy: Number(clamp(brToPt.y, 2.1, 5.9).toFixed(3)),
    }
    : { fx: flipped ? 1.2 : 6.8, fy: flipped ? 5.5 : 2.5 };
  const brShiftX = brFocus.fx;
  const brShiftY = brFocus.fy;
  const brBadgeSide = isHyper ? (brToPt.x >= 4.0 ? 'left' : 'right') : (flipped ? 'right' : 'left');
  events.push({
    type: 'brilliantDrop', t: dropT, tEnd: firstFinT - 0.02, badgeSide: brBadgeSide,
    ...(isHyper ? { badgeDelaySec: 0.08, tBadgeEnd: Number(((anc.finishLandTimes?.[0] ?? firstFinT) - 0.02).toFixed(4)), badgeRevealSec: 0.40, badgeFadeOutAt: Number((firstFinT - 0.04).toFixed(4)), badgeFadeOutSec: 0.22 } : {}),
    san: br.san, from: br.from, to: br.to, piece: br.piece, color: br.color, captured: br.captured,
    inCheck: br.inCheck, kingInCheckSq: br.kingInCheckSq, corridorSquares: br.corridorSquares || [br.from, br.to],
    fenBefore: br.fenBefore, fenAfter: br.fenAfter, pulseBeats: anc.dropPulseBeats || [],
  });
  beatAlignedCues.push({ t: dropT, label: `brilliant_${br.san}` });
  accentBarSpans.push({ tStart: dropT, tEnd: firstFinT - 0.15, color: isHyper ? '#00F5FF' : '#149c97', pulseBeats: [dropT, ...(anc.dropPulseBeats || [])] });
  if (!isHyper) whipFlashes.push({ t: dropT, dur: 0.22, color: '#149c97', strength: 1.0, whiteOut: true });
  cameraKeys.push({
    t: dropT, zoom: isHyper ? 1.92 : 1.38, fx: brShiftX, fy: brShiftY,
    tiltDeg: brToPt.x < 4.0 ? -(isHyper ? 9.5 : 6.8) : (isHyper ? 9.5 : 6.8), ease: 'snap',
  });
  (anc.dropPulseBeats || []).forEach((bt, idx) => {
    const baseTilt = isHyper ? 9.5 : 6.8;
    const tilt = idx % 2 === 0 ? -baseTilt : baseTilt;
    if (!isHyper) whipFlashes.push({ t: bt, dur: 0.20, color: '#149c97', strength: 0.95, whiteOut: true });
    cameraKeys.push({
      t: bt, zoom: isHyper ? (1.96 + idx * 0.055) : (1.36 + idx * 0.05),
      fx: brShiftX, fy: brShiftY, tiltDeg: tilt, ease: 'snap',
    });
    beatAlignedCues.push({ t: bt, label: `drop_pulse_${idx + 1}` });
  });

  // Precompute silky finish move durations locked precisely to the 105.000 BPM Impact-On-Beat grid
  const finMoveDurs = puzzle.finishMoves.map((fm, i) => {
    const ft = anc.finishTimes[i];
    const nextStart = i + 1 < puzzle.finishMoves.length ? anc.finishTimes[i + 1] : (anc.hardCutTime || dur);
    if (!isHyper) return 0.22;
    if (isImpactOnBeat) {
      const ftLand = anc.finishLandTimes?.[i] ?? (ft + beatDur);
      return Number(Math.max(0.32, Math.min(ftLand - ft, (nextStart - ft) - 0.005)).toFixed(4));
    }
    if (isBeatLocked) {
      if (fm.isCheckmate && !fm.isPromotion) {
        return Number(Math.max(beatDur, (anc.mateMorphTime || (ft + 1.5 * beatDur)) - ft).toFixed(4));
      }
      if (fm.isCheckmate && fm.isPromotion && anc.promoMorphTime) {
        return Number(Math.min(beatDur, Math.max(0.46, (anc.promoMorphTime - ft) - 0.0333)).toFixed(4));
      }
      return Number(Math.min(beatDur, Math.max(0.46, (nextStart - ft) - 0.0333)).toFixed(4));
    }
    if (fm.isCheckmate && fm.isPromotion && anc.promoMorphTime) {
      return calcSmoothMoveDur(fm.from, fm.to, Math.max(0.45, anc.promoMorphTime - ft));
    }
    return calcSmoothMoveDur(fm.from, fm.to, nextStart - ft);
  });

  const lastFinIdx = puzzle.finishMoves.length - 1;
  const lastFin = puzzle.finishMoves[lastFinIdx];
  const mateMorphAuto = (lastFin && !lastFin.isPromotion && isHyper)
    ? (anc.mateMorphTime || Number((anc.finishTimes[lastFinIdx] + finMoveDurs[lastFinIdx]).toFixed(4)))
    : (anc.promoMorphTime || (anc.finishTimes[lastFinIdx] + 0.6));
  const toppleStartAuto = isBeatLocked
    ? Number((mateMorphAuto + beatDur * 0.5).toFixed(4))
    : Number((mateMorphAuto + 0.22).toFixed(4));
  const greenStart = anc.greenSlamTime || (puzzle.finishMoves.length > 2 ? anc.finishTimes[1] : null);
  const goldBarEnd = Number(((anc.hardCutTime || dur) - 0.12).toFixed(4));
  const goldPulses = [mateMorphAuto, toppleStartAuto];
  if (isHyper) {
    if (puzzle.finishMoves.length > 2 && greenStart && greenStart < mateMorphAuto - 0.15) {
      accentBarSpans.push({ tStart: greenStart, tEnd: Math.max(greenStart + 0.2, mateMorphAuto - 0.03), color: '#2DFF64', pulseBeats: [greenStart] });
      beatAlignedCues.push({ t: greenStart, label: 'green_slam' });
    }
    accentBarSpans.push({ tStart: mateMorphAuto, tEnd: goldBarEnd, color: '#FFD700', pulseBeats: goldPulses });
  } else {
    accentBarSpans.push({ tStart: greenStart || dropT + 4.0, tEnd: dur - 0.35, color: '#30d536', pulseBeats: [greenStart, anc.promoMorphTime].filter(Boolean) });
  }

  puzzle.finishMoves.forEach((fm, i) => {
    const ft = anc.finishTimes[i];
    const ftLand = (isImpactOnBeat && anc.finishLandTimes?.[i] != null) ? anc.finishLandTimes[i] : ft;
    const nextStart = i + 1 < puzzle.finishMoves.length ? anc.finishTimes[i + 1] : (anc.hardCutTime || dur);
    const nextLand = (isImpactOnBeat && anc.finishLandTimes?.[i + 1] != null) ? anc.finishLandTimes[i + 1] : nextStart;
    const fPt = sqToBoardXY(fm.to, flipped);
    const isMate = fm.isCheckmate;
    const isMutedCheck = Boolean(isHyper && puzzle.finishMoves.length > 2 && i === 3 && fm.inCheck && !isMate);
    const fmDur = finMoveDurs[i];
    const isGreenSpin = Boolean(
      isHyper && puzzle.finishMoves.length > 2 && i === 1 && anc.greenSlamTime
      && (isImpactOnBeat ? (anc.greenSlamTime - ftLand) > 0.45 : (anc.greenSlamTime - ft) > 0.85)
    );
    const ev = {
      type: 'move', phase: isMate ? 'mate' : 'finish', t: ft, tMoveDur: fmDur,
      ...(isImpactOnBeat ? {
        impactOnBeat: true,
        tBadgeEnd: isMate ? (anc.hardCutTime || dur) : Number((nextLand - 0.02).toFixed(4)),
        badgeDelaySec: isGreenSpin ? Number((anc.greenSlamTime - ftLand).toFixed(4)) : 0.03,
        badgeRevealSec: 0.40,
        badgeFadeOutAt: isMate ? null : Number((nextLand - 0.20).toFixed(4)),
        badgeFadeOutSec: isMate ? 0.0 : 0.18,
      } : {
        tBadgeEnd: isHyper ? (isMate ? nextStart : Number((nextStart + 0.28).toFixed(4))) : nextStart,
        ...(isHyper ? {
          badgeDelaySec: isGreenSpin ? Number((anc.greenSlamTime - ft).toFixed(4)) : 0.16,
          badgeRevealSec: 0.46,
          badgeFadeOutAt: isMate ? null : nextStart,
          badgeFadeOutSec: isMate ? 0.0 : 0.28,
        } : {}),
      }),
      ...(isGreenSpin ? { checkRevealTime: anc.greenSlamTime } : {}),
      mutedCheck: isMutedCheck,
      badgeSide: fPt.x >= 6.5 ? 'left' : 'right', san: fm.san, from: fm.from, to: fm.to,
      piece: fm.piece, color: fm.color, captured: fm.captured, promotion: fm.promotion,
      isPromotion: Boolean(fm.isPromotion), promoMorphTime: fm.isPromotion ? (anc.promoMorphTime || ft + 0.5) : null,
      inCheck: fm.inCheck, isCheckmate: isMate, kingInCheckSq: fm.kingInCheckSq,
      escapeSquares: isMate ? computeCheckmateGlow4(fm) : [], classification: fm.classification,
      fenBefore: fm.fenBefore, fenAfter: fm.fenAfter,
    };

    // Dynamic 360-deg accelerating clockwise emerald pawn spin into Green Slam (~21 frames, matching REF!)
    if (isGreenSpin) {
      const spinStartF = Math.round((isImpactOnBeat ? ftLand : (ft + fmDur)) * 30);
      const spinEndF = Math.round(anc.greenSlamTime * 30);
      const spanF = Math.max(8, spinEndF - spinStartF);
      const kf = (frac, rotDeg, scale) => ({
        f: Math.round(spinStartF + spanF * frac),
        dx: 0,
        dy: 0,
        scale,
        rotDeg,
        ease: 'linear',
      });
      ev.leapStartOffset = Number(((spinStartF / 30) - ft).toFixed(4));
      ev.leapEndOffset = Number(((spinEndF / 30) - ft).toFixed(4));
      ev.leapTrack = [
        kf(0.00, 0, 1.00),
        kf(0.22, 32, 1.02),
        kf(0.42, 76, 1.05),
        kf(0.60, 132, 1.09),
        kf(0.76, 200, 1.15),
        kf(0.90, 278, 1.22),
        kf(1.00, 360, 1.00),
      ];
    }

    events.push(ev);
    beatAlignedCues.push({ t: isMate ? (anc.mateMorphTime || ftLand) : ftLand, label: isMate ? `mate_${fm.san}` : `finish_${fm.san}` });

    if (isHyper && puzzle.finishMoves.length === 6) {
      const macroTable = [
        { t: ftLand, zoom: 1.88, fx: 6.20, fy: 2.35, tiltDeg: 0.0, ease: 'cubicInOut' },
        { t: ftLand, zoom: 1.82, fx: 6.20, fy: 2.35, tiltDeg: 0.0, ease: 'cubicInOut' },
        { t: ftLand, zoom: 2.26, fx: 6.42, fy: 1.68, tiltDeg: 0.0, ease: 'cubicInOut' },
        { t: ftLand, zoom: 2.36, fx: 6.48, fy: 1.62, tiltDeg: 0.0, ease: 'cubicInOut' },
        { t: ftLand, zoom: 2.36, fx: 6.48, fy: 1.66, tiltDeg: 0.0, ease: 'cubicInOut' },
        { t: ftLand, zoom: 2.32, fx: 6.46, fy: 1.62, tiltDeg: 0.0, ease: 'cubicInOut' },
      ];
      cameraKeys.push(macroTable[i]);
      if (isGreenSpin && anc.greenSlamTime) {
        cameraKeys.push({ t: anc.greenSlamTime, zoom: 2.02, fx: 6.28, fy: 2.32, tiltDeg: 0.0, ease: 'snap' });
      }
    } else {
      const finZoom = isHyper ? (1.28 + Math.min(i, 3) * 0.06) : (1.55 + i * 0.08);
      const pf = safeFocus(fPt, finZoom);
      cameraKeys.push({ t: isImpactOnBeat ? ftLand : ft, zoom: finZoom, fx: pf.fx, fy: pf.fy, tiltDeg: 0.0, ease: isHyper ? 'cubicInOut' : 'cubicOut' });
    }

    // On 2-move finishes over the Discord audio, add a gentle mid-beat camera glide toward the mating square
    if (isHyper && puzzle.finishMoves.length === 2 && i === 0) {
      const nextFm = puzzle.finishMoves[1];
      const mPt = sqToBoardXY(nextFm.to, flipped);
      const midPt = safeFocus({ x: (fPt.x + mPt.x) * 0.5, y: (fPt.y + mPt.y) * 0.5 }, 1.34);
      const midT = Number((((isImpactOnBeat ? ftLand : ft) + nextStart) * 0.5).toFixed(4));
      cameraKeys.push({ t: midT, zoom: 1.34, fx: midPt.fx, fy: midPt.fy, tiltDeg: mPt.x < 4.0 ? -2.2 : 2.2, ease: 'cubicInOut' });
    }

    if (isMate) {
      const morphT = (isHyper && !fm.isPromotion)
        ? (anc.mateMorphTime || Number((ft + fmDur).toFixed(4)))
        : (anc.promoMorphTime || (ft + 0.6));
      if (!isHyper) whipFlashes.push({ t: morphT, dur: 0.22, color: '#30d536', strength: 1.0, whiteOut: true });
      if (isHyper && fm.kingInCheckSq) {
        const finaleEndT = Number(((anc.hardCutTime || dur) - 0.08).toFixed(4));
        if (puzzle.finishMoves.length === 6) {
          cameraKeys.push({ t: morphT, zoom: 1.56, fx: 5.85, fy: 2.15, tiltDeg: 0.0, ease: 'snap' });
          cameraKeys.push({ t: Number((morphT + 0.72).toFixed(4)), zoom: 1.24, fx: 5.00, fy: 2.95, tiltDeg: 3.5, ease: 'cubicInOut' });
          cameraKeys.push({ t: finaleEndT, zoom: 0.84, fx: 4.00, fy: 4.00, tiltDeg: 9.5, ease: 'cubicInOut' });
        } else {
          const kPt = sqToBoardXY(fm.kingInCheckSq, flipped);
          const mateMid = safeFocus({ x: (fPt.x + kPt.x) * 0.5, y: (fPt.y + kPt.y) * 0.5 }, 1.36);
          const startPullT = Number((morphT + 0.18).toFixed(4));
          const midFinaleT = Number(((startPullT + finaleEndT) * 0.5).toFixed(4));
          const endSign = mateMid.fx < 4.0 ? -1 : 1;
          cameraKeys.push({ t: startPullT, zoom: 1.36, fx: mateMid.fx, fy: mateMid.fy, tiltDeg: 0.0, ease: 'cubicInOut' });
          cameraKeys.push({
            t: midFinaleT, zoom: 1.12,
            fx: clamp(mateMid.fx * 0.65 + 4.0 * 0.35, 2.8, 5.2),
            fy: clamp(mateMid.fy * 0.65 + 4.0 * 0.35, 2.8, 5.2),
            tiltDeg: endSign * 5.8, ease: 'cubicInOut',
          });
          cameraKeys.push({
            t: finaleEndT, zoom: 0.96,
            fx: clamp(mateMid.fx * 0.35 + 4.0 * 0.65, 3.2, 4.8),
            fy: clamp(mateMid.fy * 0.35 + 4.0 * 0.65, 3.2, 4.8),
            tiltDeg: endSign * 11.5, ease: 'cubicInOut',
          });
        }
      } else {
        cameraKeys.push({ t: morphT + 0.2, zoom: 1.43, fx: flipped ? 2.46 : 5.54, fy: flipped ? 5.54 : 2.46, tiltDeg: 0.0, ease: 'cubicOut' });
        cameraKeys.push({ t: (anc.hardCutTime || dur) - 0.1, zoom: 0.98, fx: flipped ? 3.0 : 5.0, fy: flipped ? 5.0 : 3.0, tiltDeg: 14.9, ease: 'cubicInOut' });
      }
      const tpF = Math.round(toppleStartAuto * 30);
      const toppleTrack = isHyper ? [
        { f: tpF, rotDeg: 0, scale: 1.00, ease: 'linear' },
        { f: tpF + 3, rotDeg: 36, scale: 0.98, ease: 'cubicOut' },
        { f: tpF + 6, rotDeg: 78, scale: 0.95, ease: 'cubicOut' },
        { f: tpF + 10, rotDeg: 95, scale: 0.94, ease: 'cubicOut' },
        { f: Math.round(dur * 30), rotDeg: 95, scale: 0.94, ease: 'linear' },
      ] : undefined;
      events.push({
        type: 'kingTopple', tStart: toppleStartAuto, tEnd: dur,
        kingSq: fm.kingInCheckSq, kingColor: fm.color === 'w' ? 'b' : 'w',
        ...(toppleTrack ? { toppleTrack } : {}),
      });
    }
  });

  cameraKeys.sort((a, b) => a.t - b.t);
  events.sort((a, b) => (a.t ?? a.tStart ?? 0) - (b.t ?? b.tStart ?? 0));
  const effAnc = (isHyper && isBeatLocked) ? { ...anc, beatDur } : anc;
  const hyperNeon = isHyper ? buildHyperNeonConfig(puzzle, events, effAnc, 30, null, dur) : null;
  const previewTimes = isHyper
    ? (puzzle.finishMoves.length === 2
      ? [0.40, 1.55, 3.85, 4.98, 5.65, 6.20, 7.60, 9.05, 9.55, 14.12, 16.45, 19.60]
      : (dur > 23
        ? [0.55, 1.50, 4.30, 6.45, 7.35, 8.60, 9.88, 10.95, 11.45, 17.85, 22.50, 24.60]
        : [0.42, 1.58, 4.98, 6.12, 6.55, 7.05, 7.56, 8.55, 8.98, 13.55, 18.12, 20.15]))
    : [0.05, 1.5, 3.0, 4.8, 7.0, 9.8, 10.7, 11.4, 14.0, 15.6, 17.8, 19.0];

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
    previewTimes,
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
