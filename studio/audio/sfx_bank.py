#!/usr/bin/env python3
"""
sfx_bank.py — Procedural 48kHz WAV SFX Bank for Chess Edit Studio.
Generates 24 studio-clean WAV files in assets/sfx_studio/:
  wood_move.wav, wood_capture.wav, check_sting.wav, glass_shatter.wav,
  katana_slash.wav, lightning_strike.wav, boss_hp_tick.wav, pin_lock.wav,
  king_topple.wav, sub_drop.wav, whip_whoosh.wav, riser_850ms.wav,
  and combo_01.wav .. combo_12.wav
"""
import os
import numpy as np
import soundfile as sf

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT_DIR = os.path.join(ROOT, "assets", "sfx_studio")
SR = 48000


def norm_save(name: str, sig: np.ndarray, stereo: bool = True, peak: float = 0.90):
    sig = np.nan_to_num(sig.astype(np.float32), nan=0.0, posinf=0.0, neginf=0.0)
    mx = float(np.max(np.abs(sig)))
    if mx > 1e-6:
        sig = sig / mx * peak
    if stereo and sig.ndim == 1:
        sig = np.stack([sig, sig], axis=-1)
    path = os.path.join(OUT_DIR, name)
    sf.write(path, sig, SR, subtype="PCM_16")
    return path


def bp_noise(rng, n: int, win_lo: int, win_hi: int) -> np.ndarray:
    wn = rng.normal(0, 1, n).astype(np.float32)
    k1 = np.hanning(max(3, win_hi)).astype(np.float32)
    k1 /= np.sum(k1)
    k2 = np.hanning(max(5, win_lo)).astype(np.float32)
    k2 /= np.sum(k2)
    return np.convolve(wn, k1, mode="same") - np.convolve(wn, k2, mode="same")


def make_wood(heavier: bool = False, seed: int = 101) -> np.ndarray:
    rng = np.random.default_rng(seed)
    dur = 0.12 if heavier else 0.072
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    f0 = 136.0 if heavier else 218.0
    thud = np.sin(2 * np.pi * f0 * t) * np.exp(-t * (36 if heavier else 62))
    clack = 0.36 * np.sin(2 * np.pi * (f0 * 2.48) * t) * np.exp(-t * 118)
    crackle = bp_noise(rng, n, 11, 3) * np.exp(-t * (95 if heavier else 145))
    return 0.72 * thud + 0.32 * clack + 0.25 * crackle


def make_check_sting() -> np.ndarray:
    dur = 0.22
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    return (
        0.52 * np.sin(2 * np.pi * 698.46 * t)
        + 0.36 * np.sin(2 * np.pi * 1046.5 * t)
        + 0.20 * np.sin(2 * np.pi * 1567.98 * t)
    ) * np.exp(-t * 18)


def make_glass_shatter() -> np.ndarray:
    dur = 0.68
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    rng = np.random.default_rng(303)
    # Initial impact crack + punch
    impact = np.sin(2 * np.pi * (95 + 140 * np.exp(-t * 50)) * t) * np.exp(-t * 28)
    crack = bp_noise(rng, n, 9, 3) * np.exp(-t * 48)
    shimmer = np.zeros((n, 2), dtype=np.float32)
    # Cascading resonant crystal shards scattered in stereo
    for k in range(28):
        delay = 0.008 + rng.uniform(0.0, 0.34)
        i0 = int(delay * SR)
        if i0 >= n:
            continue
        f_shard = rng.uniform(2400, 7600)
        tau = rng.uniform(18, 52)
        pan = rng.uniform(-0.85, 0.85)
        seg_t = np.arange(n - i0, dtype=np.float32) / SR
        grain = (
            np.sin(2 * np.pi * f_shard * seg_t)
            + 0.5 * np.sin(2 * np.pi * (f_shard * 1.41) * seg_t)
        ) * np.exp(-seg_t * tau) * rng.uniform(0.18, 0.55)
        shimmer[i0:, 0] += grain * np.sqrt(0.5 * (1 - pan))
        shimmer[i0:, 1] += grain * np.sqrt(0.5 * (1 + pan))
    base = 0.58 * impact + 0.62 * crack
    return np.stack([base, base], axis=-1) + 0.52 * shimmer


