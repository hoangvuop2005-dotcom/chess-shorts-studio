/**
 * studio/kinetic_puzzle/kinetic_typography.mjs
 *
 * Pro Kinetic Typography Suite for Hyper-Neon V2:
 *   - Live animated editorial "Mistake" (parallax blurred newsprint + spring highlighter sweep
 *     + per-character baseline clip-mask slam + variable font weight morph + glass focus strip)
 *   - Hero SAN Slams (Cipher glitch decode + Diagonal split-slice lock + 3D hollow-to-solid
 *     neon echo pulses + metallic sheen + particle shatter dissolve exit)
 *   - Momentum Micro-SAN callouts sliding from clip mask beside active pieces
 *
 * RULE: NEVER uppercase chess SAN notation (Rh6+!!, Ke6, e1=Q, gxh6, g8=Q# keep exact casing).
 * Zero Math.random() calls — 100% deterministic across parallel Chromium workers.
 */
import { boardToScreen, hexToRgba } from './hyper_neon_vfx.mjs';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeExpoOut = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * clamp(t, 0, 1)));
const easeBackOut = (t) => {
  const c = clamp(t, 0, 1);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(c - 1, 3) + c1 * Math.pow(c - 1, 2);
};

function hash1(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function seededRandom(seed) {
  let s = (Math.floor(Math.abs(seed) * 9973) + 1337) % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const SCRAMBLE_GLYPHS = '#X9@K+!Q7*?R=0%';
const MISTAKE_TEMPLATES = [
  { top: 'how confidence blunders cost', pre: 'Show ', post: 's such', bot1: 'negatively impact calculation', bot2: 'psychological factor under pressure' },
  { top: 'Tactics / Mind / Study Notes', pre: 'Common ', post: ' in Games', bot1: 'explores frequent blindspots', bot2: 'before checking sacrifices' },
  { top: 'Archive / Chess / Review', pre: 'Critical ', post: ' that', bot1: 'turning point in the endgame', bot2: 'forces immediate punishment' },
  { top: 'Guide / Strategy / Blitz', pre: 'Classic ', post: 's lead', bot1: 'to sudden tactical collapse', bot2: 'verify checks before pushing' },
  { top: 'Events / Study / Endgame', pre: 'Notable ', post: 's cost', bot1: 'precision when racing pawns', bot2: 'look for the quiet sacrifice' },
  { top: 'Review / Tactics / Depth 20', pre: 'Spotting ', post: ' early', bot1: 'uncovers the winning mate', bot2: 'calculation blindspot' },
];

/**
 * Live Kinetic Editorial "Mistake" montage with:
 *   - Parallax drifting blurred newsprint lines
 *   - Glass Focus Strip with crisp neon-white hairlines
 *   - Spring-physics yellow highlighter brush sweep
 *   - Per-character baseline clip-mask stagger + tracking squeeze + variable font weight morph
 *   - Subtle RGB fringe on cut impact frames
 */
export function drawKineticMistake(ctx, W, H, t, fFloat, montageEv, phase) {
  if (!montageEv) return;
  const keyword = montageEv.keyword || 'Mistake';
  const fi = Math.floor(fFloat);
  let cutIdx = 0;
  let cutStartT = montageEv.tStart;
  const fps = 30;

  if (Array.isArray(montageEv.cutFrames) && montageEv.cutFrames.length > 0) {
    for (let i = 0; i < montageEv.cutFrames.length; i++) {
      if (fi >= montageEv.cutFrames[i]) {
        cutIdx = i;
        cutStartT = montageEv.cutFrames[i] / fps;
      }
    }
  } else {
    const step = montageEv.cutDur || 0.17;
    cutIdx = Math.floor((t - montageEv.tStart) / step);
    cutStartT = montageEv.tStart + cutIdx * step;
  }

  const cutAge = Math.max(0, t - cutStartT);
  const totalAge = Math.max(0, t - montageEv.tStart);
  const fadeIn = clamp(totalAge / 0.16, 0, 1);
  const fadeOut = clamp((montageEv.tEnd - t) / 0.20, 0, 1);
  const env = fadeIn * fadeOut;
  if (env <= 0.01) return;

  const tpl = MISTAKE_TEMPLATES[cutIdx % MISTAKE_TEMPLATES.length];
  const centerY = H * 0.505; // Clear of upper Kings & g6 pawn
  const bandH = Math.round(Math.min(W, H) * 0.168);
  const fontSize = Math.round(Math.min(W, H) * 0.112);

  // 1. Subtle warm editorial multiply tint over board (keeps pieces completely readable)
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.globalAlpha = 0.42 * env;
  ctx.fillStyle = '#F2EFE6';
  ctx.fillRect(0, 0, W, H);
  ctx.restore();

  // 2. Parallax drifting blurred newsprint lines above & below focal band
  const dir = cutIdx % 2 === 0 ? 1 : -1;
  const driftA = (totalAge * 58 * dir) % (W * 0.28);
  const driftB = -(totalAge * 44 * dir) % (W * 0.28);

  ctx.save();
  ctx.globalAlpha = 0.46 * env;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 ${Math.round(fontSize * 0.62)}px "Liberation Serif", Georgia, serif`;
  ctx.fillStyle = 'rgba(20, 22, 28, 0.72)';
  if ('filter' in ctx) ctx.filter = 'blur(5px)';
  ctx.fillText(tpl.top, W * 0.5 + driftA, centerY - bandH * 0.92);
  ctx.fillText(tpl.bot1, W * 0.5 + driftB, centerY + bandH * 0.90);
  ctx.font = `600 ${Math.round(fontSize * 0.48)}px "Liberation Serif", Georgia, serif`;
  ctx.fillText(tpl.bot2, W * 0.5 - driftA * 0.7, centerY + bandH * 1.48);
  ctx.restore();

  // 3. Glass Focus Strip framing the active word
  ctx.save();
  ctx.globalAlpha = env;
  ctx.fillStyle = 'rgba(248, 246, 238, 0.86)';
  ctx.fillRect(0, centerY - bandH * 0.52, W, bandH * 1.04);

  // Subtle crimson/white editorial top & bottom hairlines
  ctx.fillStyle = hexToRgba(phase?.accent || '#FF2E54', 0.85);
  ctx.fillRect(0, centerY - bandH * 0.52, W, 3.5);
  ctx.fillRect(0, centerY + bandH * 0.52 - 3.5, W, 3.5);
  ctx.fillStyle = 'rgba(255,255,255,0.65)';
  ctx.fillRect(0, centerY - bandH * 0.52 + 3.5, W, 1.5);
  ctx.restore();

  // Measure target keyword cleanly with variable font weight
  const weight = Math.round(lerp(560, 900, easeExpoOut(clamp(cutAge / 0.14, 0, 1))));
  const kwFont = `${weight} ${fontSize}px "LocalInter", sans-serif`;
  ctx.save();
  ctx.font = kwFont;
  const chars = [...keyword];
  const baseTrack = lerp(18, -2, easeExpoOut(clamp(cutAge / 0.18, 0, 1)));
  const charWidths = chars.map((ch) => ctx.measureText(ch).width);
  const totalKwW = charWidths.reduce((a, b) => a + b, 0) + Math.max(0, chars.length - 1) * baseTrack;

  // 4. Spring-physics Yellow Highlighter Brush Sweep
  const sweepProg = clamp(cutAge / 0.16, 0, 1);
  const sweepScale = cutIdx === 0 ? easeBackOut(sweepProg) : lerp(0.86, 1.0, easeBackOut(sweepProg));
  const hlW = (totalKwW + fontSize * 0.44) * sweepScale;
  const hlH = fontSize * 1.02;
  const hlX = W * 0.5 - (totalKwW + fontSize * 0.44) * 0.5;

  ctx.save();
  ctx.globalAlpha = env;
  ctx.translate(hlX + hlW * 0.5, centerY);
  ctx.rotate(((cutIdx % 3) - 1) * 0.012);
  ctx.fillStyle = '#F7F052';
  ctx.beginPath();
  ctx.moveTo(-hlW * 0.5 + 8, -hlH * 0.48);
  ctx.lineTo(hlW * 0.5, -hlH * 0.50);
  ctx.lineTo(hlW * 0.5 - 8, hlH * 0.48);
  ctx.lineTo(-hlW * 0.5, hlH * 0.50);
  ctx.closePath();
  ctx.fill();
  // Specular marker gloss edge
  ctx.fillStyle = 'rgba(255, 252, 168, 0.60)';
  ctx.fillRect(-hlW * 0.48, -hlH * 0.42, hlW * 0.94, hlH * 0.22);
  ctx.restore();

  // Neighbor words softened inside strip
  ctx.save();
  ctx.globalAlpha = 0.52 * env;
  ctx.font = `600 ${Math.round(fontSize * 0.68)}px "Liberation Serif", Georgia, serif`;
  ctx.fillStyle = '#242428';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'right';
  ctx.fillText(tpl.pre, W * 0.5 - totalKwW * 0.5 - fontSize * 0.34, centerY + 3);
  ctx.textAlign = 'left';
  ctx.fillText(tpl.post, W * 0.5 + totalKwW * 0.5 + fontSize * 0.34, centerY + 3);
  ctx.restore();

  // 5. Per-character baseline clip-mask slam (initial entrance) + cut micro-bounce, weight morph & RGB fringe
  const isRgbCut = cutAge < 0.075;
  let cursorX = W * 0.5 - totalKwW * 0.5;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, centerY - fontSize * 0.72, W, fontSize * 1.38);
  ctx.clip();

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  const isInitialEnter = totalAge < 0.28;
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const cw = charWidths[i];
    let riseY = 0;
    if (isInitialEnter) {
      const cp = clamp((totalAge - i * 0.022) / 0.14, 0, 1);
      riseY = (1 - easeBackOut(cp)) * fontSize * 0.88;
    } else {
      // Snappy subtle beat-cut bounce keeping 100% of every character completely legible!
      const bp = clamp(cutAge / 0.14, 0, 1);
      riseY = (1 - easeExpoOut(bp)) * (i % 2 === 0 ? -7 : 7);
    }
    const cx = cursorX;
    const cy = centerY + riseY;

    ctx.font = kwFont;
    if (isRgbCut) {
      ctx.globalAlpha = 0.62 * env;
      ctx.fillStyle = '#FF2048';
      ctx.fillText(ch, cx + 4.5, cy);
      ctx.fillStyle = '#00E5FF';
      ctx.fillText(ch, cx - 4.5, cy);
    }
    ctx.globalAlpha = env;
    ctx.fillStyle = '#111216';
    ctx.fillText(ch, cx, cy);
    cursorX += cw + baseTrack;
  }
  ctx.restore();
  ctx.restore();
}

/**
 * Renders big kinetic hero SAN slams (e.g. Rh6+!! / BRILLIANT, g6+ / FORCED WIN, g8=Q# / CHECKMATE)
 * inside the clean lower band so top-right action squares stay 100% unobstructed.
 * Never uppercases SAN notation!
 */
export function drawHeroSanSlams(ctx, W, H, t, hn) {
  if (!hn || !Array.isArray(hn.heroTitles)) return;
  const isVert = H > W;
  const anchorY = isVert ? Math.round(H * 0.77) : Math.round(H * 0.855);

  for (const ht of hn.heroTitles) {
    if (t < ht.tStart || t > ht.tEnd) continue;
    const age = t - ht.tStart;
    const rem = ht.tEnd - t;
    const color = ht.color || '#00F5FF';
    const color2 = ht.color2 || '#FFFFFF';
    const san = ht.san || ''; // Exact chess algebraic casing!
    const sub = (ht.subtitle || '').toUpperCase();

    const sanSize = Math.round(Math.min(W, H) * (isVert ? 0.112 : 0.104));
    const subSize = Math.round(Math.min(W, H) * 0.032);

    // Phase C: Particle shatter dissolve exit (final 0.26s)
    if (rem <= 0.26) {
      const ep = clamp(1 - rem / 0.26, 0, 1);
      const rnd = seededRandom((ht.seed || 31) + 99);
      const fadeTxt = Math.max(0, 1 - ep * 2.2);

      if (fadeTxt > 0.02) {
        ctx.save();
        ctx.globalAlpha = fadeTxt;
        ctx.font = `400 ${sanSize}px "LocalAnton", "LocalOswald", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#FFFFFF';
        ctx.shadowColor = color;
        ctx.shadowBlur = 18;
        ctx.fillText(san, W * 0.5 + ep * 42, anchorY);
        ctx.restore();
      }

      // 56 deterministic neon shatter particles sweeping along exit vector
      ctx.save();
      ctx.shadowColor = color;
      ctx.shadowBlur = 10;
      for (let i = 0; i < 56; i++) {
        const px0 = W * 0.5 + (rnd() - 0.5) * W * 0.42;
        const py0 = anchorY + (rnd() - 0.5) * sanSize * 0.92;
        const vx = (80 + rnd() * 340) * (rnd() > 0.18 ? 1 : -0.6);
        const vy = (rnd() - 0.5) * 180;
        const px = px0 + vx * ep;
        const py = py0 + vy * ep;
        const r = (2.4 + rnd() * 4.4) * (1 - ep * 0.72);
        ctx.globalAlpha = Math.pow(1 - ep, 1.35) * 0.95;
        ctx.fillStyle = i % 3 === 0 ? '#FFFFFF' : (i % 2 === 0 ? color : color2);
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      continue;
    }

    // Phase A: Instant-readable Diagonal Split-Slice Lock (real SAN visible from frame 0!)
    const displaySan = san;

    // Beat pulse elasticity on pulseBeats
    let pulse = 0;
    for (const bt of (ht.pulseBeats || [])) {
      const dt = t - bt;
      if (dt >= 0 && dt < 0.24) pulse = Math.max(pulse, Math.exp(-dt * 12));
    }

    const enterP = clamp(age / 0.20, 0, 1);
    const sliceOffset = (1 - easeExpoOut(enterP)) * 68;
    const popScale = age < 0.22 ? lerp(1.18, 1.0, easeBackOut(clamp(age / 0.22, 0, 1))) : (1.0 + pulse * 0.085);

    ctx.save();
    ctx.translate(W * 0.5, anchorY);
    ctx.scale(popScale, popScale);
    ctx.font = `400 ${sanSize}px "LocalAnton", "LocalOswald", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Dark soft backing glow pill so text stays razor sharp over any tile color
    const mW = ctx.measureText(san).width;
    const bgGrad = ctx.createRadialGradient(0, 4, mW * 0.08, 0, 4, mW * 0.72 + 70);
    bgGrad.addColorStop(0, 'rgba(6, 10, 22, 0.78)');
    bgGrad.addColorStop(1, 'rgba(6, 10, 22, 0)');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(-mW * 0.8 - 80, -sanSize * 0.78, mW * 1.6 + 160, sanSize * 1.72);

    // Phase B: 3D hollow-to-solid neon echo outlines expanding on entry/pulse
    const echoSpread = 8 + (1 - easeExpoOut(enterP)) * 26 + pulse * 20;
    for (let e = 3; e >= 1; e--) {
      ctx.save();
      ctx.globalAlpha = (0.14 + pulse * 0.22) * (1 - e * 0.22);
      ctx.strokeStyle = e % 2 === 0 ? color2 : color;
      ctx.lineWidth = e === 1 ? 3.5 : 2.2;
      ctx.strokeText(displaySan, e * echoSpread * 0.42, e * echoSpread * 0.18);
      ctx.strokeText(displaySan, -e * echoSpread * 0.26, -e * echoSpread * 0.12);
      ctx.restore();
    }

    // Diagonal split-slice clip lock on entry
    const drawCoreText = () => {
      ctx.lineWidth = 10;
      ctx.strokeStyle = 'rgba(6, 10, 22, 0.90)';
      ctx.lineJoin = 'round';
      ctx.strokeText(displaySan, 0, 0);

      ctx.shadowColor = color;
      ctx.shadowBlur = 20 + pulse * 8;
      const g = ctx.createLinearGradient(0, -sanSize * 0.45, 0, sanSize * 0.48);
      g.addColorStop(0, '#FFFFFF');
      g.addColorStop(0.62, '#FFFFFF');
      g.addColorStop(1, color);
      ctx.fillStyle = g;
      ctx.fillText(displaySan, 0, 0);
      ctx.shadowBlur = 0;

      // Sweeping metallic specular sheen bar (Phase B)
      if (age >= 0.22) {
        const sheenCycle = ((age - 0.22) % 1.05) / 1.05;
        const sx = lerp(-mW * 0.72, mW * 0.72, sheenCycle);
        ctx.save();
        ctx.globalCompositeOperation = 'source-atop';
        ctx.translate(sx, 0);
        ctx.rotate(-0.32);
        const sg = ctx.createLinearGradient(-22, 0, 22, 0);
        sg.addColorStop(0, 'rgba(255,255,255,0)');
        sg.addColorStop(0.5, 'rgba(255,255,255,0.68)');
        sg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = sg;
        ctx.fillRect(-26, -sanSize * 0.7, 52, sanSize * 1.4);
        ctx.restore();
      }
    };

    if (sliceOffset > 1.2) {
      // Top-left clipped half
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(-W, -sanSize);
      ctx.lineTo(W, -sanSize);
      ctx.lineTo(-W, sanSize);
      ctx.closePath();
      ctx.clip();
      ctx.translate(-sliceOffset, 0);
      drawCoreText();
      ctx.restore();

      // Bottom-right clipped half
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(W, -sanSize);
      ctx.lineTo(W, sanSize);
      ctx.lineTo(-W, sanSize);
      ctx.closePath();
      ctx.clip();
      ctx.translate(sliceOffset, 0);
      drawCoreText();
      ctx.restore();

      // Blazing diagonal seam cut line
      ctx.save();
      ctx.strokeStyle = '#FFFFFF';
      ctx.shadowColor = color;
      ctx.shadowBlur = 16;
      ctx.lineWidth = Math.max(1.5, 4.5 * (1 - enterP));
      ctx.beginPath();
      ctx.moveTo(-mW * 0.62, sanSize * 0.56);
      ctx.lineTo(mW * 0.62, -sanSize * 0.56);
      ctx.stroke();
      ctx.restore();
    } else {
      drawCoreText();
    }

    // Wide-tracked uppercase subtitle underneath exact-case SAN
    if (sub) {
      const subP = clamp((age - 0.08) / 0.18, 0, 1);
      const track = lerp(16, 7, easeExpoOut(subP));
      ctx.save();
      ctx.globalAlpha = easeExpoOut(subP);
      ctx.font = `700 ${subSize}px "LocalOswald", "LocalInter", sans-serif`;
      const chars = [...sub];
      const cw = chars.map((ch) => ctx.measureText(ch).width);
      const tw = cw.reduce((a, b) => a + b, 0) + Math.max(0, chars.length - 1) * track;
      let cx = -tw * 0.5;
      const sy = sanSize * 0.60;
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 12;
      ctx.textAlign = 'left';
      for (let i = 0; i < chars.length; i++) {
        ctx.fillText(chars[i], cx, sy);
        cx += cw[i] + track;
      }
      ctx.restore();
    }
    ctx.restore();
  }
}

/**
 * Momentum-linked micro-SAN pill sliding cleanly out of a vertical clip mask beside active pieces.
 * Exact algebraic casing preserved (e.g., "e3", "Ke6", "e1=Q", "gxh6").
 */
export function drawMomentumMicroSan(ctx, W, H, t, xform, sqToBoardXY, TILE, hn) {
  if (!hn || !Array.isArray(hn.microSans)) return;

  for (const ms of hn.microSans) {
    const dt = t - ms.t;
    const total = ms.dur || 0.72;
    if (dt < 0 || dt > total) continue;

    let slide = 1;
    let alpha = 1;
    if (dt < 0.14) {
      slide = easeExpoOut(dt / 0.14);
      alpha = slide;
    } else if (dt > total - 0.15) {
      const rem = (total - dt) / 0.15;
      slide = rem;
      alpha = rem;
    }

    const bp = sqToBoardXY(ms.sq);
    const sp = boardToScreen(bp.cx, bp.cy, xform, TILE);
    const placeAbove = sp.y > H * (H > W ? 0.56 : 0.62);
    const pushY = placeAbove ? -TILE * 0.56 : TILE * 0.56;
    const pushX = ms.side === 'left' ? -TILE * 0.42 : TILE * 0.42;
    const tx = clamp(sp.x + pushX * clamp(xform.scale * 0.72, 0.80, 1.15), 94, W - 94);
    const ty = clamp(sp.y + pushY * clamp(xform.scale * 0.74, 0.82, 1.15), 96, H - (H > W ? 360 : 96));

    const label = ms.san || '';
    const color = ms.color || '#00F5FF';
    ctx.save();
    ctx.font = '700 24px "LocalMono", "LocalInter", monospace';
    const tw = ctx.measureText(label).width;
    const pw = tw + 30;
    const ph = 38;
    const px = tx - pw * 0.5;
    const py = ty - ph * 0.5;

    // Vertical clip mask reveal
    ctx.beginPath();
    ctx.rect(px - 6, py - 4, pw + 12, ph + 8);
    ctx.clip();

    ctx.globalAlpha = alpha;
    ctx.translate(0, (1 - slide) * ph);

    ctx.fillStyle = 'rgba(7, 12, 26, 0.88)';
    ctx.strokeStyle = hexToRgba(color, 0.78);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(px, py, pw, ph, 8);
    ctx.fill();
    ctx.stroke();

    // Accent bar
    ctx.fillStyle = color;
    ctx.fillRect(px + 4, py + 7, 4, ph - 14);

    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, px + pw * 0.5 + 3, py + ph * 0.5 + 1);
    ctx.restore();
  }
}
