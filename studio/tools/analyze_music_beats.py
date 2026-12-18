#!/usr/bin/env python3
"""
analyze_music_beats.py — Inspect real classical/orchestral tracks with librosa
to extract tempo, beat timestamps, onset strength peaks (drops), and best 33s edit windows.
Usage:
  python3 studio/tools/analyze_music_beats.py <audio_path> [out_beats_json] [--window-start SEC] [--dur SEC]
"""
import argparse
import json
import os
import numpy as np
import librosa


def analyze_track(path: str, win_dur: float = 33.0):
    y, sr = librosa.load(path, sr=22050, mono=True)
    total_dur = float(len(y) / sr)

    onset_env = librosa.onset.onset_strength(y=y, sr=sr, aggregate=np.median)
    tempo, beat_frames = librosa.beat.beat_track(onset_envelope=onset_env, sr=sr)
    tempo_val = float(tempo[0] if isinstance(tempo, (np.ndarray, list)) else tempo)
    beat_times = librosa.frames_to_time(beat_frames, sr=sr).tolist()

    hop_length = 512
    rms = librosa.feature.rms(y=y, frame_length=2048, hop_length=hop_length)[0]
    rms_times = librosa.frames_to_time(np.arange(len(rms)), sr=sr, hop_length=hop_length)

    # Scan candidate windows across track to find highest average energy + sharp jumps (drops)
    step = 2.0
    candidates = []
    t_start = 0.0
    while t_start + win_dur <= total_dur - 1.0:
        mask = (rms_times >= t_start) & (rms_times < t_start + win_dur)
        seg_rms = rms[mask]
        if len(seg_rms) > 20:
            # Measure RMS at 0-3s (hook) and dynamic range / contrast for drops
            hook_mask = (rms_times >= t_start) & (rms_times < t_start + 3.0)
            hook_rms = float(np.mean(rms[hook_mask]))
            mean_rms = float(np.mean(seg_rms))
            p90_rms = float(np.percentile(seg_rms, 90))
            p25_rms = float(np.percentile(seg_rms, 25))
            contrast = p90_rms / max(1e-5, p25_rms)
            # Compute positive RMS jumps over 0.5s windows (crescendo/drop strength)
            win_half = max(1, int(0.5 * sr / hop_length))
            jumps = seg_rms[win_half:] - seg_rms[:-win_half]
            max_jump = float(np.max(jumps)) if len(jumps) > 0 else 0.0
            score = mean_rms * 1.5 + max_jump * 2.2 + hook_rms * 0.8
            candidates.append({
                "startSec": round(t_start, 2),
                "meanRms": round(mean_rms, 4),
                "hookRms": round(hook_rms, 4),
                "p90Rms": round(p90_rms, 4),
                "contrast": round(contrast, 2),
                "maxJump": round(max_jump, 4),
                "score": round(score, 4),
            })
        t_start += step

    candidates.sort(key=lambda c: c["score"], reverse=True)
    return {
        "totalDur": round(total_dur, 2),
        "bpm": round(tempo_val, 2),
        "beatCount": len(beat_times),
        "topWindows": candidates[:8],
        "startWindowStats": next((c for c in candidates if c["startSec"] == 0.0), None),
    }, (y, sr, onset_env, beat_times, rms, rms_times)


