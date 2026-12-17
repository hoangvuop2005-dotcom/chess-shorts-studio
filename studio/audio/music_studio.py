#!/usr/bin/env python3
"""
music_studio.py — Synthesizes 3 Public-Domain Classical & Phonk Edit Arrangements (48kHz stereo WAV)
with matching exact beat/drop JSON maps in assets/music/studio/:
1. fur_elise_edit.wav (+ _beats.json): Beethoven Fur Elise @ 132 BPM trap-cinematic remix
2. vivaldi_winter_boss.wav (+ _beats.json): Vivaldi Winter Allegro @ 140 BPM boss-hunt baroque epic
3. dark_phonk_pulse.wav (+ _beats.json): Original dark phonk cowbell + 808 @ 134 BPM
"""
import json
import os
import numpy as np
import soundfile as sf

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT_DIR = os.path.join(ROOT, "assets", "music", "studio")
SR = 48000

NOTE_NAMES = {"C": 0, "C#": 1, "Db": 1, "D": 2, "D#": 3, "Eb": 3, "E": 4, "F": 5, "F#": 6, "Gb": 6,
              "G": 7, "G#": 8, "Ab": 8, "A": 9, "A#": 10, "Bb": 10, "B": 11}


def midi_to_hz(midi: int) -> float:
    return 440.0 * (2.0 ** ((midi - 69) / 12.0))


def note_hz(name: str) -> float:
    if name in ("R", "-"):
        return 0.0
    if len(name) >= 3 and name[1] in ("#", "b"):
        pc, octv = name[:2], int(name[2:])
    else:
        pc, octv = name[0], int(name[1:])
    return midi_to_hz((octv + 1) * 12 + NOTE_NAMES[pc])


def add_mono(buf: np.ndarray, sig: np.ndarray, t_sec: float, gain: float = 1.0, pan: float = 0.0):
    i0 = int(round(t_sec * SR))
    if i0 < 0 or i0 >= len(buf):
        return
    i1 = min(len(buf), i0 + len(sig))
    seg = sig[: i1 - i0] * gain
    buf[i0:i1, 0] += seg * np.sqrt(0.5 * (1 - pan))
    buf[i0:i1, 1] += seg * np.sqrt(0.5 * (1 + pan))


def synth_piano_note(freq: float, dur: float, bright: float = 1.0) -> np.ndarray:
    if freq <= 0:
        return np.zeros(1, dtype=np.float32)
    n = int(SR * (dur + 0.35))
    t = np.linspace(0, dur + 0.35, n, endpoint=False)
    attack = np.minimum(1.0, t / 0.006)
    dec = np.exp(-t * 3.8)
    s = (
        0.65 * np.sin(2 * np.pi * freq * t)
        + 0.32 * bright * np.sin(2 * np.pi * freq * 2.001 * t) * np.exp(-t * 2.2)
        + 0.16 * bright * np.sin(2 * np.pi * freq * 3.003 * t) * np.exp(-t * 4.5)
        + 0.08 * bright * np.sin(2 * np.pi * freq * 4.006 * t) * np.exp(-t * 7.0)
    )
    return (s * attack * dec).astype(np.float32)


def synth_string_note(freq: float, dur: float) -> np.ndarray:
    if freq <= 0:
        return np.zeros(1, dtype=np.float32)
    n = int(SR * (dur + 0.14))
    t = np.linspace(0, dur + 0.14, n, endpoint=False)
    att = np.minimum(1.0, t / 0.014)
    rel = np.minimum(1.0, np.maximum(0.0, (dur + 0.14 - t) / 0.12))
    vib = 1.0 + 0.0025 * np.sin(2 * np.pi * 5.6 * t)
    s = np.zeros(n, dtype=np.float32)
    for k in range(1, 7):
        s += (1.0 / (k ** 1.15)) * np.sin(2 * np.pi * freq * k * vib * t)
    return (s * att * rel * 0.48).astype(np.float32)


