#!/usr/bin/env python3
"""
audio_mix_v6.py — Cinema-grade audio master for V6 Real-3D + 2.5D Prestige Edition.
- Uses Scott Buckley's "Ignis" (CC BY 4.0, 320kbps) algorithmic viral window (110.829s -> 158.829s).
- Ultra-subtle warm studio wood clicks for routine moves (-19 dB under music, never harsh!).
- Ceremonial harmonic shimmer swell on End-of-Opening 3D board wave (6.35s -> 7.35s).
- Riser -> 0.26s intentional music duck (-12 dB) -> Sub-Bass Drop Boom on all 4 3D-Hand Turning Points!
- Mastered to -14.0 LUFS, true peak strictly <= -1.5 dBTP.
"""
import json
import os
import subprocess
import numpy as np
import soundfile as sf

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TL_PATH = os.path.join(ROOT, "out/v6_timeline.json")
RAW_WAV = os.path.join(ROOT, "out/v6_audio_raw.wav")
OUT_WAV = os.path.join(ROOT, "out/v6_audio_master.wav")
SR = 48000


def load_music_window(mp3_path: str, start_sec: float, dur_sec: float) -> np.ndarray:
    tmp_wav = os.path.join(ROOT, "out/_ignis_v6.wav")
    subprocess.run(
        [
            "ffmpeg", "-y", "-v", "error",
            "-ss", f"{start_sec:.3f}",
            "-t", f"{dur_sec:.3f}",
            "-i", mp3_path,
            "-ar", str(SR), "-ac", "2", "-c:a", "pcm_f32le",
            tmp_wav,
        ],
        check=True,
    )
    data, _ = sf.read(tmp_wav, dtype="float32")
    os.remove(tmp_wav)
    target_n = int(round(dur_sec * SR))
    if len(data) < target_n:
        data = np.vstack([data, np.zeros((target_n - len(data), 2), dtype=np.float32)])
    else:
        data = data[:target_n]
    return data


def make_wood_tap(seed: int, heavier: bool = False) -> np.ndarray:
    rng = np.random.default_rng(seed)
    dur = 0.055 if not heavier else 0.095
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    f0 = (160 if heavier else 255) + rng.uniform(-18, 22)
    body = np.sin(2 * np.pi * f0 * t) * np.exp(-t * (42 if heavier else 70))
    overtone = 0.30 * np.sin(2 * np.pi * (f0 * 2.1) * t) * np.exp(-t * 115)
    noise = np.convolve(rng.normal(0, 1, n) * np.exp(-t * 165), np.ones(7) / 7.0, mode="same")
    sig = (0.74 * body + 0.24 * overtone + 0.20 * noise).astype(np.float32)
    sig /= np.max(np.abs(sig)) + 1e-6
    return sig


def make_wave_shimmer(dur: float = 0.95) -> np.ndarray:
    """Warm champagne-gold orchestral harp/glass swell for the End-of-Opening 3D tile wave."""
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    env = np.sin(np.pi * t / dur) ** 1.4
    # D-minor prestige chord shimmer (D4, A4, F5, A5)
    sig = (
        0.35 * np.sin(2 * np.pi * 293.66 * t)
        + 0.30 * np.sin(2 * np.pi * 440.0 * t)
        + 0.22 * np.sin(2 * np.pi * 698.46 * t)
        + 0.14 * np.sin(2 * np.pi * 880.0 * t)
    ) * env
    sig = sig.astype(np.float32)
    sig /= np.max(np.abs(sig)) + 1e-6
    return sig


def make_check_sting() -> np.ndarray:
    dur = 0.17
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    sig = (0.55 * np.sin(2 * np.pi * 660 * t) + 0.35 * np.sin(2 * np.pi * 990 * t)) * np.exp(-t * 24)
    sig = sig.astype(np.float32)
    sig /= np.max(np.abs(sig)) + 1e-6
    return sig


def make_riser(dur: float = 0.80) -> np.ndarray:
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    p = t / dur
    phase = 2 * np.pi * np.cumsum(110 + 400 * (p ** 2.2)) / SR
    tone = np.sin(phase) * (p ** 2.0) * 0.55
    rng = np.random.default_rng(777)
    whoosh = np.convolve(rng.normal(0, 1, n), np.ones(11) / 11.0, mode="same") * (p ** 2.6) * 0.45
    env = np.ones(n, dtype=np.float32)
    fade_n = int(0.015 * SR)
    env[-fade_n:] = np.linspace(1, 0, fade_n)
    sig = (tone + whoosh) * env
    sig /= np.max(np.abs(sig)) + 1e-6
    return sig.astype(np.float32)


def make_hero_boom(is_promo: bool = False) -> np.ndarray:
    dur = 0.72
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    freq = 36 + 56 * np.exp(-t * 14)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    sub = np.sin(phase) * np.exp(-t * 4.8)
    rng = np.random.default_rng(909 if is_promo else 808)
    hit = np.convolve(rng.normal(0, 1, n), np.ones(5) / 5.0, mode="same") * np.exp(-t * 75)
    shimmer = 0.22 * np.sin(2 * np.pi * (523.25 if not is_promo else 440.0) * t) * np.exp(-t * 9.0)
    sig = (0.85 * sub + 0.48 * hit + shimmer).astype(np.float32)
    sig /= np.max(np.abs(sig)) + 1e-6
    return sig


