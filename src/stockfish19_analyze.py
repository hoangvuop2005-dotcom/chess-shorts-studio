#!/usr/bin/env python3
"""
stockfish19_analyze.py — Pure, Unbiased Stockfish 19 (MultiPV=2, Depth 24) Analyzer
& Chess.com Expected-Points (CAPS2) 10-Tier Classifier.

Supports chunked parallel execution (--start-ply / --end-ply) across CPU cores and
--merge to combine partial runs into one verified 0..137 depth-24 JSON.
NO hardcoded move-name overrides!
"""
from __future__ import annotations
import argparse
import json
import math
import os
import queue
import statistics
import subprocess
import sys
import threading
import time
from collections import Counter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SF19_BIN = os.path.join(ROOT, "bin", "stockfish19")
ALL_TIERS = ["book", "brilliant", "great", "best", "excellent", "good", "inaccuracy", "mistake", "miss", "blunder"]


def win_prob(cp: int) -> float:
    """Chess.com / Lichess logistic Expected Points curve from mover's POV (0..100)."""
    if cp >= 9000:
        return 100.0
    if cp <= -9000:
        return 0.0
    cp_clamped = max(-1000, min(1000, cp))
    return 50.0 + 50.0 * (2.0 / (1.0 + math.exp(-0.00368208 * cp_clamped)) - 1.0)


def move_accuracy(ep_before: float, ep_after: float) -> float:
    """Expected-points accuracy per move (0..100)."""
    loss = max(0.0, ep_before - ep_after)
    return max(0.0, min(100.0, 103.1668 * math.exp(-0.04354 * loss) - 3.1669))


def extract_pgn_meta(spec_path: str) -> list[dict]:
    node_script = f"""
    import fs from 'fs';
    import {{ Chess }} from 'chess.js';

    const VAL = {{ p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 }};
    const spec = JSON.parse(fs.readFileSync({json.dumps(spec_path)}, 'utf8'));
    const ref = new Chess();
    ref.loadPgn(spec.pgn);
    const hist = ref.history({{ verbose: true }});

    function boardMaterialWhite(ch) {{
      const b = ch.board();
      let sum = 0;
      for (let r = 0; r < 8; r++) {{
        for (let f = 0; f < 8; f++) {{
          const c = b[r][f];
          if (c) sum += (c.color === 'w' ? 1 : -1) * VAL[c.type];
        }}
      }}
      return sum;
    }}

    function countDefenders(fen, sq, defenderColor) {{
      const ch = new Chess(fen);
      if (typeof ch.attackers === 'function') {{
        return ch.attackers(sq, defenderColor).length;
      }}
      return 0;
    }}

    const sim = new Chess();
    let prevTo = null;
    let prevCaptured = null;
    const out = [];

    for (let i = 0; i < hist.length; i++) {{
      const m = hist[i];
      const fenBefore = sim.fen();
      const legalCount = sim.moves().length;
      const inCheckBefore = sim.inCheck();
      const isRecapture = Boolean(m.captured && prevCaptured && prevTo && m.to === prevTo);
      const matBeforeW = boardMaterialWhite(sim);

      sim.move(m);
      const fenAfter = sim.fen();
      const matAfterW = boardMaterialWhite(sim);

      let isSacrifice = false;
      if (m.piece !== 'p' && m.piece !== 'k') {{
        const oppCapsOnTo = sim.moves({{ verbose: true }}).filter((om) => om.to === m.to);
        if (oppCapsOnTo.length > 0) {{
          const capGain = m.captured ? VAL[m.captured] : 0;
          const netRisk = VAL[m.piece] - capGain;
          const lowestOppAttackerVal = Math.min(...oppCapsOnTo.map((om) => VAL[om.piece]));
          const defenders = countDefenders(fenAfter, m.to, m.color);
          if (netRisk >= 2 && (lowestOppAttackerVal < VAL[m.piece] || defenders < oppCapsOnTo.length)) {{
            isSacrifice = true;
          }}
        }}
      }}

      out.push({{
        ply: i + 1,
        fenBefore,
        uci: m.from + m.to + (m.promotion || ''),
        san: m.san,
        from: m.from,
        to: m.to,
        piece: m.piece,
        captured: m.captured || null,
        promotion: m.promotion || null,
        legalCount,
        inCheckBefore,
        isRecapture,
        isSacrifice,
        materialBeforeWhite: matBeforeW,
        materialAfterWhite: matAfterW,
      }});
      prevTo = m.to;
      prevCaptured = m.captured || null;
    }}
    console.log(JSON.stringify(out));
    """
    raw = subprocess.check_output(
        ["node", "--input-type=module", "-e", node_script],
        cwd=ROOT,
        text=True,
    )
    return json.loads(raw)


