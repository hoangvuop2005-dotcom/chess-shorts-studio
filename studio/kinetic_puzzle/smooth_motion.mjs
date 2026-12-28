/**
 * studio/kinetic_puzzle/smooth_motion.mjs
 *
 * Deterministic silky-smooth chess kinematics & badge curves for Hyper-Neon V4:
 *   - 4-point Catmull-Rom spline camera smoothing (preserves hard cuts cleanly)
 *   - Alight Motion cubicBezier(0.36, 0.0, 0.18, 1.0) glide curve for pieces
 *   - Clean plane glides for normal pawns/kings (no floating arc, no oval sticker)
 *   - Slow, silky monotonic badge bloom + spin-in + lead-in halo + smooth spin-out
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

/**
 * Exact 1D cubic Bezier easing solver via 5-iteration Newton-Raphson (with safe clamp).
 */
export function cubicBezier(x1, y1, x2, y2, s) {
  const x = clamp(s, 0, 1);
  if (x <= 0) return 0;
  if (x >= 1) return 1;

  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;

  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;

  const sampleX = (u) => ((ax * u + bx) * u + cx) * u;
  const sampleDX = (u) => (3 * ax * u + 2 * bx) * u + cx;
  const sampleY = (u) => ((ay * u + by) * u + cy) * u;

  let u = x;
  for (let i = 0; i < 5; i++) {
    const err = sampleX(u) - x;
    const dx = sampleDX(u);
    if (Math.abs(err) < 1e-5) break;
    if (Math.abs(dx) < 1e-5) break;
    u = clamp(u - err / dx, 0, 1);
  }
  return sampleY(u);
}

function easeInOutSmooth(c) {
  return cubicBezier(0.42, 0.0, 0.22, 1.0, clamp(c, 0, 1));
}

/**
 * Silky unhurried S-curve glide: smooth acceleration from rest, even cruise, soft settle (zero teleport jump!).
 */
function smoothGlide(s) {
  return cubicBezier(0.42, 0.0, 0.22, 1.0, clamp(s, 0, 1));
}

function sampleSinglePose(p0, p1, rawP, opts) {
  const isDrop = Boolean(opts.isDrop);
  const isRewind = Boolean(opts.isRewind);
  const isPawn = Boolean(opts.isPawn);
  const dx = p1.cx - p0.cx;
  const dy = p1.cy - p0.cy;
  const dist = Math.max(1, Math.hypot(dx, dy));
  const flightAngle = Math.atan2(dy, dx);

  const s = clamp(rawP, 0, 1);
  const u = isRewind ? easeInOutSmooth(s) : smoothGlide(s);

  const eps = 0.03;
  const s0 = Math.max(0, s - eps);
  const s1 = Math.min(1, s + eps);
  const u0 = isRewind ? easeInOutSmooth(s0) : smoothGlide(s0);
  const u1 = isRewind ? easeInOutSmooth(s1) : smoothGlide(s1);
  const du = Math.max(0, (u1 - u0) / Math.max(1e-4, s1 - s0));
  const speedNorm = clamp(du / 2.2, 0, 1);

  if (isDrop) {
    const arcMax = 10;
    const liftPx = Math.sin(u * Math.PI) * arcMax;
    const leanDeg = clamp((dx / dist) * speedNorm * 4.5, -5, 5) + (1 - u) * 14;
    return {
      x: lerp(p0.cx, p1.cx, u),
      y: lerp(p0.cy, p1.cy, u),
      liftPx,
      scaleX: 1 + 0.05 * speedNorm,
      scaleY: 1 - 0.03 * speedNorm,
      rotRad: (leanDeg * Math.PI) / 180,
      flightAngle,
      stretch: 1 + speedNorm * 0.07,
      squash: 1 - speedNorm * 0.02,
      speedNorm,
      shadowScale: lerp(1.0, 0.86, liftPx / arcMax),
      shadowAlpha: lerp(0.26, 0.14, liftPx / arcMax),
    };
  }

  // Normal glides & rewinds stay flat and crisp on the board plane (zero detached oval sticker!)
  const leanDeg = (isRewind || isPawn) ? 0 : clamp((dx / dist) * speedNorm * 2.5, -2.5, 2.5);
  return {
    x: lerp(p0.cx, p1.cx, u),
    y: lerp(p0.cy, p1.cy, u),
    liftPx: 0,
    scaleX: 1,
    scaleY: 1,
    rotRad: (leanDeg * Math.PI) / 180,
    flightAngle,
    stretch: 1,
    squash: 1,
    speedNorm,
    shadowScale: 1,
    shadowAlpha: 0,
  };
}

/**
 * Evaluates silky piece flight + subtle close 3-sample optical smear trail.
 */