def synth_cowbell_note(freq: float, dur: float = 0.24) -> np.ndarray:
    if freq <= 0:
        return np.zeros(1, dtype=np.float32)
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    sq1 = np.tanh(2.5 * np.sin(2 * np.pi * freq * t))
    sq2 = np.tanh(2.5 * np.sin(2 * np.pi * (freq * 1.48) * t))
    env = np.minimum(1.0, t / 0.003) * np.exp(-t * 14.0)
    return ((0.62 * sq1 + 0.38 * sq2) * env).astype(np.float32)


def synth_kick(heavy: bool = False) -> np.ndarray:
    dur = 0.28 if heavy else 0.20
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    f = (44.0 if heavy else 50.0) + 120.0 * np.exp(-t * 38.0)
    body = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * (8.5 if heavy else 12.5))
    click = np.sin(2 * np.pi * 1800 * t) * np.exp(-t * 160) * 0.22
    return np.tanh((body + click) * 1.35).astype(np.float32)


def synth_snare(seed: int = 12) -> np.ndarray:
    dur = 0.19
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    rng = np.random.default_rng(seed)
    wn = rng.normal(0, 1, n).astype(np.float32)
    k1 = np.hanning(5) / np.sum(np.hanning(5))
    k2 = np.hanning(19) / np.sum(np.hanning(19))
    crisp = (np.convolve(wn, k1, mode="same") - np.convolve(wn, k2, mode="same")) * np.exp(-t * 22)
    tone = np.sin(2 * np.pi * 195 * t) * np.exp(-t * 28) * 0.48
    return (0.72 * crisp + tone).astype(np.float32)


def synth_hat(closed: bool = True, seed: int = 44) -> np.ndarray:
    dur = 0.055 if closed else 0.16
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    rng = np.random.default_rng(seed)
    wn = rng.normal(0, 1, n).astype(np.float32)
    hi = wn - np.convolve(wn, np.hanning(9) / np.sum(np.hanning(9)), mode="same")
    return (hi * np.exp(-t * (75 if closed else 20)) * 0.45).astype(np.float32)


def synth_sub808(freq: float, dur: float) -> np.ndarray:
    n = int(SR * dur)
    t = np.linspace(0, dur, n, endpoint=False)
    att = np.minimum(1.0, t / 0.012)
    rel = np.minimum(1.0, np.maximum(0.0, (dur - t) / 0.04))
    sig = np.sin(2 * np.pi * freq * t) + 0.18 * np.sin(2 * np.pi * freq * 2.0 * t)
    return (np.tanh(sig * 1.25) * att * rel).astype(np.float32)


def add_simple_reverb(stereo: np.ndarray, mix: float = 0.16) -> np.ndarray:
    out = stereo.copy()
    for d_ms, g in [(37, 0.36), (61, 0.24), (97, 0.16)]:
        d = int(d_ms * SR / 1000)
        if d < len(out):
            out[d:, 0] += stereo[:-d, 1] * g * mix
            out[d:, 1] += stereo[:-d, 0] * g * mix
    return out


def save_track(name: str, stereo: np.ndarray, bpm: float, dur: float, drops: list):
    os.makedirs(OUT_DIR, exist_ok=True)
    stereo = np.nan_to_num(stereo, nan=0.0, posinf=0.0, neginf=0.0)
    mx = float(np.max(np.abs(stereo))) + 1e-6
    stereo = (stereo / mx * 0.86).astype(np.float32)
    wav_path = os.path.join(OUT_DIR, f"{name}.wav")
    sf.write(wav_path, stereo, SR, subtype="PCM_16")

    beat_dt = 60.0 / bpm
    beats = []
    t = 0.0
    idx = 0
    while t < dur - 0.05:
        beats.append({"t_sec": round(t, 4), "strength": 1.0 if idx % 4 == 0 else 0.72})
        t += beat_dt
        idx += 1

    meta = {
        "name": name,
        "bpm": bpm,
        "durationSec": dur,
        "sampleRate": SR,
        "beats": beats,
        "drops": [{"t_sec": round(d, 3), "silence_pocket_start_sec": round(max(0.0, d - 0.09), 3)} for d in drops],
    }
    json_path = os.path.join(OUT_DIR, f"{name}_beats.json")
    with open(json_path, "w") as f:
        json.dump(meta, f, indent=2)
    print(f"Synthesized {name}.wav ({dur:.1f}s @ {bpm} BPM) + {name}_beats.json")


