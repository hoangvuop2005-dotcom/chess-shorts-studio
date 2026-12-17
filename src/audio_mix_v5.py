#!/usr/bin/env python3
"""
audio_mix_v5.py — Cinema-grade audio mixer for Chess Shorts V5.
- Slices Scott Buckley's "Ignis" (CC BY 4.0) to its algorithmic viral window (110.829s -> 158.829s).
- Applies subtle, warm, studio-damped wood clicks for routine moves (-18 dB under bed, never overpowering!).
- Applies Riser -> 0.26s Intentional Music Duck Pocket (-12 dB) -> Sub-Bass Cinema Drop ONLY on the 3 Hero 3D Cutaways & Intro Drop.
- Masters final 48kHz stereo WAV to -14.0 LUFS, true peak <= -1.5 dBTP (zero clipping).
"""
import json
import os
import subprocess
import numpy as np
import soundfile as sf

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TL_PATH = os.path.join(ROOT, "out/v5_timeline.json")
RAW_WAV = os.path.join(ROOT, "out/v5_audio_raw.wav")
OUT_WAV = os.path.join(ROOT, "out/v5_audio_master.wav")
SR = 48000


def load_music_window(mp3_path: str, start_sec: float, dur_sec: float) -> np.ndarray:
    tmp_wav = os.path.join(ROOT, "out/_ignis_win.wav")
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
    data, sr = sf.read(tmp_wav, dtype="float32")
    os.remove(tmp_wav)
    target_n = int(round(dur_sec * SR))
    if len(data) < target_n:
        pad = np.zeros((target_n - len(data), 2), dtype=np.float32)
        data = np.vstack([data, pad])
    else:
        data = data[:target_n]
    return data


def make_wood_tap(seed: int, heavier: bool = False) -> np.ndarray:
    """Warm, short, studio-damped wooden chess tap (NO harsh high-pitched click!)."""
    rng = np.random.default_rng(seed)
    dur = 0.055 if not heavier else 0.095
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    # Warm low-mid wood body resonance (210-340 Hz) + soft damped transient
    f0 = (165 if heavier else 260) + rng.uniform(-20, 25)
    body = np.sin(2 * np.pi * f0 * t) * np.exp(-t * (42 if heavier else 68))
    overtone = 0.35 * np.sin(2 * np.pi * (f0 * 2.15) * t) * np.exp(-t * 110)
    # Soft filtered knock impulse
    noise = rng.normal(0, 1, n) * np.exp(-t * 160)
    # Simple 5-tap moving average lowpass to remove harsh hiss
    kernel = np.ones(7) / 7.0
    noise = np.convolve(noise, kernel, mode="same")
    sig = (0.72 * body + 0.25 * overtone + 0.22 * noise).astype(np.float32)
    sig /= np.max(np.abs(sig)) + 1e-6
    return sig


def make_check_sting() -> np.ndarray:
    """Short, tight electric-metallic tension ping for checks."""
    dur = 0.18
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    sig = (
        0.55 * np.sin(2 * np.pi * 660 * t)
        + 0.35 * np.sin(2 * np.pi * 990 * t)
        + 0.20 * np.sin(2 * np.pi * 1320 * t)
    ) * np.exp(-t * 22)
    sig = sig.astype(np.float32)
    sig /= np.max(np.abs(sig)) + 1e-6
    return sig


def make_riser(dur: float = 0.80) -> np.ndarray:
    """Smooth tension riser leading into the 0.26s silence pocket + drop."""
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    p = t / dur
    # Pitch sweeps smoothly from 110Hz -> 520Hz
    phase = 2 * np.pi * np.cumsum(110 + 410 * (p ** 2.2)) / SR
    tone = np.sin(phase) * (p ** 2.0) * 0.55
    rng = np.random.default_rng(777)
    whoosh = rng.normal(0, 1, n)
    # Soften whoosh
    whoosh = np.convolve(whoosh, np.ones(11) / 11.0, mode="same") * (p ** 2.6) * 0.45
    # Crisp 15ms tail fade so riser cuts cleanly right into impact
    env = np.ones(n, dtype=np.float32)
    fade_n = int(0.015 * SR)
    env[-fade_n:] = np.linspace(1, 0, fade_n)
    sig = (tone + whoosh) * env
    sig /= np.max(np.abs(sig)) + 1e-6
    return sig.astype(np.float32)


def make_hero_boom(is_promo: bool = False) -> np.ndarray:
    """Cinema sub-bass drop + crisp punch impact on Hero landing frames."""
    dur = 0.72
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    # Sub drop 88Hz -> 36Hz
    freq = 36 + 56 * np.exp(-t * 14)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    sub = np.sin(phase) * np.exp(-t * 4.8)
    # Crisp punch attack (first 25ms)
    rng = np.random.default_rng(909 if is_promo else 808)
    hit = np.convolve(rng.normal(0, 1, n), np.ones(5) / 5.0, mode="same") * np.exp(-t * 75)
    # Optional bright shimmer tail for promotion/great move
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
    """Smoothly duck music bed for intentional negative-space tension right before Hero slam."""
    n = len(music)
    i0 = max(0, int(round((start_s - 0.08) * SR)))
    i1 = max(0, int(round(start_s * SR)))
    i2 = min(n, int(round(end_s * SR)))
    i3 = min(n, int(round((end_s + 0.04) * SR)))
    if i1 > i0:
        ramp_dn = np.linspace(1.0, duck_gain, i1 - i0, dtype=np.float32)[:, None]
        music[i0:i1] *= ramp_dn
    if i2 > i1:
        music[i1:i2] *= duck_gain
    if i3 > i2:
        ramp_up = np.linspace(duck_gain, 1.0, i3 - i2, dtype=np.float32)[:, None]
        music[i2:i3] *= ramp_up


