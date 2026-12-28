/**
 * studio/kinetic_puzzle/kinetic_typography.mjs
 *
 * Pro Kinetic Typography Suite for Hyper-Neon V3:
 *   - Frameless seamless `multiply` editorial "Mistake" montage (ZERO white box, ZERO red borders,
 *     ZERO clipped characters): full-frame warm newsprint DoF + parallax blurred lines +
 *     sweeping yellow highlighter brush + 100% legible kinetic tracking/weight-morph "Mistake"
 *   - Clean luxury Hero SAN Slams (Rh6+!!, g6+, g8=Q#): Kinetic Scale-Track Reveal (ZERO torn
 *     split-slice halves), 2 soft concentric hollow neon echoes on beats, specular metallic sheen,
 *     and smooth 44-particle dissolve exit
 *   - Momentum micro-SAN helper kept clean (returns early when microSans is empty)
 *
 * RULE: NEVER uppercase chess SAN notation (Rh6+!!, Ke6, e1=Q, gxh6, g8=Q# keep exact casing).
 * Zero Math.random() calls — 100% deterministic across parallel Chromium workers.
 */
import { boardToScreen, hexToRgba } from './hyper_neon_vfx.mjs';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeExpoOut = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * clamp(t, 0, 1)));
const easeCubicOut = (t) => 1 - Math.pow(1 - clamp(t, 0, 1), 3);