def make_katana_slash() -> np.ndarray:
    dur = 0.36
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    p = t / dur
    rng = np.random.default_rng(407)
    # Sharp high-pass slice sweep + metallic blade shimmer
    slice_noise = bp_noise(rng, n, 15, 3) * np.sin(p * np.pi) ** 0.7 * np.exp(-t * 6.5)
    freq_sweep = 980.0 + 3600.0 * (p ** 0.55)
    blade_ring = (
        0.48 * np.sin(2 * np.pi * np.cumsum(freq_sweep) / SR) * np.exp(-t * 11)
        + 0.36 * np.sin(2 * np.pi * 2420 * t) * np.exp(-t * 16)
        + 0.24 * np.sin(2 * np.pi * 3840 * t) * np.exp(-t * 20)
    )
    mono = 0.70 * slice_noise + 0.65 * blade_ring
    return np.stack([mono, np.roll(mono, 24) * 0.96], axis=-1)


def make_lightning_strike() -> np.ndarray:
    dur = 0.78
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    rng = np.random.default_rng(519)
    # Instant electrical arc snap + forked crackles + rolling sub-thunder
    snap = bp_noise(rng, n, 7, 3) * np.exp(-t * 26)
    crackles = np.zeros(n, dtype=np.float32)
    for _ in range(14):
        idx = int(rng.uniform(0.0, 0.28) * SR)
        m = min(n - idx, int(0.03 * SR))
        if m > 10:
            st = np.arange(m, dtype=np.float32) / SR
            crackles[idx:idx + m] += rng.normal(0, 1, m) * np.exp(-st * 140) * rng.uniform(0.4, 1.0)
    thunder_freq = 44.0 + 75.0 * np.exp(-t * 11)
    thunder = np.sin(2 * np.pi * np.cumsum(thunder_freq) / SR) * np.exp(-t * 3.8)
    rumble = bp_noise(rng, n, 120, 28) * np.exp(-t * 4.2)
    left = 0.65 * snap + 0.45 * crackles + 0.85 * thunder + 0.45 * rumble
    right = 0.65 * snap + 0.45 * np.roll(crackles, 180) + 0.85 * thunder + 0.45 * np.roll(rumble, 95)
    return np.stack([left, right], axis=-1)


def make_boss_hp_tick() -> np.ndarray:
    dur = 0.16
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    rng = np.random.default_rng(611)
    punch = np.sin(2 * np.pi * (95 + 190 * np.exp(-t * 45)) * t) * np.exp(-t * 26)
    arcade = np.sign(np.sin(2 * np.pi * 320 * np.exp(-t * 8) * t)) * 0.25 * np.exp(-t * 34)
    grit = bp_noise(rng, n, 19, 5) * np.exp(-t * 55) * 0.35
    return punch + arcade + grit


def make_pin_lock() -> np.ndarray:
    dur = 0.22
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    c1 = (0.65 * np.sin(2 * np.pi * 1680 * t) + 0.45 * np.sin(2 * np.pi * 2840 * t)) * np.exp(-t * 75)
    t2 = np.maximum(0.0, t - 0.065)
    c2 = np.where(
        t >= 0.065,
        (0.85 * np.sin(2 * np.pi * 2140 * t2) + 0.55 * np.sin(2 * np.pi * 3620 * t2)) * np.exp(-t2 * 60),
        0.0,
    )
    return c1 + c2


def make_king_topple() -> np.ndarray:
    dur = 0.46
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    rng = np.random.default_rng(709)
    sig = np.zeros(n, dtype=np.float32)
    for idx, (dt, freq, amp) in enumerate([(0.0, 148, 0.90), (0.12, 178, 0.55), (0.21, 205, 0.30)]):
        i0 = int(dt * SR)
        seg_t = np.arange(n - i0, dtype=np.float32) / SR
        sig[i0:] += (
            amp * np.sin(2 * np.pi * freq * seg_t) * np.exp(-seg_t * 36)
            + amp * 0.35 * bp_noise(rng, n - i0, 17, 5) * np.exp(-seg_t * 65)
        )
    return sig


def make_sub_drop() -> np.ndarray:
    dur = 0.85
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    rng = np.random.default_rng(808)
    freq = 36.0 + 74.0 * np.exp(-t * 16)
    sub = np.sin(2 * np.pi * np.cumsum(freq) / SR) * np.exp(-t * 4.2)
    punch = bp_noise(rng, n, 11, 3) * np.exp(-t * 68)
    return 0.88 * sub + 0.52 * punch


def make_whip_whoosh() -> np.ndarray:
    dur = 0.24
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    p = t / dur
    rng = np.random.default_rng(912)
    air = bp_noise(rng, n, 25, 5) * (np.sin(p * np.pi) ** 1.2)
    tone = np.sin(2 * np.pi * np.cumsum(260 + 920 * p ** 1.4) / SR) * (np.sin(p * np.pi) ** 1.6) * 0.28
    left = air + tone
    right = np.roll(air, 60) + tone
    return np.stack([left, right], axis=-1)


