#!/usr/bin/env python3
"""
audio_mix_v10.py — High-Contrast Master Audio for V10 (58.0s Story-Driven English Edition)
Fixes V9's flat 1.9 LU loudness & buried piece taps:
- Dynamic music envelope: controlled 0.54 cinematic bed during moves, 0.13 (-17.5 dB) muffled low-pass
  silence during the 3-2-1 WHITE TO MOVE Puzzle (27.20->30.70s), 0.20 during Gukesh's Time-Trouble
  cutaway (47.93->50.32s), and full 1.00 wideband drops on 50. Nxe6 & 56. Qxd1!
- Warm, tactile Staunton wood taps (2-layer thud + woody knock), capture crunches, check stings,
  deep heartbeat + countdown ticks on 3-2-1, shatter burst on 56. Qxd1.
- Target -14.0 LUFS, true peak <= -1.5 dBTP, healthy LRA >= 4.5 LU.
"""
import json
import os
import subprocess
import numpy as np
import soundfile as sf

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TL_PATH = os.path.join(ROOT, "out/v10_timeline.json")
RAW_WAV = os.path.join(ROOT, "out/v10_audio_raw.wav")
OUT_WAV = os.path.join(ROOT, "out/v10_audio_master.wav")
SR = 48000


def load_music_window(mp3_path: str, start_sec: float, dur_sec: float) -> np.ndarray:
    tmp_wav = os.path.join(ROOT, "out/_ignis_v10.wav")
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


def lowpass_muffle(stereo: np.ndarray, taps: int = 95) -> np.ndarray:
    """Warm underwater/tension low-pass via zero-phase Hann FIR convolution (~450 Hz cutoff @ 48kHz)."""
    win = np.hanning(taps).astype(np.float32)
    win /= np.sum(win)
    out = np.empty_like(stereo)
    out[:, 0] = np.convolve(stereo[:, 0], win, mode="same")
    out[:, 1] = np.convolve(stereo[:, 1], win, mode="same")
    return out


def make_wood_tap(seed: int, heavier: bool = False) -> np.ndarray:
    """Tactile tournament Staunton piece-on-woodboard sound (solid felt thud + crisp wood click)."""
    rng = np.random.default_rng(seed)
    dur = 0.068 if not heavier else 0.115
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    f0 = (138 if heavier else 218) + rng.uniform(-14, 18)
    thud = np.sin(2 * np.pi * f0 * t) * np.exp(-t * (38 if heavier else 62))
    clack = 0.34 * np.sin(2 * np.pi * (f0 * 2.45) * t) * np.exp(-t * 115)
    air = np.convolve(rng.normal(0, 1, n) * np.exp(-t * 155), np.ones(6) / 6.0, mode="same")
    sig = (0.72 * thud + 0.30 * clack + 0.22 * air).astype(np.float32)
    sig /= np.max(np.abs(sig)) + 1e-6
    return sig


def make_clock_tick(bright: bool = False) -> np.ndarray:
    dur = 0.036
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    rng = np.random.default_rng(404 if bright else 403)
    f1 = 1980.0 if bright else 1380.0
    f2 = 3450.0 if bright else 2550.0
    click = (
        0.55 * np.sin(2 * np.pi * f1 * t) * np.exp(-t * 230)
        + 0.35 * np.sin(2 * np.pi * f2 * t) * np.exp(-t * 320)
        + 0.42 * np.convolve(rng.normal(0, 1, n), np.ones(3) / 3.0, mode="same") * np.exp(-t * 280)
    )
    sig = click.astype(np.float32)
    sig /= np.max(np.abs(sig)) + 1e-6
    return sig


def make_heartbeat() -> np.ndarray:
    """Deep double-thump chest heartbeat for countdown puzzle suspense."""
    dur = 0.42
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    thump1 = np.sin(2 * np.pi * 48 * t) * np.exp(-t * 18)
    t2 = np.maximum(0, t - 0.14)
    thump2 = np.where(t >= 0.14, 0.72 * np.sin(2 * np.pi * 44 * t2) * np.exp(-t2 * 16), 0.0)
    sig = (thump1 + thump2).astype(np.float32)
    sig /= np.max(np.abs(sig)) + 1e-6
    return sig


