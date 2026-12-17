#!/usr/bin/env node
/**
 * Fast 6-second Visual Preview Tool ("vừa làm, vừa coi lại")
 * Captures 16 critical timestamps directly from template_v2.html into a 4x4 high-res
 * contact sheet so we can visually inspect and polish EVERY effect BEFORE rendering all 1,770 frames!
 */
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { chromium } from 'playwright-core';
import { buildTimeline } from './build_timeline.mjs';

const rootDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const specPath = process.argv[2] || path.join(rootDir, 'specs/game7_v2_fx.json');
const tl = buildTimeline(specPath, rootDir);
const templateUrl = 'file://' + path.resolve(rootDir, 'src', 'template_v2.html');

// 16 key timestamps covering cold open, diagonal split VS, fly-in, tactical bursts, badges, spotlight, time trouble, radar countdown, flash shatter, outro & CTA
const timestamps = [
  1.15,  // Cold open slam
  2.85,  // Diagonal Split VS Clash + medallion
  5.65,  // Split pulling apart transition
  6.20,  // 3D Board flying in
  10.22, // 10... O-O-O + !? badge + burst
  14.42, // 18... f5! + glitch + burst
  20.52, // 27... Rd5!! + spotlight + red arrows + !! badge + shake
  22.50, // Thinking clock ticking
  23.95, // 28. e6! + teal brilliant !! badge + burst
  31.32, // 35. Rg8+ check + burst
  36.30, // ÁP LỰC CẠN GIỜ + embers + burn bar
  43.65, // Radar 3-2-1 HUD ("1" red)
  44.68, // 37. Nf6+! + spotlight + brilliant !! + burst
  49.38, // 42. Bxf2! white flash + mega shatter burst
  55.80, // Scoreboard 4.5 - 2.5
  58.00, // Final CTA
];

const tmpDir = path.join(rootDir, 'out', '_preview_v2');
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
  const outPng = path.join(tmpDir, `p_${String(i).padStart(2, '0')}.png`);
  await page.screenshot({ path: outPng });
}
await browser.close();

const sheetPath = path.join(rootDir, 'out', 'v2_preview_sheet.png');
execFileSync('ffmpeg', [
  '-y', '-v', 'error',
  '-pattern_type', 'glob',
  '-i', `${tmpDir}/p_*.png`,
  '-vf', 'scale=360:640,tile=4x4:padding=8:margin=8:color=black',
  sheetPath,
]);
console.log(`Preview ready -> ${sheetPath}`);
