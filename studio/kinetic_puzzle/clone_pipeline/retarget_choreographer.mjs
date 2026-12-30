/**
 * studio/kinetic_puzzle/clone_pipeline/retarget_choreographer.mjs
 *
 * Pure procedural choreography engine for `--mode retarget`.
 * Zero leakage from the reference game's camera, white-out lighting, or 601f move pacing.
 *   - Beat/kick-locked dynamic timeline (zero 2.5s dead holes)
 *   - Asymmetric S-curve piece physics (smooth ease-in, slow glide, zero end slam)
 *   - 3-stage anticipation/hold/snap windup & coil charge-up with vortex spotlights
 *   - Mathematically C2-smooth camera with soft tanh bounds (zero wall-pinning jerks)
 *   - Clean procedural 9x9 spotlight lighting (zero 0.95 white-out flashes)
 */

const FILES = 'abcdefgh';
const DEFAULT_KICKS = [
  8, 25, 43, 60, 78, 95, 113, 130, 148, 161, 174, 188, 201, 214, 227, 239,
  253, 266, 279, 292, 306, 322, 335, 348, 357, 375, 392, 405, 418, 427, 444,
  462, 475, 488, 497, 505, 514, 531, 545, 558, 566, 575, 584,
];

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a, b, u) => a + (b - a) * u;
const easeOutCubic = (p) => 1 - Math.pow(1 - clamp(p, 0, 1), 3);
const easeInOutSine = (p) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(p, 0, 1));
const easeOutBack = (p, c1 = 1.70158) => {
  const x = clamp(p, 0, 1) - 1;
  return 1 + (c1 + 1) * x * x * x + c1 * x * x;
};

/** Asymmetric smoothstep: u(0)=0, u'(0)=0, u(1)=1, u'(1)=0 (true ease-in & soft stop). */
export const asymSmoothstep = (p, pow = 1.35) => {
  const x = clamp(p, 0, 1);
  const q = 1 - Math.pow(1 - x, pow);
  return q * q * (3 - 2 * q);
};

/** Zero-derivative-at-endpoints Knight lift: sin^2(pi * p). */
export const knightArc = (p) => Math.pow(Math.sin(Math.PI * clamp(p, 0, 1)), 2);

function sqToBoardXY(sq, flipped = false) {
  const f = FILES.indexOf(sq[0]);
  const r = parseInt(sq[1], 10) - 1;
  return {
    x: (flipped ? (7 - f) : f) + 0.5,
    y: (flipped ? r : (7 - r)) + 0.5,
  };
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
  const pr = moverColor === 'w' ? kr - 1 : kr + 1;
  addIf(kf - 1, pr, 'p');
  addIf(kf + 1, pr, 'p');
  for (const [df, dr] of [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]]) {
    addIf(kf + df, kr + dr, 'n');
  }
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

function findSmotherCageSquares(fen, kingSq, kingColor) {
  if (!fen || !kingSq) return [kingSq].filter(Boolean);
  const board = parseFenBoard(fen);
  const kf = FILES.indexOf(kingSq[0]);
  const kr = parseInt(kingSq[1], 10);
  const isKingSide = (ch) => ch && (kingColor === 'w' ? ch === ch.toUpperCase() : ch === ch.toLowerCase());
  const out = [kingSq];
  for (let df = -1; df <= 1; df++) {
    for (let dr = -1; dr <= 1; dr++) {
      if (df === 0 && dr === 0) continue;
      const f = kf + df;
      const r = kr + dr;
      if (f < 0 || f > 7 || r < 1 || r > 8) continue;
      const sq = FILES[f] + String(r);
      if (isKingSide(board[sq])) out.push(sq);
    }
  }
  return out;
}

function snapNearest(target, arr) {
  let best = arr[0] ?? target;
  let bd = Math.abs(best - target);
  for (const v of arr) {
    const d = Math.abs(v - target);
    if (d < bd) { bd = d; best = v; }
  }
  return best;
}

function gaussianSmooth1D(vals, radius = 7, sigma = 3.2) {
  const n = vals.length;
  const out = new Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    let ws = 0;
    for (let k = -radius; k <= radius; k++) {
      const j = clamp(i + k, 0, n - 1);
      const w = Math.exp(-(k * k) / (2 * sigma * sigma));
      s += vals[j] * w;
      ws += w;
    }
    out[i] = s / ws;
  }
  return out;
}

function projectBoardPointToNorm(bx, by, cam, W, H, TILE) {
  const rotRad = ((cam.tiltDeg || 0) * Math.PI) / 180;
  const sc = Math.max(0.5, cam.zoom || 1.0);
  const lx = (bx - (cam.fx ?? 4.0)) * TILE * sc;
  const ly = (by - (cam.fy ?? 4.0)) * TILE * sc;
  const c = Math.cos(rotRad);
  const s = Math.sin(rotRad);
  return {
    sx: clamp((W * 0.5 + lx * c - ly * s) / W, 0, 1),
    sy: clamp((H * 0.5 + lx * s + ly * c) / H, 0, 1),
  };
}

/**
 * Shared 3-stage anticipation -> hover/compress -> explosive snap curve for the brilliant sacrifice.
 */
function makeWindupEvaluator(p0, p1, fStart, fEnd) {
  const span = Math.max(1, fEnd - fStart);
  return (f) => {
    const wp = clamp((f - fStart) / span, 0, 1);
    let u;
    let scale;
    let rotDeg;
    let tremor = 0;

    if (wp <= 0.37) {
      // Stage A: Smooth lift & swell into mid-corridor
      const a = wp / 0.37;
      u = 0.42 * asymSmoothstep(a, 1.15);
      scale = lerp(1.0, 2.15, easeOutCubic(a));
      rotDeg = lerp(0, -28, easeInOutSine(a));
    } else if (wp <= 0.82) {
      // Stage B: Hover / compress charge-up ("Tụ lực") with escalating electric micro-tremor
      const b = (wp - 0.37) / 0.45;
      u = lerp(0.42, 0.52, easeInOutSine(b));
      // Swell to 2.38 at b=0.45, then compress tightly down to 1.92 at release
      scale = b < 0.45
        ? lerp(2.15, 2.38, easeInOutSine(b / 0.45))
        : lerp(2.38, 1.92, Math.pow((b - 0.45) / 0.55, 1.25));
      rotDeg = lerp(-28, -42, easeInOutSine(b));
      tremor = 0.014 + 0.046 * b;
    } else {
      // Stage C: Explosive 7-frame snap onto target square
      const c = (wp - 0.82) / 0.18;
      u = lerp(0.52, 1.0, Math.pow(c, 2.0));
      scale = lerp(1.92, 1.06, Math.pow(c, 0.85));
      rotDeg = lerp(-42, 0, easeInOutSine(c));
      tremor = 0.03 * (1 - c);
    }

    const tx = tremor > 0 ? Math.sin(f * 2.3) * tremor : 0;
    const ty = tremor > 0 ? Math.cos(f * 2.9) * tremor : 0;
    return {
      x: lerp(p0.x, p1.x, u) + tx,
      y: lerp(p0.y, p1.y, u) + ty,
      scale,
      rotDeg,
      wp,
      isHold: wp > 0.37 && wp <= 0.82,
    };
  };
}

