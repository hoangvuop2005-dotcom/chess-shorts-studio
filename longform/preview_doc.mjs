#!/usr/bin/env node
/**
 * preview_doc.mjs — Capture 1 representative keyframe per scene into a contact sheet JPEG.
 * Usage: node longform/preview_doc.mjs <timeline.json> <out_sheet.jpg>
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startStaticServer, launchStudioBrowser } from '../studio/engine/browser_launch.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

const tlArg = process.argv[2];
const outArg = process.argv[3];
if (!tlArg || !outArg) {
  console.error('Usage: node longform/preview_doc.mjs <timeline.json> <out_sheet.jpg>');
  process.exit(1);
}

const tlPath = path.resolve(tlArg);
const outSheet = path.resolve(outArg);
const tl = JSON.parse(fs.readFileSync(tlPath, 'utf8'));
const fps = tl.meta.fps || 30;
const w = tl.meta.width || 1920;
const h = tl.meta.height || 1080;

const engine = tl.meta?.engine || tl.engine || 'slides_v1';
const templatePath = engine === 'world_v2'
  ? '/longform/templates/doc_world_16x9.html'
  : '/longform/templates/doc_stage_16x9.html';

let sampleTimes;
if (Array.isArray(tl.previewTimes) && tl.previewTimes.length > 0) {
  sampleTimes = tl.previewTimes.slice(0, 12).map((t) => Number(Number(t).toFixed(2)));
} else if (engine === 'world_v2') {
  const dur = Math.max(2, Number(tl.meta?.duration || 60));
  sampleTimes = Array.from({ length: 12 }, (_, k) =>
    Number((0.8 + (k * (dur - 1.6)) / 11).toFixed(2))
  );
} else {
  const allScenes = tl.scenes || [];
  const picked = allScenes.length <= 12
    ? allScenes
    : Array.from({ length: 12 }, (_, k) => {
        const idx = Math.round((k * (allScenes.length - 1)) / 11);
        return allScenes[idx];
      });
  sampleTimes = picked.map((sc) => {
    const dur = Math.max(0.2, sc.tEnd - sc.tStart);
    return Number((sc.tStart + Math.min(dur * 0.62, dur - 0.15)).toFixed(2));
  });
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdmedia-preview-'));
let server;
let browser;

try {
  const srv = await startStaticServer(REPO_ROOT);
  server = srv.server;
  browser = await launchStudioBrowser();
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  await page.goto(`${srv.baseUrl}${templatePath}`, { waitUntil: 'networkidle' });
  await page.evaluate((data) => window.__initDoc(data), tl);

  for (let i = 0; i < sampleTimes.length; i++) {
    const fIdx = Math.round(sampleTimes[i] * fps);
    await page.evaluate((f) => window.__seekTo(f), fIdx);
    const dest = path.join(tmpDir, `tile_${String(i).padStart(2, '0')}.png`);
    await page.screenshot({ path: dest, type: 'png' });
  }

  const cols = Math.min(3, sampleTimes.length);
  const rows = Math.ceil(sampleTimes.length / cols);
  fs.mkdirSync(path.dirname(outSheet), { recursive: true });
  execFileSync('ffmpeg', [
    '-y', '-v', 'error',
    '-framerate', '1',
    '-i', path.join(tmpDir, 'tile_%02d.png'),
    '-vf', `scale=640:360,tile=${cols}x${rows}:padding=8:margin=8:color=0x0d1117`,
    '-frames:v', '1', '-q:v', '3',
    outSheet,
  ], { stdio: 'inherit' });

  console.log(`[preview_doc] Captured ${sampleTimes.length} scenes (${sampleTimes.join('s, ')}s) -> ${outSheet}`);
} finally {
  if (browser) await browser.close().catch(() => {});
  if (server) server.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
