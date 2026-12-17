#!/usr/bin/env python3
"""
beat_analyze.py — Audio-First Beat, Onset & Viral-Window Analyzer for Chess Shorts.

Synthesizes rules from:
- viral-video-edit-skills (Law #4/#5: onset-locked cuts, merge transients < 0.13s, viral window selection)
- motionmaxxing (sound-sync: floor-frame onset snapping <= 2 frames, kick/hit tiers)
- video-sfx-designer (Hero vs Support cue budget + negative-space riser/silence pockets)

Usage:
  python3 src/beat_analyze.py assets/music/black_vortex.mp3 --dur 52 --fps 30 --out out/beat_map.json
"""
from __future__ import annotations
import argparse
import json
import math
import os
import sys
import numpy as np
import librosa


def merge_onsets(times: np.ndarray, strengths: np.ndarray, min_gap: float = 0.13):
    """Merge transients closer than min_gap seconds, keeping the stronger peak."""
    if len(times) == 0:
        return [], []
    kept_t = [float(times[0])]
    kept_s = [float(strengths[0])]
    for t, s in zip(times[1:], strengths[1:]):
        t, s = float(t), float(s)
        if t - kept_t[-1] < min_gap:
            if s > kept_s[-1]:
                kept_t[-1] = t
                kept_s[-1] = s
        else:
            kept_t.append(t)
            kept_s.append(s)
    return kept_t, kept_s


def choose_viral_window(
    rms: np.ndarray,
    onset_env: np.ndarray,
    sr: int,
    hop: int,
    total_dur: float,
    target_dur: float,
):
    """
    Pick the most dramatic contiguous window of length `target_dur`:
    rewards dynamic build (crescendo), high 90th-percentile peak punch,
    contrast (not flat wall of noise), and strong onset density.
    """
    if total_dur <= target_dur + 0.5:
        return 0.0, total_dur, 1.0

    frame_rate = sr / hop
    win_frames = int(round(target_dur * frame_rate))
    step_frames = max(1, int(round(1.0 * frame_rate)))  # 1s stride

    # Normalize RMS and onset envelope globally
    rms_norm = rms / (np.percentile(rms, 98) + 1e-9)
    rms_norm = np.clip(rms_norm, 0.0, 1.5)
    ons_norm = onset_env / (np.percentile(onset_env, 98) + 1e-9)
    ons_norm = np.clip(ons_norm, 0.0, 1.5)

    best_score = -1e9
    best_start = 0
    max_start = len(rms_norm) - win_frames
    for start in range(0, max(1, max_start + 1), step_frames):
        seg_r = rms_norm[start : start + win_frames]
        seg_o = ons_norm[start : start + win_frames]
        if len(seg_r) < win_frames // 2:
            continue
        mid = len(seg_r) // 2
        first_half = float(np.mean(seg_r[:mid]))
        second_half = float(np.mean(seg_r[mid:]))
        mean_e = float(np.mean(seg_r))
        peak_e = float(np.percentile(seg_r, 92))
        contrast = float(np.percentile(seg_r, 90) - np.percentile(seg_r, 25))
        crescendo = max(0.0, second_half - first_half)
        onset_punch = float(np.mean(seg_o))
        # Avoid dead intro silence (>20% near zero)
        silence_ratio = float(np.mean(seg_r < 0.08))
        score = (
            0.35 * mean_e
            + 0.30 * peak_e
            + 0.35 * contrast
            + 0.45 * crescendo
            + 0.25 * onset_punch
            - 0.60 * silence_ratio
        )
        if score > best_score:
            best_score = score
            best_start = start

    start_sec = round(best_start / frame_rate, 3)
    end_sec = round(min(total_dur, start_sec + target_dur), 3)
    return start_sec, end_sec, round(float(best_score), 4)


