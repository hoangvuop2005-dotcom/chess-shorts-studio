#!/usr/bin/env python3
"""
studio/kinetic_puzzle/arrange_kinetic_audio.py

Continuous natural-breakdown -> drop audio arranger & understated SFX mixer for Kinetic Puzzle Shorts.
Defaults to assets/music/phonk/phonk_masha_ultrafunk_girl.mp3 (117.45 BPM, real built-in -18 dB breakdown
at src=23.80..25.24s exploding into the natural +11.5 dB drop at src=25.24s).

Usage:
  python3 studio/kinetic_puzzle/arrange_kinetic_audio.py \
    --puzzle out/kinetic_replica_v2_puzzle.json \
    --track assets/music/phonk/phonk_masha_ultrafunk_girl.mp3 \
    --out-wav out/kinetic_replica_v2_audio.wav \
    --out-beats out/kinetic_replica_v2_beats.json
"""
import argparse
import json
import math
import os
import subprocess
import tempfile

import librosa
import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfiltfilt

SR = 48000
REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
SFX_DIR = os.path.join(REPO_ROOT, "assets/sfx_studio")


def load_audio_stereo(path, sr=SR):
    tmp = tempfile.NamedTemporaryFile(suffix=".wav", delete=False)
    tmp.close()
    try:
        subprocess.run(
            ["ffmpeg", "-y", "-v", "error", "-i", path, "-ar", str(sr), "-ac", "2", "-c:a", "pcm_f32le", tmp.name],
            check=True,
        )
        y, _ = sf.read(tmp.name, dtype="float32")
        if y.ndim == 1:
            y = np.stack([y, y], axis=1)
        return y
    finally:
        if os.path.exists(tmp.name):
            os.unlink(tmp.name)


def load_sfx(name):
    p = os.path.join(SFX_DIR, name)
    if not os.path.exists(p):
        return np.zeros((1, 2), dtype=np.float32)
    y, sr = sf.read(p, dtype="float32")
    if y.ndim == 1:
        y = np.stack([y, y], axis=1)
    if sr != SR:
        mono_l = librosa.resample(y[:, 0], orig_sr=sr, target_sr=SR)
        mono_r = librosa.resample(y[:, 1], orig_sr=sr, target_sr=SR)
        y = np.stack([mono_l, mono_r], axis=1).astype(np.float32)
    return y


def synth_rewind_swoosh(dur=0.34):
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, dtype=np.float32)
    f0, f1 = 260.0, 1450.0
    phase = 2 * np.pi * f0 * dur / math.log(f1 / f0) * ((f1 / f0) ** (t / dur) - 1.0)
    tone = np.sin(phase) * 0.24
    rng = np.random.default_rng(7)
    noise = rng.normal(0, 0.14, n).astype(np.float32)
    sos = butter(3, [800, 3200], btype="bandpass", fs=SR, output="sos")
    noise = sosfiltfilt(sos, noise).astype(np.float32)
    env = (np.maximum(0.0, np.sin(np.pi * (t / dur))) ** 0.85) * np.linspace(0.35, 1.0, n)
    sig = ((tone + noise) * env * 0.42).astype(np.float32)
    return np.stack([sig, sig], axis=1)


def synth_mistake_click(seed=0):
    dur = 0.045
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, dtype=np.float32)
    freq = 180.0 + (seed % 5) * 30.0
    sig = np.sin(2 * np.pi * freq * t) * np.exp(-t * 55.0)
    rng = np.random.default_rng(100 + seed)
    click = rng.normal(0, 0.28, n).astype(np.float32) * np.exp(-t * 130.0)
    out = ((sig * 0.22 + click * 0.20)).astype(np.float32)
    return np.stack([out, out], axis=1)


def synth_soft_error_buzz(dur=0.28):
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, dtype=np.float32)
    s = np.sin(2 * np.pi * 175.0 * t) * 0.30 + np.sin(2 * np.pi * 165.0 * t) * 0.30
    env = np.exp(-t * 6.5) * (1.0 - np.exp(-t * 160.0))
    sig = (np.tanh(s * 1.2) * env * 0.35).astype(np.float32)
    return np.stack([sig, sig], axis=1)


def add_at(buf, sfx, t_sec, gain=1.0):
    idx = int(round(t_sec * SR))
    if idx < 0:
        sfx = sfx[-idx:]
        idx = 0
    if idx >= buf.shape[0] or sfx.shape[0] == 0:
        return
    end = min(buf.shape[0], idx + sfx.shape[0])
    buf[idx:end] += sfx[: end - idx] * gain


