#!/usr/bin/env python3
"""
V3 Epic Orchestral + Tactile Chess SFX Mastering Engine (48kHz Stereo, -14 LUFS)
- Loads real 320kbps epic orchestral track (Black Vortex by Kevin MacLeod, CC BY 4.0)
  sliced at exact offset (54.5s) so its natural dramatic silence falls on the
  3-2-1 puzzle countdown (41-44.5s) and its massive brass explosion hits 37.Nf6+!! (44.5s)
  and 42.Bxf2!! (49.2s)!
- Layers tactile 2.5D wooden piece lifts/slams, metallic sword shings, glass shatter,
  glitch zaps, rising tension whooshes, heartbeat sub-thumps, and chess clock ticks.
"""
import json
import sys
import os
import subprocess
import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, filtfilt

SR = 48000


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
    lg = gain * np.sqrt(0.5 * (1.0 - pan))
    rg = gain * np.sqrt(0.5 * (1.0 + pan))
    seg = mono_sig[:n]
    buf[i0:i0 + n, 0] += seg * lg
    buf[i0:i0 + n, 1] += seg * rg


def synth_wood_clack(rng, heavy=False):
    dur = 0.09 if not heavy else 0.14
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    click = bandpass(rng.normal(0, 1, len(t)), 900, 4400) * np.exp(-t * 92.0)
    body1 = np.sin(2 * np.pi * (220 if heavy else 310) * t) * np.exp(-t * 44.0)
    body2 = np.sin(2 * np.pi * (630 if heavy else 790) * t) * np.exp(-t * 68.0)
    sig = 0.68 * click + 0.58 * body1 + 0.36 * body2
    if heavy:
        sig += 0.72 * np.sin(2 * np.pi * 88 * np.exp(-t * 8) * t) * np.exp(-t * 24.0)
    return sig / (np.max(np.abs(sig)) + 1e-9)


def synth_lift_whoosh(rng, dur=0.16):
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    env = np.sin(np.pi * t / dur) ** 1.6
    sig = bandpass(rng.normal(0, 1, len(t)), 700, 3200) * env
    return sig / (np.max(np.abs(sig)) + 1e-9)


def synth_glitch_zap(rng, dur=0.18):
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    carrier = np.sign(np.sin(2 * np.pi * (280 + 950 * np.exp(-t * 16)) * t))
    burst = bandpass(rng.normal(0, 1, len(t)), 1800, 7800)
    env = np.exp(-t * 22.0) * (0.5 + 0.5 * np.sign(np.sin(2 * np.pi * 52 * t)))
    sig = (0.45 * carrier + 0.65 * burst) * env
    return sig / (np.max(np.abs(sig)) + 1e-9)


def synth_sword_shing(rng, dur=0.78):
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    freqs = [1480.0, 2217.5, 3136.0, 4435.0, 5890.0]
    metal = np.zeros_like(t)
    for i, f in enumerate(freqs):
        metal += np.sin(2 * np.pi * (f + 45 * np.exp(-t * 18)) * t) * np.exp(-t * (4.4 + i * 1.1)) / (1 + 0.35 * i)
    scrape = bandpass(rng.normal(0, 1, len(t)), 3500, 9200) * np.exp(-t * 13.0)
    sig = 0.72 * metal + 0.40 * scrape
    return sig / (np.max(np.abs(sig)) + 1e-9)


def synth_shatter(rng, dur=1.0):
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    sig = bandpass(rng.normal(0, 1, len(t)), 2800, 11500) * np.exp(-t * 8.5)
    for _ in range(14):
        dt = rng.uniform(0.0, 0.28)
        f = rng.uniform(2200, 7400)
        idx = int(dt * SR)
        tt = np.linspace(0, dur - dt, len(t) - idx, endpoint=False)
        sig[idx:] += 0.36 * np.sin(2 * np.pi * f * tt) * np.exp(-tt * rng.uniform(14, 30))
    return sig / (np.max(np.abs(sig)) + 1e-9)


def synth_riser(rng, dur=0.55):
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    p = t / dur
    freq = 120 + 1850 * (p ** 2.4)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    sig = 0.42 * np.sin(phase) * (p ** 1.8) + 0.65 * bandpass(rng.normal(0, 1, len(t)), 600, 4500) * (p ** 2.0)
    return sig / (np.max(np.abs(sig)) + 1e-9)


def synth_sub_boom(dur=1.5, f0=125.0, f1=30.0):
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    freq = f1 + (f0 - f1) * np.exp(-t * 5.8)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    sub = np.sin(phase) * np.exp(-t * 2.1)
    punch = np.tanh(2.8 * np.sin(2 * np.pi * 66 * t) * np.exp(-t * 13.0))
    sig = 0.85 * sub + 0.50 * punch
    return sig / (np.max(np.abs(sig)) + 1e-9)