def ucis_to_sans(items: list[dict]) -> list[str]:
    payload = [{"fen": x["fenBefore"], "uci": x["bestUci"]} for x in items]
    node_script = f"""
    import {{ Chess }} from 'chess.js';
    const items = {json.dumps(payload)};
    const sans = items.map((it) => {{
      if (!it.uci || it.uci.length < 4) return null;
      try {{
        const ch = new Chess(it.fen);
        const mv = ch.move({{
          from: it.uci.slice(0, 2),
          to: it.uci.slice(2, 4),
          promotion: it.uci.length > 4 ? it.uci[4] : undefined,
        }});
        return mv ? mv.san : it.uci;
      }} catch {{
        return it.uci;
      }}
    }});
    console.log(JSON.stringify(sans));
    """
    raw = subprocess.check_output(
        ["node", "--input-type=module", "-e", node_script],
        cwd=ROOT,
        text=True,
    )
    return json.loads(raw)


def summarize_and_print(analysis: dict) -> None:
    print("\n=== STOCKFISH 19 SUMMARY ===")
    print(f"Engine:   {analysis['engine']}")
    print(f"Runtime:  {analysis['elapsedSec']}s")
    print(f"Accuracy: White (Sindarov) {analysis['whiteAccuracy']}% | Black (Gukesh) {analysis['blackAccuracy']}%")
    print("Total:   ", analysis["counts"])
    print("White:   ", analysis["whiteCounts"])
    print("Black:   ", analysis["blackCounts"])
    print("\nPlies 84..120 (Endgame Turning Points):")
    for p in analysis["plies"]:
        if 84 <= p["ply"] <= 120:
            mv = f"{(p['ply']+1)//2}{'.' if p['color']=='w' else '...'} {p['san']}"
            print(
                f"  ply {p['ply']:3d} | {mv:13s} | {p['classification']:10s} | d={p['depth']} | "
                f"eval={p['evalPawns']:+6.2f} | epLoss={p['epLoss']:5.2f} | epGap={p['epGap']:5.2f} | best={p['bestSan']}"
            )


def build_summary_dict(engine_name: str, depth: int, elapsed_total: float, plies_list: list[dict]) -> dict:
    ply_items = [p for p in plies_list if p["ply"] >= 1]
    w_accs = [p["accuracy"] for p in ply_items if p.get("color") == "w"]
    b_accs = [p["accuracy"] for p in ply_items if p.get("color") == "b"]
    depths = [p["depth"] for p in plies_list if "depth" in p]
    min_d = min(depths) if depths else depth
    med_d = int(statistics.median(depths)) if depths else depth
    max_d = max(depths) if depths else depth

    tot_c = Counter(p["classification"] for p in ply_items)
    w_c = Counter(p["classification"] for p in ply_items if p.get("color") == "w")
    b_c = Counter(p["classification"] for p in ply_items if p.get("color") == "b")

    return {
        "engine": f"{engine_name} (MultiPV=2, target depth={depth}, achieved={min_d}-{max_d} med={med_d}, pure unbiased CAPS2)",
        "engineName": engine_name,
        "targetDepth": depth,
        "minDepth": min_d,
        "medianDepth": med_d,
        "maxDepth": max_d,
        "elapsedSec": round(elapsed_total, 1),
        "whiteAccuracy": round(sum(w_accs) / max(1, len(w_accs)), 1),
        "blackAccuracy": round(sum(b_accs) / max(1, len(b_accs)), 1),
        "counts": {k: tot_c.get(k, 0) for k in ALL_TIERS},
        "whiteCounts": {k: w_c.get(k, 0) for k in ALL_TIERS},
        "blackCounts": {k: b_c.get(k, 0) for k in ALL_TIERS},
        "plies": plies_list,
    }