export function evalPieceFlight(p0, p1, rawP, opts = {}) {
  const p = clamp(rawP, 0, 1);
  const cur = sampleSinglePose(p0, p1, p, opts);
  const ghosts = [];

  if (cur.speedNorm > 0.35) {
    const count = 3;
    for (let i = count; i >= 1; i--) {
      const gp = p - i * 0.022;
      if (gp <= 0.01) continue;
      const gPose = sampleSinglePose(p0, p1, gp, opts);
      const fade = 1 - i / (count + 1);
      ghosts.push({
        x: gPose.x,
        y: gPose.y - gPose.liftPx,
        scaleX: gPose.scaleX,
        scaleY: gPose.scaleY,
        rotRad: gPose.rotRad,
        alpha: fade * fade * 0.11 * cur.speedNorm,
      });
    }
  }

  return { ...cur, ghosts };
}

/**
 * Subtle landing cushion strictly for major hero impacts (brilliantDrop / promotion).
 * Regular pawn and king glides settle dead-clean with zero wobble.
 */
export function evalLandingSpring(postLandSec, opts = {}) {
  if (!opts.isBig || postLandSec < 0 || postLandSec > 0.18) {
    return { active: false, scaleX: 1, scaleY: 1, rotOffset: 0, tileRecoilScale: 1, rippleProgress: -1 };
  }
  const dt = clamp(postLandSec, 0, 0.18);
  const imp = Math.exp(-19 * dt) * Math.cos(24 * dt) * 1.15;
  return {
    active: true,
    scaleX: 1 + 0.045 * imp,
    scaleY: 1 - 0.042 * imp,
    rotOffset: 0,
    tileRecoilScale: 1,
    rippleProgress: dt / 0.18,
  };
}

/**
 * Slow, silky Chess.com classification badge curve matching REF:
 *   - Monotonic ease-out bloom scale 0 -> 1 (~16f / 0.54s, ZERO backOut snap/overshoot)
 *   - Clockwise spin-in -135° -> 0°
 *   - Lead-in glowing halo ring expands gently ahead of badge core
 *   - Overlapping smooth fade + clockwise spin-out exit
 */
export function evalSmoothBadge(adjAge, fadeOutAge = null, opts = {}) {
  const revealSec = Math.max(0.05, opts.revealSec ?? 0.54);
  const fadeOutSec = Math.max(0.05, opts.fadeOutSec ?? 0.34);
  if (adjAge < 0) return { visible: false };

  const rp = clamp(adjAge / revealSec, 0, 1);
  let scale = 1 - Math.pow(1 - rp, 2.75);
  let rotRad = (-135 * Math.PI / 180) * Math.pow(1 - rp, 2.35);
  let alpha = clamp(adjAge / Math.min(0.14, revealSec * 0.32), 0, 1);

  const ringP = clamp(adjAge / Math.min(0.36, revealSec * 0.72), 0, 1);
  let ringScale = lerp(0.38, 1.30, 1 - Math.pow(1 - ringP, 2.5));
  let ringAlpha = clamp(adjAge / 0.08, 0, 1) * lerp(0.72, 0.50, ringP);

  if (fadeOutAge != null && fadeOutAge >= 0) {
    const ep = clamp(fadeOutAge / fadeOutSec, 0, 1);
    if (ep >= 1) return { visible: false };
    const exitEase = ep * ep * (3 - 2 * ep);
    scale *= (1 - exitEase);
    rotRad += (85 * Math.PI / 180) * exitEase;
    alpha *= (1 - exitEase);
    ringAlpha *= (1 - exitEase);
    ringScale *= lerp(1.0, 0.45, exitEase);
  }

  return { visible: true, scale, rotRad, alpha, ringScale, ringAlpha, revealP: rp };
}

/**
 * Deterministic multi-axis impact camera jolt, directional blur vector, strobe flash,
 * neon bloom, and scanline tear profile across df = 0..7 frames on beat-hit slams.
 * Zero Math.random() calls.
 */
