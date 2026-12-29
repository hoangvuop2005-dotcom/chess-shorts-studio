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

  // Exact V11 sample-locked 105.000 BPM Discord (Remix) viral grid (cut starts at 18.050s:
  // "I can't sit idly..." -> B16 @ 9.5060s = 27.556s "DIS-CORD! I'm howlin' at the moon...")
  const B = 60.0 / 105.0; // 0.5714285714s
  const t0 = 0.3631; // 18.4131 - 18.050 = Bar 9.1 Kick "can't"
  const bt = (n) => Number((t0 + n * B).toFixed(4));

  let moveTimes;
  let moveLandTimes;
  let missTime;
  let missLandTime;
  let montageStart;
  let montageEnd;
  if (nPre === 5) {
    moveTimes = [0.0300, bt(1), bt(3), bt(5), bt(7)];
    moveLandTimes = [bt(0), bt(2), bt(4), bt(6), bt(8)];
    missTime = bt(9);
    missLandTime = bt(10);
    montageStart = bt(11);
    montageEnd = bt(13.25);
  } else {
    moveTimes = Array.from({ length: nPre }, (_, i) => (i === 0 ? 0.0300 : bt(i * 2 - 1)));
    moveLandTimes = Array.from({ length: nPre }, (_, i) => bt(i * 2));
    missTime = bt(7);
    missLandTime = bt(8);
    montageStart = bt(9);
    montageEnd = bt(13.25);
  }

  let finishTimes;
  let finishLandTimes;
  let greenSlamTime = null;
  let mateMorphTime = bt(32);
  let promoMorphTime = null;
  let hardCutTime = 24.0333;
  let duration = 24.4000;
  if (nFin === 6) {
    finishTimes = [bt(21), bt(22), bt(25), bt(27), bt(29), bt(30)];
    finishLandTimes = [bt(22), bt(23), bt(26), bt(28), bt(30), bt(31)];
    greenSlamTime = bt(24); // 14.0774s = Bar 15.1 "DIS-CORD!"
    mateMorphTime = bt(32); // 18.6488s = Bar 17.1 "DIS-CORD!"
    promoMorphTime = lastFin?.isPromotion ? bt(32) : null;
    hardCutTime = 24.0333;
    duration = 24.4000;
  } else if (nFin === 2) {
    finishTimes = [bt(23), bt(27)];
    finishLandTimes = [bt(24), bt(28)];
    greenSlamTime = null;
    mateMorphTime = bt(28); // 16.3631s = Bar 16.1 Kick "TAKE our world!"
    promoMorphTime = lastFin?.isPromotion ? bt(28) : null;
    hardCutTime = 21.5000;
    duration = 21.8667;
  } else {
    finishLandTimes = Array.from({ length: nFin }, (_, i) =>
      bt(22 + (nFin > 1 ? (i * 8) / (nFin - 1) : 0))
    );
    finishTimes = finishLandTimes.map((lt) => Number((lt - B).toFixed(4)));
    if (nFin > 2) greenSlamTime = bt(24);
    mateMorphTime = bt(32);
    promoMorphTime = lastFin?.isPromotion ? bt(32) : null;
    hardCutTime = 24.0333;
    duration = 24.4000;
  }

  return {
    impactOnBeat: true,
    moveTimes,
    moveLandTimes,
    missTime,
    missLandTime,
    montageStart,
    montageEnd,
    rewindStart: bt(13.5),
    rewindEnd: bt(14.25),
    windupStart: bt(14.25),
    dropTime: bt(16), // 9.5060s = Bar 13.1 "DIS-CORD! I'm howlin' at the moon..."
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
  const nFin = puzzleObj.finishMoves?.length || 2;

  // 2. Exact Discord (Remix) V11 Viral 0:18.05 105.000 BPM Audio (never falls back to cheap generic tracks)
  const defaultV11Name = nFin === 2
    ? 'out/kinetic_v11_discord_audio_2fin.wav'
    : 'out/kinetic_v11_discord_audio_6fin.wav';
  const defaultV11Dur = nFin === 2 ? '21.8667' : '24.4000';
  const refAudioArg = args.refAudio || defaultV11Name;
  let resolvedRefAudio = path.isAbsolute(refAudioArg) ? refAudioArg : path.join(REPO_ROOT, refAudioArg);
  if (!args.refAudio && !fs.existsSync(resolvedRefAudio)) {
    const opusPath = path.join(REPO_ROOT, 'out/discord_remix_exact.opus');
    if (fs.existsSync(opusPath)) {
      run('python3', [
        'studio/kinetic_puzzle/prepare_discord_audio.py',
        '--in-audio', opusPath,
        '--out-wav', resolvedRefAudio,
        '--start-sec', '18.050',
        '--dur-sec', defaultV11Dur,
        '--drop-sec', '9.5060',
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
      track: args.refAudio ? refAudioArg : defaultV11Name,
      duration: dur,
      source: isReplica ? 'reference_audio_extracted' : 'discord_remix_v11_viral_105bpm',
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