def synth_heartbeat(dur=0.45):
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    b1 = np.sin(2 * np.pi * 52 * t) * np.exp(-t * 18.0)
    t2 = np.maximum(0, t - 0.14)
    b2 = (t >= 0.14) * np.sin(2 * np.pi * 46 * t2) * np.exp(-t2 * 20.0)
    sig = b1 + 0.72 * b2
    return sig / (np.max(np.abs(sig)) + 1e-9)


def synth_clock_tick(rng, accent=False):
    dur = 0.055
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    freq = 2500 if accent else 1820
    sig = 0.72 * np.sin(2 * np.pi * freq * t) * np.exp(-t * 145.0) + 0.48 * bandpass(rng.normal(0, 1, len(t)), 2600, 7600) * np.exp(-t * 185.0)
    return sig / (np.max(np.abs(sig)) + 1e-9)


def synth_brilliant_chime():
    dur = 0.95
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    freqs = [587.33, 880.0, 1174.66, 1760.0, 2349.32]
    sig = np.zeros_like(t)
    for idx, f in enumerate(freqs):
        env = np.exp(-t * (3.8 + idx * 1.1)) * (1 - np.exp(-t * 280))
        sig += np.sin(2 * np.pi * f * t) * env / (1 + 0.75 * idx)
    return sig / (np.max(np.abs(sig)) + 1e-9)


def synth_countdown_beep(high=False):
    dur = 0.25
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    f = 932.33 if high else 554.37
    env = np.exp(-t * 13.0) * (1 - np.exp(-t * 420))
    sig = (np.sin(2 * np.pi * f * t) + 0.35 * np.sin(2 * np.pi * f * 2 * t)) * env
    return sig / (np.max(np.abs(sig)) + 1e-9)


def load_orchestral_bed(track_path, offset_sec, dur_sec):
    tmp_wav = "/tmp/_orch_bed_48k.wav"
    subprocess.run([
        "ffmpeg", "-y", "-v", "error",
        "-ss", str(offset_sec),
        "-t", str(dur_sec),
        "-i", track_path,
        "-ar", str(SR), "-ac", "2",
        "-af", "afade=t=in:st=0:d=0.4,afade=t=out:st=" + str(max(0, dur_sec - 2.2)) + ":d=2.2",
        tmp_wav
    ], check=True)
    _, data = wavfile.read(tmp_wav)
    os.remove(tmp_wav)
    bed = data.astype(np.float64) / 32768.0
    n = int(SR * dur_sec)
    if bed.shape[0] < n:
        pad = np.zeros((n - bed.shape[0], 2), dtype=np.float64)
        bed = np.vstack([bed, pad])
    else:
        bed = bed[:n]
    # Gentle volume contour: strong intro (0.72), solid middlegame (0.64),
    # ducked slightly in 3-2-1 puzzle (0.45), full heroic swell on 44.5s-56s (0.95!)
    t = np.linspace(0, dur_sec, n, endpoint=False)
    env = np.full(n, 0.66, dtype=np.float64)
    env[t < 6.0] = 0.78
    env[(t >= 34.0) & (t < 39.0)] = 0.74
    env[(t >= 39.0) & (t < 44.4)] = 0.48
    env[(t >= 44.4) & (t < 56.5)] = 0.94
    env[t >= 56.5] = 0.76
    # Smooth envelope with 0.25s moving average
    k = int(0.25 * SR)
    env = np.convolve(env, np.ones(k) / k, mode='same')
    return bed * env[:, None]