const JOLT_KEYS = [
  { dZoom: 0.30,  sx:  58, sy: -28, dRotDeg: -11.0, blurAngleDeg:   0, blurStrength: 0.92, flashAlpha: 0.48, neonFlashAlpha: 0.30, tearAmp: 64 },
  { dZoom: 0.22,  sx: -82, sy:  46, dRotDeg:  16.5, blurAngleDeg: -38, blurStrength: 0.85, flashAlpha: 0.22, neonFlashAlpha: 0.26, tearAmp: 54 },
  { dZoom: 0.10,  sx:  68, sy: -38, dRotDeg: -13.0, blurAngleDeg:  10, blurStrength: 0.68, flashAlpha: 0.10, neonFlashAlpha: 0.18, tearAmp: 42 },
  { dZoom: 0.14,  sx: -46, sy:  34, dRotDeg:  10.5, blurAngleDeg:  34, blurStrength: 0.52, flashAlpha: 0.04, neonFlashAlpha: 0.12, tearAmp: 32 },
  { dZoom: 0.06,  sx:  28, sy: -20, dRotDeg:  -6.5, blurAngleDeg: -18, blurStrength: 0.38, flashAlpha: 0.00, neonFlashAlpha: 0.06, tearAmp: 22 },
  { dZoom: 0.02,  sx: -14, sy:  10, dRotDeg:   3.2, blurAngleDeg:   6, blurStrength: 0.22, flashAlpha: 0.00, neonFlashAlpha: 0.03, tearAmp: 12 },
  { dZoom: 0.005, sx:   5, sy:  -4, dRotDeg:  -1.2, blurAngleDeg:   0, blurStrength: 0.10, flashAlpha: 0.00, neonFlashAlpha: 0.00, tearAmp:  6 },
  { dZoom: 0.00,  sx:   0, sy:   0, dRotDeg:   0.0, blurAngleDeg:   0, blurStrength: 0.00, flashAlpha: 0.00, neonFlashAlpha: 0.00, tearAmp:  0 },
];

export function evalBeatJolt(fFloat, beatJolts, W = 1080) {
  const zero = {
    active: false, dZoom: 0, sx: 0, sy: 0, dRotDeg: 0,
    blurAngleDeg: 0, blurStrength: 0, flashAlpha: 0, neonFlashAlpha: 0,
    tearAmp: 0, color: '#00F5FF',
  };
  if (!Array.isArray(beatJolts) || beatJolts.length === 0) return zero;

  const pxScale = W / 1080;
  let active = false;
  let dZoom = 0;
  let sx = 0;
  let sy = 0;
  let dRotDeg = 0;
  let blurStrength = 0;
  let blurAngleDeg = 0;
  let flashAlpha = 0;
  let neonFlashAlpha = 0;
  let tearAmp = 0;
  let color = '#00F5FF';
  let bestBlur = -1;
  let bestFlash = -1;
  let bestNeon = -1;
  let bestTear = -1;

  for (const j of beatJolts) {
    const durF = j.durF || 7;
    const df = fFloat - j.f;
    if (df < 0 || df >= durF) continue;
    active = true;

    const I = j.intensity ?? 1.0;
    const dir = j.dirSign ?? 1;
    const cBlur = clamp(I, 0.4, 1.15);
    const cNeon = clamp(I, 0.4, 1.1);
    const cFlash = clamp(I, 0.35, df < 1 ? 1.08 : 1.05);

    const u = clamp(df * (7 / durF), 0, 7);
    const i0 = Math.min(6, Math.floor(u));
    const i1 = i0 + 1;
    const frac = u - i0;
    const a = JOLT_KEYS[i0];
    const b = JOLT_KEYS[i1];

    dZoom += lerp(a.dZoom, b.dZoom, frac) * I;
    sx += lerp(a.sx, b.sx, frac) * dir * I * pxScale;
    sy += lerp(a.sy, b.sy, frac) * I * pxScale;
    dRotDeg += lerp(a.dRotDeg, b.dRotDeg, frac) * dir * I;

    if (!j.noBlur) {
      const jBlur = lerp(a.blurStrength, b.blurStrength, frac) * cBlur;
      if (jBlur > bestBlur) {
        bestBlur = jBlur;
        blurStrength = jBlur;
        blurAngleDeg = lerp(a.blurAngleDeg, b.blurAngleDeg, frac) * dir;
        if (j.color) color = j.color;
      }
      const jTear = lerp(a.tearAmp, b.tearAmp, frac) * cBlur;
      if (jTear > bestTear) {
        bestTear = jTear;
        tearAmp = jTear;
      }
    }
    if (!j.noFlash) {
      const jFlash = lerp(a.flashAlpha, b.flashAlpha, frac) * cFlash;
      if (jFlash > bestFlash) {
        bestFlash = jFlash;
        flashAlpha = jFlash;
      }
      const jNeon = lerp(a.neonFlashAlpha, b.neonFlashAlpha, frac) * cNeon;
      if (jNeon > bestNeon) {
        bestNeon = jNeon;
        neonFlashAlpha = jNeon;
        if (bestBlur <= 0 && j.color) color = j.color;
      }
    }
  }

  if (!active) return zero;
  return {
    active, dZoom, sx, sy, dRotDeg,
    blurAngleDeg, blurStrength, flashAlpha, neonFlashAlpha,
    tearAmp, color,
  };
}

/**
 * Kept as a clean no-op in Hyper-Neon V4 to preserve module export compatibility.
 */
export function drawTileRecoilGrid() {}