def detect_drops(
    rms_win: np.ndarray,
    onset_times: list[float],
    onset_strengths: list[float],
    sr: int,
    hop: int,
    win_dur: float,
    max_drops: int = 5,
    min_sep: float = 5.0,
    fps: int = 30,
):
    """
    Identify major dramatic drop/impact anchors inside the window where energy
    surges sharply compared to the preceding 2.0s pocket — ideal for chess Hero
    moments preceded by a 0.25-0.40s negative-space riser/silence gap.
    """
    frame_rate = sr / hop
    lookback = int(round(2.0 * frame_rate))
    lookahead = int(round(1.5 * frame_rate))
    if len(rms_win) < lookback + lookahead + 5:
        return []

    # Compute local energy jump ratio
    jump = np.zeros_like(rms_win)
    for i in range(lookback, len(rms_win) - lookahead):
        before = float(np.mean(rms_win[i - lookback : i])) + 1e-5
        after = float(np.mean(rms_win[i : i + lookahead]))
        jump[i] = (after - before) * (after / (np.percentile(rms_win, 90) + 1e-6))

    # Score each strong onset by onset_strength + local energy jump
    candidates = []
    for t, s in zip(onset_times, onset_strengths):
        if t < 3.0 or t > win_dur - 4.0:
            continue
        idx = min(len(jump) - 1, max(0, int(round(t * frame_rate))))
        local_jump = float(np.max(jump[max(0, idx - 8) : min(len(jump), idx + 8)]))
        combined = 0.55 * s + 0.45 * max(0.0, local_jump * 4.0)
        candidates.append((combined, t, s, local_jump))

    candidates.sort(key=lambda x: x[0], reverse=True)
    chosen = []
    for score, t, s, lj in candidates:
        if all(abs(t - c["t_sec"]) >= min_sep for c in chosen):
            chosen.append(
                {
                    "t_sec": round(t, 3),
                    "frame": int(math.floor(t * fps)),
                    "strength": round(s, 3),
                    "energy_jump": round(lj, 4),
                    "score": round(score, 4),
                    "silence_pocket_start_sec": round(max(0.0, t - 0.32), 3),
                }
            )
            if len(chosen) >= max_drops:
                break

    chosen.sort(key=lambda x: x["t_sec"])
    return chosen


def analyze_audio(audio_path: str, target_dur: float, fps: int, min_gap: float):
    if not os.path.exists(audio_path):
        raise FileNotFoundError(f"Audio file not found: {audio_path}")

    sr = 22050
    hop = 512
    y, sr = librosa.load(audio_path, sr=sr, mono=True)
    total_dur = float(len(y) / sr)

    rms = librosa.feature.rms(y=y, hop_length=hop)[0]
    onset_env = librosa.onset.onset_strength(y=y, sr=sr, hop_length=hop)

    # 1. Pick best dramatic window
    start_sec, end_sec, win_score = choose_viral_window(
        rms, onset_env, sr, hop, total_dur, target_dur
    )
    win_dur = round(end_sec - start_sec, 3)

    # Slice audio to viral window for razor-sharp beat/onset tracking
    s0 = int(round(start_sec * sr))
    s1 = int(round(end_sec * sr))
    y_win = y[s0:s1]

    # Separate percussive stem for clean kick/transient hits
    _, y_perc = librosa.effects.hpss(y_win)

    # Global BPM + beat grid inside window
    tempo, beat_frames = librosa.beat.beat_track(
        y=y_perc, sr=sr, hop_length=hop, trim=False
    )
    bpm = float(tempo[0]) if isinstance(tempo, np.ndarray) else float(tempo)
    beat_times = librosa.frames_to_time(beat_frames, sr=sr, hop_length=hop)

    # Full-band and low-band (kick: 20-160 Hz) onset envelopes
    ons_full = librosa.onset.onset_strength(y=y_perc, sr=sr, hop_length=hop)
    S_mel = librosa.feature.melspectrogram(
        y=y_perc, sr=sr, n_mels=64, fmin=20, fmax=8000, hop_length=hop
    )
    S_db = librosa.power_to_db(S_mel, ref=np.max)
    # Low 8 mel bins (~20-180 Hz) capture bass kick & sub-drops
    ons_low = librosa.onset.onset_strength(S=S_db[:8, :], sr=sr, hop_length=hop)

    # Peak-pick strong transients
    peak_frames = librosa.onset.onset_detect(
        onset_envelope=ons_full,
        sr=sr,
        hop_length=hop,
        backtrack=True,
        pre_max=3,
        post_max=3,
        pre_avg=5,
        post_avg=5,
        delta=0.12,
        wait=4,
    )
    peak_times = librosa.frames_to_time(peak_frames, sr=sr, hop_length=hop)
    max_ons = float(np.percentile(ons_full, 99) + 1e-9)
    raw_strengths = np.array([
        float(np.max(ons_full[f : min(len(ons_full), f + 6)])) / max_ons
        for f in peak_frames
    ])
    raw_strengths = np.clip(raw_strengths, 0.0, 1.0)

    merged_t, merged_s = merge_onsets(peak_times, raw_strengths, min_gap=min_gap)

    # Tag each merged onset as low_kick vs mid_snap using local low-band peak
    max_low = float(np.percentile(ons_low, 99) + 1e-9)
    strong_onsets = []
    for t, s in zip(merged_t, merged_s):
        f_idx = min(len(ons_low) - 1, max(0, int(round(t * sr / hop))))
        low_peak = float(np.max(ons_low[f_idx : min(len(ons_low), f_idx + 6)]))
        low_s = float(np.clip(low_peak / max_low, 0.0, 1.0))
        strong_onsets.append(
            {
                "t_sec": round(t, 3),
                "frame": int(math.floor(t * fps)),
                "strength": round(s, 3),
                "low_kick_strength": round(low_s, 3),
                "band": "low_kick" if low_s >= 0.45 else "mid_snap",
            }
        )

    # Filter top-quartile hits for major cuts/moves
    if strong_onsets:
        q75 = float(np.percentile([o["strength"] for o in strong_onsets], 70))
    else:
        q75 = 0.5
    hero_hits = [o for o in strong_onsets if o["strength"] >= q75]

    # Compute window RMS and drops
    rms_win = librosa.feature.rms(y=y_win, hop_length=hop)[0]
    drops = detect_drops(
        rms_win,
        [o["t_sec"] for o in hero_hits],
        [o["strength"] for o in hero_hits],
        sr,
        hop,
        win_dur,
        max_drops=5,
        min_sep=5.0,
        fps=fps,
    )

    # 1Hz normalized energy curve for director pacing
    rms_max = float(np.percentile(rms_win, 98) + 1e-9)
    energy_1hz = []
    for sec in range(int(math.ceil(win_dur))):
        i0 = int(round(sec * sr / hop))
        i1 = int(round(min(win_dur, sec + 1) * sr / hop))
        val = float(np.mean(rms_win[i0:i1])) / rms_max if i1 > i0 else 0.0
        energy_1hz.append(round(min(1.0, val), 3))

    return {
        "audio_file": os.path.abspath(audio_path),
        "total_duration_sec": round(total_dur, 3),
        "fps": fps,
        "bpm": round(bpm, 2),
        "beat_interval_sec": round(60.0 / bpm, 4) if bpm > 0 else 0.5,
        "viral_window": {
            "start_sec": start_sec,
            "end_sec": end_sec,
            "duration_sec": win_dur,
            "drama_score": win_score,
        },
        "summary": {
            "total_beats": len(beat_times),
            "total_onsets": len(strong_onsets),
            "hero_hit_count": len(hero_hits),
            "drop_count": len(drops),
            "onset_density_per_sec": round(len(strong_onsets) / max(1.0, win_dur), 2),
        },
        "drops": drops,
        "beats": [
            {"t_sec": round(float(t), 3), "frame": int(math.floor(float(t) * fps))}
            for t in beat_times
        ],
        "hero_hits": hero_hits,
        "strong_onsets": strong_onsets,
        "energy_curve_1hz": energy_1hz,
    }


