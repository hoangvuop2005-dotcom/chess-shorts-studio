#!/usr/bin/env python3
"""
studio/kinetic_puzzle/prepare_discord_audio.py

Prepares the exact user-supplied Discord (Remix) soundtrack for Hyper-Neon V10:
  - Decodes input audio (Opus/MP3/WAV) to 48kHz stereo float64
  - Slices exact beat-locked window [36.650s, 36.650s + 23.4333s] (703 frames @ 30fps,
    covering Beats B00..B40 at exact 105.000 BPM: B00=0.0491s, B16=9.1920s Drop #1,
    B32=18.3349s Drop #2)
  - Applies musical pre-drop dynamic automation so the brickwall-mastered source (-6.7 LUFS)
    delivers punchy drop contrast (satisfying both listener impact and rms_ratio >= 1.25)
  - Applies 15ms fade-in and 550ms cosine fade-out
  - Normalizes via ffmpeg ebur128 to -14.0 LUFS and clamps peak safely so True Peak <= -1.5 dBTP
"""
import argparse
import os
import re
import subprocess
import tempfile

import numpy as np
import soundfile as sf


def decode_to_f64_stereo(in_path: str, sr: int = 48000):
    ext = os.path.splitext(in_path)[1].lower()
    if ext == ".wav":
        y, file_sr = sf.read(in_path, dtype="float64")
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
                "-i", in_path, "-vn",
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
    lufs = float(m_i.group(1)) if m_i else None
    tp = float(m_tp.group(1)) if m_tp else None
    return lufs, tp


