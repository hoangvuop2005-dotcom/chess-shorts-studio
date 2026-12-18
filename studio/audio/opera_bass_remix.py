#!/usr/bin/env python3
"""
studio/audio/opera_bass_remix.py
Creates an original, 100% copyright-safe Mozart Requiem x 90 BPM Orchestral Trap/Phonk Remix
tailored specifically to Game 13 (57.80s), matched in structural energy arc to viral Game 12 edits:
  - 0.000s -  5.333s (Bars 1-2):   Haunting filtered Lacrimosa choir intro + sub hits + riser
  - 5.333s - 24.000s (Bars 3-9):   Dies Irae urgent orchestra + 90 BPM Phonk kick/snare/hats + D-minor 808
  - 24.000s - 27.333s (Dip):       Filtered atmospheric pause (39-minute think clock tension)
  - 27.333s - 32.000s (Return):    Dies Irae beat re-entry driving into endgame crisis
  - 32.000s - 40.000s (Bars 13-15): 8.0s Lacrimosa Vocals-Only Breakdown -> snare crescendo -> 80ms silence
  - 40.000s - 57.800s (Bars 16+):  Dies Irae "DIES IRAE!" Fortissimo Slam + Heavy 808 Drop + Draw Resolve

Outputs:
  - assets/music/remixes/mozart_requiem_bass_58s.mp3
  - out/game13_opera_bass_beats.json
"""
import json
import math
import os
import subprocess
import numpy as np
import soundfile as sf
from scipy import signal

SR = 48000
DUR = 57.80
TOTAL_SAMPLES = int(round(DUR * SR))
BPM = 90.0
BEAT_SEC = 60.0 / BPM          # 0.666667s
BAR_SEC = BEAT_SEC * 4.0       # 2.666667s

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
LACRIMOSA_PATH = os.path.join(REPO_ROOT, "assets/music/classical/mozart_requiem_lacrimosa_pd.flac")
DIES_IRAE_PATH = os.path.join(REPO_ROOT, "assets/music/classical/mozart_requiem_dies_irae_pd.flac")
OUT_DIR_AUDIO = os.path.join(REPO_ROOT, "assets/music/remixes")
OUT_MP3 = os.path.join(OUT_DIR_AUDIO, "mozart_requiem_bass_58s.mp3")
OUT_WAV_TMP = "/tmp/mozart_requiem_bass_58s_raw.wav"
OUT_BEATS_JSON = os.path.join(REPO_ROOT, "out/game13_opera_bass_beats.json")


