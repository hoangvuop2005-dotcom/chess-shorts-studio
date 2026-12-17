#!/usr/bin/env node
/**
 * preview_v11.mjs — Captures TWO 12-frame lookdev & dense transition sheets:
 * 1. out/v11_lookdev_sheet.jpg (key story beats + 30.85s puzzle mid-flight spoiler check)
 * 2. out/v11_transitions_sheet.jpg (shutter wipe, VS split, parting, clock zoom in/out, golden outro sweep)
 */
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const TL = JSON.parse(fs.readFileSync(path.join(ROOT, 'out/v11_timeline.json'), 'utf8'));
const TEMPLATE_URL = 'file://' + path.join(ROOT, 'src/template_v11.html');
const SHOT_DIR = path.join(ROOT, 'out/v11_lookdev');
fs.mkdirSync(SHOT_DIR, { recursive: true });

const c = TL.cues;

const lookdevShots = [
  { name: '01_intro_sindarov', t: 0.90 },
  { name: '02_intro_gukesh', t: 3.20 },
  { name: '03_vs_split', t: 4.12 },
  { name: '04_vs_parting', t: 4.64 },
  { name: '05_opening_steady', t: 5.80 },
  { name: '06_18_Qe2_mistake', t: 12.10 },
  { name: '07_43_Qb5_great', t: 22.85 },
  { name: '08_50_Nxe6_flight_nosp', t: 30.85 },
  { name: '09_50_Nxe6_drop', t: c.nxe6Land + 0.25 },
  { name: '10_55_Nxg5_miss', t: 36.70 },
  { name: '11_time_trouble', t: c.ttStart + 1.15 },
  { name: '12_outro_crown', t: c.outroCrown + 1.00 },
];

const transitionShots = [
  { name: 't01_sindarov_hero', t: 0.90 },
  { name: 't02_shutter_wipe', t: 2.12 },
  { name: 't03_gukesh_styleB', t: 3.35 },
  { name: 't04_vs_diag_split', t: 4.12 },
  { name: 't05_vs_parting_3d', t: 4.56 },
  { name: 't06_board_into_strips', t: 4.78 },
  { name: 't07_drop1_lockin', t: 4.96 },
  { name: 't08_clock_zoom_in', t: 47.78 },
  { name: 't09_burning_dial', t: 49.10 },
  { name: 't10_clock_zoom_out', t: 50.20 },
  { name: 't11_golden_outro_sweep', t: 53.12 },
  { name: 't12_crown_wipe', t: 55.60 },
];

async function captureSet(page, client, list, prefix) {
  for (let i = 0; i < list.length; i++) {
    const s = list[i];
    const frameIdx = Math.min(TL.meta.totalFrames - 1, Math.max(0, Math.round(s.t * TL.meta.fps)));
    await page.evaluate((idx) => window.__seekTo(idx), frameIdx);
    const { data } = await client.send('Page.captureScreenshot', { format: 'jpeg', quality: 92, fromSurface: true });
    const outPath = path.join(SHOT_DIR, `${prefix}_${String(i + 1).padStart(2, '0')}.jpg`);
    fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
    console.log(`Captured ${prefix}_${String(i + 1).padStart(2, '0')} (${s.name}) @ t=${s.t.toFixed(3)}s (f=${frameIdx})`);
  }
}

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
  await captureSet(page, client, lookdevShots, 'look');
  await captureSet(page, client, transitionShots, 'trans');
  await browser.close();

  const lookSheet = path.join(ROOT, 'out/v11_lookdev_sheet.jpg');
  execFileSync('ffmpeg', [
    '-y', '-v', 'error',
    '-i', path.join(SHOT_DIR, 'look_%02d.jpg'),
    '-vf', 'scale=360:640,tile=6x2:padding=6:color=0x0b101b',
    '-q:v', '3',
    lookSheet,
  ], { stdio: 'inherit' });

  const transSheet = path.join(ROOT, 'out/v11_transitions_sheet.jpg');
  execFileSync('ffmpeg', [
    '-y', '-v', 'error',
    '-i', path.join(SHOT_DIR, 'trans_%02d.jpg'),
    '-vf', 'scale=360:640,tile=6x2:padding=6:color=0x0b101b',
    '-q:v', '3',
    transSheet,
  ], { stdio: 'inherit' });

  console.log(`Saved V11 sheets -> ${lookSheet} & ${transSheet}`);
}

main().catch((err) => { console.error(err); process.exit(1); });