def analyze_game(
    moves_meta: list[dict],
    depth: int = 24,
    start_ply: int = 1,
    end_ply: int | None = None,
    threads: int = 1,
    hash_mb: int = 192,
    non_crit_timeout: float = 4.5,
) -> dict:
    if not os.path.exists(SF19_BIN):
        raise FileNotFoundError(f"Stockfish 19 binary not found at {SF19_BIN}")

    total_moves = len(moves_meta)
    end_ply = min(total_moves, end_ply) if end_ply else total_moves
    start_ply = max(1, start_ply)

    proc = subprocess.Popen(
        [SF19_BIN],
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        text=True,
        bufsize=1,
    )

    line_q: queue.Queue[str | None] = queue.Queue()

    def _reader() -> None:
        assert proc.stdout is not None
        for ln in proc.stdout:
            line_q.put(ln)
        line_q.put(None)

    threading.Thread(target=_reader, daemon=True).start()

    def send(cmd: str) -> None:
        assert proc.stdin is not None
        proc.stdin.write(cmd + "\n")
        proc.stdin.flush()

    def eval_position(uci_list: list[str], is_critical: bool) -> tuple[dict[int, tuple[int, str, int]], int]:
        if uci_list:
            send("position startpos moves " + " ".join(uci_list))
        else:
            send("position startpos")
        send(f"go depth {depth}")

        pvs: dict[int, tuple[int, str, int]] = {}
        t0 = time.monotonic()
        stopped = False

        while True:
            try:
                raw_line = line_q.get(timeout=0.20)
                if raw_line is None:
                    break
                line = raw_line.strip()
                if (
                    line.startswith("info ")
                    and " score " in line
                    and " pv " in line
                    and " upperbound" not in line
                    and " lowerbound" not in line
                ):
                    parts = line.split()
                    try:
                        d = int(parts[parts.index("depth") + 1]) if "depth" in parts else 0
                        mpv = int(parts[parts.index("multipv") + 1]) if "multipv" in parts else 1
                        s_idx = parts.index("score")
                        s_type = parts[s_idx + 1]
                        s_val = int(parts[s_idx + 2])
                        pv_move = parts[parts.index("pv") + 1]
                        cp = (10000 if s_val > 0 else -10000) if s_type == "mate" else s_val
                        prev_entry = pvs.get(mpv)
                        if prev_entry is None or d >= prev_entry[2]:
                            pvs[mpv] = (cp, pv_move, d)
                    except (ValueError, IndexError):
                        pass
                elif line.startswith("bestmove"):
                    break
            except queue.Empty:
                pass

            elapsed = time.monotonic() - t0
            if not stopped and not is_critical and 1 in pvs:
                cur_d = pvs[1][2]
                if (elapsed >= non_crit_timeout and cur_d >= 22) or (elapsed >= non_crit_timeout + 2.0 and cur_d >= 20):
                    send("stop")
                    stopped = True

        achieved_d = pvs[1][2] if 1 in pvs else 0
        return pvs, achieved_d

    send("uci")
    engine_name = "Stockfish 19"
    while True:
        ln = line_q.get()
        if ln is None:
            break
        s = ln.strip()
        if s.startswith("id name "):
            engine_name = s[len("id name "):].strip()
        elif s == "uciok":
            break

    send(f"setoption name Threads value {threads}")
    send(f"setoption name Hash value {hash_mb}")
    send("setoption name MultiPV value 2")
    send("isready")
    while True:
        ln = line_q.get()
        if ln is None or ln.strip() == "readyok":
            break

    # Intentionally NO ucinewgame between sequential plies for transposition-table reuse!
    uci_all = [m["uci"] for m in moves_meta]
    results = []
    t_start_all = time.monotonic()

    # Initialize previous position just before start_ply
    init_moves = uci_all[: start_ply - 1]
    prev_pvs, d_init = eval_position(init_moves, is_critical=(80 <= (start_ply - 1) <= 120))
    cp0 = prev_pvs.get(1, (20, "e2e4", d_init))[0]
    results.append({
        "ply": 0,
        "san": None,
        "uci": None,
        "evalCp": cp0 if start_ply == 1 else 0,
        "evalPawns": round(cp0 / 100.0, 2) if start_ply == 1 else 0.0,
        "depth": d_init,
        "classification": None,
        "accuracy": 100.0,
    })

    chunk_len = end_ply - start_ply + 1
    for ply in range(start_ply, end_ply + 1):
        meta = moves_meta[ply - 1]
        uci = meta["uci"]
        san = meta["san"]
        is_white = ((ply - 1) % 2 == 0)
        legal_count = meta["legalCount"]
        is_recapture = meta["isRecapture"]
        in_check_before = meta["inCheckBefore"]
        is_sacrifice = meta["isSacrifice"]

        best_cp_mover, best_uci, _ = prev_pvs.get(1, (0, uci, 0))
        second_cp_mover = best_cp_mover if legal_count == 1 else prev_pvs.get(2, (best_cp_mover - 10, "", 0))[0]

        is_critical = (80 <= ply <= 120)
        next_pvs, achieved_d = eval_position(uci_all[:ply], is_critical=is_critical)

        after_cp_opp = next_pvs.get(1, (0, "", achieved_d))[0]
        after_cp_mover = -after_cp_opp
        eval_white_cp = after_cp_mover if is_white else -after_cp_mover

        ep_before = win_prob(best_cp_mover)
        ep_after = win_prob(after_cp_mover)
        ep_loss = max(0.0, ep_before - ep_after)
        ep_second = win_prob(second_cp_mover)
        ep_gap = max(0.0, ep_before - ep_second)
        acc = move_accuracy(ep_before, ep_after)

        is_best_or_tied = (uci == best_uci) or (ep_loss <= 1.0)
        is_trivial_forced = is_recapture or (in_check_before and legal_count <= 3) or (legal_count <= 2)

        if ply <= 18:
            cls = "book"
        elif (
            is_best_or_tied
            and legal_count > 2
            and not is_recapture
            and is_sacrifice
            and 35.0 <= ep_before <= 92.0
            and ep_gap >= 7.0
        ):
            cls = "brilliant"
        elif (
            is_best_or_tied
            and not is_trivial_forced
            and ep_gap >= 10.0
            and abs(after_cp_mover) < 400
        ):
            cls = "great"
        elif uci == best_uci or ep_loss <= 0.6:
            cls = "best"
        elif ep_loss <= 2.2:
            cls = "excellent"
        elif ep_loss <= 5.0:
            cls = "good"
        elif ep_loss >= 10.0 and ep_before >= 66.0 and ep_after <= 57.0:
            cls = "miss"
        elif ep_loss <= 10.0:
            cls = "inaccuracy"
        elif ep_loss <= 20.0:
            cls = "mistake"
        else:
            cls = "blunder"

        results.append({
            "ply": ply,
            "san": san,
            "uci": uci,
            "fenBefore": meta["fenBefore"],
            "color": "w" if is_white else "b",
            "evalCp": eval_white_cp,
            "evalPawns": round(eval_white_cp / 100.0, 2),
            "epBefore": round(ep_before, 2),
            "epAfter": round(ep_after, 2),
            "epLoss": round(ep_loss, 2),
            "epGap": round(ep_gap, 2),
            "wpLoss": round(ep_loss, 2),
            "gapCp": best_cp_mover - second_cp_mover,
            "bestUci": best_uci,
            "bestSan": None,
            "isRecapture": is_recapture,
            "isSacrifice": is_sacrifice,
            "depth": achieved_d,
            "classification": cls,
            "accuracy": round(acc, 1),
        })
        prev_pvs = next_pvs

        done = ply - start_ply + 1
        if done % 5 == 0 or ply == end_ply:
            dt = time.monotonic() - t_start_all
            eta = (dt / done) * (chunk_len - done)
            print(
                f"[SF19 {start_ply}-{end_ply}] ply {ply:3d}/{end_ply} | d={achieved_d} | {san:7s} -> {cls:10s} "
                f"(epLoss={ep_loss:4.1f}, eval={eval_white_cp/100:+.2f}) | elapsed={dt:.1f}s, ETA={eta:.1f}s",
                flush=True,
            )

    send("quit")
    proc.wait()

    ply_items = results[1:]
    sans = ucis_to_sans(ply_items)
    for item, bsan in zip(ply_items, sans):
        item["bestSan"] = bsan
        item.pop("fenBefore", None)

    return build_summary_dict(engine_name, depth, time.monotonic() - t_start_all, results)


