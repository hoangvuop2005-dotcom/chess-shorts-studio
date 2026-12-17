#!/usr/bin/env python3
"""
V2 Director's FX Cut 48kHz Stereo Cinematic Audio Engine:
- Cold-Open glitch zaps & double impact slams (0.05s, 0.45s)
- Diagonal Split-Screen VS clash boom & electric crackle (1.6s, 2.22s)
- 3D Board Fly-In whoosh riser (5.5s -> 6.0s)
- Modern phonk-cinematic 124 BPM bass groove + crisp rhythmic hi-hat pulse
- Wooden piece clacks, captures, metallic sword shings (Rd5!!, Nf6+!),
  crystalline shatter + massive sub-drop boom (42. Bxf2!),
  accelerating Time Trouble heartbeat + radar 3-2-1 countdown tones
- Broadcast mastered to -14 LUFS / -1 dBTP via FFmpeg loudnorm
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


def highpass(sig, cutoff, order=2):
    b, a = butter(order, cutoff / (SR / 2), btype='high')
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
    lg = gain * np.sqrt(0.5 * (1.0 - pan))
    rg = gain * np.sqrt(0.5 * (1.0 + pan))
    seg = mono_sig[:n]
    buf[i0:i0 + n, 0] += seg * lg
    buf[i0:i0 + n, 1] += seg * rg


def synth_wood_clack(rng, heavy=False):
    dur = 0.085 if not heavy else 0.13
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    click = bandpass(rng.normal(0, 1, len(t)), 950, 4200) * np.exp(-t * 95.0)
    body1 = np.sin(2 * np.pi * (230 if heavy else 315) * t) * np.exp(-t * 46.0)
    body2 = np.sin(2 * np.pi * (640 if heavy else 790) * t) * np.exp(-t * 68.0)
    sig = 0.65 * click + 0.55 * body1 + 0.35 * body2
    if heavy:
        sig += 0.65 * np.sin(2 * np.pi * 92 * np.exp(-t * 8) * t) * np.exp(-t * 25.0)
    return sig / (np.max(np.abs(sig)) + 1e-9)


def synth_glitch_zap(rng, dur=0.18):
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    carrier = np.sign(np.sin(2 * np.pi * (280 + 900 * np.exp(-t * 16)) * t))
    burst = bandpass(rng.normal(0, 1, len(t)), 1800, 7500)
    env = np.exp(-t * 22.0) * (0.5 + 0.5 * np.sign(np.sin(2 * np.pi * 48 * t)))
    sig = (0.45 * carrier + 0.65 * burst) * env
    return sig / (np.max(np.abs(sig)) + 1e-9)


def synth_sword_shing(rng, dur=0.75):
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    freqs = [1480.0, 2217.5, 3136.0, 4435.0, 5890.0]
    metal = np.zeros_like(t)
    for i, f in enumerate(freqs):
        metal += np.sin(2 * np.pi * (f + 40 * np.exp(-t * 18)) * t) * np.exp(-t * (4.5 + i * 1.1)) / (1 + 0.35 * i)
    scrape = bandpass(rng.normal(0, 1, len(t)), 3500, 9000) * np.exp(-t * 14.0)
    sig = 0.72 * metal + 0.38 * scrape
    return sig / (np.max(np.abs(sig)) + 1e-9)


def synth_shatter(rng, dur=0.95):
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    sig = bandpass(rng.normal(0, 1, len(t)), 2800, 11000) * np.exp(-t * 9.0)
    for i in range(12):
        dt = rng.uniform(0.0, 0.25)
        f = rng.uniform(2200, 7200)
        idx = int(dt * SR)
        tt = np.linspace(0, dur - dt, len(t) - idx, endpoint=False)
        ping = np.sin(2 * np.pi * f * tt) * np.exp(-tt * rng.uniform(14, 32))
        sig[idx:] += 0.35 * ping
    return sig / (np.max(np.abs(sig)) + 1e-9)


def synth_riser(rng, dur=0.55):
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    p = t / dur
    freq = 120 + 1800 * (p ** 2.4)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    sweep = np.sin(phase) * (p ** 1.8)
    air = bandpass(rng.normal(0, 1, len(t)), 600, 4500) * (p ** 2.0)
    sig = 0.45 * sweep + 0.65 * air
    return sig / (np.max(np.abs(sig)) + 1e-9)


def synth_sub_boom(dur=1.5, f0=125.0, f1=32.0):
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    freq = f1 + (f0 - f1) * np.exp(-t * 5.8)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    sub = np.sin(phase) * np.exp(-t * 2.1)
    punch = np.tanh(2.8 * np.sin(2 * np.pi * 68 * t) * np.exp(-t * 13.0))
    sig = 0.85 * sub + 0.50 * punch
    return sig / (np.max(np.abs(sig)) + 1e-9)


def synth_clock_tick(rng, accent=False):
    dur = 0.055
    t = np.linspace(0, dur, int(SR * dur), endpoint=False)
    freq = 2500 if accent else 1820
    ping = np.sin(2 * np.pi * freq * t) * np.exp(-t * 145.0)
    snap = bandpass(rng.normal(0, 1, len(t)), 2600, 7500) * np.exp(-t * 185.0)
    sig = 0.72 * ping + 0.48 * snap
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


def build_music_bed(duration_sec, rng):
    n = int(SR * duration_sec)
    t = np.linspace(0, duration_sec, n, endpoint=False)
    bed = np.zeros((n, 2), dtype=np.float64)

    chords = [
        (0.0, 6.0, [73.42, 110.0, 146.83, 174.61]),
        (6.0, 14.0, [73.42, 110.0, 146.83, 220.0]),
        (14.0, 20.4, [58.27, 116.54, 174.61, 220.0]),
        (20.4, 24.0, [65.41, 130.81, 196.0, 233.08]),
        (24.0, 34.0, [73.42, 110.0, 174.61, 261.63]),
        (34.0, 44.5, [73.42, 103.83, 146.83, 220.0]),
        (44.5, 49.2, [58.27, 116.54, 174.61, 261.63]),
        (49.2, 53.3, [65.41, 130.81, 196.0, 293.66]),
        (53.3, 59.0, [73.42, 110.0, 146.83, 220.0, 293.66]),
    ]

    pad_l = np.zeros(n)
    pad_r = np.zeros(n)
    for s, e, freqs in chords:
        i0, i1 = int(s * SR), min(n, int(e * SR))
        tt = t[i0:i1] - s
        env = np.clip(np.minimum(1.0, tt / 0.3) * np.minimum(1.0, (e - s - tt) / 0.3), 0, 1)
        sl = np.zeros_like(tt)
        sr = np.zeros_like(tt)
        for idx, f in enumerate(freqs):
            sl += (np.sin(2 * np.pi * f * tt) + 0.34 * np.sin(2 * np.pi * 2 * f * tt) + 0.14 * np.sin(2 * np.pi * 3 * f * tt)) * (0.28 / (1 + 0.25 * idx))
            sr += (np.sin(2 * np.pi * f * 1.004 * tt + 0.6) + 0.30 * np.sin(2 * np.pi * 2 * f * 0.996 * tt)) * (0.28 / (1 + 0.25 * idx))
        pad_l[i0:i1] += sl * env
        pad_r[i0:i1] += sr * env

    bed[:, 0] += lowpass(pad_l, 980) * 0.28
    bed[:, 1] += lowpass(pad_r, 980) * 0.28

    # Modern driving 124 BPM dark bass + crisp hi-hat groove
    step = 60.0 / 124.0 / 2.0
    cur = 0.0
    idx = 0
    hat_t = np.linspace(0, 0.032, int(SR * 0.032), endpoint=False)
    hat_sig = highpass(rng.normal(0, 1, len(hat_t)), 7500) * np.exp(-hat_t * 140.0)
    hat_sig /= (np.max(np.abs(hat_sig)) + 1e-9)

    while cur < duration_sec - 1.4:
        in_puzzle = (39.5 <= cur <= 44.3)
        if not in_puzzle:
            root = 73.42
            for s, e, freqs in chords:
                if s <= cur < e:
                    root = freqs[0]
                    break
            dur_p = 0.21
            tp = np.linspace(0, dur_p, int(SR * dur_p), endpoint=False)
            accent = 1.3 if (idx % 4 == 0) else 0.72
            if 34.0 <= cur < 39.0:
                accent *= 1.38
            pulse = np.tanh(1.6 * (np.sin(2 * np.pi * root * tp) + 0.45 * np.sin(2 * np.pi * 2 * root * tp))) * np.exp(-tp * 14.0)
            if idx % 2 == 0 and cur >= 1.6:
                kf = 50 + 95 * np.exp(-tp * 38.0)
                kphase = 2 * np.pi * np.cumsum(kf) / SR
                pulse += 0.85 * np.sin(kphase) * np.exp(-tp * 17.5)
            add_stereo(bed, cur, pulse, gain=0.23 * accent, pan=0.0)

            # Subtle tight hi-hat ticks on offbeats during board action
            if (6.0 <= cur < 34.0 or 44.5 <= cur < 53.3):
                add_stereo(bed, cur, hat_sig, gain=0.065 if (idx % 2 == 1) else 0.035, pan=0.22 if idx % 2 else -0.22)
        cur += step
        idx += 1

    fade_in = int(0.18 * SR)
    fade_out = int(1.6 * SR)
    bed[:fade_in] *= np.linspace(0, 1, fade_in)[:, None]
    bed[-fade_out:] *= np.linspace(1, 0, fade_out)[:, None]
    return bed


def main():
    spec_path = sys.argv[1]
    out_wav = sys.argv[2]
    with open(spec_path, "r", encoding="utf-8") as f:
        spec = json.load(f)

    dur = float(spec["durationSec"])
    rng = np.random.default_rng(77)
    buf = build_music_bed(dur, rng)

    # Cold Open slams & glitch zaps
    add_stereo(buf, 0.04, synth_sub_boom(0.9, 115, 36), gain=0.72)
    add_stereo(buf, 0.45, synth_glitch_zap(rng, 0.22), gain=0.58)
    add_stereo(buf, 0.45, synth_sub_boom(1.1, 130, 34), gain=0.80)
    # Split VS entrance + medallion clash + 3D board fly-in riser
    add_stereo(buf, 1.55, synth_glitch_zap(rng, 0.20), gain=0.52)
    add_stereo(buf, 1.60, synth_sub_boom(1.2, 110, 36), gain=0.72)
    add_stereo(buf, 2.22, synth_sword_shing(rng, 0.65), gain=0.55)
    add_stereo(buf, 2.22, synth_sub_boom(1.2, 135, 32), gain=0.82)
    add_stereo(buf, 5.45, synth_riser(rng, 0.55), gain=0.62)
    add_stereo(buf, 6.00, synth_sub_boom(1.0, 110, 38), gain=0.65)

    # Board beats + tactical FX SFX
    prev_ply = -1
    for beat in spec.get("boardBeats", []):
        t = float(beat["t"])
        ply = int(beat["ply"])
        sfx = beat.get("sfx")
        if ply > prev_ply and ply > 0:
            heavy = sfx in ("impact", "brilliant", "check", "sword_hit", "sword_brilliant", "flash_shatter")
            pan = -0.20 if (ply % 2 == 1) else 0.20
            add_stereo(buf, t, synth_wood_clack(rng, heavy=heavy), gain=0.62 if heavy else 0.44, pan=pan)
        prev_ply = ply

        if sfx == "impact":
            add_stereo(buf, t, synth_sub_boom(0.85, 110, 38), gain=0.60)
            add_stereo(buf, t, synth_glitch_zap(rng, 0.14), gain=0.32)
        elif sfx == "sword_hit":
            add_stereo(buf, t, synth_sword_shing(rng, 0.72), gain=0.62)
            add_stereo(buf, t, synth_sub_boom(1.1, 125, 34), gain=0.75)
        elif sfx == "brilliant":
            add_stereo(buf, t, synth_brilliant_chime(), gain=0.58)
            add_stereo(buf, t, synth_sub_boom(0.95, 100, 36), gain=0.55)
        elif sfx == "sword_brilliant":
            add_stereo(buf, t, synth_sword_shing(rng, 0.75), gain=0.58)
            add_stereo(buf, t, synth_brilliant_chime(), gain=0.62)
            add_stereo(buf, t, synth_sub_boom(1.2, 120, 34), gain=0.75)
        elif sfx == "check":
            add_stereo(buf, t, synth_clock_tick(rng, accent=True), gain=0.50)
            add_stereo(buf, t, synth_sub_boom(0.65, 95, 42), gain=0.45)
        elif sfx == "tick_zone":
            tk, n_t = t, 0
            while tk < 23.7:
                add_stereo(buf, tk, synth_clock_tick(rng, accent=(n_t % 2 == 0)), gain=0.44)
                tk += 0.34
                n_t += 1
        elif sfx == "flash_shatter":
            add_stereo(buf, t, synth_sub_boom(1.7, 140, 28), gain=0.98)
            add_stereo(buf, t, synth_shatter(rng, 0.95), gain=0.62)
            add_stereo(buf, t, synth_brilliant_chime(), gain=0.52)
        elif sfx == "resolve":
            add_stereo(buf, t, synth_brilliant_chime(), gain=0.55)

    # Time Trouble interlude (34.0s - 39.0s)
    add_stereo(buf, 34.0, synth_glitch_zap(rng, 0.22), gain=0.55)
    add_stereo(buf, 34.0, synth_sub_boom(1.4, 125, 32), gain=0.86)
    tk, step_t, n_t = 34.2, 0.40, 0
    while tk < 38.9:
        add_stereo(buf, tk, synth_clock_tick(rng, accent=(n_t % 2 == 0)), gain=0.55)
        tk += step_t
        step_t = max(0.17, step_t * 0.925)
        n_t += 1

    # Radar 3-2-1 countdown tones
    add_stereo(buf, 41.2, synth_countdown_beep(high=False), gain=0.62)
    add_stereo(buf, 42.3, synth_countdown_beep(high=False), gain=0.68)
    add_stereo(buf, 43.4, synth_countdown_beep(high=True), gain=0.78)
    add_stereo(buf, 44.0, synth_riser(rng, 0.50), gain=0.55)

    # Outro
    add_stereo(buf, 55.0, synth_sub_boom(1.4, 100, 34), gain=0.72)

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
    print(f"V2 Audio mastered -> {out_wav} ({dur}s, 48kHz, -14 LUFS)")


if __name__ == "__main__":
    main()
