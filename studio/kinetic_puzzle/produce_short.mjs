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
    puzzleIn: null,
    family: 'random',
    seed: 7,
    depth: 20,
    style: 'hyper_neon',
    aspect: '1:1',
    track: null,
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
    else if (a === '--puzzle-in') args.puzzleIn = argv[++i];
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
  if (!args.preset && !args.auto && !args.puzzleIn) args.preset = 'replica';
  return args;
}

function buildRefAudioAnchors(puzzle) {
  const nPre = puzzle.preludeMoves?.length || 4;
  const nFin = puzzle.finishMoves?.length || 2;
  const lastFin = puzzle.finishMoves?.[nFin - 1];

  // Exact V12 sample-locked 105.000 BPM Discord (Remix) viral grid (cut starts cleanly at 18.650s:
  // zero "brinks" tail -> "I can't sit idly..." -> B16 @ 8.9060s = 27.556s "DIS-CORD! I'm howlin' at the moon...")
  const B = 60.0 / 105.0; // 0.5714285714s
  const t0 = -0.2369; // 18.4131 - 18.6500 (bt(1) = Bar 9.2 = 0.3345s, bt(16) = Bar 13.1 = 8.9060s)
  const bt = (n) => Number((t0 + n * B).toFixed(4));

  let moveTimes;
  let moveLandTimes;
  let missTime;
  let missLandTime;
  let montageStart;
  let montageEnd;
  if (nPre === 5) {
    moveTimes = [0.0000, bt(2.12), bt(4.12), bt(6.12), bt(8.12)];
    moveLandTimes = [bt(1), bt(3), bt(5), bt(7), bt(9)];
    missTime = bt(10.12);
    missLandTime = bt(11);
    montageStart = bt(11.35);
    montageEnd = bt(13.25);
  } else {
    moveTimes = Array.from({ length: nPre }, (_, i) => (i === 0 ? 0.0000 : bt(i * 2 + 0.12)));
    moveLandTimes = Array.from({ length: nPre }, (_, i) => bt(i * 2 + 1));
    missTime = bt(8.12);
    missLandTime = bt(9);
    montageStart = bt(9.35);
    montageEnd = bt(13.25);
  }

  let finishTimes;
  let finishLandTimes;
  let greenSlamTime = null;
  let mateMorphTime = bt(32);
  let promoMorphTime = null;
  let hardCutTime = 20.7667;
  let duration = 21.1333;
  if (nFin === 6) {
    finishTimes = [bt(21.12), bt(22.05), bt(25.12), bt(27.12), bt(29.12), bt(30.12)];
    finishLandTimes = [bt(22), bt(22.75), bt(26), bt(28), bt(30), bt(31)];
    greenSlamTime = bt(24); // Bar 15.1 "DIS-CORD!"
    mateMorphTime = bt(32); // Bar 17.1 "DIS-CORD!"
    promoMorphTime = lastFin?.isPromotion ? bt(32) : null;
    hardCutTime = 20.7667; // generous ~2.72s checkmate hold
    duration = 21.1333;    // 634 frames @ 30fps
  } else if (nFin === 2) {
    finishTimes = [bt(23.12), bt(27.12)];
    finishLandTimes = [bt(24), bt(28)];
    greenSlamTime = null;
    mateMorphTime = bt(28);
    promoMorphTime = lastFin?.isPromotion ? bt(28) : null;
    hardCutTime = 20.7667;
    duration = 21.1333;
  } else {
    finishLandTimes = Array.from({ length: nFin }, (_, i) =>
      bt(22 + (nFin > 1 ? (i * 8) / (nFin - 1) : 0))
    );
    finishTimes = finishLandTimes.map((lt) => Number((lt - 0.5029).toFixed(4)));
    if (nFin > 2) greenSlamTime = bt(24);
    mateMorphTime = bt(32);
    promoMorphTime = lastFin?.isPromotion ? bt(32) : null;
    hardCutTime = 20.7667;
    duration = 21.1333;
  }

  return {
    impactOnBeat: true,
    moveTimes,
    moveLandTimes,
    missTime,
    missLandTime,
    montageStart,
    montageEnd,
    rewindStart: bt(13.375), // 7.4060s clean fast rewind during OHHHH dropout
    rewindEnd: bt(13.95),    // 7.7345s right before Stomp #1 (7.75s)
    windupStart: bt(13.95),  // 7.7345s launches ON Stomp #1 -> #2 -> #3 -> "DIS-"
    dropTime: bt(16),        // 8.9060s = Bar 13.1 Kick "-CORD!"
    dropPulseBeats: [bt(17), bt(18), bt(19), bt(20)],
    finishTimes,
    finishLandTimes,
    greenSlamTime,
    mateTime: finishLandTimes[finishLandTimes.length - 1],
    mateMorphTime,
    promoMorphTime,
    hardCutTime,
    duration,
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

  // 1. Verified Puzzle (reuse existing JSON directly if --puzzle-in is passed)
  if (args.puzzleIn) {
    const srcPuzzle = path.isAbsolute(args.puzzleIn) ? args.puzzleIn : path.join(REPO_ROOT, args.puzzleIn);
    if (path.resolve(srcPuzzle) !== path.resolve(puzzleJson)) {
      fs.copyFileSync(srcPuzzle, puzzleJson);
    }
    console.log(`[produce_short] Reusing verified puzzle -> ${puzzleJson} (from ${srcPuzzle})`);
  } else {
    const genArgs = ['studio/kinetic_puzzle/generate_puzzles.mjs'];
    if (args.auto) genArgs.push('--auto', '--family', args.family, '--seed', String(args.seed));
    else genArgs.push('--preset', args.preset);
    genArgs.push('--depth', String(args.depth), '--out', puzzleJson);
    run('node', genArgs);
  }

  const puzzleObj = JSON.parse(fs.readFileSync(puzzleJson, 'utf8'));

  // 2. Exact Discord (Remix) V12 Viral 0:18.650 105.000 BPM Audio (never falls back to cheap generic tracks)
  const defaultV12Name = 'out/kinetic_v12_discord_audio.wav';
  const defaultV12Dur = '21.1333';
  const refAudioArg = args.refAudio || defaultV12Name;
  let resolvedRefAudio = path.isAbsolute(refAudioArg) ? refAudioArg : path.join(REPO_ROOT, refAudioArg);
  if (!args.refAudio && !fs.existsSync(resolvedRefAudio)) {
    const opusPath = path.join(REPO_ROOT, 'out/discord_remix_exact.opus');
    if (fs.existsSync(opusPath)) {
      run('python3', [
        'studio/kinetic_puzzle/prepare_discord_audio.py',
        '--in-audio', opusPath,
        '--out-wav', resolvedRefAudio,
        '--start-sec', '18.650',
        '--dur-sec', defaultV12Dur,
        '--drop-sec', '8.9060',
      ]);
    }
  }
  if (resolvedRefAudio && fs.existsSync(resolvedRefAudio) && !args.track) {
    if (path.resolve(resolvedRefAudio) !== path.resolve(audioWav)) {
      fs.copyFileSync(resolvedRefAudio, audioWav);
    }
    const refTrackObj = args.refTrack ? JSON.parse(fs.readFileSync(path.isAbsolute(args.refTrack) ? args.refTrack : path.join(REPO_ROOT, args.refTrack), 'utf8')) : null;
    const durStr = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', audioWav], { encoding: 'utf8' }).trim();
    const audioDur = Number(parseFloat(durStr).toFixed(4));
    const isReplica = args.style === 'replica' && Boolean(refTrackObj);
    const anc = isReplica && refTrackObj?.anchors ? refTrackObj.anchors : buildRefAudioAnchors(puzzleObj);
    const dur = isReplica
      ? Number((refTrackObj.numFrames / (refTrackObj.fps || 30)).toFixed(4))
      : (anc.duration || audioDur);
    const beatObj = {
      bpm: (isReplica && refTrackObj?.bpm) ? refTrackObj.bpm : 105.0,
      ...(!isReplica ? {
        beatDur: Number((60.0 / 105.0).toFixed(7)),
        beatLocked: true,
      } : {}),
      track: args.refAudio ? refAudioArg : defaultV12Name,
      duration: dur,
      source: isReplica ? 'reference_audio_extracted' : 'discord_remix_v12_viral_105bpm',
      anchors: anc,
    };
    fs.writeFileSync(beatsJson, JSON.stringify(beatObj, null, 2));
    console.log(`[produce_short] Using exact audio -> ${audioWav} (${dur}s, bpm=${beatObj.bpm}, source=${beatObj.source})`);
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
