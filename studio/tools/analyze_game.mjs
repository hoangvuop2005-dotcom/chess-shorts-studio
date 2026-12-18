#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Chess } from 'chess.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const STOCKFISH_BIN = path.join(REPO_ROOT, 'bin', 'stockfish19');

const PIECE_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };
const PIECE_MAT_VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

function parseArgs(argv) {
  const args = {
    pgn: null,
    depth: 20,
    archetype: 'classical_combo',
    out: null,
    openingPlies: null,
    multipv: 2,
    threads: 4,
    hash: 256,
    workers: Math.min(4, os.cpus().length || 2),
  };
  for (let i = 2; i < argv.length; i++) {
    const k = argv[i];
    const v = argv[i + 1];
    if (k === '--pgn' && v) { args.pgn = v; i++; }
    else if (k === '--depth' && v) { args.depth = Math.max(6, parseInt(v, 10)); i++; }
    else if (k === '--archetype' && v) { args.archetype = v; i++; }
    else if (k === '--out' && v) { args.out = v; i++; }
    else if (k === '--opening-plies' && v) { args.openingPlies = parseInt(v, 10); i++; }
    else if (k === '--multipv' && v) { args.multipv = parseInt(v, 10); i++; }
    else if (k === '--threads' && v) { args.threads = Math.max(1, parseInt(v, 10)); i++; }
    else if (k === '--hash' && v) { args.hash = Math.max(16, parseInt(v, 10)); i++; }
    else if (k === '--workers' && v) { args.workers = Math.max(1, parseInt(v, 10)); i++; }
  }
  if (!args.pgn || !args.out) {
    console.error('Usage: node studio/tools/analyze_game.mjs --pgn <file.pgn> [--depth 20] [--threads 4] [--hash 256] [--workers 4] [--multipv 2] [--archetype classical_combo] --out <out.json>');
    process.exit(1);
  }
  if (args.depth < 20) {
    console.warn(`[analyze_game] WARNING: depth=${args.depth} < 20. Production Chess Shorts standard requires --depth >= 20.`);
  }
  return args;
}