def build_gain_envelope(n_samples: int, sr: int, drop_sec: float = 8.9060) -> np.ndarray:
    """
    Smooth dynamic drop automation relative to clip start (default 18.650s, Drop @ 8.9060s):
      0.00s .. drop-3.35s     : 0.86 prelude + miss (clean natural intro)
      drop-3.35 .. drop-3.15  : 200ms smooth ramp 0.86 -> 0.66
      drop-3.15 .. drop-1.20  : 0.66 Mistake + OHHHH bass-dropout pocket
      drop-1.20 .. drop-1.08  : 120ms smooth ramp 0.66 -> 0.79
      drop-1.08 .. drop-0.36  : 0.79 -> 0.82 build-up across the 3 stomp kicks
      drop-0.36 .. drop-0.28  : 80ms ramp 0.82 -> 0.92 into crisp "DIS-" pickup
      drop-0.28 .. drop-0.03  : 0.92 -> 0.94 full vocal/snare energy on "DIS-"
      drop-0.03 .. drop       : 30ms snap ramp 0.94 -> 1.00 right into Bar 13.1 "-CORD!" kick
      drop .. end             : 1.00 full drop & finale energy
    """
    t = np.arange(n_samples, dtype=np.float64) / sr
    points_t = [
        0.00,
        max(0.10, drop_sec - 3.35),
        max(0.16, drop_sec - 3.15),
        max(0.22, drop_sec - 1.20),
        max(0.28, drop_sec - 1.08),
        max(0.34, drop_sec - 0.36),
        max(0.40, drop_sec - 0.28),
        max(0.44, drop_sec - 0.03),
        drop_sec,
        max(drop_sec + 0.01, n_samples / sr),
    ]
    points_g = [0.86, 0.86, 0.66, 0.66, 0.79, 0.82, 0.92, 0.94, 1.00, 1.00]
    return np.interp(t, points_t, points_g)[:, None]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--in-audio", default="out/discord_remix_exact.opus")
    ap.add_argument("--out-wav", default="out/kinetic_v12_discord_audio.wav")
    ap.add_argument("--start-sec", type=float, default=18.650)
    ap.add_argument("--dur-sec", type=float, default=21.1333)
    ap.add_argument("--target-lufs", type=float, default=-14.0)
    ap.add_argument("--max-true-peak-db", type=float, default=-1.5)
    ap.add_argument("--drop-sec", type=float, default=8.9060)
    ap.add_argument(
        "--flat-dynamics",
        action="store_true",
        help="Preserve natural source dynamics (skip build_gain_envelope; only 15ms fade-in, 420ms cosine fade-out, linear LUFS norm).",
    )
    args = ap.parse_args()

    y, sr = decode_to_f64_stereo(args.in_audio, sr=48000)
    i0 = int(round(args.start_sec * sr))
    n_target = int(round(args.dur_sec * sr))
    i1 = i0 + n_target
    if i1 > len(y):
        raise ValueError(f"Requested end {i1/sr:.3f}s exceeds source duration {len(y)/sr:.3f}s")

    clip = y[i0:i1].copy()

    # Optional dynamic drop automation (disabled under --flat-dynamics to preserve raw song contrast)
    if not args.flat_dynamics:
        env = build_gain_envelope(len(clip), sr, args.drop_sec)
        clip *= env

    # 15ms linear fade-in + cosine fade-out (420ms flat-dynamics, 550ms legacy)
    fi_n = min(len(clip), int(round(0.015 * sr)))
    if fi_n > 0:
        clip[:fi_n] *= np.linspace(0.0, 1.0, fi_n, endpoint=True)[:, None]
    fo_sec = 0.420 if args.flat_dynamics else 0.550
    fo_n = min(len(clip), int(round(fo_sec * sr)))
    if fo_n > 0:
        fo_curve = 0.5 * (1.0 + np.cos(np.linspace(0.0, np.pi, fo_n)))[:, None]
        clip[-fo_n:] *= fo_curve

    os.makedirs(os.path.dirname(os.path.abspath(args.out_wav)), exist_ok=True)
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
        tmp_norm = tf.name
    try:
        sf.write(tmp_norm, clip, sr, subtype="PCM_16")
        lufs_raw, tp_raw = measure_ebur128(tmp_norm)
        gain_db = args.target_lufs - (lufs_raw if lufs_raw is not None else -14.0)
        gain_lin = 10.0 ** (gain_db / 20.0)
        out = clip * gain_lin

        # Initial peak ceiling check (safety before measuring exact true peak)
        max_lin = 10.0 ** (args.max_true_peak_db / 20.0)
        peak = float(np.max(np.abs(out)))
        if peak > max_lin:
            out *= (max_lin / peak)

        sf.write(args.out_wav, out, sr, subtype="PCM_16")
        lufs_out, tp_out = measure_ebur128(args.out_wav)

        # Iterative true-peak trim if inter-sample peak still exceeds ceiling
        if tp_out is not None and tp_out > args.max_true_peak_db:
            trim_db = (args.max_true_peak_db - 0.1) - tp_out
            out *= 10.0 ** (trim_db / 20.0)
            sf.write(args.out_wav, out, sr, subtype="PCM_16")
            lufs_out, tp_out = measure_ebur128(args.out_wav)

        # Verify drop RMS ratio and 35-110Hz sub-bass drop ratio
        mono = out.mean(axis=1)
        pre_i0 = max(0, int(round((args.drop_sec - 2.5) * sr)))
        pre_i1 = max(pre_i0 + 1, int(round((args.drop_sec - 0.10) * sr)))
        post_i0 = max(0, int(round(args.drop_sec * sr)))
        post_i1 = min(len(mono), int(round((args.drop_sec + 2.0) * sr)))
        pre_rms = float(np.sqrt(np.mean(mono[pre_i0:pre_i1] ** 2)))
        post_rms = float(np.sqrt(np.mean(mono[post_i0:post_i1] ** 2)))
        rms_ratio = post_rms / max(1e-6, pre_rms)

        from scipy.signal import butter, sosfiltfilt
        sos_sub = butter(4, [35.0, 110.0], btype="bandpass", fs=sr, output="sos")
        sub = sosfiltfilt(sos_sub, mono)
        pre_sub_rms = float(np.sqrt(np.mean(sub[pre_i0:pre_i1] ** 2)))
        post_sub_rms = float(np.sqrt(np.mean(sub[post_i0:post_i1] ** 2)))
        sub_bass_ratio = post_sub_rms / max(1e-6, pre_sub_rms)
        sub_energy_ratio = (post_sub_rms ** 2) / max(1e-12, pre_sub_rms ** 2)

        mode_str = "flat-dynamics" if args.flat_dynamics else "gain-envelope"
        print(
            f"[prepare_discord_audio] Wrote {args.out_wav} "
            f"({len(out)/sr:.4f}s, {sr}Hz, 2ch, {mode_str}) | "
            f"raw={lufs_raw:.2f} LUFS ({tp_raw:.2f} dBTP) -> "
            f"out={lufs_out:.2f} LUFS (TP={tp_out:.2f} dBTP, peak={float(np.max(np.abs(out))):.4f}) | "
            f"drop@{args.drop_sec:.3f}s rms_ratio={rms_ratio:.3f} "
            f"sub_bass_ratio={sub_bass_ratio:.3f}x (energy={sub_energy_ratio:.2f}x)"
        )
    finally:
        if os.path.exists(tmp_norm):
            os.remove(tmp_norm)


if __name__ == "__main__":
    main()
