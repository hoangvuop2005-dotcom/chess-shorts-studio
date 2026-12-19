#!/usr/bin/env node
/**
 * render_doc.mjs — Resumable parallel Chromium CDP -> FFmpeg H.264 renderer for 16:9 Long-Form Docs.
 * Usage: node longform/render_doc.mjs <timeline.json> <out.mp4> <master_audio.wav> [--workers N] [--burn-subs] [--keep-chunks]
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { startStaticServer, launchStudioBrowser } from '../studio/engine/browser_launch.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

const args = process.argv.slice(2);
const pos = [];
let workers = Math.max(1, Math.min(2, os.cpus().length));
let burnSubs = false;
let keepChunks = false;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--workers' && args[i + 1]) {
    workers = Math.max(1, parseInt(args[++i], 10) || 1);
  } else if (args[i] === '--burn-subs') {
    burnSubs = true;
  } else if (args[i] === '--keep-chunks') {
    keepChunks = true;
  } else {
    pos.push(args[i]);
  }
}

const [tlArg, outArg, audioArg] = pos;
if (!tlArg || !outArg || !audioArg) {
  console.error('Usage: node longform/render_doc.mjs <timeline.json> <out.mp4> <master_audio.wav> [--workers N] [--burn-subs] [--keep-chunks]');
  process.exit(1);
}

const tlPath = path.resolve(tlArg);
const epDir = path.dirname(tlPath);
const outMp4 = path.resolve(outArg);
const audioWav = path.resolve(audioArg);
const tlRaw = fs.readFileSync(tlPath, 'utf8');
const tl = JSON.parse(tlRaw);
const fps = tl.meta.fps || 30;
const w = tl.meta.width || 1920;
const h = tl.meta.height || 1080;
const totalFrames = tl.meta.totalFrames || Math.ceil(tl.meta.duration * fps);
const engine = tl.meta?.engine || tl.engine || 'slides_v1';
const templatePath = engine === 'world_v2'
  ? '/longform/templates/doc_world_16x9.html'
  : '/longform/templates/doc_stage_16x9.html';
const CHUNK_FRAMES = 600;

const sig = crypto
  .createHash('sha256')
  .update(tlRaw)
  .update(`|${w}x${h}@${fps}`)
  .digest('hex')
  .slice(0, 10);

const chunksRoot = path.join(epDir, '.render_chunks');
const chunkDir = path.join(chunksRoot, sig);
fs.mkdirSync(chunkDir, { recursive: true });

const chunks = [];
for (let startF = 0, idx = 0; startF < totalFrames; startF += CHUNK_FRAMES, idx++) {
  const endF = Math.min(totalFrames, startF + CHUNK_FRAMES);
  const name = `chunk_${String(idx).padStart(4, '0')}.mp4`;
  chunks.push({
    idx,
    startF,
    endF,
    name,
    finalPath: path.join(chunkDir, name),
    tmpPath: path.join(chunkDir, `chunk_${String(idx).padStart(4, '0')}.tmp.mp4`),
  });
}

workers = Math.min(workers, Math.max(1, chunks.length));

const activeBrowsers = new Set();
let server;
let shuttingDown = false;

function removeTmpFiles() {
  try {
    if (!fs.existsSync(chunkDir)) return;
    for (const f of fs.readdirSync(chunkDir)) {
      if (f.endsWith('.tmp.mp4')) {
        try { fs.rmSync(path.join(chunkDir, f), { force: true }); } catch {}
      }
    }
  } catch {}
}

const cleanup = async ({ removeTmps = true } = {}) => {
  for (const b of activeBrowsers) {
    try { await b.close(); } catch {}
  }
  activeBrowsers.clear();
  if (server) {
    try { server.close(); } catch {}
    server = undefined;
  }
  if (removeTmps) removeTmpFiles();
};

process.on('SIGINT', async () => {
  shuttingDown = true;
  await cleanup({ removeTmps: true });
  process.exit(130);
});
process.on('SIGTERM', async () => {
  shuttingDown = true;
  await cleanup({ removeTmps: true });
  process.exit(143);
});

function isChunkDone(chunk) {
  try {
    const st = fs.statSync(chunk.finalPath);
    return st.isFile() && st.size > 4096;
  } catch {
    return false;
  }
}

async function runWorker(workerIdx, baseUrl, pendingQueue) {
  const browser = await launchStudioBrowser();
  activeBrowsers.add(browser);
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const cdp = await page.context().newCDPSession(page);
  try {
    await page.goto(`${baseUrl}${templatePath}`, { waitUntil: 'networkidle' });
    await page.evaluate((data) => window.__initDoc(data), tl);

    while (!shuttingDown && pendingQueue.length > 0) {
      const ch = pendingQueue.shift();
      if (!ch) break;
      if (isChunkDone(ch)) {
        console.log(`[render] Cached chunk ${String(ch.idx).padStart(4, '0')}`);
        continue;
      }

      const ct0 = Date.now();
      const ff = spawn('ffmpeg', [
        '-y', '-v', 'error',
        '-f', 'image2pipe', '-vcodec', 'mjpeg', '-framerate', String(fps), '-i', '-',
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21',
        '-pix_fmt', 'yuv420p', '-r', String(fps), '-movflags', '+faststart',
        ch.tmpPath,
      ], { stdio: ['pipe', 'inherit', 'inherit'] });

      const frameCount = ch.endF - ch.startF;
      let ffOk = false;
      try {
        for (let f = ch.startF; f < ch.endF; f++) {
          if (shuttingDown) throw new Error('Render interrupted');
          await page.evaluate((fi) => window.__seekTo(fi), f);
          const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 90 });
          const buf = Buffer.from(data, 'base64');
          if (!ff.stdin.write(buf)) {
            await new Promise((res) => ff.stdin.once('drain', res));
          }
        }
        ff.stdin.end();
        await new Promise((res, rej) => {
          ff.on('exit', (code) => (code === 0 ? res() : rej(new Error(`ffmpeg chunk ${ch.idx} exited ${code}`))));
        });
        ffOk = true;
      } finally {
        if (!ffOk) {
          try { ff.stdin.destroy(); } catch {}
          try { ff.kill('SIGTERM'); } catch {}
          try { fs.rmSync(ch.tmpPath, { force: true }); } catch {}
        }
      }

      fs.renameSync(ch.tmpPath, ch.finalPath);
      const dt = ((Date.now() - ct0) / 1000).toFixed(1);
      const cfps = (frameCount / Math.max(0.001, (Date.now() - ct0) / 1000)).toFixed(2);
      console.log(`[render w${workerIdx}] Done chunk ${String(ch.idx).padStart(4, '0')}/${String(chunks.length - 1).padStart(4, '0')} (${ch.startF}..${ch.endF - 1}, ${frameCount}f) in ${dt}s (${cfps} fps)`);
    }
  } finally {
    activeBrowsers.delete(browser);
    await browser.close().catch(() => {});
  }
}

try {
  const t0 = Date.now();
  removeTmpFiles();

  const pending = [];
  let cachedCount = 0;
  for (const ch of chunks) {
    if (isChunkDone(ch)) {
      console.log(`[render] Cached chunk ${String(ch.idx).padStart(4, '0')}`);
      cachedCount++;
    } else {
      pending.push(ch);
    }
  }

  console.log(`[render_doc] ${totalFrames} frames (${tl.meta.duration.toFixed(2)}s) | ${w}x${h} @ ${fps}fps | sig=${sig} | chunks=${chunks.length} (cached=${cachedCount}, pending=${pending.length}) | workers=${workers}`);

  if (pending.length > 0) {
    const srv = await startStaticServer(REPO_ROOT);
    server = srv.server;
    const activeW = Math.min(workers, pending.length);
    const workerJobs = [];
    for (let i = 0; i < activeW; i++) {
      workerJobs.push(runWorker(i, srv.baseUrl, pending));
    }
    await Promise.all(workerJobs);
    server.close();
    server = undefined;
  }

  const listPath = path.join(chunkDir, 'concat.txt');
  const escapeConcatPath = (p) => p.replace(/'/g, "'\\''");
  fs.writeFileSync(
    listPath,
    chunks.map((c) => `file '${escapeConcatPath(path.resolve(c.finalPath))}'`).join('\n') + '\n'
  );
  fs.mkdirSync(path.dirname(outMp4), { recursive: true });

  const ffArgs = [
    '-y', '-v', 'error',
    '-f', 'concat', '-safe', '0', '-i', listPath,
    '-i', audioWav,
    '-shortest',
  ];
  const assPath = path.join(epDir, 'subs', 'captions.ass');
  if (burnSubs && fs.existsSync(assPath)) {
    const esc = assPath.replace(/:/g, '\\:').replace(/'/g, "\\'");
    ffArgs.push('-vf', `ass=${esc}`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p');
  } else {
    ffArgs.push('-c:v', 'copy');
  }
  ffArgs.push('-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2', '-movflags', '+faststart', outMp4);
  execFileSync('ffmpeg', ffArgs, { stdio: 'inherit' });

  const outStat = fs.statSync(outMp4);
  if (!outStat.isFile() || outStat.size <= 0) {
    throw new Error(`Output MP4 is missing or empty: ${outMp4}`);
  }

  if (!keepChunks) {
    fs.rmSync(chunksRoot, { recursive: true, force: true });
  }

  const elapsed = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`[render_doc] Done in ${elapsed}s -> ${outMp4} (${(outStat.size / (1024 * 1024)).toFixed(2)} MB)`);
} finally {
  await cleanup({ removeTmps: true });
}
