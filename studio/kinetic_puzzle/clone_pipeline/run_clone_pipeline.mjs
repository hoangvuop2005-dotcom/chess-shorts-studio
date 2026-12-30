#!/usr/bin/env node
/**
 * studio/kinetic_puzzle/clone_pipeline/run_clone_pipeline.mjs
 *
 * One-command end-to-end runner for the 5-stage Pixel-Exact Chess Clone & Retargeting Pipeline:
 *   1. align_audio.py          (exact 48kHz FFT NCC master sync, zero ducking)
 *   2. extract_exact_telemetry.py (sub-pixel camera, piece, highlight, badge, radial lighting, 2D blur, bars)
 *   3. build_clone_script.mjs  (--mode exact|retarget -> procedural script.json)
 *   4. align_audio.py --script (adds clean studio chess SFX at exact event frames -> -14 LUFS)
 *   5. preview_edit.mjs + render_edit.mjs (--workers 4) + compare_clone.py
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../..');

function parseArgs(argv) {
  const args = {
    refVideo: '/tmp/ref_drive_h264.mp4',
    refAudio: '/tmp/ref_audio.wav',
    masterAudio: 'out/montagem_batida_super_slowed.opus',
    puzzle: 'out/kinetic_replica_v4_puzzle.json',
    telemetry: null,
    seedCamera: null,
    mode: 'exact',
    aspect: '1:1',
    fxPack: 'none',
    noSfx: false,
    skipRender: false,
    workers: 4,
    out: 'out/kinetic_exact_clone_v1_batida.mp4',
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--ref-video') args.refVideo = argv[++i];
    else if (a === '--ref-audio') args.refAudio = argv[++i];
    else if (a === '--master-audio') args.masterAudio = argv[++i];
    else if (a === '--puzzle') args.puzzle = argv[++i];
    else if (a === '--telemetry') args.telemetry = argv[++i];
    else if (a === '--seed-camera') args.seedCamera = argv[++i];
    else if (a === '--mode') args.mode = argv[++i];
    else if (a === '--aspect') args.aspect = argv[++i];
    else if (a === '--fx-pack') args.fxPack = argv[++i];
    else if (a === '--no-sfx') args.noSfx = true;
    else if (a === '--skip-render') args.skipRender = true;
    else if (a === '--workers') args.workers = parseInt(argv[++i], 10);
    else if (a === '--out') args.out = argv[++i];
  }
  return args;
}

function run(cmd, cmdArgs) {
  console.log(`\n[run_clone_pipeline] $ ${cmd} ${cmdArgs.join(' ')}`);
  execFileSync(cmd, cmdArgs, { cwd: REPO_ROOT, stdio: 'inherit' });
}

function main() {
  const args = parseArgs(process.argv);
  const outMp4 = path.isAbsolute(args.out) ? args.out : path.join(REPO_ROOT, args.out);
  const stem = outMp4.replace(/\.mp4$/i, '');
  fs.mkdirSync(path.dirname(outMp4), { recursive: true });

  const telemetryJson = args.telemetry || `${stem}_telemetry.json`;
  const audioMetaJson = `${stem}_audio_meta.json`;
  const audioWav = `${stem}_audio.wav`;
  const scriptJson = `${stem}_script.json`;
  const sheetJpg = `${stem}_sheet.jpg`;
  const sbsMp4 = `${stem}_sbs.mp4`;
  const qaDir = `${stem}_compare`;

  // Stage 1: Exact master audio alignment (music-only meta)
  run('python3', [
    'studio/kinetic_puzzle/clone_pipeline/align_audio.py',
    '--master-audio', args.masterAudio,
    '--ref-audio', args.refAudio,
    '--num-frames', '601',
    '--fps', '30',
    '--no-sfx',
    '--out-wav', audioWav,
    '--out-meta', audioMetaJson,
  ]);

  // Stage 2: Sub-pixel CV telemetry extraction (reuse if explicitly passed and exists)
  if (!args.telemetry || !fs.existsSync(telemetryJson)) {
    const extArgs = [
      'studio/kinetic_puzzle/clone_pipeline/extract_exact_telemetry.py',
      '--video', args.refVideo,
      '--puzzle', args.puzzle,
      '--out', telemetryJson,
    ];
    if (args.seedCamera) {
      extArgs.push('--seed-camera', args.seedCamera);
    }
    run('python3', extArgs);
  } else {
    console.log(`[run_clone_pipeline] Reusing telemetry -> ${telemetryJson}`);
  }

  // Stage 3: Build procedural script JSON
  const buildArgs = [
    'studio/kinetic_puzzle/clone_pipeline/build_clone_script.mjs',
    '--puzzle', args.puzzle,
    '--telemetry', telemetryJson,
    '--audio-meta', audioMetaJson,
    '--mode', args.mode,
    '--aspect', args.aspect,
    '--out', scriptJson,
  ];
  if (args.fxPack && args.fxPack !== 'none') {
    buildArgs.push('--fx-pack', args.fxPack);
  }
  run('node', buildArgs);

  // Stage 1b: Re-master audio with studio chess SFX placed at exact event timestamps & dynamic duration
  if (!args.noSfx) {
    let targetFrames = 601;
    try {
      const sc = JSON.parse(fs.readFileSync(scriptJson, 'utf8'));
      targetFrames = sc.meta?.numFrames || Math.max(1, Math.round((sc.meta?.duration || 20.0333) * (sc.meta?.fps || 30)));
    } catch { /* fallback 601 */ }
    run('python3', [
      'studio/kinetic_puzzle/clone_pipeline/align_audio.py',
      '--master-audio', args.masterAudio,
      '--ref-audio', args.refAudio,
      '--num-frames', String(targetFrames),
      '--fps', '30',
      '--script', scriptJson,
      '--out-wav', audioWav,
      '--out-meta', audioMetaJson,
    ]);
  }

  // Preview contact sheet
  run('node', ['studio/preview_edit.mjs', scriptJson, sheetJpg]);

  if (args.skipRender) {
    console.log(`[run_clone_pipeline] Preview ready -> ${sheetJpg} (render skipped)`);
    return;
  }

  // Render MP4
  run('node', ['studio/render_edit.mjs', scriptJson, outMp4, audioWav, '--workers', String(args.workers)]);

  // Stage 5: Pixel-level comparison & SBS video (only in exact mode)
  if (args.mode === 'exact') {
    run('python3', [
      'studio/kinetic_puzzle/clone_pipeline/compare_clone.py',
      '--ref', args.refVideo,
      '--clone', outMp4,
      '--out-dir', qaDir,
      '--sbs-out', sbsMp4,
      '--audio', audioWav,
    ]);
  }
}

main();
