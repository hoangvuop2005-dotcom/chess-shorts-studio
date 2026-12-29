#!/usr/bin/env python3
"""
studio/kinetic_puzzle/extend_ref_audio.py

Seamlessly extends the original cut reference audio (out/kinetic_replica_v4_audio.wav, 20.076s)
by +2.1667s (to 22.20s = 666 frames @ 30fps) using its exact phase-locked 8-beat lag
(223,297 samples @ 48kHz, waveform correlation 0.710) with an equal-power cosine crossfade
and a smooth musical tail fade-out. Keeps 0.00s..19.68s bit-for-bit identical to the original cut.
"""
import argparse
import numpy as np
import soundfile as sf


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--in-wav", default="out/kinetic_replica_v4_audio.wav")
    ap.add_argument("--out-wav", default="out/kinetic_v9_audio.wav")
    ap.add_argument("--target-sec", type=float, default=22.20)
    ap.add_argument("--splice-sec", type=float, default=19.80)
    ap.add_argument("--lag-samples", type=int, default=223297)
    ap.add_argument("--xfade-ms", type=float, default=120.0)
    ap.add_argument("--fadeout-sec", type=float, default=0.50)
    args = ap.parse_args()

    y, sr = sf.read(args.in_wav, dtype="float64")
    if y.ndim == 1:
        y = np.stack([y, y], axis=1)

    target_n = int(round(args.target_sec * sr))
    splice_i = int(round(args.splice_sec * sr))
    xfade_n = int(round(args.xfade_ms * sr / 1000.0))
    src_start = splice_i - args.lag_samples

    # Exact bit-for-bit prefix up to splice_i - xfade_n
    head = y[: splice_i - xfade_n]

    # Equal-power cosine crossfade across xfade_n samples
    t_xf = np.linspace(0.0, np.pi * 0.5, xfade_n, endpoint=False)[:, None]
    w_out = np.cos(t_xf)
    w_in = np.sin(t_xf)
    seg_out = y[splice_i - xfade_n : splice_i]
    seg_in = y[src_start - xfade_n : src_start]
    xfade = seg_out * w_out + seg_in * w_in

    # Phase-locked continuation tail
    rem_n = max(0, target_n - len(head) - len(xfade))
    tail = y[src_start : src_start + rem_n].copy()

    out = np.concatenate([head, xfade, tail], axis=0)
    if len(out) < target_n:
        pad = np.zeros((target_n - len(out), out.shape[1]), dtype=np.float64)
        out = np.concatenate([out, pad], axis=0)
    else:
        out = out[:target_n]

    # Smooth musical cosine fade-out at the very end (leaves full energy right until the outro)
    fo_n = min(len(out), int(round(args.fadeout_sec * sr)))
    if fo_n > 0:
        fo_curve = 0.5 * (1.0 + np.cos(np.linspace(0.0, np.pi, fo_n)))[:, None]
        out[-fo_n:] *= fo_curve

    # Soft peak safety clamp
    peak = float(np.max(np.abs(out)))
    if peak > 0.985:
        out *= (0.985 / peak)

    sf.write(args.out_wav, out, sr, subtype="PCM_16")
    print(f"[extend_ref_audio] Wrote {args.out_wav} ({len(out)/sr:.4f}s, {sr}Hz, peak={float(np.max(np.abs(out))):.4f})")


if __name__ == "__main__":
    main()
