#!/usr/bin/env node
/**
 * run_pipeline.mjs — One-command orchestrator for CD Media - Why? Long-Form Documentary Pipeline.
 * Usage:
 *   node longform/run_pipeline.mjs <script.json> [--preview-only] [--workers N] [--burn-subs]
 */
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const scriptArg = args.find((a) => !a.startsWith('--'));
const previewOnly = args.includes('--preview-only');
const burnSubs = args.includes('--burn-subs');
const wIdx = args.indexOf('--workers');
const workers = (wIdx >= 0 && args[wIdx + 1]) ? args[wIdx + 1] : '2';

if (!scriptArg) {
  console.error('Usage: node longform/run_pipeline.mjs <script.json> [--preview-only] [--workers N] [--burn-subs]');
  process.exit(1);
}

const scriptPath = path.resolve(scriptArg);
const epDir = path.dirname(scriptPath);
const tlPath = path.join(epDir, 'timeline.json');
const audioWav = path.join(epDir, 'audio', 'master_audio.wav');
const previewJpg = path.join(epDir, 'preview_sheet.jpg');
const outMp4 = path.join(epDir, 'final_doc.mp4');

const run = (cmd, argv) => {
  console.log(`\n>>> ${cmd} ${argv.join(' ')}`);
  execFileSync(cmd, argv, { stdio: 'inherit' });
};

run('python3', [path.join(__dirname, 'tools', 'tts_voiceover.py'), scriptPath]);
run('node', [path.join(__dirname, 'tools', 'build_timeline.mjs'), scriptPath]);
run('python3', [path.join(__dirname, 'tools', 'audio_master.py'), tlPath, audioWav]);
run('node', [path.join(__dirname, 'preview_doc.mjs'), tlPath, previewJpg]);

if (!previewOnly) {
  const rArgs = [path.join(__dirname, 'render_doc.mjs'), tlPath, outMp4, audioWav, '--workers', workers];
  if (burnSubs) rArgs.push('--burn-subs');
  run('node', rArgs);
  run('python3', [path.join(__dirname, 'tools', 'qa_doc.py'), outMp4, tlPath]);
}

console.log('\n[pipeline] Completed successfully!');
