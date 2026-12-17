#!/usr/bin/env python3
"""
Procedural 48kHz stereo cinematic audio + chess SFX engine.
Reads spec.json and synthesizes:
  - Dark Hans-Zimmer/chess-thriller pulsing sub-bass & minor pad bed
  - Realistic wooden chess piece clacks on every board ply
  - Crisp impact thuds on critical moves (!, !!)
  - Bright harmonic chime on brilliant moves (28.e6!, 37.Nf6+!)
  - Intense mechanical chess clock ticks during thinking & VAQT TANQISLIGI
  - 3-2-1 puzzle countdown tones
  - Massive sub-drop boom on 42.Bxf2! white impact flash
  - Warm resolving chord on Draw outro
Then masters to broadcast -14 LUFS / -1 dBTP via FFmpeg loudnorm.
"""
import json
import sys
import os
import subprocess
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, filtfilt

SR = 48000


def lowpass(sig, cutoff, order=3):
    b, a = butter(order, cutoff / (SR / 2), btype='low')
    return filtfilt(b, a, sig)


def bandpass(sig, low, high, order=2):
    b, a = butter(order, [low / (SR / 2), high / (SR / 2)], btype='band')
    return filtfilt(b, a, sig)


def add_stereo(buf, start_sec, mono_sig, gain=1.0, pan=0.0):
    i0 = int(round(start_sec * SR))
    if i0 < 0 or i0 >= buf.shape[0]:
        return
    n = min(len(mono_sig), buf.shape[0] - i0)
    if n <= 0:
        return
    left_g = gain * np.sqrt(0.5 * (1.0 - pan))
    right_g = gain * np.sqrt(0.5 * (1.0 + pan))
    seg = mono_sig[:n]
    buf[i0:i0 + n, 0] += seg * left_g
    buf[i0:i0 + n, 1] += seg * right_g


def synth_wood_clack(rng, heavy=False):
    dur = 0.085 if not heavy else 0.12
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    # Filtered noise burst + wooden body resonances
    noise = rng.normal(0, 1, len(t))
    click = bandpass(noise, 900, 3800) * np.exp(-t * 95.0)
    body1 = np.sin(2 * np.pi * (240 if heavy else 310) * t) * np.exp(-t * 48.0)
    body2 = np.sin(2 * np.pi * (620 if heavy else 780) * t) * np.exp(-t * 70.0)
    sig = 0.65 * click + 0.55 * body1 + 0.35 * body2
    if heavy:
        thump = np.sin(2 * np.pi * 95 * np.exp(-t * 8) * t) * np.exp(-t * 28.0)
        sig += 0.6 * thump
    return sig / (np.max(np.abs(sig)) + 1e-9)


def synth_clock_tick(rng, accent=False):
    dur = 0.055
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    freq = 2400 if accent else 1750
    ping = np.sin(2 * np.pi * freq * t) * np.exp(-t * 140.0)
    snap = bandpass(rng.normal(0, 1, len(t)), 2500, 7000) * np.exp(-t * 180.0)
    sig = 0.7 * ping + 0.45 * snap
    return sig / (np.max(np.abs(sig)) + 1e-9)


def synth_sub_boom(dur=1.4, f0=115.0, f1=34.0):
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    freq = f1 + (f0 - f1) * np.exp(-t * 5.5)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    sub = np.sin(phase) * np.exp(-t * 2.2)
    punch = np.tanh(2.5 * np.sin(2 * np.pi * 65 * t) * np.exp(-t * 12.0))
    sig = 0.85 * sub + 0.45 * punch
    return sig / (np.max(np.abs(sig)) + 1e-9)


def synth_brilliant_chime():
    dur = 0.9
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    freqs = [587.33, 880.0, 1174.66, 1760.0]  # D5 A5 D6 A6
    sig = np.zeros_like(t)
    for idx, f in enumerate(freqs):
        env = np.exp(-t * (4.0 + idx * 1.2)) * (1 - np.exp(-t * 250))
        sig += np.sin(2 * np.pi * f * t) * env / (idx + 1)
    return sig / (np.max(np.abs(sig)) + 1e-9)


def synth_countdown_beep(high=False):
    dur = 0.24
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    f = 880.0 if high else 523.25
    env = np.exp(-t * 14.0) * (1 - np.exp(-t * 400))
    sig = (np.sin(2 * np.pi * f * t) + 0.3 * np.sin(2 * np.pi * f * 2 * t)) * env
    return sig / (np.max(np.abs(sig)) + 1e-9)


def synth_whoosh(rng, dur=0.35):
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    env = np.sin(np.pi * t / dur) ** 2
    n = lowpass(rng.normal(0, 1, len(t)), 1400)
    sig = n * env
    return sig / (np.max(np.abs(sig)) + 1e-9)