function buildSmoothRetargetCamera(numFrames, schedule, puzzle, flipped, kicks, pumpBeats = []) {
  const {
    preSlots, srcPreMvs, missFS, missFE, miss, windupFS, dropF, br, evalWindup,
    finSlots, srcFinMvs, coilFS, mateF, outroStart,
  } = schedule;
  const preN = srcPreMvs.length;
  const finN = srcFinMvs.length;

  const rawX = new Array(numFrames).fill(4.0);
  const rawY = new Array(numFrames).fill(4.0);
  const rawZ = new Array(numFrames).fill(0.98);
  const rawT = new Array(numFrames).fill(0.0);

  const lastPreEnd = preN > 0 ? preSlots[preN - 1].fE : 12;
  const lastFin = finN > 0 ? srcFinMvs[finN - 1] : null;
  const kSq = br?.kingInCheckSq || lastFin?.kingInCheckSq || br?.to || 'e5';
  const pK = sqToBoardXY(kSq, flipped);
  const pBr = br ? sqToBoardXY(br.to, flipped) : pK;

  for (let f = 0; f < numFrames; f++) {
    if (f < (preSlots[0]?.fS ?? 3)) {
      rawX[f] = 4.0; rawY[f] = 4.0; rawZ[f] = 0.98; rawT[f] = 0.0;
    } else if (f < lastPreEnd && preN > 0) {
      let idx = 0;
      for (let i = 0; i < preN; i++) if (f >= preSlots[i].fS - 5) idx = i;
      const mv = srcPreMvs[idx];
      const sl = preSlots[idx];
      const p0 = sqToBoardXY(mv.from, flipped);
      const p1 = sqToBoardXY(mv.to, flipped);
      const u = f < sl.fS ? 0 : f < sl.fE ? asymSmoothstep((f - sl.fS) / Math.max(1, sl.fDur), 1.35) : 1;
      rawX[f] = lerp(lerp(p0.x, p1.x, u), 4.0, 0.25);
      rawY[f] = lerp(lerp(p0.y, p1.y, u), 4.0, 0.22);
      rawZ[f] = 1.28 + 0.04 * Math.sin((idx / Math.max(1, preN)) * Math.PI);
      rawT[f] = (idx % 2 === 0 ? 1.2 : -1.2);
    } else if (f < missFS) {
      // Clean pullback so miss.from (e.g. a2) and miss.to (a8) are 100% in frame!
      const p = clamp((f - lastPreEnd) / Math.max(1, missFS - lastPreEnd), 0, 1);
      const s = easeInOutSine(p);
      rawX[f] = lerp(rawX[Math.max(0, lastPreEnd - 1)], 4.0, s);
      rawY[f] = lerp(rawY[Math.max(0, lastPreEnd - 1)], 4.0, s);
      rawZ[f] = lerp(1.30, 1.00, s);
      rawT[f] = lerp(rawT[Math.max(0, lastPreEnd - 1)], 0.0, s);
    } else if (f < 185 && miss) {
      // Gentle overview framing whole miss lane without cropping a2 or a8
      const p0 = sqToBoardXY(miss.from, flipped);
      const p1 = sqToBoardXY(miss.to, flipped);
      const mp = f < missFE ? asymSmoothstep((f - missFS) / Math.max(1, missFE - missFS), 1.35) : 1;
      const env = Math.sin(clamp((f - missFS) / (185 - missFS), 0, 1) * Math.PI);
      rawX[f] = lerp(4.0, lerp(p0.x, p1.x, mp), 0.14 * env);
      rawY[f] = lerp(4.0, lerp(p0.y, p1.y, mp), 0.12 * env);
      rawZ[f] = 1.00 + 0.08 * env;
      rawT[f] = 0.0;
    } else if (f < windupFS) {
      // Dead-center full board for crisp V3 Mistake Text Match Cut + Ghost + Rewind
      rawX[f] = 4.0; rawY[f] = 4.0; rawZ[f] = 0.98; rawT[f] = 0.0;
    } else if (f < dropF && evalWindup) {
      // Tracks 3-stage windup Queen smoothly with escalating tension zoom-in (<=28px/f pan)
      const w = evalWindup(f);
      rawX[f] = lerp(4.0, w.x, 0.45 + 0.25 * w.wp);
      rawY[f] = lerp(4.0, w.y, 0.42 + 0.25 * w.wp);
      rawZ[f] = lerp(0.98, 1.42, Math.pow(w.wp, 0.85));
      rawT[f] = lerp(0.0, -1.8, easeInOutSine(w.wp));
    } else if (f < (coilFS ?? mateF)) {
      // Post-drop & forced reply: steady tactical cluster framing (zero phantom jumps!)
      let tx = lerp(pBr.x, pK.x, 0.55);
      let ty = lerp(pBr.y, pK.y, 0.55);
      if (finN > 0 && f >= finSlots[0].fS) {
        let idx = 0;
        for (let i = 0; i < finN; i++) if (finSlots[i].fS <= f && !finSlots[i].isMateSlot) idx = i;
        const fm = srcFinMvs[idx];
        const sl = finSlots[idx];
        const p0 = sqToBoardXY(fm.from, flipped);
        const p1 = sqToBoardXY(fm.to, flipped);
        const u = f < sl.fE ? asymSmoothstep((f - sl.fS) / Math.max(1, sl.fDur), 1.35) : 1;
        tx = lerp(tx, lerp(p0.x, p1.x, u), 0.30);
        ty = lerp(ty, lerp(p0.y, p1.y, u), 0.30);
      }
      const breathe = 0.025 * Math.sin(((f - dropF) / 35) * Math.PI * 2);
      rawX[f] = tx;
      rawY[f] = ty;
      rawZ[f] = 1.38 + breathe;
      rawT[f] = 0.9 * Math.sin(((f - dropF) / 50) * Math.PI * 2);
    } else if (f < mateF && coilFS !== null) {
      // Tension push-in during final checkmate coil (h-file fully visible!)
      const cp = clamp((f - coilFS) / Math.max(1, mateF - coilFS), 0, 1);
      const fm = srcFinMvs[finN - 1];
      const pf = sqToBoardXY(fm.from, flipped);
      const pt = sqToBoardXY(fm.to, flipped);
      rawX[f] = (pf.x + pt.x + pK.x) / 3 + 0.35;
      rawY[f] = (pf.y + pt.y + pK.y) / 3;
      rawZ[f] = lerp(1.38, 1.52, easeInOutSine(cp));
      rawT[f] = lerp(0.0, -1.6, easeInOutSine(cp));
    } else {
      // Smooth continuous pullback starting RIGHT from 1.52 -> 0.98 (ZERO jump at mateF!)
      const pbStart = mateF + 4;
      const pbEnd = Math.min(outroStart - 6, mateF + 38);
      const p = clamp((f - pbStart) / Math.max(1, pbEnd - pbStart), 0, 1);
      const s = easeInOutSine(p);
      const fm = srcFinMvs[finN - 1];
      const pf = fm ? sqToBoardXY(fm.from, flipped) : pK;
      const pt = fm ? sqToBoardXY(fm.to, flipped) : pK;
      const startX = (pf.x + pt.x + pK.x) / 3 + 0.35;
      const startY = (pf.y + pt.y + pK.y) / 3;
      rawX[f] = lerp(startX, 4.0, s);
      rawY[f] = lerp(startY, 4.0, s);
      rawZ[f] = lerp(1.52, 0.98, s);
      rawT[f] = lerp(-1.6, 0.0, s);
    }
  }

  // Soft-clamp BEFORE smoothing so h-file/a-file fit cleanly without hard wall-slamming
  const scX = new Array(numFrames);
  const scY = new Array(numFrames);
  for (let f = 0; f < numFrames; f++) {
    const z = Math.max(1.0, rawZ[f]);
    const margin = Math.max(0, 4.0 - 4.0 / z);
    if (margin <= 1e-4) {
      scX[f] = 4.0;
      scY[f] = 4.0;
    } else {
      scX[f] = 4.0 + margin * Math.tanh((rawX[f] - 4.0) / (margin * 0.78));
      scY[f] = 4.0 + margin * Math.tanh((rawY[f] - 4.0) / (margin * 0.78));
    }
  }

  // 2-Pass Zero-Phase Gaussian smoothing -> C2-smooth camera velocity & acceleration
  let smX = gaussianSmooth1D(gaussianSmooth1D(scX, 9, 4.2), 6, 2.8);
  let smY = gaussianSmooth1D(gaussianSmooth1D(scY, 9, 4.2), 6, 2.8);
  let smZ = gaussianSmooth1D(gaussianSmooth1D(rawZ, 7, 3.2), 5, 2.4);
  let smT = gaussianSmooth1D(gaussianSmooth1D(rawT, 7, 3.2), 5, 2.4);

  // Deliberate Velocity-Edit Beat-Pump (NOT Gaussian-blurred so beat snaps stay razor-crisp!)
  const pumpZ = new Array(numFrames).fill(0);
  const pumpT = new Array(numFrames).fill(0);
  const usePump = Array.isArray(pumpBeats) && pumpBeats.length > 0;

  if (usePump) {
    for (let bi = 0; bi < pumpBeats.length; bi++) {
      const b = pumpBeats[bi];
      const dir = bi % 2 === 0 ? 1 : -1;
      const bNext = bi + 1 < pumpBeats.length ? pumpBeats[bi + 1] : null;
      const prevDir = bi > 0 ? ((bi - 1) % 2 === 0 ? 1 : -1) : 0;

      // Pre-beat anticipation zoom ramp (d = -7 .. -1)
      for (let d = -7; d <= -1; d++) {
        const ff = b + d;
        if (ff < 0 || ff >= outroStart) continue;
        const rp = (d + 8) / 7;
        pumpZ[ff] = Math.max(pumpZ[ff], 0.42 * Math.pow(rp, 2.1));
        if (bi > 0) {
          // Hold tail tilt cleanly and ease toward 0 on last 3 pre-beat frames for explosive reversal
          if (d <= -4) {
            pumpT[ff] = prevDir * 2.2;
          } else {
            const ep = (d + 4) / 3; // 0.33, 0.67, 1.0
            pumpT[ff] = lerp(prevDir * 2.2, 0.0, ep);
          }
        }
      }

      // On-beat snap-back (d = 0 .. 10)
      const holdMax = bNext !== null ? Math.min(10, bNext - b - 7) : 10;
      for (let d = 0; d <= holdMax; d++) {
        const ff = b + d;
        if (ff < 0 || ff >= outroStart) continue;
        pumpZ[ff] = d === 0 ? 0.0 : -0.04 * Math.sin((Math.min(d, 8) / 8) * Math.PI);
        if (d <= 4) {
          pumpT[ff] = dir * lerp(6.2, 6.8, Math.sin((d / 4) * Math.PI * 0.5));
        } else {
          const tp = (d - 4) / 6;
          pumpT[ff] = dir * lerp(6.8, 2.2, easeInOutSine(Math.min(1, tp)));
        }
      }

      // After final beat, smoothly return tilt to 0 before next move starts
      if (bi === pumpBeats.length - 1) {
        const easeEnd = Math.min(outroStart - 2, b + 16);
        const startF = b + holdMax + 1;
        for (let ff = startF; ff <= easeEnd; ff++) {
          const ep = clamp((ff - startF + 1) / Math.max(1, easeEnd - startF + 1), 0, 1);
          pumpT[ff] = dir * lerp(2.2, 0.0, easeInOutSine(ep));
        }
      }
    }
  } else {
    // Fallback gentle micro-punches when fxPack is off
    const addPunch = (fHit, ampZ, ampT, decay = 10) => {
      for (let d = -1; d <= decay; d++) {
        const ff = fHit + d;
        if (ff < 0 || ff >= outroStart) continue;
        const env = d < 0 ? 0.45 : Math.exp(-d / (decay * 0.42));
        pumpZ[ff] += ampZ * env;
        pumpT[ff] += ampT * Math.sin((Math.max(0, d) / Math.max(1, decay)) * Math.PI * 1.5) * Math.exp(-Math.max(0, d) / (decay * 0.5));
      }
    };
    addPunch(dropF, 0.052, 1.4, 10);
    addPunch(mateF, 0.055, -1.6, 11);
  }

  // Checkmate Velocity-Slam on mateF
  if (usePump && mateF > 10 && mateF < outroStart) {
    for (let d = -8; d <= -1; d++) {
      const ff = mateF + d;
      if (ff >= 0 && ff < outroStart) {
        pumpZ[ff] += 0.24 * Math.pow((d + 9) / 8, 1.8);
      }
    }
    for (let d = 0; d <= 16; d++) {
      const ff = mateF + d;
      if (ff >= 0 && ff < outroStart) {
        if (d <= 12) pumpZ[ff] = -0.06 * Math.exp(-d / 4.5);
        pumpT[ff] = d <= 2
          ? lerp(4.8, 5.1, d / 2)
          : lerp(5.1, 0.0, easeInOutSine((d - 2) / 14));
      }
    }
  }

  const cameraFrames = [];
  for (let f = 0; f < numFrames; f++) {
    // Keep full-board Mistake Text Match Cut dead-center via smooth 10f blend
    let mLock = 0;
    if (f >= 186 && f <= 282) {
      const aIn = clamp((f - 186) / 8, 0, 1);
      const aOut = clamp((282 - f) / 8, 0, 1);
      mLock = easeInOutSine(Math.min(aIn, aOut));
    }
    const zBase = lerp(smZ[f], 0.98, mLock) + pumpZ[f] * (1 - mLock);
    const z = clamp(zBase, 0.96, 1.84);
    const zCl = Math.max(1.0, z);
    const margin = Math.max(0, 4.0 - 4.0 / zCl);
    const rawFx = lerp(smX[f], 4.0, mLock);
    const rawFy = lerp(smY[f], 4.0, mLock);
    const fx = margin <= 1e-4 ? 4.0 : 4.0 + margin * Math.tanh((rawFx - 4.0) / (margin * 0.78));
    const fy = margin <= 1e-4 ? 4.0 : 4.0 + margin * Math.tanh((rawFy - 4.0) / (margin * 0.78));
    const tiltDeg = lerp(smT[f], 0.0, mLock) + pumpT[f] * (1 - mLock);

    cameraFrames.push({
      f,
      zoom: Number(z.toFixed(5)),
      tiltDeg: Number(tiltDeg.toFixed(4)),
      fx: Number(fx.toFixed(5)),
      fy: Number(fy.toFixed(5)),
      score: 1.0,
      src: 'retarget_procedural_v3',
    });
  }
  return cameraFrames;
}

