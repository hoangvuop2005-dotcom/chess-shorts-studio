/**
 * studio/kinetic_puzzle/clone_pipeline/exact_fx_pack.mjs
 *
 * Opt-in cinematic VFX pack (`--fx-pack electric_cinema`) for retargeted
 * Chess Shorts rendered inside kinetic_puzzle_edit.html's exact_clone stage.
 *
 * Imports proven Canvas2D primitives from /studio/engine/vfx2d.mjs and stays
 * strictly fast on headless SwiftShader (zero backdrop-filter, zero per-pixel loops).
 */
import {
  drawGlassShatter,
  drawKatanaSlash,
  drawLightningBolt,
  drawStarburstRays,
  drawMotionTrail,
  drawRippleRing,
  drawPinLaser,
  drawElectricAura,
} from '/studio/engine/vfx2d.mjs';

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const lerp = (a, b, u) => a + (b - a) * u;
const easeOutCubic = (p) => 1 - Math.pow(1 - clamp(p, 0, 1), 3);
const asymSmoothstep = (p, pow = 1.35) => {
  const x = clamp(p, 0, 1);
  const q = 1 - Math.pow(1 - x, pow);
  return q * q * (3 - 2 * q);
};

function projectBoardToScreen(bx, by, W, H, cam, TILE) {
  const camRotRad = ((cam?.tiltDeg || 0) * Math.PI) / 180;
  const camScale = Math.max(0.50, cam?.zoom ?? 1.0);
  const lx = (bx - (cam?.fx ?? 4.0)) * TILE * camScale;
  const ly = (by - (cam?.fy ?? 4.0)) * TILE * camScale;
  const c = Math.cos(camRotRad);
  const s = Math.sin(camRotRad);
  return {
    x: W * 0.5 + lx * c - ly * s,
    y: H * 0.5 + lx * s + ly * c,
  };
}

/**
 * Inward-streaking particle vortex + compressing magnetic rings for anticipation/coil charge-ups.
 */
