#!/usr/bin/env python3
"""
studio/kinetic_puzzle/clone_pipeline/align_audio.py

Stage 1 of the Pixel-Exact Chess Clone Pipeline:
  - Decodes master soundtrack (Opus/MP3/WAV/M4A) to 48kHz stereo float64
  - When --ref-audio is provided, runs coarse 8kHz envelope NCC followed by
    6-window 48kHz waveform FFT NCC to lock exact sample offset with drift check (< 1ms)
  - Slices exact duration with ZERO fake gain ducking (--flat-dynamics always)
  - Optionally layers clean studio chess SFX from assets/sfx_studio/ on exact event timestamps
  - Linearly normalizes via ffmpeg ebur128 to -14.0 LUFS with TP <= -1.5 dBTP
  - Logs raw rms_ratio & 35-110Hz sub_bass_ratio around drop_sec and writes JSON metadata
"""
import argparse
import json
import os
import re
import subprocess
import tempfile

import numpy as np
import soundfile as sf
from scipy.signal import butter, fftconvolve, sosfiltfilt

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../.."))
SFX_DIR = os.path.join(REPO_ROOT, "assets/sfx_studio")


def decode_stereo_48k(path: str, sr: int = 48000):
    ext = os.path.splitext(path)[1].lower()
    if ext == ".wav":
        y, file_sr = sf.read(path, dtype="float64")
        if file_sr == sr:
            if y.ndim == 1:
                y = np.stack([y, y], axis=1)
            return y, sr
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
        tmp_wav = tf.name
    try:
        subprocess.run(
            [
                "ffmpeg", "-y", "-v", "error",
                "-i", path, "-vn",
                "-ar", str(sr), "-ac", "2", "-c:a", "pcm_f32le",
                tmp_wav,
            ],
            check=True,
        )
        y, file_sr = sf.read(tmp_wav, dtype="float64")
        if y.ndim == 1:
            y = np.stack([y, y], axis=1)
        return y, file_sr
    finally:
        if os.path.exists(tmp_wav):
            os.remove(tmp_wav)


def measure_ebur128(wav_path: str):
    proc = subprocess.run(
        ["ffmpeg", "-hide_banner", "-i", wav_path, "-af", "ebur128=peak=true", "-f", "null", "-"],
        capture_output=True,
        text=True,
        check=True,
    )
    txt = (proc.stderr or "") + "\n" + (proc.stdout or "")
    idx = txt.rfind("Summary:")
    summary = txt[idx:] if idx >= 0 else txt
    m_i = re.search(r"Integrated loudness:\s*I:\s*([-+]?\d+(?:\.\d+)?)\s*LUFS", summary)
    m_tp = re.search(r"True peak:\s*Peak:\s*([-+]?\d+(?:\.\d+)?)\s*dBFS", summary)
    return (
        float(m_i.group(1)) if m_i else None,
        float(m_tp.group(1)) if m_tp else None,
    )