function seededRandom(seed) {
  let s = (Math.floor(Math.abs(seed) * 9973) + 1337) % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const MISTAKE_TEMPLATES = [
  { l0: 'how confidence', pre: 'Show ', post: 's such', l2: 'negatively impact inv', l3: 'psychological facto', l4: 'and it can ruin', ox: 12 },
  { l0: 'Home / Tactics / Mind', pre: 'Common ', post: ' in Science', l2: 'to Avoid Them', l3: 'explores the frequent traps', l4: 'under pressure', ox: -15 },
  { l0: 'Here / Home / Review', pre: 'Historical ', post: ' that', l2: 'explores a significant', l3: 'turning point in the line', l4: 'calculation', ox: 8 },
  { l0: 'Guide / Strategy / Notes', pre: 'Common ', post: 's', l2: 'can lead to', l3: 'reputation loss', l4: 'for many players', ox: -20 },
  { l0: 'Events / Archive / Study', pre: 'Notable ', post: 's that', l2: 'these blindspots cost', l3: 'king and foresight', l4: 'misjudgments', ox: 10 },
  { l0: 'Review / Guides / Home', pre: 'Spot the ', post: ' Acros', l2: 'explores a typical', l3: 'calculation blindspot', l4: 'in pawn races', ox: -10 },
  { l0: 'Games / History / Chess', pre: 'Find the ', post: ' in His', l2: 'common Mistake', l3: 'and how to punish it', l4: 'before it costs', ox: 14 },
  { l0: 'Blog / Reports / Home', pre: 'Common ', post: ' in Sci', l2: 'to Avoid It', l3: 'explores the freq', l4: 'overconfidence error', ox: -16 },
];

// Lazily cached full-frame offscreen newsprint canvas (composited via multiply — ZERO white box!)
let mistakePaperCv = null;
let mistakePaperCtx = null;

function ensurePaperCanvas(W, H) {
  if (!mistakePaperCv || mistakePaperCv.width !== W || mistakePaperCv.height !== H) {
    mistakePaperCv = document.createElement('canvas');
    mistakePaperCv.width = W;
    mistakePaperCv.height = H;
    mistakePaperCtx = mistakePaperCv.getContext('2d');
  }
  return { cv: mistakePaperCv, pCtx: mistakePaperCtx };
}

/**
 * Frameless seamless editorial `multiply` "Mistake" montage:
 *   - Draws full-frame warm paper (#F3F1EA) + parallax blurred newsprint + sweeping yellow marker
 *     + 100% legible kinetic tracking/weight-morph "Mistake" onto an offscreen canvas
 *   - Composites ONCE over the board using `multiply` (matching REF seamlessly, ZERO white box!)
 */
export function drawKineticMistake(ctx, W, H, t, fFloat, montageEv) {
  if (!montageEv) return;
  const keyword = montageEv.keyword || 'Mistake';
  const fi = Math.floor(fFloat);
  const fps = 30;
  let cutIdx = 0;
  let cutStartT = montageEv.tStart;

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
  const fadeOut = clamp((montageEv.tEnd - t) / 0.22, 0, 1);
  const env = fadeIn * fadeOut;
  if (env <= 0.01) return;

  const tpl = MISTAKE_TEMPLATES[cutIdx % MISTAKE_TEMPLATES.length];
  const { cv, pCtx } = ensurePaperCanvas(W, H);

  const cx = W * 0.46 + tpl.ox * 0.35;
  const cy = H * 0.495; // Clear of upper Kings & g6 pawn!
  const fontFam = '"Liberation Serif", "DejaVu Serif", Georgia, serif';
  const fontSize = Math.round(Math.min(W, H) * 0.112 + ((cutIdx % 3) - 1) * 4);
  const sxCond = 0.80;
  const syCond = 1.12;

  // 1. Full-frame warm editorial newsprint paper ground
  pCtx.save();
  pCtx.setTransform(1, 0, 0, 1, 0, 0);
  pCtx.globalCompositeOperation = 'source-over';
  pCtx.globalAlpha = 1;
  pCtx.fillStyle = '#F3F1EA';
  pCtx.fillRect(0, 0, W, H);

  // Subtle print texture horizontal grain
  pCtx.fillStyle = 'rgba(0, 0, 0, 0.028)';
  for (let gy = 0; gy < H; gy += 4) {
    if ((gy + cutIdx * 3) % 8 === 0) pCtx.fillRect(0, gy, W, 2);
  }

  // 2. Parallax drifting softly blurred background editorial lines
  const dir = cutIdx % 2 === 0 ? 1 : -1;
  const driftA = (totalAge * 36 * dir) % (W * 0.18);
  const driftB = -(totalAge * 28 * dir) % (W * 0.18);

  pCtx.save();
  if ('filter' in pCtx) pCtx.filter = 'blur(7px)';
  pCtx.textAlign = 'center';
  pCtx.textBaseline = 'middle';
  const drawBgLine = (txt, y, sz, alpha, bold, dx) => {
    pCtx.save();
    pCtx.translate(cx + dx, y);
    pCtx.scale(sxCond, syCond);
    pCtx.font = `${bold ? '800' : '700'} ${Math.round(sz)}px ${fontFam}`;
    pCtx.fillStyle = `rgba(34, 32, 28, ${alpha})`;
    pCtx.fillText(txt, 0, 0);
    pCtx.restore();
  };
  drawBgLine(tpl.l0, cy - fontSize * 1.92, fontSize * 0.82, 0.22, true, driftA * 0.65);
  drawBgLine(tpl.l2, cy + fontSize * 1.15, fontSize * 0.86, 0.46, true, driftB * 0.8);
  drawBgLine(tpl.l3, cy + fontSize * 2.15, fontSize * 0.76, 0.34, false, driftA * 0.5);
  drawBgLine(tpl.l4, cy + fontSize * 3.04, fontSize * 0.72, 0.24, false, driftB * 0.45);
  pCtx.restore();

  // 3. Measure full keyword with kinetic tracking squeeze + variable font weight pulse
  const weight = Math.round(lerp(620, 900, easeExpoOut(clamp(cutAge / 0.16, 0, 1))));
  const kwFont = `${weight} ${fontSize}px "LocalInter", sans-serif`;
  const chars = [...keyword];
  const tracking = lerp(10, -1, easeExpoOut(clamp((totalAge < 0.24 ? totalAge : cutAge) / 0.18, 0, 1)));
  pCtx.font = kwFont;
  const charWidths = chars.map((ch) => pCtx.measureText(ch).width);
  const totalKwW = charWidths.reduce((a, b) => a + b, 0) + Math.max(0, chars.length - 1) * tracking;
  const breatheScale = 1.0 + 0.045 * (1 - easeExpoOut(clamp(cutAge / 0.16, 0, 1)));

  // 4. Spring-physics slanted Yellow Highlighter Brush Sweep (#F7F052)
  const fullHlW = totalKwW + fontSize * 0.42;
  const sweepProg = totalAge < 0.22 ? easeExpoOut(clamp(totalAge / 0.18, 0, 1)) : lerp(0.94, 1.0, easeCubicOut(clamp(cutAge / 0.12, 0, 1)));
  const hlW = fullHlW * sweepProg;
  const hlH = fontSize * 1.02;

  pCtx.save();
  pCtx.translate(cx, cy);
  pCtx.scale(breatheScale, breatheScale);

  pCtx.save();
  pCtx.rotate(((cutIdx % 5) - 2) * 0.006);
  const hlStart = -fullHlW * 0.5;
  pCtx.fillStyle = '#F7F052';
  pCtx.beginPath();
  pCtx.moveTo(hlStart + 6, -hlH * 0.48);
  pCtx.lineTo(hlStart + hlW, -hlH * 0.50);
  pCtx.lineTo(hlStart + hlW - 6, hlH * 0.48);
  pCtx.lineTo(hlStart, hlH * 0.50);
  pCtx.closePath();
  pCtx.fill();
  pCtx.fillStyle = 'rgba(255, 248, 130, 0.55)';
  pCtx.fillRect(hlStart + 4, -hlH * 0.40, Math.max(0, hlW - 8), hlH * 0.22);
  pCtx.restore();

  // Neighbor words subtly softened so eye locks onto "Mistake"
  pCtx.save();
  if ('filter' in pCtx) pCtx.filter = 'blur(1.2px)';
  pCtx.font = `700 ${Math.round(fontSize * 0.96)}px ${fontFam}`;
  pCtx.fillStyle = 'rgba(28, 28, 28, 0.72)';
  pCtx.textBaseline = 'middle';
  pCtx.textAlign = 'right';
  pCtx.fillText(tpl.pre, -totalKwW * 0.5 - 16, 2);
  pCtx.textAlign = 'left';
  pCtx.fillText(tpl.post, totalKwW * 0.5 + 16, 2);
  pCtx.restore();

  // 5. 100% Full-Word Legible Kinetic "Mistake" (NO clip-mask chopping!)
  pCtx.font = kwFont;
  pCtx.textBaseline = 'middle';
  pCtx.textAlign = 'left';
  let cursorX = -totalKwW * 0.5;
  const rgbGleam = cutAge < 0.05;

  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    if (rgbGleam) {
      pCtx.globalAlpha = 0.45;
      pCtx.fillStyle = '#FF2048';
      pCtx.fillText(ch, cursorX + 2.5, 1);
      pCtx.fillStyle = '#00B8D4';
      pCtx.fillText(ch, cursorX - 2.5, 1);
      pCtx.globalAlpha = 1;
    }
    pCtx.fillStyle = '#141416';
    pCtx.fillText(ch, cursorX, 1);
    cursorX += charWidths[i] + tracking;
  }
  pCtx.restore();

  // Soft warm paper edge vignette
  const rad = pCtx.createRadialGradient(cx, cy, W * 0.24, W * 0.5, H * 0.5, W * 0.76);
  rad.addColorStop(0, 'rgba(255, 255, 255, 0)');
  rad.addColorStop(1, 'rgba(222, 218, 208, 0.40)');
  pCtx.fillStyle = rad;
  pCtx.fillRect(0, 0, W, H);
  pCtx.restore();

  // Composite entire newsprint canvas ONCE via `multiply` — seamless over board, ZERO white rectangle!
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  ctx.globalAlpha = 0.72 * env;
  ctx.drawImage(cv, 0, 0, W, H);
  ctx.restore();
}

