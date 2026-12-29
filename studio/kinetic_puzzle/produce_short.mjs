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
    audioProfile: 'rugada',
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
    else if (a === '--audio-profile') args.audioProfile = argv[++i];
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

function buildRugadaAudioAnchors(puzzle) {
  const nPre = puzzle.preludeMoves?.length || 4;
  const nFin = puzzle.finishMoves?.length || 2;
  const lastFin = puzzle.finishMoves?.[nFin - 1];

  // Exact V13 raw untouched 130.000 BPM MONTAGEM RUGADA grid (startSec = 51.595s, dur = 25.5000s):
  // Raw drop @ 11.3100s (song 62.905s): RMS 1.787x, 35-110Hz sub-bass 17.268x (298x energy), ZERO gain ducking!
  const B = 60.0 / 130.0; // 0.4615385s

  let moveTimes;
  let moveLandTimes;
  if (nPre === 5) {
    moveTimes = [0.1550, 1.0780, 2.0000, 2.9250, 3.8450];
    moveLandTimes = [0.6950, 1.6200, 2.5400, 3.4650, 4.3850];
  } else {
    moveLandTimes = Array.from({ length: nPre }, (_, i) => Number((0.6950 + i * 2 * B).toFixed(4)));
    moveTimes = moveLandTimes.map((lt) => Number(Math.max(0.0, lt - 0.5400).toFixed(4)));
  }

  const missTime = 5.9250;
  const missLandTime = 6.4650;
  const montageStart = 6.7000;
  const montageEnd = 10.1600;
  const rewindStart = 9.6600;  // starts 0.500s BEFORE Mistake finishes!
  const rewindEnd = 10.0800;   // completes 0.080s BEFORE Mistake finishes fading out!
  const windupStart = 10.1600; // 1.150s battering-ram windup straight into nuclear drop!
  const dropTime = 11.3100;    // song 62.905s
  const dropPulseBeats = [12.2300, 13.1550, 14.0800, 15.0000];

  let finishTimes;
  let finishLandTimes;
  let greenSlamTime = null;
  let mateMorphTime = 22.3850;
  let promoMorphTime = null;
  const hardCutTime = 25.1500;
  const duration = 25.5000; // 765 frames @ 30fps

  if (nFin === 6) {
    finishTimes = [15.4200, 16.3900, 18.2000, 19.1200, 20.0450, 20.9650];
    finishLandTimes = [15.9300, 16.8500, 18.6950, 19.6150, 20.5450, 21.4650];
    greenSlamTime = 17.7700; // song 69.365s (360° emerald spin over 0.92s)
    mateMorphTime = 22.3850; // song 73.980s final chorus hit
    promoMorphTime = lastFin?.isPromotion ? 22.3850 : null;
  } else if (nFin === 2) {
    finishTimes = [16.3500, 20.9650];
    finishLandTimes = [16.8500, 21.4650];
    greenSlamTime = null;
    mateMorphTime = 22.3850;
    promoMorphTime = lastFin?.isPromotion ? 22.3850 : null;
  } else {
    finishLandTimes = Array.from({ length: nFin }, (_, i) =>
      Number((15.9300 + (nFin > 1 ? (i * (21.4650 - 15.9300)) / (nFin - 1) : 0)).toFixed(4))
    );
    finishTimes = finishLandTimes.map((lt) => Number((lt - 0.5000).toFixed(4)));
    if (nFin > 2) greenSlamTime = 17.7700;
    mateMorphTime = 22.3850;
    promoMorphTime = lastFin?.isPromotion ? 22.3850 : null;
  }

  return {
    impactOnBeat: true,
    moveTimes,
    moveLandTimes,
    missTime,
    missLandTime,
    montageStart,
    montageEnd,
    mistakeCutDur: 0.2308, // half-beat @ 130 BPM (~7 frames/card, 4.33 cards/s, 15 slow readable cards)
    mistakeFadeIn: 0.14,
    mistakeFadeOut: 0.22,
    rewindStart,
    rewindEnd,
    windupStart,
    dropTime,
    dropPulseBeats,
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

  // 2. Audio Profile Selection: default 'rugada' (130.000 BPM raw untouched drop) or legacy 'discord' (105.000 BPM)
  const useDiscord = args.audioProfile === 'discord';
  const defaultWavName = useDiscord ? 'out/kinetic_v12_discord_audio.wav' : 'out/kinetic_v13_rugada_audio.wav';
  const defaultDur = useDiscord ? '21.1333' : '25.5000';
  const refAudioArg = args.refAudio || defaultWavName;
  let resolvedRefAudio = path.isAbsolute(refAudioArg) ? refAudioArg : path.join(REPO_ROOT, refAudioArg);
  if (!args.refAudio && !fs.existsSync(resolvedRefAudio)) {
    const opusPath = path.join(REPO_ROOT, useDiscord ? 'out/discord_remix_exact.opus' : 'out/montagem_rugada_exact.opus');
    if (fs.existsSync(opusPath)) {
      const prepArgs = [
        'studio/kinetic_puzzle/prepare_discord_audio.py',
        '--in-audio', opusPath,
        '--out-wav', resolvedRefAudio,
        '--start-sec', useDiscord ? '18.650' : '51.595',
        '--dur-sec', defaultDur,
        '--drop-sec', useDiscord ? '8.9060' : '11.3100',
      ];
      if (!useDiscord) prepArgs.push('--flat-dynamics');
      run('python3', prepArgs);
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
    const anc = isReplica && refTrackObj?.anchors
      ? refTrackObj.anchors
      : (useDiscord ? buildRefAudioAnchors(puzzleObj) : buildRugadaAudioAnchors(puzzleObj));
    const profileBpm = useDiscord ? 105.0 : 130.0;
    const dur = isReplica
      ? Number((refTrackObj.numFrames / (refTrackObj.fps || 30)).toFixed(4))
      : (anc.duration || audioDur);
    const beatObj = {
      bpm: (isReplica && refTrackObj?.bpm) ? refTrackObj.bpm : profileBpm,
      ...(!isReplica ? {
        beatDur: Number((60.0 / profileBpm).toFixed(7)),
        beatLocked: true,
      } : {}),
      track: args.refAudio ? refAudioArg : defaultWavName,
      duration: dur,
      source: isReplica
        ? 'reference_audio_extracted'
        : (useDiscord ? 'discord_remix_v12_viral_105bpm' : 'montagem_rugada_v13_raw_130bpm'),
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