function buildRetargetLightingFrames(numFrames, cameraFrames, spotTargets, flashFrames, outroStart, W, H) {
  const TILE = Math.min(W, H) / 8;
  const lightingFrames = {};
  const xs = Array.from({ length: 9 }, (_, i) => i / 8);
  const ys = Array.from({ length: 9 }, (_, i) => i / 8);

  for (let f = 0; f < numFrames; f++) {
    // Solid dark fade on final 3 frames
    if (f >= numFrames - 3) {
      const idx = f - (numFrames - 3);
      lightingFrames[String(f)] = { mode: 'solid', luma: Math.max(10, 16 - idx * 3) };
      continue;
    }

    let spot = null;
    for (const sp of spotTargets) {
      if (f >= sp.fStart && f <= sp.fEnd) {
        const p = (f - sp.fStart) / Math.max(1, sp.fEnd - sp.fStart);
        const env = Math.min(clamp((f - sp.fStart + 1) / 6, 0, 1), clamp((sp.fEnd - f + 1) / 5, 0, 1));
        const pt = sp.points ? sp.points[clamp(f - sp.fStart, 0, sp.points.length - 1)] : [sp.x, sp.y];
        const scr = projectBoardPointToNorm(pt[0], pt[1], cameraFrames[f], W, H, TILE);
        spot = { sx: scr.sx, sy: scr.sy, env: env * (0.55 + 0.45 * p) };
        break;
      }
    }

    let flash = null;
    for (const fl of flashFrames) {
      const d = f - fl.f;
      if (d >= 0 && d < fl.dur) {
        const env = Math.pow(1 - d / fl.dur, 1.8);
        const scr = projectBoardPointToNorm(fl.x, fl.y, cameraFrames[f], W, H, TILE);
        flash = { sx: scr.sx, sy: scr.sy, peak: fl.peak * env };
        break;
      }
    }

    let outroMul = 1.0;
    if (f >= outroStart) {
      const op = clamp((f - outroStart) / Math.max(1, (numFrames - 3) - outroStart), 0, 1);
      outroMul = lerp(1.0, 0.08, easeInOutSine(op));
    }

    const g = [];
    const s = flash ? [] : null;
    for (let ry = 0; ry < 9; ry++) {
      for (let rx = 0; rx < 9; rx++) {
        const dx = (xs[rx] - 0.5) * 2;
        const dy = (ys[ry] - 0.5) * 2;
        const r2 = dx * dx + dy * dy;
        let gv = 1.02 - 0.16 * r2;
        if (spot) {
          const sx = (xs[rx] - spot.sx) * 1.45;
          const sy = (ys[ry] - spot.sy) * (H > W ? 2.4 : 1.45);
          const sr2 = sx * sx + sy * sy;
          const targetG = 0.50 + 0.58 * Math.exp(-sr2 / 0.24);
          gv = lerp(gv, targetG, spot.env);
        }
        g.push(Number(clamp(gv * outroMul, 0.06, 1.12).toFixed(3)));
        if (s) {
          const fx = (xs[rx] - flash.sx) * 1.4;
          const fy = (ys[ry] - flash.sy) * (H > W ? 2.1 : 1.4);
          const sv = flash.peak * Math.exp(-(fx * fx + fy * fy) / 0.34) * outroMul;
          s.push(Number(clamp(sv, 0, 0.45).toFixed(3)));
        }
      }
    }

    lightingFrames[String(f)] = {
      mode: 'grid9',
      g,
      s,
      voidCenter: '#1b1d22',
      voidEdge: '#0e1014',
    };
  }
  return lightingFrames;
}

