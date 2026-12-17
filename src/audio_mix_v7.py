#!/usr/bin/env python3
"""
audio_mix_v7.py — Master audio for V7 Combo B 2D Viral Prestige Edition.
- Scott Buckley "Ignis" (CC BY 4.0, 320kbps) viral climax window (110.829s -> 158.829s).
- Crisp subtle studio wood taps for routine moves (-19 dB under music, never harsh!).
- Sharp percussive transient hits locked right onto every hard visual cut (1.556s, 3.437s,
  6.350s Opening Wave, 15.859s 43.Qb5!, 24.474s 50.Nxe6!, 29.850s 54...d1=Q, 32.734s 56.Qxd1!,
  41.773s Outro Handshake, 44.652s Closing Trophy) for pro-grade audio-cut sync!
- Mastered to -14.0 LUFS, true peak <= -1.5 dBTP (zero clipping).
"""
import json
import os
import subprocess
import numpy as np
import soundfile as sf

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TL_PATH = os.path.join(ROOT, "out/v7_timeline.json")
RAW_WAV = os.path.join(ROOT, "out/v7_audio_raw.wav")
OUT_WAV = os.path.join(ROOT, "out/v7_audio_master.wav")
SR = 48000


def load_music_window(mp3_path: str, start_sec: float, dur_sec: float) -> np.ndarray:
    tmp_wav = os.path.join(ROOT, "out/_ignis_v7.wav")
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
    dur = 0.052 if not heavier else 0.090
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    f0 = (165 if heavier else 260) + rng.uniform(-18, 22)
    body = np.sin(2 * np.pi * f0 * t) * np.exp(-t * (44 if heavier else 72))
    overtone = 0.28 * np.sin(2 * np.pi * (f0 * 2.1) * t) * np.exp(-t * 120)
    noise = np.convolve(rng.normal(0, 1, n) * np.exp(-t * 170), np.ones(7) / 7.0, mode="same")
    sig = (0.76 * body + 0.22 * overtone + 0.18 * noise).astype(np.float32)
    sig /= np.max(np.abs(sig)) + 1e-6
    return sig


def make_whoosh_cut(dur: float = 0.22) -> np.ndarray:
    """Clean editorial whip-cut accent peaking right at the cut frame."""
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    rng = np.random.default_rng(321)
    wn = np.convolve(rng.normal(0, 1, n), np.ones(9) / 9.0, mode="same")
    env = np.exp(-t * 18)
    punch = np.sin(2 * np.pi * (68 + 60 * np.exp(-t * 25)) * t) * np.exp(-t * 14)
    sig = (0.68 * punch + 0.45 * wn * env).astype(np.float32)
    sig /= np.max(np.abs(sig)) + 1e-6
    return sig


def make_wave_shimmer(dur: float = 0.92) -> np.ndarray:
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    env = np.sin(np.pi * t / dur) ** 1.35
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
    dur = 0.16
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    sig = (0.55 * np.sin(2 * np.pi * 660 * t) + 0.35 * np.sin(2 * np.pi * 990 * t)) * np.exp(-t * 24)
    sig = sig.astype(np.float32)
    sig /= np.max(np.abs(sig)) + 1e-6
    return sig


def make_riser(dur: float = 0.78) -> np.ndarray:
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    p = t / dur
    phase = 2 * np.pi * np.cumsum(110 + 420 * (p ** 2.2)) / SR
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
    dur = 0.70
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    freq = 36 + 60 * np.exp(-t * 15)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    sub = np.sin(phase) * np.exp(-t * 4.8)
    rng = np.random.default_rng(909 if is_promo else 808)
    hit = np.convolve(rng.normal(0, 1, n), np.ones(5) / 5.0, mode="same") * np.exp(-t * 80)
    shimmer = 0.22 * np.sin(2 * np.pi * (523.25 if not is_promo else 440.0) * t) * np.exp(-t * 9.5)
    sig = (0.85 * sub + 0.52 * hit + shimmer).astype(np.float32)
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


