#!/usr/bin/env python3
"""
audio_mix_v8.py — Master audio for V8 (52.0s SF19 D24 Viral Prestige Edition).
- Scott Buckley "Ignis" (CC BY 4.0, 320kbps) 52s viral climax window.
- Accelerating mechanical tournament chess-clock ticks during Move 50's 1.85s cutaway!
- Crisp punchy edit transients locked onto every visual cut for pro cut-sync score.
- Morph harmonic shimmer + Hero sub booms for 54... d1=Q and 56. Qxd1! Queen Shatter.
- Warm ultra-subtle wood taps (-20 dB under music) on routine moves.
- Mastered safely around -14 LUFS and <= -1.5 dBTP true peak after AAC encoding.
"""
import json
import os
import subprocess
import numpy as np
import soundfile as sf

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TL_PATH = os.path.join(ROOT, "out/v9_timeline.json")
RAW_WAV = os.path.join(ROOT, "out/v9_audio_raw.wav")
OUT_WAV = os.path.join(ROOT, "out/v9_audio_master.wav")
SR = 48000


def load_music_window(mp3_path: str, start_sec: float, dur_sec: float) -> np.ndarray:
    tmp_wav = os.path.join(ROOT, "out/_ignis_v9.wav")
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
    dur = 0.050 if not heavier else 0.088
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    f0 = (160 if heavier else 255) + rng.uniform(-16, 20)
    body = np.sin(2 * np.pi * f0 * t) * np.exp(-t * (45 if heavier else 74))
    overtone = 0.26 * np.sin(2 * np.pi * (f0 * 2.1) * t) * np.exp(-t * 125)
    noise = np.convolve(rng.normal(0, 1, n) * np.exp(-t * 175), np.ones(7) / 7.0, mode="same")
    sig = (0.76 * body + 0.22 * overtone + 0.16 * noise).astype(np.float32)
    sig /= np.max(np.abs(sig)) + 1e-6
    return sig


def make_clock_tick(bright: bool = False) -> np.ndarray:
    """Crisp mechanical chess-clock click for time-trouble countdown tension."""
    dur = 0.032
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    rng = np.random.default_rng(404 if bright else 403)
    f1 = 1950.0 if bright else 1420.0
    f2 = 3400.0 if bright else 2600.0
    click = (
        0.55 * np.sin(2 * np.pi * f1 * t) * np.exp(-t * 240)
        + 0.35 * np.sin(2 * np.pi * f2 * t) * np.exp(-t * 340)
        + 0.40 * np.convolve(rng.normal(0, 1, n), np.ones(3) / 3.0, mode="same") * np.exp(-t * 290)
    )
    sig = click.astype(np.float32)
    sig /= np.max(np.abs(sig)) + 1e-6
    return sig


def make_cut_transient(dur: float = 0.16) -> np.ndarray:
    """Tight editorial punch + snap right on the visual scene cut."""
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    rng = np.random.default_rng(512)
    wn = np.convolve(rng.normal(0, 1, n), np.ones(5) / 5.0, mode="same") * np.exp(-t * 32)
    low = np.sin(2 * np.pi * (82 + 75 * np.exp(-t * 38)) * t) * np.exp(-t * 22)
    snap = np.sin(2 * np.pi * 2100 * t) * np.exp(-t * 140)
    sig = (0.72 * low + 0.46 * wn + 0.25 * snap).astype(np.float32)
    sig /= np.max(np.abs(sig)) + 1e-6
    return sig


def make_wave_shimmer(dur: float = 0.90) -> np.ndarray:
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    env = np.sin(np.pi * t / dur) ** 1.35
    sig = (
        0.34 * np.sin(2 * np.pi * 293.66 * t)
        + 0.30 * np.sin(2 * np.pi * 440.0 * t)
        + 0.22 * np.sin(2 * np.pi * 698.46 * t)
        + 0.14 * np.sin(2 * np.pi * 880.0 * t)
    ) * env
    sig = sig.astype(np.float32)
    sig /= np.max(np.abs(sig)) + 1e-6
    return sig


def make_morph_swell(dur: float = 0.42) -> np.ndarray:
    """Ascending harmonic crystal swell during Pawn -> Queen transformation."""
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    p = t / dur
    freq = 280.0 + 600.0 * (p ** 1.7)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    tone = (0.55 * np.sin(phase) + 0.30 * np.sin(phase * 1.5)) * (p ** 1.2)
    env = np.ones(n, dtype=np.float32)
    fade_n = int(0.025 * SR)
    env[-fade_n:] = np.linspace(1, 0, fade_n)
    sig = (tone * env).astype(np.float32)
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