def make_cut_transient(dur: float = 0.15) -> np.ndarray:
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    rng = np.random.default_rng(512)
    wn = np.convolve(rng.normal(0, 1, n), np.ones(5) / 5.0, mode="same") * np.exp(-t * 32)
    low = np.sin(2 * np.pi * (82 + 72 * np.exp(-t * 36)) * t) * np.exp(-t * 22)
    snap = np.sin(2 * np.pi * 2150 * t) * np.exp(-t * 140)
    sig = (0.72 * low + 0.45 * wn + 0.24 * snap).astype(np.float32)
    sig /= np.max(np.abs(sig)) + 1e-6
    return sig


def make_morph_swell(dur: float = 0.42) -> np.ndarray:
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    p = t / dur
    freq = 280.0 + 620.0 * (p ** 1.7)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    tone = (0.55 * np.sin(phase) + 0.30 * np.sin(phase * 1.5)) * (p ** 1.2)
    env = np.ones(n, dtype=np.float32)
    fade_n = int(0.025 * SR)
    env[-fade_n:] = np.linspace(1, 0, fade_n)
    sig = (tone * env).astype(np.float32)
    sig /= np.max(np.abs(sig)) + 1e-6
    return sig


def make_check_sting() -> np.ndarray:
    dur = 0.18
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    sig = (0.55 * np.sin(2 * np.pi * 680 * t) + 0.38 * np.sin(2 * np.pi * 1020 * t)) * np.exp(-t * 22)
    sig = sig.astype(np.float32)
    sig /= np.max(np.abs(sig)) + 1e-6
    return sig


def make_riser(dur: float = 0.85) -> np.ndarray:
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    p = t / dur
    phase = 2 * np.pi * np.cumsum(115 + 460 * (p ** 2.2)) / SR
    tone = np.sin(phase) * (p ** 2.0) * 0.55
    rng = np.random.default_rng(777)
    whoosh = np.convolve(rng.normal(0, 1, n), np.ones(11) / 11.0, mode="same") * (p ** 2.5) * 0.45
    env = np.ones(n, dtype=np.float32)
    fade_n = int(0.015 * SR)
    env[-fade_n:] = np.linspace(1, 0, fade_n)
    sig = (tone + whoosh) * env
    sig /= np.max(np.abs(sig)) + 1e-6
    return sig.astype(np.float32)


def make_hero_boom(shatter: bool = False) -> np.ndarray:
    dur = 0.82
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    freq = 36 + 68 * np.exp(-t * 14)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    sub = np.sin(phase) * np.exp(-t * 4.4)
    rng = np.random.default_rng(909 if shatter else 808)
    hit = np.convolve(rng.normal(0, 1, n), np.ones(4) / 4.0, mode="same") * np.exp(-t * (28 if shatter else 70))
    shimmer = 0.25 * np.sin(2 * np.pi * (440.0 if shatter else 523.25) * t) * np.exp(-t * 8.5)
    sig = (0.86 * sub + (0.68 if shatter else 0.52) * hit + shimmer).astype(np.float32)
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


