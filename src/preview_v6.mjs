#!/usr/bin/env node
/**
 * preview_v6.mjs — Fast 8-frame WebGL 3D Lookdev Inspector (pro-3d-animator Rule #9).
 * Starts an in-process local static server so ES modules + Three.js TextureLoader load cleanly,
 * renders 8 key scenes, and tiles them into out/v6_lookdev_sheet.jpg for immediate visual QA.
 */
import fs from 'fs';
import path from 'path';
import http from 'http';
import { execFileSync } from 'child_process';
import { chromium } from 'playwright-core';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const TL_PATH = path.join(ROOT, 'out/v6_timeline.json');
const OUT_DIR = path.join(ROOT, 'out/v6_lookdev');
fs.mkdirSync(OUT_DIR, { recursive: true });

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

async function main() {
  const { server, port } = await startStaticServer();
  const baseUrl = `http://127.0.0.1:${port}`;
  const rawTl = JSON.parse(fs.readFileSync(TL_PATH, 'utf8'));
  const tl = rewriteUris(rawTl, baseUrl);

  const browser = await chromium.launch({
    executablePath: '/usr/bin/google-chrome',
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

  const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
  page.on('pageerror', (e) => console.error('[PAGEERROR]', e));
  page.on('console', (m) => { if (m.type() === 'error') console.error('[CONSOLE]', m.text()); });

  await page.goto(`${baseUrl}/src/template_v6.html`, { waitUntil: 'load' });
  await page.evaluate((t) => window.__initTimeline(t), tl);

  const times = [1.40, 6.85, 15.65, 24.22, 29.62, 30.02, 32.86, 46.20];
  const files = [];
  for (let i = 0; i < times.length; i++) {
    const fIdx = Math.round(times[i] * tl.meta.fps);
    await page.evaluate((idx) => window.__seekTo(idx), fIdx);
    const outF = path.join(OUT_DIR, `shot_${i + 1}.jpg`);
    await page.screenshot({ path: outF, type: 'jpeg', quality: 90 });
    files.push(outF);
    console.log(`Captured shot_${i + 1} @ t=${times[i]}s (frame ${fIdx})`);
  }

  await browser.close();
  server.close();

  // Tile 4x2 contact sheet via ffmpeg
  const sheetPath = path.join(ROOT, 'out/v6_lookdev_sheet.jpg');
  execFileSync('ffmpeg', [
    '-y', '-v', 'error',
    '-i', path.join(OUT_DIR, 'shot_%d.jpg'),
    '-vf', 'scale=360:640,tile=4x2',
    '-q:v', '3',
    sheetPath,
  ], { stdio: 'inherit' });
  console.log(`Saved V6 8-frame WebGL Lookdev Sheet -> ${sheetPath}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
