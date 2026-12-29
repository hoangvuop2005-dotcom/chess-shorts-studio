#!/usr/bin/env python3
"""
studio/kinetic_puzzle/verify_kinetic_qa.py

Strict 30fps + 5ms real 35-110Hz sub-bass forensic QA verifier for Kinetic Puzzle Shorts.
Closes the blind spots of legacy 5fps / 8th-note / +/-140ms checks:
  1. Real 35-110Hz sub-bass kick alignment directly on muxed MP4 audio:
       - median |cue - nearest_kick| <= 35.0 ms
       - |dropTime - nearest_kick| <= 30.0 ms
  2. Real drop contrast directly on muxed MP4 audio:
       - rms_ratio >= 1.25
       - sub_bass_ratio >= 3.0x
  3. Slow piece glide durations from script JSON:
       - 0.42s <= tMoveDur <= 0.65s for every move/miss event
  4. Slow "Mistake" montage measured at FULL 30fps on decoded MP4 frames:
       - cutDur >= 0.18s
       - pixel-measured mean ms/card >= 170.0 ms
  5. Rewind-before-Mistake-ends invariant:
       - montage.tStart < rewind.tStart < rewind.tEnd <= montage.tEnd
       - (montage.tEnd - rewind.tStart) >= 0.25s
  6. Generates 4 timestamped 33ms-step forensic strips for visual inspection:
       - strip_prelude_e3_Ke6.jpg
       - strip_e1Q_miss.jpg
       - strip_mistake_rewind.jpg
       - strip_drop_green_mate.jpg
"""
import argparse
import json
import os
import subprocess
import sys
import tempfile

import numpy as np
import soundfile as sf
from PIL import Image, ImageDraw
from scipy.signal import butter, find_peaks, sosfiltfilt


def extract_mono_48k(media_path: str, sr: int = 48000):
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
        tmp_wav = tf.name
    try:
        subprocess.run(
            [
                "ffmpeg", "-y", "-v", "error",
                "-i", media_path, "-vn",
                "-ar", str(sr), "-ac", "1", "-c:a", "pcm_f32le",
                tmp_wav,
            ],
            check=True,
        )
        y, file_sr = sf.read(tmp_wav, dtype="float64")
        return y, file_sr
    finally:
        if os.path.exists(tmp_wav):
            os.remove(tmp_wav)


