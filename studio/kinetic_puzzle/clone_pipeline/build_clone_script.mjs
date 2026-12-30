#!/usr/bin/env node
/**
 * studio/kinetic_puzzle/clone_pipeline/build_clone_script.mjs
 *
 * Stage 3 of the Pixel-Exact Chess Clone & Cross-Puzzle Retargeting Pipeline:
 *   --mode exact    : Compiles 100% frame-for-frame procedural clone script from exact_telemetry.json
 *                     (zero raw video pixels copied, zero third-party watermark!)
 *   --mode retarget : Retargets the extracted camera offset curves, breathing radial vignette,
 *                     2D slam blur profile, accent bars, Mistake editorial timing, and Batida audio
 *                     onto ANY new Stockfish-verified puzzle JSON.
 */
import fs from 'node:fs';
import path from 'node:path';
import { buildRetargetExactClonePayload } from './retarget_choreographer.mjs';

const FILES = 'abcdefgh';

function parseArgs(argv) {
  const args = {
    puzzle: null,
    telemetry: null,
    audioMeta: null,
    mode: 'exact',
    aspect: '1:1',
    pieceSet: 'neo_png',
    watermark: '',
    fxPack: 'none',
    out: null,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--puzzle') args.puzzle = argv[++i];
    else if (a === '--telemetry') args.telemetry = argv[++i];
    else if (a === '--audio-meta') args.audioMeta = argv[++i];
    else if (a === '--mode') args.mode = argv[++i];
    else if (a === '--aspect') args.aspect = argv[++i];
    else if (a === '--piece-set') args.pieceSet = argv[++i];
    else if (a === '--watermark') args.watermark = argv[++i];
    else if (a === '--fx-pack') args.fxPack = argv[++i];
    else if (a === '--out') args.out = argv[++i];
  }
  if (!args.puzzle || !args.telemetry || !args.out) {
    console.error('Usage: node build_clone_script.mjs --puzzle <p.json> --telemetry <t.json> [--audio-meta <a.json>] [--mode exact|retarget] [--aspect 1:1|9:16] [--fx-pack none|electric_cinema] --out <script.json>');
    process.exit(1);
  }
  return args;
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

function sqToBoardXY(sq, flipped = false) {
  const f = FILES.indexOf(sq[0]);
  const r = parseInt(sq[1], 10) - 1;
  return {
    x: (flipped ? (7 - f) : f) + 0.5,
    y: (flipped ? r : (7 - r)) + 0.5,
  };
}

function buildEventsFromTelemetry(puzzle, tel, fToT) {
  const mt = tel.moveTimings || {};
  const events = [];
  const cues = [];
  const mTrack = tel.mistakeTrack || {};
  const hardCutF = tel.hardCutFrame ?? 589;
  const numFrames = tel.numFrames ?? 601;
  const dur = fToT(numFrames);

  const preFallback = [[0, 4], [40, 43], [70, 76], [105, 110], [135, 140]];
  (puzzle.preludeMoves || []).forEach((mv, i) => {
    const rec = mt[`pre_${i}`];
    const [dfS, dfE] = preFallback[i] || [i * 30, i * 30 + 5];
    const fS = rec ? rec.startFrame : dfS;
    const fE = rec ? rec.landFrame : dfE;
    events.push({
      type: 'move',
      phase: 'prelude',
      t: fToT(fS),
      tMoveDur: fToT(Math.max(1, fE - fS)),
      san: mv.san,
      from: mv.from,
      to: mv.to,
      piece: mv.piece,
      color: mv.color,
      captured: mv.captured || null,
      promotion: mv.promotion || null,
      isPromotion: Boolean(mv.isPromotion),
      inCheck: Boolean(mv.inCheck),
      kingInCheckSq: mv.kingInCheckSq || null,
      classification: mv.classification || 'best',
      fenBefore: mv.fenBefore,
      fenAfter: mv.fenAfter,
    });
    cues.push({ t: fToT(fS), label: `prelude_${mv.san}` });
  });

  const miss = puzzle.missMove;
  if (miss) {
    const rec = mt.miss;
    const fS = rec ? rec.startFrame : 162;
    const fE = rec ? rec.landFrame : 164;
    events.push({
      type: 'miss',
      phase: 'miss',
      t: fToT(fS),
      tMoveDur: fToT(Math.max(1, fE - fS)),
      tEnd: fToT(282),
      san: miss.san,
      from: miss.from,
      to: miss.to,
      piece: miss.piece,
      color: miss.color,
      captured: miss.captured || null,
      promotion: miss.promotion || null,
      inCheck: Boolean(miss.inCheck),
      kingInCheckSq: miss.kingInCheckSq || null,
      classification: miss.classification || 'miss',
      fenBefore: miss.fenBefore,
      fenAfter: miss.fenAfter,
    });
    cues.push({ t: fToT(fS), label: `miss_${miss.san}` });

    events.push({
      type: 'mistakeMontage',
      tStart: fToT(mTrack.tStartFrame ?? 187),
      tEnd: fToT(mTrack.tEndFrame ?? 281),
      keyword: mTrack.keyword || puzzle.keyword || 'Mistake',
      cutFrames: mTrack.cutFrames || [],
      cutDur: 0.17,
    });
    const rw = mt.rewind;
    events.push({
      type: 'rewind',
      tStart: fToT(rw ? rw.startFrame : 181),
      tEnd: fToT(rw ? rw.landFrame : 216),
      from: miss.to,
      to: miss.from,
      piece: miss.piece,
      color: miss.color,
      fenBeforeMiss: miss.fenBefore,
    });
  }

  const br = puzzle.brilliantMove;
  if (br) {
    events.push({
      type: 'giantWindup',
      tStart: fToT(286),
      tEnd: fToT(320),
      from: br.from,
      to: br.to,
      piece: br.piece,
      color: br.color,
      corridorSquares: br.corridorSquares || [br.from, br.to],
      fen: br.fenBefore,
    });
    events.push({
      type: 'brilliantDrop',
      t: fToT(320),
      tEnd: fToT(410),
      san: br.san,
      from: br.from,
      to: br.to,
      piece: br.piece,
      color: br.color,
      captured: br.captured || null,
      inCheck: Boolean(br.inCheck),
      kingInCheckSq: br.kingInCheckSq || null,
      corridorSquares: br.corridorSquares || [br.from, br.to],
      fenBefore: br.fenBefore,
      fenAfter: br.fenAfter,
      pulseBeats: [338, 355, 373, 390].map(fToT),
    });
    cues.push({ t: fToT(320), label: `brilliant_${br.san}` });
  }

  const finFallback = [[410, 429], [434, 460], [481, 494], [498, 512], [516, 533], [536, 551]];
  (puzzle.finishMoves || []).forEach((fm, i) => {
    const rec = mt[`fin_${i}`];
    const [dfS, dfE] = finFallback[i] || [415 + i * 24, 429 + i * 24];
    const fS = rec ? rec.startFrame : dfS;
    const fE = rec ? rec.landFrame : dfE;
    const isMate = Boolean(fm.isCheckmate);
    events.push({
      type: 'move',
      phase: isMate ? 'mate' : 'finish',
      t: fToT(fS),
      tMoveDur: fToT(Math.max(1, fE - fS)),
      san: fm.san,
      from: fm.from,
      to: fm.to,
      piece: fm.piece,
      color: fm.color,
      captured: fm.captured || null,
      promotion: fm.promotion || null,
      isPromotion: Boolean(fm.isPromotion),
      promoMorphTime: fm.isPromotion ? fToT(555) : null,
      inCheck: Boolean(fm.inCheck),
      isCheckmate: isMate,
      kingInCheckSq: fm.kingInCheckSq || null,
      escapeSquares: fm.escapeSquares || [],
      classification: fm.classification || 'best',
      fenBefore: fm.fenBefore,
      fenAfter: fm.fenAfter,
    });
    cues.push({ t: fToT(fS), label: isMate ? `mate_${fm.san}` : `finish_${fm.san}` });
    if (isMate) {
      events.push({
        type: 'kingTopple',
        tStart: fToT(563),
        tEnd: dur,
        kingSq: fm.kingInCheckSq,
        kingColor: fm.color === 'w' ? 'b' : 'w',
      });
    }
  });

  events.sort((a, b) => (a.t ?? a.tStart ?? 0) - (b.t ?? b.tStart ?? 0));
  return { events, cues, hardCutT: fToT(hardCutF) };
}

function main() {
  const args = parseArgs(process.argv);
  const puzzle = JSON.parse(fs.readFileSync(args.puzzle, 'utf8'));
  const tel = JSON.parse(fs.readFileSync(args.telemetry, 'utf8'));
  const audioMeta = args.audioMeta && fs.existsSync(args.audioMeta)
    ? JSON.parse(fs.readFileSync(args.audioMeta, 'utf8'))
    : null;

  const fps = tel.fps || 30;
  let numFrames = tel.numFrames || 601;
  let dur = Number((numFrames / fps).toFixed(4));
  const width = 1080;
  const height = args.aspect === '9:16' ? 1920 : 1080;
  const flipped = puzzle.perspective === 'b';
  const fToT = (f) => Number((f / fps).toFixed(4));

  let scriptObj;
  if (args.mode === 'retarget') {
    const ret = buildRetargetExactClonePayload(puzzle, tel, fps, args.fxPack, audioMeta, args.aspect);
    numFrames = ret.numFrames;
    dur = Number((numFrames / fps).toFixed(4));
    scriptObj = {
      meta: {
        template: 'kinetic_puzzle_edit.html',
        mode: 'kinetic_puzzle',
        style: 'exact_clone',
        cloneMode: 'retarget',
        fxPack: args.fxPack !== 'none' ? args.fxPack : undefined,
        aspect: args.aspect,
        pieceSet: args.pieceSet,
        width,
        height,
        fps,
        numFrames,
        duration: dur,
        fullBleedBoard: true,
        flipped,
        watermark: args.watermark || '',
        title: puzzle.title,
        puzzleId: puzzle.id,
        family: puzzle.family,
        verifiedBy: puzzle.verifiedBy,
      },
      music: {
        bpm: 137.2,
        track: audioMeta?.out_wav || 'out/kinetic_exact_clone_v1_batida_audio.wav',
        dropTime: fToT(ret.dropF),
      },
      palette: tel.palette,
      puzzle,
      cameraFrames: ret.cameraFrames,
      hardCameraCuts: [],
      exactClone: ret.exactClone,
      events: ret.events,
      shakes: [],
      whipFlashes: [],
      accentBarSpans: [],
      hyperNeon: null,
      hardCutEnd: { tCut: ret.hardCutT },
      previewTimes: ret.previewTimes,
      boardSegments: [
        { tStart: 0.0, tEnd: fToT(149), tier: 'story', san: puzzle.preludeMoves?.[0]?.san || '' },
        { tStart: fToT(149), tEnd: fToT(ret.dropF), tier: 'story', san: puzzle.missMove?.san || '', calloutPill: puzzle.keyword || 'Mistake' },
        { tStart: fToT(ret.dropF), tEnd: fToT(ret.mateF), tier: 'story', san: puzzle.brilliantMove?.san || '', superImpact: true },
        { tStart: fToT(ret.mateF), tEnd: dur, tier: 'story', san: puzzle.finishMoves?.[puzzle.finishMoves.length - 1]?.san || '', gameEnd: true },
      ],
      timeline: [{ tStart: 0.0, tEnd: dur, mode: 'kinetic_puzzle' }],
      qaAnchors: {
        drops: [{ t: fToT(ret.dropF), label: 'brilliant_drop', minRmsRatio: 1.25 }],
        beatAlignedCues: ret.cues.slice(0, 20),
        allowedHolds: [{ tStart: ret.hardCutT, tEnd: dur }],
        cutaways: [],
      },
    };
  } else {
    // EXACT CLONE mode: frame-exact FEN map from measured moveTimings + exact telemetry
    const mt = tel.moveTimings || {};
    const land = (k, def) => (mt[k]?.landFrame != null ? mt[k].landFrame : def);
    const finMvs = puzzle.finishMoves || [];
    const buildPreMorphFen = (fm) => {
      const rows = fm.fenAfter.split(' ')[0].split('/');
      const grid = [];
      for (const r of rows) {
        const line = [];
        for (const ch of r) {
          if (ch >= '1' && ch <= '8') for (let k = 0; k < parseInt(ch, 10); k++) line.push('');
          else line.push(ch);
        }
        grid.push(line);
      }
      const bx = FILES.indexOf(fm.to[0]);
      const by = 8 - parseInt(fm.to[1], 10);
      grid[by][bx] = fm.color === 'w' ? fm.piece.toUpperCase() : fm.piece.toLowerCase();
      return grid.map((line) => {
        let s = ''; let em = 0;
        for (const c of line) {
          if (!c) em++;
          else { if (em) { s += em; em = 0; } s += c; }
        }
        if (em) s += em;
        return s;
      }).join('/') + ' b - - 0 1';
    };
    const lastFin = finMvs[finMvs.length - 1];
    const preMorphFen = lastFin?.isPromotion ? buildPreMorphFen(lastFin) : (lastFin?.fenAfter || puzzle.finalFen);

    const fenByFrame = tel.fenByFrame || (() => {
      const m = {};
      for (let f = 0; f < numFrames; f++) {
        if (f < land('pre_0', 36)) m[String(f)] = puzzle.startFen;
        else if (f < land('pre_1', 66)) m[String(f)] = puzzle.preludeMoves[0].fenAfter;
        else if (f < land('pre_2', 96)) m[String(f)] = puzzle.preludeMoves[1].fenAfter;
        else if (f < land('pre_3', 128)) m[String(f)] = puzzle.preludeMoves[2].fenAfter;
        else if (f < land('pre_4', 148)) m[String(f)] = puzzle.preludeMoves[3].fenAfter;
        else if (f < land('miss', 178)) m[String(f)] = puzzle.preludeMoves[4].fenAfter;
        else if (f < land('rewind', 216)) m[String(f)] = puzzle.missMove.fenAfter;
        else if (f < 320) m[String(f)] = puzzle.missMove.fenBefore;
        else if (f < land('fin_0', 429)) m[String(f)] = puzzle.brilliantMove.fenAfter;
        else if (f < land('fin_1', 460)) m[String(f)] = finMvs[0].fenAfter;
        else if (f < land('fin_2', 494)) m[String(f)] = finMvs[1].fenAfter;
        else if (f < land('fin_3', 512)) m[String(f)] = finMvs[2].fenAfter;
        else if (f < land('fin_4', 533)) m[String(f)] = finMvs[3].fenAfter;
        else if (f < land('fin_5', 551)) m[String(f)] = finMvs[4].fenAfter;
        else if (f < 555) m[String(f)] = preMorphFen;
        else m[String(f)] = lastFin.fenAfter;
      }
      return m;
    })();

    const built = buildEventsFromTelemetry(puzzle, tel, fToT);
    scriptObj = {
      meta: {
        template: 'kinetic_puzzle_edit.html',
        mode: 'kinetic_puzzle',
        style: 'exact_clone',
        cloneMode: 'exact',
        aspect: args.aspect,
        pieceSet: args.pieceSet,
        width,
        height,
        fps,
        duration: dur,
        fullBleedBoard: true,
        flipped,
        watermark: args.watermark || '',
        title: puzzle.title,
        puzzleId: puzzle.id,
        family: puzzle.family,
        verifiedBy: puzzle.verifiedBy,
      },
      music: {
        bpm: 103.07,
        track: audioMeta?.out_wav || 'out/kinetic_exact_clone_v1_batida_audio.wav',
        dropTime: fToT(320),
      },
      palette: tel.palette,
      puzzle,
      cameraFrames: tel.cameraFrames,
      hardCameraCuts: tel.hardCameraCuts || [],
      exactClone: {
        mode: 'exact',
        pieceOffsetY: tel.pieceOffsetY ?? -1.0,
        fenByFrame,
        hiddenSquaresByFrame: tel.hiddenSquaresByFrame || {},
        pieceTracks: tel.pieceTracks || {},
        squareFxFrames: tel.squareFxFrames || {},
        badgeFrames: tel.badgeFrames || {},
        lightingFrames: tel.lightingFrames || {},
        blurFrames: tel.blurFrames || {},
        barFrames: tel.barFrames || {},
        mistakeTrack: tel.mistakeTrack || {},
        outroFrames: tel.outroFrames || {},
      },
      events: built.events,
      shakes: [],
      whipFlashes: [],
      accentBarSpans: [],
      hyperNeon: null,
      hardCutEnd: { tCut: built.hardCutT },
      previewTimes: [0.0, 0.5, 1.0, 2.0, 3.0, 5.93, 7.67, 10.63, 11.17, 15.83, 17.5, 19.6],
      boardSegments: [
        { tStart: 0.0, tEnd: fToT(163), tier: 'story', san: puzzle.preludeMoves[0]?.san || '' },
        { tStart: fToT(163), tEnd: fToT(320), tier: 'story', san: puzzle.missMove?.san || '', calloutPill: puzzle.keyword || 'Mistake' },
        { tStart: fToT(320), tEnd: fToT(537), tier: 'story', san: puzzle.brilliantMove?.san || '', superImpact: true },
        { tStart: fToT(537), tEnd: dur, tier: 'story', san: lastFin?.san || '', gameEnd: true },
      ],
      timeline: [{ tStart: 0.0, tEnd: dur, mode: 'kinetic_puzzle' }],
      qaAnchors: {
        drops: [{ t: fToT(320), label: 'brilliant_drop', minRmsRatio: 1.25 }],
        beatAlignedCues: built.cues.slice(0, 20),
        allowedHolds: [{ tStart: built.hardCutT, tEnd: dur }],
        cutaways: [],
      },
    };
  }

  fs.mkdirSync(path.dirname(path.resolve(args.out)), { recursive: true });
  fs.writeFileSync(args.out, JSON.stringify(scriptObj));
  const kb = (fs.statSync(args.out).size / 1024).toFixed(1);
  console.log(`[build_clone_script] Wrote ${args.mode} script (${width}x${height}, ${dur}s, ${numFrames}f) -> ${args.out} (${kb} KB)`);
}

main();
