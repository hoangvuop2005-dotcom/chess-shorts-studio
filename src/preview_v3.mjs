#!/usr/bin/env node
/**
 * Fast 16-frame Visual Preview Tool for V3 (including mid-air 2.5D piece lift frame!)
 */
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { chromium } from 'playwright-core';
import { buildTimeline } from './build_timeline.mjs';

const rootDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const specPath = process.argv[2] || path.join(rootDir, 'specs/game7_v3_en.json');
const tl = buildTimeline(specPath, rootDir);
const templateUrl = 'file://' + path.resolve(rootDir, 'src', 'template_v3.html');

const timestamps = [
  1.15,  // Cold open English slam
  2.85,  // Real Sindarov vs Real Gukesh Diagonal Split VS
  5.65,  // Blast doors opening to reveal 2.5D board
  7.20,  // Early Book move with official Chess.com Book icon & SF16 eval!
  14.42, // 18... f5! mid-air 2.5D lift + shadow!
  19.45, // 26... c5! Great badge + reticle + shockwave
  20.62, // 27... Rd5!! spotlight + reticles + flare + shockwave
  22.50, // Thinking suspense + heartbeat vignette
  24.05, // 28. e6!! Brilliant Cyan badge + spotlight + burst
  31.42, // 35. Rg8+ check + reticle + Great badge
  36.30, // TIME TROUBLE with REAL Javokhir Sindarov!
  43.65, // Radar 3-2-1 HUD ("1")
  44.70, // 37. Nf6+!! Brilliant badge + mega burst + fork arrows
  49.42, // 42. Bxf2!! white flash + mega shatter + Brilliant badge
  55.80, // Real Sindarov vs Gukesh Outro + 96.2% vs 96.3% Accuracy Card!
  58.00, // Final English CTA
];

const tmpDir = path.join(rootDir, 'out', '_preview_v3');
fs.mkdirSync(tmpDir, { recursive: true });

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  headless: true,
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--allow-file-access-from-files', '--force-color-profile=srgb'],
});
const page = await browser.newPage({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
await page.goto(templateUrl, { waitUntil: 'load' });
await page.evaluate((data) => window.__initTimeline(data), tl);
await page.evaluate(() => document.fonts.ready);

for (let i = 0; i < timestamps.length; i++) {
  const frame = Math.round(timestamps[i] * tl.meta.fps);
  await page.evaluate((f) => window.__seekTo(f), frame);
  await page.screenshot({ path: path.join(tmpDir, `p_${String(i).padStart(2, '0')}.png`) });
}
await browser.close();

const sheetPath = path.join(rootDir, 'out', 'v3_preview_sheet.png');
execFileSync('ffmpeg', [
  '-y', '-v', 'error',
  '-pattern_type', 'glob',
  '-i', `${tmpDir}/p_*.png`,
  '-vf', 'scale=360:640,tile=4x4:padding=8:margin=8:color=black',
  sheetPath,
]);
console.log(`V3 Preview ready -> ${sheetPath}`);
