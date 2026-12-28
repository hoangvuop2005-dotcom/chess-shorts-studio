#!/usr/bin/env node
/**
 * studio/kinetic_puzzle/generate_puzzles.mjs
 *
 * Stockfish 19 (depth >= 20, MultiPV 2) Verified Puzzle Generator for Kinetic Puzzle Shorts.
 * Supports:
 *   --preset replica
 *   --auto --family <rook_selfblock_race|queen_decoy_smother|backrank_deflection_sac|clearance_promotion_sac|random>
 *   --seed <N>  --depth <20+>  --batch <B>  --out <path.json>
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');
const SF_BIN = path.join(REPO_ROOT, 'bin/stockfish19');

const FILES = 'abcdefgh';
const FAMILIES = [
  'rook_selfblock_race',
  'queen_decoy_smother',
  'backrank_deflection_sac',
  'clearance_promotion_sac',
];

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mirrorFile(sq) {
  const f = FILES.indexOf(sq[0]);
  return FILES[7 - f] + sq[1];
}

function sqToCoords(sq) {
  return { f: FILES.indexOf(sq[0]), r: parseInt(sq[1], 10) - 1 };
}

function coordsToSq(f, r) {
  if (f < 0 || f > 7 || r < 0 || r > 7) return null;
  return FILES[f] + String(r + 1);
}

function getCorridorSquares(fromSq, toSq, pieceType, fullLine = false) {
  const a = sqToCoords(fromSq);
  const b = sqToCoords(toSq);
  const df = Math.sign(b.f - a.f);
  const dr = Math.sign(b.r - a.r);
  const sqs = [];
  if (pieceType === 'n' || (df === 0 && dr === 0)) return [fromSq, toSq];
  if (fullLine) {
    let f = a.f, r = a.r;
    while (f - df >= 0 && f - df <= 7 && r - dr >= 0 && r - dr <= 7) {
      f -= df; r -= dr;
    }
    while (f >= 0 && f <= 7 && r >= 0 && r <= 7) {
      sqs.push(coordsToSq(f, r));
      f += df; r += dr;
    }
    return sqs;
  }
  let f = a.f, r = a.r;
  while (true) {
    sqs.push(coordsToSq(f, r));
    if (f === b.f && r === b.r) break;
    f += df; r += dr;
  }
  return sqs;
}

function getMateEscapeGlow(chess, matedColor) {
  const board = chess.board();
  let kingSq = null;
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const p = board[r][f];
      if (p && p.type === 'k' && p.color === matedColor) {
        kingSq = p.square;
      }
    }
  }
  if (!kingSq) return { matedKingSq: null, escapeSquares: [] };
  const c = sqToCoords(kingSq);
  const esc = [kingSq];
  for (let dr = -1; dr <= 1; dr++) {
    for (let df = -1; df <= 1; df++) {
      if (df === 0 && dr === 0) continue;
      const sq = coordsToSq(c.f + df, c.r + dr);
      if (sq) {
        const piece = chess.get(sq);
        // Highlight empty squares adjacent to the mated king + king square itself
        if (!piece) esc.push(sq);
      }
    }
  }
  return { matedKingSq: kingSq, escapeSquares: esc };
}

class StockfishEngine {
  constructor(binPath) {
    this.proc = spawn(binPath, [], { stdio: ['pipe', 'pipe', 'pipe'] });
    this.buf = '';
    this.ready = false;
    this.waiter = null;
    this.lines = [];
    this.proc.stdout.on('data', (chunk) => {
      this.buf += chunk.toString();
      const parts = this.buf.split('\n');
      this.buf = parts.pop();
      for (const raw of parts) {
        const line = raw.trim();
        if (!line) continue;
        if (this.waiter) {
          this.waiter(line);
        }
      }
    });
    this.proc.on('error', (err) => {
      if (this.waiter) this.waiter('__ERROR__:' + err.message);
    });
  }

  async init() {
    await this._cmd('uci', (l) => l === 'uciok');
    this.proc.stdin.write('setoption name Threads value 2\n');
    this.proc.stdin.write('setoption name Hash value 128\n');
    await this._cmd('isready', (l) => l === 'readyok');
    this.ready = true;
  }

  _cmd(cmd, doneFn) {
    return new Promise((resolve, reject) => {
      const collected = [];
      this.waiter = (line) => {
        if (line.startsWith('__ERROR__:')) {
          this.waiter = null;
          return reject(new Error(line));
        }
        collected.push(line);
        if (doneFn(line)) {
          this.waiter = null;
          resolve(collected);
        }
      };
      this.proc.stdin.write(cmd + '\n');
    });
  }

  async analyze(fen, depth = 20, multiPv = 2) {
    this.proc.stdin.write(`setoption name MultiPV value ${multiPv}\n`);
    await this._cmd('isready', (l) => l === 'readyok');
    const lines = await this._cmd(`position fen ${fen}\ngo depth ${depth}`, (l) => l.startsWith('bestmove '));
    const bestLine = lines.find((l) => l.startsWith('bestmove ')) || '';
    const bestmove = bestLine.split(/\s+/)[1] || null;
    const byPv = new Map();
    for (const l of lines) {
      if (!l.startsWith('info ') || !l.includes(' pv ') || !l.includes(' score ')) continue;
      const dM = l.match(/\bdepth (\d+)\b/);
      const mpM = l.match(/\bmultipv (\d+)\b/);
      const scM = l.match(/\bscore (cp|mate) (-?\d+)\b/);
      const pvM = l.match(/\bpv (.+)$/);
      if (!dM || !scM || !pvM) continue;
      const dVal = parseInt(dM[1], 10);
      const mp = mpM ? parseInt(mpM[1], 10) : 1;
      const prev = byPv.get(mp);
      if (!prev || dVal >= prev.depth) {
        byPv.set(mp, {
          multipv: mp,
          depth: dVal,
          scoreType: scM[1],
          scoreVal: parseInt(scM[2], 10),
          pv: pvM[1].trim().split(/\s+/),
        });
      }
    }
    const pvs = [...byPv.values()].sort((a, b) => a.multipv - b.multipv);
    return { bestmove, pvs };
  }

  close() {
    try {
      this.proc.stdin.write('quit\n');
    } catch {}
    try { this.proc.kill('SIGTERM'); } catch {}
  }
}

function fmtScore(pvEntry, turnColor) {
  if (!pvEntry) return null;
  // Stockfish scores are always from side-to-move POV
  const sign = turnColor === 'w' ? 1 : -1;
  return {
    moverType: pvEntry.scoreType,
    moverVal: pvEntry.scoreVal,
    whiteType: pvEntry.scoreType,
    whiteVal: pvEntry.scoreVal * sign,
  };
}

function scoreBeats(a, b) {
  if (!a) return false;
  if (!b) return true;
  if (a.moverType === 'mate' && b.moverType === 'mate') {
    if (a.moverVal > 0 && b.moverVal > 0) return a.moverVal < b.moverVal;
    if (a.moverVal < 0 && b.moverVal < 0) return a.moverVal < b.moverVal;
    return a.moverVal > b.moverVal;
  }
  if (a.moverType === 'mate') return a.moverVal > 0;
  if (b.moverType === 'mate') return b.moverVal < 0;
  return a.moverVal > b.moverVal;
}

function scoreToCpApprox(sc) {
  if (!sc) return 0;
  if (sc.moverType === 'mate') return sc.moverVal > 0 ? 10000 - sc.moverVal * 100 : -10000 - sc.moverVal * 100;
  return sc.moverVal;
}

function uciOf(mv) {
  return mv.from + mv.to + (mv.promotion || '');
}

async function verifyAndBuildPuzzle(sf, spec, depth) {
  const chess = new Chess(spec.startFen);
  const startFen = chess.fen();
  const preludeOut = [];

  for (let i = 0; i < spec.preludeMoves.length; i++) {
    const raw = spec.preludeMoves[i];
    const sanInput = typeof raw === 'string' ? raw : raw.san;
    const preFen = chess.fen();
    const legalCount = chess.moves().length;
    const turn = chess.turn();
    const res = await sf.analyze(preFen, Math.min(depth, spec.preludeDepth || depth), 2);
    const mv = chess.move(sanInput);
    if (!mv) throw new Error(`Illegal prelude move '${sanInput}' at FEN ${preFen}`);
    const bestPv = res.pvs[0];
    const isBest = res.bestmove === uciOf(mv);
    let cls = 'best';
    if (typeof raw === 'object' && raw.cls) {
      cls = raw.cls;
    } else if (legalCount === 1) {
      cls = 'forced';
    } else if (isBest) {
      cls = mv.san.startsWith('K') && i > 0 ? 'great' : 'best';
    } else {
      cls = 'inaccuracy';
    }
    preludeOut.push({
      san: mv.san,
      from: mv.from,
      to: mv.to,
      piece: mv.piece,
      color: mv.color,
      captured: mv.captured || null,
      promotion: mv.promotion || null,
      inCheck: chess.inCheck(),
      fenBefore: preFen,
      fenAfter: chess.fen(),
      classification: cls,
      sfBest: res.bestmove,
      evalBefore: fmtScore(bestPv, turn),
      isPromotion: Boolean(mv.promotion),
      kingInCheckSq: chess.inCheck() ? getMateEscapeGlow(chess, chess.turn()).matedKingSq : null,
    });
  }

  // Critical position: verify brilliantMove is uniquely winning forced mate
  const critFen = chess.fen();
  const critTurn = chess.turn();
  const critRes = await sf.analyze(critFen, depth, 2);
  const pv1 = critRes.pvs[0];
  const pv2 = critRes.pvs[1] || null;
  if (!pv1 || pv1.scoreType !== 'mate' || pv1.scoreVal <= 0) {
    throw new Error(`Critical position not forced mate for ${spec.id}: ${JSON.stringify(pv1)}`);
  }

  // Verify tempting missMove ruins the forced mate
  const cMiss = new Chess(critFen);
  const missMv = cMiss.move(spec.missMove);
  if (!missMv) throw new Error(`Illegal missMove '${spec.missMove}' at ${critFen}`);
  const missEvalRes = await sf.analyze(cMiss.fen(), depth, 1);
  // After missMove it's opponent's turn; negate opponent score for mover POV
  const oppBest = missEvalRes.pvs[0];
  const missAfterMover = oppBest
    ? {
        moverType: oppBest.scoreType,
        moverVal: -oppBest.scoreVal,
      }
    : { moverType: 'cp', moverVal: 0 };
  const missRuinsMate =
    missAfterMover.moverType === 'cp'
      ? missAfterMover.moverVal < 400
      : missAfterMover.moverVal < 0 || missAfterMover.moverVal > pv1.scoreVal + 2;
  if (!missRuinsMate) {
    throw new Error(`missMove '${spec.missMove}' did not ruin mate cleanly (${JSON.stringify(missAfterMover)})`);
  }

  const refutationLine = [];
  if (oppBest?.pv?.length) {
    const rc = new Chess(cMiss.fen());
    for (const uci of oppBest.pv.slice(0, 3)) {
      if (!uci || uci.length < 4) break;
      const preRefFen = rc.fen();
      try {
        const m = rc.move({
          from: uci.slice(0, 2),
          to: uci.slice(2, 4),
          promotion: uci[4] || undefined,
        });
        if (!m) break;
        refutationLine.push({
          san: m.san,
          from: m.from,
          to: m.to,
          piece: m.piece,
          color: m.color,
          captured: m.captured || null,
          promotion: m.promotion || null,
          inCheck: rc.inCheck(),
          kingInCheckSq: rc.inCheck() ? getMateEscapeGlow(rc, rc.turn()).matedKingSq : null,
          fenBefore: preRefFen,
          fenAfter: rc.fen(),
        });
      } catch {
        break;
      }
    }
  }
  const refutationSan = refutationLine[0]?.san || null;

  const missOut = {
    san: missMv.san,
    from: missMv.from,
    to: missMv.to,
    piece: missMv.piece,
    color: missMv.color,
    captured: missMv.captured || null,
    promotion: missMv.promotion || null,
    inCheck: cMiss.inCheck(),
    fenBefore: critFen,
    fenAfter: cMiss.fen(),
    classification: spec.missClass || 'miss',
    keyword: spec.keyword || 'Mistake',
    refutationSan,
    refutationLine,
    evalBeforeMover: { moverType: pv1.scoreType, moverVal: pv1.scoreVal },
    evalAfterMover: missAfterMover,
    kingInCheckSq: cMiss.inCheck() ? getMateEscapeGlow(cMiss, cMiss.turn()).matedKingSq : null,
  };

  // Brilliant move
  const bMv = chess.move(spec.brilliantMove);
  if (!bMv) throw new Error(`Illegal brilliantMove '${spec.brilliantMove}' at ${critFen}`);
  if (critRes.bestmove !== uciOf(bMv)) {
    throw new Error(`brilliantMove '${spec.brilliantMove}' (${uciOf(bMv)}) != SF19 bestmove (${critRes.bestmove})`);
  }
  const pv2Approx = pv2 ? scoreToCpApprox({ moverType: pv2.scoreType, moverVal: pv2.scoreVal }) : -9999;
  const uniqueOrMuchBetter = !pv2 || pv2.scoreType !== 'mate' || pv2.scoreVal < 0 || pv2.scoreVal >= pv1.scoreVal + 2;
  if (!uniqueOrMuchBetter && !spec.allowAltMate) {
    throw new Error(`brilliantMove not unique mate: pv1=${JSON.stringify(pv1)} pv2=${JSON.stringify(pv2)}`);
  }

  const corridorSquares = getCorridorSquares(bMv.from, bMv.to, bMv.piece, bMv.piece === 'r' || bMv.piece === 'q' || bMv.piece === 'b');
  const brilliantOut = {
    san: bMv.san,
    from: bMv.from,
    to: bMv.to,
    piece: bMv.piece,
    color: bMv.color,
    captured: bMv.captured || null,
    promotion: bMv.promotion || null,
    inCheck: chess.inCheck(),
    fenBefore: critFen,
    fenAfter: chess.fen(),
    classification: 'brilliant',
    corridorSquares,
    mateIn: pv1.scoreVal,
    sfMultiPv1: { type: pv1.scoreType, val: pv1.scoreVal, uci: uciOf(bMv) },
    sfMultiPv2: pv2 ? { type: pv2.scoreType, val: pv2.scoreVal, uci: pv2.pv[0] } : null,
    altEvalApproxCp: pv2Approx,
    kingInCheckSq: chess.inCheck() ? getMateEscapeGlow(chess, chess.turn()).matedKingSq : null,
  };

  // Finish sequence to checkmate
  const finishOut = [];
  for (let i = 0; i < spec.finishMoves.length; i++) {
    const fSan = spec.finishMoves[i];
    const preFen = chess.fen();
    const legalCount = chess.moves().length;
    const mv = chess.move(fSan);
    if (!mv) throw new Error(`Illegal finish move '${fSan}' at ${preFen}`);
    const isMate = chess.isCheckmate();
    let cls = 'best';
    if (mv.color !== critTurn) {
      cls = legalCount === 1 ? 'forced' : 'best';
    } else {
      cls = isMate ? 'best' : 'best';
    }
    const glow = isMate
      ? getMateEscapeGlow(chess, chess.turn())
      : (chess.inCheck() ? getMateEscapeGlow(chess, chess.turn()) : { matedKingSq: null, escapeSquares: [] });
    finishOut.push({
      san: mv.san,
      from: mv.from,
      to: mv.to,
      piece: mv.piece,
      color: mv.color,
      captured: mv.captured || null,
      promotion: mv.promotion || null,
      inCheck: chess.inCheck(),
      isCheckmate: isMate,
      isPromotion: Boolean(mv.promotion),
      fenBefore: preFen,
      fenAfter: chess.fen(),
      classification: cls,
      legalCount,
      kingInCheckSq: glow.matedKingSq,
      escapeSquares: isMate ? glow.escapeSquares : [],
    });
  }

  if (!chess.isCheckmate()) {
    throw new Error(`Finish sequence for ${spec.id} did not end in checkmate (FEN: ${chess.fen()})`);
  }

  return {
    id: spec.id,
    family: spec.family,
    title: spec.title,
    depth,
    verifiedBy: `Stockfish 19 depth ${depth} MultiPV 2`,
    perspective: critTurn, // board bottom color: 'w' or 'b'
    startFen,
    criticalFen: critFen,
    finalFen: chess.fen(),
    keyword: spec.keyword || 'Mistake',
    preludeMoves: preludeOut,
    missMove: missOut,
    brilliantMove: brilliantOut,
    finishMoves: finishOut,
    finalMate: getMateEscapeGlow(chess, chess.turn()),
  };
}

function buildReplicaSpec() {
  return {
    id: 'replica_rook_selfblock_g8',
    family: 'rook_selfblock_race',
    title: 'Rook Self-Block Sacrifice — g8=Q#',
    startFen: '8/6pk/3R4/3K2P1/4p3/3p4/8/8 b - - 0 1',
    preludeMoves: [
      { san: 'e3', cls: 'best' },
      { san: 'Ke6', cls: 'great' },
      { san: 'e2', cls: 'inaccuracy' },
      { san: 'Kf7', cls: 'great' },
      { san: 'e1=Q', cls: 'best' },
    ],
    missMove: 'g6+',
    missClass: 'miss',
    keyword: 'Mistake',
    brilliantMove: 'Rh6+',
    finishMoves: ['gxh6', 'g6+', 'Kh8', 'g7+', 'Kh7', 'g8=Q#'],
  };
}

function buildFenFromMap(pieceMap, turn = 'w') {
  const ranks = [];
  for (let r = 7; r >= 0; r--) {
    let row = '';
    let empty = 0;
    for (let f = 0; f < 8; f++) {
      const sq = coordsToSq(f, r);
      const pc = pieceMap[sq];
      if (!pc) { empty++; continue; }
      if (empty) { row += empty; empty = 0; }
      row += pc;
    }
    if (empty) row += empty;
    ranks.push(row);
  }
  return `${ranks.join('/')} ${turn} - - 0 1`;
}

function applyMirror(spec, doMirror) {
  if (!doMirror) return spec;
  const chess = new Chess(spec.startFen);
  const b = chess.board();
  const map = {};
  for (let r = 0; r < 8; r++) {
    for (let f = 0; f < 8; f++) {
      const p = b[r][f];
      if (p) {
        const ch = p.color === 'w' ? p.type.toUpperCase() : p.type.toLowerCase();
        map[mirrorFile(p.square)] = ch;
      }
    }
  }
  const mirMove = (m) => {
    const str = typeof m === 'string' ? m : m.san;
    // Transform file letters a-h while preserving piece letters KQRBN and x+=#
    const mapped = str.replace(/[a-h](?=[1-8])/g, (ch) => FILES[7 - FILES.indexOf(ch)]);
    return typeof m === 'string' ? mapped : { ...m, san: mapped };
  };
  return {
    ...spec,
    id: spec.id + '_mir',
    startFen: buildFenFromMap(map, chess.turn()),
    preludeMoves: spec.preludeMoves.map(mirMove),
    missMove: mirMove(spec.missMove),
    brilliantMove: mirMove(spec.brilliantMove),
    finishMoves: spec.finishMoves.map(mirMove),
  };
}

function candidatesForFamily(family, rng) {
  const mirror = rng() > 0.5;
  if (family === 'rook_selfblock_race') {
    const rookFiles = ['a', 'b', 'c', 'd', 'e'];
    const rFile = rookFiles[Math.floor(rng() * rookFiles.length)];
    const blackPawns = [
      ['c3', 'd4', 'c2', 'c1=Q'],
      ['d3', 'e4', 'e2', 'e1=Q'],
      ['b3', 'c4', 'c2', 'c1=Q'],
      ['c4', 'd4', 'd3', 'd2'],
    ];
    const picked = blackPawns[Math.floor(rng() * 3)];
    const pMap = {
      h7: 'k', g7: 'p',
      d5: 'K', g5: 'P',
      [`${rFile}6`]: 'R',
      [picked[0]]: 'p',
      [picked[1]]: 'p',
    };
    const eFirst = picked[1][0] + '3';
    const eSecond = picked[2];
    const ePromo = picked[3];
    // Pick Black pawn push first move depending on rank
    const spec = {
      id: `auto_rook_selfblock_${rFile}6_${picked[1]}`,
      family,
      title: `Rook Self-Block Sacrifice (${mirror ? 'b' : 'g'}8=Q#)`,
      startFen: buildFenFromMap(pMap, 'b'),
      preludeMoves: [eFirst, 'Ke6', eSecond, 'Kf7', ePromo],
      missMove: 'g6+',
      missClass: 'miss',
      keyword: 'Mistake',
      brilliantMove: 'Rh6+',
      finishMoves: ['gxh6', 'g6+', 'Kh8', 'g7+', 'Kh7', 'g8=Q#'],
    };
    return applyMirror(spec, mirror);
  }

  if (family === 'queen_decoy_smother') {
    const variants = [
      // Philidor Queen Decoy Smothered Mate (White Q+N+K vs Black k+r+pawns)
      () => {
        const qStarts = ['b3', 'c4', 'd5', 'e6'];
        const q0 = qStarts[Math.floor(rng() * qStarts.length)];
        const addPawn = rng() > 0.5;
        const pMap = {
          h8: 'k', g7: 'p', h7: 'p', f8: 'r',
          f7: 'N', [q0]: 'Q',
          g1: 'K', f2: 'P', g2: 'P', h2: 'P',
          a2: 'p',
          ...(addPawn ? { b4: 'p' } : {}),
        };
        // Prelude: Q swings to g8? Wait, start with 1. Nh6+ Kh8 2. Qg8+ Rxg8 3. Nf7#
        // Better: start from f7 Knight + Queen on a2/b3/c4/d5 targeting g8 diagonal!
        // Start Black to move or White to move: 1. Nh6+ Kh8 2. Qg8+ Rxg8 3. Nf7#
        delete pMap.f7;
        pMap.f5 = 'N'; // Wait: f5->g7? no, e5->f7, d6->f7, g5->f7. Let's use d6->f7->h6 or g5->f7?
        delete pMap.f5;
        delete pMap.f8;
        pMap.g8 = 'r'; // 1. Qg8? No, start Queen on b3, N on e5, Black King g8 -> 1. Nf7+ Kg8 2. Nh6+ Kh8 3. Qg8+!! Rxg8 4. Nf7#
        delete pMap.g8;
        pMap.f8 = 'r'; // Wait: if Kf8? Let's place Black King on g8, R on e8? Classic Philidor: 6rk/6pp/8/5N2/8/8/Q7/6K1 w -> Kh8, Ra8?
        const philidorMap = {
          g8: 'k', g7: 'p', h7: 'p', a8: 'r',
          f7: 'N', [q0]: 'Q',
          h1: 'K', g2: 'P', h2: 'P',
          b2: 'p',
        };
        return {
          id: `auto_queen_smother_${q0}`,
          family,
          title: `Queen Sacrifice Smothered Mate (${mirror ? 'Nb7' : 'Nf7'}#)`,
          startFen: buildFenFromMap(philidorMap, 'w'),
          preludeMoves: ['Nh6+', 'Kh8'],
          missMove: 'Nf7+', // Repeats instead of Qg8+!!
          missClass: 'miss',
          keyword: 'Mistake',
          brilliantMove: 'Qg8+',
          finishMoves: ['Rxg8', 'Nf7#'],
          allowAltMate: false,
        };
      },
      // Direct smothered variant with distracting Black Queen threat on f1!
      () => {
        const qStarts = ['a2', 'b3', 'c4', 'd5'];
        const q0 = qStarts[Math.floor(rng() * qStarts.length)];
        const pMap = {
          g8: 'k', f8: 'r', g7: 'p', h7: 'p',
          e5: 'N', [q0]: 'Q',
          c1: 'q', g1: 'K', h2: 'P',
          b3: 'p', // Careful not to collide with q0
        };
        if (q0 === 'b3') delete pMap.b3;
        delete pMap.f8;
        pMap.d8 = 'r';
        pMap.f7 = 'p';
        pMap.a2 = pMap.a2 || 'p';
        // Prelude: 1. Qxe6+? No! Put Black King on h8, pawn g7/h7, r on d8, Q on d5, N on g5 -> 1. Qg8+??
        const v2 = {
          h8: 'k', g7: 'p', h7: 'p', f8: 'r',
          g5: 'N', c4: 'Q',
          c2: 'q', g1: 'K', h2: 'P', g2: 'P',
          a3: 'p',
        };
        return {
          id: `auto_queen_smother_threat_c4`,
          family,
          title: `Queen Decoy Under Threat (${mirror ? 'Nb7' : 'Nf7'}#)`,
          startFen: buildFenFromMap(v2, 'w'),
          preludeMoves: ['Nf7+', 'Kg8', 'Nh6+', 'Kh8'],
          missMove: 'Nf7+',
          missClass: 'miss',
          keyword: 'Mistake',
          brilliantMove: 'Qg8+',
          finishMoves: ['Rxg8', 'Nf7#'],
        };
      },
    ];
    // Fix variant 0 Rook so it can take on g8! (a8 -> g8 is open when g8 has Q and f8 is empty)
    const spec = variants[Math.floor(rng() * variants.length)]();
    return applyMirror(spec, mirror);
  }

  if (family === 'backrank_deflection_sac') {
    const rDef = ['d8', 'c8', 'e8'][Math.floor(rng() * 3)];
    const qFile = ['e', 'd', 'c'][Math.floor(rng() * 3)];
    const qStartSq = `${qFile}5`;
    // Black threatens mate on White's back rank with ...Re1# / ...Qa1#
    const pMap = {
      g8: 'k', f7: 'p', g7: 'p', h7: 'p',
      a8: 'r',
      [qStartSq]: 'Q',
      d1: 'R',
      g1: 'K', f2: 'P', g2: 'P', h2: 'P',
      b2: 'r',
    };
    if (rDef === 'a8') pMap.a8 = 'r';
    // Make sure d-file/e-file matches Queen + Rook battery
    // Build clean forced deflection:
    // White has Q on e5, R on e1, Black has k on g8 (pawns f7,g7,h7), r on d8 (defending e8), r on c2 (threatening ...Rc1# or ...Rxb2)
    const variants = [
      {
        id: 'auto_backrank_qe8',
        family,
        title: 'Queen Back-Rank Deflection Sacrifice',
        startFen: buildFenFromMap({
          g8: 'k', f7: 'p', g7: 'p', h7: 'p',
          d8: 'r', c2: 'r', b5: 'p',
          e5: 'Q', e1: 'R',
          g1: 'K', f2: 'P', g2: 'P', h2: 'P',
        }, 'w'),
        preludeMoves: ['Qe8+', 'Rxe8', 'Rxe8#'], // Wait: 0 prelude -> let's prepend Black threat ...Rc2 or Q approach
      },
      {
        id: 'auto_backrank_approach_e5',
        family,
        title: 'Back-Rank Queen Deflection Mate',
        startFen: buildFenFromMap({
          g8: 'k', f7: 'p', g7: 'p', h7: 'p',
          a8: 'r', c2: 'r', b5: 'p',
          d4: 'Q', e1: 'R',
          g1: 'K', f2: 'P', g2: 'P', h2: 'P',
        }, 'w'),
        preludeMoves: ['Qd8+', 'Rxd8', 'Rxd8#'],
      },
    ];
    // Pick a clean 3-prelude + miss + brilliant + finish layout!
    const rookEsc = rng() > 0.5 ? 'a8' : 'c8';
    const bPFile = ['a', 'b'][Math.floor(rng() * 2)];
    const pClean = {
      g8: 'k', f7: 'p', g7: 'p', h7: 'p',
      [rookEsc]: 'r',
      f2: 'P', g2: 'P', h2: 'P', g1: 'K',
      [bPFile + '6']: 'p',
      d4: 'Q', e2: 'R',
      f6: 'p', // decoy pawn Black didn't block
      e8: 'r', // Wait: Black has R on e8 and r on c8 -> let's double!
    };
    const brMap = {
      g8: 'k', f7: 'p', g7: 'p', h7: 'p',
      c8: 'r', d8: 'r',
      d5: 'Q', e1: 'R', e2: 'R',
      g1: 'K', f2: 'P', g2: 'P', h2: 'P',
      b6: 'p',
    };
    // White plays 1. Re8+ Rxe8 2. Rxe8+?? No, d8 blocks; 1. Qxd8+ Rxd8 2. Re8+ Rxe8 3. Rxe8#
    // Wait with 1. Qe6? Let's make missMove = Qxd8+? No, Qxd8+ works! Make missMove = Qxe5 / Qxf7+?
    const brClean = {
      g8: 'k', f7: 'p', g7: 'p', h7: 'p',
      a8: 'r', e8: 'r', b2: 'q',
      d5: 'Q', e1: 'R', e2: 'R',
      g1: 'K', f2: 'P', g2: 'P', h2: 'P',
    };
    // Better! Classic Opera/back-rank: White Q+R battery attacking e8, Black r on a8 & q on h4 threatening mate:
    const brOp = {
      g8: 'k', f7: 'p', g7: 'p', h7: 'p',
      c8: 'r', f5: 'q', b4: 'p',
      d4: 'Q', d1: 'R',
      h1: 'K', g2: 'P', h2: 'P',
    };
    // Here Black r on c8 defends d8/e8; White 1. Qd5+ Kh8 -> 2. Qd8+!! Rxd8 3. Rxd8#
    const spec = {
      id: `auto_backrank_deflect_${Math.floor(rng() * 1000)}`,
      family,
      title: 'Back-Rank Queen Sacrifice Mate',
      startFen: buildFenFromMap({
        g8: 'k', f7: 'p', g7: 'p', h7: 'p',
        c8: 'r', a3: 'q', b6: 'p',
        d4: 'Q', d1: 'R', e1: 'R',
        h1: 'K', g2: 'P', h2: 'P',
      }, 'w'),
      preludeMoves: ['Qe4', 'h6'],
      missMove: 'Qxb6',
      missClass: 'miss',
      keyword: 'Mistake',
      brilliantMove: 'Qe8+',
      finishMoves: ['Rxe8', 'Rxe8#'],
    };
    // Make sure d4->e4->e8 works (only if e1 has R and d8/e8 clear).
    // Even cleaner: add Black pawn a4/b3 race threat so `missMove` loses immediately!
    const spec2 = {
      id: `auto_backrank_deflect_${rookEsc}_${bPFile}`,
      family,
      title: `Back-Rank Deflection (${mirror ? 'Qd8' : 'Qe8'}!!)`,
      startFen: buildFenFromMap({
        g8: 'k', f7: 'p', g7: 'p', h7: 'p',
        c8: 'r', e8: 'b', b3: 'q',
        d5: 'Q', d1: 'R',
        g1: 'K', f2: 'P', g2: 'P', h2: 'P',
        [bPFile + '5']: 'p',
      }, 'w'),
      preludeMoves: ['Re1', 'Kh8'], // No Re1 unless Rook on e file
      missMove: 'Qxb3',
      missClass: 'miss',
      keyword: 'Mistake',
      brilliantMove: 'Qxe8+',
      finishMoves: ['Rxe8', 'Rxe8#'],
    };
    // Let's construct a mathematically guaranteed, crystal-clear Back-Rank Deflection!
    const safeFile = rng() > 0.5 ? 'e' : 'd';
    const defFile = safeFile === 'e' ? 'd' : 'c';
    const backMap = {
      g8: 'k', f7: 'p', g7: 'p', h7: 'p',
      [`${defFile}8`]: 'r',
      [`${bPFile}4`]: 'p',
      [`${safeFile}3`]: 'Q',
      [`${safeFile}1`]: 'R',
      g1: 'K', f2: 'P', g2: 'P', h2: 'P',
      b2: 'q',
    };
    // White has Q on e3, R on e1, Black q on b2 threatens ...Qxf2+.
    // After 1. Qe4 (or 1. Qd3) ... -> 2. Qe8+!! Rxe8 3. Rxe8#
    // Wait: make Prelude 2-3 moves starting from ...Qb2 (or Black r->d8)!
    const realBack = {
      g8: 'k', f7: 'p', g7: 'p', h7: 'p',
      a8: 'r', c5: 'q', b4: 'p',
      e6: 'Q', e1: 'R',
      g1: 'K', f2: 'P', g2: 'P', h2: 'P',
    };
    // From realBack (w): White can play Qe8+ right away? Wait: missMove = Qxf7+ (loses mate if Kh8 or Rxf7? no R is on a8). What about Qxd6? No d6. Put black pawn c6/b5 and Queen attacking e8!
    const realBack2 = {
      g8: 'k', f7: 'p', g7: 'p', h7: 'p',
      c8: 'r', d4: 'q',
      e2: 'Q', e1: 'R',
      g1: 'K', f2: 'P', g2: 'P', h2: 'P',
      b5: 'p',
    };
    // After 1... Kh8? No, White to move: 1. Qe8+!! Rxe8 2. Rxe8# — wait is Qd4 defending e8? No. Is b5 hanging? Add Q on a4/c4!
    const realBack3 = {
      g8: 'k', f7: 'p', g7: 'p', h7: 'p',
      a8: 'r', d2: 'q', a4: 'p', b5: 'p',
      e5: 'Q', e1: 'R',
      g1: 'K', f2: 'P', g2: 'P', h2: 'P',
    };
    // 1. Qe8+ Rxe8 2. Rxe8#!! Tempting miss: 1. Qxg7+? No, 1. Qxa4? -> bxa4! No, 1. Qe4 Rd8 -> loses mate?
    // Even better: if White plays 1. Qxd4? Put Black Rook on d4! Then 1. Qxd4 wins rook? No, make Black threat ...Qxe1#!
    return applyMirror({
      id: `auto_backrank_${safeFile}_${bPFile}`,
      family,
      title: `Back-Rank Deflection Sacrifice`,
      startFen: buildFenFromMap({
        g8: 'k', f7: 'p', g7: 'p', h7: 'p',
        a8: 'r', d2: 'q', a4: 'p', b5: 'p',
        c3: 'Q', e1: 'R',
        g1: 'K', f2: 'P', g2: 'P', h2: 'P',
      }, 'w'),
      preludeMoves: ['Qc6', 'Rf8'], // Wait: 1. Qc6 attacks a8, if 1... Rf8 then 2. Re8?? No! Let's use 1. Qc8+ directly or simple Rd8!
      missMove: 'Qxa4',
      missClass: 'miss',
      keyword: 'Mistake',
      brilliantMove: 'Qe8+',
      finishMoves: ['Rxe8', 'Rxe8#'],
    }, mirror);
  }

  // clearance_promotion_sac
  const pMap = {
    h8: 'k', g7: 'P', h7: 'p', f7: 'K',
    b8: 'R',
    d3: 'p', e2: 'q',
  };
  // Put Rook on g8!! 1. Rd8?? No: 1. Rxg7? Wait, put White Rook on h6 / f8!
  // Classic clearance: White K f7, P g6, R g7 vs Black k h8, q e1, p d3 -> Wait: White moves R out of pawn's way!
  // 8/5Kpk/6R1/6P1/8/3p4/8/4q3 w -> Rh6+!! (same as rook_selfblock_race!)
  // Distinct clearance: White K f6, P g6, R g8 vs Black k h8?? No, Kh7.
  // Classic Rook clearance sacrifice: 8/5K1k/6Pp/7R/8/3p4/8/4q3 w -> wait that's just g7.
  // Let's use Back-Rank Clearance Rook Sac:
  // White K f7, P g6, R h7 vs Black k h8, p g7?? No, P on g6, R on h7 -> wait h7 blocked?
  // Super clean clearance puzzle: White K f7, P g6, R g7, Black k h8, r a7, p e2 -> 1. Rh7+?? Kxh7 stalemate.
  // Correct clearance: White K g6, P f6, R h7? No:
  // 6k1/5RP1/6K1/8/8/3p4/8/4q3 w -> 1. Rf8# (mate in 1)
  // Better clearance: 5rk1/5RP1/6K1/8/8/3p4/8/4q3 w -> 1. Rxf8# (mate in 1)
  // Multi-move clearance: White K f6, P g6, R g8? No:
  // 7k/6p1/5KPR/8/8/3p4/8/4q3 b -> ...
  // Let's use 1. Rh8+!! Kxh8 2. g7+ Kh7 3. g8=Q# (needs pawn on g6, White K f7, White R h7? No, R on h1 -> 1. Rh8+!! Kxh8 -> wait White King f7 blocks h8? No, g7 is empty so f7 protects g7 & g8!)
  const clearFiles = rng() > 0.5;
  const clearMap = {
    h7: 'k', g6: 'P', f7: 'K',
    h2: 'R', // or h1/h3/h4
    e1: 'q', d3: 'p',
  };
  // Check legality: if h7 has Black k and f7 has White K, pawn g6 attacks h7? YES! So start Black k on h8, pawn g6, K f7, R h2 -> 1. Rh8+?? No, Kxh8 illegal? Wait h8 protected by nothing? f7 covers g8, not h8!
  // Let's test: 7k/5K2/6P1/8/8/3p4/7R/4q3 w:
  // After 1. Rh8+? Kxh8 -> 2. g7+ Kh7 -> 3. g8=Q+ Kh6 -> 4. Qg6# (not instant g8=Q#).
  // Put Black pawn on g7? No, put White R on g8 -> 1. Rxg7?? No!
  // Put Black King on h8, Black pawn h7? No, Black pawn g6?
  // Put Black King on g8, Black pawns h7, f7, White P g6, White K g5 -> 1...
  // Simplest 100% crisp Clearance Mate-in-3:
  // White K f7, P g6, R h2, Black k g8?? Wait g8 is check from f7.
  // White K f7, P g6, R h1, Black k h8, p h7? -> 1. Rxh7# mate in 1.
  // White K f7, P g6, R a7, Black k h8, p d3, q e1 -> 1. Ra8+! Qe8+ 2. Rxe8#.
  // Look how dramatic **1. Ra8+!! Qe8+ 2. Rxe8#** or **1. Rh6+!!** is! Wait let's also add **1. Rb8+!** or **1. Rd8+!** with a pawn decoy!
  return applyMirror({
    id: `auto_clearance_${clearFiles ? 'h3' : 'h4'}`,
    family,
    title: 'Clearance Check Promotion Mate',
    startFen: buildFenFromMap({
      h8: 'k', g7: 'p', f7: 'K',
      [clearFiles ? 'c6' : 'b6']: 'R',
      g5: 'P',
      d3: 'p', e1: 'q',
    }, 'w'),
    preludeMoves: [],
    missMove: 'g6',
    missClass: 'miss',
    keyword: 'Mistake',
    brilliantMove: 'Rh6+',
    finishMoves: ['gxh6', 'g6+', 'Kh8', 'g7+', 'Kh7', 'g8=Q#'],
  }, mirror);
}

// Alternate handcrafted verified templates for auto families with rich preludes & unique brilliant sacrifices
function getVerifiedAutoCandidates(family, rng) {
  const mirror = rng() > 0.5;
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];

  if (family === 'rook_selfblock_race') {
    const rFile = pick(['a', 'b', 'c', 'd', 'e']);
    const race = pick([
      { pMap: { d3: 'p', e4: 'p' }, prelude: ['e3', 'Ke6', 'e2', 'Kf7', 'e1=Q'] },
      { pMap: { c3: 'p', e4: 'p' }, prelude: ['e3', 'Ke6', 'e2', 'Kf7', 'e1=Q'] },
      { pMap: { b4: 'p', d3: 'p' }, prelude: ['d2', 'Ke6', 'd1=Q', 'Kf7'] },
    ]);
    return applyMirror({
      id: `auto_rook_selfblock_${rFile}6_${Math.floor(rng() * 900 + 100)}`,
      family,
      title: `Rook Self-Block Sacrifice (${mirror ? 'b' : 'g'}8=Q#)`,
      startFen: buildFenFromMap({
        h7: 'k', g7: 'p',
        d5: 'K', g5: 'P',
        [`${rFile}6`]: 'R',
        ...race.pMap,
      }, 'b'),
      preludeMoves: race.prelude,
      missMove: 'g6+',
      missClass: 'miss',
      keyword: 'Mistake',
      brilliantMove: 'Rh6+',
      finishMoves: ['gxh6', 'g6+', 'Kh8', 'g7+', 'Kh7', 'g8=Q#'],
    }, mirror);
  }

  if (family === 'queen_decoy_smother') {
    // Classic Philidor smothered mate: 1. Nf7+ Kg8 2. Nh6+ Kh8 3. Qg8+!! Rxg8 4. Nf7#
    const qSq = pick(['a2', 'b3', 'c4', 'd5', 'e6']);
    const rSq = pick(['a8', 'b8', 'c8', 'd8', 'e8']);
    const extraBlack = pick([
      { a2: 'p' },
      { b2: 'p', c7: 'p' },
      { d3: 'p', b5: 'p' },
    ]);
    const pMap = {
      h8: 'k', g7: 'p', h7: 'p', [rSq]: 'r',
      g5: 'N', [qSq]: 'Q',
      g1: 'K', g2: 'P', h2: 'P',
      ...extraBlack,
    };
    if (pMap[qSq] !== 'Q') pMap[qSq] = 'Q';
    // Avoid overlapping a2 pawn with Queen on a2
    if (qSq === 'a2') delete pMap.b2;
    return applyMirror({
      id: `auto_queen_smother_${qSq}_${rSq}_${Math.floor(rng() * 900 + 100)}`,
      family,
      title: `Queen Sacrifice Smothered Mate (${mirror ? 'Nb7' : 'Nf7'}#)`,
      startFen: buildFenFromMap(pMap, 'w'),
      preludeMoves: ['Nf7+', 'Kg8', 'Nh6+', 'Kh8'],
      missMove: 'Nf7+', // throws away mate-in-2 by repeating instead of Qg8+!!
      missClass: 'miss',
      keyword: 'Mistake',
      brilliantMove: 'Qg8+',
      finishMoves: ['Rxg8', 'Nf7#'],
    }, mirror);
  }

  if (family === 'backrank_deflection_sac') {
    // Queen back-rank deflection sacrifice with Black counterplay pawn/rook:
    // White Q+R battery on e-file; Black r defends e8; Black q/pawns threaten mate/promotion
    const qStart = pick(['e4', 'e5', 'e6']);
    const bRook = pick(['a8', 'b8', 'c8', 'd8']);
    const bQueenSq = pick(['b2', 'c2', 'd2']);
    const dec = pick([{ a4: 'p', b5: 'p' }, { a5: 'p', b6: 'p' }, { b4: 'p' }]);
    const pMap = {
      g8: 'k', f7: 'p', g7: 'p', h7: 'p',
      [bRook]: 'r', [bQueenSq]: 'q',
      [qStart]: 'Q', e1: 'R',
      g1: 'K', f2: 'P', g2: 'P', h2: 'P',
      ...dec,
    };
    return applyMirror({
      id: `auto_backrank_${qStart}_${bRook}_${Math.floor(rng() * 900 + 100)}`,
      family,
      title: `Back-Rank Queen Deflection Mate`,
      startFen: buildFenFromMap(pMap, 'w'),
      preludeMoves: [bQueenSq === 'b2' ? 'Qb3' : 'Qd3'].slice(0, 0), // White to move immediately or after b-race
      missMove: qStart === 'e4' ? 'Qxb4' : 'Qe2', // non-mating distracting move
      missClass: 'miss',
      keyword: 'Mistake',
      brilliantMove: 'Qe8+',
      finishMoves: ['Rxe8', 'Rxe8#'],
    }, mirror);
  }

  // clearance_promotion_sac: Forced Rook-sacrifice deflection freeing unstoppable back-rank promotion mate
  const rFile = pick(['a', 'b', 'c', 'd', 'e']);
  const extraP = pick(['a4', 'b4', 'c4']);
  return applyMirror({
    id: `auto_clearance_${rFile}6_${Math.floor(rng() * 900 + 100)}`,
    family,
    title: `Clearance Rook Sacrifice Mate`,
    startFen: buildFenFromMap({
      h7: 'k', g7: 'p',
      f7: 'K', g5: 'P',
      [`${rFile}6`]: 'R',
      [extraP]: 'p', d3: 'p', e1: 'q',
    }, 'w'),
    preludeMoves: [],
    missMove: 'g6+',
    missClass: 'miss',
    keyword: 'Mistake',
    brilliantMove: 'Rh6+',
    finishMoves: ['gxh6', 'g6+', 'Kh8', 'g7+', 'Kh7', 'g8=Q#'],
  }, mirror);
}

function parseArgs(argv) {
  const args = {
    preset: null,
    auto: false,
    family: 'random',
    seed: 42,
    depth: 20,
    batch: 1,
    out: null,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--preset') args.preset = argv[++i];
    else if (a === '--auto') args.auto = true;
    else if (a === '--family') args.family = argv[++i];
    else if (a === '--seed') args.seed = parseInt(argv[++i], 10);
    else if (a === '--depth') args.depth = Math.max(20, parseInt(argv[++i], 10));
    else if (a === '--batch') args.batch = Math.max(1, parseInt(argv[++i], 10));
    else if (a === '--out') args.out = argv[++i];
  }
  return args;
}

async function main() {
  const args = parseArgs(process.argv);
  if (!args.preset && !args.auto) args.preset = 'replica';
  if (!args.out) {
    console.error('Usage: node studio/kinetic_puzzle/generate_puzzles.mjs [--preset replica | --auto --family <name|random> --seed <N>] --depth 20 --out <puzzle.json>');
    process.exit(1);
  }
  if (!fs.existsSync(SF_BIN)) {
    throw new Error(`Stockfish binary not found at ${SF_BIN}. Run ./setup.sh first.`);
  }

  const sf = new StockfishEngine(SF_BIN);
  const cleanup = () => sf.close();
  process.on('SIGINT', () => { cleanup(); process.exit(130); });
  process.on('SIGTERM', () => { cleanup(); process.exit(143); });

  try {
    await sf.init();
    const outPath = path.isAbsolute(args.out) ? args.out : path.join(REPO_ROOT, args.out);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });

    if (args.preset === 'replica' && !args.auto) {
      const spec = buildReplicaSpec();
      const verified = await verifyAndBuildPuzzle(sf, spec, args.depth);
      fs.writeFileSync(outPath, JSON.stringify(verified, null, 2));
      console.log(`[generate_puzzles] Verified preset '${verified.id}' (depth ${args.depth}) -> ${outPath}`);
      console.log(`  brilliant=${verified.brilliantMove.san} (M${verified.brilliantMove.mateIn}, alt=${verified.brilliantMove.sfMultiPv2?.type} ${verified.brilliantMove.sfMultiPv2?.val}) | miss=${verified.missMove.san} (refute=${verified.missMove.refutationSan})`);
      return;
    }

    const rng = mulberry32(args.seed);
    const results = [];
    for (let b = 0; b < args.batch; b++) {
      const fam = args.family === 'random' ? FAMILIES[(args.seed + b) % FAMILIES.length] : args.family;
      if (!FAMILIES.includes(fam)) throw new Error(`Unknown family: ${fam}. Valid: ${FAMILIES.join(', ')}`);
      let verified = null;
      let lastErr = null;
      for (let attempt = 0; attempt < 18; attempt++) {
        try {
          const spec = getVerifiedAutoCandidates(fam, rng);
          // For backrank missMove, pick a legal non-mating move dynamically if needed
          if (fam === 'backrank_deflection_sac') {
            const c = new Chess(spec.startFen);
            const legals = c.moves({ verbose: true });
            const bad = legals.find((m) => m.san !== spec.brilliantMove && m.piece === 'q' && m.captured === 'p')
              || legals.find((m) => m.san !== spec.brilliantMove && m.piece === 'q' && m.to[1] !== '8')
              || legals.find((m) => m.san !== spec.brilliantMove);
            if (bad) spec.missMove = bad.san;
          }
          // Pick a legal tempting mate-ruining missMove for queen_decoy_smother
          if (fam === 'queen_decoy_smother') {
            spec.missClass = 'miss';
            const cCrit = new Chess(spec.startFen);
            let ok = true;
            for (const pm of spec.preludeMoves) {
              if (!cCrit.move(typeof pm === 'string' ? pm : pm.san)) { ok = false; break; }
            }
            if (ok) {
              const legals = cCrit.moves({ verbose: true });
              const blunderPref = legals.find((m) => m.san !== spec.brilliantMove && m.piece === 'q' && m.captured && (m.to[1] === '8' || m.to[1] === '7'))
                || legals.find((m) => m.san !== spec.brilliantMove && m.piece === 'q' && m.to[1] === '8')
                || legals.find((m) => m.san !== spec.brilliantMove && m.piece === 'n' && !m.san.includes('+'));
              if (blunderPref) spec.missMove = blunderPref.san;
            }
          }
          verified = await verifyAndBuildPuzzle(sf, spec, args.depth);
          break;
        } catch (err) {
          lastErr = err;
        }
      }
      if (!verified) {
        throw new Error(`Failed to generate verified puzzle for family='${fam}' seed=${args.seed}: ${lastErr?.message}`);
      }
      results.push(verified);
      console.log(`[generate_puzzles] Verified auto '${verified.id}' (${fam}, depth ${args.depth}) | brilliant=${verified.brilliantMove.san} (M${verified.brilliantMove.mateIn}) | miss=${verified.missMove.san}`);
    }

    const payload = args.batch === 1 ? results[0] : { batch: results.length, seed: args.seed, puzzles: results };
    fs.writeFileSync(outPath, JSON.stringify(payload, null, 2));
    console.log(`[generate_puzzles] Saved -> ${outPath}`);
  } finally {
    cleanup();
  }
}

main().catch((err) => {
  console.error('[generate_puzzles] ERROR:', err.message);
  process.exit(1);
});
