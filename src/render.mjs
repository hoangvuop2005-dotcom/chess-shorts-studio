#!/usr/bin/env node
/**
 * Stage 3: Parallel Headless Chrome Seek-and-Capture -> FFmpeg H.264/AAC MP4
 * Splits totalFrames across N parallel browser pages, captures deterministic
 * JPEG frames via CDP Page.captureScreenshot, pipes each chunk directly into
 * FFmpeg, concatenates lossless chunks, and muxes with mastered 48kHz audio.
 */
import fs from 'fs';
import path from 'path';
import os from 'os';
import { spawn, execFileSync } from 'child_process';
import { chromium } from 'playwright-core';
import { buildTimeline } from './build_timeline.mjs';

const CHROME_PATH = '/usr/bin/google-chrome';

async function renderChunk(browser, templateUrl, timeline, startFrame, endFrame, chunkOutPath, workerId) {
  const context = await browser.newContext({
    viewport: { width: timeline.meta.width, height: timeline.meta.height },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  await page.goto(templateUrl, { waitUntil: 'load' });
  await page.evaluate((tl) => window.__initTimeline(tl), timeline);
  // Ensure fonts & images are fully decoded
  await page.evaluate(() => document.fonts.ready);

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
    '-crf', '23',
    '-maxrate', '1900k',
    '-bufsize', '3800k',
    '-pix_fmt', 'yuv420p',
    chunkOutPath,
  ], { stdio: ['pipe', 'inherit', 'inherit'] });

  const ffDone = new Promise((resolve, reject) => {
    ff.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`FFmpeg worker ${workerId} exited ${code}`))));
    ff.on('error', reject);
  });

  const total = endFrame - startFrame;
  for (let f = startFrame; f < endFrame; f++) {
    await page.evaluate((frameIdx) => window.__seekTo(frameIdx), f);
    const { data } = await client.send('Page.captureScreenshot', {
      format: 'jpeg',
      quality: 90,
      fromSurface: true,
    });
    const buf = Buffer.from(data, 'base64');
    if (!ff.stdin.write(buf)) {
      await new Promise((r) => ff.stdin.once('drain', r));
    }
    const done = f - startFrame + 1;
    if (done % 150 === 0 || done === total) {
      console.log(`[worker ${workerId}] ${done}/${total} frames (${Math.round((done / total) * 100)}%)`);
    }
  }

  ff.stdin.end();
  await ffDone;
  await context.close();
}

export async function renderVideo(specPath, audioWavPath, outputMp4Path, rootDir, templateFile = 'template.html') {
  const timeline = buildTimeline(specPath, rootDir);
  const templateUrl = 'file://' + path.resolve(rootDir, 'src', templateFile);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chess-render-'));
  const totalFrames = timeline.meta.totalFrames;
  const workers = Math.min(4, Math.max(2, os.cpus().length));
  const chunkSize = Math.ceil(totalFrames / workers);

  console.log(`Rendering ${totalFrames} frames (${timeline.meta.width}x${timeline.meta.height} @ ${timeline.meta.fps}fps) across ${workers} headless Chrome workers...`);
  const t0 = Date.now();

  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu-sandbox',
      '--allow-file-access-from-files',
      '--force-color-profile=srgb',
    ],
  });

  const chunkPaths = [];
  const tasks = [];
  for (let w = 0; w < workers; w++) {
    const s = w * chunkSize;
    const e = Math.min(totalFrames, s + chunkSize);
    if (s >= e) break;
    const cp = path.join(tmpDir, `chunk_${w}.mp4`);
    chunkPaths.push(cp);
    tasks.push(renderChunk(browser, templateUrl, timeline, s, e, cp, w));
  }

  await Promise.all(tasks);
  await browser.close();

  // Concatenate chunks and mux with mastered audio
  const listFile = path.join(tmpDir, 'concat.txt');
  fs.writeFileSync(listFile, chunkPaths.map((p) => `file '${p}'`).join('\n'));

  execFileSync('ffmpeg', [
    '-y', '-v', 'error',
    '-f', 'concat', '-safe', '0', '-i', listFile,
    '-i', audioWavPath,
    '-c:v', 'copy',
    '-c:a', 'aac', '-b:a', '192k', '-ar', '48000',
    '-shortest',
    '-movflags', '+faststart',
    outputMp4Path,
  ], { stdio: 'inherit' });

  fs.rmSync(tmpDir, { recursive: true, force: true });
  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`Render complete -> ${outputMp4Path} in ${elapsed}s`);
}

if (process.argv[1] && process.argv[1].endsWith('render.mjs')) {
  const rootDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
  const specPath = process.argv[2] || path.join(rootDir, 'specs/game7_uz.json');
  const audioPath = process.argv[3] || path.join(rootDir, 'out/audio_master.wav');
  const outMp4 = process.argv[4] || path.join(rootDir, 'out/final.mp4');
  renderVideo(specPath, audioPath, outMp4, rootDir).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
