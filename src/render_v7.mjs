#!/usr/bin/env node
/**
 * render_v7.mjs — Fast Parallel Headless Chrome Renderer for V7 Combo B 2D Viral Prestige Edition.
 * Renders all 1,440 frames (48.0s @ 30fps, 1080x1920) cleanly in ~3 minutes -> <20MB H.264/AAC MP4.
 */
import fs from 'fs';
import path from 'path';
import os from 'os';
import { spawn, execFileSync } from 'child_process';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const TL_PATH = path.join(ROOT, 'out/v7_timeline.json');
const AUDIO_PATH = path.join(ROOT, 'out/v7_audio_master.wav');
const OUT_MP4 = path.join(ROOT, 'out/game13_v7_comboB_2d_viral.mp4');
const TEMPLATE_URL = 'file://' + path.join(ROOT, 'src/template_v7.html');

async function renderChunk(browser, timeline, startFrame, endFrame, chunkOutPath, workerId) {
  const context = await browser.newContext({
    viewport: { width: timeline.meta.width, height: timeline.meta.height },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  page.on('pageerror', (err) => console.error(`[worker ${workerId} pageerror]`, err));
  await page.goto(TEMPLATE_URL, { waitUntil: 'load' });
  await page.evaluate((tl) => window.__initTimeline(tl), timeline);

  const client = await context.newCDPSession(page);
  const ff = spawn('ffmpeg', [
    '-y', '-v', 'error',
    '-f', 'image2pipe',
    '-vcodec', 'mjpeg',
    '-framerate', String(timeline.meta.fps),
    '-i', 'pipe:0',
    '-vf', 'noise=alls=2:allf=t+u',
    '-c:v', 'libx264',
    '-preset', 'fast',
    '-crf', '21',
    '-maxrate', '2500k',
    '-bufsize', '5000k',
    '-pix_fmt', 'yuv420p',
    chunkOutPath,
  ], { stdio: ['pipe', 'inherit', 'inherit'] });

  const ffDone = new Promise((resolve, reject) => {
    ff.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`FFmpeg worker ${workerId} exited ${code}`))));
    ff.on('error', reject);
  });

  const total = endFrame - startFrame;
  for (let f = startFrame; f < endFrame; f++) {
    await page.evaluate((idx) => window.__seekTo(idx), f);
    const { data } = await client.send('Page.captureScreenshot', {
      format: 'jpeg',
      quality: 92,
      fromSurface: true,
    });
    const buf = Buffer.from(data, 'base64');
    if (!ff.stdin.write(buf)) {
      await new Promise((r) => ff.stdin.once('drain', r));
    }
    const done = f - startFrame + 1;
    if (done % 120 === 0 || done === total) {
      console.log(`[worker ${workerId}] ${done}/${total} frames (${Math.round((done / total) * 100)}%)`);
    }
  }

  ff.stdin.end();
  await ffDone;
  await context.close();
}

async function main() {
  const timeline = JSON.parse(fs.readFileSync(TL_PATH, 'utf8'));
  const totalFrames = timeline.meta.totalFrames;
  const workers = 2;
  const chunkSize = Math.ceil(totalFrames / workers);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chess-v7-'));

  console.log(`Rendering V7 Combo B 2D Viral: ${totalFrames} frames (${timeline.meta.duration}s @ ${timeline.meta.fps}fps) across ${workers} workers...`);
  const t0 = Date.now();

  const browser = await chromium.launch({
    executablePath: '/usr/bin/google-chrome',
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--allow-file-access-from-files', '--force-color-profile=srgb'],
  });

  const chunkPaths = [];
  const tasks = [];
  for (let w = 0; w < workers; w++) {
    const s = w * chunkSize;
    const e = Math.min(totalFrames, s + chunkSize);
    if (s >= e) break;
    const cp = path.join(tmpDir, `chunk_${w}.mp4`);
    chunkPaths.push(cp);
    tasks.push(renderChunk(browser, timeline, s, e, cp, w));
  }

  await Promise.all(tasks);
  await browser.close();

  const listFile = path.join(tmpDir, 'concat.txt');
  fs.writeFileSync(listFile, chunkPaths.map((p) => `file '${p}'`).join('\n'));
  execFileSync('ffmpeg', [
    '-y', '-v', 'error',
    '-f', 'concat', '-safe', '0', '-i', listFile,
    '-i', AUDIO_PATH,
    '-c:v', 'copy',
    '-c:a', 'aac', '-b:a', '192k', '-ar', '48000',
    '-shortest',
    '-movflags', '+faststart',
    OUT_MP4,
  ], { stdio: 'inherit' });

  fs.rmSync(tmpDir, { recursive: true, force: true });
  const sizeMB = (fs.statSync(OUT_MP4).size / (1024 * 1024)).toFixed(2);
  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`V7 Render COMPLETE -> ${OUT_MP4} (${sizeMB} MB) in ${elapsed}s`);
}

main().catch((err) => { console.error(err); process.exit(1); });