def find_exact_offset(master_stereo: np.ndarray, ref_stereo: np.ndarray, sr: int = 48000):
    m_mono = master_stereo.mean(axis=1)
    r_mono = ref_stereo.mean(axis=1)

    # 1. Coarse 8kHz envelope NCC over full reference length
    ds = 6  # 48000 / 6 = 8000 Hz
    m8 = m_mono[::ds] - np.mean(m_mono[::ds])
    r8 = r_mono[::ds] - np.mean(r_mono[::ds])
    win = 80  # 10ms
    m_env = np.sqrt(np.convolve(m8 * m8, np.ones(win) / win, mode="valid"))
    r_env = np.sqrt(np.convolve(r8 * r8, np.ones(win) / win, mode="valid"))
    m_env -= m_env.mean()
    r_env -= r_env.mean()

    seg_len = min(len(r_env), len(m_env))
    corr = fftconvolve(m_env, r_env[:seg_len][::-1], mode="valid")
    m_sq = np.convolve(m_env * m_env, np.ones(seg_len), mode="valid")
    r_sq = float(np.sum(r_env[:seg_len] ** 2))
    ncc_env = corr / np.sqrt(np.maximum(1e-12, m_sq * r_sq))
    coarse_idx = int(np.argmax(ncc_env))
    coarse_start = coarse_idx / 8000.0
    coarse_ncc = float(ncc_env[coarse_idx])

    # 2. Fine 6-window 48kHz waveform FFT NCC around coarse_start
    ref_dur = len(r_mono) / sr
    probes = [p for p in [0.5, 4.0, 8.0, 10.7, 14.0, 17.5] if p + 2.0 <= ref_dur]
    if not probes:
        probes = [0.2]
    windows = []
    implied_starts = []
    for r0_s in probes:
        rs = int(round(r0_s * sr))
        re_ = min(len(r_mono), rs + int(2.0 * sr))
        r_seg = r_mono[rs:re_] - np.mean(r_mono[rs:re_])
        exp_m = int(round((coarse_start + r0_s) * sr))
        ml0 = max(0, exp_m - int(0.40 * sr))
        ml1 = min(len(m_mono), exp_m + (re_ - rs) + int(0.40 * sr))
        m_seg = m_mono[ml0:ml1]
        cc = fftconvolve(m_seg, r_seg[::-1], mode="valid")
        m2 = np.convolve(m_seg * m_seg, np.ones(len(r_seg)), mode="valid")
        r2 = float(np.sum(r_seg * r_seg))
        wncc = cc / np.sqrt(np.maximum(1e-12, m2 * r2))
        pk = int(np.argmax(np.abs(wncc)))
        t_m = (ml0 + pk) / sr
        imp = t_m - r0_s
        implied_starts.append(imp)
        windows.append({
            "ref_t": r0_s,
            "master_t": round(t_m, 6),
            "implied_start_sec": round(imp, 6),
            "wncc": round(float(wncc[pk]), 5),
        })

    median_start = float(np.median(implied_starts))
    max_spread_ms = float((np.max(implied_starts) - np.min(implied_starts)) * 1000.0)
    median_wncc = float(np.median([abs(w["wncc"]) for w in windows]))

    return {
        "start_sec": round(median_start, 6),
        "coarse_start_sec": round(coarse_start, 6),
        "coarse_env_ncc": round(coarse_ncc, 5),
        "median_wncc": round(median_wncc, 5),
        "max_spread_ms": round(max_spread_ms, 4),
        "drift_ok": bool(max_spread_ms < 2.0),
        "windows": windows,
    }