def extract_window_map(track_path: str, win_start: float, win_dur: float, out_json: str, preloaded=None):
    if preloaded is None:
        _, (y, sr, onset_env, beat_times, rms, rms_times) = analyze_track(track_path, win_dur)
    else:
        y, sr, onset_env, beat_times, rms, rms_times = preloaded

    # Slice exact window audio for crisp local beat/drop tracking
    s0 = int(round(win_start * sr))
    s1 = int(round((win_start + win_dur) * sr))
    yw = y[s0:s1]
    env_w = librosa.onset.onset_strength(y=yw, sr=sr, aggregate=np.median)
    tempo_w, beat_frames_w = librosa.beat.beat_track(onset_envelope=env_w, sr=sr, units="frames")
    bpm_w = float(tempo_w[0] if isinstance(tempo_w, (np.ndarray, list)) else tempo_w)
    beats_w = librosa.frames_to_time(beat_frames_w, sr=sr).tolist()

    onset_frames = librosa.onset.onset_detect(
        onset_envelope=env_w, sr=sr, backtrack=False,
        pre_max=6, post_max=6, pre_avg=12, post_avg=12, delta=0.22, wait=8
    )
    onset_times = librosa.frames_to_time(onset_frames, sr=sr)
    onset_strengths = env_w[onset_frames]

    # Rank peak onsets separated by >= 2.2s as strong orchestral drops
    hop = 512
    rms_w = librosa.feature.rms(y=yw, frame_length=2048, hop_length=hop)[0]
    win_half = max(1, int(0.4 * sr / hop))
    candidates = []
    for f_idx, t_on, st in zip(onset_frames, onset_times, onset_strengths):
        if t_on < 1.5 or t_on > win_dur - 1.5:
            continue
        r_before = float(np.mean(rms_w[max(0, f_idx - win_half):max(1, f_idx)]))
        r_after = float(np.mean(rms_w[f_idx:min(len(rms_w), f_idx + win_half)]))
        jump = r_after - r_before
        energy = float(st) * (1.0 + max(0.0, jump) * 8.0) + r_after * 12.0
        candidates.append({
            "t_sec": round(float(t_on), 3),
            "strength": round(float(st), 3),
            "rms_after": round(r_after, 4),
            "rms_jump": round(jump, 4),
            "dropScore": round(energy, 3),
        })

    # Greedy NMS with min gap 2.4s to pick distinct musical drops
    candidates.sort(key=lambda x: x["dropScore"], reverse=True)
    drops = []
    for c in candidates:
        if all(abs(c["t_sec"] - d["t_sec"]) >= 2.4 for d in drops):
            drops.append(c)
        if len(drops) >= 8:
            break
    drops.sort(key=lambda x: x["t_sec"])

    # Compute RMS timeline at 0.5s bins for easy human review
    rms_profile = []
    for s_bin in np.arange(0.0, win_dur, 0.5):
        m0 = int(s_bin * sr / hop)
        m1 = min(len(rms_w), int((s_bin + 0.5) * sr / hop))
        val = float(np.mean(rms_w[m0:m1])) if m1 > m0 else 0.0
        rms_profile.append({"t": round(float(s_bin), 1), "rms": round(val, 4)})

    out_obj = {
        "track": track_path,
        "windowStartSec": round(win_start, 3),
        "duration": round(win_dur, 3),
        "bpm": round(bpm_w, 2),
        "beats": [{"t_sec": round(float(bt), 3)} for bt in beats_w],
        "strongOnsets": [
            {"t_sec": round(float(t_on), 3), "strength": round(float(st), 3)}
            for t_on, st in zip(onset_times, onset_strengths)
        ],
        "drops": drops,
        "rmsProfile": rms_profile,
    }
    if out_json:
        os.makedirs(os.path.dirname(os.path.abspath(out_json)), exist_ok=True)
        with open(out_json, "w") as f:
            json.dump(out_obj, f, indent=2)
    return out_obj


def main():
    p = argparse.ArgumentParser()
    p.add_argument("audio_path")
    p.add_argument("out_json", nargs="?", default=None)
    p.add_argument("--window-start", type=float, default=None)
    p.add_argument("--dur", type=float, default=33.0)
    args = p.parse_args()

    summary, preloaded = analyze_track(args.audio_path, args.dur)
    print(json.dumps(summary, indent=2))
    if args.window_start is not None or args.out_json:
        ws = args.window_start if args.window_start is not None else summary["topWindows"][0]["startSec"]
        wmap = extract_window_map(args.audio_path, ws, args.dur, args.out_json, preloaded=preloaded)
        print(f"\n=== Selected Window ({ws}s .. {ws + args.dur}s) BPM={wmap['bpm']} Beats={len(wmap['beats'])} ===")
        print("Drops:", json.dumps(wmap["drops"], indent=2))


if __name__ == "__main__":
    main()