def detect_sub_bass_kicks(mono: np.ndarray, sr: int, hop_ms: float = 5.0):
    """Bandpass 35-110Hz and detect punchy kick attack onsets with 5ms resolution."""
    sos = butter(4, [35.0, 110.0], btype="bandpass", fs=sr, output="sos")
    sub = sosfiltfilt(sos, mono)

    hop = max(1, int(round(sr * hop_ms / 1000.0)))
    win = max(hop, int(round(sr * 0.020)))  # 20ms RMS window for attack clarity
    n_frames = max(1, (len(sub) - win) // hop + 1)
    env = np.empty(n_frames, dtype=np.float64)
    for i in range(n_frames):
        s = i * hop
        seg = sub[s:s + win]
        env[i] = float(np.sqrt(np.mean(seg * seg)))

    # Positive first-difference flux highlights transient kick attacks
    flux = np.maximum(0.0, np.diff(env, prepend=env[0]))
    norm_env = env / max(1e-9, float(np.percentile(env, 98)))
    norm_flux = flux / max(1e-9, float(np.percentile(flux, 98)))

    # Strong attacks in both raw level and positive slope; min distance 180ms (~330 BPM max)
    min_dist = int(round(0.180 / (hop / sr)))
    peaks, _ = find_peaks(norm_flux, height=0.22, distance=min_dist, prominence=0.14)
    # Snap each peak slightly earlier to half-rise of the attack for crisp transient timing
    kick_times = []
    kick_strengths = []
    for p in peaks:
        p_val = norm_flux[p]
        q = p
        while q > 0 and norm_flux[q - 1] > 0.35 * p_val and (p - q) <= 6:
            q -= 1
        # Keep peaks with meaningful sub-bass presence right after onset
        post_max = float(np.max(norm_env[q:min(len(norm_env), q + 8)]))
        if post_max >= 0.25:
            t_kick = (q * hop + 0.5 * hop) / sr
            kick_times.append(t_kick)
            kick_strengths.append(post_max)
    return np.array(kick_times, dtype=np.float64), np.array(kick_strengths, dtype=np.float64), sub


def compute_drop_contrast(mono: np.ndarray, sub: np.ndarray, sr: int, drop_t: float):
    pre_i0 = max(0, int(round((drop_t - 2.5) * sr)))
    pre_i1 = max(pre_i0 + 1, int(round((drop_t - 0.10) * sr)))
    post_i0 = max(0, int(round(drop_t * sr)))
    post_i1 = min(len(mono), int(round((drop_t + 2.0) * sr)))

    pre_rms = float(np.sqrt(np.mean(mono[pre_i0:pre_i1] ** 2)))
    post_rms = float(np.sqrt(np.mean(mono[post_i0:post_i1] ** 2)))
    pre_sub = float(np.sqrt(np.mean(sub[pre_i0:pre_i1] ** 2)))
    post_sub = float(np.sqrt(np.mean(sub[post_i0:post_i1] ** 2)))
    return {
        "rms_ratio": post_rms / max(1e-9, pre_rms),
        "sub_bass_ratio": post_sub / max(1e-9, pre_sub),
        "pre_rms": pre_rms,
        "post_rms": post_rms,
        "pre_sub": pre_sub,
        "post_sub": post_sub,
    }


def extract_frame_rgb(mp4_path: str, t: float, width: int = 360) -> Image.Image:
    raw = subprocess.run(
        [
            "ffmpeg", "-v", "error", "-ss", f"{max(0.0, t):.4f}",
            "-i", mp4_path, "-frames:v", "1",
            "-vf", f"scale={width}:-1",
            "-f", "image2pipe", "-vcodec", "png", "-",
        ],
        capture_output=True,
        check=True,
    ).stdout
    import io
    return Image.open(io.BytesIO(raw)).convert("RGB")


def extract_window_frames_30fps(mp4_path: str, t0: float, t1: float, width: int = 320, fps: int = 30):
    dur = max(0.1, t1 - t0)
    raw = subprocess.run(
        [
            "ffmpeg", "-v", "error",
            "-ss", f"{max(0.0, t0):.4f}",
            "-t", f"{dur:.4f}",
            "-i", mp4_path,
            "-vf", f"fps={fps},scale={width}:{width}",
            "-f", "rawvideo", "-pix_fmt", "rgb24", "-",
        ],
        capture_output=True,
        check=True,
    ).stdout
    frame_bytes = width * width * 3
    n = len(raw) // frame_bytes
    arr = np.frombuffer(raw[:n * frame_bytes], dtype=np.uint8).reshape((n, width, width, 3))
    return arr


def measure_mistake_card_pace(mp4_path: str, t_start: float, t_end: float, fade_in: float = 0.14, fade_out: float = 0.22):
    # Measure inside the crisp inner plateau (skipping fade-in/fade-out edges)
    w0 = t_start + min(0.20, max(0.06, fade_in))
    w1 = t_end - min(0.26, max(0.06, fade_out))
    if w1 <= w0 + 0.4:
        w0, w1 = t_start, t_end
    frames = extract_window_frames_30fps(mp4_path, w0, w1, width=256, fps=30)
    if len(frames) < 4:
        return {"cuts": 0, "mean_ms_per_card": 0.0, "n_frames": len(frames), "window": [w0, w1]}

    # Crop central Mistake typography band (y: 44%..74%, x: 12%..88%)
    y0, y1 = int(256 * 0.44), int(256 * 0.74)
    x0, x1 = int(256 * 0.12), int(256 * 0.88)
    roi = frames[:, y0:y1, x0:x1, :].astype(np.float32)
    diffs = np.mean(np.abs(roi[1:] - roi[:-1]), axis=(1, 2, 3))

    # A typography card swap produces a sharp spike relative to quiet hold frames
    med = float(np.median(diffs))
    p90 = float(np.percentile(diffs, 90))
    thresh = max(14.0, med + 0.42 * (p90 - med))
    cut_idxs, _ = find_peaks(diffs, height=thresh, distance=3, prominence=6.0)
    n_cuts = len(cut_idxs)
    win_ms = (w1 - w0) * 1000.0
    if n_cuts >= 2:
        mean_ms = float(np.mean(np.diff(cut_idxs)) * (1000.0 / 30.0))
        med_ms = float(np.median(np.diff(cut_idxs)) * (1000.0 / 30.0))
    else:
        mean_ms = win_ms / max(1, n_cuts + 1)
        med_ms = mean_ms
    return {
        "window": [round(w0, 4), round(w1, 4)],
        "n_frames": int(len(frames)),
        "cuts": int(n_cuts),
        "cut_times": [round(w0 + (idx + 1) / 30.0, 4) for idx in cut_idxs.tolist()],
        "mean_ms_per_card": round(mean_ms, 2),
        "median_ms_per_card": round(med_ms, 2),
        "cards_per_sec": round(1000.0 / max(1e-3, mean_ms), 2),
        "threshold": round(thresh, 2),
        "median_diff": round(med, 2),
        "p90_diff": round(p90, 2),
    }


def make_strip(mp4_path: str, times: list, title: str, out_jpg: str, cols: int = 6, tile_w: int = 300):
    imgs = []
    for t in times:
        im = extract_frame_rgb(mp4_path, t, width=tile_w)
        imgs.append((t, im))
    if not imgs:
        return
    tile_h = imgs[0][1].height
    rows = (len(imgs) + cols - 1) // cols
    hdr_h = 34
    canvas = Image.new("RGB", (cols * tile_w, hdr_h + rows * tile_h), (12, 14, 18))
    draw = ImageDraw.Draw(canvas)
    draw.text((10, 10), title, fill=(0, 245, 255))
    for i, (t, im) in enumerate(imgs):
        r, c = divmod(i, cols)
        x = c * tile_w
        y = hdr_h + r * tile_h
        canvas.paste(im, (x, y))
        f_idx = int(round(t * 30.0))
        label = f"f{f_idx:03d} {t:.3f}s"
        draw.rectangle([x + 4, y + 4, x + 132, y + 24], fill=(0, 0, 0))
        draw.text((x + 8, y + 8), label, fill=(255, 230, 80))
    os.makedirs(os.path.dirname(os.path.abspath(out_jpg)), exist_ok=True)
    canvas.save(out_jpg, quality=90)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("mp4", help="Muxed rendered MP4 path")
    ap.add_argument("script_json", help="Script JSON path")
    ap.add_argument("--strip-dir", default="/tmp/v13_qa", help="Output directory for 33ms forensic strips")
    ap.add_argument("--raw-wav", default=None, help="Optional raw WAV to double-check drop contrast")
    ap.add_argument("--json-out", default=None, help="Optional JSON report path")
    args = ap.parse_args()

    with open(args.script_json, "r", encoding="utf-8") as f:
        script = json.load(f)

    events = script.get("events", [])
    anc = script.get("anchors", {})
    cues = script.get("qaAnchors", {}).get("beatAlignedCues", [])
    drop_t = float(script.get("music", {}).get("dropTime", anc.get("dropTime", 0.0)))

    mono, sr = extract_mono_48k(args.mp4, sr=48000)
    kicks, strengths, sub = detect_sub_bass_kicks(mono, sr, hop_ms=5.0)
    contrast_mp4 = compute_drop_contrast(mono, sub, sr, drop_t)

    # Optional raw WAV contrast check
    contrast_raw = None
    if args.raw_wav and os.path.exists(args.raw_wav):
        raw_mono, raw_sr = extract_mono_48k(args.raw_wav, sr=48000)
        _, _, raw_sub = detect_sub_bass_kicks(raw_mono, raw_sr, hop_ms=5.0)
        contrast_raw = compute_drop_contrast(raw_mono, raw_sub, raw_sr, drop_t)

    # 1. Sub-bass kick alignment for every cue + drop
    cue_results = []
    for c in cues:
        ct = float(c["t"])
        if len(kicks) > 0:
            idx = int(np.argmin(np.abs(kicks - ct)))
            nk = float(kicks[idx])
            err_ms = (ct - nk) * 1000.0
        else:
            nk = None
            err_ms = 9999.0
        cue_results.append({
            "label": c.get("label", ""),
            "cue_t": round(ct, 4),
            "nearest_kick_t": round(nk, 4) if nk is not None else None,
            "err_ms": round(err_ms, 2),
            "abs_err_ms": round(abs(err_ms), 2),
        })

    abs_errs = [r["abs_err_ms"] for r in cue_results]
    median_err_ms = float(np.median(abs_errs)) if abs_errs else 9999.0
    max_err_ms = float(np.max(abs_errs)) if abs_errs else 9999.0
    drop_kick_err = min([r["abs_err_ms"] for r in cue_results if "brilliant" in r["label"]], default=9999.0)
    if drop_kick_err == 9999.0 and len(kicks) > 0:
        drop_kick_err = float(np.min(np.abs(kicks - drop_t)) * 1000.0)

    # 3. Slow piece glide durations
    glide_checks = []
    bad_glides = []
    for ev in events:
        if ev.get("type") in ("move", "miss"):
            d = float(ev.get("tMoveDur", 0.0))
            ok = 0.42 <= d <= 0.65
            row = {"type": ev["type"], "phase": ev.get("phase"), "san": ev.get("san"), "t": ev.get("t"), "tMoveDur": round(d, 4), "ok": ok}
            glide_checks.append(row)
            if not ok:
                bad_glides.append(row)

    # 4. Slow "Mistake" montage check at 30fps
    montage_ev = next((e for e in events if e.get("type") == "mistakeMontage"), None)
    rewind_ev = next((e for e in events if e.get("type") == "rewind"), None)
    if montage_ev:
        m_cut_dur = float(montage_ev.get("cutDur", 0.0))
        mistake_pace = measure_mistake_card_pace(
            args.mp4,
            float(montage_ev["tStart"]),
            float(montage_ev["tEnd"]),
            float(montage_ev.get("fadeInSec", 0.14)),
            float(montage_ev.get("fadeOutSec", 0.22)),
        )
    else:
        m_cut_dur = 0.0
        mistake_pace = {"cuts": 0, "mean_ms_per_card": 0.0}

    # 5. Rewind-before-Mistake-ends check
    rewind_ok = False
    rewind_margin = 0.0
    if montage_ev and rewind_ev:
        ms, me = float(montage_ev["tStart"]), float(montage_ev["tEnd"])
        rs, re_ = float(rewind_ev["tStart"]), float(rewind_ev["tEnd"])
        rewind_margin = me - rs
        rewind_ok = (ms < rs < re_ <= me) and (rewind_margin >= 0.25)

    # 6. Generate 4 crisp 33ms-step forensic strips
    os.makedirs(args.strip_dir, exist_ok=True)
    moves = [e for e in events if e.get("type") == "move"]
    miss_ev = next((e for e in events if e.get("type") == "miss"), None)
    br_ev = next((e for e in events if e.get("type") == "brilliantDrop"), None)
    dur = float(script.get("meta", {}).get("duration", 25.5))

    step = 1.0 / 30.0
    # Strip 1: Prelude moves 1 & 2 (e3 + Ke6)
    s1_times = []
    for mv in moves[:2]:
        mt = float(mv["t"])
        md = float(mv["tMoveDur"])
        s1_times.extend([mt + i * (md / 5.0) for i in range(6)])
    make_strip(
        args.mp4, s1_times,
        "Strip 1: Prelude e3 & Ke6 smooth cosine glide (sampled start..land)",
        os.path.join(args.strip_dir, "strip_prelude_e3_Ke6.jpg"),
        cols=6, tile_w=280,
    )

    # Strip 2: e1=Q promotion + miss g6+
    s2_times = []
    promo_mv = next((m for m in moves if m.get("phase") == "prelude" and m.get("promotion")), moves[min(4, len(moves) - 1)])
    pt0, pd0 = float(promo_mv["t"]), float(promo_mv["tMoveDur"])
    s2_times.extend([pt0 + i * (pd0 / 5.0) for i in range(6)])
    if miss_ev:
        mt0, md0 = float(miss_ev["t"]), float(miss_ev["tMoveDur"])
        s2_times.extend([mt0 + i * (md0 / 5.0) for i in range(6)])
    make_strip(
        args.mp4, s2_times,
        "Strip 2: e1=Q promotion morph & miss g6+ glide",
        os.path.join(args.strip_dir, "strip_e1Q_miss.jpg"),
        cols=6, tile_w=280,
    )

    # Strip 3: Mistake slow montage + Rewind BEFORE Mistake finishes (33ms-ish dense strip)
    s3_times = []
    if montage_ev and rewind_ev:
        rs = float(rewind_ev["tStart"])
        ms = float(montage_ev["tStart"])
        me = float(montage_ev["tEnd"])
        # 6 frames during Mistake plateau showing card pace (every 2f = 66.7ms) + 12 frames covering rewind inside Mistake (every 1f = 33.3ms!)
        mid_m = ms + 0.55
        s3_times.extend([mid_m + i * (2 * step) for i in range(6)])
        rw_span = max(0.30, me - rs)
        s3_times.extend([min(dur - 0.04, rs - 0.06 + i * (rw_span / 10.0)) for i in range(12)])
    make_strip(
        args.mp4, s3_times,
        "Strip 3: Slow Mistake cards (top) & Rewind completing BEFORE Mistake ends (bottom)",
        os.path.join(args.strip_dir, "strip_mistake_rewind.jpg"),
        cols=6, tile_w=280,
    )

    # Strip 4: Drop Rh6+!! + Green Slam + Checkmate g8=Q# morph + King topple
    s4_times = []
    if br_ev:
        bt = float(br_ev["t"])
        s4_times.extend([bt - 0.066, bt, bt + 0.133])
    gs = anc.get("greenSlamTime")
    if gs:
        s4_times.extend([gs - 0.10, gs, gs + 0.16])
    mm = anc.get("mateMorphTime")
    if mm:
        s4_times.extend([mm - 0.25, mm - 0.033, mm, mm + 0.30, mm + 0.65, min(dur - 0.35, mm + 2.10)])
    make_strip(
        args.mp4, s4_times,
        "Strip 4: Drop Rh6+!! / Green Slam / g8=Q# Checkmate & Topple",
        os.path.join(args.strip_dir, "strip_drop_green_mate.jpg"),
        cols=6, tile_w=280,
    )

    # Evaluate strict gates
    gates = {
        "kick_median_le_35ms": median_err_ms <= 35.0,
        "drop_kick_le_30ms": drop_kick_err <= 30.0,
        "drop_rms_ge_1_25": contrast_mp4["rms_ratio"] >= 1.25,
        "drop_sub_ge_3_0x": contrast_mp4["sub_bass_ratio"] >= 3.0,
        "all_glides_0_42_to_0_65": len(bad_glides) == 0 and len(glide_checks) > 0,
        "mistake_cutdur_ge_0_18": m_cut_dur >= 0.18,
        "mistake_30fps_mean_ge_170ms": mistake_pace.get("mean_ms_per_card", 0.0) >= 170.0,
        "rewind_before_mistake_ends": rewind_ok,
    }
    all_pass = all(gates.values())

    report = {
        "mp4": args.mp4,
        "script": args.script_json,
        "overall": "PASS" if all_pass else "FAIL",
        "gates": gates,
        "kick_alignment": {
            "num_detected_kicks": int(len(kicks)),
            "median_abs_err_ms": round(median_err_ms, 2),
            "max_abs_err_ms": round(max_err_ms, 2),
            "drop_kick_err_ms": round(drop_kick_err, 2),
            "cues": cue_results,
        },
        "drop_contrast_mp4": contrast_mp4,
        "drop_contrast_raw_wav": contrast_raw,
        "glides": glide_checks,
        "mistake_montage": {
            "tStart": montage_ev.get("tStart") if montage_ev else None,
            "tEnd": montage_ev.get("tEnd") if montage_ev else None,
            "cutDur": m_cut_dur,
            "measured_30fps": mistake_pace,
        },
        "rewind_overlap": {
            "rewind_tStart": rewind_ev.get("tStart") if rewind_ev else None,
            "rewind_tEnd": rewind_ev.get("tEnd") if rewind_ev else None,
            "montage_tEnd": montage_ev.get("tEnd") if montage_ev else None,
            "margin_before_montage_end_sec": round(rewind_margin, 4),
            "ok": rewind_ok,
        },
        "strips_dir": args.strip_dir,
    }

    if args.json_out:
        with open(args.json_out, "w", encoding="utf-8") as f:
            json.dump(report, f, indent=2)

    print(f"\n=== STRICT 30fps + SUB-BASS FORENSIC QA: {report['overall']} ===")
    for k, v in gates.items():
        print(f"  [{'PASS' if v else 'FAIL'}] {k}")
    print(
        f"Kick alignment: median={median_err_ms:.2f}ms  max={max_err_ms:.2f}ms  "
        f"drop_err={drop_kick_err:.2f}ms  (kicks={len(kicks)})"
    )
    print(
        f"Drop contrast (MP4): rms_ratio={contrast_mp4['rms_ratio']:.3f}  "
        f"sub_bass_ratio={contrast_mp4['sub_bass_ratio']:.2f}x"
    )
    if contrast_raw:
        print(
            f"Drop contrast (RAW): rms_ratio={contrast_raw['rms_ratio']:.3f}  "
            f"sub_bass_ratio={contrast_raw['sub_bass_ratio']:.2f}x"
        )
    print(
        f"Mistake 30fps pace: cutDur={m_cut_dur:.4f}s  cuts={mistake_pace.get('cuts')}  "
        f"mean={mistake_pace.get('mean_ms_per_card')}ms/card  "
        f"median={mistake_pace.get('median_ms_per_card')}ms/card  "
        f"({mistake_pace.get('cards_per_sec')} cards/s)"
    )
    print(
        f"Rewind inside Mistake: rewind=[{report['rewind_overlap']['rewind_tStart']}..{report['rewind_overlap']['rewind_tEnd']}] "
        f"montage_end={report['rewind_overlap']['montage_tEnd']} "
        f"margin={rewind_margin:.3f}s"
    )
    print("Per-cue kick errors:")
    for r in cue_results:
        print(f"  {r['label']:<22} cue={r['cue_t']:7.4f}s  kick={str(r['nearest_kick_t']):>7}s  err={r['err_ms']:+6.1f}ms")
    if bad_glides:
        print("Bad glides:", bad_glides)
    print(f"Strips written to: {args.strip_dir}")

    sys.exit(0 if all_pass else 1)


if __name__ == "__main__":
    main()