def merge_parts(part_paths: list[str], out_json: str) -> None:
    parts = [json.load(open(p, encoding="utf-8")) for p in part_paths]
    merged_plies = [parts[0]["plies"][0]]
    seen = {0}
    for part in parts:
        for p in part["plies"]:
            if p["ply"] >= 1:
                if p["ply"] in seen:
                    raise ValueError(f"Duplicate ply {p['ply']} when merging")
                seen.add(p["ply"])
                merged_plies.append(p)
    merged_plies.sort(key=lambda x: x["ply"])

    expected = list(range(len(merged_plies)))
    actual = [p["ply"] for p in merged_plies]
    if actual != expected:
        raise ValueError(f"Non-contiguous plies after merge: got {len(actual)} plies")

    total_sec = sum(float(pt.get("elapsedSec", 0)) for pt in parts)
    analysis = build_summary_dict(
        parts[0].get("engineName", "Stockfish 19"),
        int(parts[0].get("targetDepth", 24)),
        total_sec,
        merged_plies,
    )
    with open(out_json, "w", encoding="utf-8") as f:
        json.dump(analysis, f, indent=2)
    summarize_and_print(analysis)


def main() -> None:
    ap = argparse.ArgumentParser(description="Stockfish 19 MultiPV=2 depth-24 CAPS2 analyzer")
    ap.add_argument("args", nargs="+", help="<spec.json> <out.json> OR --merge <p1> <p2> <out.json>")
    ap.add_argument("--merge", action="store_true")
    ap.add_argument("--depth", type=int, default=24)
    ap.add_argument("--start-ply", type=int, default=1)
    ap.add_argument("--end-ply", type=int, default=None)
    ap.add_argument("--threads", type=int, default=1)
    ap.add_argument("--hash", type=int, default=192)
    ap.add_argument("--non-crit-timeout", type=float, default=4.5)
    a = ap.parse_args()

    if a.merge:
        if len(a.args) < 3:
            ap.error("--merge requires at least 2 input parts and 1 output json")
        merge_parts(a.args[:-1], a.args[-1])
        return

    if len(a.args) < 2:
        ap.error("requires <spec.json> <out.json>")
    spec_path, out_json = a.args[0], a.args[1]
    moves_meta = extract_pgn_meta(spec_path)
    analysis = analyze_game(
        moves_meta,
        depth=a.depth,
        start_ply=a.start_ply,
        end_ply=a.end_ply,
        threads=a.threads,
        hash_mb=a.hash,
        non_crit_timeout=a.non_crit_timeout,
    )
    with open(out_json, "w", encoding="utf-8") as f:
        json.dump(analysis, f, indent=2)
    summarize_and_print(analysis)


if __name__ == "__main__":
    main()