export function buildRetargetExactClonePayload(puzzle, tel, fps, fxPackName = 'none', audioMeta = null, aspect = '9:16') {
  const flipped = puzzle.perspective === 'b';
  const W = 1080;
  const H = aspect === '9:16' ? 1920 : 1080;
  const srcPreMvs = puzzle.preludeMoves || [];
  const srcFinMvs = puzzle.finishMoves || [];
  const miss = puzzle.missMove;
  const br = puzzle.brilliantMove;
  const fToT = (f) => Number((f / fps).toFixed(4));
  const pieceCode = (color, piece) => (color === 'w' ? 'w' : 'b') + String(piece).toUpperCase();
  const badgeSide = (sq) => (sqToBoardXY(sq, flipped).x >= 6.0 ? 'left' : 'right');

  const kicks = (Array.isArray(audioMeta?.kick_frames) && audioMeta.kick_frames.length >= 12)
    ? audioMeta.kick_frames
    : DEFAULT_KICKS;
  const dropF = (audioMeta?.drop_frame >= 295 && audioMeta?.drop_frame <= 340)
    ? audioMeta.drop_frame
    : 322;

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

  // --- 1. Beat/Kick-Locked Dynamic Schedule (zero dead holes!) ---
  const preN = srcPreMvs.length;
  const preSlots = [];
  if (preN === 4) {
    // Exact pocket lock to Batida intro kicks/beat: f25, f60, f95, f126
    const lands = [snapNearest(25, kicks), snapNearest(60, kicks), snapNearest(95, kicks), 126];
    const durs = [22, 24, 26, 22];
    for (let i = 0; i < 4; i++) {
      const fE = lands[i];
      const fDur = durs[i];
      preSlots.push({ fS: Math.max(2, fE - fDur), fE, fDur });
    }
  } else if (preN > 0) {
    const glideDur = clamp(Math.round(115 / preN - 6), 18, 26);
    for (let i = 0; i < preN; i++) {
      const ideal = 25 + (i * (126 - 25)) / Math.max(1, preN - 1);
      const fE = i === preN - 1 ? 126 : snapNearest(ideal, kicks.filter((k) => k >= 20 && k <= 122));
      const fS = Math.max(i === 0 ? 2 : preSlots[i - 1].fE + 4, fE - glideDur);
      preSlots.push({ fS, fE, fDur: Math.max(8, fE - fS) });
    }
  }

  // Miss move slow S-curve landing dead-on beat f174 (after 23f pullback f126..f149)
  const missFS = 149;
  const missFE = 174;
  const missRef = miss?.refutationLine?.[0] || null;
  const rwStart = missRef ? 239 : 185;
  const rwEnd = missRef ? 276 : 220;

  // 3-Stage Cinematic Windup f284 -> dropF (322)
  const windupFS = Math.max(278, dropF - 38);
  const pBr0 = br ? sqToBoardXY(br.from, flipped) : { x: 4, y: 4 };
  const pBr1 = br ? sqToBoardXY(br.to, flipped) : { x: 4, y: 4 };
  const evalWindup = br ? makeWindupEvaluator(pBr0, pBr1, windupFS, dropF) : null;

  // Post-drop finish schedule locked to kicks (NO 2.5s dead holes!)
  const finN = srcFinMvs.length;
  const finSlots = [];
  let coilFS = null;
  let mateF = dropF + 166;
  let outroStart = 534;
  let numFrames = 550;

  const postKicks = kicks.filter((k) => k >= dropF + 50);
  if (finN === 1) {
    coilFS = snapNearest(dropF + 70, postKicks); // ~392
    const fE = snapNearest(coilFS + 44, postKicks); // ~436
    finSlots.push({ fS: fE - 12, fE, coilFS, fDur: 12, isMateSlot: Boolean(srcFinMvs[0].isCheckmate) });
    mateF = fE;
    outroStart = mateF + 46;
    numFrames = outroStart + 16;
  } else if (finN === 2) {
    // Smothered Mate: Rxg8 f392->f418, cage f427->f448, coil f444->f476, Nf7# leap f476->f488!
    const f0S = snapNearest(392, postKicks);
    const f0E = snapNearest(418, postKicks);
    finSlots.push({ fS: f0S, fE: f0E, coilFS: null, fDur: Math.max(12, f0E - f0S), isMateSlot: false });

    coilFS = snapNearest(444, postKicks);
    const f1E = snapNearest(488, postKicks);
    const f1S = f1E - 12;
    finSlots.push({ fS: f1S, fE: f1E, coilFS, fDur: 12, isMateSlot: Boolean(srcFinMvs[1].isCheckmate) });
    mateF = f1E;
    outroStart = mateF + 46; // 534
    numFrames = outroStart + 16; // 550
  } else if (finN >= 3) {
    const startKick = snapNearest(392, postKicks);
    const lastKick = Math.min(558, snapNearest(558, postKicks));
    const step = (lastKick - startKick) / finN;
    for (let i = 0; i < finN - 1; i++) {
      const fE = snapNearest(startKick + (i + 1) * step, postKicks);
      const fDur = clamp(Math.round(step * 0.65), 14, 24);
      finSlots.push({ fS: Math.max(i === 0 ? dropF + 50 : finSlots[i - 1].fE + 4, fE - fDur), fE, coilFS: null, fDur, isMateSlot: false });
    }
    const prevEnd = finSlots[finN - 2].fE;
    coilFS = Math.max(prevEnd + 4, lastKick - 26);
    finSlots.push({ fS: lastKick - 12, fE: lastKick, coilFS, fDur: 12, isMateSlot: Boolean(srcFinMvs[finN - 1].isCheckmate) });
    mateF = lastKick;
    outroStart = mateF + 30;
    numFrames = outroStart + 13;
  }

  const toppleStart = snapNearest(mateF + 9, kicks.filter((k) => k > mateF + 4));
  const finStartF = finSlots[0]?.fS ?? 392;
  const pumpBeats = fxPackName === 'electric_cinema'
    ? [0, 17, 35, 53].map((d) => dropF + d).filter((bf) => bf <= finStartF - 12)
    : [];
  const beatPumpWindows = fxPackName === 'electric_cinema' ? [
    ...(pumpBeats.length > 0 ? [{
      label: 'brilliant_pump',
      fStart: Math.max(windupFS, dropF - 7),
      fEnd: Math.min(finStartF - 1, pumpBeats[pumpBeats.length - 1] + 12),
      minDz: 0.22,
      minDt: 4.0,
    }] : []),
    {
      label: 'mate_slam',
      fStart: Math.max(finStartF, mateF - 2),
      fEnd: Math.min(outroStart - 1, mateF + 8),
      minDz: 0.18,
      minDt: 3.0,
    },
  ] : [];

  const fenByFrame = {};
  const squareFxFrames = {};
  const badgeFrames = {};
  const pieceTracks = {};
  const hiddenSquaresByFrame = {};
  const events = [];
  const cues = [];

  const addHide = (f, sq) => {
    if (f < 0 || f >= numFrames || !sq) return;
    const k = String(f);
    if (!hiddenSquaresByFrame[k]) hiddenSquaresByFrame[k] = [];
    if (!hiddenSquaresByFrame[k].includes(sq)) hiddenSquaresByFrame[k].push(sq);
  };
  const addTrack = (f, obj) => {
    if (f < 0 || f >= numFrames) return;
    const k = String(f);
    if (!pieceTracks[k]) pieceTracks[k] = [];
    pieceTracks[k].push(obj);
  };
  const pushHl = (fS, fE, spec, fadeIn = 5, fadeOut = 7) => {
    const baseA = spec.alpha ?? 0.78;
    const lastF = fE === null ? numFrames - 1 : Math.min(numFrames - 1, fE);
    for (let f = Math.max(0, fS); f <= lastF; f++) {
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
    const endF = fOutE === null ? numFrames - 1 : Math.min(numFrames - 1, fOutE);
    for (let f = Math.max(0, fInS); f <= endF; f++) {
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

  // --- Base FEN per frame ---
  for (let f = 0; f < numFrames; f++) {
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
    } else if (f < finStartF && br) {
      activeFen = br.fenAfter;
    } else {
      activeFen = br ? br.fenAfter : puzzle.startFen;
      for (let i = 0; i < finN; i++) {
        if (f >= finSlots[i].fE) activeFen = srcFinMvs[i].fenAfter;
      }
    }
    fenByFrame[String(f)] = activeFen;
  }

  const fxTrails = [];
  const fxLasers = [];
  const fxImpacts = [];
  const fxAuras = [];
  const fxBolts = [];
  const fxSlashes = [];
  const fxRgbPulses = [];
  const fxCharges = [];
  const fxCageSquares = [];
  const spotTargets = [];
  const flashFrames = [];

  // --- 2. Prelude moves (true ease-in asymSmoothstep + sin^2 Knight lift) ---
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
    cues.push({ t: fToT(fE), label: `prelude_${mv.san}` });

    pushHl(fS, nextFS + 4, { sq: mv.from, r, g, b, alpha: 0.34, glowPx: 6 }, 5, 7);
    pushHl(fS, nextFS + 6, { sq: mv.to, r, g, b, alpha: 0.72, glowPx: 14 }, 5, 7);
    if (mv.inCheck && mv.kingInCheckSq) {
      pushHl(fE - 2, nextFS + 6, { sq: mv.kingInCheckSq, r: 235, g: 76, b: 84, alpha: 0.80, glowPx: 18 }, 4, 8);
      const checkers = findCheckingSquares(mv.fenAfter, mv.kingInCheckSq, mv.color);
      const laserSrcs = checkers.length ? checkers : [mv.to];
      laserSrcs.forEach((srcSq, ci) => {
        fxLasers.push({
          fStart: fE - 1, fEnd: nextFS + 6, from: srcSq, to: mv.kingInCheckSq,
          color: ci === 0 ? '#FF4D5A' : '#00F0FF', width: checkers.length > 1 ? 8 : 6, alpha: 0.92,
        });
      });
      fxImpacts.push({ f: fE, dur: 12, sq: mv.kingInCheckSq, color: '#FF4D5A', maxR: 205, lineW: 8 });
      if (checkers.length > 1) {
        fxAuras.push({ fStart: fE, fEnd: nextFS + 8, sq: mv.to, color: '#FF9838', radiusTile: 0.50, alpha: 0.90 });
        fxBolts.push({ fStart: fE - 1, fEnd: fE + 11, from: 'SKY', to: mv.kingInCheckSq, color: '#00E5FF', seed: 31 + i, segments: 13, jitterTile: 0.42 });
      }
    }

    pushBadge(fE - 2, fE + 6, nextFS + 1, nextFS + 8, {
      sq: mv.to, cls: mv.classification || 'best', side: badgeSide(mv.to),
    });

    for (let f = fS; f < fE; f++) {
      const p = (f - fS) / Math.max(1, fDur);
      const u = asymSmoothstep(p, 1.35);
      addHide(f, mv.from);
      if (mv.captured) {
        addHide(f, mv.to);
        if (f >= fE - 6) {
          const cp = (f - (fE - 6)) / 6;
          addTrack(f, {
            code: pieceCode(mv.color === 'w' ? 'b' : 'w', mv.captured),
            x: p1.x, y: p1.y, scale: lerp(1.0, 0.30, cp), rotDeg: lerp(0, 52, cp), alpha: 1.0 - cp,
          });
        } else {
          addTrack(f, { code: pieceCode(mv.color === 'w' ? 'b' : 'w', mv.captured), x: p1.x, y: p1.y, scale: 1.0, rotDeg: 0, alpha: 1.0 });
        }
      }
      const arc = isKnight ? knightArc(p) : 0;
      addTrack(f, {
        code: pieceCode(mv.color, mv.piece),
        x: lerp(p0.x, p1.x, u),
        y: lerp(p0.y, p1.y, u) - 0.24 * arc,
        scale: 1.0 + 0.14 * arc,
        rotDeg: 0, alpha: 1.0,
      });
    }
    fxTrails.push({
      fStart: fS, fEnd: fE - 1, from: mv.from, to: mv.to,
      color: mv.color === 'w' ? '#00E5FF' : '#3DF59C',
      ease: 'asym', pow: 1.35, isArc: isKnight, liftTile: 0.24, width: isKnight ? 18 : 15,
    });
  });

  // --- 3. Miss move + V3 Mistake + Ghost Refutation + Chrono Rewind ---
  // Cleanly retime Mistake typography alpha to f187..f281 from telemetry (or fallback)
  const srcMT = tel.mistakeTrack || {};
  const mistakeTrack = {
    ...srcMT,
    keyword: puzzle.keyword || 'Mistake',
  };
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
    cues.push({ t: fToT(missFE), label: `miss_${miss.san}` });
    events.push({
      type: 'mistakeMontage',
      tStart: fToT(srcMT.tStartFrame ?? 187),
      tEnd: fToT(srcMT.tEndFrame ?? 281),
      keyword: puzzle.keyword || 'Mistake',
      cutFrames: srcMT.cutFrames || [],
    });
    events.push({
      type: 'rewind', tStart: fToT(rwStart), tEnd: fToT(rwEnd),
      from: miss.to, to: miss.from, piece: miss.piece, color: miss.color, fenBeforeMiss: miss.fenBefore,
    });

    pushHl(missFS, rwEnd + 4, { sq: miss.from, r, g, b, alpha: 0.36, glowPx: 8 }, 5, 10);
    pushHl(missFS, rwEnd + 4, { sq: miss.to, r, g, b, alpha: 0.78, glowPx: 16 }, 5, 10);
    if (miss.kingInCheckSq) {
      pushHl(missFE - 2, rwEnd + 4, { sq: miss.kingInCheckSq, r: 235, g: 92, b: 96, alpha: 0.80, glowPx: 18 }, 4, 10);
    }
    // Fade miss X badge OUT right as Chrono Rewind starts (never orphaned on empty a8!)
    pushBadge(172, 179, rwStart - 5, rwStart + 1, {
      sq: miss.to, cls: miss.classification || 'miss', side: badgeSide(miss.to),
    });

    for (let f = missFS; f < missFE; f++) {
      const p = (f - missFS) / Math.max(1, missFE - missFS);
      const u = asymSmoothstep(p, 1.35);
      addHide(f, miss.from);
      addTrack(f, {
        code: pieceCode(miss.color, miss.piece),
        x: lerp(p0.x, p1.x, u), y: lerp(p0.y, p1.y, u), scale: 1.0, rotDeg: 0, alpha: 1.0,
      });
    }
    for (let f = rwStart; f < rwEnd; f++) {
      const p = (f - rwStart) / Math.max(1, rwEnd - rwStart);
      const u = easeInOutSine(p);
      addHide(f, miss.to);
      addTrack(f, {
        code: pieceCode(miss.color, miss.piece),
        x: lerp(p1.x, p0.x, u), y: lerp(p1.y, p0.y, u),
        scale: 1.0 + 0.08 * knightArc(p),
        rotDeg: -10 * Math.sin(Math.PI * p),
        alpha: 1.0,
      });
    }
    fxTrails.push({ fStart: missFS, fEnd: missFE - 1, from: miss.from, to: miss.to, color: '#FF4058', ease: 'asym', pow: 1.35, isArc: miss.piece === 'n', width: 18 });
    fxImpacts.push({ f: missFE, dur: 13, sq: miss.to, color: '#FF3048', maxR: 215, lineW: 8 });
    fxSlashes.push({ fStart: missFE - 1, fEnd: missFE + 10, sq: miss.to, color: '#FF3048', angleDeg: -38, spanTile: 1.65, width: 14 });
  }

  // --- 4. 3-Stage Cinematic Windup + Brilliant Drop (DEAD-ON dropF=322!) ---
  if (br && evalWindup) {
    const corr = br.corridorSquares || [br.from, br.to];
    events.push({
      type: 'giantWindup', tStart: fToT(windupFS), tEnd: fToT(dropF),
      from: br.from, to: br.to, piece: br.piece, color: br.color, corridorSquares: corr, fen: br.fenBefore,
    });
    const brBeats = pumpBeats.length > 0 ? pumpBeats : [dropF];
    events.push({
      type: 'brilliantDrop', t: fToT(dropF), tEnd: fToT(finStartF),
      san: br.san, from: br.from, to: br.to, piece: br.piece, color: br.color,
      captured: br.captured || null, inCheck: Boolean(br.inCheck), kingInCheckSq: br.kingInCheckSq || null,
      corridorSquares: corr, fenBefore: br.fenBefore, fenAfter: br.fenAfter,
      pulseBeats: brBeats.slice(1).map(fToT),
    });
    cues.push({ t: fToT(dropF), label: `brilliant_${br.san}` });

    corr.forEach((sq) => {
      pushHl(windupFS, dropF + 2, { sq, r: 82, g: 208, b: 207, alpha: 0.48, glowPx: 14 }, 6, 4);
    });
    const chargePts = [];
    for (let f = windupFS; f < dropF; f++) {
      const w = evalWindup(f);
      addHide(f, br.from);
      addTrack(f, {
        code: pieceCode(br.color, br.piece),
        x: w.x, y: w.y,
        scale: Number(w.scale.toFixed(4)),
        rotDeg: Number(w.rotDeg.toFixed(2)),
        alpha: 1.0,
      });
      if (f >= windupFS + 2 && f <= dropF - 4) chargePts.push([Number(w.x.toFixed(3)), Number(w.y.toFixed(3))]);
    }
    fxCharges.push({ fStart: windupFS + 2, fEnd: dropF - 4, points: chargePts, color: '#00F0FF' });
    spotTargets.push({ fStart: windupFS + 2, fEnd: dropF - 2, points: chargePts });
    brBeats.forEach((bf, bi) => {
      flashFrames.push({ f: bf, dur: 4, x: pBr1.x, y: pBr1.y, peak: bi === 0 ? 0.42 : 0.34 });
    });

    // Smooth landing settle f322..f327
    for (let f = dropF; f < dropF + 5; f++) {
      const sp = (f - dropF) / 5;
      addHide(f, br.to);
      addTrack(f, {
        code: pieceCode(br.color, br.piece),
        x: pBr1.x, y: pBr1.y,
        scale: Number(lerp(1.14, 1.0, easeOutCubic(sp)).toFixed(4)),
        rotDeg: 0, alpha: 1.0,
      });
    }
    pushHl(dropF, finStartF + 4, { sq: br.to, r: 82, g: 208, b: 207, alpha: 0.80, glowPx: 22 }, 3, 6);
    if (br.inCheck && br.kingInCheckSq) {
      pushHl(dropF, finStartF + 6, { sq: br.kingInCheckSq, r: 235, g: 98, b: 102, alpha: 0.82, glowPx: 22 }, 3, 8);
      fxLasers.push({ fStart: dropF, fEnd: finStartF, from: br.to, to: br.kingInCheckSq, color: '#00F0FF', width: 9, alpha: 0.95 });
      fxBolts.push({ fStart: dropF, fEnd: dropF + 12, from: br.to, to: br.kingInCheckSq, color: '#FFFFFF', seed: 47, segments: 10, jitterTile: 0.25 });
    }
    pushBadge(dropF, dropF + 7, finStartF + 2, finStartF + 8, { sq: br.to, cls: 'brilliant', side: badgeSide(br.to) });
    fxTrails.push({ fStart: windupFS, fEnd: dropF - 1, from: br.from, to: br.to, color: '#00F0FF', ease: 'pow', isArc: br.piece === 'n', width: 22 });
    fxImpacts.push({
      f: dropF, dur: 14, sq: br.to, starburst: true, rays: 18,
      color: '#00F0FF', colorA: 'rgba(255,255,255,0.82)', colorB: 'rgba(0,224,255,0.48)',
      maxR: 265, starR: 340, lineW: 10, alpha: 0.72,
    });
    // Beat-pump cyan ripples on Beats 1..3 so every kick pops!
    brBeats.slice(1).forEach((bf) => {
      fxImpacts.push({ f: bf, dur: 11, sq: br.to, color: '#00E5FF', maxR: 235, lineW: 8 });
    });
    fxAuras.push({ fStart: windupFS + 10, fEnd: dropF - 1, from: br.from, to: br.to, color: '#00F0FF', radiusTile: 0.54, alpha: 0.88 });
    fxAuras.push({ fStart: dropF, fEnd: finStartF - 2, sq: br.to, color: '#00F0FF', radiusTile: 0.48, alpha: 0.84 });
    fxBolts.push({ fStart: dropF - 1, fEnd: dropF + 14, from: 'SKY', to: br.to, color: '#00F0FF', seed: 19, segments: 15, jitterTile: 0.48 });
    if (brBeats.length >= 3) {
      fxBolts.push({ fStart: brBeats[2], fEnd: brBeats[2] + 9, from: 'SKY', to: br.to, color: '#00E5FF', seed: 53, segments: 13, jitterTile: 0.40 });
    }
    fxSlashes.push({ fStart: dropF - 1, fEnd: dropF + 11, sq: br.to, color: '#00F0FF', angleDeg: -42, spanTile: 2.0, width: 17 });
    brBeats.forEach((bf, bi) => {
      fxRgbPulses.push({ f: bf, dur: bi === 0 ? 6 : 5, shiftPx: bi === 0 ? 16 : 13 });
    });
  }

  // --- 5. Post-Drop Finish Moves (EXACT collision VFX + coil/leap mate + smother cage) ---
  srcFinMvs.forEach((fm, i) => {
    const { fS, fE, coilFS: cFS, fDur, isMateSlot } = finSlots[i];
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
    cues.push({ t: fToT(fE), label: isMate ? `mate_${fm.san}` : `finish_${fm.san}` });

    const hlEnd = isMate ? null : (nextFS ? nextFS + 4 : null);
    pushHl(fS, hlEnd, { sq: fm.from, r, g, b, alpha: 0.34, glowPx: 8 }, 4, 8);
    pushHl(isMate ? fE : fS, hlEnd, { sq: fm.to, r, g, b, alpha: 0.80, glowPx: 18 }, 4, 8);

    if (i === 0 && fm.captured) {
      // Capture collision VFX strictly aligned to ARRIVAL (fE-4 .. fE+10)!
      const capCode = pieceCode(fm.color === 'w' ? 'b' : 'w', fm.captured);
      for (let f = fE - 6; f < fE; f++) {
        const cp = clamp((f - (fE - 6)) / 6, 0, 1);
        addHide(f, fm.to);
        addTrack(f, {
          code: capCode, x: p1.x, y: p1.y,
          scale: Number(lerp(1.0, 0.28, easeOutCubic(cp)).toFixed(4)),
          rotDeg: Number(lerp(0, 72, easeOutCubic(cp)).toFixed(2)),
          alpha: Number((1.0 - cp).toFixed(4)),
        });
      }
      fxSlashes.push({ fStart: fE - 1, fEnd: fE + 10, sq: fm.to, color: '#42F59E', angleDeg: 35, spanTile: 1.85, width: 16 });
      fxBolts.push({ fStart: fE - 1, fEnd: fE + 10, from: fm.from, to: fm.to, color: '#45F5A2', seed: 61, segments: 12, jitterTile: 0.34 });
      fxImpacts.push({ f: fE, dur: 13, sq: fm.to, color: '#42F59E', maxR: 220, lineW: 9 });
      // Smother cage highlights around trapped King after Rook blocks g8!
      const lastMateSq = srcFinMvs[finN - 1]?.kingInCheckSq || puzzle.finalMate?.matedKingSq;
      if (lastMateSq && finN === 2) {
        const cageSqs = findSmotherCageSquares(fm.fenAfter, lastMateSq, fm.color);
        for (const sq of cageSqs) {
          fxCageSquares.push({ fStart: fE + 9, fEnd: (coilFS ?? fE + 25) + 4, sq, color: sq === lastMateSq ? '#FF4058' : '#FFD84A' });
        }
      }
    }

    if (cFS !== null && isMateSlot) {
      // Golden Coil Charge-Up (NO upside-down 360 spin!)
      const cSpan = Math.max(1, fS - cFS);
      for (let f = cFS; f < fS; f++) {
        const cp = (f - cFS) / cSpan;
        const vib = 0.010 + 0.040 * cp;
        addHide(f, fm.from);
        addTrack(f, {
          code: pieceCode(fm.color, fm.piece),
          x: p0.x + Math.sin(f * 2.5) * vib,
          y: p0.y + Math.cos(f * 3.1) * vib,
          scale: Number(lerp(1.0, 1.48, easeInOutSine(cp)).toFixed(4)),
          rotDeg: Number(lerp(0, -22, easeInOutSine(cp)).toFixed(2)),
          alpha: 1.0,
        });
      }
      fxCharges.push({ fStart: cFS, fEnd: fS - 1, sq: fm.from, color: '#FFD84A' });
      spotTargets.push({ fStart: cFS, fEnd: fS + 6, x: p0.x, y: p0.y });
      fxAuras.push({ fStart: cFS, fEnd: fS - 1, sq: fm.from, color: '#FFD84A', radiusTile: 0.56, alpha: 0.92 });

      // Explosive 12f Leap (no upside-down flip: -22° -> +12° -> 0°, lands smoothly onto fE)
      for (let f = fS; f < fE; f++) {
        const p = clamp((f - fS) / Math.max(1, fDur - 0.65), 0, 1);
        const u = Math.pow(p, 1.55);
        const arc = isKnight ? knightArc(p) : 0;
        const rot = p < 0.55 ? lerp(-22, 12, easeInOutSine(p / 0.55)) : lerp(12, 0, easeInOutSine((p - 0.55) / 0.45));
        addHide(f, fm.from);
        addTrack(f, {
          code: pieceCode(fm.color, fm.piece),
          x: lerp(p0.x, p1.x, u),
          y: lerp(p0.y, p1.y, u) - 0.32 * arc,
          scale: Number(lerp(1.48, 1.08, u).toFixed(4)),
          rotDeg: Number(rot.toFixed(2)),
          alpha: 1.0,
        });
      }
      fxAuras.push({ fStart: fS, fEnd: fE - 1, from: fm.from, to: fm.to, color: '#FFD84A', radiusTile: 0.52, alpha: 0.92 });
      fxTrails.push({ fStart: fS, fEnd: fE - 1, from: fm.from, to: fm.to, color: '#FFD84A', ease: 'pow', isArc: isKnight, liftTile: 0.32, width: 22 });
    } else {
      for (let f = fS; f < fE; f++) {
        const p = (f - fS) / Math.max(1, fDur);
        const u = asymSmoothstep(p, 1.35);
        const arc = isKnight ? knightArc(p) : 0;
        addHide(f, fm.from);
        addTrack(f, {
          code: pieceCode(fm.color, fm.piece),
          x: lerp(p0.x, p1.x, u),
          y: lerp(p0.y, p1.y, u) - 0.24 * arc,
          scale: 1.0 + 0.14 * arc,
          rotDeg: 0, alpha: 1.0,
        });
      }
      fxTrails.push({ fStart: fS, fEnd: fE - 1, from: fm.from, to: fm.to, color: fm.color === 'w' ? '#00E5FF' : '#3DF59C', ease: 'asym', pow: 1.35, isArc: isKnight, liftTile: 0.24, width: 17 });
    }

    if (isMate) {
      flashFrames.push({ f: fE, dur: 4, x: p1.x, y: p1.y, peak: 0.36 });
      for (let f = fE; f < fE + 5; f++) {
        const sp = (f - fE) / 5;
        addHide(f, fm.to);
        addTrack(f, {
          code: pieceCode(fm.color, fm.piece),
          x: p1.x, y: p1.y,
          scale: Number(lerp(1.08, 1.0, easeOutCubic(sp)).toFixed(4)),
          rotDeg: 0, alpha: 1.0,
        });
      }
      pushBadge(fE, fE + 7, null, null, { sq: fm.to, cls: fm.classification || 'best', side: badgeSide(fm.to) });
      fxAuras.push({ fStart: fE, fEnd: outroStart - 1, sq: fm.to, color: '#FFD84A', radiusTile: 0.46, alpha: 0.80 });
      fxImpacts.push({
        f: fE, dur: 13, sq: fm.to, starburst: true, rays: 18,
        color: '#FFD84A', colorA: 'rgba(255,248,200,0.88)', colorB: 'rgba(62,245,155,0.48)',
        maxR: 280, starR: 360, lineW: 10, alpha: 0.76,
      });
      fxRgbPulses.push({ f: fE, dur: 7, shiftPx: 16 });

      if (fm.kingInCheckSq) {
        const kSq = fm.kingInCheckSq;
        const kPt = sqToBoardXY(kSq, flipped);
        const toppleDir = kPt.x >= 6.0 ? -1 : 1;
        events.push({
          type: 'kingTopple', tStart: fToT(toppleStart), tEnd: fToT(numFrames),
          kingSq: kSq, kingColor: fm.color === 'w' ? 'b' : 'w',
        });
        pushHl(fE, null, { sq: kSq, r: 224, g: 58, b: 64, alpha: 0.86, glowPx: 24 }, 3, 0);
        fxLasers.push({ fStart: fE, fEnd: outroStart - 1, from: fm.to, to: kSq, color: '#FFD84A', width: 9, alpha: 0.96 });
        fxBolts.push({ fStart: fE, fEnd: fE + 15, from: 'SKY', to: kSq, color: '#FFD84A', seed: 73, segments: 16, jitterTile: 0.46 });
        fxBolts.push({ fStart: fE, fEnd: fE + 12, from: fm.to, to: kSq, color: '#00F0FF', seed: 89, segments: 10, jitterTile: 0.28 });
        fxSlashes.push({ fStart: fE, fEnd: fE + 11, sq: kSq, color: '#FFD84A', angleDeg: -38, spanTile: 2.1, width: 17 });
        fxSlashes.push({ fStart: fE + 1, fEnd: fE + 12, sq: kSq, color: '#FFFFFF', angleDeg: 48, spanTile: 1.85, width: 13 });
        fxImpacts.push({ f: toppleStart, dur: 14, sq: kSq, color: '#FF4058', maxR: 250, lineW: 10 });
        fxRgbPulses.push({ f: toppleStart, dur: 6, shiftPx: 9 });

        for (let f = toppleStart; f < numFrames; f++) {
          const tp = clamp((f - toppleStart) / 18.0, 0, 1);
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
      const bOutS = coilFS ? Math.min(coilFS + 8, fE + 34) : fE + 34;
      pushBadge(fE - 1, fE + 6, bOutS, bOutS + 7, {
        sq: fm.to, cls: fm.classification || 'best', side: badgeSide(fm.to),
      });
      if (fm.inCheck && fm.kingInCheckSq) {
        pushHl(fE - 2, nextFS ? nextFS + 6 : null, { sq: fm.kingInCheckSq, r: 224, g: 72, b: 72, alpha: 0.82, glowPx: 18 }, 4, 8);
        fxLasers.push({ fStart: fE - 1, fEnd: nextFS ? nextFS + 6 : mateF, from: fm.to, to: fm.kingInCheckSq, color: '#FF4D5A', width: 7, alpha: 0.92 });
      }
    }
  });

  // --- 6. C2-Smooth Procedural Camera + Clean Lighting/Bars/Blur ---
  const cameraFrames = buildSmoothRetargetCamera(numFrames, {
    preSlots, srcPreMvs, missFS, missFE, miss, windupFS, dropF, br, evalWindup,
    finSlots, srcFinMvs, coilFS, mateF, outroStart,
  }, puzzle, flipped, kicks, fxPackName === 'electric_cinema' ? pumpBeats : []);

  const lightingFrames = buildRetargetLightingFrames(numFrames, cameraFrames, spotTargets, flashFrames, outroStart, W, H);

  const barFrames = {};
  for (let f = dropF; f < outroStart; f++) {
    const aIn = clamp((f - dropF + 1) / 6, 0, 1);
    const aOut = clamp((outroStart - f) / 10, 0, 1);
    const colorHex = f >= mateF ? '#FFD84A' : f >= finStartF ? '#38EE8A' : '#14C8C8';
    barFrames[String(f)] = {
      widthFrac: Number(easeOutCubic(Math.min(aIn, aOut)).toFixed(3)),
      heightPx: 5,
      alpha: Number(Math.min(aIn, aOut).toFixed(3)),
      colorHex,
    };
  }

  // Velocity-edit directional slam blur strictly on beat-pump kicks & checkmate (tearAmp=0)
  const blurFrames = {};
  if (fxPackName === 'electric_cinema') {
    pumpBeats.forEach((bf, bi) => {
      const ang = bi % 2 === 0 ? 14 : 166;
      const lens = bi === 0 ? [110, 74, 42, 20, 9] : [92, 62, 42, 20, 9];
      lens.forEach((len, d) => {
        if (bf + d < outroStart) {
          blurFrames[String(bf + d)] = { lengthPx: len, angleDeg: ang, tearAmp: 0 };
        }
      });
    });
    [78, 46, 22, 9].forEach((len, d) => {
      if (mateF + d < outroStart) {
        blurFrames[String(mateF + d)] = { lengthPx: len, angleDeg: -28, tearAmp: 0 };
      }
    });
  }

  let fxPack = null;
  if (fxPackName === 'electric_cinema') {
    const lastFin = srcFinMvs[finN - 1];
    const mateKingSq = lastFin?.kingInCheckSq || puzzle.finalMate?.matedKingSq || 'h8';
    fxPack = {
      preset: 'electric_cinema',
      phases: { missStart: missFS, windupStart: windupFS, dropFrame: dropF, finishStart: finStartF, mateFrame: mateF, outroStart },
      beatPulses: [...pumpBeats, finStartF, mateF, toppleStart],
      beatPumpWindows,
      windup: br ? {
        fStart: windupFS, fEnd: dropF, from: br.from, to: br.to,
        corridorSquares: br.corridorSquares || [br.from, br.to], color: '#00F0FF',
      } : null,
      charges: fxCharges,
      cageSquares: fxCageSquares,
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
      shatter: { fStart: mateF, fEnd: outroStart - 1, sq: mateKingSq, seed: 19, rays: 18, rings: 3, shards: 28 },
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
    lightingFrames,
    blurFrames,
    barFrames,
    mistakeTrack,
    outroFrames: {},
  };
  if (fxPack) ecObj.fxPack = fxPack;

  return {
    numFrames,
    dropF,
    mateF,
    outroStart,
    events,
    cues,
    hardCutT: fToT(outroStart),
    previewTimes: [
      fToT(preSlots[0]?.fS + 10 || 16),
      fToT(preSlots[2]?.fE + 2 || 97),
      fToT(missFS + 8),
      fToT(210),
      fToT(256),
      fToT(windupFS + 22),
      fToT(dropF),
      fToT(finSlots[0]?.fE || 418),
      fToT(Math.min(numFrames - 20, (coilFS ?? 444) + 18)),
      fToT(mateF - 6),
      fToT(mateF + 2),
      fToT(Math.min(outroStart - 6, toppleStart + 16)),
    ],
    exactClone: ecObj,
    cameraFrames,
  };
}