function drawChargeVortex(ctx, cx, cy, TILE, prog, t, color = '#00F0FF') {
  const p = clamp(prog, 0, 1);
  const fadeIn = clamp(p * 4.5, 0, 1);
  const fadeOut = p > 0.90 ? clamp((1 - p) / 0.10, 0, 1) : 1.0;
  const env = fadeIn * fadeOut;
  if (env <= 0.01) return;

  ctx.save();
  // Ambient charge core glow
  const rGlow = TILE * (0.95 + 1.15 * p);
  const gCore = ctx.createRadialGradient(cx, cy, TILE * 0.08, cx, cy, rGlow);
  gCore.addColorStop(0, color);
  gCore.addColorStop(0.35, color === '#FFD84A' ? 'rgba(255, 200, 50, 0.36)' : 'rgba(0, 224, 255, 0.38)');
  gCore.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.globalAlpha = (0.34 + 0.42 * p) * env;
  ctx.fillStyle = gCore;
  ctx.beginPath();
  ctx.arc(cx, cy, rGlow, 0, Math.PI * 2);
  ctx.fill();

  // 16 deterministic inward-streaking energy particles accelerating into (cx, cy)
  const N = 16;
  ctx.lineCap = 'round';
  for (let i = 0; i < N; i++) {
    const baseAng = (i / N) * Math.PI * 2 + p * 2.2 + t * (i % 2 === 0 ? 1.8 : -1.4);
    const cyc = (t * (1.7 + 0.9 * p) + i * 0.37) % 1;
    const rHead = lerp(2.35 * TILE, 0.20 * TILE, Math.pow(cyc, 1.35));
    const rTail = Math.min(2.55 * TILE, rHead + TILE * (0.32 + 0.34 * p));
    const pAlpha = Math.sin(cyc * Math.PI) * (0.55 + 0.45 * p) * env;
    if (pAlpha <= 0.02) continue;

    const x0 = cx + Math.cos(baseAng) * rTail;
    const y0 = cy + Math.sin(baseAng) * rTail;
    const x1 = cx + Math.cos(baseAng) * rHead;
    const y1 = cy + Math.sin(baseAng) * rHead;

    ctx.strokeStyle = i % 3 === 0 ? '#FFFFFF' : color;
    ctx.globalAlpha = pAlpha * 0.85;
    ctx.lineWidth = (2.2 + 2.6 * p) * (0.65 + 0.35 * cyc);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.globalAlpha = pAlpha;
    ctx.beginPath();
    ctx.arc(x1, y1, 2.8 + 2.0 * p, 0, Math.PI * 2);
    ctx.fill();
  }

  // 2 counter-rotating dashed magnetic rings compressing inward as charge completes
  const rOuter = lerp(1.25 * TILE, 0.52 * TILE, Math.pow(p, 0.85));
  const rInner = lerp(0.95 * TILE, 0.38 * TILE, Math.pow(p, 0.95));
  ctx.shadowColor = color;
  ctx.shadowBlur = 14 + 10 * p;
  for (const [rad, dir, lw, col, dash] of [
    [rOuter, 1, 3.6 + 2.2 * p, color, [20, 11]],
    [rInner, -1.6, 2.4 + 1.4 * p, '#FFFFFF', [12, 10]],
  ]) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(dir * (t * 4.0 + p * 3.8));
    ctx.globalAlpha = (0.58 + 0.38 * p) * env;
    ctx.strokeStyle = col;
    ctx.lineWidth = lw;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(8, rad), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

/**
 * 1. Phase-reactive studio glow & subtle cyber-grid/light shafts in 9:16 void bands.
 */
export function drawFxVoidBackdrop(ctx, W, H, fi, t, fx) {
  if (!fx) return;
  const ph = fx.phases || {};
  const missS = ph.missStart ?? 149;
  const windupS = ph.windupStart ?? 284;
  const finS = ph.finishStart ?? 392;
  const mateF = ph.mateFrame ?? 488;
  const pulses = fx.beatPulses || [322, 335, 357, 375, 392, mateF];
  let beatBoost = 0;
  for (const bp of pulses) {
    const d = fi - bp;
    if (d >= 0 && d < 12) {
      beatBoost = Math.max(beatBoost, Math.pow(1 - d / 12, 2.0));
    }
  }

  let cInner = 'rgba(40, 95, 165, 0.16)';
  let cAccent = 'rgba(65, 140, 255, 0.10)';
  let gridCol = 'rgba(110, 175, 255, 0.08)';
  let shaftCol = '#26e2ff';
  if (fi >= missS && fi < windupS) {
    const p = 0.72 + 0.28 * Math.sin(t * 7.5);
    cInner = `rgba(220, 48, 68, ${(0.20 * p).toFixed(3)})`;
    cAccent = `rgba(255, 65, 85, ${(0.11 * p).toFixed(3)})`;
    gridCol = `rgba(255, 82, 102, ${(0.085 * p).toFixed(3)})`;
    shaftCol = '#ff4058';
  } else if (fi >= windupS && fi < finS) {
    const a = clamp(0.24 + 0.16 * beatBoost, 0.18, 0.42);
    cInner = `rgba(0, 224, 255, ${a.toFixed(3)})`;
    cAccent = `rgba(0, 175, 255, ${(0.12 + 0.10 * beatBoost).toFixed(3)})`;
    gridCol = `rgba(0, 232, 255, ${(0.085 + 0.06 * beatBoost).toFixed(3)})`;
    shaftCol = '#26e2ff';
  } else if (fi >= finS && fi < mateF) {
    cInner = `rgba(54, 235, 130, ${(0.22 + 0.10 * beatBoost).toFixed(3)})`;
    cAccent = 'rgba(0, 215, 195, 0.12)';
    gridCol = 'rgba(72, 240, 155, 0.085)';
    shaftCol = '#4df59d';
  } else if (fi >= mateF) {
    const a = clamp(0.26 + 0.16 * beatBoost, 0.20, 0.44);
    cInner = `rgba(54, 235, 130, ${a.toFixed(3)})`;
    cAccent = `rgba(255, 214, 72, ${(0.14 + 0.12 * beatBoost).toFixed(3)})`;
    gridCol = `rgba(120, 245, 175, ${(0.09 + 0.05 * beatBoost).toFixed(3)})`;
    shaftCol = '#ffd84a';
  }

  ctx.save();
  const rMain = Math.max(W, H) * 0.62;
  const gCenter = ctx.createRadialGradient(W * 0.5, H * 0.5, rMain * 0.14, W * 0.5, H * 0.5, rMain);
  gCenter.addColorStop(0, cInner);
  gCenter.addColorStop(0.55, cAccent);
  gCenter.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = gCenter;
  ctx.fillRect(0, 0, W, H);

  if (H > W * 1.15) {
    const topH = Math.round(H * 0.24);
    const botY = Math.round(H * 0.76);
    const drawBand = (y0, h, isTop) => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, y0, W, h);
      ctx.clip();

      const step = 54;
      ctx.strokeStyle = gridCol;
      ctx.lineWidth = 1.1;
      const drift = (t * 28) % step;
      ctx.beginPath();
      for (let x = -step; x <= W + step; x += step) {
        ctx.moveTo(x + (isTop ? drift * 0.35 : -drift * 0.35), y0);
        ctx.lineTo(x + (isTop ? drift * 0.35 : -drift * 0.35), y0 + h);
      }
      for (let y = y0; y <= y0 + h + step; y += step) {
        const yy = isTop ? y + drift : y - drift;
        ctx.moveTo(0, yy);
        ctx.lineTo(W, yy);
      }
      ctx.stroke();

      ctx.globalAlpha = 0.085 + 0.05 * beatBoost;
      for (let i = 0; i < 3; i++) {
        const sx = W * (0.18 + i * 0.32) + Math.sin(t * 1.1 + i * 2.1) * 40;
        const sg = ctx.createLinearGradient(sx, y0, sx + 120, y0 + h);
        sg.addColorStop(0, 'rgba(255,255,255,0)');
        sg.addColorStop(0.5, shaftCol);
        sg.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.moveTo(sx - 45, y0);
        ctx.lineTo(sx + 45, y0);
        ctx.lineTo(sx + 165, y0 + h);
        ctx.lineTo(sx + 75, y0 + h);
        ctx.closePath();
        ctx.fill();
      }

      const vg = ctx.createLinearGradient(0, isTop ? y0 : y0 + h, 0, isTop ? y0 + h : y0);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, 'rgba(0,0,0,0.45)');
      ctx.fillStyle = vg;
      ctx.fillRect(0, y0, W, h);
      ctx.restore();
    };
    drawBand(0, topH, true);
    drawBand(botY, H - botY, false);
  }
  ctx.restore();
}