def main():
    tl = json.load(open(TL_PATH))
    dur = float(tl["meta"]["duration"])
    cues = tl["cues"]
    music_info = tl["meta"]["music"]
    mp3_path = os.path.join(ROOT, music_info["file"])

    raw_music = load_music_window(mp3_path, music_info["windowStartSec"], dur)
    raw_music = raw_music / (np.max(np.abs(raw_music)) + 1e-6) * 0.72
    muffled = lowpass_muffle(raw_music, taps=95)

    # Piecewise Dynamic Music Gain Envelope (contrast between bed, silence pockets, & climax drops!)
    n = len(raw_music)
    t_arr = np.arange(n, dtype=np.float32) / SR
    gain_env = np.ones(n, dtype=np.float32)
    muffle_mix = np.zeros(n, dtype=np.float32)

    def set_ramp(t0, t1, val0, val1, arr=gain_env):
        i0 = max(0, int(round(t0 * SR)))
        i1 = min(n, int(round(t1 * SR)))
        if i1 > i0:
            arr[i0:i1] = np.linspace(val0, val1, i1 - i0, dtype=np.float32)

    # Base Act envelopes
    # Act 1 Intro (0..4.92s): strong 0.80 -> dip before Drop #1 at 4.60..4.92s
    gain_env[(t_arr >= 0.0) & (t_arr < cues["boardIn"])] = 0.80
    set_ramp(cues["boardIn"] - 0.34, cues["boardIn"] - 0.24, 0.80, 0.20)
    set_ramp(cues["boardIn"] - 0.24, cues["boardIn"] - 0.02, 0.20, 0.20)
    set_ramp(cues["boardIn"] - 0.02, cues["boardIn"] + 0.04, 0.20, 0.76)

    # Act 2-3 Chess Narration (5.2 -> 27.2s): 0.52 clean cinematic bed so tactile wood taps cut through!
    set_ramp(cues["boardIn"] + 0.4, cues["boardIn"] + 1.2, 0.76, 0.52)
    gain_env[(t_arr >= cues["boardIn"] + 1.2) & (t_arr < cues["puzzleStart"])] = 0.52

    # Subtle dip at 18. Qe2? Mistake -> rebound on Drop #2
    set_ramp(11.40, 11.78, 0.52, 0.36)
    set_ramp(11.78, cues["drop2"] - 0.24, 0.36, 0.36)
    set_ramp(cues["drop2"] - 0.24, cues["drop2"] - 0.02, 0.36, 0.20)
    set_ramp(cues["drop2"] - 0.02, cues["drop2"] + 0.05, 0.20, 0.64)
    set_ramp(cues["drop2"] + 0.5, cues["drop2"] + 1.2, 0.64, 0.52)

    # PUZZLE COUNTDOWN (27.203 -> 30.697s): Deep muffled suspense (-17 dB)!
    set_ramp(cues["puzzleStart"] - 0.16, cues["puzzleStart"] + 0.08, 0.52, 0.14)
    gain_env[(t_arr >= cues["puzzleStart"] + 0.08) & (t_arr < cues["nxe6Land"] - 0.03)] = 0.14
    set_ramp(cues["puzzleStart"] - 0.10, cues["puzzleStart"] + 0.12, 0.0, 1.0, muffle_mix)
    muffle_mix[(t_arr >= cues["puzzleStart"] + 0.12) & (t_arr < cues["nxe6Land"] - 0.04)] = 1.0
    set_ramp(cues["nxe6Land"] - 0.04, cues["nxe6Land"] + 0.04, 1.0, 0.0, muffle_mix)

    # SLAM onto Drop #3 (50. Nxe6 at 31.115s) -> Full wideband 1.00 climax!
    set_ramp(cues["nxe6Land"] - 0.03, cues["nxe6Land"] + 0.04, 0.14, 1.00)
    gain_env[(t_arr >= cues["nxe6Land"] + 0.04) & (t_arr < cues["ttStart"])] = 0.88

    # Pocket before 54... d1=Q promotion & 56. Qxd1 Drop #4
    set_ramp(34.70, 34.86, 0.88, 0.34)
    set_ramp(34.86, 35.06, 0.34, 0.92)
    set_ramp(cues["qxd1Start"] - 0.05, cues["qxd1Start"] + 0.06, 0.88, 0.22)
    gain_env[(t_arr >= cues["qxd1Start"] + 0.06) & (t_arr < cues["qxd1Land"] - 0.02)] = 0.22
    set_ramp(cues["qxd1Land"] - 0.02, cues["qxd1Land"] + 0.04, 0.22, 1.02)

    # Brief rise into Drop #5 (59. h4! at 45.465s)
    set_ramp(cues["h4Land"] - 0.28, cues["h4Land"] - 0.12, 0.88, 0.28)
    set_ramp(cues["h4Land"] - 0.02, cues["h4Land"] + 0.04, 0.28, 0.94)

    # TIME-TROUBLE CUTAWAY (47.926 -> 50.318s): crisp pre-cut pocket + tense clock bed
    set_ramp(cues["ttStart"] - 0.14, cues["ttStart"] - 0.02, 0.88, 0.20)
    gain_env[(t_arr >= cues["ttStart"] - 0.02) & (t_arr < cues["ttEnd"] - 0.03)] = 0.20
    set_ramp(cues["ttStart"] - 0.08, cues["ttStart"] + 0.10, 0.0, 0.85, muffle_mix)
    muffle_mix[(t_arr >= cues["ttStart"] + 0.10) & (t_arr < cues["ttEnd"] - 0.04)] = 0.85
    set_ramp(cues["ttEnd"] - 0.04, cues["ttEnd"] + 0.03, 0.85, 0.0, muffle_mix)

    # Finale return (50.318s -> 58.0s) with crisp pre-cut pockets before Outro beats
    set_ramp(cues["ttEnd"] - 0.02, cues["ttEnd"] + 0.05, 0.20, 0.94)
    gain_env[(t_arr >= cues["ttEnd"] + 0.05)] = 0.94
    set_ramp(cues["outroStart"] - 0.14, cues["outroStart"] - 0.01, 0.94, 0.24)
    set_ramp(cues["outroStart"] - 0.01, cues["outroStart"] + 0.04, 0.24, 0.94)
    set_ramp(cues["outroCrown"] - 0.14, cues["outroCrown"] - 0.01, 0.94, 0.24)
    set_ramp(cues["outroCrown"] - 0.01, cues["outroCrown"] + 0.04, 0.24, 0.96)

    # Clean fade-in & fade-out
    fin = int(0.22 * SR)
    fout = int(1.10 * SR)
    gain_env[:fin] *= np.linspace(0.0, 1.0, fin, dtype=np.float32)
    gain_env[-fout:] *= np.linspace(1.0, 0.0, fout, dtype=np.float32)

    music = (raw_music * (1.0 - muffle_mix[:, None]) + muffled * muffle_mix[:, None]) * gain_env[:, None]

    # Build crisp hierarchical SFX track
    sfx = np.zeros_like(music)
    hero_boom = make_hero_boom(shatter=False)
    shatter_boom = make_hero_boom(shatter=True)
    cut_hit = make_cut_transient()
    check_sting = make_check_sting()
    tick_lo = make_clock_tick(bright=False)
    tick_hi = make_clock_tick(bright=True)
    heartbeat = make_heartbeat()
    morph_swell = make_morph_swell(0.42)

    # Intro & Act Cuts (crisp transient jumps for >65% look.py cut-sync!)
    mix_mono_at(sfx, cut_hit, cues["introGukesh"], gain=0.66)
    mix_mono_at(sfx, cut_hit, cues["gukeshCallout"], gain=0.36)
    mix_mono_at(sfx, make_riser(0.55), cues["boardIn"] - 0.55, gain=0.28)
    mix_mono_at(sfx, hero_boom, cues["boardIn"], gain=0.62)

    # Puzzle 3 - 2 - 1 Heartbeat & Countdown Ticks + Riser into Drop #3!
    mix_mono_at(sfx, cut_hit, cues["puzzleStart"], gain=0.34)
    for idx, ct in enumerate([cues["count3"], cues["count2"], cues["count1"]]):
        mix_mono_at(sfx, heartbeat, ct, gain=0.54 + idx * 0.08)
        mix_mono_at(sfx, tick_hi if idx == 2 else tick_lo, ct, gain=0.46)
    mix_mono_at(sfx, make_riser(0.75), cues["nxe6Land"] - 0.75, gain=0.38)

    # Time-Trouble Accelerating Clocks (47.926 -> 50.318s)
    mix_mono_at(sfx, cut_hit, cues["ttStart"], gain=0.72)
    cur_t = cues["ttStart"] + 0.08
    end_t = cues["ttEnd"] - 0.08
    tick_idx = 0
    while cur_t < end_t:
        prog = (cur_t - cues["ttStart"]) / max(0.1, end_t - cues["ttStart"])
        is_hi = (tick_idx % 2 == 1) or prog > 0.70
        mix_mono_at(sfx, tick_hi if is_hi else tick_lo, cur_t, gain=0.26 + 0.24 * prog, pan=0.08 * ((-1) ** tick_idx))
        cur_t += max(0.068, 0.22 * (1.0 - 0.65 * (prog ** 1.2)))
        tick_idx += 1
    mix_mono_at(sfx, make_riser(0.80), cues["ttEnd"] - 0.80, gain=0.32)
    mix_mono_at(sfx, cut_hit, cues["ttEnd"], gain=0.68)

    # Per-Move Wood Taps, Captures, Checks & Story Beat Impacts (clearly audible!)
    states = tl["states"]
    for item in tl["schedule"]:
        ply = item["ply"]
        st = states[ply]
        t_start = item["tStart"]
        t_land = item["tLand"]
        file_idx = (ord(st["to"][0]) - 97) if st["to"] else 3.5
        pan = float((file_idx - 3.5) / 13.0)

        if ply == 99:  # 50. Nxe6 Hero Drop #3
            mix_mono_at(sfx, hero_boom, t_land, gain=0.72, pan=pan)
            mix_mono_at(sfx, make_wood_tap(ply, heavier=True), t_land, gain=0.38, pan=pan)
        elif ply == 108:  # 54... d1=Q Morph
            mix_mono_at(sfx, make_wood_tap(ply, heavier=True), t_land, gain=0.34, pan=pan)
            mix_mono_at(sfx, morph_swell, t_land, gain=0.42, pan=pan)
            mix_mono_at(sfx, hero_boom, t_land + 0.16, gain=0.66, pan=pan)
        elif ply == 111:  # 56. Qxd1 White Flash Shatter Drop #4!
            mix_mono_at(sfx, make_riser(0.36), t_start, gain=0.34)
            mix_mono_at(sfx, shatter_boom, t_land, gain=0.76, pan=pan)
            mix_mono_at(sfx, make_wood_tap(ply, heavier=True), t_land, gain=0.42, pan=pan)
        elif ply in (109, 112):  # 55. Nxg5+ Miss / 56... Qe4+? Mistake
            mix_mono_at(sfx, check_sting, t_land, gain=0.32, pan=pan)
            mix_mono_at(sfx, cut_hit, t_land, gain=0.36, pan=pan)
            mix_mono_at(sfx, make_wood_tap(ply, heavier=True), t_land, gain=0.30, pan=pan)
        elif item["tier"] == "story":
            mix_mono_at(sfx, hero_boom, t_land, gain=0.46, pan=pan)
            mix_mono_at(sfx, make_wood_tap(ply, heavier=True), t_land, gain=0.32, pan=pan)
            if st["inCheck"]:
                mix_mono_at(sfx, check_sting, t_land, gain=0.26, pan=pan)
        elif st["inCheck"]:
            mix_mono_at(sfx, make_wood_tap(ply, heavier=bool(st["captured"])), t_land, gain=0.24, pan=pan)
            mix_mono_at(sfx, check_sting, t_land, gain=0.22, pan=pan)
        elif st["captured"]:
            mix_mono_at(sfx, make_wood_tap(ply, heavier=True), t_land, gain=0.28, pan=pan)
        else:
            mix_mono_at(sfx, make_wood_tap(ply, heavier=False), t_land, gain=0.19, pan=pan)

    # Outro Cut Transients & Final Boom
    mix_mono_at(sfx, cut_hit, cues["outroStart"], gain=0.66)
    mix_mono_at(sfx, hero_boom, cues["outroStart"], gain=0.58)
    mix_mono_at(sfx, cut_hit, cues["outroCrown"], gain=0.68)
    mix_mono_at(sfx, hero_boom, cues["outroCrown"], gain=0.60)

    mixed = music + sfx
    mixed = np.tanh(mixed * 0.88) / np.tanh(0.88)
    sf.write(RAW_WAV, mixed.astype(np.float32), SR, subtype="FLOAT")

    # 2-pass EBU R128 loudnorm TP=-2.8 + brickwall alimiter=0.74 (level=false) guarantees <= -1.2 dBTP post-AAC!
    p1 = subprocess.run(
        [
            "ffmpeg", "-y", "-i", RAW_WAV,
            "-af", "loudnorm=I=-14.0:TP=-2.8:LRA=9.0:print_format=json",
            "-f", "null", "-",
        ],
        capture_output=True, text=True, check=True,
    )
    jstart = p1.stderr.rfind("{")
    stats = json.loads(p1.stderr[jstart:])
    ln_filter = (
        f"loudnorm=I=-14.0:TP=-2.8:LRA=9.0:linear=true:"
        f"measured_I={stats['input_i']}:measured_LRA={stats['input_lra']}:"
        f"measured_TP={stats['input_tp']}:measured_thresh={stats['input_thresh']}:"
        f"offset={stats['target_offset']},"
        f"alimiter=limit=0.74:level=false:attack=2:release=40"
    )
    subprocess.run(
        [
            "ffmpeg", "-y", "-v", "error",
            "-i", RAW_WAV,
            "-af", ln_filter,
            "-ar", str(SR), "-ac", "2", "-c:a", "pcm_s16le",
            OUT_WAV,
        ],
        check=True,
    )
    os.remove(RAW_WAV)
    print(f"Mastered V10 high-contrast audio -> {OUT_WAV} ({dur:.2f}s @ 48kHz, in_I={stats['input_i']}, LRA={stats['input_lra']})")


if __name__ == "__main__":
    main()