def build_music_bed(duration_sec):
    n = int(SR * duration_sec)
    t = np.linspace(0, duration_sec, n, endpoint=False)
    bed = np.zeros((n, 2), dtype=np.float64)

    # Dark cinematic D-minor pulse (120 BPM = 0.5s beat, 8th-note ostinato)
    bpm = 120.0
    beat_len = 60.0 / bpm
    # Harmonic progression across acts (root frequencies in Hz)
    # 0-34s: D minor tension (D2 -> Bb1 -> C2 -> A1)
    # 34-44.5s: High tension pedal (D2 + tritone pulse)
    # 44.5-53s: Heroic lift (Bb1 -> C2 -> D2)
    # 53-59s: Resolving epic D5/Dmaj shimmer
    chords = [
        (0.0, 6.0, [73.42, 110.0, 146.83, 174.61]),   # Dm
        (6.0, 14.0, [73.42, 110.0, 146.83, 220.0]),   # Dm5
        (14.0, 20.4, [58.27, 116.54, 174.61, 220.0]), # Bbmaj7
        (20.4, 24.0, [65.41, 130.81, 196.0, 233.08]), # Cm tension
        (24.0, 34.0, [73.42, 110.0, 174.61, 261.63]), # Dm7
        (34.0, 44.5, [73.42, 103.83, 146.83, 220.0]), # Dark suspense
        (44.5, 49.2, [58.27, 116.54, 174.61, 261.63]),# Heroic rise
        (49.2, 53.3, [65.41, 130.81, 196.0, 293.66]), # Climax Csus2
        (53.3, 59.0, [73.42, 110.0, 146.83, 220.0, 293.66]), # Epic D5 resolution
    ]

    pad_l = np.zeros(n)
    pad_r = np.zeros(n)
    for s, e, freqs in chords:
        i0, i1 = int(s * SR), min(n, int(e * SR))
        tt = t[i0:i1] - s
        env = np.minimum(1.0, tt / 0.35) * np.minimum(1.0, (e - s - tt) / 0.35)
        env = np.clip(env, 0, 1)
        sig_l = np.zeros_like(tt)
        sig_r = np.zeros_like(tt)
        for idx, f in enumerate(freqs):
            # Subtle detuned saw-like rich warm string pad
            w1 = np.sin(2 * np.pi * f * tt) + 0.32 * np.sin(2 * np.pi * 2 * f * tt) + 0.14 * np.sin(2 * np.pi * 3 * f * tt)
            w2 = np.sin(2 * np.pi * (f * 1.003) * tt + 0.7) + 0.28 * np.sin(2 * np.pi * (2 * f * 0.997) * tt)
            sig_l += w1 * (0.28 / (1 + 0.25 * idx))
            sig_r += w2 * (0.28 / (1 + 0.25 * idx))
        pad_l[i0:i1] += sig_l * env
        pad_r[i0:i1] += sig_r * env

    bed[:, 0] += lowpass(pad_l, 900) * 0.28
    bed[:, 1] += lowpass(pad_r, 900) * 0.28

    # Rhythmic 8th-note sub-bass ostinato (gives that modern Shorts drive)
    step = beat_len / 2.0  # 0.25s
    cur = 0.0
    step_idx = 0
    while cur < duration_sec - 1.5:
        # Pause ostinato slightly during 3-2-1 puzzle silence for dramatic contrast
        in_puzzle = (39.5 <= cur <= 44.3)
        if not in_puzzle:
            root = 73.42
            for s, e, freqs in chords:
                if s <= cur < e:
                    root = freqs[0]
                    break
            dur_p = 0.20
            tp = np.linspace(0, dur_p, int(SR * dur_p), endpoint=False)
            accent = 1.25 if (step_idx % 4 == 0) else 0.72
            if 34.0 <= cur < 39.0:
                accent *= 1.35  # Harder heartbeat in Time Trouble
            pulse = (np.sin(2 * np.pi * root * tp) + 0.4 * np.sin(2 * np.pi * 2 * root * tp)) * np.exp(-tp * 15.0)
            # Soft kick on quarter beats
            if step_idx % 2 == 0 and cur >= 6.0:
                kf = 52 + 88 * np.exp(-tp * 36.0)
                kphase = 2 * np.pi * np.cumsum(kf) / SR
                pulse += 0.75 * np.sin(kphase) * np.exp(-tp * 18.0)
            add_stereo(bed, cur, pulse, gain=0.22 * accent, pan=0.0)
        cur += step
        step_idx += 1

    # Global smooth fade-in / fade-out
    fade_in = int(0.4 * SR)
    fade_out = int(1.8 * SR)
    bed[:fade_in] *= np.linspace(0, 1, fade_in)[:, None]
    bed[-fade_out:] *= np.linspace(1, 0, fade_out)[:, None]
    return bed


