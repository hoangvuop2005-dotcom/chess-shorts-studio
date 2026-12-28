#!/usr/bin/env node
/**
 * Universal Parallel Frame-Exact Renderer for Chess Edit Studio.
 * Uses N headless Chrome SwiftShader WebGL2 workers over ephemeral localhost HTTP,
 * captures frame-exact JPEGs via CDP Page.captureScreenshot piped directly into
 * FFmpeg, concats chunks cleanly, and muxes AAC 192k WAV audio (<20MB H.264 MP4).
 *
 * Usage: node studio/render_edit.mjs <edit_script.json> <out.mp4> [audio.wav]
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startStaticServer, launchStudioBrowser } from './engine/browser_launch.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

async function renderRangeChunk(workerId, browsers, baseUrl, script, startIdx, endIdx, fps, chunkOutPath, width, height) {
  const browser = await launchStudioBrowser();
  browsers.add(browser);
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  try {
    const page = await context.newPage();
    page.on('pageerror', (err) => console.error(`[worker ${workerId} pageerror]`, err));
    const templateFile = script.meta?.template || 'unified_chess_edit.html';
    await page.goto(`${baseUrl}/studio/templates/${templateFile}`, { waitUntil: 'networkidle' });
    await page.evaluate(async (s) => await window.__initEdit(s), script);

    const client = await context.newCDPSession(page);
    const ff = spawn('ffmpeg', [
      '-y', '-v', 'error',
      '-f', 'image2pipe',
      '-vcodec', 'mjpeg',
      '-framerate', String(fps),
      '-i', 'pipe:0',
      '-c:v', 'libx264',
      '-preset', 'ultrafast',
      '-crf', '14',
      '-pix_fmt', 'yuv420p',
      chunkOutPath,
    ], { stdio: ['pipe', 'inherit', 'inherit'] });

    const ffDone = new Promise((resolve, reject) => {
      ff.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`FFmpeg worker ${workerId} exited ${code}`))));
      ff.on('error', reject);
    });

    const total = endIdx - startIdx;
    for (let f = startIdx; f < endIdx; f++) {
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
      const done = f - startIdx + 1;
      if (done % 90 === 0 || done === total) {
        console.log(`  [worker ${workerId}] ${done}/${total} frames (${Math.round((done / total) * 100)}%)`);
      }
    }

    ff.stdin.end();
    await ffDone;
  } finally {
    try { await context.close(); } catch {}
    browsers.delete(browser);
    try { await browser.close(); } catch {}
  }
}

async function main() {
  let workersOverride = null;
  const pos = [];
  for (let i = 2; i < process.argv.length; i++) {
    const a = process.argv[i];
    if (a === '--workers' && process.argv[i + 1]) {
      workersOverride = Math.max(1, parseInt(process.argv[++i], 10));
    } else if (a.startsWith('--workers=')) {
      workersOverride = Math.max(1, parseInt(a.split('=')[1], 10));
    } else {
      pos.push(a);
    }
  }
  const scriptArg = pos[0];
  const outArg = pos[1];
  const audioArg = pos[2] || null;
  if (!scriptArg || !outArg) {
    console.error('Usage: node studio/render_edit.mjs [--workers N] <edit_script.json> <out.mp4> [audio.wav]');
    process.exit(1);
  }

  const scriptPath = path.isAbsolute(scriptArg) ? scriptArg : path.join(REPO_ROOT, scriptArg);
  const outPath = path.isAbsolute(outArg) ? outArg : path.join(REPO_ROOT, outArg);
  const audioPath = audioArg ? (path.isAbsolute(audioArg) ? audioArg : path.join(REPO_ROOT, audioArg)) : null;
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const script = JSON.parse(fs.readFileSync(scriptPath, 'utf8'));
  const fps = script.meta?.fps || 30;
  const duration = script.meta?.duration || 24;
  const totalFrames = Math.max(1, Math.round(duration * fps));
  const width = script.meta?.width || 1080;
  const height = script.meta?.height || 1920;
  const defaultWorkers = totalFrames >= 120
    ? Math.min(4, os.cpus().length || 2)
    : (totalFrames >= 60 ? 2 : 1);
  const workers = Math.max(1, Math.min(totalFrames, workersOverride || defaultWorkers));

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chess-edit-render-'));
  const { server, baseUrl } = await startStaticServer(REPO_ROOT);
  const browsers = new Set();

  let cleaned = false;
  const cleanup = async () => {
    if (cleaned) return;
    cleaned = true;
    await Promise.allSettled([...browsers].map((b) => b.close()));
    try { server.close(); } catch {}
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  };
  const onSignal = async (sig) => {
    await cleanup();
    process.exit(sig === 'SIGINT' ? 130 : 143);
  };
  process.on('SIGINT', onSignal);
  process.on('SIGTERM', onSignal);

  console.log(`[render_edit] Rendering ${totalFrames} frames (${duration}s @ ${fps}fps, ${workers} isolated browser workers)...`);
  const t0 = Date.now();
  try {
    const chunkSize = Math.ceil(totalFrames / workers);
    const chunkPaths = [];
    const jobs = [];
    for (let w = 0; w < workers; w++) {
      const s = w * chunkSize;
      const e = Math.min(totalFrames, (w + 1) * chunkSize);
      if (s < e) {
        const chunkOut = path.join(tmpDir, `chunk_${w}.mp4`);
        chunkPaths.push(chunkOut);
        jobs.push(renderRangeChunk(w, browsers, baseUrl, script, s, e, fps, chunkOut, width, height));
      }
    }
    await Promise.all(jobs);

    const concatList = path.join(tmpDir, 'chunks.txt');
    fs.writeFileSync(concatList, chunkPaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n'));

    const targetMaxK = Math.min(3500, Math.max(1400, Math.floor(((17.2 * 8192) / Math.max(10, duration)) - 220)));
    const ffArgs = ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', concatList];
    if (audioPath && fs.existsSync(audioPath)) {
      ffArgs.push('-i', audioPath, '-map', '0:v:0', '-map', '1:a:0');
    } else {
      ffArgs.push('-map', '0:v:0');
    }
    ffArgs.push(
      '-c:v', 'libx264',
      '-profile:v', 'main',
      '-level:v', '4.0',
      '-preset', 'fast',
      '-crf', '19',
      '-maxrate', `${targetMaxK}k`,
      '-bufsize', `${targetMaxK * 2}k`,
      '-pix_fmt', 'yuv420p',
      '-g', String(fps * 2),
      '-keyint_min', String(fps * 2),
      '-sc_threshold', '0',
      '-bf', '0',
      '-colorspace', 'bt709',
      '-color_primaries', 'bt709',
      '-color_trc', 'bt709',
      '-color_range', 'tv',
    );
    if (audioPath && fs.existsSync(audioPath)) {
      ffArgs.push('-c:a', 'aac', '-profile:a', 'aac_low', '-b:a', '192k', '-ar', '48000', '-ac', '2', '-af', 'aresample=async=1:first_pts=0', '-shortest');
    } else {
      ffArgs.push('-an');
    }
    ffArgs.push('-fflags', '+genpts', '-movflags', '+faststart', '-brand', 'mp42', '-map_metadata', '-1', '-map_chapters', '-1', outPath);

    execFileSync('ffmpeg', ffArgs, { stdio: 'inherit' });
    const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
    const sizeMb = (fs.statSync(outPath).size / (1024 * 1024)).toFixed(2);
    console.log(`[render_edit] Complete in ${elapsed}s -> ${outPath} (${sizeMb} MB)`);
  } finally {
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
    await cleanup();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
