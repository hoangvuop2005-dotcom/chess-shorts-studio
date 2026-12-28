/**
 * studio/kinetic_puzzle/hyper_neon_vfx.mjs
 *
 * Modular, 100% deterministic Canvas 2D Hyper-Neon VFX Suite for Kinetic Tactical Puzzle Shorts.
 * Imports procedural primitives from studio/engine/vfx2d.mjs and keeps zero Math.random() calls
 * and zero CSS backdrop-filter so parallel 4-worker SwiftShader rendering is razor-sharp and seam-free.
 */
import {
  drawKatanaSlash,
  drawLightningBolt,
  drawStarburstRays,
  drawMotionTrail,
  drawRippleRing,
  drawPinLaser,
  drawElectricAura,
} from '../engine/vfx2d.mjs';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / Math.max(1e-5, e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

function seededRandom(seed) {
  let s = (Math.floor(Math.abs(seed) * 9973) + 1337) % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function hash1(n) {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function parseHex(hex) {
  const clean = (hex || '#00F5FF').replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16) || 0,
    parseInt(clean.slice(2, 4), 16) || 0,
    parseInt(clean.slice(4, 6), 16) || 0,
  ];
}

function lerpHex(hexA, hexB, t) {
  const a = parseHex(hexA);
  const b = parseHex(hexB);
  const u = clamp(t, 0, 1);
  const r = Math.round(lerp(a[0], b[0], u));
  const g = Math.round(lerp(a[1], b[1], u));
  const bl = Math.round(lerp(a[2], b[2], u));
  return `rgb(${r}, ${g}, ${bl})`;
}

export function hexToRgba(hex, alpha) {
  const [r, g, b] = parseHex(hex);
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1).toFixed(3)})`;
}

/**
 * Computes progressive 5-Act Hyper-Neon visual phase state.
 * Smoothly shifts from Cyber Slate-Silver (Prelude) to Cyber Obsidian (Drop -> Finale)
 * keeping Black Chess.com Neo pieces crisp and readable against #3D4B68 / #232D44 tiles.
 */
export function getHyperPhase(t, hn) {
  const ph = hn?.phases || {};
  const missT = ph.missTime ?? 5.4;
  const montageStart = ph.montageStart ?? 6.2;
  const montageEnd = ph.montageEnd ?? 9.35;
  const windupStart = ph.windupStart ?? 9.5;
  const dropT = ph.dropTime ?? 10.67;
  const greenT = ph.greenSlamTime ?? 15.37;
  const mateT = ph.mateMorphTime ?? 18.5;

  const darkBlend = smoothstep(windupStart, dropT - 0.04, t);

  let act = 'prelude';
  let label = 'SPOT THE BRILLIANT MOVE';
  let accent = '#00F5FF';
  let accent2 = '#3A86FF';
  let nebula = '#0C2340';

  if (t >= mateT) {
    act = 'mate';
    label = 'CHECKMATE #';
    accent = '#FFD700';
    accent2 = '#FF2E54';
    nebula = '#2B1410';
  } else if (t >= greenT) {
    act = 'emerald';
    label = 'FORCED WIN';
    accent = '#2DFF64';
    accent2 = '#00F5A0';
    nebula = '#092B1B';
  } else if (t >= dropT) {
    act = 'drop';
    label = 'BRILLIANT !!';
    accent = '#00F5FF';
    accent2 = '#00A8FF';
    nebula = '#06263A';
  } else if (t >= windupStart) {
    act = 'windup';
    label = 'CHARGING SACRIFICE';
    accent = '#00F5FF';
    accent2 = '#6BFFFF';
    nebula = '#072138';
  } else if (t >= missT && t < montageEnd + 0.1) {
    act = t >= montageStart ? 'mistake' : 'miss';
    label = 'MISTAKE ×';
    accent = '#FF2E54';
    accent2 = '#FF7A00';
    nebula = '#2A0D16';
  }

  // Medium-deep cool steel-navy Cyber Obsidian tiles preserve crisp contrast for Black Neo pieces!
  const lightTile = lerpHex('#DCE3EE', '#3D4B68', darkBlend);
  const darkTile = lerpHex('#7E8CA6', '#232D44', darkBlend);
  const borderGlow = lerpHex('#4CC9F0', accent, Math.max(0.35, darkBlend));

  return {
    act,
    label,
    accent,
    accent2,
    nebula,
    darkBlend,
    lightTile,
    darkTile,
    borderGlow,
    gridAlpha: lerp(0.18, 0.34, darkBlend),
  };
}

/**
 * Exact forward projection matching bCtx camera transform in kinetic_puzzle_edit.html.
 */
export function boardToScreen(px, py, xform, TILE) {
  const dx = px - xform.fx * TILE;
  const dy = py - xform.fy * TILE;
  const sx = dx * xform.scale;
  const sy = dy * xform.scale;
  const cos = Math.cos(xform.rotRad);
  const sin = Math.sin(xform.rotRad);
  return {
    x: xform.cx + sx * cos - sy * sin,
    y: xform.cy + sx * sin + sy * cos,
  };
}

/**
 * Background cyber nebula void, animated perspective/planar grid, and floating neon embers.
 */
export function drawCyberVoid(ctx, W, H, t, phase, isVertical) {
  const grad = ctx.createRadialGradient(
    W * 0.5,
    H * 0.5,
    Math.min(W, H) * 0.08,
    W * 0.5,
    H * 0.5,
    Math.max(W, H) * 0.78
  );
  grad.addColorStop(0, phase.nebula);
  grad.addColorStop(0.55, '#0A1224');
  grad.addColorStop(1, '#05070E');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Animated cyber grid (especially dramatic in 9:16 top/bottom wings and zoomed-out angles)
  const step = isVertical ? 72 : 90;
  const scrollY = (t * 28) % step;
  ctx.save();
  ctx.strokeStyle = hexToRgba(phase.accent, isVertical ? 0.16 : 0.11);
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (let x = 0; x <= W; x += step) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
  }
  for (let y = scrollY - step; y <= H + step; y += step) {
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
  }
  ctx.stroke();

  // Horizontal horizon glow line in vertical wings
  if (isVertical) {
    const boardHalf = W * 0.5;
    const topEdge = H * 0.5 - boardHalf;
    const botEdge = H * 0.5 + boardHalf;
    for (const ey of [topEdge - 2, botEdge + 2]) {
      const hg = ctx.createLinearGradient(0, ey - 32, 0, ey + 32);
      hg.addColorStop(0, 'rgba(0,0,0,0)');
      hg.addColorStop(0.5, hexToRgba(phase.accent, 0.24));
      hg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = hg;
      ctx.fillRect(0, ey - 32, W, 64);
    }
  }
  ctx.restore();

  // 32 deterministic floating ambient neon ember particles
  ctx.save();
  for (let i = 0; i < 32; i++) {
    const rx = hash1(i * 11.3 + 1.7);
    const ry = hash1(i * 19.7 + 4.2);
    const sp = 0.035 + hash1(i * 7.9) * 0.055;
    const drift = Math.sin(t * (0.9 + (i % 5) * 0.2) + i * 2.1) * 18;
    const x = rx * W + drift;
    const y = ((ry - t * sp) % 1 + 1) % 1 * H;
    const r = 1.6 + (i % 4) * 1.1;
    const flicker = 0.35 + 0.65 * Math.abs(Math.sin(t * 2.8 + i * 1.7));
    const col = i % 3 === 0 ? phase.accent2 : (i % 5 === 0 ? '#FFFFFF' : phase.accent);
    ctx.globalAlpha = flicker * (isVertical ? 0.68 : 0.48);
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Glowing neon chessboard grid lines, outer cyber frame, corner brackets, and animated railgun corridor.
 */
export function drawCyberBoardEnhancements(ctx, BOARD_SIZE, TILE, t, phase, corridorGlow, sqToBoardXY) {
  ctx.save();
  // Subtle crisp neon tile borders
  ctx.strokeStyle = hexToRgba(phase.borderGlow, phase.gridAlpha);
  ctx.lineWidth = lerp(1.0, 2.0, phase.darkBlend);
  ctx.beginPath();
  for (let i = 1; i < 8; i++) {
    const p = i * TILE;
    ctx.moveTo(p, 0);
    ctx.lineTo(p, BOARD_SIZE);
    ctx.moveTo(0, p);
    ctx.lineTo(BOARD_SIZE, p);
  }
  ctx.stroke();

  // Outer perimeter neon border
  ctx.strokeStyle = phase.accent;
  ctx.lineWidth = 4;
  ctx.shadowColor = phase.accent;
  ctx.shadowBlur = 18;
  ctx.strokeRect(2, 2, BOARD_SIZE - 4, BOARD_SIZE - 4);

  // Corner cyber brackets
  const brk = TILE * 0.48;
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 3.5;
  ctx.shadowColor = phase.accent;
  ctx.shadowBlur = 14;
  const corners = [
    [0, 0, 1, 1],
    [BOARD_SIZE, 0, -1, 1],
    [0, BOARD_SIZE, 1, -1],
    [BOARD_SIZE, BOARD_SIZE, -1, -1],
  ];
  for (const [cx, cy, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx + dx * brk, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + dy * brk);
    ctx.stroke();
  }
  ctx.restore();

  // Animated Railgun charging corridor with surging energy chevrons (>>>)
  if (corridorGlow && Array.isArray(corridorGlow.sqs) && corridorGlow.sqs.length >= 2) {
    const p = clamp(corridorGlow.p || 0, 0, 1);
    const s0 = sqToBoardXY(corridorGlow.sqs[0]);
    const s1 = sqToBoardXY(corridorGlow.sqs[corridorGlow.sqs.length - 1]);
    const angle = Math.atan2(s1.cy - s0.cy, s1.cx - s0.cx);
    const totalLen = Math.hypot(s1.cx - s0.cx, s1.cy - s0.cy) + TILE * 0.6;
    const minX = Math.min(...corridorGlow.sqs.map((sq) => sqToBoardXY(sq).bx)) * TILE;
    const minY = Math.min(...corridorGlow.sqs.map((sq) => sqToBoardXY(sq).by)) * TILE;
    const maxX = (Math.max(...corridorGlow.sqs.map((sq) => sqToBoardXY(sq).bx)) + 1) * TILE;
    const maxY = (Math.max(...corridorGlow.sqs.map((sq) => sqToBoardXY(sq).by)) + 1) * TILE;

    ctx.save();
    // Pulsing neon corridor frame
    const pulse = 0.55 + 0.45 * Math.sin(t * (10 + p * 18));
    ctx.fillStyle = `rgba(0, 245, 255, ${(0.18 + 0.24 * p + 0.08 * pulse).toFixed(3)})`;
    ctx.fillRect(minX, minY, maxX - minX, maxY - minY);
    ctx.strokeStyle = '#00F5FF';
    ctx.lineWidth = 4;
    ctx.shadowColor = '#00F5FF';
    ctx.shadowBlur = 20;
    ctx.strokeRect(minX + 2, minY + 2, maxX - minX - 4, maxY - minY - 4);

    // Clip to corridor box and draw racing chevrons pointing from->to
    ctx.beginPath();
    ctx.rect(minX, minY, maxX - minX, maxY - minY);
    ctx.clip();
    ctx.translate(s0.cx, s0.cy);
    ctx.rotate(angle);
    const spacing = TILE * 0.58;
    const travel = ((t * (220 + p * 460)) % spacing);
    ctx.strokeStyle = '#E0FFFF';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let x = -spacing + travel; x < totalLen + spacing; x += spacing) {
      const a = 0.28 + 0.62 * clamp(x / totalLen, 0, 1);
      ctx.globalAlpha = a;
      ctx.beginPath();
      ctx.moveTo(x - 18, -TILE * 0.28);
      ctx.lineTo(x + 14, 0);
      ctx.lineTo(x - 18, TILE * 0.28);
      ctx.stroke();
    }
    ctx.restore();
  }
}

/**
 * Giant Rook railgun charging aura, inward energy streaks, and high-voltage crackles.
 */
export function drawRailgunCharge(ctx, mx, my, scale, wp, t, TILE, targetPt = null) {
  const p = clamp(wp, 0, 1);
  // Radial cyan power core behind the giant Rook
  ctx.save();
  const coreR = TILE * (0.95 + p * 0.55) * Math.max(0.9, scale * 0.52);
  const g = ctx.createRadialGradient(mx, my, 4, mx, my, coreR);
  g.addColorStop(0, `rgba(220, 255, 255, ${(0.42 + p * 0.36).toFixed(3)})`);
  g.addColorStop(0.45, `rgba(0, 245, 255, ${(0.28 + p * 0.28).toFixed(3)})`);
  g.addColorStop(1, 'rgba(0, 245, 255, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(mx, my, coreR, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 2 pulsing converging cyan shock-rings collapsing into the charging Rook
  ctx.save();
  ctx.strokeStyle = '#00F5FF';
  ctx.shadowColor = '#00F5FF';
  ctx.shadowBlur = 14;
  for (let ri = 0; ri < 2; ri++) {
    const cyc = (t * (1.8 + p * 1.4) + ri * 0.5) % 1;
    const rr = lerp(TILE * (1.85 - p * 0.28), TILE * 0.28, cyc);
    ctx.globalAlpha = Math.sin(cyc * Math.PI) * (0.34 + 0.38 * p);
    ctx.lineWidth = 2.0 + (1 - cyc) * 2.5;
    ctx.beginPath();
    ctx.arc(mx, my, rr, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // 24 deterministic inward-pulling charge streaks spiraling into the Rook
  ctx.save();
  ctx.shadowColor = '#00F5FF';
  ctx.shadowBlur = 12;
  ctx.lineCap = 'round';
  for (let i = 0; i < 24; i++) {
    const baseAng = (i / 24) * Math.PI * 2 + t * (1.8 + p * 3.5);
    const cycle = (hash1(i * 13.1) + t * (1.7 + p * 2.2)) % 1;
    const dist = lerp(TILE * 1.95 * (1.0 - p * 0.22), TILE * 0.25, cycle);
    const tail = dist + 22 + 28 * p;
    const x0 = mx + Math.cos(baseAng) * tail;
    const y0 = my + Math.sin(baseAng) * tail;
    const x1 = mx + Math.cos(baseAng + 0.14) * dist;
    const y1 = my + Math.sin(baseAng + 0.14) * dist;
    ctx.globalAlpha = Math.sin(cycle * Math.PI) * (0.45 + p * 0.5);
    ctx.strokeStyle = i % 3 === 0 ? '#FFFFFF' : '#00F5FF';
    ctx.lineWidth = 2.4 + (i % 2) * 1.4;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }
  ctx.restore();

  // Orbiting electric aura from shared vfx2d suite
  drawElectricAura(ctx, mx, my, TILE * 0.52 * Math.max(1.0, scale * 0.88), t, '#00F5FF');

  // Target-lock lightning tether flickering from Rook toward h6 once charged past 55%
  if (targetPt && p > 0.55) {
    const tp = clamp((p - 0.55) / 0.45, 0, 1);
    const rndT = seededRandom(Math.floor(t * 28) + 931);
    ctx.save();
    ctx.strokeStyle = '#E0FFFF';
    ctx.shadowColor = '#00F5FF';
    ctx.shadowBlur = 16;
    ctx.globalAlpha = 0.42 + 0.46 * tp;
    ctx.lineWidth = 2.2 + tp * 2.4;
    ctx.beginPath();
    ctx.moveTo(mx, my);
    for (let s = 1; s < 6; s++) {
      const u = s / 6;
      const bx = lerp(mx, targetPt.cx, u);
      const by = lerp(my, targetPt.cy, u);
      const perp = (rndT() - 0.5) * 28 * Math.sin(u * Math.PI);
      ctx.lineTo(bx, by + perp);
    }
    ctx.lineTo(targetPt.cx, targetPt.cy);
    ctx.stroke();
    ctx.restore();
  }

  // High-voltage jagged crackles once charge builds up
  if (p > 0.35) {
    const rnd = seededRandom(Math.floor(t * 24) + 811);
    ctx.save();
    ctx.strokeStyle = '#FFFFFF';
    ctx.shadowColor = '#00F5FF';
    ctx.shadowBlur = 16;
    ctx.lineWidth = 2.6;
    for (let k = 0; k < 3; k++) {
      const a0 = rnd() * Math.PI * 2;
      const r0 = TILE * 0.35 * scale;
      const r1 = r0 + TILE * (0.42 + p * 0.45);
      ctx.beginPath();
      for (let s = 0; s <= 5; s++) {
        const u = s / 5;
        const rr = lerp(r0, r1, u);
        const aa = a0 + (rnd() - 0.5) * 0.38;
        const px = mx + Math.cos(aa) * rr;
        const py = my + Math.sin(aa) * rr;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
}

/**
 * Returns crisp outer drop-glow shadow config so both Black & White Chess.com Neo PNGs
 * stay razor-sharp and unmistakable on the dark Cyber Obsidian board phase.
 */
export function getPieceNeonShadow(code, darkBlend, phase) {
  if (darkBlend <= 0.15 || !code) {
    return { color: 'rgba(0,0,0,0.22)', blur: 5, offsetY: 2 };
  }
  const isBlack = code[0] === 'b';
  if (isBlack) {
    return {
      color: `rgba(215, 245, 255, ${(0.62 * darkBlend).toFixed(3)})`,
      blur: Math.round(12 * darkBlend + 2),
      offsetY: 0,
    };
  }
  return {
    color: hexToRgba(phase.accent, 0.52 * darkBlend),
    blur: Math.round(11 * darkBlend + 2),
    offsetY: 0,
  };
}

function getMoveGlowColor(ev, phase) {
  if (!ev) return phase.accent;
  if (ev.isDropSlam || ev.classification === 'brilliant') return '#00F5FF';
  if (ev.isRewind) return '#FF7A00';
  if (ev.classification === 'miss' || ev.classification === 'mistake') return '#FF2E54';
  if (ev.classification === 'inaccuracy') return '#FFD93D';
  if (ev.classification === 'best_green' || ev.phase === 'finish') return '#2DFF64';
  if (ev.isCheckmate || ev.phase === 'mate') return '#FFD700';
  return phase.accent;
}

/**
 * Board-space UNDER-piece VFX: comet trails, landing shockwave ripples, starburst rays, neon check/mate frames.
 */
export function drawUnderPieceVfx(ctx, state) {
  const { t, TILE, sqToBoardXY, activeMove, activeMoveP, script, hn, phase, checkSq, mateEscape, checkMuted } = state;

  // Starburst impact rays under hero pieces
  for (const sb of (hn?.starbursts || [])) {
    const dt = t - sb.t;
    if (dt >= 0 && dt <= sb.dur) {
      const p = sqToBoardXY(sb.sq);
      drawStarburstRays(ctx, p.cx, p.cy, dt / sb.dur, {
        rays: sb.rays ?? 22,
        maxR: sb.maxR ?? 320,
        colorA: sb.colorA || 'rgba(255, 255, 255, 0.90)',
        colorB: sb.colorB || hexToRgba(phase.accent, 0.52),
        alpha: sb.alpha ?? 0.85,
      });
    }
  }

  // Pulsing neon border on checkmate escape squares or active check square
  if (mateEscape && mateEscape.length > 0) {
    const pulse = 0.65 + 0.35 * Math.sin(t * 14);
    ctx.save();
    for (let i = 0; i < mateEscape.length; i++) {
      const p = sqToBoardXY(mateEscape[i]);
      ctx.strokeStyle = i === 0 ? '#FFD700' : '#FF2E54';
      ctx.lineWidth = i === 0 ? 5.5 : 3.8;
      ctx.shadowColor = i === 0 ? '#FFD700' : '#FF2E54';
      ctx.shadowBlur = 18;
      ctx.globalAlpha = pulse;
      ctx.strokeRect(p.bx * TILE + 4, p.by * TILE + 4, TILE - 8, TILE - 8);
    }
    ctx.restore();
  } else if (checkSq) {
    const p = sqToBoardXY(checkSq);
    const col = checkMuted ? '#FF9F43' : (phase.act === 'emerald' ? '#2DFF64' : '#FF2E54');
    const pulse = 0.58 + 0.42 * Math.sin(t * 16);
    ctx.save();
    ctx.strokeStyle = col;
    ctx.lineWidth = 4.5;
    ctx.shadowColor = col;
    ctx.shadowBlur = 18;
    ctx.globalAlpha = pulse;
    ctx.strokeRect(p.bx * TILE + 4, p.by * TILE + 4, TILE - 8, TILE - 8);
    ctx.restore();
  }

  // Piece flight comet trail strictly on brilliant drop slam (clean glides on normal pawns/kings)
  if (activeMove && activeMove.isDropSlam && activeMove.from && activeMove.to) {
    const p0 = sqToBoardXY(activeMove.from);
    const p1 = sqToBoardXY(activeMove.to);
    const col = getMoveGlowColor(activeMove, phase);
    drawMotionTrail(ctx, p0.cx, p0.cy, p1.cx, p1.cy, clamp(activeMoveP, 0.02, 0.99), col, {
      width: 34,
    });
  }

  // Expanding shockwave ripple rings strictly on hero impacts (brilliantDrop + promotion morphs)
  for (const ev of (script.events || [])) {
    if (ev.type === 'brilliantDrop') {
      const dt = t - ev.t;
      if (dt >= 0 && dt <= 0.40 && ev.to) {
        const p = sqToBoardXY(ev.to);
        drawRippleRing(ctx, p.cx, p.cy, dt / 0.40, TILE * 1.45, getMoveGlowColor(ev, phase), 9);
      }
      if (Array.isArray(ev.pulseBeats)) {
        for (const bt of ev.pulseBeats) {
          const bdt = t - bt;
          if (bdt >= 0 && bdt <= 0.34) {
            const p = sqToBoardXY(ev.to);
            drawRippleRing(ctx, p.cx, p.cy, bdt / 0.34, TILE * 1.55, '#00F5FF', 8);
          }
        }
      }
    } else if (ev.type === 'move' && ev.isPromotion && ev.promoMorphTime) {
      const mt = t - ev.promoMorphTime;
      if (mt >= 0 && mt <= 0.48 && ev.to) {
        const p = sqToBoardXY(ev.to);
        drawRippleRing(ctx, p.cx, p.cy, mt / 0.48, TILE * 1.85, ev.isCheckmate ? '#FFD700' : '#00F5FF', 10);
      }
    }
  }
}

/**
 * Board-space OVER-piece VFX: orbiting electric auras on hero pieces + pin/check laser beam.
 */
export function drawOverPieceVfx(ctx, state) {
  const { t, TILE, sqToBoardXY, script, leapEv, checkSq } = state;

  // Orbiting electric aura on Brilliant Rook while active
  for (const ev of (script.events || [])) {
    if (ev.type === 'brilliantDrop' && t >= ev.t + 0.04 && t < ev.tEnd) {
      const p = sqToBoardXY(ev.to);
      drawElectricAura(ctx, p.cx, p.cy, TILE * 0.46, t, '#00F5FF');
      if (ev.inCheck && ev.kingInCheckSq) {
        const pk = sqToBoardXY(ev.kingInCheckSq);
        drawPinLaser(ctx, p.cx, p.cy, pk.cx, pk.cy, t, '#00F5FF', { width: 5.5, alpha: 0.58 });
      }
    }
    if (ev.type === 'move' && ev.isCheckmate && ev.promoMorphTime && t >= ev.promoMorphTime) {
      const p = sqToBoardXY(ev.to);
      drawElectricAura(ctx, p.cx, p.cy, TILE * 0.48, t, '#FFD700');
      if (ev.kingInCheckSq) {
        const pk = sqToBoardXY(ev.kingInCheckSq);
        drawPinLaser(ctx, p.cx, p.cy, pk.cx, pk.cy, t, '#FF2E54', { width: 6.5, alpha: 0.72, mx: pk.cx, my: pk.cy });
      }
    }
    if (ev.type === 'move' && ev.mutedCheck && ev.inCheck && ev.kingInCheckSq && checkSq === ev.kingInCheckSq && t >= ev.t + 0.08 && t <= (ev.tBadgeEnd ?? ev.t + 0.7)) {
      const p = sqToBoardXY(ev.to);
      const pk = sqToBoardXY(ev.kingInCheckSq);
      drawPinLaser(ctx, p.cx, p.cy, pk.cx, pk.cy, t, '#FF7A00', { width: 4.5, alpha: 0.52 });
    }
  }

  // Emerald electric aura around spinning pawn during green slam wind-up
  if (leapEv && leapEv.to) {
    const p = sqToBoardXY(leapEv.to);
    drawElectricAura(ctx, p.cx, p.cy, TILE * 0.46, t, '#2DFF64');
  }
}

/**
 * Deterministic physics-simulated glowing spark shower in screen space.
 */
function drawSparkBurst(ctx, cx, cy, progress, seed, count, color, scale = 1) {
  if (progress <= 0 || progress >= 1) return;
  const rnd = seededRandom(seed);
  const alpha = Math.pow(1 - progress, 1.3);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.shadowColor = color;
  ctx.shadowBlur = 10;
  for (let i = 0; i < count; i++) {
    const ang = rnd() * Math.PI * 2;
    const speed = (220 + rnd() * 680) * scale;
    const drag = 1 - Math.exp(-3.4 * progress);
    const vx = Math.cos(ang) * speed;
    const vy = Math.sin(ang) * speed;
    const grav = 420 * progress * progress * scale;
    const px = cx + (vx / 3.4) * drag;
    const py = cy + (vy / 3.4) * drag + grav;
    const tPrev = Math.max(0, progress - 0.045);
    const dragPrev = 1 - Math.exp(-3.4 * tPrev);
    const tx = cx + (vx / 3.4) * dragPrev;
    const ty = cy + (vy / 3.4) * dragPrev + 420 * tPrev * tPrev * scale;

    ctx.globalAlpha = alpha * (0.65 + rnd() * 0.35);
    ctx.strokeStyle = i % 3 === 0 ? '#FFFFFF' : color;
    ctx.lineWidth = (2.2 + rnd() * 2.8) * (1 - progress * 0.5);
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(px, py);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Neon Glass Shatter web + specular shards without full-screen white flash washout
 * (prevents stacking white fog on top of kinetic slam whip-blur frames).
 */
function drawNeonGlassShatter(ctx, W, H, progress, originX, originY, seed = 7, opts = {}) {
  if (progress <= 0 || progress >= 1) return;
  const cx = originX ?? W * 0.5;
  const cy = originY ?? H * 0.5;
  const rnd = seededRandom(seed);
  const rays = opts.rays ?? 20;
  const rings = opts.rings ?? 4;
  const maxR = Math.hypot(W, H) * 0.80;
  const neonColor = opts.color || '#00F5FF';

  ctx.save();
  // Controlled crisp localized neon impact ring flash (NO full-screen white wash)
  if (progress < 0.24) {
    const p0 = progress / 0.24;
    const rad = Math.min(W, H) * 0.34 * (0.28 + p0 * 1.15);
    const sg = ctx.createRadialGradient(cx, cy, 4, cx, cy, rad);
    sg.addColorStop(0, `rgba(255, 255, 255, ${((1 - p0) * 0.52).toFixed(3)})`);
    sg.addColorStop(0.35, hexToRgba(neonColor, (1 - p0) * 0.42));
    sg.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = sg;
    ctx.beginPath();
    ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';
  }

  const webAlpha = progress < 0.12 ? progress / 0.12 : Math.max(0, 1 - (progress - 0.12) / 0.88);
  const shardFly = Math.pow(progress, 1.3);

  const angles = [];
  for (let i = 0; i < rays; i++) {
    angles.push((i / rays) * Math.PI * 2 + (rnd() - 0.5) * 0.18);
  }
  angles.sort((a, b) => a - b);

  const ringRadii = [];
  for (let r = 0; r < rings; r++) {
    ringRadii.push((0.12 + r * 0.24) * maxR);
  }

  ctx.lineCap = 'round';
  for (let i = 0; i < rays; i++) {
    const a = angles[i];
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let r = 0; r < rings; r++) {
      const jitterA = a + (rnd() - 0.5) * 0.09;
      const rr = ringRadii[r] * (0.85 + rnd() * 0.3) * Math.min(1, progress * 3.8);
      ctx.lineTo(cx + Math.cos(jitterA) * rr, cy + Math.sin(jitterA) * rr);
    }
    ctx.strokeStyle = hexToRgba(neonColor, webAlpha * 0.72);
    ctx.lineWidth = Math.max(1.0, 2.6 - progress * 1.4);
    ctx.shadowColor = neonColor;
    ctx.shadowBlur = 10;
    ctx.stroke();

    ctx.strokeStyle = `rgba(255, 255, 255, ${(webAlpha * 0.72).toFixed(3)})`;
    ctx.lineWidth = Math.max(0.7, 1.3 - progress * 0.5);
    ctx.shadowBlur = 0;
    ctx.stroke();
  }

  const shardCount = opts.shards ?? 18;
  for (let i = 0; i < shardCount; i++) {
    const a = rnd() * Math.PI * 2;
    const dist = (55 + rnd() * 440) * shardFly + rnd() * 28;
    const gravity = 240 * shardFly * shardFly;
    const sx = cx + Math.cos(a) * dist;
    const sy = cy + Math.sin(a) * dist + gravity;
    const sz = 12 + rnd() * 20;
    const rot = rnd() * Math.PI * 2 + shardFly * (rnd() - 0.5) * 7;
    const isDark = i % 3 === 0;

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(rot);
    ctx.globalAlpha = Math.max(0, webAlpha * (0.55 + rnd() * 0.30));
    ctx.beginPath();
    ctx.moveTo(-sz * 0.5, -sz * 0.25);
    ctx.lineTo(sz * 0.55, -sz * 0.4);
    ctx.lineTo(sz * 0.2, sz * 0.5);
    ctx.closePath();

    if (isDark) {
      ctx.fillStyle = 'rgba(10, 16, 28, 0.85)';
      ctx.fill();
      ctx.strokeStyle = hexToRgba(neonColor, 0.75);
      ctx.lineWidth = 1.4;
      ctx.stroke();
    } else {
      const g = ctx.createLinearGradient(-sz * 0.5, -sz * 0.4, sz * 0.5, sz * 0.5);
      g.addColorStop(0, 'rgba(255, 255, 255, 0.80)');
      g.addColorStop(0.5, hexToRgba(neonColor, 0.42));
      g.addColorStop(1, 'rgba(255, 255, 255, 0.10)');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.82)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
}

/**
 * Screen-space razor-sharp VFX rendered AFTER whip-blur / white-out flash so lightning,
 * katana slashes, glass shatter webs, and sparks cut cleanly through peak slams.
 */
export function drawScreenSpaceImpactVfx(ctx, W, H, t, fFloat, xform, sqToBoardXY, TILE, hn, phase) {
  if (!hn) return;
  const proj = (sq) => {
    const bp = sqToBoardXY(sq);
    return boardToScreen(bp.cx, bp.cy, xform, TILE);
  };

  // 1. Flash-free sleek neon glass shatter webs centered on impact squares
  for (const sh of (hn.shatters || [])) {
    const dt = t - sh.t;
    if (dt >= 0 && dt <= sh.dur) {
      const sp = proj(sh.sq);
      drawNeonGlassShatter(ctx, W, H, dt / sh.dur, sp.x, sp.y, sh.seed ?? 7, {
        rays: sh.rays ?? 12,
        rings: sh.rings ?? 3,
        shards: sh.shards ?? 18,
        color: sh.color || phase.accent,
      });
    }
  }

  // 2. Multi-branch lightning bolts (square-to-square or sky-to-square)
  for (const ln of (hn.lightnings || [])) {
    const dt = t - ln.t;
    if (dt >= 0 && dt <= ln.dur) {
      const p2 = proj(ln.toSq);
      const p1 = ln.fromSky
        ? { x: p2.x + (hash1(ln.seed || 5) - 0.5) * W * 0.24, y: -24 }
        : proj(ln.fromSq);
      drawLightningBolt(ctx, p1.x, p1.y, p2.x, p2.y, dt / ln.dur, ln.seed ?? 17, {
        color: ln.color || phase.accent,
        width: ln.width ?? 10,
        segments: ln.segments ?? 14,
        jitter: ln.jitter ?? 56,
        branches: ln.branches ?? 3,
      });
    }
  }

  // 3. Diagonal katana energy slashes
  for (const sl of (hn.slashes || [])) {
    const dt = t - sl.t;
    if (dt >= 0 && dt <= sl.dur) {
      const sp = proj(sl.sq);
      const halfLen = TILE * (sl.lenScale ?? 1.65) * xform.scale * 0.85;
      const rad = ((sl.angleDeg ?? -35) * Math.PI) / 180;
      const dx = Math.cos(rad) * halfLen;
      const dy = Math.sin(rad) * halfLen;
      drawKatanaSlash(ctx, sp.x - dx, sp.y - dy, sp.x + dx, sp.y + dy, dt / sl.dur, {
        color: sl.color || '#00F5FF',
        width: sl.width ?? 16,
      });
    }
  }

  // 4. Deterministic spark showers
  for (const sb of (hn.sparkBursts || [])) {
    const dt = t - sb.t;
    if (dt >= 0 && dt <= sb.dur) {
      const sp = proj(sb.sq);
      drawSparkBurst(ctx, sp.x, sp.y, dt / sb.dur, sb.seed ?? 23, sb.count ?? 22, sb.color || phase.accent, clamp(xform.scale * 0.78, 0.7, 1.35));
    }
  }
}

/**
 * Optical RGB chromatic aberration split using fast offscreen multiply + lighter compositing.
 * Zero getImageData loops, active only inside explicit hn.rgbSplits windows.
 */
export function applyChromaticSplit(targetCtx, scratchCtxs, W, H, t, hn) {
  if (!hn || !Array.isArray(hn.rgbSplits)) return;
  let amp = 0;
  let alpha = 0;
  for (const rs of hn.rgbSplits) {
    const dt = t - rs.t;
    if (dt >= 0 && dt <= rs.dur) {
      const env = Math.pow(1 - dt / rs.dur, 1.45);
      const cur = (rs.amp ?? 10) * env;
      if (cur > amp) {
        amp = cur;
        alpha = (rs.alpha ?? 0.24) * env;
      }
    }
  }
  if (amp < 1.5 || alpha < 0.02) return;

  const { rgbRCv, rgbRCtx, rgbCCv, rgbCCtx } = scratchCtxs;
  const srcCv = targetCtx.canvas;

  // Red channel isolation
  rgbRCtx.save();
  rgbRCtx.globalCompositeOperation = 'source-over';
  rgbRCtx.clearRect(0, 0, W, H);
  rgbRCtx.drawImage(srcCv, 0, 0);
  rgbRCtx.globalCompositeOperation = 'multiply';
  rgbRCtx.fillStyle = '#FF2048';
  rgbRCtx.fillRect(0, 0, W, H);
  rgbRCtx.restore();

  // Cyan channel isolation
  rgbCCtx.save();
  rgbCCtx.globalCompositeOperation = 'source-over';
  rgbCCtx.clearRect(0, 0, W, H);
  rgbCCtx.drawImage(srcCv, 0, 0);
  rgbCCtx.globalCompositeOperation = 'multiply';
  rgbCCtx.fillStyle = '#00F0FF';
  rgbCCtx.fillRect(0, 0, W, H);
  rgbCCtx.restore();

  targetCtx.save();
  targetCtx.globalCompositeOperation = 'lighter';
  targetCtx.globalAlpha = clamp(alpha, 0, 0.36);
  targetCtx.drawImage(rgbRCv, amp, -amp * 0.22);
  targetCtx.drawImage(rgbCCv, -amp, amp * 0.22);
  targetCtx.restore();
}

/**
 * Upgraded double-layer plasma neon top/bottom bars + hot white core filament + corner ticks.
 */
export function drawNeonEdgeBars(ctx, W, H, barSpan, pBoost) {
  if (!barSpan) return;
  const col = barSpan.color || '#00F5FF';
  const barW = Math.round(W * (0.62 + 0.38 * pBoost));
  const barX = Math.round((W - barW) * 0.5);

  ctx.save();
  // Outer bloom
  ctx.fillStyle = hexToRgba(col, 0.65);
  ctx.shadowColor = col;
  ctx.shadowBlur = 22 + pBoost * 6;
  ctx.fillRect(barX, 0, barW, 10);
  ctx.fillRect(barX, H - 10, barW, 10);

  // Mid saturated neon strip
  ctx.shadowBlur = 10;
  ctx.fillStyle = col;
  ctx.fillRect(barX + 2, 0, Math.max(0, barW - 4), 6);
  ctx.fillRect(barX + 2, H - 6, Math.max(0, barW - 4), 6);

  // Hot white core filament
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(barX + 12, 1.5, Math.max(0, barW - 24), 2.5);
  ctx.fillRect(barX + 12, H - 4, Math.max(0, barW - 24), 2.5);

  // Subtle corner ticks
  const tk = 26 + pBoost * 18;
  ctx.fillStyle = col;
  ctx.fillRect(0, 0, 5, tk);
  ctx.fillRect(W - 5, 0, 5, tk);
  ctx.fillRect(0, H - tk, 5, tk);
  ctx.fillRect(W - 5, H - tk, 5, tk);
  ctx.restore();
}

/**
 * Vertical 9:16 Shorts chrome: phase-reactive top neon pill + bottom 24-bar beat equalizer.
 * Rendered strictly ONLY when H > W so 1:1 square edits stay pure full-bleed cinema.
 */
export function drawVerticalShortsChrome(ctx, W, H, t, phase, script) {
  if (H <= W) return;

  const bpm = script.music?.bpm || 136;
  const dropT = script.music?.dropTime || 0;
  const beatPeriod = 60 / bpm;
  const bPhase = (((t - dropT) % beatPeriod) + beatPeriod) % beatPeriod / beatPeriod;
  const beatHit = Math.exp(-bPhase * 5.8);

  // Top phase-reactive neon pill (y = 148, safely below status bar/notch)
  const pillY = 148;
  const pillH = 68;
  ctx.save();
  ctx.font = '800 32px "LocalOswald", "LocalInter", sans-serif';
  const txt = phase.label;
  const tw = ctx.measureText(txt).width;
  const pillW = Math.max(360, tw + 88);
  const px = (W - pillW) * 0.5;
  const py = pillY - pillH * 0.5;

  ctx.fillStyle = 'rgba(8, 13, 28, 0.88)';
  ctx.strokeStyle = phase.accent;
  ctx.lineWidth = 3.5;
  ctx.shadowColor = phase.accent;
  ctx.shadowBlur = 18 + beatHit * 10;
  ctx.beginPath();
  ctx.roundRect(px, py, pillW, pillH, pillH * 0.5);
  ctx.fill();
  ctx.stroke();

  ctx.shadowBlur = 0;
  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(txt, W * 0.5, pillY + 2);

  // Small puzzle family subtitle safely beneath top pill
  const sub = script.meta?.title ? script.meta.title.toUpperCase() : 'KINETIC TACTICAL PUZZLE';
  ctx.font = '600 22px "LocalInter", sans-serif';
  ctx.fillStyle = hexToRgba(phase.accent, 0.88);
  ctx.fillText(sub.slice(0, 38), W * 0.5, pillY + 66);
  ctx.restore();

  // Bottom 24-bar beat-reactive neon equalizer (y = H - 220, above Shorts/TikTok caption area)
  const barCount = 24;
  const totalW = W * 0.72;
  const gap = 8;
  const barW = (totalW - gap * (barCount - 1)) / barCount;
  const baseY = H - 205;
  const startX = (W - totalW) * 0.5;
  const energy = t >= dropT ? 1.0 : 0.58;

  ctx.save();
  // Translucent dark capsule backing so equalizer stays legible when camera zooms past y=1500
  const capPadX = 28;
  const capPadY = 20;
  const maxBarH = 114;
  ctx.fillStyle = 'rgba(6, 10, 22, 0.78)';
  ctx.strokeStyle = hexToRgba(phase.accent, 0.55);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(startX - capPadX, baseY - maxBarH - capPadY, totalW + capPadX * 2, maxBarH + capPadY * 2, 22);
  ctx.fill();
  ctx.stroke();

  ctx.shadowColor = phase.accent;
  ctx.shadowBlur = 12;
  for (let i = 0; i < barCount; i++) {
    const mid = 1 - Math.abs((i / (barCount - 1)) * 2 - 1);
    const wave = 0.45 + 0.55 * Math.abs(Math.sin(t * 7.5 + i * 0.62));
    const bh = 16 + (74 * mid + 24) * wave * (0.55 + 0.45 * beatHit) * energy;
    const x = startX + i * (barW + gap);
    const g = ctx.createLinearGradient(0, baseY - bh, 0, baseY);
    g.addColorStop(0, '#FFFFFF');
    g.addColorStop(0.32, phase.accent);
    g.addColorStop(1, hexToRgba(phase.accent2, 0.65));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.roundRect(x, baseY - bh, barW, bh, 4);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Fast zero-pixel-loop Barrel Fisheye Impact Pulse (inspired by vibe-motion/fisheye-motion).
 * Copies targetCtx to scratch edgeCv and layers 8 concentric clipped magnified rings
 * centered on the impact square, plus a subtle optical chromatic rim and micro scanlines.
 */
export function applyFisheyeImpactPulse(targetCtx, edgeCv, W, H, t, xform, sqToBoardXY, TILE, hn) {
  if (!hn || !Array.isArray(hn.fisheyePulses)) return;
  let active = null;
  let bestEnv = 0;
  for (const fp of hn.fisheyePulses) {
    const dt = t - fp.t;
    const dur = fp.dur || 0.24;
    if (dt >= 0 && dt <= dur) {
      const ramp = Math.min(1, dt / 0.04);
      const decay = Math.pow(1 - dt / dur, 1.45);
      const env = ramp * decay * (fp.strength ?? 0.12);
      if (env > bestEnv) {
        bestEnv = env;
        active = fp;
      }
    }
  }
  if (!active || bestEnv < 0.008) return;

  const bp = sqToBoardXY(active.sq);
  const sp = boardToScreen(bp.cx, bp.cy, xform, TILE);
  const cx = clamp(sp.x, W * 0.12, W * 0.88);
  const cy = clamp(sp.y, H * 0.12, H * 0.88);
  const maxR = Math.min(W, H) * (active.radiusScale ?? 0.62);

  const edgeCtx = edgeCv.getContext('2d');
  edgeCtx.clearRect(0, 0, W, H);
  edgeCtx.drawImage(targetCtx.canvas, 0, 0);

  const rings = 8;
  for (let i = rings; i >= 1; i--) {
    const rNorm = i / rings;
    const r = maxR * rNorm;
    const localScale = 1 + bestEnv * Math.pow(1 - rNorm * 0.86, 1.55);
    targetCtx.save();
    targetCtx.beginPath();
    targetCtx.arc(cx, cy, r, 0, Math.PI * 2);
    targetCtx.clip();
    targetCtx.translate(cx, cy);
    targetCtx.scale(localScale, localScale);
    targetCtx.drawImage(edgeCv, -cx, -cy);
    targetCtx.restore();
  }

  // Subtle optical lens chromatic rim + micro CRT scanline sheen
  const col = active.color || '#00F5FF';
  targetCtx.save();
  targetCtx.beginPath();
  targetCtx.arc(cx, cy, maxR * 0.82, 0, Math.PI * 2);
  targetCtx.strokeStyle = hexToRgba(col, clamp(bestEnv * 2.8, 0, 0.36));
  targetCtx.lineWidth = 3.5;
  targetCtx.stroke();

  targetCtx.beginPath();
  targetCtx.arc(cx, cy, maxR * 0.72, 0, Math.PI * 2);
  targetCtx.clip();
  targetCtx.fillStyle = `rgba(255,255,255,${clamp(bestEnv * 0.48, 0, 0.06).toFixed(3)})`;
  for (let y = Math.max(0, Math.floor(cy - maxR * 0.72)); y < Math.min(H, cy + maxR * 0.72); y += 6) {
    targetCtx.fillRect(cx - maxR * 0.72, y, maxR * 1.44, 1.5);
  }
  targetCtx.restore();
}

/**
 * Diagonal volumetric stage spotlight cone (inspired by vibe-motion/light-spotlight-render).
 * Sweeps softly from top edge onto the sacrifice/checkmate square without washing out pieces.
 */
export function drawVolumetricSpotlight(ctx, W, H, t, xform, sqToBoardXY, TILE, hn) {
  if (!hn || !Array.isArray(hn.spotlights)) return;
  for (const spEv of hn.spotlights) {
    if (t < spEv.tStart || t > spEv.tEnd) continue;
    const total = Math.max(0.1, spEv.tEnd - spEv.tStart);
    const u = (t - spEv.tStart) / total;
    const fadeIn = Math.min(1, (t - spEv.tStart) / 0.22);
    const fadeOut = Math.min(1, (spEv.tEnd - t) / 0.30);
    const env = fadeIn * fadeOut * (spEv.alpha ?? 0.24);
    if (env < 0.01) continue;

    const bp = sqToBoardXY(spEv.sq);
    const tgt = boardToScreen(bp.cx, bp.cy, xform, TILE);
    const originX = lerp(W * (spEv.fromX ?? 0.25), tgt.x * 0.75 + W * 0.12, u);
    const beamW = TILE * (spEv.widthScale ?? 1.55) * clamp(xform.scale * 0.72, 0.85, 1.35);
    const col = spEv.color || '#00F5FF';

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const g = ctx.createLinearGradient(originX, -40, tgt.x, tgt.y + TILE * 0.9);
    g.addColorStop(0, hexToRgba(col, env * 1.15));
    g.addColorStop(0.55, hexToRgba(col, env * 0.55));
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(originX - 42, -40);
    ctx.lineTo(originX + 42, -40);
    ctx.lineTo(tgt.x + beamW, tgt.y + TILE * 0.95);
    ctx.lineTo(tgt.x - beamW, tgt.y + TILE * 0.95);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
}

/**
 * Shape-Carry Match Cut continuity bridges (inspired by Barty-Bart/explainer-high-energy):
 *   - Stretches the red g6 miss square directly into the yellow "Mistake" highlighter bar
 *   - Compresses the "Mistake" strip into the cyan rank-6 Rook railgun corridor
 */
export function drawShapeCarryBridge(ctx, W, H, t, xform, sqToBoardXY, TILE, hn) {
  if (!hn || !Array.isArray(hn.bridges)) return;
  for (const br of hn.bridges) {
    if (t < br.tStart || t > br.tEnd) continue;
    const p = clamp((t - br.tStart) / Math.max(0.05, br.tEnd - br.tStart), 0, 1);
    const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
    const env = Math.sin(p * Math.PI);

    const rectFrom = br.fromSq
      ? (() => {
        const sp = boardToScreen(sqToBoardXY(br.fromSq).cx, sqToBoardXY(br.fromSq).cy, xform, TILE);
        const sz = TILE * xform.scale;
        return { x: sp.x - sz * 0.5, y: sp.y - sz * 0.5, w: sz, h: sz };
      })()
      : { x: W * 0.14, y: H * 0.505 - Math.min(W, H) * 0.056, w: W * 0.72, h: Math.min(W, H) * 0.112 };

    const rectTo = br.toSq
      ? (() => {
        const s0 = boardToScreen(sqToBoardXY(br.toSq).cx, sqToBoardXY(br.toSq).cy, xform, TILE);
        const s1 = br.toEndSq
          ? boardToScreen(sqToBoardXY(br.toEndSq).cx, sqToBoardXY(br.toEndSq).cy, xform, TILE)
          : s0;
        const pad = TILE * xform.scale * 0.5;
        const minX = Math.min(s0.x, s1.x) - pad;
        const maxX = Math.max(s0.x, s1.x) + pad;
        const minY = Math.min(s0.y, s1.y) - pad;
        const maxY = Math.max(s0.y, s1.y) + pad;
        return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
      })()
      : { x: W * 0.14, y: H * 0.505 - Math.min(W, H) * 0.056, w: W * 0.72, h: Math.min(W, H) * 0.112 };

    const x = lerp(rectFrom.x, rectTo.x, e);
    const y = lerp(rectFrom.y, rectTo.y, e);
    const w = lerp(rectFrom.w, rectTo.w, e);
    const h = lerp(rectFrom.h, rectTo.h, e);
    const col = lerpHex(br.colorA || '#FF2E54', br.colorB || '#F7F052', e);

    ctx.save();
    ctx.globalAlpha = clamp(env * 0.92, 0, 0.92);
    ctx.strokeStyle = col;
    ctx.lineWidth = 4 + env * 3;
    ctx.shadowColor = col;
    ctx.shadowBlur = 18;
    ctx.strokeRect(x, y, w, h);
    ctx.fillStyle = col;
    ctx.globalAlpha = clamp(env * 0.24, 0, 0.24);
    ctx.fillRect(x, y, w, h);
    ctx.restore();
  }
}

function getClsNeonColor(ev, phase) {
  const c = ev?.classification || '';
  if (ev?.isRewind) return '#FF8C32';
  if (c === 'brilliant' || ev?.isDropSlam) return '#00F5FF';
  if (c === 'best' || c === 'best_green') return '#50E868';
  if (c === 'great') return '#6E9BFF';
  if (c === 'inaccuracy') return '#F7C045';
  if (c === 'mistake') return '#F2A544';
  if (c === 'miss' || c === 'blunder') return '#FF5A5F';
  if (c === 'forced') return '#96AF8B';
  return phase?.accent || '#00F5FF';
}

/**
 * Hyper-Neon V6 board-space move kinetics (under pieces):
 *   - Sleek classification-colored tapered neon velocity wake on every glide
 *   - Crisp glowing corner laser brackets & subtle arrival ring on freshly landed squares
 *   - Cyan vaporize micro-shard burst on captures (e.g. gxh6)
 */
export function drawMoveKineticFx(ctx, state) {
  const { t, TILE, sqToBoardXY, activeMove, activeMoveP, script, phase } = state;

  // 1. Velocity wake during active non-drop glide
  if (activeMove && !activeMove.isDropSlam && activeMove.from && activeMove.to && activeMoveP > 0.02) {
    const p0 = sqToBoardXY(activeMove.from);
    const p1 = sqToBoardXY(activeMove.to);
    const curX = lerp(p0.cx, p1.cx, clamp(activeMoveP, 0, 1));
    const curY = lerp(p0.cy, p1.cy, clamp(activeMoveP, 0, 1));
    const dx = curX - p0.cx;
    const dy = curY - p0.cy;
    const len = Math.hypot(dx, dy);
    if (len > 6) {
      const col = getClsNeonColor(activeMove, phase);
      const nx = -dy / len;
      const ny = dx / len;
      const halfW = TILE * (activeMove.isPromotion ? 0.30 : 0.22);
      const fade = Math.sin(clamp(activeMoveP, 0, 1) * Math.PI);
      ctx.save();
      const grad = ctx.createLinearGradient(p0.cx, p0.cy, curX, curY);
      grad.addColorStop(0, hexToRgba(col, 0.0));
      grad.addColorStop(0.55, hexToRgba(col, 0.24 * fade));
      grad.addColorStop(1, hexToRgba(col, 0.48 * fade));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(p0.cx + nx * (halfW * 0.2), p0.cy + ny * (halfW * 0.2));
      ctx.lineTo(curX + nx * halfW, curY + ny * halfW);
      ctx.lineTo(curX - nx * halfW, curY - ny * halfW);
      ctx.lineTo(p0.cx - nx * (halfW * 0.2), p0.cy - ny * (halfW * 0.2));
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  // 2. Crisp corner laser brackets + subtle arrival ring + capture vaporize shards
  for (const ev of (script.events || [])) {
    if (ev.type !== 'move' && ev.type !== 'miss') continue;
    const dur = ev.tMoveDur || 0.30;
    const dt = t - ev.t;
    if (ev.to && dt >= dur - 0.06 && dt <= dur + 0.34) {
      const p = clamp((dt - (dur - 0.06)) / 0.40, 0, 1);
      const env = Math.sin(p * Math.PI);
      const sq = sqToBoardXY(ev.to);
      const col = getClsNeonColor(ev, phase);
      const x0 = sq.bx * TILE + 5;
      const y0 = sq.by * TILE + 5;
      const sz = TILE - 10;
      const brk = lerp(TILE * 0.26, TILE * 0.16, p);

      ctx.save();
      ctx.strokeStyle = col;
      ctx.shadowColor = col;
      ctx.shadowBlur = 12;
      ctx.globalAlpha = 0.72 * env;
      ctx.lineWidth = 3.0;
      // 4 crisp corner brackets
      ctx.beginPath();
      ctx.moveTo(x0, y0 + brk); ctx.lineTo(x0, y0); ctx.lineTo(x0 + brk, y0);
      ctx.moveTo(x0 + sz - brk, y0); ctx.lineTo(x0 + sz, y0); ctx.lineTo(x0 + sz, y0 + brk);
      ctx.moveTo(x0, y0 + sz - brk); ctx.lineTo(x0, y0 + sz); ctx.lineTo(x0 + brk, y0 + sz);
      ctx.moveTo(x0 + sz - brk, y0 + sz); ctx.lineTo(x0 + sz, y0 + sz); ctx.lineTo(x0 + sz, y0 + sz - brk);
      ctx.stroke();

      // Sleek subtle arrival pulse ring
      ctx.globalAlpha = 0.38 * (1 - p);
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.arc(sq.cx, sq.cy, TILE * lerp(0.24, 0.72, p), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Capture vaporize micro-shards (e.g. gxh6 exploding the sacrificed White Rook)
    if (ev.captured && ev.to && dt >= 0.04 && dt <= dur + 0.18) {
      const cp = clamp((dt - 0.04) / (dur + 0.14), 0, 1);
      const sq = sqToBoardXY(ev.to);
      const rnd = seededRandom(Math.round(ev.t * 1000) + 77);
      const alpha = Math.pow(1 - cp, 1.35);
      ctx.save();
      ctx.fillStyle = '#00F5FF';
      ctx.shadowColor = '#00F5FF';
      ctx.shadowBlur = 10;
      for (let i = 0; i < 14; i++) {
        const ang = rnd() * Math.PI * 2;
        const spd = TILE * (0.35 + rnd() * 0.95);
        const px = sq.cx + Math.cos(ang) * spd * cp;
        const py = sq.cy + Math.sin(ang) * spd * cp - 14 * Math.sin(cp * Math.PI);
        const rSz = (4 + rnd() * 6) * (1 - cp * 0.65);
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(ang + cp * 4.5);
        ctx.globalAlpha = alpha * (0.55 + rnd() * 0.45);
        ctx.fillStyle = i % 3 === 0 ? '#FFFFFF' : '#00F5FF';
        ctx.fillRect(-rSz * 0.5, -rSz * 0.35, rSz, rSz * 0.7);
        ctx.restore();
      }
      ctx.restore();
    }
  }
}

/**
 * Draws a sleek glowing miniature Queen crown icon path centered at (cx, cy).
 */
function drawHoloCrown(ctx, cx, cy, sz, color, alpha) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 2.0;
  ctx.lineJoin = 'round';
  ctx.shadowColor = color;
  ctx.shadowBlur = 18;
  ctx.beginPath();
  ctx.moveTo(-sz * 0.78, sz * 0.42);
  ctx.lineTo(-sz * 0.92, -sz * 0.38);
  ctx.lineTo(-sz * 0.38, sz * 0.04);
  ctx.lineTo(0, -sz * 0.58);
  ctx.lineTo(sz * 0.38, sz * 0.04);
  ctx.lineTo(sz * 0.92, -sz * 0.38);
  ctx.lineTo(sz * 0.78, sz * 0.42);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Base bar
  ctx.fillRect(-sz * 0.74, sz * 0.52, sz * 1.48, sz * 0.16);
  ctx.restore();
}

/**
 * Hyper-Neon V6 Promotion Ascension VFX (board-space over pieces):
 *   - instant (e1=Q): vertical emerald-gold flash column + diamond shock-ring + rising sparkles
 *   - charged (g8=Q#): converging golden rune rings + rising plasma motes + shimmering holographic
 *     Queen crown floating above pawn during f545..f554, exploding into Royal Gold Orbital Pillar at f555!
 */
export function drawPromotionAscensionFx(ctx, state) {
  const { t, TILE, sqToBoardXY, hn } = state;
  if (!hn || !Array.isArray(hn.promotions)) return;

  for (const pr of hn.promotions) {
    const sq = sqToBoardXY(pr.sq);
    const col = pr.color || '#FFD700';
    const acc = pr.accent || '#4DFF88';

    if (pr.kind === 'instant') {
      if (t < pr.tStart || t > pr.tEnd) continue;
      const p = clamp((t - pr.tStart) / Math.max(0.05, pr.tEnd - pr.tStart), 0, 1);
      const env = Math.pow(1 - p, 1.35);

      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      // Vertical emerald-gold light column
      const beamW = TILE * lerp(0.92, 0.24, p);
      const bGrad = ctx.createLinearGradient(sq.cx, sq.cy - TILE * 2.6, sq.cx, sq.cy + TILE * 0.65);
      bGrad.addColorStop(0, hexToRgba(acc, 0));
      bGrad.addColorStop(0.55, hexToRgba(col, 0.58 * env));
      bGrad.addColorStop(1, hexToRgba('#FFFFFF', 0.78 * env));
      ctx.fillStyle = bGrad;
      ctx.fillRect(sq.cx - beamW * 0.5, sq.cy - TILE * 2.6, beamW, TILE * 3.25);

      // Expanding diamond shock-ring
      const dR = TILE * lerp(0.28, 1.25, p);
      ctx.strokeStyle = acc;
      ctx.shadowColor = col;
      ctx.shadowBlur = 16;
      ctx.lineWidth = 4.0 * env + 1.0;
      ctx.globalAlpha = 0.85 * env;
      ctx.beginPath();
      ctx.moveTo(sq.cx, sq.cy - dR);
      ctx.lineTo(sq.cx + dR, sq.cy);
      ctx.lineTo(sq.cx, sq.cy + dR);
      ctx.lineTo(sq.cx - dR, sq.cy);
      ctx.closePath();
      ctx.stroke();

      // Rising golden sparkles
      for (let i = 0; i < 8; i++) {
        const ox = (hash1(i * 19.3 + 4) - 0.5) * TILE * 0.95;
        const oy = sq.cy + TILE * 0.2 - p * TILE * (0.6 + hash1(i * 7.1) * 1.15);
        ctx.fillStyle = i % 2 === 0 ? '#FFFFFF' : acc;
        ctx.globalAlpha = env * 0.95;
        ctx.beginPath();
        ctx.arc(sq.cx + ox, oy, 3.2 * (1 - p * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    } else if (pr.kind === 'charged') {
      // Phase A: Charge-up (f545..f554)
      if (t >= pr.tChargeStart && t < pr.tMorph) {
        const cp = clamp((t - pr.tChargeStart) / Math.max(0.05, pr.tMorph - pr.tChargeStart), 0, 1);

        ctx.save();
        // Converging concentric golden rune rings
        ctx.strokeStyle = col;
        ctx.shadowColor = col;
        ctx.shadowBlur = 16;
        for (let r = 0; r < 2; r++) {
          const cyc = (cp * 2.2 + r * 0.5) % 1;
          const rr = TILE * lerp(1.18, 0.34, cyc);
          ctx.globalAlpha = Math.sin(cyc * Math.PI) * (0.42 + 0.45 * cp);
          ctx.lineWidth = 2.6 + cp * 1.4;
          ctx.setLineDash(r === 0 ? [10, 6] : [5, 5]);
          ctx.beginPath();
          ctx.arc(sq.cx, sq.cy, rr, t * (r === 0 ? 3.5 : -4.2), t * (r === 0 ? 3.5 : -4.2) + Math.PI * 2);
          ctx.stroke();
        }
        ctx.setLineDash([]);

        // Soft warm aura glow right on the waiting pawn
        const g = ctx.createRadialGradient(sq.cx, sq.cy, 6, sq.cx, sq.cy, TILE * (0.65 + 0.35 * cp));
        g.addColorStop(0, hexToRgba('#FFFFFF', 0.25 + 0.35 * cp));
        g.addColorStop(0.5, hexToRgba(col, 0.22 + 0.32 * cp));
        g.addColorStop(1, 'rgba(255,215,0,0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(sq.cx, sq.cy, TILE * (0.65 + 0.35 * cp), 0, Math.PI * 2);
        ctx.fill();

        // 10 swirling rising golden plasma motes
        for (let i = 0; i < 10; i++) {
          const cyc = (hash1(i * 11.7) + cp * 1.9) % 1;
          const ang = (i / 10) * Math.PI * 2 + cp * 5.2;
          const rad = TILE * lerp(0.58, 0.14, cyc);
          const mx = sq.cx + Math.cos(ang) * rad;
          const my = sq.cy + TILE * 0.25 - cyc * TILE * 1.05;
          ctx.fillStyle = i % 3 === 0 ? '#FFFFFF' : col;
          ctx.globalAlpha = Math.sin(cyc * Math.PI) * (0.55 + 0.4 * cp);
          ctx.beginPath();
          ctx.arc(mx, my, 3.0 + (i % 2) * 1.6, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();

        // Shimmering holographic golden Queen crown levitating above g8 pawn
        const crownY = sq.cy - TILE * lerp(0.46, 0.62, Math.sin(cp * Math.PI * 0.5)) + Math.sin(t * 16) * 3.5;
        const crownSz = TILE * lerp(0.18, 0.25, cp);
        drawHoloCrown(ctx, sq.cx, crownY, crownSz, col, lerp(0.28, 0.90, cp));
      }

      // Phase B: Orbital Royal Gold Pillar blast (f555..f571)
      if (t >= pr.tMorph && t <= pr.tEnd) {
        const p = clamp((t - pr.tMorph) / Math.max(0.05, pr.tEnd - pr.tMorph), 0, 1);
        const env = Math.pow(1 - p, 1.45);
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        const pW = TILE * lerp(1.38, 0.18, p);
        const pGrad = ctx.createLinearGradient(sq.cx - pW * 0.5, 0, sq.cx + pW * 0.5, 0);
        pGrad.addColorStop(0, 'rgba(255,215,0,0)');
        pGrad.addColorStop(0.32, hexToRgba(col, 0.62 * env));
        pGrad.addColorStop(0.5, hexToRgba('#FFFFFF', 0.92 * env));
        pGrad.addColorStop(0.68, hexToRgba(col, 0.62 * env));
        pGrad.addColorStop(1, 'rgba(255,215,0,0)');
        ctx.fillStyle = pGrad;
        ctx.fillRect(sq.cx - pW * 0.5, sq.cy - TILE * 3.5, pW, TILE * 4.5);

        // Double expanding golden shockwave rings
        for (let k = 0; k < 2; k++) {
          const rp = clamp((p - k * 0.14) / 0.86, 0, 1);
          if (rp <= 0) continue;
          ctx.strokeStyle = k === 0 ? '#FFFFFF' : col;
          ctx.shadowColor = col;
          ctx.shadowBlur = 18;
          ctx.globalAlpha = (1 - rp) * 0.88;
          ctx.lineWidth = (1 - rp) * 6.0 + 1.5;
          ctx.beginPath();
          ctx.arc(sq.cx, sq.cy, TILE * lerp(0.32, 1.95, rp), 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
  }
}

/**
 * Hyper-Neon V6 rotating tactical target lock-on reticle around any checked/mated King.
 */
export function drawCheckTensionReticle(ctx, state) {
  const { t, TILE, sqToBoardXY, checkSq, mateEscape, checkMuted } = state;
  const targetSq = (mateEscape && mateEscape.length > 0) ? mateEscape[0] : checkSq;
  if (!targetSq) return;

  const isMate = Boolean(mateEscape && mateEscape.length > 0);
  const col = isMate ? '#FFD700' : (checkMuted ? '#FF9F43' : '#FF2E54');
  const sq = sqToBoardXY(targetSq);
  const r = TILE * (isMate ? 0.58 : 0.54) * (1.0 + 0.04 * Math.sin(t * 14));

  ctx.save();
  ctx.translate(sq.cx, sq.cy);
  ctx.strokeStyle = col;
  ctx.shadowColor = col;
  ctx.shadowBlur = 16;
  ctx.globalAlpha = isMate ? 0.86 : 0.72;

  // Rotating dashed reticle ring
  ctx.save();
  ctx.rotate(t * (isMate ? 2.6 : 1.9));
  ctx.lineWidth = isMate ? 3.2 : 2.6;
  ctx.setLineDash([12, 9]);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();

  // 4 stationary outer crosshair ticks
  ctx.lineWidth = 3.0;
  for (let i = 0; i < 4; i++) {
    const a = i * (Math.PI / 2) + Math.PI / 4;
    const r0 = r + 3;
    const r1 = r + 13;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
    ctx.lineTo(Math.cos(a) * r1, Math.sin(a) * r1);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Hyper-Neon V6 screen-space beat-reactive VFX:
 *   - 44 tapered perimeter radial speed-lines (leaves center board 100% clear)
 *   - Anamorphic horizontal lens flares across impact squares on all 7 beat slams
 *   - 14 soft parallax foreground neon bokeh embers on dark cyber acts
 */
export function drawBeatReactiveScreenFx(ctx, W, H, t, xform, sqToBoardXY, TILE, hn, phase, checkSq) {
  if (!hn) return;

  // 1. Kinetic Anime/Manga Radial Speed-Lines around perimeter
  for (const sw of (hn.speedLineWindows || [])) {
    if (t < sw.tStart || t > sw.tEnd) continue;
    const p = clamp((t - sw.tStart) / Math.max(0.05, sw.tEnd - sw.tStart), 0, 1);
    const env = sw.mode === 'inward'
      ? Math.pow(p, 0.7) * (sw.intensity ?? 0.75)
      : Math.pow(1 - p, 1.45) * (sw.intensity ?? 1.0);
    const col = sw.color || phase?.accent || '#00F5FF';
    const cx = W * 0.5;
    const cy = H * 0.5;
    const innerBase = Math.min(W, H) * (sw.mode === 'inward' ? lerp(0.45, 0.37, p) : lerp(0.36, 0.48, p));
    const outerMax = Math.hypot(W, H) * 0.60;

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const count = 44;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + hash1(i * 17.3 + Math.floor(t * 18)) * 0.08;
      const rIn = innerBase + hash1(i * 9.7 + Math.floor(t * 24)) * (W * 0.06);
      const rOut = outerMax;
      const halfSpread = 0.006 + hash1(i * 3.1) * 0.010;
      ctx.globalAlpha = env * (0.28 + 0.48 * hash1(i * 5.9 + Math.floor(t * 20)));
      ctx.fillStyle = i % 3 === 0 ? '#FFFFFF' : col;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * rIn, cy + Math.sin(a) * rIn);
      ctx.lineTo(cx + Math.cos(a - halfSpread) * rOut, cy + Math.sin(a - halfSpread) * rOut);
      ctx.lineTo(cx + Math.cos(a + halfSpread) * rOut, cy + Math.sin(a + halfSpread) * rOut);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  // 2. Anamorphic Horizontal Lens Flares on beat impacts
  for (const fl of (hn.anamorphicFlares || [])) {
    const dt = t - fl.t;
    if (dt < 0 || dt > fl.dur) continue;
    const p = dt / fl.dur;
    const env = Math.pow(1 - p, 1.55) * (fl.strength ?? 1.0);
    const sp = boardToScreen(sqToBoardXY(fl.sq).cx, sqToBoardXY(fl.sq).cy, xform, TILE);
    const col = fl.color || '#00F5FF';
    const fW = W * lerp(0.65, 1.25, p);
    const fH = Math.max(4, 24 * env);

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const fg = ctx.createLinearGradient(sp.x - fW * 0.5, sp.y, sp.x + fW * 0.5, sp.y);
    fg.addColorStop(0.0, 'rgba(0,0,0,0)');
    fg.addColorStop(0.32, hexToRgba(col, 0.42 * env));
    fg.addColorStop(0.50, hexToRgba('#FFFFFF', 0.92 * env));
    fg.addColorStop(0.68, hexToRgba(col, 0.42 * env));
    fg.addColorStop(1.0, 'rgba(0,0,0,0)');
    ctx.fillStyle = fg;
    ctx.fillRect(sp.x - fW * 0.5, sp.y - fH * 0.5, fW, fH);

    // Thin razor core filament
    ctx.fillStyle = `rgba(255,255,255,${clamp(0.85 * env, 0, 0.95).toFixed(3)})`;
    ctx.fillRect(sp.x - fW * 0.36, sp.y - 1.5, fW * 0.72, 3);

    // Soft glowing center halo
    const rg = ctx.createRadialGradient(sp.x, sp.y, 4, sp.x, sp.y, W * 0.16);
    rg.addColorStop(0, hexToRgba('#FFFFFF', 0.58 * env));
    rg.addColorStop(0.4, hexToRgba(col, 0.30 * env));
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, W * 0.16, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 3. Subtle edge tension vignette pulse while King is in check (dark acts only)
  if (checkSq && phase && phase.darkBlend > 0.25) {
    const pulse = 0.08 + 0.09 * Math.sin(t * 14);
    ctx.save();
    const vg = ctx.createRadialGradient(W * 0.5, H * 0.5, W * 0.34, W * 0.5, H * 0.5, Math.max(W, H) * 0.72);
    vg.addColorStop(0, 'rgba(255,46,84,0)');
    vg.addColorStop(1, `rgba(255,46,84,${pulse.toFixed(3)})`);
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  // 4. Parallax Foreground Floating Neon Bokeh Embers (perimeter only, clear center!)
  if (phase && phase.darkBlend > 0.25) {
    const col = phase.accent || '#00F5FF';
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    for (let i = 0; i < 14; i++) {
      const side = i % 2 === 0 ? 0 : 1;
      const baseX = side === 0 ? hash1(i * 13.7) * (W * 0.18) : W - hash1(i * 13.7) * (W * 0.18);
      const speedY = 26 + hash1(i * 7.3) * 44;
      const px = baseX + Math.sin(t * (0.9 + hash1(i * 3.9)) + i) * 18;
      const py = H - (((t * speedY + hash1(i * 23.1) * H) % (H + 80)) - 40);
      const rad = 3.5 + hash1(i * 11.1) * 7.5;
      const alpha = phase.darkBlend * (0.22 + 0.24 * Math.sin(t * 3.2 + i * 2.1));
      const eg = ctx.createRadialGradient(px, py, 0, px, py, rad * 2.4);
      eg.addColorStop(0, hexToRgba('#FFFFFF', alpha));
      eg.addColorStop(0.45, hexToRgba(col, alpha * 0.72));
      eg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = eg;
      ctx.beginPath();
      ctx.arc(px, py, rad * 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}