def make_riser_850ms() -> np.ndarray:
    dur = 0.85
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    p = t / dur
    rng = np.random.default_rng(991)
    freq = 120.0 + 520.0 * (p ** 2.2)
    phase = 2 * np.pi * np.cumsum(freq) / SR
    tone = (0.58 * np.sin(phase) + 0.26 * np.sin(phase * 1.5)) * (p ** 1.9)
    whoosh = bp_noise(rng, n, 15, 4) * (p ** 2.4) * 0.48
    fade_n = int(0.015 * SR)
    env = np.ones(n, dtype=np.float32)
    env[-fade_n:] = np.linspace(1.0, 0.0, fade_n)
    return (tone + whoosh) * env


def make_combo_chime(step_idx: int) -> np.ndarray:
    # Pitch-ascending bright scale (C5 pentatonic/major climb across 12 hits!)
    semitones = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26]
    semi = semitones[min(step_idx, len(semitones) - 1)]
    f0 = 523.251 * (2.0 ** (semi / 12.0))
    dur = 0.28
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    sig = (
        0.65 * np.sin(2 * np.pi * f0 * t) * np.exp(-t * 14)
        + 0.30 * np.sin(2 * np.pi * (f0 * 2.0) * t) * np.exp(-t * 22)
        + 0.16 * np.sin(2 * np.pi * (f0 * 3.01) * t) * np.exp(-t * 32)
    )
    attack = np.minimum(1.0, t / 0.004)
    return sig * attack


def make_clock_tick() -> np.ndarray:
    dur = 0.055
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    rng = np.random.default_rng(1105)
    body = np.sin(2 * np.pi * 1180 * t) * np.exp(-t * 145)
    click = np.sin(2 * np.pi * 2740 * t) * np.exp(-t * 210)
    transient = bp_noise(rng, n, 9, 3) * np.exp(-t * 190)
    return 0.62 * body + 0.45 * click + 0.35 * transient


def make_promotion_chime() -> np.ndarray:
    dur = 0.56
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    # Regal D-minor / octave brass-bell swell (fits Vivaldi Summer Presto in G/D minor cleanly)
    freqs = [587.33, 880.00, 1174.66, 1760.00]
    sig = np.zeros(n, dtype=np.float32)
    for idx, f0 in enumerate(freqs):
        tau = 5.2 + idx * 1.4
        sig += (0.55 / (1 + idx * 0.45)) * np.sin(2 * np.pi * f0 * t) * np.exp(-t * tau)
    atk = np.minimum(1.0, t / 0.012)
    return sig * atk


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    files = []
    files.append(norm_save("wood_move.wav", make_wood(heavier=False, seed=101), stereo=False, peak=0.88))
    files.append(norm_save("wood_capture.wav", make_wood(heavier=True, seed=202), stereo=False, peak=0.90))
    files.append(norm_save("check_sting.wav", make_check_sting(), stereo=False, peak=0.88))
    files.append(norm_save("glass_shatter.wav", make_glass_shatter(), stereo=True, peak=0.92))
    files.append(norm_save("katana_slash.wav", make_katana_slash(), stereo=True, peak=0.90))
    files.append(norm_save("lightning_strike.wav", make_lightning_strike(), stereo=True, peak=0.92))
    files.append(norm_save("boss_hp_tick.wav", make_boss_hp_tick(), stereo=False, peak=0.88))
    files.append(norm_save("pin_lock.wav", make_pin_lock(), stereo=False, peak=0.88))
    files.append(norm_save("king_topple.wav", make_king_topple(), stereo=False, peak=0.90))
    files.append(norm_save("sub_drop.wav", make_sub_drop(), stereo=False, peak=0.92))
    files.append(norm_save("whip_whoosh.wav", make_whip_whoosh(), stereo=True, peak=0.88))
    files.append(norm_save("riser_850ms.wav", make_riser_850ms(), stereo=False, peak=0.88))
    files.append(norm_save("clock_tick.wav", make_clock_tick(), stereo=False, peak=0.86))
    files.append(norm_save("promotion_chime.wav", make_promotion_chime(), stereo=False, peak=0.90))
    for i in range(12):
        files.append(norm_save(f"combo_{i + 1:02d}.wav", make_combo_chime(i), stereo=False, peak=0.88))
    print(f"Generated {len(files)} procedural SFX WAV files in {OUT_DIR}")


if __name__ == "__main__":
    main()
