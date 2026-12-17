#!/usr/bin/env node
/**
 * build_v6_data.mjs
 * Builds V6 Hybrid Real-3D + 2.5D Prestige Editorial Timeline for Game 13.
 * - Reuses pure unbiased Stockfish 16 analysis + Ignis beat/drop map.
 * - Adds explicit Chapter & Phase Triggers:
 *     * Intro 2.5D Depth-Relief Face-Off -> 3D Board Dive (0.00 -> 3.44s)
 *     * Opening Blitz (plies 1..20) -> END OF OPENING 3D Wave Ceremony (ply 20, ~6.45s..7.65s)
 *     * Middlegame Clash (plies 21..84) + Queen-File Exchange Tension Shift (ply 54) + Stat Banner (Drop #2 9.10s)
 *     * Turning Point #1: 43. Qb5! (ply 85, Drop #3 15.86s) — 3D Rigged Sindarov Hand moves White Queen!
 *     * Turning Point #2: 50. Nxe6! (ply 99, Drop #4 24.47s) — 3D Rigged Sindarov Hand + 2.5D Sindarov Relief!
 *     * d-File Crisis Corridor (plies 105..107) -> Turning Point #3: 54... d1=Q (ply 108, 29.85s) — 3D Rigged Gukesh Hand + 2.5D Gukesh Relief + 3D Promotion Pillar!
 *     * Immediate Counter-Check (55. Nxg5+ / hxg5) -> Turning Point #4: 56. Qxd1! (ply 111, 32.73s) — 3D Rigged Sindarov Hand SHATTERS 3D Black Queen!
 *     * Perpetual Check Storm (plies 112..137, Drop #5 37.87s) -> 2.5D Depth-Relief Championship Finale (41.77s..48.00s)
 */
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const V5_TL = path.join(ROOT, 'out/v5_timeline.json');
const OUT_PATH = path.join(ROOT, 'out/v6_timeline.json');

const tl = JSON.parse(fs.readFileSync(V5_TL, 'utf8'));
const toUri = (rel) => 'file://' + path.resolve(ROOT, rel);

// Add 2.5D depth maps for official FIDE portraits & championship photos
tl.meta.version = 'v6_real3d_25d_prestige';
tl.assets.depthMaps = {
  sindarov: toUri('assets/v6_depth/sindarov_depth.png'),
  gukesh: toUri('assets/v6_depth/gukesh_depth.png'),
  handshake: toUri('assets/v6_depth/handshake_depth.png'),
  trophy: toUri('assets/v6_depth/trophy_depth.png'),
};

// Re-time Plies 1..84 so End-of-Opening (ply 20 = 10... Be7) has a crisp 0.95s 3D Board-Wave Ceremony
// right before Middlegame erupts, keeping every subsequent turning point 100% locked to Ignis Drops #3, #4, #5!
const T_BOARD_IN = tl.cues.boardIn;       // 3.437s
const T_QB5 = tl.cues.qb5;                // 15.859s
const T_OPENING_END = 6.35;               // After 20 opening plies (~0.14s each)
const T_MIDDLEGAME_START = 7.35;          // 1.00s 3D diagonal tile-wave & camera orbit ceremony!

// Update schedule for plies 1..20 and 21..84 cleanly
const newSched = [];
// Plies 1..20 (Opening: Sicilian Alapin)
{
  const count = 20;
  const step = (T_OPENING_END - (T_BOARD_IN + 0.12)) / count;
  for (let i = 0; i < count; i++) {
    const ply = 1 + i;
    const t0 = Number((T_BOARD_IN + 0.12 + i * step).toFixed(3));
    const dur = Number(Math.min(0.20, step * 0.80).toFixed(3));
    newSched.push({ ply, tStart: t0, tLand: Number((t0 + dur).toFixed(3)), tier: 'opening' });
  }
}
// Plies 21..84 (Middlegame Clash)
{
  const count = 64;
  const step = ((T_QB5 - 0.55) - T_MIDDLEGAME_START) / count;
  for (let i = 0; i < count; i++) {
    const ply = 21 + i;
    const t0 = Number((T_MIDDLEGAME_START + i * step).toFixed(3));
    const dur = Number(Math.min(0.20, step * 0.80).toFixed(3));
    const isQxc8 = ply === 54; // 27... Qxc8 — Black seizes slight pressure (-0.72)
    newSched.push({
      ply,
      tStart: t0,
      tLand: Number((t0 + dur).toFixed(3)),
      tier: isQxc8 ? 'pressure_shift' : 'middlegame',
      badge: isQxc8 ? '27... Qxc8' : undefined,
      subBadge: isQxc8 ? 'GUKESH SEIZES PRESSURE (-0.72)' : undefined,
    });
  }
}