def main():
    tl = json.load(open(TL_PATH))
    dur = float(tl["meta"]["duration"])
    music_info = tl["meta"]["music"]
    mp3_path = os.path.join(ROOT, music_info["file"])

    # 1. Load Scott Buckley - Ignis peak viral window (48.0s)
    music = load_music_window(mp3_path, music_info["windowStartSec"], dur)
    # Normalize music bed comfortably so SFX hierarchy sits cleanly
    peak = np.max(np.abs(music)) + 1e-6
    music = music / peak * 0.72

    # Smooth intro fade-in (0.35s) and outro fade-out (1.4s)
    fin = int(0.35 * SR)
    fout = int(1.40 * SR)
    music[:fin] *= np.linspace(0.0, 1.0, fin, dtype=np.float32)[:, None]
    music[-fout:] *= np.linspace(1.0, 0.0, fout, dtype=np.float32)[:, None]

    # 2. Apply Intentional Silence / Duck Pockets right before the 3 Hero 3D slams + Intro Drop!
    cues = tl["cues"]
    apply_duck_pocket(music, cues["boardIn"] - 0.22, cues["boardIn"] - 0.01, duck_gain=0.35)
    for item in tl["schedule"]:
        if item["tier"] == "hero_3d":
            # 0.26s intentional negative space immediately before tLand!
            apply_duck_pocket(music, item["tLand"] - 0.26, item["tLand"] - 0.01, duck_gain=0.22)

    sfx = np.zeros_like(music)

    # 3. Intro Drop Impact on boardIn
    riser_short = make_riser(0.65)
    hero_boom = make_hero_boom(is_promo=False)
    promo_boom = make_hero_boom(is_promo=True)
    check_sting = make_check_sting()

    mix_mono_at(sfx, riser_short, cues["boardIn"] - 0.65, gain=0.24)
    mix_mono_at(sfx, hero_boom, cues["boardIn"], gain=0.46)

    # 4. Schedule subtle piece SFX + Hero 3D Riser/Drop Impacts
    states = tl["states"]
    for item in tl["schedule"]:
        ply = item["ply"]
        st = states[ply]
        t_land = item["tLand"]
        # Gentle stereo pan based on file (a=-0.25 .. h=+0.25)
        file_idx = (ord(st["to"][0]) - 97) if st["to"] else 3.5
        pan = float((file_idx - 3.5) / 14.0)

        if item["tier"] == "hero_3d":
            # Hero Cutaway: Riser during cutaway -> Sub-Bass Impact on exact board slam!
            mix_mono_at(sfx, make_riser(0.86), item["cutawayStart"] + 0.06, gain=0.28, pan=0.0)
            mix_mono_at(sfx, promo_boom if st["promotion"] else hero_boom, t_land, gain=0.58, pan=pan)
            mix_mono_at(sfx, make_wood_tap(ply, heavier=True), t_land, gain=0.16, pan=pan)
        elif item["tier"] == "great_zoom":
            # 43. Qb5! — mid-level accent
            mix_mono_at(sfx, hero_boom, t_land, gain=0.36, pan=pan)
            mix_mono_at(sfx, make_wood_tap(ply, heavier=True), t_land, gain=0.14, pan=pan)
        elif st["inCheck"]:
            # Subtle wood tap + tight check sting
            mix_mono_at(sfx, make_wood_tap(ply, heavier=bool(st["captured"])), t_land, gain=0.11, pan=pan)
            mix_mono_at(sfx, check_sting, t_land, gain=0.16, pan=pan)
        elif st["captured"]:
            # Slightly fuller warm capture thud — still well below music!
            mix_mono_at(sfx, make_wood_tap(ply, heavier=True), t_land, gain=0.13, pan=pan)
        else:
            # Routine blitz move: ULTRA-SUBTLE crisp studio wood tap (-18 dB under music!)
            # Keep rapid blitz (plies 1..84) even gentler so it never clutters the orchestra!
            g = 0.075 if ply <= 84 else 0.10
            mix_mono_at(sfx, make_wood_tap(ply, heavier=False), t_land, gain=g, pan=pan)

    # Subtle celebratory shimmer swell on Trophy cut
    mix_mono_at(sfx, hero_boom, cues["trophyCut"], gain=0.34, pan=0.0)

    # Combine & write raw float WAV
    mixed = music + sfx
    # Soft tanh headroom safety before loudnorm
    mixed = np.tanh(mixed * 0.92) / np.tanh(0.92)
    sf.write(RAW_WAV, mixed.astype(np.float32), SR, subtype="FLOAT")

    # 5. Master to -14.0 LUFS with hard true-peak cap at -1.5 dBTP (zero clipping!)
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
    print(f"Mastered V5 audio -> {OUT_WAV} ({dur:.2f}s @ 48kHz, -14 LUFS, TP <= -1.5 dBTP)")


if __name__ == "__main__":
    main()
