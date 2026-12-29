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
    else if (a === '--out') args.out = argv[++i];
  }
  if (!args.puzzle || !args.telemetry || !args.out) {
    console.error('Usage: node build_clone_script.mjs --puzzle <p.json> --telemetry <t.json> [--audio-meta <a.json>] [--mode exact|retarget] [--aspect 1:1|9:16] --out <script.json>');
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

function buildRetargetExactClonePayload(puzzle, tel, fps) {
  const N = tel.numFrames || 601;
  const flipped = puzzle.perspective === 'b';
  const srcCams = tel.cameraFrames || [];
  const srcPreMvs = puzzle.preludeMoves || [];
  const srcFinMvs = puzzle.finishMoves || [];
  const miss = puzzle.missMove;
  const br = puzzle.brilliantMove;

  // Build dynamic FEN-switch & move-window table across the 601-frame Batida blueprint
  const preN = Math.max(1, srcPreMvs.length);
  const preBounds = Array.from({ length: preN }, (_, i) => Math.round((i * 163) / preN));
  const finN = Math.max(1, srcFinMvs.length);
  const finBounds = Array.from({ length: finN }, (_, i) => Math.round(415 + (i * (555 - 415)) / finN));

  // Reference anchor squares used to extract relative (zoom, tilt, pan) offset curve
  const getTargetPtForFrame = (f) => {
    if (f < 10) return { x: 4.0, y: 4.0, refZoom: 0.936 };
    if (f < 163) {
      let idx = 0;
      for (let i = 0; i < preN; i++) if (f >= preBounds[i]) idx = i;
      const pt = sqToBoardXY(srcPreMvs[idx].to, flipped);
      return { x: pt.x, y: pt.y, refZoom: 1.85 };
    }
    if (f < 286) return { x: 4.0, y: 4.0, refZoom: 1.0 };
    if (f < 320 && br) {
      const p0 = sqToBoardXY(br.from, flipped);
      const p1 = sqToBoardXY(br.to, flipped);
      return { x: (p0.x + p1.x) * 0.5, y: (p0.y + p1.y) * 0.5, refZoom: 1.65 };
    }
    if (f < 415 && br) {
      const pt = sqToBoardXY(br.to, flipped);
      return { x: pt.x, y: pt.y, refZoom: 1.65 };
    }
    if (f < 555) {
      let idx = 0;
      for (let i = 0; i < finN; i++) if (f >= finBounds[i]) idx = i;
      const pt = sqToBoardXY(srcFinMvs[idx].to, flipped);
      return { x: pt.x, y: pt.y, refZoom: 1.85 };
    }
    const last = srcFinMvs[finN - 1];
    const kSq = last?.kingInCheckSq || last?.to || 'e5';
    const pt = sqToBoardXY(kSq, flipped);
    const p = clamp((f - 555) / 33, 0, 1);
    return { x: lerp(pt.x, 4.0, p * 0.6), y: lerp(pt.y, 4.0, p * 0.6), refZoom: lerp(1.5, 0.96, p) };
  };

  const clampSafe = (x, y, z) => {
    if (z <= 1.05) return { fx: 4.0, fy: 4.0 };
    const half = 4.0 / z;
    return {
      fx: clamp(x, half * 0.85, 8.0 - half * 0.85),
      fy: clamp(y, half * 0.85, 8.0 - half * 0.85),
    };
  };

  const cameraFrames = [];
  const fenByFrame = {};
  const squareFxFrames = {};
  const badgeFrames = {};
  const pieceTracks = {};
  const hiddenSquaresByFrame = {};
  const events = [];
  const cues = [];
  const fToT = (f) => Number((f / fps).toFixed(4));

  // Prelude
  srcPreMvs.forEach((mv, i) => {
    const fS = preBounds[i];
    const fEnd = i + 1 < preN ? preBounds[i + 1] : 163;
    const fDur = Math.min(8, Math.max(4, Math.floor((fEnd - fS) * 0.25)));
    events.push({
      type: 'move', phase: 'prelude', t: fToT(fS), tMoveDur: fToT(fDur),
      san: mv.san, from: mv.from, to: mv.to, piece: mv.piece, color: mv.color,
      captured: mv.captured || null, promotion: mv.promotion || null, inCheck: Boolean(mv.inCheck),
      classification: mv.classification || 'best', fenBefore: mv.fenBefore, fenAfter: mv.fenAfter,
    });
    cues.push({ t: fToT(fS), label: `prelude_${mv.san}` });
  });

  if (miss) {
    events.push({
      type: 'miss', phase: 'miss', t: fToT(163), tMoveDur: fToT(5), tEnd: fToT(282),
      san: miss.san, from: miss.from, to: miss.to, piece: miss.piece, color: miss.color,
      inCheck: Boolean(miss.inCheck), kingInCheckSq: miss.kingInCheckSq || null,
      classification: miss.classification || 'miss', fenBefore: miss.fenBefore, fenAfter: miss.fenAfter,
    });
    cues.push({ t: fToT(163), label: `miss_${miss.san}` });
    events.push({ type: 'mistakeMontage', tStart: fToT(tel.mistakeTrack?.tStartFrame ?? 187), tEnd: fToT(tel.mistakeTrack?.tEndFrame ?? 281), keyword: puzzle.keyword || 'Mistake', cutFrames: tel.mistakeTrack?.cutFrames || [] });
    events.push({ type: 'rewind', tStart: fToT(281), tEnd: fToT(286), from: miss.to, to: miss.from, piece: miss.piece, color: miss.color, fenBeforeMiss: miss.fenBefore });
  }
  if (br) {
    events.push({ type: 'giantWindup', tStart: fToT(286), tEnd: fToT(320), from: br.from, to: br.to, piece: br.piece, color: br.color, corridorSquares: br.corridorSquares || [br.from, br.to], fen: br.fenBefore });
    events.push({ type: 'brilliantDrop', t: fToT(320), tEnd: fToT(415), san: br.san, from: br.from, to: br.to, piece: br.piece, color: br.color, captured: br.captured || null, inCheck: Boolean(br.inCheck), kingInCheckSq: br.kingInCheckSq || null, fenBefore: br.fenBefore, fenAfter: br.fenAfter, pulseBeats: [338, 355, 373, 390].map(fToT) });
    cues.push({ t: fToT(320), label: `brilliant_${br.san}` });
  }
  srcFinMvs.forEach((fm, i) => {
    const fS = finBounds[i];
    const fNext = i + 1 < finN ? finBounds[i + 1] : 555;
    const fDur = Math.min(7, Math.max(4, Math.floor((fNext - fS) * 0.25)));
    events.push({
      type: 'move', phase: fm.isCheckmate ? 'mate' : 'finish', t: fToT(fS), tMoveDur: fToT(fDur),
      san: fm.san, from: fm.from, to: fm.to, piece: fm.piece, color: fm.color,
      captured: fm.captured || null, promotion: fm.promotion || null, inCheck: Boolean(fm.inCheck),
      isCheckmate: Boolean(fm.isCheckmate), kingInCheckSq: fm.kingInCheckSq || null,
      classification: fm.classification || 'best', fenBefore: fm.fenBefore, fenAfter: fm.fenAfter,
    });
    cues.push({ t: fToT(fS), label: fm.isCheckmate ? `mate_${fm.san}` : `finish_${fm.san}` });
    if (fm.isCheckmate) {
      events.push({ type: 'kingTopple', tStart: fToT(563), tEnd: fToT(N), kingSq: fm.kingInCheckSq, kingColor: fm.color === 'w' ? 'b' : 'w' });
    }
  });

  const clsColor = (cls) => {
    switch (cls) {
      case 'best': return [80, 202, 81];
      case 'great': return [154, 170, 237];
      case 'inaccuracy': return [248, 239, 131];
      case 'mistake': return [242, 165, 68];
      case 'miss': return [245, 138, 140];
      case 'brilliant': return [82, 208, 207];
      case 'forced': return [162, 178, 164];
      default: return [104, 226, 110];
    }
  };

  for (let f = 0; f < N; f++) {
    const srcC = srcCams[Math.min(f, srcCams.length - 1)] || { zoom: 1.0, tiltDeg: 0.0, fx: 4.0, fy: 4.0 };
    const tgt = getTargetPtForFrame(f);
    // Preserve REF tilt rhythm & relative zoom wave around target square!
    const z = f < 10 || (f >= 185 && f < 285) ? srcC.zoom : clamp(srcC.zoom * 0.90, 0.85, 2.35);
    const sf = clampSafe(tgt.x, tgt.y, z);
    cameraFrames.push({
      f,
      zoom: Number(z.toFixed(5)),
      tiltDeg: Number((srcC.tiltDeg || 0).toFixed(4)),
      fx: Number(sf.fx.toFixed(5)),
      fy: Number(sf.fy.toFixed(5)),
      score: 1.0,
      src: 'retarget',
    });

    if (tel.outroFrames?.[String(f)] !== undefined) continue;

    let activeFen = puzzle.startFen;
    let hls = [];
    let bgs = [];
    if (f < 163) {
      let idx = 0;
      for (let i = 0; i < preN; i++) if (f >= preBounds[i]) idx = i;
      const mv = srcPreMvs[idx];
      const fS = preBounds[idx];
      activeFen = f >= fS + 3 ? mv.fenAfter : mv.fenBefore;
      const [r, g, b] = clsColor(mv.classification);
      hls = [{ sq: mv.from, r, g, b, alpha: 0.42, glowPx: 6 }, { sq: mv.to, r, g, b, alpha: 0.78, glowPx: 14 }];
      if (f >= fS + 6) bgs = [{ sq: mv.to, cls: mv.classification || 'best', side: sqToBoardXY(mv.to, flipped).x >= 6.5 ? 'left' : 'right', alpha: 1.0, scale: 1.0 }];
      if (f >= fS && f < fS + 5) {
        const p0 = sqToBoardXY(mv.from, flipped);
        const p1 = sqToBoardXY(mv.to, flipped);
        const u = 0.5 - 0.5 * Math.cos(Math.PI * clamp((f - fS) / 5.0, 0, 1));
        const code = (mv.color === 'w' ? 'w' : 'b') + mv.piece.toUpperCase();
        hiddenSquaresByFrame[String(f)] = [mv.from, mv.to];
        pieceTracks[String(f)] = [{ code, x: lerp(p0.x, p1.x, u), y: lerp(p0.y, p1.y, u), scale: 1.0, rotDeg: 0.0, alpha: 1.0 }];
      }
    } else if (f < 286 && miss) {
      activeFen = f >= 282 ? miss.fenBefore : miss.fenAfter;
      hls = [{ sq: miss.from, r: 245, g: 138, b: 140, alpha: 0.40, glowPx: 8 }, { sq: miss.to, r: 245, g: 138, b: 140, alpha: 0.78, glowPx: 16 }];
      if (miss.kingInCheckSq) hls.push({ sq: miss.kingInCheckSq, r: 235, g: 92, b: 96, alpha: 0.80, glowPx: 18 });
      if (f >= 170 && f < 282) bgs = [{ sq: miss.to, cls: miss.classification || 'miss', side: 'right', alpha: 1.0, scale: 1.0 }];
    } else if (f < 320 && br) {
      activeFen = br.fenBefore;
      hls = (br.corridorSquares || [br.from, br.to]).map((sq) => ({ sq, r: 82, g: 208, b: 207, alpha: 0.55, glowPx: 14 }));
      const p0 = sqToBoardXY(br.from, flipped);
      const p1 = sqToBoardXY(br.to, flipped);
      const wp = clamp((f - 286) / 34.0, 0, 1);
      const code = (br.color === 'w' ? 'w' : 'b') + br.piece.toUpperCase();
      hiddenSquaresByFrame[String(f)] = [br.from];
      pieceTracks[String(f)] = [{ code, x: lerp(p0.x, p1.x, wp), y: lerp(p0.y, p1.y, wp), scale: 1.0 + 1.15 * Math.sin(wp * Math.PI), rotDeg: lerp(-50, 75, wp), alpha: 1.0 }];
    } else if (f < 415 && br) {
      activeFen = br.fenAfter;
      hls = [{ sq: br.to, r: 82, g: 208, b: 207, alpha: 0.82, glowPx: 22 }];
      if (br.kingInCheckSq) hls.push({ sq: br.kingInCheckSq, r: 235, g: 98, b: 102, alpha: 0.82, glowPx: 22 });
      bgs = [{ sq: br.to, cls: 'brilliant', side: sqToBoardXY(br.to, flipped).x >= 4.0 ? 'left' : 'right', alpha: 1.0, scale: 1.0 }];
    } else {
      let idx = 0;
      for (let i = 0; i < finN; i++) if (f >= finBounds[i]) idx = i;
      const fm = srcFinMvs[idx];
      const fS = finBounds[idx];
      activeFen = f >= fS + 3 ? fm.fenAfter : fm.fenBefore;
      const [r, g, b] = clsColor(fm.classification);
      hls = [{ sq: fm.to, r, g, b, alpha: 0.80, glowPx: 18 }];
      if (fm.inCheck && fm.kingInCheckSq) hls.push({ sq: fm.kingInCheckSq, r: 224, g: 72, b: 72, alpha: 0.82, glowPx: 18 });
      if (f >= fS + 4) bgs = [{ sq: fm.to, cls: fm.classification || 'best', side: sqToBoardXY(fm.to, flipped).x >= 6.0 ? 'left' : 'right', alpha: 1.0, scale: 1.0 }];
      if (fm.isCheckmate && f >= 563 && fm.kingInCheckSq) {
        const kPt = sqToBoardXY(fm.kingInCheckSq, flipped);
        const tp = clamp((f - 563) / 10.0, 0, 1);
        const kCode = (fm.color === 'w' ? 'b' : 'w') + 'K';
        hiddenSquaresByFrame[String(f)] = [fm.kingInCheckSq];
        pieceTracks[String(f)] = [{ code: kCode, x: kPt.x, y: kPt.y, scale: lerp(1.0, 0.94, tp), rotDeg: lerp(0, 95, tp), alpha: 1.0 }];
      }
    }
    fenByFrame[String(f)] = activeFen;
    if (hls.length) squareFxFrames[String(f)] = hls;
    if (bgs.length) badgeFrames[String(f)] = bgs;
  }

  return {
    events,
    cues,
    hardCutT: fToT(tel.hardCutFrame ?? 589),
    exactClone: {
      mode: 'retarget',
      pieceOffsetY: tel.pieceOffsetY ?? -1.0,
      fenByFrame,
      hiddenSquaresByFrame,
      pieceTracks,
      squareFxFrames,
      badgeFrames,
      lightingFrames: tel.lightingFrames || {},
      blurFrames: tel.blurFrames || {},
      barFrames: tel.barFrames || {},
      mistakeTrack: { ...(tel.mistakeTrack || {}), keyword: puzzle.keyword || 'Mistake' },
      outroFrames: tel.outroFrames || {},
    },
    cameraFrames,
  };
}

function main() {
  const args = parseArgs(process.argv);
  const puzzle = JSON.parse(fs.readFileSync(args.puzzle, 'utf8'));
  const tel = JSON.parse(fs.readFileSync(args.telemetry, 'utf8'));
  const audioMeta = args.audioMeta && fs.existsSync(args.audioMeta)
    ? JSON.parse(fs.readFileSync(args.audioMeta, 'utf8'))
    : null;

  const fps = tel.fps || 30;
  const numFrames = tel.numFrames || 601;
  const dur = Number((numFrames / fps).toFixed(4));
  const width = 1080;
  const height = args.aspect === '9:16' ? 1920 : 1080;
  const flipped = puzzle.perspective === 'b';
  const fToT = (f) => Number((f / fps).toFixed(4));

  let scriptObj;
  if (args.mode === 'retarget') {
    const ret = buildRetargetExactClonePayload(puzzle, tel, fps);
    scriptObj = {
      meta: {
        template: 'kinetic_puzzle_edit.html',
        mode: 'kinetic_puzzle',
        style: 'exact_clone',
        cloneMode: 'retarget',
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
      cameraFrames: ret.cameraFrames,
      hardCameraCuts: tel.hardCameraCuts || [],
      exactClone: ret.exactClone,
      events: ret.events,
      shakes: [],
      whipFlashes: [],
      accentBarSpans: [],
      hyperNeon: null,
      hardCutEnd: { tCut: ret.hardCutT },
      previewTimes: [0.0, 1.0, 2.0, 3.0, 4.9, 5.9, 7.2, 9.8, 10.67, 11.2, 15.8, 19.0],
      boardSegments: [
        { tStart: 0.0, tEnd: fToT(163), tier: 'story', san: puzzle.preludeMoves?.[0]?.san || '' },
        { tStart: fToT(163), tEnd: fToT(320), tier: 'story', san: puzzle.missMove?.san || '', calloutPill: puzzle.keyword || 'Mistake' },
        { tStart: fToT(320), tEnd: fToT(537), tier: 'story', san: puzzle.brilliantMove?.san || '', superImpact: true },
        { tStart: fToT(537), tEnd: dur, tier: 'story', san: puzzle.finishMoves?.[puzzle.finishMoves.length - 1]?.san || '', gameEnd: true },
      ],
      timeline: [{ tStart: 0.0, tEnd: dur, mode: 'kinetic_puzzle' }],
      qaAnchors: {
        drops: [{ t: fToT(320), label: 'brilliant_drop', minRmsRatio: 1.25 }],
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
