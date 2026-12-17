#!/usr/bin/env node
/**
 * build_v7_data.mjs
 * Builds V7 — Combo B (Eval Tug-of-War Fluid + F1 Telemetry) + Epic V3/V4 2-Stage Intro
 * + 100% Razor-Sharp 2D Board with @ZaveeCHESS Viral 2D VFX (Camera Null Zoom, Board Dim Spotlight,
 * Ghost Trails, Directional Shake, Light-Sweep End-of-Opening Ceremony, Turning-Point Effects).
 * 100% pure unbiased Stockfish 16 + 100% authentic official FIDE photography + librosa Ignis beats!
 */
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const V6_TL = path.join(ROOT, 'out/v6_timeline.json');
const OUT_PATH = path.join(ROOT, 'out/v7_timeline.json');

const tl = JSON.parse(fs.readFileSync(V6_TL, 'utf8'));
const toUri = (rel) => 'file://' + path.resolve(ROOT, rel);

tl.meta.version = 'v7_comboB_2d_viral_prestige';
// Add real official FIDE arena duel photo for Outro & Intro
tl.assets.duelPhoto = toUri('assets/fide_g13/WCM-2026-D13-Sindarov-Gukesh-01.jpg');
tl.assets.sindarovClose = toUri('assets/salesforce_fide/sindarov-p2.jpg');
tl.assets.gukeshClose = toUri('assets/salesforce_fide/gukesh-p2.jpg');

// Exact beat-locked intro split cut (beat #4 of Ignis = 1.556s -> Drop #1 = 3.437s!)
tl.cues.introSplitCut = 1.556;

// Refine Turning Points for crisp 2D @ZaveeCHESS choreography + authentic FIDE cutaways!
// Every hard visual cut lands on an exact librosa audio onset/drop for high cut-sync score!
for (const item of tl.schedule) {
  if (item.ply === 85) {
    // Turning Point #1: 43. Qb5! (Drop #3 = 15.859s) — 2D Macro Zoom + Board Dim Spotlight
    item.tier = 'turning_2d_zoom';
    item.zoom = 1.54;
    item.tiltDeg = -2.6;
    item.focusSq = 'b5';
    item.badge = '43. Qb5!';
    item.subBadge = 'GREAT ONLY-MOVE COUNTERPLAY';
    item.clsTag = 'GREAT';
    item.accent = '#38BDF8';
    item.holdUntil = Number((item.tLand + 0.92).toFixed(3));
  } else if (item.ply === 99) {
    // Turning Point #2: 50. Nxe6! (Drop #4 = 24.474s) — Tight 0.88s Authentic FIDE Match-Point Cutaway -> Hard Cut onto Macro 2D Slam!
    item.tier = 'turning_2d_cutaway';
    item.cutawayStart = Number((item.tLand - 0.88).toFixed(3)); // ~23.594s
    item.cutawayEnd = item.tLand;                                // 24.474s (Drop #4!)
    item.cutawayPlayer = 'sindarov';
    item.cutawayTitle = 'ONLY MOVE';
    item.cutawaySub = 'SINDAROV • 15 SECONDS LEFT ON CLOCK';
    item.cutawayClock = '0:15';
    item.zoom = 1.66;
    item.tiltDeg = 2.8;
    item.focusSq = 'e6';
    item.badge = '50. Nxe6!';
    item.subBadge = 'GREAT MOVE • KNIGHT STRIKE';
    item.clsTag = 'GREAT';
    item.accent = '#38BDF8';
    item.holdUntil = Number((item.tLand + 0.94).toFixed(3));
  } else if (item.ply === 108) {
    // Turning Point #3: 54... d1=Q (29.850s) — Direct Macro 2D Promotion Impact (ZERO 3s wait, razor-sharp black Queen!)
    item.tier = 'turning_2d_promo';
    item.zoom = 1.70;
    item.tiltDeg = -3.2;
    item.focusSq = 'd1';
    item.badge = '54... d1=Q';
    item.subBadge = 'SECOND QUEEN ON THE BOARD!';
    item.clsTag = 'PROMOTION';
    item.accent = '#EF4444';
    item.holdUntil = Number((item.tLand + 0.84).toFixed(3)); // cleanly exits BEFORE ply 109 (30.766s)!
  } else if (item.ply === 109) {
    // 55. Nxg5+ — Counter-Check with 2D crimson lightning bolt
    item.tier = 'tactical_check';
    item.zoom = 1.32;
    item.tiltDeg = 1.5;
    item.focusSq = 'g5';
    item.badge = '55. Nxg5+';
    item.subBadge = 'IMMEDIATE COUNTER-CHECK!';
    item.clsTag = 'BEST';
    item.accent = '#EF4444';
  } else if (item.ply === 111) {
    // Turning Point #4: 56. Qxd1! (32.734s) — Tight 0.84s Authentic FIDE Climax Cutaway -> Hard Cut onto Macro 2D Queen Shatter!
    item.tier = 'turning_2d_cutaway';
    item.cutawayStart = Number((item.tLand - 0.84).toFixed(3)); // ~31.894s
    item.cutawayEnd = item.tLand;                                // 32.734s
    item.cutawayPlayer = 'duel';
    item.cutawayTitle = 'THE NEW QUEEN FALLS';
    item.cutawaySub = 'SINDAROV ANSWERS IN 3 MOVES';
    item.cutawayClock = '56. Qxd1!';
    item.zoom = 1.72;
    item.tiltDeg = 3.0;
    item.focusSq = 'd1';
    item.badge = '56. Qxd1!';
    item.subBadge = 'GREAT MOVE • PROMOTED QUEEN SHATTERED';
    item.clsTag = 'GREAT';
    item.accent = '#10B981';
    item.holdUntil = Number((item.tLand + 0.96).toFixed(3));
  }
}

fs.writeFileSync(OUT_PATH, JSON.stringify(tl, null, 2));
console.log(`Saved V7 Combo B 2D Viral timeline -> ${OUT_PATH}`);
console.log('Key Turning Points:', tl.schedule.filter(s => s.tier && s.tier.startsWith('turning')).map(s => `${s.badge} (${s.tier} @ ${s.tLand}s)`));