/**
 * 2. Under-piece VFX (corridor runway, comet trails, check lasers, rewind rings, ripples/starburst).
 */
export function drawFxBoardUnderPieces(ctx, TILE, fi, t, fx, sqToBoardXY) {
  if (!fx) return;

  // A. Corridor Plasma Runway during giant windup
  const wu = fx.windup;
  if (wu && fi >= wu.fStart && fi < wu.fEnd) {
    const wp = clamp((fi - wu.fStart) / Math.max(1, wu.fEnd - wu.fStart), 0, 1);
    const p0 = sqToBoardXY(wu.from);
    const p1 = sqToBoardXY(wu.to);
    const pulse = 0.7 + 0.3 * Math.sin(t * 18);

    ctx.save();
    for (let i = 0; i < (wu.corridorSquares || []).length; i++) {
      const sq = wu.corridorSquares[i];
      const sp = sqToBoardXY(sq);
      const frac = i / Math.max(1, wu.corridorSquares.length - 1);
      const heat = clamp(1 - Math.abs(frac - wp) * 2.2, 0.2, 1.0);
      const g = ctx.createRadialGradient(sp.cx, sp.cy, TILE * 0.08, sp.cx, sp.cy, TILE * 0.85);
      g.addColorStop(0, `rgba(110, 252, 255, ${(0.52 * heat * pulse).toFixed(3)})`);
      g.addColorStop(0.55, `rgba(0, 200, 255, ${(0.28 * heat).toFixed(3)})`);
      g.addColorStop(1, 'rgba(0, 140, 255, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(sp.bx * TILE - TILE * 0.25, sp.by * TILE - TILE * 0.25, TILE * 1.5, TILE * 1.5);
    }
    ctx.restore();

    drawPinLaser(ctx, p0.cx, p0.cy, p1.cx, p1.cy, t, wu.color || '#00F0FF', {
      alpha: 0.75 + 0.25 * wp,
      width: 6 + 6 * wp,
      mx: p1.cx,
      my: p1.cy,
    });
  }

  // A2. Anticipation / Coil Charge Vortexes (tracks square or precomputed path)
  for (const ch of fx.charges || []) {
    if (fi < ch.fStart || fi > ch.fEnd) continue;
    const prog = (fi - ch.fStart) / Math.max(1, ch.fEnd - ch.fStart);
    let cx, cy;
    if (Array.isArray(ch.points) && ch.points.length > 0) {
      const idx = clamp(fi - ch.fStart, 0, ch.points.length - 1);
      cx = ch.points[idx][0] * TILE;
      cy = ch.points[idx][1] * TILE;
    } else if (ch.from && ch.to && ch.from !== ch.to) {
      const p0 = sqToBoardXY(ch.from);
      const p1 = sqToBoardXY(ch.to);
      const u = asymSmoothstep(prog, 1.35);
      cx = lerp(p0.cx, p1.cx, u);
      cy = lerp(p0.cy, p1.cy, u);
    } else {
      const sp = sqToBoardXY(ch.sq || ch.from);
      cx = sp.cx;
      cy = sp.cy;
    }
    drawChargeVortex(ctx, cx, cy, TILE, prog, t, ch.color || '#00F0FF');
  }

  // A3. Pulsing Cage Corner Brackets around trapped/smothered squares
  for (const cg of fx.cageSquares || []) {
    if (fi < cg.fStart || fi > cg.fEnd) continue;
    const fadeIn = clamp((fi - cg.fStart + 1) / 5, 0, 1);
    const fadeOut = clamp((cg.fEnd - fi + 1) / 6, 0, 1);
    const pulse = 0.72 + 0.28 * Math.sin(t * 14);
    const sp = sqToBoardXY(cg.sq);
    const pad = TILE * 0.08;
    const x0 = sp.bx * TILE + pad;
    const y0 = sp.by * TILE + pad;
    const x1 = (sp.bx + 1) * TILE - pad;
    const y1 = (sp.by + 1) * TILE - pad;
    const arm = TILE * 0.24;
    ctx.save();
    ctx.globalAlpha = Math.min(fadeIn, fadeOut) * 0.88 * pulse;
    ctx.strokeStyle = cg.color || '#FF4058';
    ctx.shadowColor = cg.color || '#FF4058';
    ctx.shadowBlur = 10;
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'square';
    ctx.beginPath();
    ctx.moveTo(x0, y0 + arm); ctx.lineTo(x0, y0); ctx.lineTo(x0 + arm, y0);
    ctx.moveTo(x1 - arm, y0); ctx.lineTo(x1, y0); ctx.lineTo(x1, y0 + arm);
    ctx.moveTo(x0, y1 - arm); ctx.lineTo(x0, y1); ctx.lineTo(x0 + arm, y1);
    ctx.moveTo(x1 - arm, y1); ctx.lineTo(x1, y1); ctx.lineTo(x1, y1 - arm);
    ctx.stroke();
    ctx.restore();
  }

  // B. Piece Motion Comet Trails (matches asymSmoothstep / parabolic Knight arc)
  for (const tr of fx.trails || []) {
    if (fi < tr.fStart || fi > tr.fEnd) continue;
    const rawP = clamp((fi - tr.fStart) / Math.max(1, tr.fEnd - tr.fStart), 0, 1);
    const p = tr.ease === 'pow'
      ? Math.pow(rawP, 1.55)
      : tr.ease === 'asym'
        ? asymSmoothstep(rawP, tr.pow || 1.35)
        : easeOutCubic(rawP);
    const p0 = sqToBoardXY(tr.from);
    const p1 = sqToBoardXY(tr.to);
    const color = tr.color || '#00E5FF';
    if (tr.isArc) {
      const steps = 16;
      const tTail = Math.max(0, rawP - 0.50);
      const liftTile = tr.liftTile ?? 0.30;
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const rp = lerp(tTail, rawP, i / steps);
        const u = tr.ease === 'pow'
          ? Math.pow(rp, 1.55)
          : tr.ease === 'asym'
            ? asymSmoothstep(rp, tr.pow || 1.35)
            : easeOutCubic(rp);
        const arc = Math.pow(Math.sin(Math.PI * rp), 2);
        const x = lerp(p0.cx, p1.cx, u);
        const y = lerp(p0.cy, p1.cy, u) - liftTile * TILE * arc;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      const grad = ctx.createLinearGradient(p0.cx, p0.cy, p1.cx, p1.cy);
      grad.addColorStop(0, 'rgba(255,255,255,0)');
      grad.addColorStop(0.55, color);
      grad.addColorStop(1, '#FFFFFF');
      ctx.strokeStyle = grad;
      ctx.lineWidth = tr.width || 16;
      ctx.lineCap = 'round';
      ctx.shadowColor = color;
      ctx.shadowBlur = 14;
      ctx.globalAlpha = 0.80 * (1 - Math.max(0, rawP - 0.82) / 0.18);
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.save();
      ctx.globalAlpha = 0.82 * (1 - Math.max(0, rawP - 0.82) / 0.18);
      drawMotionTrail(ctx, p0.cx, p0.cy, p1.cx, p1.cy, p, color, { width: tr.width || 18 });
      ctx.restore();
    }
  }

  // C. Check / Double-Check Threat Lasers
  for (const lz of fx.lasers || []) {
    if (fi < lz.fStart || fi > lz.fEnd) continue;
    const p0 = sqToBoardXY(lz.from);
    const p1 = sqToBoardXY(lz.to);
    const fadeIn = clamp((fi - lz.fStart + 1) / 4, 0, 1);
    const fadeOut = clamp((lz.fEnd - fi + 1) / 6, 0, 1);
    drawPinLaser(ctx, p0.cx, p0.cy, p1.cx, p1.cy, t, lz.color || '#FF4D5A', {
      alpha: Math.min(fadeIn, fadeOut) * (lz.alpha ?? 0.9),
      width: lz.width || 7,
      mx: p1.cx,
      my: p1.cy,
    });
  }

  // D. Chrono Rewind Rings
  const rw = fx.rewind;
  if (rw && fi >= rw.fStart && fi <= rw.fEnd) {
    const rp = clamp((fi - rw.fStart) / Math.max(1, rw.fEnd - rw.fStart), 0, 1);
    const env = Math.sin(rp * Math.PI);
    const p0 = sqToBoardXY(rw.from);
    const p1 = sqToBoardXY(rw.to);
    ctx.save();
    for (const [pt, col, dir] of [[p0, '#00E5FF', -1], [p1, '#B46CFF', 1]]) {
      ctx.save();
      ctx.translate(pt.cx, pt.cy);
      ctx.rotate(dir * t * 5.2);
      ctx.globalAlpha = 0.72 * env;
      ctx.strokeStyle = col;
      ctx.lineWidth = 4.5;
      ctx.shadowColor = col;
      ctx.shadowBlur = 16;
      ctx.setLineDash([22, 12]);
      ctx.beginPath();
      ctx.arc(0, 0, TILE * (0.44 + 0.24 * Math.sin(rp * Math.PI)), 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(0, 0, TILE * 0.28, -Math.PI * 0.4, Math.PI * 0.9);
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
    drawRippleRing(ctx, p1.cx, p1.cy, rp, TILE * 1.45, '#00E5FF', 7);
  }

  // E. Crisp Short-Lived Impact Shockwave Ripples & Sleek Starburst Rays
  for (const imp of fx.impacts || []) {
    if (fi < imp.f || fi >= imp.f + imp.dur) continue;
    const prog = (fi - imp.f) / Math.max(1, imp.dur);
    const sp = sqToBoardXY(imp.sq);
    if (imp.starburst) {
      drawStarburstRays(ctx, sp.cx, sp.cy, prog, {
        rays: imp.rays || 18,
        maxR: imp.starR || TILE * 2.4,
        colorA: imp.colorA || 'rgba(255, 255, 255, 0.78)',
        colorB: imp.colorB || 'rgba(0, 230, 255, 0.46)',
        alpha: imp.alpha ?? 0.72,
      });
    }
    drawRippleRing(ctx, sp.cx, sp.cy, prog, imp.maxR || TILE * 1.75, imp.color || '#00F0FF', imp.lineW || 8);
  }
}

/**
 * 3. Over-piece VFX (ghost refutation hologram, electric auras, lightning bolts, katana slashes).
 */
export function drawFxBoardOverPieces(ctx, TILE, fi, t, fx, sqToBoardXY, pieceImgs, pieceDrawScale, offY) {
  if (!fx) return;

  // A. Ghost Refutation Hologram (translucent crimson enemy capture inside Mistake span)
  const gr = fx.ghostRefutation;
  if (gr && fi >= gr.fStart && fi <= gr.fEnd) {
    const p0 = sqToBoardXY(gr.from);
    const p1 = sqToBoardXY(gr.to);
    const glideEnd = gr.fLand ?? (gr.fStart + Math.round((gr.fEnd - gr.fStart) * 0.55));
    const gp = clamp((fi - gr.fStart) / Math.max(1, glideEnd - gr.fStart), 0, 1);
    const u = easeOutCubic(gp);
    const fadeIn = clamp((fi - gr.fStart + 1) / 5, 0, 1);
    const fadeOut = clamp((gr.fEnd - fi + 1) / 8, 0, 1);
    const env = Math.min(fadeIn, fadeOut);

    drawPinLaser(ctx, p0.cx, p0.cy, p1.cx, p1.cy, t, '#FF2E4C', {
      alpha: 0.72 * env,
      width: 6,
      mx: p1.cx,
      my: p1.cy,
    });

    const img = pieceImgs?.[gr.pieceCode];
    if (img) {
      const gx = lerp(p0.cx, p1.cx, u);
      const gy = lerp(p0.cy, p1.cy, u);
      const pSz = TILE * (pieceDrawScale || 1.0);
      const pOff = -pSz * 0.5;
      ctx.save();
      ctx.globalAlpha = 0.76 * env;
      ctx.shadowColor = '#FF2A45';
      ctx.shadowBlur = 24;
      ctx.translate(gx, gy + offY);
      ctx.drawImage(img, pOff, pOff, pSz, pSz);
      // Crimson holographic tint pulse
      ctx.globalAlpha = 0.30 * env;
      ctx.fillStyle = '#FF3048';
      ctx.beginPath();
      ctx.arc(0, 0, TILE * 0.36, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (fi >= glideEnd) {
      const ip = clamp((fi - glideEnd) / Math.max(1, gr.fEnd - glideEnd), 0, 1);
      drawRippleRing(ctx, p1.cx, p1.cy, ip, TILE * 1.15, '#FF3048', 7);
    }
  }

  // B. Orbiting Electric Auras (follows stationary or moving sq/pos)
  for (const au of fx.auras || []) {
    if (fi < au.fStart || fi > au.fEnd) continue;
    let cx, cy;
    if (au.from && au.to && au.from !== au.to) {
      const p0 = sqToBoardXY(au.from);
      const p1 = sqToBoardXY(au.to);
      const u = clamp((fi - au.fStart) / Math.max(1, au.fEnd - au.fStart), 0, 1);
      cx = lerp(p0.cx, p1.cx, u);
      cy = lerp(p0.cy, p1.cy, u);
    } else {
      const sp = sqToBoardXY(au.sq || au.from);
      cx = sp.cx;
      cy = sp.cy;
    }
    const env = Math.min(clamp((fi - au.fStart + 1) / 4, 0, 1), clamp((au.fEnd - fi + 1) / 5, 0, 1));
    ctx.save();
    ctx.globalAlpha = env * (au.alpha ?? 0.92);
    drawElectricAura(ctx, cx, cy, (au.radiusTile ?? 0.48) * TILE, t, au.color || '#00E5FF');
    ctx.restore();
  }

  // C. Jagged Multi-Branch Lightning Strikes
  for (const bt of fx.bolts || []) {
    if (fi < bt.fStart || fi > bt.fEnd) continue;
    const prog = (fi - bt.fStart) / Math.max(1, bt.fEnd - bt.fStart + 1);
    const p0 = bt.from === 'SKY'
      ? { cx: sqToBoardXY(bt.to).cx + (bt.skyOffsetX ?? -0.45) * TILE, cy: sqToBoardXY(bt.to).cy - 3.6 * TILE }
      : sqToBoardXY(bt.from);
    const p1 = sqToBoardXY(bt.to);
    drawLightningBolt(ctx, p0.cx, p0.cy, p1.cx, p1.cy, prog, bt.seed || 11, {
      color: bt.color || '#00E5FF',
      segments: bt.segments || 14,
      jitter: (bt.jitterTile ?? 0.46) * TILE,
    });
  }

  // D. Diagonal Katana Slashes
  for (const sl of fx.slashes || []) {
    if (fi < sl.fStart || fi > sl.fEnd) continue;
    const prog = (fi - sl.fStart) / Math.max(1, sl.fEnd - sl.fStart + 1);
    const sp = sqToBoardXY(sl.sq);
    const span = (sl.spanTile ?? 1.85) * TILE;
    const ang = ((sl.angleDeg ?? -38) * Math.PI) / 180;
    const dx = Math.cos(ang) * span;
    const dy = Math.sin(ang) * span;
    drawKatanaSlash(ctx, sp.cx - dx, sp.cy - dy, sp.cx + dx, sp.cy + dy, prog, {
      color: sl.color || '#00F0FF',
      width: sl.width || 16,
    });
  }
}

/**
 * 4. Post-lighting screen-space VFX (peak RGB split, checkmate glass shatter, neon edge-bar glow).
 */
export function drawFxScreenPost(ctx, W, H, fi, t, fx, cam, BOARD_SIZE, TILE, sqToBoardXY, scratchCv, scratchCtx) {
  if (!fx) return;

  // A. Peak-impact RGB chromatic split (strictly on hit frames, non-darkening screen blend)
  for (const rp of fx.rgbPulses || []) {
    if (fi < rp.f || fi >= rp.f + rp.dur) continue;
    const prog = (fi - rp.f) / Math.max(1, rp.dur);
    const env = Math.pow(1 - prog, 1.5);
    const dx = (rp.shiftPx || 12) * env;
    if (dx < 1.2) continue;

    if (scratchCv.width !== W || scratchCv.height !== H) {
      scratchCv.width = W;
      scratchCv.height = H;
    }
    scratchCtx.clearRect(0, 0, W, H);
    scratchCtx.drawImage(ctx.canvas, 0, 0);

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = 0.22 * env;
    ctx.drawImage(scratchCv, dx, -dx * 0.15);
    ctx.drawImage(scratchCv, -dx, dx * 0.15);
    ctx.restore();
    break;
  }

  // B. Checkmate Glass Shatter Web radiating from checkmated King (dark shadow outline for light squares)
  const sh = fx.shatter;
  if (sh && fi >= sh.fStart && fi <= sh.fEnd) {
    const prog = clamp((fi - sh.fStart) / Math.max(1, sh.fEnd - sh.fStart), 0, 1);
    const kPt = sqToBoardXY(sh.sq);
    const scr = projectBoardToScreen(kPt.bx + 0.5, kPt.by + 0.5, W, H, cam, TILE);
    ctx.save();
    ctx.shadowColor = 'rgba(10, 12, 22, 0.72)';
    ctx.shadowBlur = 7;
    ctx.shadowOffsetX = 2;
    ctx.shadowOffsetY = 2;
    ctx.globalAlpha = 0.90;
    drawGlassShatter(ctx, W, H, prog, scr.x, scr.y, sh.seed || 19, {
      rays: sh.rays || 18,
      rings: sh.rings || 3,
      shards: sh.shards || 28,
    });
    ctx.restore();
  }

  // C. Subtle neon glow halo behind top/bottom accent bars post-drop (dynamic phase bounds)
  const ph = fx.phases || {};
  const dropF = ph.dropFrame ?? 322;
  const finS = ph.finishStart ?? 392;
  const mateF = ph.mateFrame ?? 488;
  const outroS = ph.outroStart ?? 534;
  if (fi >= dropF && fi < outroS) {
    const col = fi >= mateF
      ? 'rgba(255, 214, 72, 0.36)'
      : fi >= finS
        ? 'rgba(56, 238, 138, 0.35)'
        : 'rgba(0, 226, 255, 0.38)';
    ctx.save();
    const gTop = ctx.createLinearGradient(0, 0, 0, 28);
    gTop.addColorStop(0, col);
    gTop.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gTop;
    ctx.fillRect(0, 0, W, 28);

    const gBot = ctx.createLinearGradient(0, H, 0, H - 28);
    gBot.addColorStop(0, col);
    gBot.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gBot;
    ctx.fillRect(0, H - 28, W, 28);
    ctx.restore();
  }
}
