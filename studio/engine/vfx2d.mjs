/**
 * 2D Procedural Canvas VFX Suite for Chess Edit Studio.
 * Implements manga speedlines, full-screen glass shatter, katana slashes,
 * multi-branch lightning bolts, starburst rays, trails, shockwaves, pin lasers, and electric auras.
 */

function seededRandom(seed) {
  let s = (Math.floor(seed * 9973) + 1337) % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * 1. B&W Manga radial speedlines + dramatic comic ink frame.
 */
export function drawMangaSpeedLines(ctx, w, h, t, opts = {}) {
  const cx = opts.cx ?? w * 0.5;
  const cy = opts.cy ?? h * 0.48;
  const count = opts.count ?? 96;
  const innerR = opts.innerR ?? Math.min(w, h) * 0.23;
  const outerR = Math.hypot(w, h) * 0.72;
  const color = opts.color ?? '#111111';
  const alpha = opts.alpha ?? 0.85;
  const jitterSpeed = Math.floor(t * 24);

  ctx.save();
  const rnd = seededRandom(42 + jitterSpeed * 0.37);
  ctx.fillStyle = color;
  ctx.globalAlpha = alpha;

  for (let i = 0; i < count; i++) {
    const baseAngle = (i / count) * Math.PI * 2 + (rnd() - 0.5) * 0.04;
    const r0 = innerR * (0.82 + rnd() * 0.55);
    const halfSpread = 0.008 + rnd() * 0.022;
    const xInner = cx + Math.cos(baseAngle) * r0;
    const yInner = cy + Math.sin(baseAngle) * r0;
    const x1 = cx + Math.cos(baseAngle - halfSpread) * outerR;
    const y1 = cy + Math.sin(baseAngle - halfSpread) * outerR;
    const x2 = cx + Math.cos(baseAngle + halfSpread) * outerR;
    const y2 = cy + Math.sin(baseAngle + halfSpread) * outerR;

    ctx.beginPath();
    ctx.moveTo(xInner, yInner);
    ctx.lineTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.closePath();
    ctx.fill();
  }

  // Soft outer vignette in ink mode
  if (opts.vignette !== false) {
    const grad = ctx.createRadialGradient(cx, cy, innerR * 0.8, cx, cy, Math.max(w, h) * 0.68);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.7, 'rgba(0,0,0,0.08)');
    grad.addColorStop(1, 'rgba(0,0,0,0.52)');
    ctx.globalAlpha = alpha;
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.restore();
}

/**
 * 2. Full-screen Glass Shatter fracture web + flying specular shards.
 */
export function drawGlassShatter(ctx, w, h, progress, originX, originY, seed = 7, opts = {}) {
  if (progress <= 0 || progress >= 1) return;
  const cx = originX ?? w * 0.5;
  const cy = originY ?? h * 0.5;
  const rnd = seededRandom(seed);
  const rays = opts.rays ?? 22;
  const rings = opts.rings ?? 4;
  const maxR = Math.hypot(w, h) * 0.82;

  ctx.save();
  // Initial impact flash (0..0.18)
  if (progress < 0.22) {
    const flash = (1 - progress / 0.22) * 0.48;
    ctx.fillStyle = `rgba(255,255,255,${flash.toFixed(3)})`;
    ctx.fillRect(0, 0, w, h);
  }

  const webAlpha = progress < 0.15 ? progress / 0.15 : Math.max(0, 1 - (progress - 0.15) / 0.85);
  const shardFly = Math.pow(progress, 1.35);

  // Build radial fracture vertices
  const angles = [];
  for (let i = 0; i < rays; i++) {
    angles.push((i / rays) * Math.PI * 2 + (rnd() - 0.5) * 0.18);
  }
  angles.sort((a, b) => a - b);

  const ringRadii = [];
  for (let r = 0; r < rings; r++) {
    ringRadii.push((0.12 + r * 0.24) * maxR);
  }

  // Draw crack lines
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
    ctx.strokeStyle = `rgba(255, 255, 255, ${(webAlpha * 0.92).toFixed(3)})`;
    ctx.lineWidth = 3.2 - progress * 1.4;
    ctx.shadowColor = 'rgba(180,235,255,0.9)';
    ctx.shadowBlur = 10;
    ctx.stroke();
  }

  // Flying glass shards & dark debris particles
  const shardCount = opts.shards ?? 38;
  ctx.shadowBlur = 0;
  for (let i = 0; i < shardCount; i++) {
    const a = rnd() * Math.PI * 2;
    const dist = (60 + rnd() * 520) * shardFly + rnd() * 40;
    const gravity = 280 * shardFly * shardFly;
    const sx = cx + Math.cos(a) * dist;
    const sy = cy + Math.sin(a) * dist + gravity;
    const sz = 16 + rnd() * 48;
    const rot = rnd() * Math.PI * 2 + shardFly * (rnd() - 0.5) * 8;
    const isDarkDebris = i % 3 === 0;

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(rot);
    ctx.globalAlpha = Math.max(0, webAlpha * (0.55 + rnd() * 0.4));
    ctx.beginPath();
    ctx.moveTo(-sz * 0.5, -sz * 0.25);
    ctx.lineTo(sz * 0.55, -sz * 0.4);
    ctx.lineTo(sz * 0.2, sz * 0.5);
    ctx.closePath();

    if (isDarkDebris) {
      ctx.fillStyle = 'rgba(12, 16, 24, 0.92)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(220, 245, 255, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    } else {
      const g = ctx.createLinearGradient(-sz * 0.5, -sz * 0.4, sz * 0.5, sz * 0.5);
      g.addColorStop(0, 'rgba(255, 255, 255, 0.88)');
      g.addColorStop(0.5, 'rgba(180, 232, 255, 0.45)');
      g.addColorStop(1, 'rgba(255, 255, 255, 0.12)');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
}

/**
 * 3. Diagonal Katana Slash (for HUD icon elimination or tactical chop).
 */
export function drawKatanaSlash(ctx, x1, y1, x2, y2, progress, opts = {}) {
  if (progress <= 0 || progress >= 1) return;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const angle = Math.atan2(dy, dx);
  const len = Math.hypot(dx, dy);
  const drawHead = Math.min(1, progress * 2.2);
  const tailFade = progress < 0.35 ? 0 : (progress - 0.35) / 0.65;

  const pStart = { x: x1 + dx * tailFade * 0.3, y: y1 + dy * tailFade * 0.3 };
  const pEnd = { x: x1 + dx * drawHead, y: y1 + dy * drawHead };
  const alpha = progress < 0.25 ? 1 : Math.max(0, 1 - (progress - 0.25) / 0.75);

  const glowColor = opts.color ?? '#00F0FF';
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.shadowColor = glowColor;
  ctx.shadowBlur = 22;

  // Tapered blade diamond silhouette
  const mx = (pStart.x + pEnd.x) * 0.5;
  const my = (pStart.y + pEnd.y) * 0.5;
  const nx = -Math.sin(angle);
  const ny = Math.cos(angle);
  const halfW = (opts.width ?? 14) * (1 - progress * 0.65);

  ctx.beginPath();
  ctx.moveTo(pStart.x, pStart.y);
  ctx.lineTo(mx + nx * halfW, my + ny * halfW);
  ctx.lineTo(pEnd.x, pEnd.y);
  ctx.lineTo(mx - nx * halfW, my - ny * halfW);
  ctx.closePath();
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();

  // Secondary neon core edge
  ctx.beginPath();
  ctx.moveTo(pStart.x, pStart.y);
  ctx.lineTo(pEnd.x, pEnd.y);
  ctx.strokeStyle = glowColor;
  ctx.lineWidth = Math.max(2, len * 0.015 * (1 - progress * 0.5));
  ctx.stroke();

  // Slash sparks along cut line
  const rnd = seededRandom(Math.round(x1 + y2) + 19);
  for (let i = 0; i < 12; i++) {
    const f = rnd();
    const px = pStart.x + (pEnd.x - pStart.x) * f + (rnd() - 0.5) * 34 * progress;
    const py = pStart.y + (pEnd.y - pStart.y) * f + (rnd() - 0.5) * 34 * progress;
    ctx.fillStyle = i % 2 === 0 ? '#FFFFFF' : '#FFD43B';
    ctx.beginPath();
    ctx.arc(px, py, (2.5 + rnd() * 3.5) * (1 - progress), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * 4. Multi-branch Jagged Lightning Bolt + shockwave core.
 */
export function drawLightningBolt(ctx, x1, y1, x2, y2, progress, seed = 11, opts = {}) {
  if (progress <= 0 || progress >= 1) return;
  const color = opts.color ?? '#00E5FF';
  const alpha = progress < 0.18 ? progress / 0.18 : Math.max(0, 1 - (progress - 0.18) / 0.82);
  const flicker = Math.floor(progress * 18);
  const rnd = seededRandom(seed + flicker * 1.3);

  function buildJaggedPath(ax, ay, bx, by, segments, jitter) {
    const pts = [{ x: ax, y: ay }];
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.max(1, Math.hypot(dx, dy));
    const nx = -dy / len;
    const ny = dx / len;
    for (let i = 1; i < segments; i++) {
      const u = i / segments;
      const offset = (rnd() - 0.5) * jitter;
      pts.push({ x: ax + dx * u + nx * offset, y: ay + dy * u + ny * offset });
    }
    pts.push({ x: bx, y: by });
    return pts;
  }

  const mainPts = buildJaggedPath(x1, y1, x2, y2, opts.segments ?? 14, opts.jitter ?? 62);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const strokePts = (pts, strokeStyle, lw, blur) => {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lw;
    ctx.shadowColor = color;
    ctx.shadowBlur = blur;
    ctx.stroke();
  };

  strokePts(mainPts, color, opts.width ?? 10, 28);
  strokePts(mainPts, '#FFFFFF', Math.max(2.5, (opts.width ?? 10) * 0.36), 8);

  // Forked side branches
  const branches = opts.branches ?? 3;
  for (let b = 0; b < branches; b++) {
    const idx = 2 + Math.floor(rnd() * Math.max(1, mainPts.length - 4));
    const origin = mainPts[idx];
    const angle = Math.atan2(y2 - y1, x2 - x1) + (rnd() > 0.5 ? 1 : -1) * (0.45 + rnd() * 0.65);
    const bLen = 70 + rnd() * 110;
    const bPts = buildJaggedPath(origin.x, origin.y, origin.x + Math.cos(angle) * bLen, origin.y + Math.sin(angle) * bLen, 5, 22);
    strokePts(bPts, color, 4.5, 16);
    strokePts(bPts, '#FFFFFF', 1.6, 4);
  }

  // Ground impact plasma flare at (x2, y2)
  const flareGrad = ctx.createRadialGradient(x2, y2, 2, x2, y2, 90 * (0.7 + progress * 0.5));
  flareGrad.addColorStop(0, '#FFFFFF');
  flareGrad.addColorStop(0.28, color);
  flareGrad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.shadowBlur = 0;
  ctx.fillStyle = flareGrad;
  ctx.beginPath();
  ctx.arc(x2, y2, 95, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * 5. Comic Starburst Rays (for 25. Bf6!! / sacrifice moments).
 */
export function drawStarburstRays(ctx, cx, cy, progress, opts = {}) {
  if (progress <= 0 || progress >= 1) return;
  const rays = opts.rays ?? 24;
  const maxR = opts.maxR ?? 360;
  const scale = progress < 0.2 ? progress / 0.2 : 1;
  const alpha = progress < 0.2 ? progress / 0.2 : Math.max(0, 1 - (progress - 0.35) / 0.65);
  const colorA = opts.colorA ?? 'rgba(255, 255, 255, 0.92)';
  const colorB = opts.colorB ?? 'rgba(42, 212, 198, 0.48)';
  const spin = progress * 0.35;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(spin);
  ctx.globalAlpha = alpha * (opts.alpha ?? 0.9);
  for (let i = 0; i < rays; i++) {
    const a1 = (i / rays) * Math.PI * 2;
    const spread = ((i % 2 === 0 ? 0.45 : 0.22) * Math.PI) / rays;
    const len = maxR * scale * (i % 2 === 0 ? 1.0 : 0.68);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(Math.cos(a1 - spread) * len, Math.sin(a1 - spread) * len);
    ctx.lineTo(Math.cos(a1 + spread) * len, Math.sin(a1 + spread) * len);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? colorA : colorB;
    ctx.fill();
  }
  ctx.restore();
}

/**
 * 6. Piece Flight Comet / Motion Trail.
 */
export function drawMotionTrail(ctx, x1, y1, x2, y2, progress, color = '#00E5FF', opts = {}) {
  if (progress <= 0 || progress >= 1) return;
  const curX = x1 + (x2 - x1) * progress;
  const curY = y1 + (y2 - y1) * progress;
  const tailU = Math.max(0, progress - 0.48);
  const tailX = x1 + (x2 - x1) * tailU;
  const tailY = y1 + (y2 - y1) * tailU;

  ctx.save();
  const grad = ctx.createLinearGradient(tailX, tailY, curX, curY);
  grad.addColorStop(0, 'rgba(255,255,255,0)');
  grad.addColorStop(0.6, color);
  grad.addColorStop(1, '#FFFFFF');
  ctx.strokeStyle = grad;
  ctx.lineWidth = opts.width ?? 22;
  ctx.lineCap = 'round';
  ctx.shadowColor = color;
  ctx.shadowBlur = 18;
  ctx.beginPath();
  ctx.moveTo(tailX, tailY);
  ctx.lineTo(curX, curY);
  ctx.stroke();
  ctx.restore();
}

/**
 * 7. Expanding Shockwave Ripple Ring.
 */
export function drawRippleRing(ctx, cx, cy, progress, maxR = 135, color = '#FFD43B', lineW = 8) {
  if (progress <= 0 || progress >= 1) return;
  const r = 12 + (maxR - 12) * Math.pow(progress, 0.58);
  const alpha = Math.pow(1 - progress, 1.3);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.5, lineW * (1 - progress * 0.72));
  ctx.shadowColor = color;
  ctx.shadowBlur = 16;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  if (progress > 0.14) {
    const p2 = (progress - 0.14) / 0.86;
    ctx.globalAlpha = Math.pow(1 - p2, 1.4) * 0.7;
    ctx.lineWidth = Math.max(1, lineW * 0.45 * (1 - p2));
    ctx.beginPath();
    ctx.arc(cx, cy, 10 + (maxR * 0.78) * Math.pow(p2, 0.6), 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * 8. Pin / Threat Laser Beam with Animated March & Target Reticle.
 */
export function drawPinLaser(ctx, x1, y1, x2, y2, t, color = '#FF8C1A', opts = {}) {
  const pulse = 0.72 + 0.28 * Math.sin(t * 10);
  ctx.save();
  ctx.globalAlpha = (opts.alpha ?? 0.92) * pulse;
  ctx.strokeStyle = color;
  ctx.lineWidth = opts.width ?? 7;
  ctx.shadowColor = color;
  ctx.shadowBlur = 18;
  ctx.setLineDash([16, 10]);
  ctx.lineDashOffset = -(t * 95);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  // Solid inner filament
  ctx.setLineDash([]);
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  // Target lock circle on pinned square
  if (opts.mx !== undefined && opts.my !== undefined) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(opts.mx, opts.my, 40, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * 9. Orbiting Electric Aura around Hero / Threatened Piece.
 */
export function drawElectricAura(ctx, cx, cy, r, t, color = '#00E5FF') {
  const arcs = 3;
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = 14;
  for (let a = 0; a < arcs; a++) {
    const base = t * 5.2 + (a * Math.PI * 2) / arcs;
    const rnd = seededRandom(Math.floor(t * 16) + a * 31);
    ctx.beginPath();
    const steps = 10;
    for (let i = 0; i <= steps; i++) {
      const ang = base + (i / steps) * 1.45;
      const rr = r + (rnd() - 0.5) * 12;
      const px = cx + Math.cos(ang) * rr;
      const py = cy + Math.sin(ang) * rr;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = a % 2 === 0 ? color : '#FFFFFF';
    ctx.lineWidth = a % 2 === 0 ? 4 : 2;
    ctx.stroke();
  }
  ctx.restore();
}
