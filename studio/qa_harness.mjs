#!/usr/bin/env node
/**
 * studio/qa_harness.mjs
 * Stateful Video Verification Harness & Watch-Fix-Loop Enforcer.
 *
 * Subcommands:
 *   node studio/qa_harness.mjs audit <video.mp4> <script.json> [--ledger <path>] [--allow-src-edit]
 *     -> Exit 2  : AUTO_FAILED (automated audio/visual/hygiene gate failed)
 *     -> Exit 10 : PENDING_DIRECT_WATCH (auto checks passed; direct MP4 view_file watch required)
 *
 *   node studio/qa_harness.mjs record-watch <ledger.json> --verdict-file <verdict.json>
 *     -> Exit 0  : PASSED_VERIFIED
 *     -> Exit 3  : NEEDS_FIX_LOOP
 *     -> Exit 1  : Invalid verdict schema or stale SHA-256
 *
 *   node studio/qa_harness.mjs status <ledger.json>
 *     -> Exit 0  : PASSED_VERIFIED and disk MP4 SHA-256 still matches
 *     -> Exit 1  : Not verified or disk MP4 modified since watch
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

const MANDATORY_RUBRIC_KEYS = [
  'audio_music_cohesion',
  'beat_sync_and_drops',
  'photo_cutaways_full_bleed',
  'transitions_and_motion',
  'arrows_and_move_readability',
  'hud_cleanliness_and_safe_zone',
  'chess_data_and_san_accuracy',
  'hook_pacing_and_replay_appeal',
];

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.allocUnsafe(1024 * 1024);
    let bytesRead;
    while ((bytesRead = fs.readSync(fd, buf, 0, buf.length, null)) > 0) {
      hash.update(buf.subarray(0, bytesRead));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex');
}

function resolveArgPath(p) {
  return path.isAbsolute(p) ? p : path.resolve(process.cwd(), p);
}

function defaultLedgerPath(videoPath) {
  const base = path.basename(videoPath, path.extname(videoPath));
  return path.join(REPO_ROOT, 'out', `${base}.qa_ledger.json`);
}

function generateSupplementarySheets(videoPath, script, baseOutPrefix) {
  const dur = Number(script?.meta?.duration || 58);
  const count1fps = Math.max(1, Math.floor(dur));
  const cols = Math.min(10, Math.max(4, Math.ceil(Math.sqrt(count1fps * (16 / 9) * 0.65))));
  const rows = Math.ceil(count1fps / cols);
  const sheet1fps = `${baseOutPrefix}_qa_1fps.jpg`;

  execFileSync('ffmpeg', [
    '-y', '-v', 'error',
    '-i', videoPath,
    '-vf', `select='eq(mod(n\\,30)\\,0)',scale=270:480,tile=${cols}x${rows}`,
    '-frames:v', '1',
    '-vsync', 'vfr',
    '-q:v', '2',
    sheet1fps,
  ], { stdio: 'inherit' });

  let sheetDrop6fps = null;
  const mainDrop = script?.qaAnchors?.mainDropSec;
  if (typeof mainDrop === 'number' && Number.isFinite(mainDrop)) {
    sheetDrop6fps = `${baseOutPrefix}_qa_drop_6fps.jpg`;
    const ss = Math.max(0, mainDrop - 1.5);
    execFileSync('ffmpeg', [
      '-y', '-v', 'error',
      '-ss', ss.toFixed(3),
      '-t', '3.0',
      '-i', videoPath,
      '-vf', 'fps=6,scale=216:384,tile=6x3',
      '-frames:v', '1',
      '-q:v', '2',
      sheetDrop6fps,
    ], { stdio: 'inherit' });
  }

  return { sheet1fps, sheetDrop6fps };
}

function cmdAudit(args) {
  const pos = [];
  let ledgerArg = null;
  let allowSrcEdit = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--ledger' && i + 1 < args.length) {
      ledgerArg = args[++i];
    } else if (args[i] === '--allow-src-edit') {
      allowSrcEdit = true;
    } else {
      pos.push(args[i]);
    }
  }
  if (pos.length < 2) {
    console.error('Usage: node studio/qa_harness.mjs audit <video.mp4> <script.json> [--ledger <path>] [--allow-src-edit]');
    process.exit(1);
  }
  const videoPath = resolveArgPath(pos[0]);
  const scriptPath = resolveArgPath(pos[1]);
  if (!fs.existsSync(videoPath)) {
    console.error(`[qa_harness] Missing video: ${videoPath}`);
    process.exit(1);
  }
  if (!fs.existsSync(scriptPath)) {
    console.error(`[qa_harness] Missing script: ${scriptPath}`);
    process.exit(1);
  }

  const ledgerPath = ledgerArg ? resolveArgPath(ledgerArg) : defaultLedgerPath(videoPath);
  fs.mkdirSync(path.dirname(ledgerPath), { recursive: true });
  const script = JSON.parse(fs.readFileSync(scriptPath, 'utf8'));
  const videoSha256 = sha256File(videoPath);

  const tmpReport = path.join(os.tmpdir(), `qa_report_${Date.now()}.json`);
  console.log(`[qa_harness] Auditing ${videoPath} (sha256=${videoSha256.slice(0, 12)}...)`);
  const pyArgs = [path.join(__dirname, 'qa_audio_visual.py'), videoPath, scriptPath, tmpReport];
  if (allowSrcEdit) pyArgs.push('--allow-src-edit');
  const pyRes = spawnSync('python3', pyArgs, { stdio: 'inherit' });

  if (!fs.existsSync(tmpReport)) {
    console.error(`[qa_harness] qa_audio_visual.py did not produce report (exit=${pyRes.status})`);
    process.exit(1);
  }
  const autoReport = JSON.parse(fs.readFileSync(tmpReport, 'utf8'));
  fs.rmSync(tmpReport, { force: true });

  const baseName = path.basename(videoPath, path.extname(videoPath));
  const sheetPrefix = path.join(REPO_ROOT, 'out', baseName);
  const sheets = generateSupplementarySheets(videoPath, script, sheetPrefix);

  let ledger = {
    videoPath,
    scriptPath,
    status: 'INIT',
    currentIteration: 0,
    iterations: [],
  };
  if (fs.existsSync(ledgerPath)) {
    try {
      ledger = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
    } catch {
      // overwrite malformed ledger
    }
  }
  const nextIter = (ledger.iterations?.length || 0) + 1;
  const autoPassed = Boolean(autoReport.autoPassed) && pyRes.status === 0;
  const status = autoPassed ? 'PENDING_DIRECT_WATCH' : 'AUTO_FAILED';

  const iterEntry = {
    iteration: nextIter,
    videoPath,
    scriptPath,
    videoSha256,
    auditedAt: new Date().toISOString(),
    sheets,
    autoReport,
    autoPassed,
    status,
    watchVerdict: null,
  };

  ledger.videoPath = videoPath;
  ledger.scriptPath = scriptPath;
  ledger.currentIteration = nextIter;
  ledger.status = status;
  ledger.iterations = [...(ledger.iterations || []), iterEntry];
  fs.writeFileSync(ledgerPath, JSON.stringify(ledger, null, 2));

  console.log(`[qa_harness] Ledger saved -> ${ledgerPath} (iteration ${nextIter}, status=${status})`);
  console.log(`[qa_harness] Sheets: ${sheets.sheet1fps}${sheets.sheetDrop6fps ? `, ${sheets.sheetDrop6fps}` : ''}`);

  if (!autoPassed) {
    console.error('[qa_harness] AUTO_FAILED: Fix automated checks above, re-render, and re-run audit.');
    process.exit(2);
  }

  console.log('');
  console.log('=== PENDING_DIRECT_WATCH (Mandatory Action Required) ===');
  console.log(`1. Call view_file DIRECTLY on ${videoPath} (alone in its turn so video + audio load properly).`);
  console.log('2. Watch & listen honestly end-to-end, then write a JSON verdict file matching:');
  console.log(JSON.stringify({
    videoSha256,
    watchedDirectlyViaViewFile: true,
    timelineObservations: [
      { range: '0.0s-3.0s', visualNotes: '...', audioNotes: '...' },
      '... (>= 6 chronological entries covering start <=3s through end >= duration-4s)',
    ],
    rubric: Object.fromEntries(MANDATORY_RUBRIC_KEYS.map((k) => [k, { pass: true, notes: '...' }])),
    defects: [
      { timestamp: '...', severity: 'blocker|major|minor', category: '...', description: '...', fixPlan: '...' },
    ],
  }, null, 2));
  console.log(`3. Run: node studio/qa_harness.mjs record-watch ${ledgerPath} --verdict-file <verdict.json>`);
  process.exit(10);
}

function parseTimeToken(tok) {
  const s = String(tok).trim();
  if (/^\d+:\d+(?:\.\d+)?$/.test(s)) {
    const [m, sec] = s.split(':');
    return Number(m) * 60 + Number(sec);
  }
  const m = s.match(/(\d+(?:\.\d+)?)/);
  return m ? Number(m[1]) : NaN;
}

function parseRangeSpan(obs) {
  if (typeof obs.tStart === 'number' && typeof obs.tEnd === 'number') {
    return { t0: obs.tStart, t1: obs.tEnd };
  }
  const r = String(obs.range || '');
  const parts = r.split(/[-–—]|\.\.|to/i).map((x) => x.trim()).filter(Boolean);
  if (parts.length >= 2) {
    const t0 = parseTimeToken(parts[0]);
    const t1 = parseTimeToken(parts[parts.length - 1]);
    if (Number.isFinite(t0) && Number.isFinite(t1)) return { t0, t1 };
  } else if (parts.length === 1) {
    const t0 = parseTimeToken(parts[0]);
    if (Number.isFinite(t0)) return { t0, t0 };
  }
  return null;
}

function cmdRecordWatch(args) {
  if (args.length < 3) {
    console.error('Usage: node studio/qa_harness.mjs record-watch <ledger.json> --verdict-file <verdict.json>');
    process.exit(1);
  }
  const ledgerPath = resolveArgPath(args[0]);
  let verdictPath = null;
  for (let i = 1; i < args.length; i++) {
    if (args[i] === '--verdict-file' && i + 1 < args.length) {
      verdictPath = resolveArgPath(args[++i]);
    }
  }
  if (!verdictPath || !fs.existsSync(ledgerPath) || !fs.existsSync(verdictPath)) {
    console.error('[qa_harness] Missing ledger or verdict file.');
    process.exit(1);
  }

  const ledger = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
  const cur = ledger.iterations?.[ledger.iterations.length - 1];
  if (!cur) {
    console.error('[qa_harness] Ledger has no iterations. Run audit first.');
    process.exit(1);
  }
  const verdict = JSON.parse(fs.readFileSync(verdictPath, 'utf8'));

  // 1. Validate disk MP4 SHA-256 & verdict SHA-256 match latest audited iteration
  const diskSha = sha256File(cur.videoPath);
  if (diskSha !== cur.videoSha256) {
    console.error(`[qa_harness] STALE AUDIT: ${cur.videoPath} changed on disk since audit (${diskSha.slice(0, 12)} != ${cur.videoSha256.slice(0, 12)}). Re-run audit first!`);
    process.exit(1);
  }
  if (verdict.videoSha256 !== cur.videoSha256) {
    console.error(`[qa_harness] STALE VERDICT: verdict.videoSha256 (${String(verdict.videoSha256).slice(0, 12)}) != current iteration (${cur.videoSha256.slice(0, 12)}). Watch the latest video and re-write verdict!`);
    process.exit(1);
  }

  // 2. Validate watchedDirectlyViaViewFile
  if (verdict.watchedDirectlyViaViewFile !== true) {
    console.error('[qa_harness] verdict.watchedDirectlyViaViewFile must be strictly true (watched directly via view_file on MP4).');
    process.exit(1);
  }

  // 3. Validate timelineObservations (>= 6 chronological covering start <= 3s through >= duration - 4s)
  const duration = Number(cur.autoReport?.checks?.container_spec?.metrics?.duration_sec || 58);
  const obsList = verdict.timelineObservations;
  if (!Array.isArray(obsList) || obsList.length < 6) {
    console.error(`[qa_harness] timelineObservations must have >= 6 chronological entries (got ${obsList?.length || 0}).`);
    process.exit(1);
  }
  let prevStart = -Infinity;
  let minStart = Infinity;
  let maxEnd = -Infinity;
  for (let i = 0; i < obsList.length; i++) {
    const o = obsList[i];
    if (!o || !String(o.range || '').trim() || !String(o.visualNotes || '').trim() || !String(o.audioNotes || '').trim()) {
      console.error(`[qa_harness] timelineObservations[${i}] missing range, visualNotes, or audioNotes.`);
      process.exit(1);
    }
    const span = parseRangeSpan(o);
    if (!span) {
      console.error(`[qa_harness] timelineObservations[${i}] unparseable range '${o.range}' (use e.g. '0.0s-4.5s').`);
      process.exit(1);
    }
    if (span.t0 < prevStart - 0.05) {
      console.error(`[qa_harness] timelineObservations[${i}] is out of chronological order (${span.t0} < ${prevStart}).`);
      process.exit(1);
    }
    prevStart = span.t0;
    minStart = Math.min(minStart, span.t0);
    maxEnd = Math.max(maxEnd, span.t1);
  }
  if (minStart > 3.0) {
    console.error(`[qa_harness] timelineObservations must start <= 3.0s (started at ${minStart}s).`);
    process.exit(1);
  }
  if (maxEnd < Math.max(0, duration - 4.0)) {
    console.error(`[qa_harness] timelineObservations must extend to >= ${Math.max(0, duration - 4.0).toFixed(1)}s (ended at ${maxEnd}s).`);
    process.exit(1);
  }

  // 4. Validate all 8 rubric keys
  const rubric = verdict.rubric;
  if (!rubric || typeof rubric !== 'object') {
    console.error('[qa_harness] verdict.rubric missing.');
    process.exit(1);
  }
  const failedRubric = [];
  for (const key of MANDATORY_RUBRIC_KEYS) {
    const item = rubric[key];
    if (!item || typeof item.pass !== 'boolean' || !String(item.notes || '').trim()) {
      console.error(`[qa_harness] verdict.rubric.${key} must have { pass: boolean, notes: non-empty string }.`);
      process.exit(1);
    }
    if (!item.pass) failedRubric.push({ key, notes: item.notes });
  }

  // 5. Validate defects array
  if (!Array.isArray(verdict.defects)) {
    console.error('[qa_harness] verdict.defects must be an array.');
    process.exit(1);
  }
  const blockingDefects = [];
  for (let i = 0; i < verdict.defects.length; i++) {
    const d = verdict.defects[i];
    if (!d || !String(d.timestamp || '').trim() || !['blocker', 'major', 'minor'].includes(d.severity) ||
        !String(d.category || '').trim() || !String(d.description || '').trim() || !String(d.fixPlan || '').trim()) {
      console.error(`[qa_harness] verdict.defects[${i}] must include timestamp, severity(blocker|major|minor), category, description, fixPlan.`);
      process.exit(1);
    }
    if (d.severity === 'blocker' || d.severity === 'major') {
      blockingDefects.push(d);
    }
  }

  const allRubricPass = failedRubric.length === 0;
  const zeroBlocking = blockingDefects.length === 0;
  const passed = Boolean(cur.autoPassed) && allRubricPass && zeroBlocking;
  const newStatus = passed ? 'PASSED_VERIFIED' : 'NEEDS_FIX_LOOP';

  cur.watchVerdict = verdict;
  cur.recordedAt = new Date().toISOString();
  cur.status = newStatus;
  ledger.status = newStatus;
  fs.writeFileSync(ledgerPath, JSON.stringify(ledger, null, 2));

  if (!passed) {
    console.error(`[qa_harness] NEEDS_FIX_LOOP (iteration ${cur.iteration}):`);
    if (!cur.autoPassed) console.error('  - Automated QA checks did not pass.');
    for (const r of failedRubric) {
      console.error(`  - Rubric FAIL [${r.key}]: ${r.notes}`);
    }
    for (const d of blockingDefects) {
      console.error(`  - Defect [${d.severity.toUpperCase()} @ ${d.timestamp}] (${d.category}): ${d.description}`);
      console.error(`    Fix plan: ${d.fixPlan}`);
    }
    process.exit(3);
  }

  console.log(`[qa_harness] PASSED_VERIFIED! Iteration ${cur.iteration} | video=${cur.videoPath} | sha256=${cur.videoSha256}`);
  process.exit(0);
}

function cmdStatus(args) {
  if (args.length < 1) {
    console.error('Usage: node studio/qa_harness.mjs status <ledger.json>');
    process.exit(1);
  }
  const ledgerPath = resolveArgPath(args[0]);
  if (!fs.existsSync(ledgerPath)) {
    console.error(`[qa_harness] Missing ledger: ${ledgerPath}`);
    process.exit(1);
  }
  const ledger = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
  const cur = ledger.iterations?.[ledger.iterations.length - 1];
  if (!cur) {
    console.error('[qa_harness] Ledger has no iterations.');
    process.exit(1);
  }
  if (!fs.existsSync(cur.videoPath)) {
    console.error(`[qa_harness] Video missing on disk: ${cur.videoPath}`);
    process.exit(1);
  }
  const diskSha = sha256File(cur.videoPath);
  if (diskSha !== cur.videoSha256) {
    console.error(`[qa_harness] Video modified on disk since last audit/watch (${diskSha.slice(0, 12)} != ${cur.videoSha256.slice(0, 12)}). Re-run audit + watch!`);
    process.exit(1);
  }
  if (ledger.status !== 'PASSED_VERIFIED' || cur.status !== 'PASSED_VERIFIED') {
    console.error(`[qa_harness] Status is '${ledger.status}', not PASSED_VERIFIED.`);
    process.exit(1);
  }
  console.log(`[qa_harness] VERIFIED READY: ${cur.videoPath} (iter ${cur.iteration}, sha256=${diskSha})`);
  process.exit(0);
}

const sub = process.argv[2];
const rest = process.argv.slice(3);
if (sub === 'audit') cmdAudit(rest);
else if (sub === 'record-watch') cmdRecordWatch(rest);
else if (sub === 'status') cmdStatus(rest);
else {
  console.error('Usage: node studio/qa_harness.mjs <audit|record-watch|status> ...');
  process.exit(1);
}