function parseEcoUrlBookPlies(ecoUrl) {
  if (!ecoUrl || typeof ecoUrl !== 'string') return null;
  const slug = ecoUrl.split('/').pop().split(/[?#]/)[0] || '';
  const clean = slug.replace(/O-O-O/g, 'OOO').replace(/O-O/g, 'OO');
  const fullMatches = [...clean.matchAll(/(\d+)\.(?!\.\.)([^]*?)(?=(?:\d+\.)|$)/g)];
  if (fullMatches.length > 0) {
    const last = fullMatches[fullMatches.length - 1];
    const moveNum = parseInt(last[1], 10);
    const tokens = last[2].split('-').map((t) => t.trim()).filter(Boolean);
    if (moveNum >= 1 && tokens.length >= 1) {
      return (moveNum - 1) * 2 + (tokens.length >= 2 ? 2 : 1);
    }
  }
  const blackMatches = [...clean.matchAll(/(\d+)\.\.\.([^-]+)/g)];
  if (blackMatches.length > 0) {
    const lastB = blackMatches[blackMatches.length - 1];
    const moveNum = parseInt(lastB[1], 10);
    if (moveNum >= 1) return moveNum * 2;
  }
  return null;
}

class StockfishEngine {
  constructor(binPath, { threads = 2, hash = 128, multipv = 2 } = {}) {
    this.binPath = binPath;
    this.threads = threads;
    this.hash = hash;
    this.multipv = multipv;
    this.proc = null;
    this.buf = '';
    this.waiters = [];
  }

  async init() {
    if (!fs.existsSync(this.binPath)) {
      throw new Error(`Stockfish binary not found at ${this.binPath}`);
    }
    this.proc = spawn(this.binPath, [], { stdio: ['pipe', 'pipe', 'pipe'] });
    this.proc.stdout.setEncoding('utf8');
    this.proc.stdout.on('data', (chunk) => {
      this.buf += chunk;
      let idx;
      while ((idx = this.buf.indexOf('\n')) !== -1) {
        const line = this.buf.slice(0, idx).trim();
        this.buf = this.buf.slice(idx + 1);
        if (line) this._onLine(line);
      }
    });
    this.proc.stderr.setEncoding('utf8');
    this.proc.stderr.on('data', (d) => {
      if (d.trim()) process.stderr.write(`[sf19 stderr] ${d}`);
    });
    await this._waitFor('uci', (l) => l === 'uciok');
    this._send(`setoption name Threads value ${this.threads}`);
    this._send(`setoption name Hash value ${this.hash}`);
    this._send(`setoption name MultiPV value ${this.multipv}`);
    await this._waitFor('isready', (l) => l === 'readyok');
  }

  _send(cmd) {
    this.proc.stdin.write(cmd + '\n');
  }

  _onLine(line) {
    const remaining = [];
    for (const w of this.waiters) {
      w.lines.push(line);
      if (w.pred(line)) w.resolve(w.lines);
      else remaining.push(w);
    }
    this.waiters = remaining;
  }

  _waitFor(cmd, pred) {
    return new Promise((resolve) => {
      this.waiters.push({ pred, lines: [], resolve });
      if (cmd) this._send(cmd);
    });
  }

  async evaluateFen(fen, depth) {
    const turn = fen.split(' ')[1] || 'w';
    const povSign = turn === 'b' ? -1 : 1;
    this._send(`position fen ${fen}`);
    const lines = await this._waitFor(`go depth ${depth}`, (l) => l.startsWith('bestmove'));

    const byMultipv = new Map();
    let bestMoveUci = null;
    for (const line of lines) {
      if (line.startsWith('bestmove ')) {
        bestMoveUci = line.split(/\s+/)[1];
        continue;
      }
      if (!line.startsWith('info ')) continue;
      if (!line.includes(' score ') || !line.includes(' pv ')) continue;
      const dMatch = line.match(/\bdepth\s+(\d+)/);
      const mpvMatch = line.match(/\bmultipv\s+(\d+)/);
      const scoreMatch = line.match(/\bscore\s+(cp|mate)\s+(-?\d+)/);
      const pvMatch = line.match(/\bpv\s+(.+)$/);
      if (!dMatch || !scoreMatch || !pvMatch) continue;
      const d = parseInt(dMatch[1], 10);
      const mpv = mpvMatch ? parseInt(mpvMatch[1], 10) : 1;
      const kind = scoreMatch[1];
      const rawVal = parseInt(scoreMatch[2], 10) * povSign;
      const pv = pvMatch[1].trim().split(/\s+/);
      const prev = byMultipv.get(mpv);
      if (!prev || d >= prev.depth) {
        byMultipv.set(mpv, {
          multipv: mpv,
          depth: d,
          cp: kind === 'cp' ? rawVal : (rawVal > 0 ? 10000 - Math.min(99, Math.abs(rawVal)) : -10000 + Math.min(99, Math.abs(rawVal))),
          mate: kind === 'mate' ? rawVal : null,
          pv,
          uci: pv[0] || null,
        });
      }
    }

    const linesArr = Array.from(byMultipv.values()).sort((a, b) => a.multipv - b.multipv);
    const pv1 = linesArr[0] || { multipv: 1, depth, cp: 0, mate: null, pv: bestMoveUci ? [bestMoveUci] : [], uci: bestMoveUci };
    return {
      bestmove: bestMoveUci || pv1.uci,
      cp: pv1.cp,
      mate: pv1.mate,
      depth: pv1.depth,
      multipv: linesArr,
    };
  }

  close() {
    if (this.proc) {
      try { this._send('quit'); } catch {}
      try { this.proc.kill(); } catch {}
      this.proc = null;
    }
  }
}

function cpToWinPct(cp, mate = null) {
  let eff = cp;
  if (mate !== null && mate !== undefined) {
    eff = mate > 0 ? 3000 : -3000;
  }
  const win = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * eff)) - 1);
  return Math.max(0, Math.min(100, win));
}