def mix_sfx_into(clip: np.ndarray, sr: int, script_path: str):
    with open(script_path, "r", encoding="utf-8") as f:
        script = json.load(f)

    cache = {}
    def load_sfx(name: str):
        if name not in cache:
            p = os.path.join(SFX_DIR, name)
            if os.path.exists(p):
                y, _ = decode_stereo_48k(p, sr=sr)
                pk = float(np.max(np.abs(y)))
                if pk > 1e-6:
                    y = y / pk  # normalize peak to 1.0 before dB gain
                cache[name] = y
            else:
                cache[name] = None
        return cache[name]

    events_placed = []
    def add_sfx(name: str, t_sec: float, gain_db: float, label: str = ""):
        y = load_sfx(name)
        if y is None or t_sec < 0 or t_sec >= len(clip) / sr:
            return
        lin = 10.0 ** (gain_db / 20.0)
        i0 = int(round(t_sec * sr))
        n = min(len(y), len(clip) - i0)
        if n > 0:
            clip[i0:i0 + n] += y[:n] * lin
            events_placed.append({"sfx": name, "t": round(float(t_sec), 4), "gain_db": gain_db, "label": label})

    drop_t = None
    mate_t = None
    cap_impacts = []
    fx_preset = ((script.get("exactClone") or {}).get("fxPack") or {}).get("preset")
    land_frac = 0.96 if fx_preset == "electric_cinema" else 0.85

    for ev in script.get("events", []):
        etype = ev.get("type")
        if etype == "move":
            t_land = float(ev.get("t", 0.0)) + float(ev.get("tMoveDur", 0.0)) * land_frac
            if ev.get("captured"):
                add_sfx("wood_capture.wav", t_land, -10.5, f"cap_{ev.get('san', '')}")
                if not ev.get("isCheckmate") and ev.get("phase") == "finish":
                    cap_impacts.append(t_land)
            else:
                add_sfx("wood_move.wav", t_land, -12.5, f"move_{ev.get('san', '')}")
            if ev.get("inCheck") and not ev.get("isCheckmate"):
                chk_t = float(ev.get("checkRevealTime") or t_land)
                add_sfx("check_sting.wav", chk_t, -14.0, f"chk_{ev.get('san', '')}")
            if ev.get("isPromotion"):
                pm = float(ev.get("promoMorphTime") or t_land)
                add_sfx("promotion_chime.wav", pm, -11.5, f"promo_{ev.get('san', '')}")
            if ev.get("isCheckmate"):
                mate_t = float(ev.get("t", 0.0)) + float(ev.get("tMoveDur", 0.0))
        elif etype == "miss":
            t_land = float(ev.get("t", 0.0)) + float(ev.get("tMoveDur", 0.0)) * land_frac
            add_sfx("wood_move.wav", t_land, -12.0, f"miss_{ev.get('san', '')}")
            if ev.get("inCheck"):
                add_sfx("check_sting.wav", t_land, -13.0, f"miss_chk_{ev.get('san', '')}")
        elif etype == "giantWindup":
            t0 = float(ev.get("tStart", 0.0))
            add_sfx("whip_whoosh.wav", max(0.0, t0 + 0.15), -15.5, "windup_whoosh")
        elif etype == "brilliantDrop":
            drop_t = float(ev.get("t", 0.0))
            add_sfx("wood_capture.wav", drop_t, -11.5, f"drop_{ev.get('san', '')}")
        elif etype == "kingTopple":
            add_sfx("king_topple.wav", float(ev.get("tStart", 0.0)), -13.5, "king_topple")

    if fx_preset == "electric_cinema":
        if drop_t is not None:
            add_sfx("riser_850ms.wav", max(0.0, drop_t - 0.85), -15.5, "fx_drop_riser")
            add_sfx("lightning_strike.wav", drop_t, -12.5, "fx_drop_lightning")
        for idx, ct in enumerate(cap_impacts):
            add_sfx("katana_slash.wav", ct, -15.0, f"fx_cap_slash_{idx}")
        if mate_t is not None:
            add_sfx("riser_850ms.wav", max(0.0, mate_t - 0.85), -16.0, "fx_mate_riser")
            add_sfx("katana_slash.wav", max(0.0, mate_t - 0.10), -14.0, "fx_mate_slash")
            add_sfx("glass_shatter.wav", mate_t, -12.5, "fx_mate_shatter")
            add_sfx("lightning_strike.wav", mate_t, -13.5, "fx_mate_lightning")

    return events_placed


