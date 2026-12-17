#!/usr/bin/env node
/**
 * preview_v7.mjs — Fast 8-frame lookdev QA preview of V7 Combo B 2D Viral Prestige Edition.
 */
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const TL_PATH = path.join(ROOT, 'out/v7_timeline.json');
const OUT_DIR = path.join(ROOT, 'out/v7_lookdev');
fs.mkdirSync(OUT_DIR, { recursive: true });

async function main() {
  const tl = JSON.parse(fs.readFileSync(TL_PATH, 'utf8'));
  const browser = await chromium.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--allow-file-access-from-files'],
  });
  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
  page.on('pageerror', (e) => console.error('[PAGEERROR]', e));
  await page.goto('file://' + path.join(ROOT, 'src/template_v7.html'), { waitUntil: 'load' });
  await page.evaluate((t) => window.__initTimeline(t), tl);

  // 8 Hero moments: Stage 0A Intro, Stage 0B VS Split, Opening Wave, 43.Qb5! Zoom, FIDE Match-Point Cutaway, 54...d1=Q Promo, 56.Qxd1! Shatter, Trophy Outro
  const times = [0.80, 2.35, 6.82, 16.05, 24.05, 29.98, 32.85, 46.20];
  for (let i = 0; i < times.length; i++) {
    const fIdx = Math.round(times[i] * tl.meta.fps);
    await page.evaluate((idx) => window.__seekTo(idx), fIdx);
    await page.screenshot({ path: path.join(OUT_DIR, `shot_${i + 1}.jpg`), type: 'jpeg', quality: 92 });
    console.log(`Captured V7 shot_${i + 1} @ t=${times[i]}s`);
  }
  await browser.close();

  const sheetPath = path.join(ROOT, 'out/v7_lookdev_sheet.jpg');
  execFileSync('ffmpeg', [
    '-y', '-v', 'error',
    '-i', path.join(OUT_DIR, 'shot_%d.jpg'),
    '-vf', 'scale=360:640,tile=4x2',
    '-q:v', '3',
    sheetPath,
  ], { stdio: 'inherit' });
  console.log(`Saved V7 Lookdev Sheet -> ${sheetPath}`);
}
main().catch((e) => { console.error(e); process.exit(1); });