/**
 * Clean luxury Hero SAN Slams (Rh6+!!, g6+, g8=Q#):
 *   - Phase A: Kinetic Scale-Track Reveal (1.24->1.00, baseline glide +16->0, tracking +14->0)
 *              ZERO torn split-slice halves! 100% readable from frame 0.
 *   - Phase B: 2 soft hollow neon echoes on beat pulses + metallic specular sweep
 *   - Phase C: Graceful 44-particle dissolve exit in final 0.24s
 * Exact chess algebraic casing preserved!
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
    const san = ht.san || ''; // Exact algebraic casing!
    const sub = (ht.subtitle || '').toUpperCase();

    const sanSize = Math.round(Math.min(W, H) * (isVert ? 0.110 : 0.102));
    const subSize = Math.round(Math.min(W, H) * 0.031);

    // Phase C: Graceful 44-particle dissolve exit (final 0.24s)
    if (rem <= 0.24) {
      const ep = clamp(1 - rem / 0.24, 0, 1);
      const rnd = seededRandom((ht.seed || 31) + 99);
      const fadeTxt = Math.max(0, 1 - ep * 2.1);

      if (fadeTxt > 0.02) {
        ctx.save();
        ctx.globalAlpha = fadeTxt;
        ctx.font = `400 ${sanSize}px "LocalAnton", "LocalOswald", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#FFFFFF';
        ctx.shadowColor = color;
        ctx.shadowBlur = 16;
        ctx.fillText(san, W * 0.5 + ep * 26, anchorY);
        ctx.restore();
      }

      ctx.save();
      ctx.shadowColor = color;
      ctx.shadowBlur = 8;
      for (let i = 0; i < 44; i++) {
        const px0 = W * 0.5 + (rnd() - 0.5) * W * 0.40;
        const py0 = anchorY + (rnd() - 0.5) * sanSize * 0.88;
        const vx = (60 + rnd() * 280) * (rnd() > 0.2 ? 1 : -0.6);
        const vy = (rnd() - 0.5) * 140;
        const px = px0 + vx * ep;
        const py = py0 + vy * ep;
        const r = (2.2 + rnd() * 3.8) * (1 - ep * 0.72);
        ctx.globalAlpha = Math.pow(1 - ep, 1.35) * 0.90;
        ctx.fillStyle = i % 3 === 0 ? '#FFFFFF' : (i % 2 === 0 ? color : color2);
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      continue;
    }

    // Beat pulse elasticity on pulseBeats
    let pulse = 0;
    for (const bt of (ht.pulseBeats || [])) {
      const dt = t - bt;
      if (dt >= 0 && dt < 0.24) pulse = Math.max(pulse, Math.exp(-dt * 12));
    }

    // Phase A: Kinetic Scale-Track Reveal (100% readable unbroken letters from frame 0!)
    const enterP = clamp(age / 0.22, 0, 1);
    const enterEase = easeExpoOut(enterP);
    const popScale = age < 0.22 ? lerp(1.24, 1.0, enterEase) : (1.0 + pulse * 0.065);
    const glideY = (1 - enterEase) * 16;
    const trackPx = (1 - enterEase) * 14;

    const chars = [...san];
    ctx.save();
    ctx.translate(W * 0.5, anchorY + glideY);
    ctx.scale(popScale, popScale);
    ctx.font = `400 ${sanSize}px "LocalAnton", "LocalOswald", sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';

    const charWidths = chars.map((ch) => ctx.measureText(ch).width);
    const totalW = charWidths.reduce((a, b) => a + b, 0) + Math.max(0, chars.length - 1) * trackPx;

    // Soft radial dark halo behind text for effortless contrast
    const bgGrad = ctx.createRadialGradient(0, 4, totalW * 0.08, 0, 4, totalW * 0.72 + 72);
    bgGrad.addColorStop(0, 'rgba(6, 10, 22, 0.74)');
    bgGrad.addColorStop(1, 'rgba(6, 10, 22, 0)');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(-totalW * 0.8 - 80, -sanSize * 0.78, totalW * 1.6 + 160, sanSize * 1.72);

    const drawTrackedText = (fn) => {
      let x = -totalW * 0.5;
      for (let i = 0; i < chars.length; i++) {
        fn(chars[i], x);
        x += charWidths[i] + trackPx;
      }
    };

    // Phase B: 2 subtle concentric hollow neon outline echoes on entry & beat pulses
    const echoSpread = 5 + (1 - enterEase) * 18 + pulse * 14;
    for (let e = 2; e >= 1; e--) {
      ctx.save();
      ctx.globalAlpha = (0.16 + pulse * 0.22) * (1 - e * 0.25);
      ctx.strokeStyle = e === 2 ? color2 : color;
      ctx.lineWidth = e === 1 ? 2.8 : 1.8;
      ctx.lineJoin = 'round';
      drawTrackedText((ch, x) => ctx.strokeText(ch, x + e * echoSpread * 0.36, e * echoSpread * 0.14));
      ctx.restore();
    }

    // Crisp dark border + white-to-neon core gradient fill
    ctx.save();
    ctx.lineWidth = 10;
    ctx.strokeStyle = 'rgba(6, 10, 22, 0.90)';
    ctx.lineJoin = 'round';
    drawTrackedText((ch, x) => ctx.strokeText(ch, x, 0));

    ctx.shadowColor = color;
    ctx.shadowBlur = 18 + pulse * 8;
    const fillG = ctx.createLinearGradient(0, -sanSize * 0.45, 0, sanSize * 0.48);
    fillG.addColorStop(0, '#FFFFFF');
    fillG.addColorStop(0.64, '#FFFFFF');
    fillG.addColorStop(1, color);
    ctx.fillStyle = fillG;
    drawTrackedText((ch, x) => ctx.fillText(ch, x, 0));
    ctx.shadowBlur = 0;

    // Sweeping metallic specular sheen bar (gentle diagonal glint)
    if (age >= 0.18) {
      const sheenCycle = ((age - 0.18) % 1.15) / 1.15;
      const sx = lerp(-totalW * 0.72, totalW * 0.72, sheenCycle);
      ctx.save();
      ctx.globalCompositeOperation = 'source-atop';
      ctx.translate(sx, 0);
      ctx.rotate(-0.30);
      const sg = ctx.createLinearGradient(-20, 0, 20, 0);
      sg.addColorStop(0, 'rgba(255,255,255,0)');
      sg.addColorStop(0.5, 'rgba(255,255,255,0.62)');
      sg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = sg;
      ctx.fillRect(-24, -sanSize * 0.7, 48, sanSize * 1.4);
      ctx.restore();
    }
    ctx.restore();

    // Wide-tracked uppercase subtitle underneath exact-case SAN
    if (sub) {
      const subP = clamp((age - 0.06) / 0.20, 0, 1);
      const subEase = easeExpoOut(subP);
      const subTrack = lerp(14, 7, subEase);
      ctx.save();
      ctx.globalAlpha = subEase;
      ctx.font = `700 ${subSize}px "LocalOswald", "LocalInter", sans-serif`;
      const sChars = [...sub];
      const sWidths = sChars.map((ch) => ctx.measureText(ch).width);
      const sTotal = sWidths.reduce((a, b) => a + b, 0) + Math.max(0, sChars.length - 1) * subTrack;
      let sx = -sTotal * 0.5;
      const sy = sanSize * 0.60;
      ctx.fillStyle = color;
      ctx.shadowColor = color;
      ctx.shadowBlur = 10;
      ctx.textAlign = 'left';
      for (let i = 0; i < sChars.length; i++) {
        ctx.fillText(sChars[i], sx, sy);
        sx += sWidths[i] + subTrack;
      }
      ctx.restore();
    }
    ctx.restore();
  }
}

/**
 * Momentum-linked micro-SAN callout (kept clean and returns immediately when microSans is empty).
 */
export function drawMomentumMicroSan(ctx, W, H, t, xform, sqToBoardXY, TILE, hn) {
  if (!hn || !Array.isArray(hn.microSans) || hn.microSans.length === 0) return;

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

    ctx.fillStyle = color;
    ctx.fillRect(px + 4, py + 7, 4, ph - 14);

    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, px + pw * 0.5 + 3, py + ph * 0.5 + 1);
    ctx.restore();
  }
}