def load_resampled_stereo(path):
    y, src_sr = sf.read(path, dtype="float64")
    if y.ndim == 1:
        y = np.stack([y, y], axis=1)
    if src_sr != SR:
        g = math.gcd(src_sr, SR)
        y = signal.resample_poly(y, SR // g, src_sr // g, axis=0)
    return y


def extract_phrase(src, src_start_s, out_dur_s, fade_in_s=0.12, fade_out_s=0.18):
    n = int(round(out_dur_s * SR))
    i0 = int(round(src_start_s * SR))
    if i0 + n <= len(src):
        seg = src[i0:i0 + n].copy()
    else:
        seg = np.zeros((n, 2), dtype="float64")
        avail = max(0, len(src) - i0)
        if avail > 0:
            seg[:avail] = src[i0:i0 + avail]
    # Normalize RMS moderately so classical stems sit evenly before mixing
    rms = float(np.sqrt(np.mean(seg ** 2))) + 1e-8
    seg = seg * (0.14 / rms)
    fi = min(n // 2, int(round(fade_in_s * SR)))
    fo = min(n // 2, int(round(fade_out_s * SR)))
    if fi > 0:
        seg[:fi] *= np.linspace(0.0, 1.0, fi)[:, None]
    if fo > 0:
        seg[-fo:] *= np.linspace(1.0, 0.0, fo)[:, None]
    return seg


def butter_hp(y, cutoff_hz, order=4):
    sos = signal.butter(order, cutoff_hz, btype="highpass", fs=SR, output="sos")
    return signal.sosfilt(sos, y, axis=0)


def butter_lp(y, cutoff_hz, order=4):
    sos = signal.butter(order, min(cutoff_hz, SR * 0.45), btype="lowpass", fs=SR, output="sos")
    return signal.sosfilt(sos, y, axis=0)


def butter_bp(y, lo_hz, hi_hz, order=3):
    sos = signal.butter(order, [lo_hz, min(hi_hz, SR * 0.45)], btype="bandpass", fs=SR, output="sos")
    return signal.sosfilt(sos, y, axis=0)


def widen_stereo(y, width=1.18):
    mid = 0.5 * (y[:, 0] + y[:, 1])
    side = 0.5 * (y[:, 0] - y[:, 1]) * width
    return np.stack([mid + side, mid - side], axis=1)


def synth_kick(dur=0.22):
    n = int(round(dur * SR))
    t = np.arange(n) / SR
    freq = 44.0 + 125.0 * np.exp(-t / 0.022)
    phase = 2.0 * np.pi * np.cumsum(freq) / SR
    body = np.sin(phase) * np.exp(-t / 0.068)
    click = np.tanh(np.sin(2 * np.pi * 1650.0 * t) * 2.5) * np.exp(-t / 0.0032) * 0.35
    k = np.tanh((body + click) * 1.85) * 0.92
    fade = int(0.012 * SR)
    k[-fade:] *= np.linspace(1.0, 0.0, fade)
    return k


def synth_snare_clap(dur=0.24, rng=None):
    if rng is None:
        rng = np.random.default_rng(1337)
    n = int(round(dur * SR))
    t = np.arange(n) / SR
    body = np.sin(2 * np.pi * (188.0 + 45.0 * np.exp(-t / 0.012)) * t) * np.exp(-t / 0.045) * 0.55
    noise = rng.standard_normal(n)
    # Tight bandpass snap + triple clap burst
    snap_env = np.zeros(n)
    for d_ms, w in [(0.0, 0.7), (0.011, 0.8), (0.021, 1.0)]:
        idx = int(d_ms * SR)
        if idx < n:
            tn = np.maximum(0.0, t[idx:] - d_ms)
            snap_env[idx:] += w * np.exp(-tn / 0.042)
    snap = butter_bp(noise[:, None], 1150.0, 7200.0)[:, 0] * snap_env * 0.42
    # Stereo slightly wider on clap tail
    l = np.tanh((body + snap * 1.02 + butter_bp(rng.standard_normal(n)[:, None], 1800, 9500)[:, 0] * np.exp(-t / 0.055) * 0.25) * 1.45)
    r = np.tanh((body + snap * 0.98 + butter_bp(rng.standard_normal(n)[:, None], 1800, 9500)[:, 0] * np.exp(-t / 0.055) * 0.25) * 1.45)
    st = np.stack([l, r], axis=1) * 0.78
    fade = int(0.015 * SR)
    st[-fade:] *= np.linspace(1.0, 0.0, fade)[:, None]
    return st


def synth_hihat(dur=0.055, open_hat=False, rng=None):
    if rng is None:
        rng = np.random.default_rng(77)
    n = int(round((0.14 if open_hat else dur) * SR))
    t = np.arange(n) / SR
    noise = rng.standard_normal(n)
    metallic = sum(np.sign(np.sin(2 * np.pi * f * t)) for f in (3120, 4490, 6210, 8180)) * 0.12
    raw = (noise * 0.65 + metallic * 0.35)[:, None]
    filt = butter_hp(butter_lp(raw, 13800.0), 6800.0)[:, 0]
    decay = 0.048 if open_hat else 0.015
    env = np.exp(-t / decay)
    env[:int(0.0012 * SR)] *= np.linspace(0.0, 1.0, int(0.0012 * SR))
    return (filt * env * (0.34 if open_hat else 0.28))


def synth_808(freq_hz, dur_s, drive=2.2, amp=0.72):
    n = max(64, int(round(dur_s * SR)))
    t = np.arange(n) / SR
    f = freq_hz + 34.0 * np.exp(-t / 0.020)
    phase = 2.0 * np.pi * np.cumsum(f) / SR
    sub = np.sin(phase)
    # Add subtle 2nd + 3rd harmonic warmth via asymmetric saturation so mobile speakers feel it
    sat = np.tanh((sub + 0.18 * np.sin(2.0 * phase) + 0.06 * sub * sub) * drive) / np.tanh(drive)
    env = np.ones(n)
    atk = min(n // 4, int(0.006 * SR))
    rel = min(n // 2, int(0.09 * SR))
    if atk > 0:
        env[:atk] = np.linspace(0.0, 1.0, atk)
    if rel > 0:
        env[-rel:] *= np.linspace(1.0, 0.0, rel)
    env *= np.exp(-t / max(0.32, dur_s * 0.72))
    return (sat * env * amp)


def synth_riser(dur_s=2.6, amp=0.35, rng=None):
    if rng is None:
        rng = np.random.default_rng(42)
    n = int(round(dur_s * SR))
    t = np.arange(n) / SR
    p = t / dur_s
    # Swept stereo noise + rising choir octave shimmer
    noise = rng.standard_normal((n, 2))
    # Dynamic filter approximation: bank blend LPF->BPF upward sweep via overlapping windows
    shimmer = (
        np.sin(2 * np.pi * (146.83 * (1.0 + p)) * t)[:, None] * 0.18
        + np.sin(2 * np.pi * (293.66 * (1.0 + 0.5 * p)) * t)[:, None] * 0.12
    )
    sw = butter_hp(noise, 700.0) * 0.25 + butter_bp(noise, 1800.0, 8200.0) * (p[:, None] ** 1.5) * 0.55
    env = (p ** 2.2)[:, None] * amp
    out = (sw + shimmer * (p[:, None] ** 1.8)) * env
    fo = int(0.025 * SR)
    out[-fo:] *= np.linspace(1.0, 0.0, fo)[:, None]
    return out


def place_mono(buf, sig, t_sec, gain=1.0, pan=0.0):
    i0 = int(round(t_sec * SR))
    if i0 >= len(buf):
        return
    sig_cut = sig[:min(len(sig), len(buf) - i0)]
    lg = gain * math.cos((pan + 1.0) * math.pi / 4.0) * math.sqrt(2) * 0.707
    rg = gain * math.sin((pan + 1.0) * math.pi / 4.0) * math.sqrt(2) * 0.707
    buf[i0:i0 + len(sig_cut), 0] += sig_cut * lg
    buf[i0:i0 + len(sig_cut), 1] += sig_cut * rg


def place_stereo(buf, sig, t_sec, gain=1.0):
    i0 = int(round(t_sec * SR))
    if i0 >= len(buf):
        return
    n = min(len(sig), len(buf) - i0)
    buf[i0:i0 + n] += sig[:n] * gain


def main():
    os.makedirs(OUT_DIR_AUDIO, exist_ok=True)
    os.makedirs(os.path.dirname(OUT_BEATS_JSON), exist_ok=True)
    rng = np.random.default_rng(202613)

    print("Loading public-domain Mozart Requiem FLAC stems...")
    lacrimosa = load_resampled_stereo(LACRIMOSA_PATH)
    dies_irae = load_resampled_stereo(DIES_IRAE_PATH)

    orch_bed = np.zeros((TOTAL_SAMPLES, 2), dtype="float64")
    drum_bus = np.zeros((TOTAL_SAMPLES, 2), dtype="float64")
    bass_bus = np.zeros((TOTAL_SAMPLES, 2), dtype="float64")
    fx_bus = np.zeros((TOTAL_SAMPLES, 2), dtype="float64")
    duck_env = np.ones(TOTAL_SAMPLES, dtype="float64")

    # ------------------------------------------------------------------
    # 1. ORCHESTRAL BED (Lacrimosa + Dies Irae stitched cleanly)
    # ------------------------------------------------------------------
    # 0.000 - 5.333s: Haunting Lacrimosa choir entrance (16.1s -> 21.433s), soft warm tone
    intro_lac = extract_phrase(lacrimosa, 16.10, 5.40, fade_in_s=0.18, fade_out_s=0.18)
    intro_lac = widen_stereo(butter_lp(butter_hp(intro_lac, 75.0), 5800.0), 1.15)
    place_stereo(orch_bed, intro_lac, 0.000, gain=0.82)

    # 5.333 - 32.000s: Dies Irae urgent driving phrase starting at 11.40s -> natural Mozart quiet strings (30.1..33.5s)
    # align right inside our 24.0..27.33s clock dip, and 34.4s choir reprise hits beat re-entry at 27.333s!
    groove_di = extract_phrase(dies_irae, 11.40, 26.75, fade_in_s=0.06, fade_out_s=0.22)
    groove_di = widen_stereo(butter_hp(groove_di, 165.0), 1.16)
    place_stereo(orch_bed, groove_di, 5.333, gain=0.88)

    # Filter/dip the 24.000s - 27.333s clock pause subtly on orchestra
    i_dip0, i_dip1 = int(24.000 * SR), int(27.333 * SR)
    dip_ramp = np.ones(i_dip1 - i_dip0)
    r_n = int(0.18 * SR)
    dip_ramp[:r_n] = np.linspace(1.0, 0.56, r_n)
    dip_ramp[r_n:-r_n] = 0.56
    dip_ramp[-r_n:] = np.linspace(0.56, 1.0, r_n)
    orch_bed[i_dip0:i_dip1] = (
        0.42 * orch_bed[i_dip0:i_dip1]
        + 0.58 * butter_lp(orch_bed[i_dip0:i_dip1], 1150.0)
    ) * dip_ramp[:, None]

    # 32.000 - 39.920s: 8s Lacrimosa Vocals-Only Pre-Drop Breakdown (chromatic choral climb 51.00s -> 58.92s)
    # Lower gain into 32s so the 40.000s drop jumps with maximum ~2x RMS contrast!
    brk_lac = extract_phrase(lacrimosa, 51.00, 7.92, fade_in_s=0.16, fade_out_s=0.03)
    brk_lac = widen_stereo(butter_hp(brk_lac, 95.0), 1.24)
    swell = np.linspace(0.58, 1.06, len(brk_lac))[:, None]
    place_stereo(orch_bed, brk_lac * swell, 32.000, gain=0.76)

    # 40.000 - 55.600s: CLIMAX DROP -> Monumental "DIES IRAE! DIES ILLA!" (0.85s -> 16.45s)
    drop_di = extract_phrase(dies_irae, 0.85, 15.80, fade_in_s=0.012, fade_out_s=0.55)
    drop_di = widen_stereo(butter_hp(drop_di, 165.0), 1.22)
    place_stereo(orch_bed, drop_di, 40.000, gain=1.12)

    # 55.100 - 57.800s: Regal Lacrimosa final resolve cadence (62.30s -> 65.00s) fade tail
    out_lac = extract_phrase(lacrimosa, 62.30, 2.70, fade_in_s=0.45, fade_out_s=0.65)
    out_lac = widen_stereo(butter_lp(butter_hp(out_lac, 80.0), 6500.0), 1.12)
    place_stereo(orch_bed, out_lac, 55.100, gain=0.75)

    # ------------------------------------------------------------------
    # 2. 90 BPM TRAP/PHONK DRUMS & D-MINOR 808 SUB-BASS
    # ------------------------------------------------------------------
    kick = synth_kick()
    snare = synth_snare_clap(rng=rng)
    hat_c = synth_hihat(open_hat=False, rng=rng)
    hat_o = synth_hihat(open_hat=True, rng=rng)

    # D-minor harmonic progression (D1=36.71, Bb0_sub/Bb1=58.27, G1=49.00, A1=55.00, C1_mid=65.41)
    # Using Bb1 (58.27Hz), G1 (49.00Hz), A1 (55.00Hz), D1 (36.71Hz) keeps sub tight and audible on all speakers
    bar_notes = [36.71, 58.27, 49.00, 55.00]
    kick_times = []

    def add_kick(t_s, g=1.0, duck_depth=0.48):
        if t_s < 0 or t_s >= DUR:
            return
        place_mono(drum_bus, kick, t_s, gain=g, pan=0.0)
        kick_times.append(t_s)
        # Sidechain envelope on orchestra
        idx = int(round(t_s * SR))
        dl = min(int(0.14 * SR), TOTAL_SAMPLES - idx)
        if dl > 0:
            tr = np.arange(dl) / SR
            curve = 1.0 - duck_depth * np.exp(-tr / 0.048)
            duck_env[idx:idx + dl] = np.minimum(duck_env[idx:idx + dl], curve)

    # Intro 2 cinematic sub/impact booms (0.000s & 2.667s)
    place_mono(bass_bus, synth_808(36.71, 1.85, drive=1.9, amp=0.68), 0.000)
    place_mono(bass_bus, synth_808(55.00, 1.85, drive=1.9, amp=0.65), BAR_SEC)
    add_kick(0.000, g=0.82, duck_depth=0.30)
    add_kick(BAR_SEC, g=0.72, duck_depth=0.25)
    # Soft pre-groove snare pickup before 5.333s
    place_stereo(drum_bus, snare, 5.000, gain=0.42)
    place_stereo(fx_bus, synth_riser(2.2, amp=0.22, rng=rng), 3.12)

    # Active drum bars helper
    def render_groove_bar(bar_idx, intense=False):
        t0 = bar_idx * BAR_SEC
        note = bar_notes[(bar_idx - 2) % len(bar_notes)]
        # Beats: 0, 1, 2, 3 (beat = 0.6667s)
        # Kicks: 0, 1.5, 2.0 (+ 0.75 & 3.5 when intense)
        add_kick(t0 + 0.000, g=1.00 if intense else 0.92, duck_depth=0.52 if intense else 0.42)
        if intense:
            add_kick(t0 + 0.75 * BEAT_SEC, g=0.68, duck_depth=0.25)
        add_kick(t0 + 1.50 * BEAT_SEC, g=0.84, duck_depth=0.32)
        add_kick(t0 + 2.00 * BEAT_SEC, g=0.96 if intense else 0.90, duck_depth=0.48 if intense else 0.40)
        if intense and (bar_idx % 2 == 1):
            add_kick(t0 + 3.50 * BEAT_SEC, g=0.76, duck_depth=0.28)

        # Snares on beats 1 and 3 (90 BPM Phonk slam)
        place_stereo(drum_bus, snare, t0 + 1.00 * BEAT_SEC, gain=0.92 if intense else 0.80)
        place_stereo(drum_bus, snare, t0 + 3.00 * BEAT_SEC, gain=0.96 if intense else 0.84)

        # 808 pattern synchronized to kick notes
        b808_d = 0.70 if intense else 0.58
        place_mono(bass_bus, synth_808(note, BEAT_SEC * 1.35, drive=2.6 if intense else 2.1, amp=b808_d), t0 + 0.000)
        place_mono(bass_bus, synth_808(note * (1.0 if intense else 1.0), BEAT_SEC * 0.45, drive=2.3, amp=b808_d * 0.86), t0 + 1.50 * BEAT_SEC)
        fifth = note * (1.5 if note < 45 else 0.749)  # A1 or low Bb/G turnaround
        place_mono(bass_bus, synth_808(note if bar_idx % 2 == 0 else fifth, BEAT_SEC * 1.40, drive=2.6 if intense else 2.1, amp=b808_d * 0.95), t0 + 2.00 * BEAT_SEC)

        # Hi-hats: steady 8ths + 16th trap rolls on turnaround beat 3.5
        for eighth in range(8):
            ht = t0 + eighth * (BEAT_SEC * 0.5)
            is_open = (eighth == 7 and intense)
            vel = 0.72 if eighth % 2 == 0 else 0.48
            place_mono(drum_bus, hat_o if is_open else hat_c, ht, gain=vel * (1.0 if intense else 0.85), pan=0.14 if eighth % 2 else -0.10)
        if intense:
            # 32nd/16th phonk hi-hat stutter into beat 2 or bar end
            for k in range(3):
                place_mono(drum_bus, hat_c, t0 + 1.625 * BEAT_SEC + k * (BEAT_SEC / 8.0), gain=0.45 + 0.08 * k, pan=-0.18 + 0.18 * k)
            if bar_idx % 2 == 1:
                for k in range(4):
                    place_mono(drum_bus, hat_c, t0 + 3.50 * BEAT_SEC + k * (BEAT_SEC / 8.0), gain=0.48 + 0.07 * k, pan=0.20)

    # Groove Part A: Bars 2..8 (5.333s -> 24.000s)
    for b in range(2, 9):
        render_groove_bar(b, intense=False)

    # Brief Think Clock Dip (24.000s -> 27.333s): Deep sparse sub heartbeats only!
    place_mono(bass_bus, synth_808(36.71, 1.50, drive=1.6, amp=0.50), 24.000)
    place_mono(bass_bus, synth_808(49.00, 1.40, drive=1.6, amp=0.46), 25.333)
    place_mono(drum_bus, hat_c, 26.000, gain=0.35, pan=0.0)
    place_mono(drum_bus, hat_c, 26.333, gain=0.42, pan=0.1)
    place_stereo(drum_bus, snare, 26.667, gain=0.62)
    place_stereo(fx_bus, synth_riser(1.3, amp=0.22, rng=rng), 26.000)

    # Groove Re-entry (27.333s -> 32.000s): Full drive bars
    # Align cleanly to bar grid: 27.333 = 10.25 bars -> play strong beat cycle 27.333..31.92
    for t_beat, is_snare, is_k, note in [
        (27.333, False, True, 36.71),
        (28.000, True,  False, 0),
        (28.333, False, True, 58.27),
        (28.667, False, True, 58.27),
        (29.333, True,  False, 0),
        (30.000, False, True, 49.00),
        (30.667, True,  False, 0),
        (31.000, False, True, 55.00),
        (31.333, False, True, 55.00),
    ]:
        if is_k:
            add_kick(t_beat, g=0.92, duck_depth=0.42)
        if note > 0:
            place_mono(bass_bus, synth_808(note, 0.55, drive=2.2, amp=0.60), t_beat)
        if is_snare:
            place_stereo(drum_bus, snare, t_beat, gain=0.84)
    for t_h in np.arange(27.333, 31.85, BEAT_SEC * 0.5):
        place_mono(drum_bus, hat_c, float(t_h), gain=0.52, pan=0.12)

    # Breakdown 8s (32.000s -> 40.000s): Heartbeat sub pulses -> Snare riser -> 80ms silence pocket!
    place_mono(bass_bus, synth_808(36.71, 2.20, drive=1.5, amp=0.42), 32.000)
    place_mono(bass_bus, synth_808(49.00, 2.20, drive=1.5, amp=0.40), 34.667)
    place_mono(bass_bus, synth_808(55.00, 2.20, drive=1.6, amp=0.42), 37.333)
    # Escalating snare riser 37.333s -> 39.880s before 80ms total silence (39.920..40.000)
    riser_snare_grid = [
        (37.333, 0.28), (37.667, 0.32), (38.000, 0.38), (38.333, 0.44),
        (38.667, 0.50), (38.833, 0.52), (39.000, 0.56), (39.167, 0.60),
        (39.333, 0.66), (39.444, 0.70), (39.555, 0.74), (39.667, 0.78),
        (39.750, 0.82), (39.833, 0.86),
    ]
    for st_t, sg in riser_snare_grid:
        place_stereo(drum_bus, snare, st_t, gain=sg)
    place_stereo(fx_bus, synth_riser(2.58, amp=0.38, rng=rng), 37.333)

    # Hard 80ms silence gate (39.920s -> 40.000s) right before the 40.000s drop!
    i_s0, i_s1 = int(39.915 * SR), int(39.998 * SR)
    for bus in (orch_bed, drum_bus, bass_bus, fx_bus):
        bus[i_s0:i_s1] *= 0.04
    duck_env[i_s0:i_s1] = 1.0

    # Climax Drop! Bars 15..20 (40.000s -> 55.600s): Full Dies Irae Phonk Destruction
    # Bar 15 starts exact at 15 * 2.66667s = 40.000s!
    # Also Bar 17 starts at 45.3333s (56. Qxd1 3D Hero!), Bar 19.5 = 52.000s (69. Kf2 Draw Slam!)
    for b in range(15, 20):
        render_groove_bar(b, intense=True)

    # Extra beat hits inside 53.333s -> 55.000s + Draw Resolve sub chord at 52.000s & 55.100s
    add_kick(52.000, g=1.04, duck_depth=0.55)
    place_mono(bass_bus, synth_808(36.71, 2.20, drive=2.6, amp=0.76), 52.000)
    add_kick(53.333, g=0.88, duck_depth=0.38)
    place_stereo(drum_bus, snare, 54.000, gain=0.82)
    add_kick(54.667, g=0.82, duck_depth=0.35)
    # Final deep D1 tonic sub resonance decaying softly into end
    place_mono(bass_bus, synth_808(36.71, 2.50, drive=1.5, amp=0.45), 55.100)

    # Apply orchestra sidechain ducking & sum all stems
    orch_ducked = orch_bed * duck_env[:, None]
    mix = orch_ducked * 0.92 + drum_bus * 0.95 + bass_bus * 0.95 + fx_bus * 0.85

    # Clean gentle fade in 15ms + outro fade 55.8s -> 57.8s
    fi = int(0.015 * SR)
    mix[:fi] *= np.linspace(0.0, 1.0, fi)[:, None]
    fo0 = int(55.80 * SR)
    mix[fo0:] *= np.linspace(1.0, 0.0, TOTAL_SAMPLES - fo0)[:, None]

    # Gentle bus glue soft-clipping before FFmpeg loudnorm
    mix = np.tanh(mix * 1.15) * 0.86

    sf.write(OUT_WAV_TMP, mix, SR, subtype="PCM_24")

    # 2-pass FFmpeg loudnorm to crisp -14 LUFS / -1.5 dBTP stereo 320kbps MP3
    cmd = [
        "ffmpeg", "-y", "-i", OUT_WAV_TMP,
        "-af", "loudnorm=I=-14.0:TP=-1.5:LRA=9.0",
        "-ar", str(SR), "-ac", "2", "-c:a", "libmp3lame", "-b:a", "320k",
        OUT_MP3,
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    if os.path.exists(OUT_WAV_TMP):
        os.remove(OUT_WAV_TMP)

    # Build beat-map JSON aligned to exact 90.0 BPM grid
    beats = [round(b * BEAT_SEC, 4) for b in range(int(DUR / BEAT_SEC) + 1) if b * BEAT_SEC <= DUR]
    beats_doc = {
        "track": "assets/music/remixes/mozart_requiem_bass_58s.mp3",
        "title": "Mozart Requiem x 90 BPM Orchestral Phonk Remix (Original Derivative from Public Domain Krips Recording)",
        "windowStartSec": 0.0,
        "duration": DUR,
        "bpm": BPM,
        "beatSec": round(BEAT_SEC, 6),
        "barSec": round(BAR_SEC, 6),
        "phases": [
            {"name": "intro_lacrimosa", "tStart": 0.000, "tEnd": 5.333},
            {"name": "dies_irae_groove", "tStart": 5.333, "tEnd": 24.000},
            {"name": "think_clock_dip", "tStart": 24.000, "tEnd": 27.333},
            {"name": "dies_irae_return", "tStart": 27.333, "tEnd": 32.000},
            {"name": "opera_breakdown_8s", "tStart": 32.000, "tEnd": 40.000},
            {"name": "dies_irae_drop", "tStart": 40.000, "tEnd": 57.800},
        ],
        "drops": [5.3333, 27.3333, 40.0000, 45.3333, 52.0000],
        "beats": beats,
    }
    with open(OUT_BEATS_JSON, "w") as f:
        json.dump(beats_doc, f, indent=2)

    print(f"Generated {OUT_MP3} and {OUT_BEATS_JSON} ({len(beats)} beats @ {BPM} BPM)")


if __name__ == "__main__":
    main()