def main():
    spec_path = sys.argv[1]
    out_wav = sys.argv[2]
    root_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    with open(spec_path, "r", encoding="utf-8") as f:
        spec = json.load(f)

    dur = float(spec["durationSec"])
    track_rel = spec.get("musicTrack", "assets/music/black_vortex.mp3")
    offset = float(spec.get("musicOffsetSec", 54.5))
    track_path = os.path.join(root_dir, track_rel)

    rng = np.random.default_rng(108)
    buf = load_orchestral_bed(track_path, offset, dur)

    # Opening hits & Split-VS clash
    add_stereo(buf, 0.04, synth_sub_boom(0.95, 118, 34), gain=0.72)
    add_stereo(buf, 0.45, synth_glitch_zap(rng, 0.20), gain=0.52)
    add_stereo(buf, 0.45, synth_sub_boom(1.1, 130, 32), gain=0.78)
    add_stereo(buf, 1.56, synth_glitch_zap(rng, 0.20), gain=0.48)
    add_stereo(buf, 2.22, synth_sword_shing(rng, 0.65), gain=0.52)
    add_stereo(buf, 2.22, synth_sub_boom(1.2, 135, 32), gain=0.78)
    add_stereo(buf, 5.45, synth_riser(rng, 0.55), gain=0.58)
    add_stereo(buf, 6.00, synth_sub_boom(1.0, 110, 36), gain=0.62)

    # Board moves + 2.5D lift whoosh + slam + tactical SFX
    prev_ply = -1
    for beat in spec.get("boardBeats", []):
        t = float(beat["t"])
        ply = int(beat["ply"])
        sfx = beat.get("sfx")
        lift = bool(beat.get("lift25d"))
        if ply > prev_ply and ply > 0:
            heavy = lift or sfx in ("impact", "brilliant", "check", "sword_hit", "sword_brilliant", "flash_shatter")
            pan = -0.22 if (ply % 2 == 1) else 0.22
            if lift:
                # Subtle air lift before heavy slam lands at +0.16s!
                add_stereo(buf, max(0, t - 0.02), synth_lift_whoosh(rng, 0.16), gain=0.32, pan=pan)
                add_stereo(buf, t + 0.15, synth_wood_clack(rng, heavy=True), gain=0.66, pan=pan)
            else:
                add_stereo(buf, t, synth_wood_clack(rng, heavy=heavy), gain=0.46, pan=pan)
        prev_ply = ply

        if sfx == "impact":
            add_stereo(buf, t + 0.12, synth_sub_boom(0.85, 112, 36), gain=0.58)
            add_stereo(buf, t, synth_glitch_zap(rng, 0.14), gain=0.30)
        elif sfx == "sword_hit":
            add_stereo(buf, t + 0.08, synth_sword_shing(rng, 0.75), gain=0.62)
            add_stereo(buf, t + 0.14, synth_sub_boom(1.1, 125, 32), gain=0.74)
        elif sfx == "brilliant":
            add_stereo(buf, t + 0.14, synth_brilliant_chime(), gain=0.62)
            add_stereo(buf, t + 0.14, synth_sub_boom(0.95, 100, 34), gain=0.55)
        elif sfx == "sword_brilliant":
            add_stereo(buf, t + 0.05, synth_sword_shing(rng, 0.78), gain=0.58)
            add_stereo(buf, t + 0.15, synth_brilliant_chime(), gain=0.66)
            add_stereo(buf, t + 0.15, synth_sub_boom(1.25, 125, 32), gain=0.78)
        elif sfx == "check":
            add_stereo(buf, t + 0.12, synth_clock_tick(rng, accent=True), gain=0.52)
            add_stereo(buf, t + 0.12, synth_sub_boom(0.65, 95, 40), gain=0.45)
        elif sfx == "tick_zone":
            tk, n_t = t, 0
            while tk < 23.7:
                add_stereo(buf, tk, synth_clock_tick(rng, accent=(n_t % 2 == 0)), gain=0.46)
                if n_t % 2 == 0:
                    add_stereo(buf, tk, synth_heartbeat(), gain=0.35)
                tk += 0.34
                n_t += 1
        elif sfx == "flash_shatter":
            add_stereo(buf, t + 0.12, synth_sub_boom(1.75, 145, 28), gain=0.98)
            add_stereo(buf, t + 0.12, synth_shatter(rng, 0.98), gain=0.65)
            add_stereo(buf, t + 0.14, synth_brilliant_chime(), gain=0.55)
        elif sfx == "resolve":
            add_stereo(buf, t, synth_brilliant_chime(), gain=0.52)

    # Time Trouble interlude (34.0s - 39.0s): accelerating heartbeat + clock ticks
    add_stereo(buf, 34.0, synth_glitch_zap(rng, 0.22), gain=0.52)
    add_stereo(buf, 34.0, synth_sub_boom(1.4, 128, 30), gain=0.84)
    tk, step_t, n_t = 34.2, 0.42, 0
    while tk < 38.9:
        add_stereo(buf, tk, synth_clock_tick(rng, accent=(n_t % 2 == 0)), gain=0.55)
        if n_t % 2 == 0:
            add_stereo(buf, tk, synth_heartbeat(), gain=0.42)
        tk += step_t
        step_t = max(0.18, step_t * 0.93)
        n_t += 1

    # Radar 3-2-1 countdown tones right in the orchestral silence drop!
    add_stereo(buf, 41.2, synth_countdown_beep(high=False), gain=0.68)
    add_stereo(buf, 41.2, synth_heartbeat(), gain=0.45)
    add_stereo(buf, 42.3, synth_countdown_beep(high=False), gain=0.74)
    add_stereo(buf, 42.3, synth_heartbeat(), gain=0.50)
    add_stereo(buf, 43.4, synth_countdown_beep(high=True), gain=0.82)
    add_stereo(buf, 43.95, synth_riser(rng, 0.55), gain=0.65)

    # Outro hit
    add_stereo(buf, 55.0, synth_sub_boom(1.4, 100, 32), gain=0.72)

    buf = np.tanh(buf * 0.92)
    raw_wav = out_wav + ".raw.wav"
    wavfile.write(raw_wav, SR, (buf * 32767).astype(np.int16))

    subprocess.run([
        "ffmpeg", "-y", "-v", "error",
        "-i", raw_wav,
        "-af", "loudnorm=I=-14:TP=-1.0:LRA=9",
        "-ar", str(SR), "-ac", "2",
        out_wav
    ], check=True)
    os.remove(raw_wav)
    print(f"V3 Epic Orchestral Audio mastered -> {out_wav} ({dur}s, 48kHz, -14 LUFS, Music: Black Vortex @ {offset}s)")


if __name__ == "__main__":
    main()
