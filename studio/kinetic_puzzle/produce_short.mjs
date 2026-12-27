#!/usr/bin/env node
/**
 * studio/kinetic_puzzle/produce_short.mjs
 *
 * One-command end-to-end auto producer for Kinetic Tactical Puzzle Shorts:
 *   1. generate_puzzles.mjs (Stockfish 19 depth >= 20 verification)
 *   2. arrange_kinetic_audio.py (Beat-locked Brazilian Phonk + SFX -> -14 LUFS)
 *   3. build_kinetic_script.mjs (Replica / Hyper-Neon choreography script)
 *   4. studio/preview_edit.mjs (12-tile aspect-aware QA contact sheet)
 *   5. studio/render_edit.mjs --workers 4 (H.264/AAC MP4 render)
 *
 * Usage:
 *   node studio/kinetic_puzzle/produce_short.mjs --preset replica --style replica --aspect 1:1 --out out/kinetic_replica_v1.mp4
 *   node studio/kinetic_puzzle/produce_short.mjs --auto --family rook_selfblock_race --seed 7 --out out/auto_p1.mp4
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');

function parseArgs(argv) {
  const args = {
    preset: null,
    auto: false,
    family: 'random',
    seed: 7,
    depth: 20,
    style: 'replica',
    aspect: '1:1',
    track: 'assets/music/phonk/phonk_masha_ultrafunk_girl.mp3',
    refAudio: null,
    refTrack: null,
    pieceSet: null,
    watermark: '',
    out: 'out/kinetic_short.mp4',
    skipRender: false,
    workers: 4,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--preset') args.preset = argv[++i];
    else if (a === '--auto') args.auto = true;
    else if (a === '--family') args.family = argv[++i];
    else if (a === '--seed') args.seed = parseInt(argv[++i], 10);
    else if (a === '--depth') args.depth = Math.max(20, parseInt(argv[++i], 10));
    else if (a === '--style') args.style = argv[++i];
    else if (a === '--aspect') args.aspect = argv[++i];
    else if (a === '--track') args.track = argv[++i];
    else if (a === '--ref-audio') args.refAudio = argv[++i];
    else if (a === '--ref-track') args.refTrack = argv[++i];
    else if (a === '--piece-set') args.pieceSet = argv[++i];
    else if (a === '--watermark') args.watermark = argv[++i];
    else if (a === '--out') args.out = argv[++i];
    else if (a === '--workers') args.workers = parseInt(argv[++i], 10);
    else if (a === '--skip-render') args.skipRender = true;
  }
  if (!args.preset && !args.auto) args.preset = 'replica';
  return args;
}

function run(cmd, cmdArgs) {
  console.log(`\n[produce_short] $ ${cmd} ${cmdArgs.join(' ')}`);
  execFileSync(cmd, cmdArgs, { cwd: REPO_ROOT, stdio: 'inherit' });
}

function main() {
  const args = parseArgs(process.argv);
  const outMp4 = path.isAbsolute(args.out) ? args.out : path.join(REPO_ROOT, args.out);
  const stem = outMp4.replace(/\.mp4$/i, '');
  fs.mkdirSync(path.dirname(outMp4), { recursive: true });

  const puzzleJson = `${stem}_puzzle.json`;
  const audioWav = `${stem}_audio.wav`;
  const beatsJson = `${stem}_beats.json`;
  const scriptJson = `${stem}_script.json`;
  const sheetJpg = `${stem}_sheet.jpg`;

  // 1. Verified Puzzle
  const genArgs = ['studio/kinetic_puzzle/generate_puzzles.mjs'];
  if (args.auto) genArgs.push('--auto', '--family', args.family, '--seed', String(args.seed));
  else genArgs.push('--preset', args.preset);
  genArgs.push('--depth', String(args.depth), '--out', puzzleJson);
  run('node', genArgs);

  // 2. Beat-Locked Audio (or extracted reference audio for 1:1 replica validation)
  if (args.refAudio) {
    const srcAudio = path.isAbsolute(args.refAudio) ? args.refAudio : path.join(REPO_ROOT, args.refAudio);
    if (path.resolve(srcAudio) !== path.resolve(audioWav)) {
      fs.copyFileSync(srcAudio, audioWav);
    }
    const durStr = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', audioWav], { encoding: 'utf8' }).trim();
    const refTrackObj = args.refTrack ? JSON.parse(fs.readFileSync(path.isAbsolute(args.refTrack) ? args.refTrack : path.join(REPO_ROOT, args.refTrack), 'utf8')) : null;
    const dur = refTrackObj ? Number((refTrackObj.numFrames / (refTrackObj.fps || 30)).toFixed(4)) : Number(parseFloat(durStr).toFixed(4));
    const anc = refTrackObj?.anchors || {
      moveTimes: [0.04, 1.36, 2.25, 3.13, 4.45],
      missTime: 5.33,
      montageStart: 5.95,
      montageEnd: 8.85,
      rewindStart: 8.85,
      rewindEnd: 9.25,
      windupStart: 9.25,
      dropTime: 10.63,
      dropPulseBeats: [11.07, 11.51, 11.95, 12.39, 12.83],
      finishTimes: [13.72, 14.60, 15.92, 16.80, 17.25, 17.69],
      greenSlamTime: 15.04,
      mateTime: 17.69,
      promoMorphTime: 18.57,
      hardCutTime: 19.48,
    };
    fs.writeFileSync(beatsJson, JSON.stringify({
      bpm: refTrackObj?.bpm || 136.0,
      track: srcAudio,
      duration: dur,
      source: 'reference_audio_extracted',
      anchors: anc,
    }, null, 2));
    console.log(`[produce_short] Using reference audio -> ${audioWav} (${dur}s)`);
  } else {
    run('python3', [
      'studio/kinetic_puzzle/arrange_kinetic_audio.py',
      '--puzzle', puzzleJson,
      '--track', args.track,
      '--out-wav', audioWav,
      '--out-beats', beatsJson,
    ]);
  }

  // 3. Edit Script
  const buildArgs = [
    'studio/kinetic_puzzle/build_kinetic_script.mjs',
    '--puzzle', puzzleJson,
    '--beats', beatsJson,
    '--style', args.style,
    '--aspect', args.aspect,
    '--watermark', args.watermark,
    '--out', scriptJson,
  ];
  if (args.refTrack) buildArgs.push('--ref-track', args.refTrack);
  if (args.pieceSet) buildArgs.push('--piece-set', args.pieceSet);
  run('node', buildArgs);

  // 4. 12-tile QA contact sheet
  run('node', ['studio/preview_edit.mjs', scriptJson, sheetJpg]);

  // 5. Render MP4
  if (!args.skipRender) {
    run('node', [
      'studio/render_edit.mjs',
      '--workers', String(args.workers),
      scriptJson,
      outMp4,
      audioWav,
    ]);
    console.log(`\n[produce_short] DONE -> ${outMp4}`);
    console.log(`[produce_short] Next mandatory step: node studio/qa_harness.mjs audit ${outMp4} ${scriptJson}`);
  } else {
    console.log(`\n[produce_short] Preview ready -> ${sheetJpg} (render skipped)`);
  }
}

main();
