#!/usr/bin/env python3
"""
studio/tools/extract_beat_grid.py
Extracts an exact window-relative BPM, beat grid, downbeats, 250ms RMS curve,
and high-contrast drop timestamps from any studio music track via librosa.

Usage:
  python3 studio/tools/extract_beat_grid.py <audio_path> --start <winStartSec> --dur <58.0> --out <out.json>
"""
import argparse
import json
import os
import subprocess
import tempfile

import librosa
import numpy as np


def main():
    parser = argparse.ArgumentParser(description="Extract window-relative beat grid & drops via librosa")
    parser.add_argument("audio", help="Input audio file (MP3/WAV/FLAC)")
    parser.add_argument("--start", type=float, default=0.0, help="Window start in source track (sec)")
    parser.add_argument("--dur", type=float, default=58.0, help="Window duration (sec)")
    parser.add_argument("--out", required=True, help="Output JSON path")
    args = parser.parse_args()

    audio_path = os.path.abspath(args.audio)
    out_path = os.path.abspath(args.out)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)

    fd, tmp_wav = tempfile.mkstemp(prefix="beat_grid_", suffix=".wav")
    os.close(fd)
    try:
        subprocess.run([
            "ffmpeg", "-y", "-v", "error",
            "-ss", f"{args.start:.4f}",
            "-t", f"{args.dur:.4f}",
            "-i", audio_path,
            "-ar", "22050", "-ac", "1", "-c:a", "pcm_f32le",
            tmp_wav,
        ], check=True)

        y, sr = librosa.load(tmp_wav, sr=22050, mono=True)
        hop = 512
        oenv = librosa.onset.onset_strength(y=y, sr=sr, hop_length=hop)
        tempo, beat_frames = librosa.beat.beat_track(y=y, sr=sr, onset_envelope=oenv)
        est_bpm = float(np.atleast_1d(tempo)[0])
        beat_times = librosa.frames_to_time(beat_frames, sr=sr, hop_length=hop)

        # Estimate stable quarter-note interval vs double-time
        median_dt = float(np.median(np.diff(beat_times))) if len(beat_times) > 2 else 0.5
        true_bpm = 60.0 / median_dt if median_dt > 0 else est_bpm

        beats = []
        for idx, bt in enumerate(beat_times):
            i0 = max(0, int((bt - 0.04) * sr))
            i1 = min(len(y), int((bt + 0.32) * sr))
            rms_loc = float(np.sqrt(np.mean(y[i0:i1] ** 2))) if i1 > i0 else 0.0
            beats.append({
                "idx": idx,
                "t_sec": round(float(bt), 4),
                "rms": round(rms_loc, 4),
            })

        downbeats = [b["t_sec"] for b in beats[::4]]

        # 250ms RMS curve
        rms_250ms = []
        step = int(0.25 * sr)
        for i in range(0, len(y) - step + 1, step):
            seg = y[i : i + step]
            rms_250ms.append({
                "t": round(i / sr, 3),
                "rms": round(float(np.sqrt(np.mean(seg ** 2))), 4),
            })

        # Candidate drop transients where post 1.5s RMS jumps sharply over preceding 1.5s
        drop_candidates = []
        for i in range(1, len(beats)):
            bt = beats[i]["t_sec"]
            if bt < 2.5 or bt > args.dur - 2.0:
                continue
            p0 = max(0, int((bt - 2.0) * sr))
            p1 = max(p0 + 1, int((bt - 0.12) * sr))
            q0 = int(bt * sr)
            q1 = min(len(y), int((bt + 1.8) * sr))
            pre_rms = float(np.sqrt(np.mean(y[p0:p1] ** 2)))
            post_rms = float(np.sqrt(np.mean(y[q0:q1] ** 2)))
            ratio = post_rms / max(1e-5, pre_rms)
            if ratio >= 1.55 and post_rms >= 0.14:
                drop_candidates.append((ratio, bt, pre_rms, post_rms))

        # Suppress duplicates within 3.0s, keeping the peak jump
        drop_candidates.sort(reverse=True)
        drops = []
        for ratio, bt, pre_rms, post_rms in drop_candidates:
            if all(abs(bt - d["t_sec"]) > 3.0 for d in drops):
                drops.append({
                    "t_sec": round(bt, 4),
                    "ratio": round(ratio, 3),
                    "pre_rms": round(pre_rms, 4),
                    "post_rms": round(post_rms, 4),
                })
        drops.sort(key=lambda d: d["t_sec"])

        out_doc = {
            "track": os.path.relpath(audio_path, os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))),
            "windowStartSec": round(args.start, 4),
            "duration": round(args.dur, 4),
            "bpm": round(true_bpm, 2),
            "librosa_tempo": round(est_bpm, 2),
            "beats": [b["t_sec"] for b in beats],
            "beatDetails": beats,
            "downbeats": downbeats,
            "rms_250ms": rms_250ms,
            "drops": drops,
        }
        with open(out_path, "w") as f:
            json.dump(out_doc, f, indent=2)

        print(f"Saved beat grid -> {out_path}")
        print(f"  BPM={true_bpm:.2f} (librosa={est_bpm:.2f}) | beats={len(beats)} | drops={len(drops)}")
        for d in drops:
            print(f"    DROP @ {d['t_sec']:.3f}s | ratio={d['ratio']:.2f}x ({d['pre_rms']:.3f} -> {d['post_rms']:.3f})")
    finally:
        if os.path.exists(tmp_wav):
            os.remove(tmp_wav)


if __name__ == "__main__":
    main()