def apply_duck_pocket(music: np.ndarray, start_s: float, end_s: float, duck_gain: float = 0.22):
    n = len(music)
    i0 = max(0, int(round((start_s - 0.08) * SR)))
    i1 = max(0, int(round(start_s * SR)))
    i2 = min(n, int(round(end_s * SR)))
    i3 = min(n, int(round((end_s + 0.03) * SR)))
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
    music = music / (np.max(np.abs(music)) + 1e-6) * 0.70

    fin = int(0.28 * SR)
    fout = int(1.35 * SR)
    music[:fin] *= np.linspace(0.0, 1.0, fin, dtype=np.float32)[:, None]
    music[-fout:] *= np.linspace(1.0, 0.0, fout, dtype=np.float32)[:, None]

    cues = tl["cues"]
    # Intentional negative-space duck pockets right before major drops & hard cuts!
    apply_duck_pocket(music, cues["introSplitCut"] - 0.16, cues["introSplitCut"] - 0.01, duck_gain=0.38)
    apply_duck_pocket(music, cues["boardIn"] - 0.24, cues["boardIn"] - 0.01, duck_gain=0.28)
    apply_duck_pocket(music, cues["outroStart"] - 0.20, cues["outroStart"] - 0.01, duck_gain=0.32)
    apply_duck_pocket(music, cues["trophyCut"] - 0.18, cues["trophyCut"] - 0.01, duck_gain=0.34)

    for item in tl["schedule"]:
        if item["tier"] in ("turning_2d_cutaway", "turning_2d_promo"):
            apply_duck_pocket(music, item["tLand"] - 0.26, item["tLand"] - 0.01, duck_gain=0.20)
        elif item["tier"] == "turning_2d_zoom":
            apply_duck_pocket(music, item["tLand"] - 0.20, item["tLand"] - 0.01, duck_gain=0.30)

    sfx = np.zeros_like(music)
    hero_boom = make_hero_boom(is_promo=False)
    promo_boom = make_hero_boom(is_promo=True)
    whoosh_cut = make_whoosh_cut()
    check_sting = make_check_sting()

    # Exact beat-locked scene-cut impacts!
    mix_mono_at(sfx, whoosh_cut, cues["introSplitCut"], gain=0.42)
    mix_mono_at(sfx, make_riser(0.65), cues["boardIn"] - 0.65, gain=0.25)
    mix_mono_at(sfx, hero_boom, cues["boardIn"], gain=0.52)
    mix_mono_at(sfx, make_wave_shimmer(0.92), cues["openingEndStart"], gain=0.24)
    mix_mono_at(sfx, whoosh_cut, cues["openingEndStart"], gain=0.28)

    states = tl["states"]
    for item in tl["schedule"]:
        ply = item["ply"]
        st = states[ply]
        t_land = item["tLand"]
        file_idx = (ord(st["to"][0]) - 97) if st["to"] else 3.5
        pan = float((file_idx - 3.5) / 14.0)

        if item["tier"] == "turning_2d_cutaway":
            mix_mono_at(sfx, whoosh_cut, item["cutawayStart"], gain=0.34)
            mix_mono_at(sfx, make_riser(0.80), item["cutawayStart"] + 0.04, gain=0.28)
            mix_mono_at(sfx, hero_boom, t_land, gain=0.60, pan=pan)
            mix_mono_at(sfx, make_wood_tap(ply, heavier=True), t_land, gain=0.14, pan=pan)
        elif item["tier"] == "turning_2d_promo":
            mix_mono_at(sfx, make_riser(0.55), t_land - 0.55, gain=0.26)
            mix_mono_at(sfx, promo_boom, t_land, gain=0.58, pan=pan)
            mix_mono_at(sfx, make_wood_tap(ply, heavier=True), t_land, gain=0.14, pan=pan)
        elif item["tier"] == "turning_2d_zoom":
            mix_mono_at(sfx, hero_boom, t_land, gain=0.46, pan=pan)
            mix_mono_at(sfx, make_wood_tap(ply, heavier=True), t_land, gain=0.13, pan=pan)
        elif item["tier"] == "pressure_shift":
            mix_mono_at(sfx, whoosh_cut, t_land, gain=0.28, pan=pan)
            mix_mono_at(sfx, make_wood_tap(ply, heavier=True), t_land, gain=0.12, pan=pan)
        elif st["inCheck"]:
            mix_mono_at(sfx, make_wood_tap(ply, heavier=bool(st["captured"])), t_land, gain=0.09, pan=pan)
            mix_mono_at(sfx, check_sting, t_land, gain=0.15, pan=pan)
        elif st["captured"]:
            mix_mono_at(sfx, make_wood_tap(ply, heavier=True), t_land, gain=0.11, pan=pan)
        else:
            # Ultra-subtle warm studio wood tap — never loud!
            g = 0.062 if ply <= 84 else 0.082
            mix_mono_at(sfx, make_wood_tap(ply, heavier=False), t_land, gain=g, pan=pan)

    # Outro Handshake & Closing Trophy crisp cut accents
    mix_mono_at(sfx, hero_boom, cues["outroStart"], gain=0.48)
    mix_mono_at(sfx, hero_boom, cues["trophyCut"], gain=0.44)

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
    print(f"Mastered V7 audio -> {OUT_WAV} ({dur:.2f}s @ 48kHz, -14 LUFS, TP <= -1.5 dBTP)")


if __name__ == "__main__":
    main()
