#!/usr/bin/env python3
"""
studio/kinetic_puzzle/arrange_kinetic_audio.py

Automated beat-locked breakdown -> drop audio arranger & SFX mixer for Kinetic Puzzle Shorts.
Pairs any verified puzzle JSON with a Brazilian Phonk / Drift Phonk MP3 track (default:
assets/music/phonk/favela_bass_brazilian_phonk.mp3), aligns prelude moves, Mistake breakdown,
rewind snap, giant piece wind-up riser, brilliant drop smash, and checkmate climax onto exact
librosa beats, and masters to -14.0 LUFS / <= -1.0 dBTP (48kHz stereo PCM_24 WAV).

Usage:
  python3 studio/kinetic_puzzle/arrange_kinetic_audio.py \
    --puzzle out/kinetic_replica_v1_puzzle.json \
    --track assets/music/phonk/favela_bass_brazilian_phonk.mp3 \
    --out-wav out/kinetic_replica_v1_audio.wav \
    --out-beats out/kinetic_replica_v1_beats.json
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


def synth_rewind_zip(dur=0.36):
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, dtype=np.float32)
    # Upward exponential pitch chirp + subtle filtered tape flutter
    f0, f1 = 220.0, 2100.0
    phase = 2 * np.pi * f0 * dur / math.log(f1 / f0) * ((f1 / f0) ** (t / dur) - 1.0)
    tone = np.sin(phase) * 0.45 + np.sin(phase * 1.98) * 0.18
    rng = np.random.default_rng(7)
    noise = rng.normal(0, 0.15, n).astype(np.float32)
    sos = butter(3, [900, 4200], btype="bandpass", fs=SR, output="sos")
    noise = sosfiltfilt(sos, noise).astype(np.float32)
    env = (np.maximum(0.0, np.sin(np.pi * (t / dur))) ** 0.75) * np.linspace(0.4, 1.0, n)
    sig = ((tone + noise) * env * 0.42).astype(np.float32)
    return np.stack([sig, sig], axis=1)


def synth_mistake_click(seed=0):
    dur = 0.055
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, dtype=np.float32)
    freq = 160.0 + (seed % 5) * 35.0
    sig = np.sin(2 * np.pi * freq * t) * np.exp(-t * 45.0)
    rng = np.random.default_rng(100 + seed)
    click = rng.normal(0, 0.35, n).astype(np.float32) * np.exp(-t * 110.0)
    out = ((sig * 0.25 + click * 0.22)).astype(np.float32)
    return np.stack([out, out], axis=1)


def synth_error_buzz(dur=0.38):
    n = int(SR * dur)
    t = np.linspace(0.0, dur, n, dtype=np.float32)
    s = np.sin(2 * np.pi * 195.0 * t) * 0.35 + np.sin(2 * np.pi * 184.0 * t) * 0.35
    env = np.exp(-t * 5.2) * (1.0 - np.exp(-t * 180.0))
    sig = (np.tanh(s * 1.4) * env * 0.38).astype(np.float32)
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


def find_strong_drop_beat(y_mono, sr, beat_times, min_sec=4.0, max_sec=60.0):
    """Locate the punchiest bass-drop beat in the source track."""
    best_t = float(beat_times[min(len(beat_times) - 1, 16)]) if len(beat_times) else 8.0
    best_score = -1e9
    for bt in beat_times:
        t = float(bt)
        if t < min_sec or t > max_sec or t + 10.0 > len(y_mono) / sr:
            continue
        p0 = max(0, int((t - 2.0) * sr))
        p1 = max(p0 + 1, int((t - 0.1) * sr))
        q0 = int(t * sr)
        q1 = min(len(y_mono), int((t + 3.0) * sr))
        pre = float(np.sqrt(np.mean(y_mono[p0:p1] ** 2)))
        post = float(np.sqrt(np.mean(y_mono[q0:q1] ** 2)))
        ratio = post / max(1e-5, pre)
        score = post * 2.2 + max(0.0, ratio - 1.0) * 0.55
        if score > best_score:
            best_score = score
            best_t = t
    return best_t


def slice_with_xfade(seg_a, seg_b, xfade_ms=32):
    xf = int(SR * xfade_ms / 1000.0)
    xf = min(xf, len(seg_a) // 4, len(seg_b) // 4)
    if xf <= 1:
        return np.concatenate([seg_a, seg_b], axis=0)
    theta = np.linspace(0.0, np.pi / 2.0, xf, dtype=np.float32)[:, None]
    fade_out = np.cos(theta)
    fade_in = np.sin(theta)
    mid = seg_a[-xf:] * fade_out + seg_b[:xf] * fade_in
    return np.concatenate([seg_a[:-xf], mid, seg_b[xf:]], axis=0)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--puzzle", required=True)
    ap.add_argument("--track", default=os.path.join(REPO_ROOT, "assets/music/phonk/favela_bass_brazilian_phonk.mp3"))
    ap.add_argument("--out-wav", required=True)
    ap.add_argument("--out-beats", required=True)
    ap.add_argument("--target-bpm", type=float, default=0.0)
    args = ap.parse_args()

    with open(args.puzzle, "r", encoding="utf-8") as f:
        puzzle = json.load(f)

    track_path = args.track if os.path.isabs(args.track) else os.path.join(REPO_ROOT, args.track)
    y_full = load_audio_stereo(track_path, SR)
    y_mono = y_full.mean(axis=1)

    # Beat tracking on first 75s
    y_ana = librosa.resample(y_mono[: min(len(y_mono), SR * 75)], orig_sr=SR, target_sr=22050)
    tempo, beat_frames = librosa.beat.beat_track(y=y_ana, sr=22050)
    bpm = float(np.atleast_1d(tempo)[0])
    # Sanity fold if half/double
    if args.target_bpm > 0:
        if abs(bpm * 2 - args.target_bpm) < abs(bpm - args.target_bpm):
            bpm *= 2
    elif bpm < 95:
        bpm *= 2
    beat_sec = 60.0 / bpm
    src_beats = librosa.frames_to_time(beat_frames, sr=22050)

    # Determine puzzle beat timeline (exact beat-grid locked from t=0)
    n_pre = len(puzzle.get("preludeMoves", []))
    n_fin = len(puzzle.get("finishMoves", []))

    # Beat offsets starting near t0 = 0.08s
    t0 = 0.08
    move_times = []
    cur_beat = 0
    for i in range(n_pre):
        move_times.append(round(t0 + cur_beat * beat_sec, 4))
        cur_beat += 2

    # Tempting miss move
    miss_time = round(t0 + cur_beat * beat_sec, 4)
    # Mistake flash montage starts ~1.5 beats after miss so viewer sees red × badge clearly
    montage_start = round(miss_time + 1.55 * beat_sec, 4)
    montage_end = round(montage_start + 6.0 * beat_sec, 4)
    # Rewind snap (~0.85 beat)
    rewind_start = montage_end
    rewind_end = round(rewind_start + 0.85 * beat_sec, 4)
    # Giant piece wind-up (~3.15 beats) building tension straight into Main Drop!
    windup_start = rewind_end
    # Snap drop beat to an integer beat
    drop_beat_idx = int(round((windup_start + 3.15 * beat_sec - t0) / beat_sec))
    drop_time = round(t0 + drop_beat_idx * beat_sec, 4)

    # Consecutive beat-whip pulses on the brilliant move (5 beats -> ~2.3s or 6 beats -> ~2.8s for replica)
    hold_beats = 6 if n_fin >= 5 else 4
    drop_pulse_beats = [round(drop_time + k * beat_sec, 4) for k in range(1, hold_beats)]

    # Forced / mate finish sequence
    fin_cursor = drop_beat_idx + hold_beats
    finish_times = []
    for i, fm in enumerate(puzzle.get("finishMoves", [])):
        finish_times.append(round(t0 + fin_cursor * beat_sec, 4))
        if fm.get("isCheckmate"):
            fin_cursor += 5
        elif fm.get("inCheck") and fm.get("classification") == "best":
            fin_cursor += 2.5 if i == 1 else 2
        else:
            fin_cursor += 2

    # Make sure finish times respect neat half-beat/beat values
    promo_morph_time = finish_times[-1] + round(0.18, 3) if puzzle["finishMoves"][-1].get("isPromotion") else None
    mate_time = finish_times[-1]
    total_dur = round(min(58.0, mate_time + 5.2 * beat_sec), 3)

    # Arrange music bed:
    # Part A (0.0 -> drop_time): intro groove starting from clean beat near 0.2s, with LPF breakdown dip on [montage_start, drop_time]
    src_drop_t = find_strong_drop_beat(y_mono, SR, src_beats, min_sec=4.0, max_sec=60.0)
    # Pick a clean start beat for Part A (early energetic intro before src_drop_t, or offset near 0.0)
    src_intro_start = float(src_beats[0]) if len(src_beats) and src_beats[0] < 1.0 else 0.0
    if src_drop_t < 10.0:
        need_a = int(round(drop_time * SR))
        part_a = np.zeros((need_a, 2), dtype=np.float32)
        src_a_start = int(round(src_intro_start * SR))
        avail_a = y_full[src_a_start:]
        if len(avail_a) >= need_a:
            part_a[:] = avail_a[:need_a]
        else:
            reps = (need_a // len(avail_a)) + 1
            part_a[:] = np.tile(avail_a, (reps, 1))[:need_a]
    else:
        need_a = int(round(drop_time * SR))
        src_a_start = max(0, int(round((src_drop_t - drop_time) * SR)))
        part_a = y_full[src_a_start: src_a_start + need_a].copy()
        if len(part_a) < need_a:
            pad = np.zeros((need_a - len(part_a), 2), dtype=np.float32)
            part_a = np.concatenate([part_a, pad], axis=0)

    # Apply smooth deep LPF breakdown dip on [montage_start .. drop_time] for unmistakable drop contrast!
    sos_lpf = butter(4, 620.0, btype="lowpass", fs=SR, output="sos")
    part_a_lpf = np.stack([
        sosfiltfilt(sos_lpf, part_a[:, 0]),
        sosfiltfilt(sos_lpf, part_a[:, 1]),
    ], axis=1).astype(np.float32)

    t_a = np.arange(len(part_a), dtype=np.float32) / SR
    dip = np.zeros_like(t_a)
    fade_in_start = montage_start - 0.16
    fade_in_end = montage_start + 0.14
    dip = np.where(t_a >= fade_in_end, 1.0, dip)
    mask_fi = (t_a >= fade_in_start) & (t_a < fade_in_end)
    dip[mask_fi] = (t_a[mask_fi] - fade_in_start) / max(1e-4, fade_in_end - fade_in_start)
    # Brief tension breath right before the drop (last 0.18s ducks extra)
    pre_gap = np.ones_like(t_a)
    m_gap = t_a >= (drop_time - 0.18)
    pre_gap[m_gap] = np.linspace(1.0, 0.18, m_gap.sum(), dtype=np.float32)

    gain_a = (1.0 - dip * 0.72) * pre_gap * 0.85
    part_a_mixed = (part_a * (1.0 - dip[:, None]) + part_a_lpf * dip[:, None]) * gain_a[:, None]

    # Part B (drop_time -> total_dur): heavy drop section starting EXACTLY at src_drop_t!
    need_b = int(round((total_dur - drop_time) * SR)) + int(SR * 0.05)
    b0 = int(round(src_drop_t * SR))
    part_b = y_full[b0: b0 + need_b].copy()
    if len(part_b) < need_b:
        reps = (need_b // max(1, len(part_b))) + 1
        part_b = np.tile(part_b, (reps, 1))[:need_b]
    part_b = part_b * 1.28

    music = slice_with_xfade(part_a_mixed, part_b, xfade_ms=28)
    target_n = int(round(total_dur * SR))
    if len(music) < target_n:
        music = np.concatenate([music, np.zeros((target_n - len(music), 2), dtype=np.float32)], axis=0)
    else:
        music = music[:target_n]

    # Gentle intro fade-in & ending fade-out
    fi_n = int(SR * 0.06)
    music[:fi_n] *= np.linspace(0.0, 1.0, fi_n, dtype=np.float32)[:, None]
    fo_n = int(SR * 0.48)
    music[-fo_n:] *= np.linspace(1.0, 0.0, fo_n, dtype=np.float32)[:, None]

    # Layer procedural SFX
    sfx_bed = np.zeros_like(music)
    s_move = load_sfx("wood_move.wav")
    s_cap = load_sfx("wood_capture.wav")
    s_check = load_sfx("check_sting.wav")
    s_riser = load_sfx("riser_850ms.wav")
    s_drop = load_sfx("sub_drop.wav")
    s_promo = load_sfx("promotion_chime.wav")
    s_topple = load_sfx("king_topple.wav")
    s_rewind = synth_rewind_zip(0.36)
    s_err = synth_error_buzz(0.38)

    for i, mt in enumerate(move_times):
        pm = puzzle["preludeMoves"][i]
        add_at(sfx_bed, s_cap if pm.get("captured") else s_move, mt, gain=0.68)
        if pm.get("isPromotion"):
            add_at(sfx_bed, s_promo, mt + 0.06, gain=0.55)

    add_at(sfx_bed, s_move, miss_time, gain=0.65)
    add_at(sfx_bed, s_err, miss_time + 0.04, gain=0.72)

    # Rapid subtle glitch clicks during Mistake flash montage (~7.5 cuts/sec)
    click_t = montage_start
    ci = 0
    while click_t < montage_end - 0.06:
        add_at(sfx_bed, synth_mistake_click(ci), click_t, gain=0.22)
        click_t += 0.135
        ci += 1

    # Rewind zip & windup riser into Drop
    add_at(sfx_bed, s_rewind, rewind_start, gain=0.78)
    riser_dur = len(s_riser) / SR
    add_at(sfx_bed, s_riser, max(0.0, drop_time - riser_dur), gain=0.62)

    # Massive Brilliant Drop Slam
    add_at(sfx_bed, s_drop, drop_time, gain=0.95)
    add_at(sfx_bed, s_cap, drop_time, gain=0.82)
    if puzzle["brilliantMove"].get("inCheck"):
        add_at(sfx_bed, s_check, drop_time + 0.03, gain=0.58)

    # Forced / mate finish SFX
    for i, ft in enumerate(finish_times):
        fm = puzzle["finishMoves"][i]
        add_at(sfx_bed, s_cap if fm.get("captured") else s_move, ft, gain=0.72)
        if fm.get("isPromotion"):
            add_at(sfx_bed, s_promo, ft + 0.14, gain=0.68)
        if fm.get("isCheckmate"):
            add_at(sfx_bed, s_drop, ft + 0.10, gain=0.90)
            add_at(sfx_bed, s_topple, ft + 0.24, gain=0.85)
        elif fm.get("inCheck"):
            add_at(sfx_bed, s_check, ft + 0.02, gain=0.46)

    mix = music + sfx_bed
    # Soft pre-clip guard before FFmpeg EBU R128 loudness mastering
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
                "-af", "loudnorm=I=-14.0:TP=-1.2:LRA=8.0,alimiter=limit=0.88:level=false",
                "-ar", str(SR), "-ac", "2", "-c:a", "pcm_s24le", args.out_wav,
            ],
            check=True,
        )
    finally:
        if os.path.exists(raw_tmp.name):
            os.unlink(raw_tmp.name)

    # Extract final beat grid on our exact mastered output WAV so qa_audio_visual aligns flawlessly!
    y_out, _ = sf.read(args.out_wav, dtype="float32")
    y_out_mono = y_out.mean(axis=1)
    y_22 = librosa.resample(y_out_mono, orig_sr=SR, target_sr=22050)
    t_out, bf_out = librosa.beat.beat_track(y=y_22, sr=22050, start_bpm=bpm)
    out_bpm = float(np.atleast_1d(t_out)[0])
    out_beats = [round(float(x), 4) for x in librosa.frames_to_time(bf_out, sr=22050)]

    # Measure RMS ratio across drop
    pre_rms = float(np.sqrt(np.mean(y_out_mono[max(0, int((drop_time - 2.5) * SR)): int((drop_time - 0.1) * SR)] ** 2)))
    post_rms = float(np.sqrt(np.mean(y_out_mono[int(drop_time * SR): min(len(y_out_mono), int((drop_time + 2.0) * SR))] ** 2)))
    rms_ratio = post_rms / max(1e-5, pre_rms)

    beats_payload = {
        "track": os.path.relpath(track_path, REPO_ROOT),
        "bpm": round(out_bpm, 2),
        "arrangedBpm": round(bpm, 2),
        "srcDropTimeSec": round(src_drop_t, 4),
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
        f"srcDrop={src_drop_t:.2f}s, drop@{drop_time:.2f}s, rmsRatio={rms_ratio:.2f}x)"
    )


if __name__ == "__main__":
    main()
