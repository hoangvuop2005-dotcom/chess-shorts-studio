/**
 * Modular 2.5D Virtual Camera Engine for Chess Edit Studio.
 * Supports keyframed pan/zoom/tilt/dutch, whip-pan blur estimation,
 * impact trauma shake, and coordinate helpers for 1080x1920 vertical stages.
 */

export const EASINGS = {
  linear: (t) => t,
  quadInOut: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  cubicInOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  cubicOut: (t) => 1 - Math.pow(1 - t, 3),
  expoOut: (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  backOut: (t) => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  snap: (t) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return Math.pow(t, 0.38);
  },
};

export function sqToBoardNorm(sq, flipped = false) {
  if (!sq || sq.length < 2) return { fx: 3.5, fy: 3.5 };
  const fileIdx = sq.charCodeAt(0) - 97; // 0..7 (a..h)
  const rankIdx = parseInt(sq[1], 10) - 1; // 0..7 (1..8)
  const fx = flipped ? 7 - fileIdx : fileIdx;
  const fy = flipped ? rankIdx : 7 - rankIdx; // fy=0 top (rank 8), fy=7 bottom (rank 1)
  return { fx, fy };
}

export function sqToStageXY(sq, boardPx, flipped = false) {
  const { fx, fy } = sqToBoardNorm(sq, flipped);
  const sqSize = boardPx / 8;
  return {
    x: (fx + 0.5) * sqSize,
    y: (fy + 0.5) * sqSize,
    sqSize,
  };
}

function defaultCameraState() {
  return {
    zoom: 1.0,
    focusFile: 3.5,
    focusRank: 3.5,
    tiltX: 0,
    dutchDeg: 0,
    offsetX: 0,
    offsetY: 0,
    perspective: 1100,
    whipBlur: 0,
  };
}

function sampleRawCamera(keyframes, t) {
  const base = defaultCameraState();
  if (!Array.isArray(keyframes) || keyframes.length === 0) return base;

  const sorted = [...keyframes].sort((a, b) => a.t - b.t);
  if (t <= sorted[0].t) return { ...base, ...sorted[0] };
  if (t >= sorted[sorted.length - 1].t) return { ...base, ...sorted[sorted.length - 1] };

  let k0 = sorted[0];
  let k1 = sorted[sorted.length - 1];
  for (let i = 0; i < sorted.length - 1; i++) {
    if (t >= sorted[i].t && t <= sorted[i + 1].t) {
      k0 = sorted[i];
      k1 = sorted[i + 1];
      break;
    }
  }

  const dt = Math.max(1e-5, k1.t - k0.t);
  const u = Math.max(0, Math.min(1, (t - k0.t) / dt));
  const easeFn = EASINGS[k1.ease || 'cubicInOut'] || EASINGS.cubicInOut;
  const e = easeFn(u);

  const a = { ...base, ...k0 };
  const b = { ...base, ...k1 };
  const lerp = (x, y) => x + (y - x) * e;

  return {
    zoom: lerp(a.zoom, b.zoom),
    focusFile: lerp(a.focusFile, b.focusFile),
    focusRank: lerp(a.focusRank, b.focusRank),
    tiltX: lerp(a.tiltX, b.tiltX),
    dutchDeg: lerp(a.dutchDeg, b.dutchDeg),
    offsetX: lerp(a.offsetX, b.offsetX),
    offsetY: lerp(a.offsetY, b.offsetY),
    perspective: lerp(a.perspective, b.perspective),
    whipBlur: lerp(a.whipBlur, b.whipBlur),
  };
}

function hashShake(t, seed = 1) {
  const s = Math.sin(t * 173.3 + seed * 31.7) * 43758.5453;
  return (s - Math.floor(s)) * 2 - 1;
}

/**
 * Evaluate full 2.5D virtual camera transform at time `t`, adding velocity-based
 * whip blur and exponentially damped impact trauma shakes.
 */
export function evalCamera25D(keyframes, t, shakeEvents = [], flipped = false) {
  const cur = sampleRawCamera(keyframes, t);
  const prev = sampleRawCamera(keyframes, Math.max(0, t - 0.033));

  const dz = Math.abs(cur.zoom - prev.zoom);
  const dx = Math.abs(cur.focusFile - prev.focusFile) + Math.abs(cur.offsetX - prev.offsetX) / 140;
  const dy = Math.abs(cur.focusRank - prev.focusRank) + Math.abs(cur.offsetY - prev.offsetY) / 140;
  const autoWhip = Math.min(1, (dz * 4.5 + dx * 0.65 + dy * 0.65));
  const whipBlur = Math.max(cur.whipBlur || 0, autoWhip > 0.28 ? (autoWhip - 0.28) * 1.4 : 0);

  let shakeX = 0;
  let shakeY = 0;
  let shakeRot = 0;
  for (let i = 0; i < shakeEvents.length; i++) {
    const ev = shakeEvents[i];
    const dt = t - ev.t;
    const dur = ev.dur || 0.35;
    if (dt >= 0 && dt < dur) {
      const env = Math.pow(1 - dt / dur, 2.2) * (ev.amp || 10);
      shakeX += hashShake(dt, i * 3 + 1) * env;
      shakeY += hashShake(dt, i * 7 + 2) * env;
      shakeRot += hashShake(dt, i * 11 + 3) * (env * 0.14);
    }
  }

  // Convert focusFile / focusRank (0..7) into board-local normalized offset from center (3.5, 3.5)
  const fx = flipped ? 7 - cur.focusFile : cur.focusFile;
  const fy = flipped ? cur.focusRank : 7 - cur.focusRank;
  const relX = fx - 3.5; // + right
  const relY = fy - 3.5; // + down

  return {
    ...cur,
    relX,
    relY,
    shakeX,
    shakeY,
    shakeRot,
    whipBlur: Math.min(1, whipBlur),
  };
}

/**
 * Compute CSS transform string for a centered `boardPx x boardPx` stage element
 * inside a vertical viewport.
 */
export function buildCameraCssTransform(cam, boardPx) {
  const sqSize = boardPx / 8;
  const tx = -cam.relX * sqSize * cam.zoom + cam.offsetX + cam.shakeX;
  const ty = -cam.relY * sqSize * cam.zoom + cam.offsetY + cam.shakeY;
  const rotZ = cam.dutchDeg + cam.shakeRot;
  const parts = [
    `perspective(${Math.round(cam.perspective)}px)`,
    `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0px)`,
    `rotateX(${cam.tiltX.toFixed(2)}deg)`,
    `rotateZ(${rotZ.toFixed(2)}deg)`,
    `scale(${cam.zoom.toFixed(4)})`,
  ];
  return parts.join(' ');
}
