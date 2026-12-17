#!/usr/bin/env node
/**
 * preview_v8.mjs — Targeted 12-frame lookdev QA preview of V8 (SF19 D24 + 52s).
 * Verifies every critical fix before full render:
 *  1. Stage 0A Intro (uncropped wide arena + dual close-ups)
 *  2. Stage 0B VS Split (2782 vs 2710)
 *  3. Opening Book move (Book badge + tape + avatars)
 *  4. End-of-Opening Diagonal Light-Sweep Wave
 *  5. 43. Qb5! zoom + SF19 badge
 *  6. Move 50 Cutaway mid-spin (backwards-spinning clock + burning timer)
 *  7. Move 50 Knight MID-FLIGHT (d8 -> e6 visible + comet trail)
 *  8. Move 54 Pawn MID-MARCH (smooth pre-panned frame + pawn d2 -> d1)
 *  9. Move 54 Queen MORPH COMPLETE (jet-black Queen + crimson-gold aura + promo badge)
 * 10. Move 56 Cutaway (crisp portrait close-up — NO cropped chessboard!)
 * 11. Move 56 Queen MID-FLIGHT (White Queen sweeping d7 -> d1!)
 * 12. Outro Trophy + SF19 D24 Classification Breakdown
 */
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const TL_PATH = path.join(ROOT, 'out/v9_timeline.json');
const OUT_DIR = path.join(ROOT, 'out/v9_lookdev');
fs.mkdirSync(OUT_DIR, { recursive: true });

async function main() {
  const tl = JSON.parse(fs.readFileSync(TL_PATH, 'utf8'));
  const byPly = new Map(tl.schedule.map((s) => [s.ply, s]));
  const c = tl.cues;

  const p9 = byPly.get(9);
  const p85 = byPly.get(85);
  const p99 = byPly.get(99);
  const p108 = byPly.get(108);
  const p109 = byPly.get(109);
  const p111 = byPly.get(111);
  const p112 = byPly.get(112);

  const shots = [
    { label: '01_intro_0A', t: c.introSplitCut * 0.50 },
    { label: '02_book_clocks', t: p9.tLand - 0.01 },
    { label: '03_43_Qb5_great', t: p85.tLand + 0.14 },
    { label: '04_m50_clock_cutaway', t: p99.cutawayStart + 1.05 },
    { label: '05_m50_knight_flight', t: p99.tStart + 0.21 },
    { label: '06_m54_pawn_march', t: p108.tStart + 0.18 },
    { label: '07_m54_queen_morph', t: p108.tLand + 0.45 },
    { label: '08_m55_Nxg5_miss', t: p109.tLand + 0.20 },
    { label: '09_m56_cutaway', t: p111.cutawayStart + 0.50 },
    { label: '10_m56_queen_flight', t: p111.tStart + 0.21 },
    { label: '11_m56_Qe4_mistake_Bf8', t: p112.tLand + 0.26 },
    { label: '12_outro_trophy', t: c.trophyCut + 1.25 },
  ];

  const browser = await chromium.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--allow-file-access-from-files'],
  });
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
  page.on('pageerror', (e) => console.error('[PAGEERROR]', e));
  await page.goto('file://' + path.join(ROOT, 'src/template_v9.html'), { waitUntil: 'load' });
  await page.evaluate((t) => window.__initTimeline(t), tl);

  for (let i = 0; i < shots.length; i++) {
    const sh = shots[i];
    const fIdx = Math.max(0, Math.min(tl.meta.totalFrames - 1, Math.round(sh.t * tl.meta.fps)));
    await page.evaluate((idx) => window.__seekTo(idx), fIdx);
    const num = String(i + 1).padStart(2, '0');
    await page.screenshot({ path: path.join(OUT_DIR, `shot_${num}.jpg`), type: 'jpeg', quality: 92 });
    console.log(`Captured V9 shot_${num} (${sh.label}) @ t=${sh.t.toFixed(3)}s (frame ${fIdx})`);
  }
  await browser.close();

  const sheetPath = path.join(ROOT, 'out/v9_lookdev_sheet.jpg');
  execFileSync('ffmpeg', [
    '-y', '-v', 'error',
    '-i', path.join(OUT_DIR, 'shot_%02d.jpg'),
    '-vf', 'scale=360:640,tile=4x3',
    '-q:v', '3',
    sheetPath,
  ], { stdio: 'inherit' });
  console.log(`Saved V9 12-frame Lookdev Sheet -> ${sheetPath}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
