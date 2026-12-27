#!/usr/bin/env node
/**
 * Preview QA Sheet Generator for Chess Edit Studio.
 * Captures 12 key frames (from script.previewFrames if present, or evenly spaced)
 * and stitches a crisp 6x2 visual contact sheet via FFmpeg.
 *
 * Usage: node studio/preview_edit.mjs <edit_script.json> <out_sheet.jpg>
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startStaticServer, launchStudioBrowser } from './engine/browser_launch.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

async function main() {
  const scriptArg = process.argv[2];
  const outArg = process.argv[3];
  if (!scriptArg || !outArg) {
    console.error('Usage: node studio/preview_edit.mjs <edit_script.json> <out_sheet.jpg>');
    process.exit(1);
  }
  const scriptPath = path.isAbsolute(scriptArg) ? scriptArg : path.join(REPO_ROOT, scriptArg);
  const outPath = path.isAbsolute(outArg) ? outArg : path.join(REPO_ROOT, outArg);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const script = JSON.parse(fs.readFileSync(scriptPath, 'utf8'));
  const fps = script.meta?.fps || 30;
  const duration = script.meta?.duration || 24;
  const totalFrames = Math.max(12, Math.round(duration * fps));
  const width = script.meta?.width || 1080;
  const height = script.meta?.height || 1920;

  let sampleTimes = [];
  if (Array.isArray(script.previewTimes) && script.previewTimes.length === 12) {
    sampleTimes = script.previewTimes;
  } else {
    for (let i = 0; i < 12; i++) {
      sampleTimes.push(Number((((i + 0.5) / 12) * duration).toFixed(3)));
    }
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chess-edit-preview-'));
  const { server, baseUrl } = await startStaticServer(REPO_ROOT);
  const browser = await launchStudioBrowser();

  try {
    const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
    const page = await context.newPage();
    page.on('pageerror', (err) => console.error('[preview pageerror]', err));
    page.on('console', (msg) => {
      if (msg.type() === 'error') console.error('[preview console error]', msg.text());
    });

    const templateFile = script.meta?.template || 'unified_chess_edit.html';
    await page.goto(`${baseUrl}/studio/templates/${templateFile}`, { waitUntil: 'networkidle' });
    await page.evaluate(async (s) => {
      return await window.__initEdit(s);
    }, script);

    for (let i = 0; i < sampleTimes.length; i++) {
      const t = sampleTimes[i];
      const fIdx = Math.max(0, Math.min(totalFrames - 1, Math.round(t * fps)));
      await page.evaluate((idx) => {
        window.__seekTo(idx);
        return new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      }, fIdx);
      const frameFile = path.join(tmpDir, `tile_${String(i).padStart(2, '0')}.png`);
      await page.screenshot({ path: frameFile, type: 'png' });
    }

    const tileW = 360;
    const tileH = Math.round((tileW * height) / width);
    execFileSync('ffmpeg', [
      '-y',
      '-framerate', '1',
      '-i', path.join(tmpDir, 'tile_%02d.png'),
      '-vf', `scale=${tileW}:${tileH},tile=6x2:padding=6:color=black`,
      '-frames:v', '1',
      '-q:v', '2',
      outPath,
    ], { stdio: 'inherit' });

    console.log(`[preview_edit] Captured 12 tiles (${sampleTimes.map((x) => x + 's').join(', ')}) -> ${outPath}`);
  } finally {
    await browser.close();
    server.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