def main():
    if len(sys.argv) < 3:
        print("Usage: audio_synth.py <spec.json> <output_master.wav>")
        sys.exit(1)

    spec_path = sys.argv[1]
    out_wav = sys.argv[2]
    with open(spec_path, "r", encoding="utf-8") as f:
        spec = json.load(f)

    dur = float(spec["durationSec"])
    rng = np.random.default_rng(42)

    buf = build_music_bed(dur)

    # Intro hero hits & whooshes
    add_stereo(buf, 0.05, synth_sub_boom(1.2, 95, 36), gain=0.65)
    add_stereo(buf, 2.85, synth_whoosh(rng, 0.3), gain=0.45)
    add_stereo(buf, 3.0, synth_sub_boom(1.1, 110, 38), gain=0.65)
    add_stereo(buf, 5.8, synth_whoosh(rng, 0.3), gain=0.45)

    # Board beats: wood clacks + critical SFX
    prev_ply = -1
    for idx, beat in enumerate(spec.get("boardBeats", [])):
        t = float(beat["t"])
        ply = int(beat["ply"])
        sfx = beat.get("sfx")
        if ply > prev_ply and ply > 0:
            heavy = sfx in ("impact", "brilliant", "check", "flash_boom")
            pan = -0.18 if (ply % 2 == 1) else 0.18
            add_stereo(buf, t, synth_wood_clack(rng, heavy=heavy), gain=0.58 if heavy else 0.42, pan=pan)
        prev_ply = ply

        if sfx == "impact":
            add_stereo(buf, t, synth_sub_boom(0.8, 105, 40), gain=0.55)
        elif sfx == "brilliant":
            add_stereo(buf, t, synth_brilliant_chime(), gain=0.52)
            add_stereo(buf, t, synth_sub_boom(0.9, 95, 38), gain=0.48)
        elif sfx == "check":
            add_stereo(buf, t, synth_clock_tick(rng, accent=True), gain=0.45)
        elif sfx == "tick_zone":
            # Thinking ticks from 21.3s to 23.7s
            tk = t
            n_t = 0
            while tk < 23.7:
                add_stereo(buf, tk, synth_clock_tick(rng, accent=(n_t % 2 == 0)), gain=0.40)
                tk += 0.35
                n_t += 1
        elif sfx == "flash_boom":
            add_stereo(buf, t, synth_sub_boom(1.6, 130, 30), gain=0.95)
            add_stereo(buf, t, synth_brilliant_chime(), gain=0.45)
        elif sfx == "resolve":
            add_stereo(buf, t, synth_brilliant_chime(), gain=0.48)

    # Time Trouble interlude (34.0s - 39.0s): accelerating heartbeat + clock ticks
    add_stereo(buf, 34.0, synth_sub_boom(1.3, 120, 34), gain=0.80)
    tk = 34.2
    step_t = 0.42
    n_t = 0
    while tk < 38.9:
        add_stereo(buf, tk, synth_clock_tick(rng, accent=(n_t % 2 == 0)), gain=0.52)
        tk += step_t
        step_t = max(0.18, step_t * 0.93)
        n_t += 1

    # Puzzle 3-2-1 countdown (41.2, 42.3, 43.4)
    add_stereo(buf, 41.2, synth_countdown_beep(high=False), gain=0.58)
    add_stereo(buf, 42.3, synth_countdown_beep(high=False), gain=0.64)
    add_stereo(buf, 43.4, synth_countdown_beep(high=True), gain=0.75)

    # Outro hit
    add_stereo(buf, 55.0, synth_sub_boom(1.4, 95, 34), gain=0.70)

    # Soft limiter before writing raw wav
    buf = np.tanh(buf * 0.92)
    raw_wav = out_wav + ".raw.wav"
    wavfile.write(raw_wav, SR, (buf * 32767).astype(np.int16))

    # Broadcast loudness normalization (-14 LUFS / -1 dBTP) via FFmpeg
    cmd = [
        "ffmpeg", "-y", "-v", "error",
        "-i", raw_wav,
        "-af", "loudnorm=I=-14:TP=-1.0:LRA=9",
        "-ar", str(SR), "-ac", "2",
        out_wav
    ]
    subprocess.run(cmd, check=True)
    os.remove(raw_wav)
    print(f"Audio mastered -> {out_wav} ({dur}s, 48kHz, -14 LUFS)")


if __name__ == "__main__":
    main()