function sqToRC(sq) {
  return [sq.charCodeAt(0) - 97, parseInt(sq[1], 10) - 1];
}

function rcToSq(c, r) {
  if (c < 0 || c > 7 || r < 0 || r > 7) return null;
  return String.fromCharCode(97 + c) + String(r + 1);
}

function buildBoardMap(chess) {
  const b = chess.board(); // [8][8], row 0 is rank 8
  const map = {};
  for (let rIdx = 0; rIdx < 8; rIdx++) {
    for (let c = 0; c < 8; c++) {
      const p = b[rIdx][c];
      if (p) {
        const sq = String.fromCharCode(97 + c) + String(8 - rIdx);
        map[sq] = { type: p.type, color: p.color, sq };
      }
    }
  }
  return map;
}

function getAttackers(map, targetSq, byColor) {
  const [tc, tr] = sqToRC(targetSq);
  const attackers = [];

  // Pawns attacking targetSq
  const pawnFromRank = byColor === 'w' ? tr - 1 : tr + 1;
  for (const dc of [-1, 1]) {
    const sq = rcToSq(tc + dc, pawnFromRank);
    if (sq && map[sq] && map[sq].color === byColor && map[sq].type === 'p') {
      attackers.push({ sq, type: 'p', value: 1 });
    }
  }

  // Knights
  const knightSteps = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
  for (const [dc, dr] of knightSteps) {
    const sq = rcToSq(tc + dc, tr + dr);
    if (sq && map[sq] && map[sq].color === byColor && map[sq].type === 'n') {
      attackers.push({ sq, type: 'n', value: 3 });
    }
  }

  // Kings
  for (let dc = -1; dc <= 1; dc++) {
    for (let dr = -1; dr <= 1; dr++) {
      if (dc === 0 && dr === 0) continue;
      const sq = rcToSq(tc + dc, tr + dr);
      if (sq && map[sq] && map[sq].color === byColor && map[sq].type === 'k') {
        attackers.push({ sq, type: 'k', value: 100 });
      }
    }
  }

  // Orthogonal rays (R, Q)
  for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    let c = tc + dc;
    let r = tr + dr;
    while (c >= 0 && c <= 7 && r >= 0 && r <= 7) {
      const sq = rcToSq(c, r);
      const p = map[sq];
      if (p) {
        if (p.color === byColor && (p.type === 'r' || p.type === 'q')) {
          attackers.push({ sq, type: p.type, value: PIECE_VALUES[p.type] });
        }
        break;
      }
      c += dc;
      r += dr;
    }
  }

  // Diagonal rays (B, Q)
  for (const [dc, dr] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    let c = tc + dc;
    let r = tr + dr;
    while (c >= 0 && c <= 7 && r >= 0 && r <= 7) {
      const sq = rcToSq(c, r);
      const p = map[sq];
      if (p) {
        if (p.color === byColor && (p.type === 'b' || p.type === 'q')) {
          attackers.push({ sq, type: p.type, value: PIECE_VALUES[p.type] });
        }
        break;
      }
      c += dc;
      r += dr;
    }
  }

  attackers.sort((a, b) => a.value - b.value);
  return attackers;
}

function detectPins(map) {
  const pins = [];
  for (const sq of Object.keys(map)) {
    const pinner = map[sq];
    if (pinner.type !== 'b' && pinner.type !== 'r' && pinner.type !== 'q') continue;
    const dirs = [];
    if (pinner.type === 'r' || pinner.type === 'q') dirs.push([1, 0], [-1, 0], [0, 1], [0, -1]);
    if (pinner.type === 'b' || pinner.type === 'q') dirs.push([1, 1], [1, -1], [-1, 1], [-1, -1]);

    const [sc, sr] = sqToRC(sq);
    for (const [dc, dr] of dirs) {
      let c = sc + dc;
      let r = sr + dr;
      let first = null;
      let second = null;
      while (c >= 0 && c <= 7 && r >= 0 && r <= 7) {
        const curSq = rcToSq(c, r);
        const cur = map[curSq];
        if (cur) {
          if (!first) {
            if (cur.color === pinner.color) break; // blocked by own piece
            first = cur;
          } else {
            if (cur.color === first.color) {
              second = cur;
            }
            break;
          }
        }
        c += dc;
        r += dr;
      }
      if (first && second && (second.type === 'k' || (PIECE_VALUES[second.type] > PIECE_VALUES[pinner.type] && PIECE_VALUES[second.type] > PIECE_VALUES[first.type]))) {
        pins.push({
          pinnerSq: sq,
          pinnerType: pinner.type,
          pinnerColor: pinner.color,
          pinnedSq: first.sq,
          pinnedType: first.type,
          pinnedColor: first.color,
          targetSq: second.sq,
          targetType: second.type,
          kind: second.type === 'k' ? 'absolute' : 'relative',
        });
      }
    }
  }
  return pins;
}

