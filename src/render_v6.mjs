#!/usr/bin/env node
/**
 * render_v6.mjs — Chunked Resumable Parallel WebGL 3D Chrome Renderer for V6.
 * Usage:
 *   node src/render_v6.mjs --start 0 --end 480 --out out/v6_chunks/part1.mp4
 *   node src/render_v6.mjs --stitch
 */
import fs from 'fs';
import path from 'path';
import os from 'os';
import http from 'http';
import { spawn, execFileSync } from 'child_process';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const TL_PATH = path.join(ROOT, 'out/v6_timeline.json');
const AUDIO_PATH = path.join(ROOT, 'out/v6_audio_master.wav');
const CHUNK_DIR = path.join(ROOT, 'out/v6_chunks');
const OUT_MP4 = path.join(ROOT, 'out/game13_v6_real3d_25d_prestige.mp4');
const CHROME_PATH = '/usr/bin/google-chrome';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

function startStaticServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const cleanUrl = decodeURIComponent((req.url || '/').split('?')[0]);
      const fullPath = path.join(ROOT, cleanUrl);
      if (!fullPath.startsWith(ROOT) || !fs.existsSync(fullPath) || fs.statSync(fullPath).isDirectory()) {
        res.writeHead(404); res.end('Not found'); return;
      }
      const ext = path.extname(fullPath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(fullPath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

function rewriteUris(obj, baseUrl) {
  const prefix = 'file://' + ROOT;
  const walk = (v) => {
    if (typeof v === 'string' && v.startsWith(prefix)) return baseUrl + v.slice(prefix.length);
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === 'object') {
      const out = {};
      for (const [k, val] of Object.entries(v)) out[k] = walk(val);
      return out;
    }
    return v;
  };
  return walk(obj);
}

async function renderChunk(baseUrl, timeline, startFrame, endFrame, chunkOutPath, workerId) {
  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--enable-webgl',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
    ],
  });
  const context = await browser.newContext({
    viewport: { width: timeline.meta.width, height: timeline.meta.height },
    deviceScaleFactor: 1,
  });
  const page = await context.newPage();
  page.on('pageerror', (err) => console.error(`[worker ${workerId} pageerror]`, err));
  await page.goto(`${baseUrl}/src/template_v6.html`, { waitUntil: 'load' });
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
  const tStart = Date.now();
  for (let f = startFrame; f < endFrame; f++) {
    await page.evaluate((idx) => window.__seekTo(idx), f);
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
    if (done % 40 === 0 || done === total) {
      const fps = (done / ((Date.now() - tStart) / 1000)).toFixed(2);
      console.log(`[worker ${workerId}] ${done}/${total} frames (${Math.round((done / total) * 100)}%) @ ${fps} fps`);
    }
  }

  ff.stdin.end();
  await ffDone;
  await browser.close();
}

function getArg(flag, fallback = null) {
  const idx = process.argv.indexOf(flag);
  return idx >= 0 && process.argv[idx + 1] ? process.argv[idx + 1] : fallback;
}

async function main() {
  fs.mkdirSync(CHUNK_DIR, { recursive: true });

  if (process.argv.includes('--stitch')) {
    const parts = [
      path.join(CHUNK_DIR, 'part1.mp4'),
      path.join(CHUNK_DIR, 'part2.mp4'),
      path.join(CHUNK_DIR, 'part3.mp4'),
    ];
    for (const p of parts) {
      if (!fs.existsSync(p)) throw new Error(`Missing chunk: ${p}`);
    }
    const listFile = path.join(CHUNK_DIR, 'final_concat.txt');
    fs.writeFileSync(listFile, parts.map((p) => `file '${p}'`).join('\n'));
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
    const sizeMB = (fs.statSync(OUT_MP4).size / (1024 * 1024)).toFixed(2);
    console.log(`V6 STITCH COMPLETE -> ${OUT_MP4} (${sizeMB} MB)`);
    return;
  }

  const rawTl = JSON.parse(fs.readFileSync(TL_PATH, 'utf8'));
  const startF = parseInt(getArg('--start', '0'), 10);
  const endF = parseInt(getArg('--end', String(rawTl.meta.totalFrames)), 10);
  const outPart = path.resolve(ROOT, getArg('--out', 'out/v6_chunks/part.mp4'));

  const { server, port } = await startStaticServer();
  const baseUrl = `http://127.0.0.1:${port}`;
  const timeline = rewriteUris(rawTl, baseUrl);

  const workers = 2;
  const range = endF - startF;
  const subSize = Math.ceil(range / workers);
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chess-v6-part-'));

  console.log(`Rendering V6 range [${startF}..${endF}) (${range} frames) across ${workers} workers -> ${path.basename(outPart)}`);
  const t0 = Date.now();

  const subPaths = [];
  const tasks = [];
  for (let w = 0; w < workers; w++) {
    const s = startF + w * subSize;
    const e = Math.min(endF, s + subSize);
    if (s >= e) break;
    const cp = path.join(tmpDir, `sub_${w}.mp4`);
    subPaths.push(cp);
    tasks.push(renderChunk(baseUrl, timeline, s, e, cp, w));
  }

  await Promise.all(tasks);
  server.close();

  const listFile = path.join(tmpDir, 'concat.txt');
  fs.writeFileSync(listFile, subPaths.map((p) => `file '${p}'`).join('\n'));
  execFileSync('ffmpeg', [
    '-y', '-v', 'error',
    '-f', 'concat', '-safe', '0', '-i', listFile,
    '-c:v', 'copy',
    outPart,
  ], { stdio: 'inherit' });
  fs.rmSync(tmpDir, { recursive: true, force: true });

  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`Part COMPLETE -> ${outPart} in ${elapsed}s`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