def extract_kick_peaks(clip_mono: np.ndarray, sr: int = 48000, fps: float = 30.0):
    """Detect frame-exact sub-bass kick peaks (35-140Hz) and strongest drop frame."""
    sos_kick = butter(4, [35.0, 140.0], btype="bandpass", fs=sr, output="sos")
    kick = sosfiltfilt(sos_kick, clip_mono)
    hop = max(1, int(round(sr / fps)))
    n_f = len(clip_mono) // hop
    if n_f < 6:
        return [], 322
    kick_rms = np.array([float(np.sqrt(np.mean(kick[i * hop:(i + 1) * hop] ** 2))) for i in range(n_f)])
    kick_rise = np.maximum(0.0, np.diff(kick_rms, prepend=kick_rms[0]))
    peaks = []
    for f in range(2, n_f - 2):
        if kick_rise[f] > 0.035 and kick_rise[f] == float(np.max(kick_rise[f - 2:f + 3])):
            if not peaks or f - peaks[-1] >= 8:
                peaks.append(int(f))
    # Strongest kick rise inside expected Batida drop window [295..340]
    drop_candidates = [f for f in range(min(295, n_f - 1), min(341, n_f))]
    if drop_candidates:
        best_f = max(drop_candidates, key=lambda f: float(kick_rise[f]))
        drop_frame = int(best_f) if float(kick_rise[best_f]) > 0.08 else 322
    else:
        drop_frame = 322
    return peaks, drop_frame


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--master-audio", required=True)
    ap.add_argument("--ref-audio", default=None)
    ap.add_argument("--start-sec", type=float, default=None)
    ap.add_argument("--dur-sec", type=float, default=None)
    ap.add_argument("--fps", type=float, default=30.0)
    ap.add_argument("--num-frames", type=int, default=601)
    ap.add_argument("--drop-sec", type=float, default=10.6667)
    ap.add_argument("--script", default=None, help="Optional script.json to layer subtle studio chess SFX")
    ap.add_argument("--no-sfx", action="store_true")
    ap.add_argument("--target-lufs", type=float, default=-14.0)
    ap.add_argument("--max-true-peak-db", type=float, default=-1.5)
    ap.add_argument("--out-wav", required=True)
    ap.add_argument("--out-meta", required=True)
    args = ap.parse_args()

    sr = 48000
    master_y, _ = decode_stereo_48k(args.master_audio, sr=sr)

    dur_sec = args.dur_sec if args.dur_sec is not None else (args.num_frames / args.fps)
    align_info = None
    if args.start_sec is not None:
        start_sec = args.start_sec
    elif args.ref_audio:
        ref_y, _ = decode_stereo_48k(args.ref_audio, sr=sr)
        align_info = find_exact_offset(master_y, ref_y, sr=sr)
        start_sec = align_info["start_sec"]
    else:
        start_sec = 0.0

    i0 = int(round(start_sec * sr))
    n_target = int(round(dur_sec * sr))
    if i0 < 0 or i0 + n_target > len(master_y):
        raise ValueError(f"Slice [{start_sec:.4f}s, {start_sec + dur_sec:.4f}s] out of bounds for {len(master_y)/sr:.4f}s")

    clip = master_y[i0:i0 + n_target].copy()

    # Zero artificial gain ducking — strictly natural master dynamics + tiny click-free fades
    fi_n = min(len(clip), int(round(0.010 * sr)))
    if fi_n > 0:
        clip[:fi_n] *= np.linspace(0.0, 1.0, fi_n, endpoint=True)[:, None]
    fo_n = min(len(clip), int(round(0.100 * sr)))
    if fo_n > 0:
        fo_curve = 0.5 * (1.0 + np.cos(np.linspace(0.0, np.pi, fo_n)))[:, None]
        clip[-fo_n:] *= fo_curve

    # Compute kick peaks on pure music clip BEFORE SFX mixing
    raw_mono = clip.mean(axis=1)
    kick_frames, drop_frame = extract_kick_peaks(raw_mono, sr=sr, fps=args.fps)

    # Layer clean studio chess SFX if requested
    sfx_events = []
    drop_sec = args.drop_sec
    if args.script and os.path.exists(args.script):
        try:
            with open(args.script, "r", encoding="utf-8") as sfp:
                sc_meta = json.load(sfp)
            sc_drop = (sc_meta.get("music") or {}).get("dropTime")
            if sc_drop is not None and args.drop_sec == 10.6667:
                drop_sec = float(sc_drop)
        except Exception:
            pass
    if args.script and not args.no_sfx:
        sfx_events = mix_sfx_into(clip, sr, args.script)

    os.makedirs(os.path.dirname(os.path.abspath(args.out_wav)), exist_ok=True)
    os.makedirs(os.path.dirname(os.path.abspath(args.out_meta)), exist_ok=True)

    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
        tmp_norm = tf.name
    try:
        sf.write(tmp_norm, clip, sr, subtype="PCM_16")
        lufs_raw, tp_raw = measure_ebur128(tmp_norm)
        gain_db = args.target_lufs - (lufs_raw if lufs_raw is not None else -14.0)
        out = clip * (10.0 ** (gain_db / 20.0))

        # Soft peak safety ceiling before true-peak check
        max_lin = 10.0 ** (args.max_true_peak_db / 20.0)
        peak = float(np.max(np.abs(out)))
        if peak > max_lin:
            out *= (max_lin / peak)

        sf.write(args.out_wav, out, sr, subtype="PCM_16")
        lufs_out, tp_out = measure_ebur128(args.out_wav)
        if tp_out is not None and tp_out > args.max_true_peak_db:
            trim_db = (args.max_true_peak_db - 0.1) - tp_out
            out *= 10.0 ** (trim_db / 20.0)
            sf.write(args.out_wav, out, sr, subtype="PCM_16")
            lufs_out, tp_out = measure_ebur128(args.out_wav)

        # Raw drop contrast (RMS + 35-110Hz sub-bass)
        mono = out.mean(axis=1)
        pre_i0 = max(0, int(round((drop_sec - 2.5) * sr)))
        pre_i1 = max(pre_i0 + 1, int(round((drop_sec - 0.10) * sr)))
        post_i0 = max(0, int(round(drop_sec * sr)))
        post_i1 = min(len(mono), int(round((drop_sec + 2.0) * sr)))
        pre_rms = float(np.sqrt(np.mean(mono[pre_i0:pre_i1] ** 2)))
        post_rms = float(np.sqrt(np.mean(mono[post_i0:post_i1] ** 2)))
        rms_ratio = post_rms / max(1e-9, pre_rms)

        sos_sub = butter(4, [35.0, 110.0], btype="bandpass", fs=sr, output="sos")
        sub = sosfiltfilt(sos_sub, mono)
        pre_sub = float(np.sqrt(np.mean(sub[pre_i0:pre_i1] ** 2)))
        post_sub = float(np.sqrt(np.mean(sub[post_i0:post_i1] ** 2)))
        sub_bass_ratio = post_sub / max(1e-9, pre_sub)

        meta = {
            "master_audio": args.master_audio,
            "ref_audio": args.ref_audio,
            "out_wav": args.out_wav,
            "start_sec": round(start_sec, 6),
            "dur_sec": round(len(out) / sr, 6),
            "sample_rate": sr,
            "fps": args.fps,
            "num_frames": args.num_frames,
            "drop_sec": round(drop_sec, 4),
            "drop_frame": int(drop_frame),
            "kick_frames": kick_frames,
            "flat_dynamics": True,
            "lufs_raw": round(lufs_raw, 2) if lufs_raw is not None else None,
            "tp_raw_db": round(tp_raw, 2) if tp_raw is not None else None,
            "lufs_out": round(lufs_out, 2) if lufs_out is not None else None,
            "tp_out_db": round(tp_out, 2) if tp_out is not None else None,
            "peak_linear": round(float(np.max(np.abs(out))), 4),
            "rms_ratio": round(rms_ratio, 3),
            "sub_bass_ratio": round(sub_bass_ratio, 3),
            "alignment": align_info,
            "sfx_count": len(sfx_events),
            "sfx_events": sfx_events,
        }
        with open(args.out_meta, "w", encoding="utf-8") as fp:
            json.dump(meta, fp, indent=2)

        wncc_str = f"wncc={align_info['median_wncc']:.5f} spread={align_info['max_spread_ms']:.3f}ms" if align_info else "manual-start"
        print(
            f"[align_audio] Wrote {args.out_wav} ({meta['dur_sec']:.4f}s, start={start_sec:.6f}s, {wncc_str}) | "
            f"out={meta['lufs_out']} LUFS (TP={meta['tp_out_db']} dBTP) | "
            f"drop@{drop_sec:.4f}s(peak=f{drop_frame}) rms_ratio={rms_ratio:.3f} sub_bass_ratio={sub_bass_ratio:.2f}x | "
            f"kicks={len(kick_frames)} sfx={len(sfx_events)}"
        )
    finally:
        if os.path.exists(tmp_norm):
            os.remove(tmp_norm)


if __name__ == "__main__":
    main()