function detectHangingPieces(map) {
  const hanging = [];
  for (const sq of Object.keys(map)) {
    const p = map[sq];
    if (p.type === 'k' || p.type === 'p') continue;
    const oppColor = p.color === 'w' ? 'b' : 'w';
    const attackers = getAttackers(map, sq, oppColor);
    if (attackers.length === 0) continue;
    const defenders = getAttackers(map, sq, p.color);
    const minAttacker = attackers[0].value;
    const val = PIECE_VALUES[p.type];
    if (defenders.length === 0 || minAttacker < val) {
      hanging.push({
        sq,
        piece: p.type,
        color: p.color,
        value: val,
        defendedBy: defenders.length,
        attackedBy: attackers.map((a) => ({ sq: a.sq, type: a.type, value: a.value })),
        enPrise: defenders.length === 0,
      });
    }
  }
  return hanging;
}

function computeMaterial(map) {
  let wMat = 0;
  let bMat = 0;
  for (const p of Object.values(map)) {
    const v = PIECE_MAT_VALUES[p.type] || 0;
    if (p.color === 'w') wMat += v;
    else bMat += v;
  }
  return { w: wMat, b: bMat, diffWhite: wMat - bMat };
}

function formatEvalText(cp, mate) {
  if (mate !== null && mate !== undefined) {
    return mate > 0 ? `#${mate}` : `-#${Math.abs(mate)}`;
  }
  const pawns = (cp / 100).toFixed(2);
  return cp >= 0 ? `+${pawns}` : `${pawns}`;
}

function isSacrificeMove(moveObj, prevMap, postMap, epLoss, epBeforeMover, epAfterMover) {
  // Never award brilliant if move blunders or if mover is already completely lost
  if (epLoss > 0.035 || epAfterMover < 0.38) return false;
  const mover = moveObj.color;
  const movedPieceVal = PIECE_VALUES[moveObj.piece] || 0;
  const capturedVal = moveObj.captured ? (PIECE_VALUES[moveObj.captured] || 0) : 0;

  // Case A: high-value friendly piece (Q/R/B/N) left en prise (undefended or lower-value attacker) that wasn't already equally en prise on a worse move
  const postHanging = detectHangingPieces(postMap).filter((h) => h.color === mover && h.value >= 3);
  const bigHang = postHanging.find((h) => h.value >= 9 || (h.enPrise && h.value >= 5) || (h.sq === moveObj.to && h.value - capturedVal >= 2));
  if (bigHang) {
    // Verify the hanging piece can actually be captured cleanly (ignore pseudo-en-prise pawns etc.)
    // Wait: if movedPiece itself moved to a square attacked by a lower piece or undefended, AND captured less
    if (bigHang.sq !== moveObj.to) {
      // Left a Queen or Rook hanging elsewhere (like 25. Bf6!! leaving Qh5 en prise!)
      if (bigHang.value >= 5) return { reason: 'decoy_hanging_piece', sq: bigHang.sq, piece: bigHang.piece };
    } else {
      // Moved piece itself placed en prise where recapture loses material at first glance
      const oppAttackers = getAttackers(postMap, moveObj.to, mover === 'w' ? 'b' : 'w');
      const defenders = getAttackers(postMap, moveObj.to, mover);
      if (oppAttackers.length > 0 && (defenders.length === 0 || oppAttackers[0].value < movedPieceVal)) {
        if (movedPieceVal - capturedVal >= 2) {
          return { reason: 'piece_sacrifice', sq: moveObj.to, piece: moveObj.piece };
        }
      }
    }
  }
  return false;
}

