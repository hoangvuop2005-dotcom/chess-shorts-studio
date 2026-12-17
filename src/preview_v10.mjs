#!/usr/bin/env node
/**
 * preview_v10.mjs — Captures 12 key Story Beats + flight close-ups -> out/v10_lookdev_sheet.jpg
 */
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const TL = JSON.parse(fs.readFileSync(path.join(ROOT, 'out/v10_timeline.json'), 'utf8'));
const TEMPLATE_URL = 'file://' + path.join(ROOT, 'src/template_v10.html');
const SHOT_DIR = path.join(ROOT, 'out/v10_lookdev');
fs.mkdirSync(SHOT_DIR, { recursive: true });

const c = TL.cues;
const shots = [
  { name: '01_intro_sindarov', t: 1.20 },
  { name: '02_intro_gukesh', t: 3.80 },
  { name: '03_opening_steady', t: 6.20 },
  { name: '04_18_Qe2_mistake', t: 12.10 },
  { name: '05_43_Qb5_great', t: 22.85 },
  { name: '06_puzzle_2', t: 28.55 },
  { name: '07_50_Nxe6_drop', t: c.nxe6Land + 0.25 },
  { name: '08_54_d1Q_morph', t: 35.12 },
  { name: '09_55_Nxg5_miss', t: 36.70 },
  { name: '10_56_Qe4_mistake', t: 40.95 },
  { name: '11_time_trouble', t: c.ttStart + 1.25 },
  { name: '12_outro_crown', t: c.outroCrown + 1.10 },
];

const extraShots = [
  { name: 'extra_50_Nxe6_flight', t: (c.nxe6Start + c.nxe6Land) * 0.5 },
  { name: 'extra_56_Qxd1_sweep', t: (c.qxd1Start + c.qxd1Land) * 0.5 },
  { name: 'extra_56_Qxd1_flash', t: c.qxd1Land + 0.05 },
  { name: 'extra_outro_6A', t: c.outroStart + 1.10 },
];

async function main() {
  const browser = await chromium.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--allow-file-access-from-files', '--force-color-profile=srgb'],
  });
  const context = await browser.newContext({ viewport: { width: 1080, height: 1920 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  page.on('pageerror', (e) => console.error('[pageerror]', e));
  await page.goto(TEMPLATE_URL, { waitUntil: 'load' });
  await page.evaluate((tl) => window.__initTimeline(tl), TL);

  const client = await context.newCDPSession(page);
  for (let i = 0; i < shots.length; i++) {
    const s = shots[i];
    const frameIdx = Math.min(TL.meta.totalFrames - 1, Math.max(0, Math.round(s.t * TL.meta.fps)));
    await page.evaluate((idx) => window.__seekTo(idx), frameIdx);
    const { data } = await client.send('Page.captureScreenshot', { format: 'jpeg', quality: 92, fromSurface: true });
    const outPath = path.join(SHOT_DIR, `shot_${String(i + 1).padStart(2, '0')}.jpg`);
    fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
    console.log(`Captured V10 shot_${String(i + 1).padStart(2, '0')} (${s.name}) @ t=${s.t.toFixed(3)}s (f=${frameIdx})`);
  }
  for (const s of extraShots) {
    const frameIdx = Math.min(TL.meta.totalFrames - 1, Math.max(0, Math.round(s.t * TL.meta.fps)));
    await page.evaluate((idx) => window.__seekTo(idx), frameIdx);
    const { data } = await client.send('Page.captureScreenshot', { format: 'jpeg', quality: 92, fromSurface: true });
    const outPath = path.join(SHOT_DIR, `${s.name}.jpg`);
    fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
    console.log(`Captured ${s.name} @ t=${s.t.toFixed(3)}s (f=${frameIdx})`);
  }
  await browser.close();

  const sheetPath = path.join(ROOT, 'out/v10_lookdev_sheet.jpg');
  execFileSync('ffmpeg', [
    '-y', '-v', 'error',
    '-i', path.join(SHOT_DIR, 'shot_%02d.jpg'),
    '-vf', 'scale=360:640,tile=6x2:padding=6:color=0x0b101b',
    '-q:v', '3',
    sheetPath,
  ], { stdio: 'inherit' });
  console.log(`Saved V10 12-frame Lookdev Sheet -> ${sheetPath}`);
}

main().catch((err) => { console.error(err); process.exit(1); });