def main():
    p = argparse.ArgumentParser(description="Analyze audio beats, onsets, and viral window.")
    p.add_argument("audio", help="Path to MP3/WAV/OGG audio track")
    p.add_argument("--dur", type=float, default=52.0, help="Target Short duration in seconds")
    p.add_argument("--fps", type=int, default=30, help="Video frame rate (default 30)")
    p.add_argument("--min-gap", type=float, default=0.13, help="Minimum gap between merged onsets (s)")
    p.add_argument("--out", help="Optional output JSON path")
    args = p.parse_args()

    result = analyze_audio(args.audio, args.dur, args.fps, args.min_gap)

    if args.out:
        os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
        with open(args.out, "w", encoding="utf-8") as f:
            json.dump(result, f, indent=2)

    # Concise stdout summary
    vw = result["viral_window"]
    sm = result["summary"]
    print(f"Audio: {os.path.basename(args.audio)} ({result['total_duration_sec']}s)")
    print(f"BPM: {result['bpm']} (beat = {result['beat_interval_sec']}s)")
    print(f"Best Viral Window: {vw['start_sec']}s -> {vw['end_sec']}s ({vw['duration_sec']}s, score={vw['drama_score']})")
    print(f"Detected: {sm['total_beats']} beats | {sm['total_onsets']} merged onsets ({sm['onset_density_per_sec']}/s) | {sm['hero_hit_count']} hero hits | {sm['drop_count']} drops")
    if result["drops"]:
        print("Top Drop Anchors (ideal for Hero chess moves + 0.32s riser/silence pocket):")
        for i, d in enumerate(result["drops"], 1):
            print(f"  Drop #{i}: t={d['t_sec']:6.3f}s (frame {d['frame']:4d}) | silence@{d['silence_pocket_start_sec']:6.3f}s | str={d['strength']} jump={d['energy_jump']}")
    if args.out:
        print(f"Saved JSON: {args.out}")


if __name__ == "__main__":
    main()