def make_riser(dur: float = 0.85) -> np.ndarray:
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    p = t / dur
    phase = 2 * np.pi * np.cumsum(110 + 440 * (p ** 2.2)) / SR
    tone = np.sin(phase) * (p ** 2.0) * 0.55
    rng = np.random.default_rng(777)
    whoosh = np.convolve(rng.normal(0, 1, n), np.ones(11) / 11.0, mode="same") * (p ** 2.5) * 0.45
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
    freq = 36 + 62 * np.exp(-t * 15)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    sub = np.sin(phase) * np.exp(-t * 4.8)
    rng = np.random.default_rng(909 if is_promo else 808)
    hit = np.convolve(rng.normal(0, 1, n), np.ones(5) / 5.0, mode="same") * np.exp(-t * 80)
    shimmer = 0.24 * np.sin(2 * np.pi * (523.25 if not is_promo else 440.0) * t) * np.exp(-t * 9.5)
    sig = (0.85 * sub + 0.54 * hit + shimmer).astype(np.float32)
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


def apply_duck_pocket(music: np.ndarray, start_s: float, end_s: float, duck_gain: float = 0.25):
    n = len(music)
    i0 = max(0, int(round((start_s - 0.07) * SR)))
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
    music = music / (np.max(np.abs(music)) + 1e-6) * 0.68

    fin = int(0.24 * SR)
    fout = int(1.25 * SR)
    music[:fin] *= np.linspace(0.0, 1.0, fin, dtype=np.float32)[:, None]
    music[-fout:] *= np.linspace(1.0, 0.0, fout, dtype=np.float32)[:, None]

    cues = tl["cues"]
    apply_duck_pocket(music, cues["introSplitCut"] - 0.14, cues["introSplitCut"] - 0.01, duck_gain=0.38)
    apply_duck_pocket(music, cues["boardIn"] - 0.24, cues["boardIn"] - 0.01, duck_gain=0.26)
    apply_duck_pocket(music, cues["outroStart"] - 0.18, cues["outroStart"] - 0.01, duck_gain=0.32)
    apply_duck_pocket(music, cues["flagCut"] - 0.16, cues["flagCut"] - 0.01, duck_gain=0.34)
    apply_duck_pocket(music, cues["trophyCut"] - 0.16, cues["trophyCut"] - 0.01, duck_gain=0.34)

    for item in tl["schedule"]:
        if item["tier"] == "turning_2d_cutaway":
            # Gently duck cutaway slightly so clock-tick + riser read cleanly, then drop pocket before landing!
            if item.get("hasClockSpin"):
                apply_duck_pocket(music, item["cutawayStart"] + 0.06, item["cutawayEnd"] - 0.03, duck_gain=0.46)
            apply_duck_pocket(music, item["cutawayStart"] - 0.12, item["cutawayStart"] - 0.01, duck_gain=0.36)
            apply_duck_pocket(music, item["tLand"] - 0.20, item["tLand"] - 0.01, duck_gain=0.20)
        elif item["tier"] == "turning_2d_promo":
            apply_duck_pocket(music, item["tLand"] - 0.16, item["tLand"] + 0.12, duck_gain=0.22)
        elif item["tier"] in ("turning_2d_zoom", "turning_2d_miss"):
            apply_duck_pocket(music, item["tLand"] - 0.18, item["tLand"] - 0.01, duck_gain=0.30)

    sfx = np.zeros_like(music)
    hero_boom = make_hero_boom(is_promo=False)
    promo_boom = make_hero_boom(is_promo=True)
    cut_hit = make_cut_transient()
    check_sting = make_check_sting()
    tick_lo = make_clock_tick(bright=False)
    tick_hi = make_clock_tick(bright=True)
    morph_swell = make_morph_swell(0.42)

    # Exact cut-locked impacts across Intro & Phase II
    mix_mono_at(sfx, cut_hit, cues["introSplitCut"], gain=0.46)
    mix_mono_at(sfx, make_riser(0.65), cues["boardIn"] - 0.65, gain=0.26)
    mix_mono_at(sfx, hero_boom, cues["boardIn"], gain=0.52)
    mix_mono_at(sfx, make_wave_shimmer(0.90), cues["openingEndStart"], gain=0.24)
    mix_mono_at(sfx, cut_hit, cues["openingEndStart"], gain=0.28)
    mix_mono_at(sfx, cut_hit, cues["statFlash"], gain=0.24)

    states = tl["states"]
    for item in tl["schedule"]:
        ply = item["ply"]
        st = states[ply]
        t_start = item["tStart"]
        t_land = item["tLand"]
        file_idx = (ord(st["to"][0]) - 97) if st["to"] else 3.5
        pan = float((file_idx - 3.5) / 14.0)

        if item["tier"] == "turning_2d_cutaway":
            # Sharp cut into cutaway + sharp cut back to board + massive piece-landing boom!
            mix_mono_at(sfx, cut_hit, item["cutawayStart"], gain=0.44)
            if item.get("hasClockSpin"):
                # Accelerating clock ticks over the 1.85s cutaway!
                cur_t = item["cutawayStart"] + 0.08
                end_t = item["cutawayEnd"] - 0.08
                tick_idx = 0
                while cur_t < end_t:
                    prog = (cur_t - item["cutawayStart"]) / max(0.1, end_t - item["cutawayStart"])
                    is_hi = (tick_idx % 2 == 1) or prog > 0.72
                    gain = 0.22 + 0.22 * prog
                    mix_mono_at(sfx, tick_hi if is_hi else tick_lo, cur_t, gain=gain, pan=0.06 * ((-1) ** tick_idx))
                    step = 0.21 * (1.0 - 0.65 * (prog ** 1.25))
                    cur_t += max(0.068, step)
                    tick_idx += 1
            riser_len = max(0.55, (item["cutawayEnd"] - item["cutawayStart"]) * 0.62)
            mix_mono_at(sfx, make_riser(riser_len), item["cutawayEnd"] - riser_len, gain=0.30)
            mix_mono_at(sfx, cut_hit, item["cutawayEnd"], gain=0.44)
            mix_mono_at(sfx, hero_boom, t_land, gain=0.60, pan=pan)
            mix_mono_at(sfx, make_wood_tap(ply, heavier=True), t_land, gain=0.13, pan=pan)

        elif item["tier"] == "turning_2d_promo":
            # Riser into pawn arrival + morph swell + huge Queen-crown impact at t_land + 0.16s!
            mix_mono_at(sfx, make_riser(0.55), t_start - 0.15, gain=0.26)
            mix_mono_at(sfx, make_wood_tap(ply, heavier=True), t_land, gain=0.12, pan=pan)
            mix_mono_at(sfx, morph_swell, t_land, gain=0.32, pan=pan)
            mix_mono_at(sfx, promo_boom, t_land + 0.16, gain=0.60, pan=pan)

        elif item["tier"] == "turning_2d_zoom":
            mix_mono_at(sfx, hero_boom, t_land, gain=0.48, pan=pan)
            mix_mono_at(sfx, make_wood_tap(ply, heavier=True), t_land, gain=0.12, pan=pan)

        elif item["tier"] == "turning_2d_miss":
            mix_mono_at(sfx, check_sting, t_land, gain=0.26, pan=pan)
            mix_mono_at(sfx, cut_hit, t_land, gain=0.32, pan=pan)

        elif item["tier"] == "pressure_shift":
            mix_mono_at(sfx, cut_hit, t_land, gain=0.30, pan=pan)
            mix_mono_at(sfx, make_wood_tap(ply, heavier=True), t_land, gain=0.12, pan=pan)

        elif st["inCheck"]:
            mix_mono_at(sfx, make_wood_tap(ply, heavier=bool(st["captured"])), t_land, gain=0.085, pan=pan)
            mix_mono_at(sfx, check_sting, t_land, gain=0.15, pan=pan)
        elif st["captured"]:
            mix_mono_at(sfx, make_wood_tap(ply, heavier=True), t_land, gain=0.10, pan=pan)
        else:
            g = 0.058 if ply <= 84 else 0.075
            mix_mono_at(sfx, make_wood_tap(ply, heavier=False), t_land, gain=g, pan=pan)

    # Outro 3-Beat Coronation Cut Hits!
    mix_mono_at(sfx, cut_hit, cues["outroStart"], gain=0.46)
    mix_mono_at(sfx, hero_boom, cues["outroStart"], gain=0.44)
    mix_mono_at(sfx, cut_hit, cues["flagCut"], gain=0.44)
    mix_mono_at(sfx, hero_boom, cues["trophyCut"], gain=0.46)
    mix_mono_at(sfx, cut_hit, cues["trophyCut"], gain=0.40)

    mixed = music + sfx
    mixed = np.tanh(mixed * 0.90) / np.tanh(0.90)
    sf.write(RAW_WAV, mixed.astype(np.float32), SR, subtype="FLOAT")

    subprocess.run(
        [
            "ffmpeg", "-y", "-v", "error",
            "-i", RAW_WAV,
            "-af", "loudnorm=I=-14.5:TP=-2.0:LRA=7.0,alimiter=limit=0.81:attack=3:release=50",
            "-ar", str(SR), "-ac", "2", "-c:a", "pcm_s16le",
            OUT_WAV,
        ],
        check=True,
    )
    os.remove(RAW_WAV)
    print(f"Mastered V8 audio -> {OUT_WAV} ({dur:.2f}s @ 48kHz, target -14 LUFS / <= -1.5 dBTP)")


if __name__ == "__main__":
    main()