def mix_mono_at(stereo: np.ndarray, mono: np.ndarray, t_sec: float, gain: float, pan: float = 0.0):
    i0 = int(round(t_sec * SR))
    if i0 < 0 or i0 >= len(stereo):
        return
    i1 = min(len(stereo), i0 + len(mono))
    seg = mono[: i1 - i0] * gain
    lg = np.sqrt(0.5 * (1 - pan))
    rg = np.sqrt(0.5 * (1 + pan))
    stereo[i0:i1, 0] += seg * lg
    stereo[i0:i1, 1] += seg * rg


def apply_duck_pocket(music: np.ndarray, start_s: float, end_s: float, duck_gain: float = 0.24):
    n = len(music)
    i0 = max(0, int(round((start_s - 0.08) * SR)))
    i1 = max(0, int(round(start_s * SR)))
    i2 = min(n, int(round(end_s * SR)))
    i3 = min(n, int(round((end_s + 0.04) * SR)))
    if i1 > i0:
        music[i0:i1] *= np.linspace(1.0, duck_gain, i1 - i0, dtype=np.float32)[:, None]
    if i2 > i1:
        music[i1:i2] *= duck_gain
    if i3 > i2:
        music[i2:i3] *= np.linspace(duck_gain, 1.0, i3 - i2, dtype=np.float32)[:, None]


def main():
    tl = json.load(open(TL_PATH))
    dur = float(tl["meta"]["duration"])
    music_info = tl["meta"]["music"]
    mp3_path = os.path.join(ROOT, music_info["file"])

    music = load_music_window(mp3_path, music_info["windowStartSec"], dur)
    music = music / (np.max(np.abs(music)) + 1e-6) * 0.72

    fin = int(0.35 * SR)
    fout = int(1.40 * SR)
    music[:fin] *= np.linspace(0.0, 1.0, fin, dtype=np.float32)[:, None]
    music[-fout:] *= np.linspace(1.0, 0.0, fout, dtype=np.float32)[:, None]

    cues = tl["cues"]
    apply_duck_pocket(music, cues["boardIn"] - 0.22, cues["boardIn"] - 0.01, duck_gain=0.35)
    for item in tl["schedule"]:
        if item["tier"] == "turning_3d_hand":
            apply_duck_pocket(music, item["tLand"] - 0.26, item["tLand"] - 0.01, duck_gain=0.22)

    sfx = np.zeros_like(music)
    hero_boom = make_hero_boom(is_promo=False)
    promo_boom = make_hero_boom(is_promo=True)
    check_sting = make_check_sting()

    # Intro drop & Opening-End 3D Wave Shimmer
    mix_mono_at(sfx, make_riser(0.65), cues["boardIn"] - 0.65, gain=0.24)
    mix_mono_at(sfx, hero_boom, cues["boardIn"], gain=0.45)
    mix_mono_at(sfx, make_wave_shimmer(0.95), cues["openingEndStart"], gain=0.22)

    states = tl["states"]
    for item in tl["schedule"]:
        ply = item["ply"]
        st = states[ply]
        t_land = item["tLand"]
        file_idx = (ord(st["to"][0]) - 97) if st["to"] else 3.5
        pan = float((file_idx - 3.5) / 14.0)

        if item["tier"] == "turning_3d_hand":
            riser_d = max(0.55, t_land - item["handStart"] - 0.04)
            mix_mono_at(sfx, make_riser(riser_d), item["handStart"] + 0.02, gain=0.27, pan=0.0)
            mix_mono_at(sfx, promo_boom if st["promotion"] else hero_boom, t_land, gain=0.58, pan=pan)
            mix_mono_at(sfx, make_wood_tap(ply, heavier=True), t_land, gain=0.14, pan=pan)
        elif item["tier"] == "pressure_shift":
            mix_mono_at(sfx, hero_boom, t_land, gain=0.26, pan=pan)
            mix_mono_at(sfx, make_wood_tap(ply, heavier=True), t_land, gain=0.12, pan=pan)
        elif st["inCheck"]:
            mix_mono_at(sfx, make_wood_tap(ply, heavier=bool(st["captured"])), t_land, gain=0.09, pan=pan)
            mix_mono_at(sfx, check_sting, t_land, gain=0.15, pan=pan)
        elif st["captured"]:
            mix_mono_at(sfx, make_wood_tap(ply, heavier=True), t_land, gain=0.11, pan=pan)
        else:
            # Ultra-subtle warm wood tap — never loud!
            g = 0.065 if ply <= 84 else 0.085
            mix_mono_at(sfx, make_wood_tap(ply, heavier=False), t_land, gain=g, pan=pan)

    mix_mono_at(sfx, hero_boom, cues["trophyCut"], gain=0.34, pan=0.0)

    mixed = music + sfx
    mixed = np.tanh(mixed * 0.92) / np.tanh(0.92)
    sf.write(RAW_WAV, mixed.astype(np.float32), SR, subtype="FLOAT")

    subprocess.run(
        [
            "ffmpeg", "-y", "-v", "error",
            "-i", RAW_WAV,
            "-af", "loudnorm=I=-14.0:TP=-1.5:LRA=7.0,alimiter=limit=0.84:attack=3:release=50",
            "-ar", str(SR), "-ac", "2", "-c:a", "pcm_s16le",
            OUT_WAV,
        ],
        check=True,
    )
    os.remove(RAW_WAV)
    print(f"Mastered V6 audio -> {OUT_WAV} ({dur:.2f}s @ 48kHz, -14 LUFS, TP <= -1.5 dBTP)")


if __name__ == "__main__":
    main()
