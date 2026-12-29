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
    style: 'hyper_neon',
    aspect: '1:1',
    track: null,
    refAudio: 'out/kinetic_v9_audio.wav',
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

function buildRefAudioAnchors(puzzle, durSec = 22.20) {
  const nPre = puzzle.preludeMoves?.length || 4;
  const nFin = puzzle.finishMoves?.length || 2;
  const lastFin = puzzle.finishMoves?.[nFin - 1];

  let moveTimes;
  if (nPre === 5) {
    moveTimes = [0.0, 1.3333, 2.3667, 3.50, 4.4333];
  } else {
    const step = 5.3333 / Math.max(1, nPre);
    moveTimes = Array.from({ length: nPre }, (_, i) => Number((i * step).toFixed(4)));
  }

  let finishTimes;
  let greenSlamTime = null;
  if (nFin === 6) {
    finishTimes = [13.8333, 14.3333, 16.00, 16.60, 17.2333, 17.8333];
    greenSlamTime = 15.3333;
  } else if (nFin === 2) {
    finishTimes = [13.8333, 17.20];
  } else {
    const span = 17.50 - 13.8333;
    finishTimes = Array.from({ length: nFin }, (_, i) =>
      Number((13.8333 + (nFin > 1 ? (i * span) / (nFin - 1) : 0)).toFixed(4))
    );
    if (nFin > 2) greenSlamTime = 15.3333;
  }

  return {
    moveTimes,
    missTime: 5.4333,
    montageStart: 6.1667,
    montageEnd: 8.7333,
    rewindStart: 9.0667,
    rewindEnd: 9.5333,
    windupStart: 9.5333,
    dropTime: 10.6667,
    dropPulseBeats: [11.2667, 11.8333, 12.4333, 13.0333],
    finishTimes,
    greenSlamTime,
    mateTime: finishTimes[finishTimes.length - 1],
    promoMorphTime: lastFin?.isPromotion ? 18.50 : null,
    hardCutTime: durSec > 21.0 ? Number((durSec - 0.3667).toFixed(4)) : 19.6333,
  };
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

  // 2. Original Cut Reference Audio (default V9 extended 22.20s — never falls back to cheap generic tracks)
  let resolvedRefAudio = args.refAudio
    ? (path.isAbsolute(args.refAudio) ? args.refAudio : path.join(REPO_ROOT, args.refAudio))
    : null;
  if (resolvedRefAudio && !fs.existsSync(resolvedRefAudio) && args.refAudio === 'out/kinetic_v9_audio.wav') {
    const baseWav = path.join(REPO_ROOT, 'out/kinetic_replica_v4_audio.wav');
    if (fs.existsSync(baseWav)) {
      run('python3', ['studio/kinetic_puzzle/extend_ref_audio.py', '--in-wav', baseWav, '--out-wav', resolvedRefAudio, '--target-sec', '22.20']);
    }
  }
  if (resolvedRefAudio && fs.existsSync(resolvedRefAudio) && !args.track) {
    if (path.resolve(resolvedRefAudio) !== path.resolve(audioWav)) {
      fs.copyFileSync(resolvedRefAudio, audioWav);
    }
    const puzzleObj = JSON.parse(fs.readFileSync(puzzleJson, 'utf8'));
    const refTrackObj = args.refTrack ? JSON.parse(fs.readFileSync(path.isAbsolute(args.refTrack) ? args.refTrack : path.join(REPO_ROOT, args.refTrack), 'utf8')) : null;
    const durStr = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', audioWav], { encoding: 'utf8' }).trim();
    const audioDur = Number(parseFloat(durStr).toFixed(4));
    const dur = (args.style === 'replica' && refTrackObj)
      ? Number((refTrackObj.numFrames / (refTrackObj.fps || 30)).toFixed(4))
      : (audioDur > 21.0 ? 22.20 : 20.0333);
    const anc = (args.style === 'replica' && refTrackObj?.anchors) ? refTrackObj.anchors : buildRefAudioAnchors(puzzleObj, dur);
    fs.writeFileSync(beatsJson, JSON.stringify({
      bpm: refTrackObj?.bpm || 103.4,
      track: resolvedRefAudio,
      duration: dur,
      source: 'reference_audio_extracted',
      anchors: anc,
    }, null, 2));
    console.log(`[produce_short] Using original cut reference audio -> ${audioWav} (${dur}s)`);
  } else {
    if (!args.track) {
      throw new Error(`Reference audio not found at ${resolvedRefAudio}. Provide --ref-audio <wav> or explicit --track <audio>.`);
    }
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