// Keep plies 85..137 from V5 (already locked to Ignis Drops #3, #4, #5 and zero-wait promotion->Qxd1!)
// Enhance all 4 major Turning Points with 3D Rigged Hand parameters (no 2D fake cutaways!)
for (const item of tl.schedule) {
  if (item.ply < 85) continue;
  const copy = { ...item };
  if (copy.ply === 85) {
    // Turning Point #1: 43. Qb5! — 3D Rigged Sindarov Hand glides in and places Queen on b5!
    copy.tier = 'turning_3d_hand';
    copy.handSide = 'white';
    copy.handStart = Number((copy.tLand - 0.72).toFixed(3));
    copy.handEnd = Number((copy.tLand + 0.36).toFixed(3));
    copy.camAngle = 'white_over_shoulder';
    copy.badge = '43. Qb5!';
    copy.subBadge = 'TURNING POINT • GREAT MOVE';
    copy.accent = '#D4AF37';
  } else if (copy.ply === 99) {
    // Turning Point #2: 50. Nxe6! — Low-angle 3D Rigged Sindarov Hand + 2.5D Sindarov Relief behind!
    copy.tier = 'turning_3d_hand';
    copy.handSide = 'white';
    copy.handStart = Number((copy.tLand - 0.92).toFixed(3));
    copy.handEnd = Number((copy.tLand + 0.42).toFixed(3));
    copy.camAngle = 'white_hero_close';
    copy.badge = '50. Nxe6!';
    copy.subBadge = 'GREAT MOVE • SINDAROV STRIKES';
    copy.accent = '#E5C158';
  } else if (copy.ply === 108) {
    // Turning Point #3: 54... d1=Q — Black-side 3D Rigged Gukesh Hand + 2.5D Gukesh Relief + 3D Promotion Pillar!
    copy.tier = 'turning_3d_hand';
    copy.handSide = 'black';
    copy.handStart = Number((copy.tLand - 0.92).toFixed(3));
    copy.handEnd = Number((copy.tLand + 0.42).toFixed(3));
    copy.camAngle = 'black_promo_close';
    copy.badge = '54... d1=Q';
    copy.subBadge = 'CRISIS ON d1 • QUEEN PROMOTION';
    copy.accent = '#D94646';
  } else if (copy.ply === 111) {
    // Turning Point #4: 56. Qxd1! — 3D Rigged Sindarov Hand SLAMS White Queen & SHATTERS 3D Black Queen!
    copy.tier = 'turning_3d_hand';
    copy.handSide = 'white';
    copy.handStart = Number((copy.tLand - 0.92).toFixed(3));
    copy.handEnd = Number((copy.tLand + 0.48).toFixed(3));
    copy.camAngle = 'white_shatter_close';
    copy.badge = '56. Qxd1!';
    copy.subBadge = 'GREAT MOVE • NEW QUEEN SHATTERED';
    copy.accent = '#38BDF8';
  }
  newSched.push(copy);
}

tl.schedule = newSched;
tl.cues.openingEndStart = T_OPENING_END;
tl.cues.openingEndFinish = T_MIDDLEGAME_START;

fs.writeFileSync(OUT_PATH, JSON.stringify(tl, null, 2));
console.log(`Saved V6 Real-3D + 2.5D timeline -> ${OUT_PATH}`);
console.log(`Plies: ${tl.schedule.length}, monotonic: ${tl.schedule.every((s, i) => i === 0 || s.tLand > tl.schedule[i - 1].tLand)}`);
console.log('Opening Ceremony:', T_OPENING_END, '->', T_MIDDLEGAME_START);
console.log('4 Turning-Point 3D Hand Sequences:', tl.schedule.filter(s => s.tier === 'turning_3d_hand').map(s => `${s.badge} (${s.handSide}, ${s.handStart}->${s.tLand}s)`));