async function main() {
  const args = parseArgs(process.argv);
  const pgnPath = path.isAbsolute(args.pgn) ? args.pgn : path.join(REPO_ROOT, args.pgn);
  const outPath = path.isAbsolute(args.out) ? args.out : path.join(REPO_ROOT, args.out);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const pgnText = fs.readFileSync(pgnPath, 'utf8');
  const game = new Chess();
  game.loadPgn(pgnText);
  const headers = game.header();
  const verboseMoves = game.history({ verbose: true });
  const detectedBookPlies = parseEcoUrlBookPlies(headers.ECOUrl);
  const resolvedOpeningPlies = Number.isInteger(args.openingPlies)
    ? args.openingPlies
    : Math.min(verboseMoves.length, detectedBookPlies || 6);
  console.log(`[analyze_game] Opening book depth: ${resolvedOpeningPlies} plies (${detectedBookPlies ? 'from ECOUrl' : 'default fallback'}).`);

  const replay = new Chess();
  const startFen = replay.fen();
  const metaPositions = [{ fen: startFen, map: buildBoardMap(replay), inCheck: replay.inCheck(), isCheckmate: replay.isCheckmate(), ply: 0, label: 'Start' }];
  for (let i = 0; i < verboseMoves.length; i++) {
    const m = verboseMoves[i];
    replay.move(m.san);
    const fen = replay.fen();
    metaPositions.push({
      fen,
      map: buildBoardMap(replay),
      inCheck: replay.inCheck(),
      isCheckmate: replay.isCheckmate(),
      ply: i + 1,
      label: `${Math.floor(i / 2) + 1}${m.color === 'w' ? '.' : '...'} ${m.san}`,
    });
  }

  const numWorkers = Math.max(1, Math.min(args.workers, metaPositions.length));
  const threadsPerWorker = Math.max(1, Math.floor(args.threads / numWorkers));
  const hashPerWorker = Math.max(64, Math.floor(args.hash / numWorkers));
  console.log(`[analyze_game] Loaded ${verboseMoves.length} plies (${headers.White || 'White'} vs ${headers.Black || 'Black'}). Analyzing with Stockfish 19 depth=${args.depth} (workers=${numWorkers}, threads=${threadsPerWorker}/w, hash=${hashPerWorker}MB/w, multipv=${args.multipv})...`);

  const engines = [];
  const closeAll = () => {
    for (const eng of engines) {
      try { eng.close(); } catch {}
    }
  };
  const onSig = () => {
    closeAll();
    process.exit(130);
  };
  process.on('SIGINT', onSig);
  process.on('SIGTERM', onSig);

  const positions = new Array(metaPositions.length);
  let nextIdx = 0;
  let completed = 0;

  try {
    for (let w = 0; w < numWorkers; w++) {
      const eng = new StockfishEngine(STOCKFISH_BIN, {
        threads: threadsPerWorker,
        hash: hashPerWorker,
        multipv: args.multipv,
      });
      await eng.init();
      engines.push(eng);
    }

    await Promise.all(engines.map(async (eng) => {
      while (true) {
        const idx = nextIdx++;
        if (idx >= metaPositions.length) break;
        const meta = metaPositions[idx];
        const ev = await eng.evaluateFen(meta.fen, args.depth);
        positions[idx] = {
          fen: meta.fen,
          eval: ev,
          map: meta.map,
          inCheck: meta.inCheck,
          isCheckmate: meta.isCheckmate,
        };
        completed++;
        if (completed % 10 === 0 || completed === metaPositions.length) {
          console.log(`  progress ${completed}/${metaPositions.length}: ply ${meta.ply} ${meta.label} (${formatEvalText(ev.cp, ev.mate)})`);
        }
      }
    }));
  } finally {
    process.off('SIGINT', onSig);
    process.off('SIGTERM', onSig);
    closeAll();
  }

  const movesOut = [];
  let streakColor = null;
  let checkStreak = 0;
  let comboColor = null;
  let comboCount = 0;

  for (let i = 0; i < verboseMoves.length; i++) {
    const m = verboseMoves[i];
    const ply = i + 1;
    const moveNumber = Math.floor(i / 2) + 1;
    const before = positions[i];
    const after = positions[i + 1];

    const uci = `${m.from}${m.to}${m.promotion || ''}`;
    const wpBeforeW = cpToWinPct(before.eval.cp, before.eval.mate);
    const wpAfterW = cpToWinPct(after.eval.cp, after.eval.mate);
    const epBeforeMover = (m.color === 'w' ? wpBeforeW : 100 - wpBeforeW) / 100;
    const epAfterMover = (m.color === 'w' ? wpAfterW : 100 - wpAfterW) / 100;
    const epLoss = Math.max(0, epBeforeMover - epAfterMover);

    const mpv1 = before.eval.multipv[0];
    const mpv2 = before.eval.multipv[1];
    let pvGap = 0;
    if (mpv1 && mpv2) {
      const wp1 = cpToWinPct(mpv1.cp, mpv1.mate);
      const wp2 = cpToWinPct(mpv2.cp, mpv2.mate);
      const ep1 = (m.color === 'w' ? wp1 : 100 - wp1) / 100;
      const ep2 = (m.color === 'w' ? wp2 : 100 - wp2) / 100;
      pvGap = Math.max(0, ep1 - ep2);
    }

    const isBestUci = before.eval.bestmove === uci;
    const sacInfo = isSacrificeMove(m, before.map, after.map, epLoss, epBeforeMover, epAfterMover);
    const pins = detectPins(after.map);
    const hanging = detectHangingPieces(after.map);
    const material = computeMaterial(after.map);
    const moverMatDelta = m.color === 'w' ? material.diffWhite : -material.diffWhite;

    let classification = 'good';
    if (ply <= resolvedOpeningPlies && epLoss <= 0.03 && !sacInfo && !after.inCheck) {
      classification = 'book';
    } else if (sacInfo && !after.isCheckmate) {
      classification = 'brilliant';
    } else if (after.isCheckmate) {
      classification = isBestUci && pvGap >= 0.08 ? 'brilliant' : 'best';
    } else if (isBestUci || epLoss <= 0.005) {
      classification = pvGap >= 0.09 ? 'great' : 'best';
    } else if (epLoss <= 0.02) {
      classification = 'excellent';
    } else if (epLoss <= 0.05) {
      classification = 'good';
    } else if (epLoss <= 0.10) {
      classification = 'inaccuracy';
    } else if (epLoss <= 0.20) {
      classification = (epBeforeMover >= 0.80 && epAfterMover <= 0.62) ? 'miss' : 'mistake';
    } else {
      classification = 'blunder';
    }

    // Check streak & combo tracking
    if (after.inCheck) {
      if (streakColor === m.color) checkStreak += 1;
      else {
        streakColor = m.color;
        checkStreak = 1;
      }
    } else if (streakColor === m.color) {
      // Same attacker played a non-checking move -> check streak ends
      checkStreak = 0;
      streakColor = null;
    }

    // Combo counter escalates across brilliant sacs, checks, and chain captures within an attacking initiative
    const isForcingEvent = Boolean(sacInfo || after.inCheck || after.isCheckmate || (m.captured && comboColor === m.color));
    if (isForcingEvent) {
      if (comboColor === m.color) comboCount += 1;
      else {
        comboColor = m.color;
        comboCount = (after.inCheck || sacInfo) ? 1 : 0;
      }
    } else if (comboColor === m.color && !m.captured) {
      comboCount = 0;
      comboColor = null;
    }

    // Determine focus & zoom recommendation
    let focusSq = m.to;
    let recommendedZoom = 1.04;
    if (classification === 'brilliant' || after.isCheckmate) {
      recommendedZoom = 1.28;
      if (sacInfo && sacInfo.sq) focusSq = sacInfo.sq;
    } else if (classification === 'great' || classification === 'blunder') {
      recommendedZoom = 1.20;
    } else if (after.inCheck || checkStreak >= 2) {
      recommendedZoom = 1.18;
      // Focus toward checked King
      const oppK = Object.values(after.map).find((p) => p.type === 'k' && p.color !== m.color);
      if (oppK) focusSq = oppK.sq;
    } else if (m.captured) {
      recommendedZoom = 1.10;
    }

    movesOut.push({
      ply,
      moveNumber,
      color: m.color,
      san: m.san,
      uci,
      from: m.from,
      to: m.to,
      piece: m.piece,
      captured: m.captured || null,
      promotion: m.promotion || null,
      flags: m.flags,
      fenBefore: before.fen,
      fenAfter: after.fen,
      evalCp: after.eval.cp,
      mate: after.eval.mate,
      evalText: formatEvalText(after.eval.cp, after.eval.mate),
      winPctWhite: Number(wpAfterW.toFixed(2)),
      epLoss: Number(epLoss.toFixed(4)),
      pvGap: Number(pvGap.toFixed(4)),
      bestMoveBefore: before.eval.bestmove,
      classification,
      sacrifice: sacInfo || null,
      inCheck: after.inCheck,
      isCheckmate: after.isCheckmate,
      pins,
      hanging,
      checkStreak: streakColor ? { color: streakColor, count: checkStreak } : null,
      combo: comboColor && comboCount > 0 ? { color: comboColor, count: comboCount } : null,
      materialDeltaWhite: material.diffWhite,
      moverMaterialDelta: moverMatDelta,
      focusSq,
      recommendedZoom: Number(recommendedZoom.toFixed(2)),
    });
  }

  const out = {
    meta: {
      archetype: args.archetype,
      depth: args.depth,
      engine: 'Stockfish 19',
      headers,
      bookPlies: resolvedOpeningPlies,
      outOfBookPly: resolvedOpeningPlies < movesOut.length ? resolvedOpeningPlies + 1 : null,
      totalPlies: movesOut.length,
      startFen,
    },
    moves: movesOut,
  };

  fs.writeFileSync(outPath, JSON.stringify(out, null, 2));
  console.log(`[analyze_game] Wrote ${outPath}`);

  // Print tactical summary highlights
  const highlights = movesOut.filter((x) =>
    ['brilliant', 'great', 'blunder', 'mistake'].includes(x.classification) ||
    x.inCheck ||
    x.pins.length > 0 ||
    x.hanging.some((h) => h.enPrise && h.value >= 5)
  );
  console.log(`[analyze_game] Key tactical plies (${highlights.length}):`);
  for (const h of highlights) {
    const tag = `${h.moveNumber}${h.color === 'w' ? '.' : '...'}${h.san}`;
    const extras = [];
    if (h.classification !== 'good' && h.classification !== 'best' && h.classification !== 'excellent') extras.push(h.classification.toUpperCase());
    if (h.sacrifice) extras.push(`SAC(${h.sacrifice.reason}@${h.sacrifice.sq})`);
    if (h.hanging.some((hg) => hg.enPrise && hg.value >= 5)) {
      extras.push(`HANGING[${h.hanging.filter((hg) => hg.enPrise && hg.value >= 5).map((hg) => hg.color + hg.piece.toUpperCase() + '@' + hg.sq).join(',')}]`);
    }
    if (h.pins.length > 0) extras.push(`PINS(${h.pins.map((p) => p.pinnerSq + '->' + p.pinnedSq + '->' + p.targetSq).join(',')})`);
    if (h.checkStreak && h.inCheck) extras.push(`CHECKx${h.checkStreak.count}`);
    if (h.combo) extras.push(`COMBOx${h.combo.count}`);
    console.log(`  ply ${h.ply} ${tag.padEnd(10)} eval=${h.evalText.padEnd(6)} ${extras.join(' | ')}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
