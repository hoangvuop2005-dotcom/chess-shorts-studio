#!/usr/bin/env python3
"""
studio/audio/arrange_phonk_edit.py
Builds a seamless, beat-grid-locked 48.00s Brazilian Phonk arrangement from
assets/music/phonk/favela_bass_brazilian_phonk.mp3 for Sindarov vs Caruana SCC XI:
  - Part A (0.00s -> ~26.0s): Intro build (first ~3.72s) into Drop 1 (~3.72s) + full heavy Brazilian Phonk groove
  - Splice on exact bar-1 downbeat (~26.0s) via 35ms equal-power cosine crossfade into the track's own real Breakdown + Build
  - Part B (~26.0s -> 48.00s): 4-bar vocal/chill Breakdown (~26.0s -> ~33.45s) exploding cleanly into Main Drop 2 (~33.45s -> 48.00s)

Outputs:
  - assets/music/phonk/favela_bass_48s_scc.wav (48kHz stereo PCM_24)
  - out/sindarov_caruana_beats.json (exact librosa beats & verified drop/cutaway anchors)
"""
import json
import math
import os
import librosa
import numpy as np
import soundfile as sf

SR = 48000
DUR_TARGET = 48.00
REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SRC_MP3 = os.path.join(REPO_ROOT, "assets/music/phonk/favela_bass_brazilian_phonk.mp3")
OUT_WAV = os.path.join(REPO_ROOT, "assets/music/phonk/favela_bass_48s_scc.wav")
OUT_JSON = os.path.join(REPO_ROOT, "out/sindarov_caruana_beats.json")


def find_onset_peak(y_mono, sr, t_lo, t_hi):
    i0 = max(0, int(t_lo * sr))
    i1 = min(len(y_mono), int(t_hi * sr))
    seg = y_mono[i0:i1]
    win = int(0.035 * sr)
    best_i, best_jump = 0, -1.0
    for k in range(win, len(seg) - win, 120):
        pre = float(np.sqrt(np.mean(seg[k - win : k] ** 2)))
        post = float(np.sqrt(np.mean(seg[k : k + win] ** 2)))
        if post - pre > best_jump:
            best_jump = post - pre
            best_i = k
    return (i0 + best_i) / sr


