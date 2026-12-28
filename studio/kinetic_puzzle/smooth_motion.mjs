/**
 * studio/kinetic_puzzle/smooth_motion.mjs
 *
 * Deterministic Disney-grade chess physics & kinematics for Hyper-Neon V2:
 *   - 4-point Catmull-Rom spline camera smoothing (preserves hard cuts cleanly)
 *   - Anticipation coil, exponential speed-graph flight, parabolic Z-lift arc,
 *     velocity lean, directional squash/stretch, 5-sample velocity smear ghosts
 *   - Damped harmonic spring landing settle + 4-neighbor tile recoil ripple
 * Zero Math.random() calls — 100% deterministic across parallel Chromium workers.
 */

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

function catmullRom(p0, p1, p2, p3, u) {
  const u2 = u * u;
  const u3 = u2 * u;
  return 0.5 * (
    (2 * p1) +
    (-p0 + p2) * u +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * u3
  );
}

function isJump(a, b) {
  if (!a || !b) return true;
  return Math.abs((b.tiltDeg || 0) - (a.tiltDeg || 0)) > 10 || Math.abs((b.zoom || 1) - (a.zoom || 1)) > 0.6;
}

/**
 * 4-point Catmull-Rom camera interpolation across CV-tracked cameraFrames.
 * Respects hardCutSet and abrupt beat-slam jumps so cuts stay razor-sharp while glides turn silky smooth.
 */
export function sampleCameraSmooth(cameraFrames, t, fps, hardCutSet) {
  if (!Array.isArray(cameraFrames) || cameraFrames.length === 0) {
    return { zoom: 1, fx: 4, fy: 4, tiltDeg: 0 };
  }
  const n = cameraFrames.length;
  const fFloat = clamp(t * fps, 0, n - 1);
  const i1 = Math.floor(fFloat);
  const i2 = Math.min(n - 1, i1 + 1);
  const u = fFloat - i1;

  const p1 = cameraFrames[i1];
  const p2 = cameraFrames[i2];
  if (i1 === i2 || u < 1e-4 || hardCutSet.has(i2) || isJump(p1, p2)) {
    return { zoom: p1.zoom, fx: p1.fx, fy: p1.fy, tiltDeg: p1.tiltDeg || 0 };
  }

  const i0 = Math.max(0, i1 - 1);
  const i3 = Math.min(n - 1, i2 + 1);
  const rawP0 = cameraFrames[i0];
  const rawP3 = cameraFrames[i3];

  const p0 = (hardCutSet.has(i1) || isJump(rawP0, p1)) ? p1 : rawP0;
  const p3 = (hardCutSet.has(i3) || isJump(p2, rawP3)) ? p2 : rawP3;

  return {
    zoom: clamp(catmullRom(p0.zoom, p1.zoom, p2.zoom, p3.zoom, u), 0.72, 4.2),
    fx: catmullRom(p0.fx, p1.fx, p2.fx, p3.fx, u),
    fy: catmullRom(p0.fy, p1.fy, p2.fy, p3.fy, u),
    tiltDeg: catmullRom(p0.tiltDeg || 0, p1.tiltDeg || 0, p2.tiltDeg || 0, p3.tiltDeg || 0, u),
  };
}

function expSpeedGraph(s) {
  const c = clamp(s, 0, 1);
  // Crisp explosive launch + silky exponential deceleration (Alight Motion speed graph)
  const k = 8.4;
  return (1 - Math.pow(2, -k * c)) / (1 - Math.pow(2, -k));
}