def build_fur_elise(dur: float = 38.0):
    bpm = 132.0
    spb = 60.0 / bpm
    step = spb * 0.5  # 8th-note grid (~0.227s)
    buf = np.zeros((int(round(dur * SR)), 2), dtype=np.float32)

    motif_a = [
        "E5", "D#5", "E5", "D#5", "E5", "B4", "D5", "C5", "A4", "R", "C4", "E4", "A4", "B4", "R", "E4",
        "G#4", "B4", "C5", "R", "E4", "E5", "D#5", "E5", "D#5", "E5", "B4", "D5", "C5", "A4", "R", "R",
    ]
    motif_b = [
        "B4", "C5", "D5", "E5", "R", "G4", "F5", "E5", "D5", "R", "F4", "E5", "D5", "C5", "R", "E4",
        "E5", "D#5", "E5", "D#5", "E5", "B4", "D5", "C5", "A4", "R", "C4", "E4", "A4", "B4", "E4", "C5",
    ]
    chords = [("A2", "E3", "A3"), ("E2", "B2", "E3"), ("A2", "E3", "A3"), ("E2", "B2", "E3"),
              ("C2", "G2", "C3"), ("G2", "D3", "G3"), ("A2", "E3", "A3"), ("E2", "G#2", "E3")]

    kick = synth_kick(heavy=True)
    snare = synth_snare(14)
    hat_c = synth_hat(True, 41)
    hat_o = synth_hat(False, 42)

    total_steps = int(dur / step)
    drop_t = 18.18  # Drop into escalated windmill section!
    for s in range(total_steps):
        t = s * step
        bar_pos = s % 32
        section = motif_b if ((s // 32) % 2 == 1 and t >= 7.2) else motif_a
        pitch = section[bar_pos]
        intensity = 1.15 if t >= drop_t else 0.85
        # Piano melody
        if pitch != "R":
            pnote = synth_piano_note(note_hz(pitch), step * 1.4, bright=intensity)
            add_mono(buf, pnote, t, gain=0.38 * intensity, pan=0.06 * np.sin(s * 0.4))
        # Arpeggio / Cello chord pad every 4 steps
        if s % 4 == 0:
            ch = chords[(s // 4) % len(chords)]
            for idx_c, cn in enumerate(ch):
                add_mono(buf, synth_string_note(note_hz(cn), step * 3.8), t, gain=0.14 * intensity, pan=-0.18 + 0.18 * idx_c)
            add_mono(buf, synth_sub808(note_hz(ch[0]), step * 3.4), t, gain=0.40 if t >= 3.6 else 0.18)

        # Beat-locked drums (sparse intro 0..3.6s, groove 3.6..drop_t, heavy windmill after drop_t!)
        if t >= 3.55:
            if s % 4 == 0 or (t >= drop_t and s % 8 == 3):
                add_mono(buf, kick, t, gain=0.62 if t >= drop_t else 0.46)
            if s % 4 == 2:
                add_mono(buf, snare, t, gain=0.48 if t >= drop_t else 0.34)
            add_mono(buf, hat_o if (s % 8 == 7) else hat_c, t, gain=0.22 if t >= drop_t else 0.15, pan=0.16)
            if t >= drop_t:
                add_mono(buf, hat_c, t + step * 0.5, gain=0.14, pan=-0.16)

    buf = add_simple_reverb(buf, mix=0.18)
    save_track("fur_elise_edit", buf, bpm, dur, drops=[3.636, 10.909, drop_t, 25.455, 32.727])


def build_vivaldi_winter(dur: float = 58.0):
    bpm = 140.0
    spb = 60.0 / bpm
    step = spb * 0.25  # 16th note baroque drive (~0.107s)
    buf = np.zeros((int(round(dur * SR)), 2), dtype=np.float32)

    # F minor baroque harmonic cycling: Fm -> Db -> Bbm -> C7
    arp_prog = [
        ["F4", "G#4", "C5", "F5", "C5", "G#4", "F4", "C5"],
        ["F4", "A#4", "C#5", "F5", "C#5", "A#4", "F4", "C#5"],
        ["D#4", "G4", "A#4", "D#5", "A#4", "G4", "D#4", "A#4"],
        ["E4", "G4", "C5", "E5", "C5", "G4", "E4", "C5"],
    ]
    roots = ["F1", "C#2", "A#1", "C2"]

    kick = synth_kick(heavy=True)
    snare = synth_snare(77)
    hat = synth_hat(True, 78)

    total_steps = int(dur / step)
    drops = [1.714, 13.714, 27.429, 41.143, 51.429]
    for s in range(total_steps):
        t = s * step
        chord_idx = (s // 16) % len(arp_prog)
        pat = arp_prog[chord_idx]
        nname = pat[s % len(pat)]
        phase = 1.15 if t >= 27.4 else (0.95 if t >= 13.7 else 0.78)

        # Driving baroque strings on 16th grid
        add_mono(buf, synth_string_note(note_hz(nname), step * 1.1), t, gain=0.28 * phase, pan=0.14 * ((-1) ** (s % 2)))
        if s % 16 == 0:
            add_mono(buf, synth_sub808(note_hz(roots[chord_idx]), step * 15.0), t, gain=0.45 * phase)
            add_mono(buf, synth_string_note(note_hz(pat[3]), step * 14.0), t, gain=0.20 * phase)

        # Epic drums
        if t >= 1.7:
            if s % 4 == 0:
                add_mono(buf, kick, t, gain=0.64 * (1.0 if s % 8 == 0 else 0.78))
            if s % 8 == 4:
                add_mono(buf, snare, t, gain=0.52)
            if s % 2 == 0 or t >= 27.4:
                add_mono(buf, hat, t, gain=0.18, pan=-0.18 if s % 2 else 0.18)

    buf = add_simple_reverb(buf, mix=0.20)
    save_track("vivaldi_winter_boss", buf, bpm, dur, drops=drops)


def build_dark_phonk(dur: float = 46.0):
    bpm = 134.0
    spb = 60.0 / bpm
    step = spb * 0.5  # 8th grid
    buf = np.zeros((int(round(dur * SR)), 2), dtype=np.float32)

    cowbell_mel = [
        "E4", "E4", "G4", "E4", "B4", "E4", "A4", "G4",
        "E4", "E4", "G4", "B4", "D5", "B4", "A4", "G4",
    ]
    bass_roots = ["E1", "E1", "C2", "B1"]

    kick = synth_kick(heavy=True)
    snare = synth_snare(91)
    hat = synth_hat(True, 92)

    total_steps = int(dur / step)
    drops = [3.582, 14.328, 25.075, 35.821]
    for s in range(total_steps):
        t = s * step
        in_pocket = any(d - 0.16 <= t < d - 0.01 for d in drops)
        if in_pocket:
            continue
        if s % 8 == 0:
            r = bass_roots[(s // 8) % len(bass_roots)]
            add_mono(buf, synth_sub808(note_hz(r), step * 7.2), t, gain=0.56)
        if t >= 3.55:
            mel = cowbell_mel[s % len(cowbell_mel)]
            add_mono(buf, synth_cowbell_note(note_hz(mel), step * 0.9), t, gain=0.34, pan=0.08 * np.sin(s))
        if s % 4 == 0 or (s % 16 == 10):
            add_mono(buf, kick, t, gain=0.72)
        if s % 4 == 2 and t >= 3.55:
            add_mono(buf, snare, t, gain=0.55)
        add_mono(buf, hat, t, gain=0.20, pan=0.20)
        if t >= 14.3:
            add_mono(buf, hat, t + step * 0.5, gain=0.14, pan=-0.20)

    buf = add_simple_reverb(buf, mix=0.14)
    save_track("dark_phonk_pulse", buf, bpm, dur, drops=drops)


def main():
    build_fur_elise()
    build_vivaldi_winter()
    build_dark_phonk()


if __name__ == "__main__":
    main()