def main():
    y, _ = librosa.load(SRC_MP3, sr=SR, mono=False)
    if y.ndim == 1:
        y = np.stack([y, y], axis=0)
    y = y.T.astype(np.float64)  # (N, 2)
    y_mono = 0.5 * (y[:, 0] + y[:, 1])

    oenv = librosa.onset.onset_strength(y=y_mono, sr=SR, hop_length=512)
    tempo, beats_f = librosa.beat.beat_track(y=y_mono, sr=SR, onset_envelope=oenv, start_bpm=129.2)
    bt = librosa.frames_to_time(beats_f, sr=SR, hop_length=512)
    bpm = float(np.atleast_1d(tempo)[0])

    # Identify exact beat index near Drop 1 (~7.50s) and Main Drop 2 (~73.9s)
    idx_d1 = int(np.argmin(np.abs(bt - 7.50)))
    idx_d2 = int(np.argmin(np.abs(bt - 73.90)))
    t_d1_src = float(bt[idx_d1])
    t_d2_src = float(bt[idx_d2])

    # Part A: start exactly 8 beats (2 bars) before Drop 1, play 56 beats (14 bars)
    idx_a_start = max(0, idx_d1 - 8)
    idx_a_end = idx_a_start + 56
    t_a0 = float(bt[idx_a_start])
    t_a1 = float(bt[idx_a_end])

    # Part B: start 16 beats (4 bars) before Main Drop 2 so Breakdown fills beats[56..72) and Main Drop 2 slams on beat 72!
    idx_b_start = max(0, idx_d2 - 16)
    t_b0 = float(bt[idx_b_start])

    n_a = int(round((t_a1 - t_a0) * SR))
    i_a0 = int(round(t_a0 * SR))
    i_a1 = i_a0 + n_a

    # How many samples needed from Part B to reach exact 48.00s (accounting for crossfade overlap)
    cf_n = int(round(0.036 * SR))
    n_total = int(round(DUR_TARGET * SR))
    n_b_needed = n_total - n_a + cf_n
    i_b0 = int(round(t_b0 * SR))
    i_b1 = min(len(y), i_b0 + n_b_needed)

    part_a = y[i_a0:i_a1].copy()
    part_b = y[i_b0:i_b1].copy()
    if len(part_b) < n_b_needed:
        pad = np.zeros((n_b_needed - len(part_b), 2), dtype=np.float64)
        part_b = np.vstack([part_b, pad])

    # Equal-power cosine crossfade right on beat boundary
    out = np.zeros((n_total, 2), dtype=np.float64)
    out[: n_a - cf_n] = part_a[: n_a - cf_n]
    fade_out = np.cos(np.linspace(0.0, 0.5 * np.pi, cf_n))[:, None]
    fade_in = np.sin(np.linspace(0.0, 0.5 * np.pi, cf_n))[:, None]
    out[n_a - cf_n : n_a] = part_a[n_a - cf_n :] * fade_out + part_b[:cf_n] * fade_in
    out[n_a:] = part_b[cf_n : cf_n + (n_total - n_a)]

    # Soft peak safety before saving WAV
    mx = float(np.max(np.abs(out)))
    if mx > 0.94:
        out *= 0.94 / mx

    os.makedirs(os.path.dirname(OUT_WAV), exist_ok=True)
    sf.write(OUT_WAV, out, SR, subtype="PCM_24")

    # Verify beats directly on final arranged 48s WAV using librosa
    out_mono = 0.5 * (out[:, 0] + out[:, 1])
    oenv_out = librosa.onset.onset_strength(y=out_mono, sr=SR, hop_length=512)
    est_bpm_out, beats_out_f = librosa.beat.beat_track(y=out_mono, sr=SR, onset_envelope=oenv_out)
    est_bpm_guided, beats_guided_f = librosa.beat.beat_track(y=out_mono, sr=SR, onset_envelope=oenv_out, start_bpm=bpm)
    beats_out = [round(float(x), 4) for x in librosa.frames_to_time(beats_guided_f, sr=SR, hop_length=512)]

    t_break = (n_a - cf_n * 0.5) / SR
    t_drop1_approx = (t_d1_src - t_a0)
    t_drop2_approx = (n_a - cf_n) / SR + (t_d2_src - t_b0)
    t_drop1 = round(find_onset_peak(out_mono, SR, t_drop1_approx - 0.35, t_drop1_approx + 0.35), 4)
    t_drop2 = round(find_onset_peak(out_mono, SR, t_drop2_approx - 0.35, t_drop2_approx + 0.35), 4)

    doc = {
        "track": "assets/music/phonk/favela_bass_48s_scc.wav",
        "sourceTrack": "assets/music/phonk/favela_bass_brazilian_phonk.mp3",
        "windowStartSec": 0.0,
        "duration": DUR_TARGET,
        "bpm": round(float(np.atleast_1d(est_bpm_guided)[0]), 3),
        "rawEstBpm": round(float(np.atleast_1d(est_bpm_out)[0]), 3),
        "anchors": {
            "srcDrop1Beat": round(t_d1_src, 4),
            "srcPartAStart": round(t_a0, 4),
            "srcPartAEnd": round(t_a1, 4),
            "srcPartBStart": round(t_b0, 4),
            "srcDrop2Beat": round(t_d2_src, 4),
            "outDrop1Sec": t_drop1,
            "outBreakStartSec": round(t_break, 4),
            "outDrop2Sec": t_drop2,
        },
        "beats": beats_out,
    }
    os.makedirs(os.path.dirname(OUT_JSON), exist_ok=True)
    with open(OUT_JSON, "w") as f:
        json.dump(doc, f, indent=2)

    print(f"Arranged Brazilian Phonk 48s -> {OUT_WAV}")
    print(f"  BPM(raw={doc['rawEstBpm']}, guided={doc['bpm']}) | Beats={len(beats_out)}")
    print(f"  Drop1={t_drop1}s | BreakStart={doc['anchors']['outBreakStartSec']}s | Drop2={t_drop2}s")


if __name__ == "__main__":
    main()