function sampleSinglePose(p0, p1, rawP, opts) {
  const isDrop = Boolean(opts.isDrop);
  const isRewind = Boolean(opts.isRewind);
  const dx = p1.cx - p0.cx;
  const dy = p1.cy - p0.cy;
  const dist = Math.max(1, Math.hypot(dx, dy));
  const ux = dx / dist;
  const uy = dy / dist;
  const flightAngle = Math.atan2(dy, dx);
  const anticEnd = opts.anticipate === false || isRewind ? 0 : (isDrop ? 0.08 : 0.14);

  if (rawP < anticEnd) {
    const a = rawP / Math.max(1e-4, anticEnd);
    const coil = Math.sin(a * Math.PI * 0.5);
    const backDist = (isDrop ? 16 : 9) * coil;
    return {
      x: p0.cx - ux * backDist,
      y: p0.cy - uy * backDist,
      liftPx: 0,
      scaleX: 1 + 0.075 * coil,
      scaleY: 1 - 0.075 * coil,
      rotRad: -0.07 * Math.sign(dx || 1) * coil,
      flightAngle,
      stretch: 1,
      squash: 1,
      speedNorm: 0,
      shadowScale: 1 + 0.04 * coil,
      shadowAlpha: 0.30,
    };
  }

  const s = clamp((rawP - anticEnd) / Math.max(1e-4, 1 - anticEnd), 0, 1);
  const u = isRewind ? (1 - Math.pow(1 - s, 3)) : expSpeedGraph(s);
  const eps = 0.025;
  const uPrev = isRewind ? (1 - Math.pow(1 - Math.max(0, s - eps), 3)) : expSpeedGraph(Math.max(0, s - eps));
  const uNext = isRewind ? (1 - Math.pow(1 - Math.min(1, s + eps), 3)) : expSpeedGraph(Math.min(1, s + eps));
  const du = Math.max(0, (uNext - uPrev) / (Math.max(1e-4, Math.min(1, s + eps) - Math.max(0, s - eps))));
  const speedNorm = clamp(du / 4.2, 0, 1);

  const arcMax = isDrop ? 28 : (isRewind ? 12 : 19);
  const liftPx = Math.sin(u * Math.PI) * arcMax;
  const leanDeg = clamp((dx / dist) * speedNorm * 13, -14, 14) + (isDrop ? (1 - u) * 22 : 0);

  return {
    x: lerp(p0.cx, p1.cx, u),
    y: lerp(p0.cy, p1.cy, u),
    liftPx,
    scaleX: 1 + (isDrop ? 0.14 : 0.09) * speedNorm,
    scaleY: 1 - (isDrop ? 0.08 : 0.05) * speedNorm,
    rotRad: (leanDeg * Math.PI) / 180,
    flightAngle,
    stretch: 1 + speedNorm * (isDrop ? 0.22 : 0.14),
    squash: 1 - speedNorm * 0.06,
    speedNorm,
    shadowScale: lerp(1.0, 0.72, liftPx / Math.max(1, arcMax)),
    shadowAlpha: lerp(0.32, 0.12, liftPx / Math.max(1, arcMax)),
  };
}

/**
 * Evaluates full Disney flight kinematics + 5-sample velocity smear after-images.
 */
export function evalPieceFlight(p0, p1, rawP, opts = {}) {
  const p = clamp(rawP, 0, 1);
  const cur = sampleSinglePose(p0, p1, p, opts);
  const ghosts = [];

  if (cur.speedNorm > 0.12) {
    const count = 5;
    for (let i = count; i >= 1; i--) {
      const gp = p - i * 0.036;
      if (gp <= 0.01) continue;
      const gPose = sampleSinglePose(p0, p1, gp, opts);
      const fade = 1 - i / (count + 1);
      ghosts.push({
        x: gPose.x,
        y: gPose.y - gPose.liftPx,
        scaleX: gPose.scaleX,
        scaleY: gPose.scaleY,
        rotRad: gPose.rotRad,
        alpha: fade * fade * 0.42 * cur.speedNorm,
      });
    }
  }

  return { ...cur, ghosts };
}

/**
 * Damped harmonic spring landing settle + micro tile recoil envelope.
 */
export function evalLandingSpring(postLandSec, opts = {}) {
  if (postLandSec < 0 || postLandSec > 0.28) {
    return { active: false, scaleX: 1, scaleY: 1, rotOffset: 0, tileRecoilScale: 1, rippleProgress: -1 };
  }
  const dt = clamp(postLandSec, 0, 0.28);
  const amp = opts.isBig ? 1.35 : 1.0;
  const imp = Math.exp(-16.5 * dt) * Math.cos(28 * dt) * amp;
  const osc = Math.exp(-13.5 * dt) * Math.sin(34 * dt) * amp;
  return {
    active: true,
    scaleX: 1 + 0.125 * imp,
    scaleY: 1 - 0.115 * imp,
    rotOffset: 0.032 * osc,
    tileRecoilScale: 1 - 0.065 * Math.exp(-20 * dt),
    rippleProgress: dt / 0.28,
  };
}

/**
 * Micro neon ripple pulsing outward across the 4 orthogonally adjacent squares on landing.
 */
export function drawTileRecoilGrid(ctx, sq, postLandSec, TILE, sqToBoardXY, accentColor = '#00F5FF') {
  if (!sq || postLandSec < 0 || postLandSec > 0.26) return;
  const p = postLandSec / 0.26;
  const alpha = Math.pow(1 - p, 1.45) * 0.56;
  const center = sqToBoardXY(sq);
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  ctx.save();
  ctx.strokeStyle = accentColor;
  ctx.lineWidth = Math.max(1.2, 4.0 * (1 - p));
  ctx.globalAlpha = alpha;
  for (const [dx, dy] of dirs) {
    const bx = center.bx + dx;
    const by = center.by + dy;
    if (bx < 0 || bx > 7 || by < 0 || by > 7) continue;
    const pad = 4 + p * 8;
    ctx.strokeRect(bx * TILE + pad, by * TILE + pad, TILE - pad * 2, TILE - pad * 2);
  }
  ctx.restore();
}