def find_natural_drop_beat(y_mono, sr, beat_times, min_sec=11.0, max_sec=60.0):
    """Locate the strongest natural breakdown->drop beat (pre-drop dip -> explosive return)."""
    best_t = float(beat_times[min(len(beat_times) - 1, 20)]) if len(beat_times) else 25.0
    best_score = -1e9
    for bt in beat_times:
        t = float(bt)
        if t < min_sec or t > max_sec or t + 10.5 > len(y_mono) / sr:
            continue
        p0 = max(0, int((t - 1.55) * sr))
        p1 = max(p0 + 1, int((t - 0.08) * sr))
        q0 = int(t * sr)
        q1 = min(len(y_mono), int((t + 2.5) * sr))
        pre = float(np.sqrt(np.mean(y_mono[p0:p1] ** 2)))
        post = float(np.sqrt(np.mean(y_mono[q0:q1] ** 2)))
        ratio = post / max(1e-5, pre)
        # Reward large genuine breakdown-to-drop jump + strong post-drop loudness
        score = min(ratio, 5.0) * 1.6 + post * 2.5
        if score > best_score:
            best_score = score
            best_t = t
    return best_t


def slice_with_xfade(seg_a, seg_b, xfade_ms=28):
    xf = int(SR * xfade_ms / 1000.0)
    xf = min(xf, len(seg_a) // 4, len(seg_b) // 4)
    if xf <= 1:
        return np.concatenate([seg_a, seg_b], axis=0)
    theta = np.linspace(0.0, np.pi / 2.0, xf, dtype=np.float32)[:, None]
    mid = seg_a[-xf:] * np.cos(theta) + seg_b[:xf] * np.sin(theta)
    return np.concatenate([seg_a[:-xf], mid, seg_b[xf:]], axis=0)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--puzzle", required=True)
    ap.add_argument("--track", default=os.path.join(REPO_ROOT, "assets/music/phonk/phonk_masha_ultrafunk_girl.mp3"))
    ap.add_argument("--out-wav", required=True)
    ap.add_argument("--out-beats", required=True)
    ap.add_argument("--target-bpm", type=float, default=0.0)
    args = ap.parse_args()

    with open(args.puzzle, "r", encoding="utf-8") as f:
        puzzle = json.load(f)

    track_path = args.track if os.path.isabs(args.track) else os.path.join(REPO_ROOT, args.track)
    y_full = load_audio_stereo(track_path, SR)
    y_mono = y_full.mean(axis=1)

    y_ana = librosa.resample(y_mono[: min(len(y_mono), SR * 75)], orig_sr=SR, target_sr=22050)
    tempo, beat_frames = librosa.beat.beat_track(y=y_ana, sr=22050)
    bpm = float(np.atleast_1d(tempo)[0])
    if args.target_bpm > 0:
        if abs(bpm * 2 - args.target_bpm) < abs(bpm - args.target_bpm):
            bpm *= 2
    elif bpm < 95:
        bpm *= 2
    beat_sec = 60.0 / bpm
    src_beats = librosa.frames_to_time(beat_frames, sr=22050)

    # Exact reference beat-locked timeline (~117.45 BPM -> 2 beats ≈ 1.02s, total ~21s)
    n_pre = len(puzzle.get("preludeMoves", []))
    n_fin = len(puzzle.get("finishMoves", []))

    t0 = 0.08
    move_times = []
    cur_beat = 0
    for i in range(n_pre):
        move_times.append(round(t0 + cur_beat * beat_sec, 4))
        cur_beat += 2

    miss_time = round(t0 + cur_beat * beat_sec, 4)
    montage_start = round(miss_time + 1.30 * beat_sec, 4)
    montage_end = round(montage_start + 5.75 * beat_sec, 4)
    rewind_start = montage_end
    rewind_end = round(rewind_start + 0.85 * beat_sec, 4)
    windup_start = rewind_end

    # Snap drop beat to integer beat (~1.58s after windup_start — aligns with real -18 dB breakdown!)
    drop_beat_idx = int(round((windup_start + 2.60 * beat_sec - t0) / beat_sec))
    drop_time = round(t0 + drop_beat_idx * beat_sec, 4)

    # 4 beat-whip slam beats after dropTime (hold close-up until gxh6)
    hold_beats = 5 if n_fin >= 5 else 4
    drop_pulse_beats = [round(drop_time + k * beat_sec, 4) for k in range(1, hold_beats)]

    fin_cursor = drop_beat_idx + hold_beats
    finish_times = []
    for i, fm in enumerate(puzzle.get("finishMoves", [])):
        finish_times.append(round(t0 + fin_cursor * beat_sec, 4))
        if fm.get("isCheckmate"):
            fin_cursor += 4.4
        elif fm.get("inCheck") and fm.get("classification") == "best":
            fin_cursor += 2.5 if i == 1 else 2.0
        else:
            fin_cursor += 2.0

    # Hold pawn on promotion square 0.40s before the green promotion whip-slam morph!
    promo_morph_time = (
        round(finish_times[-1] + 0.40, 4)
        if puzzle["finishMoves"][-1].get("isPromotion")
        else None
    )
    mate_time = finish_times[-1]
    total_dur = round(min(58.0, (promo_morph_time or mate_time) + 4.1 * beat_sec), 3)

    # Locate real natural breakdown->drop in source track
    src_drop_t = find_natural_drop_beat(y_mono, SR, src_beats, min_sec=11.0, max_sec=60.0)
    target_n = int(round(total_dur * SR))

    # Zero-seam continuous slice whenever track has enough lead-in before src_drop_t!
    if src_drop_t >= drop_time:
        src_start = src_drop_t - drop_time
        s0 = int(round(src_start * SR))
        music = y_full[s0: s0 + target_n].copy()
        if len(music) < target_n:
            reps = (target_n // max(1, len(music))) + 1
            music = np.tile(y_full[s0:], (reps, 1))[:target_n]
        used_splice = False
    else:
        need_a = int(round(drop_time * SR))
        part_a = y_full[:need_a].copy()
        if len(part_a) < need_a:
            part_a = np.tile(y_full, (need_a // max(1, len(y_full)) + 1, 1))[:need_a]
        need_b = target_n - need_a + int(SR * 0.05)
        b0 = int(round(src_drop_t * SR))
        part_b = y_full[b0: b0 + need_b].copy()
        if len(part_b) < need_b:
            part_b = np.tile(y_full[b0:], (need_b // max(1, len(y_full[b0:])) + 1, 1))[:need_b]
        music = slice_with_xfade(part_a, part_b, xfade_ms=28)[:target_n]
        used_splice = True

    # Apply ONLY a gentle warm LPF (1100Hz, -3.8 dB) during Mistake montage -> rewind
    # so it flows organically right into the song's REAL -18 dB breakdown during Giant Rook wind-up!
    sos_lpf = butter(3, 1100.0, btype="lowpass", fs=SR, output="sos")
    music_lpf = np.stack([
        sosfiltfilt(sos_lpf, music[:, 0]),
        sosfiltfilt(sos_lpf, music[:, 1]),
    ], axis=1).astype(np.float32)

    t_arr = np.arange(len(music), dtype=np.float32) / SR
    dip = np.zeros_like(t_arr)
    fi0, fi1 = montage_start - 0.14, montage_start + 0.14
    fo0, fo1 = rewind_end - 0.10, rewind_end + 0.18
    m_in = (t_arr >= fi0) & (t_arr < fi1)
    dip[m_in] = (t_arr[m_in] - fi0) / max(1e-4, fi1 - fi0)
    m_mid = (t_arr >= fi1) & (t_arr < fo0)
    dip[m_mid] = 1.0
    m_out = (t_arr >= fo0) & (t_arr < fo1)
    dip[m_out] = 1.0 - (t_arr[m_out] - fo0) / max(1e-4, fo1 - fo0)

    # -3.8 dB ≈ 0.646 linear gain during montage
    gain_env = 1.0 - dip * 0.354
    music = (music * (1.0 - dip[:, None]) + music_lpf * dip[:, None]) * gain_env[:, None]

    # Gentle intro fade-in & clean outro fade-out
    fi_n = int(SR * 0.05)
    music[:fi_n] *= np.linspace(0.0, 1.0, fi_n, dtype=np.float32)[:, None]
    fo_n = int(SR * 0.48)
    music[-fo_n:] *= np.linspace(1.0, 0.0, fo_n, dtype=np.float32)[:, None]

    # Understated, crisp reference-style SFX bed
    sfx_bed = np.zeros_like(music)
    s_move = load_sfx("wood_move.wav")
    s_cap = load_sfx("wood_capture.wav")
    s_check = load_sfx("check_sting.wav")
    s_riser = load_sfx("riser_850ms.wav")
    s_drop = load_sfx("sub_drop.wav")
    s_promo = load_sfx("promotion_chime.wav")
    s_topple = load_sfx("king_topple.wav")
    s_rewind = synth_rewind_swoosh(0.34)
    s_err = synth_soft_error_buzz(0.28)

    for i, mt in enumerate(move_times):
        pm = puzzle["preludeMoves"][i]
        add_at(sfx_bed, s_cap if pm.get("captured") else s_move, mt, gain=0.52)
        if pm.get("isPromotion"):
            add_at(sfx_bed, s_promo, mt + 0.05, gain=0.38)

    add_at(sfx_bed, s_move, miss_time, gain=0.50)
    add_at(sfx_bed, s_err, miss_time + 0.04, gain=0.34)

    # Subtle low-volume clicks during Mistake montage
    click_t = montage_start
    ci = 0
    while click_t < montage_end - 0.05:
        add_at(sfx_bed, synth_mistake_click(ci), click_t, gain=0.14)
        click_t += 0.14
        ci += 1

    # Soft rewind swoosh & subtle tension riser straight into the REAL drop
    add_at(sfx_bed, s_rewind, rewind_start, gain=0.38)
    riser_dur = len(s_riser) / SR
    add_at(sfx_bed, s_riser, max(0.0, drop_time - riser_dur), gain=0.42)

    # Heavy Brilliant Drop Slam
    add_at(sfx_bed, s_drop, drop_time, gain=0.78)
    add_at(sfx_bed, s_cap, drop_time, gain=0.65)
    if puzzle["brilliantMove"].get("inCheck"):
        add_at(sfx_bed, s_check, drop_time + 0.02, gain=0.40)

    # Forced / Mate finish SFX
    for i, ft in enumerate(finish_times):
        fm = puzzle["finishMoves"][i]
        add_at(sfx_bed, s_cap if fm.get("captured") else s_move, ft, gain=0.58 if fm.get("captured") else 0.52)
        if fm.get("isCheckmate"):
            morph_t = promo_morph_time or (ft + 0.25)
            add_at(sfx_bed, s_promo, morph_t, gain=0.48)
            add_at(sfx_bed, s_drop, morph_t, gain=0.72)
            add_at(sfx_bed, s_topple, morph_t + 0.28, gain=0.68)
        elif fm.get("inCheck"):
            add_at(sfx_bed, s_check, ft + 0.02, gain=0.34)

    mix = music + sfx_bed
    peak = float(np.max(np.abs(mix))) if len(mix) else 1.0
    if peak > 0.96:
        mix *= 0.94 / peak

    os.makedirs(os.path.dirname(os.path.abspath(args.out_wav)), exist_ok=True)
    raw_tmp = tempfile.NamedTemporaryFile(suffix=".wav", delete=False)
    raw_tmp.close()
    try:
        sf.write(raw_tmp.name, mix, SR, subtype="FLOAT")
        subprocess.run(
            [
                "ffmpeg", "-y", "-v", "error", "-i", raw_tmp.name,
                "-af", "loudnorm=I=-14.0:TP=-1.2:LRA=9.0,alimiter=limit=0.88:level=false",
                "-ar", str(SR), "-ac", "2", "-c:a", "pcm_s24le", args.out_wav,
            ],
            check=True,
        )
    finally:
        if os.path.exists(raw_tmp.name):
            os.unlink(raw_tmp.name)

    y_out, _ = sf.read(args.out_wav, dtype="float32")
    y_out_mono = y_out.mean(axis=1)
    y_22 = librosa.resample(y_out_mono, orig_sr=SR, target_sr=22050)
    t_out, bf_out = librosa.beat.beat_track(y=y_22, sr=22050, start_bpm=bpm)
    out_bpm = float(np.atleast_1d(t_out)[0])
    out_beats = [round(float(x), 4) for x in librosa.frames_to_time(bf_out, sr=22050)]

    pre_rms = float(np.sqrt(np.mean(y_out_mono[max(0, int((drop_time - 2.0) * SR)): int((drop_time - 0.1) * SR)] ** 2)))
    post_rms = float(np.sqrt(np.mean(y_out_mono[int(drop_time * SR): min(len(y_out_mono), int((drop_time + 2.0) * SR))] ** 2)))
    rms_ratio = post_rms / max(1e-5, pre_rms)

    beats_payload = {
        "track": os.path.relpath(track_path, REPO_ROOT),
        "bpm": round(out_bpm, 2),
        "arrangedBpm": round(bpm, 2),
        "srcDropTimeSec": round(src_drop_t, 4),
        "usedSplice": used_splice,
        "duration": total_dur,
        "dropRmsRatio": round(rms_ratio, 3),
        "beats": out_beats,
        "anchors": {
            "moveTimes": move_times,
            "missTime": miss_time,
            "montageStart": montage_start,
            "montageEnd": montage_end,
            "rewindStart": rewind_start,
            "rewindEnd": rewind_end,
            "windupStart": windup_start,
            "dropTime": drop_time,
            "dropPulseBeats": drop_pulse_beats,
            "finishTimes": finish_times,
            "promoMorphTime": promo_morph_time,
            "mateTime": mate_time,
        },
    }
    os.makedirs(os.path.dirname(os.path.abspath(args.out_beats)), exist_ok=True)
    with open(args.out_beats, "w", encoding="utf-8") as f:
        json.dump(beats_payload, f, indent=2)

    print(
        f"[arrange_kinetic_audio] Done -> {args.out_wav} ({total_dur:.2f}s, bpm={out_bpm:.1f}, "
        f"srcDrop={src_drop_t:.2f}s, continuous={not used_splice}, drop@{drop_time:.2f}s, rmsRatio={rms_ratio:.2f}x)"
    )


if __name__ == "__main__":
    main()
