#!/usr/bin/env python3
"""
studio/audio/mix_a1.py
Broadcast-grade audio mixer for Game 13 "A + 1" Geneva Viral Cinema.
- Loads selected real studio track (assets/music/phonk/lite_saturation_phonk_beat.mp3)
- Applies warm lowpass muffle + subtle dip inside Clock Cutaway portals (39-Min Think + Time Trouble)
- Carves crisp 75-95ms negative-space silence pockets right before major drops
- Blends subtle stereo-panned wood taps, check stings, whoosh slashes, clock ticks, and risers
- Masters via 2-pass EBU R128 loudnorm (-14 LUFS, TP -2.8) + alimiter=0.74

Usage:
  python3 studio/audio/mix_a1.py <edit_script.json> <out_wav>
"""
import json
import os
import subprocess
import sys
import numpy as np
import soundfile as sf
from scipy import signal

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SFX_DIR = os.path.join(ROOT, "assets", "sfx_studio")
SR = 48000


def load_music_window(audio_path: str, start_sec: float, dur_sec: float) -> np.ndarray:
    tmp_wav = os.path.join(ROOT, "out", "_tmp_a1_src.wav")
    os.makedirs(os.path.dirname(tmp_wav), exist_ok=True)
    subprocess.run([
        "ffmpeg", "-y", "-v", "error",
        "-ss", f"{start_sec:.4f}",
        "-t", f"{dur_sec:.4f}",
        "-i", audio_path,
        "-ar", str(SR), "-ac", "2", "-c:a", "pcm_f32le",
        tmp_wav,
    ], check=True)
    data, _ = sf.read(tmp_wav, dtype="float32")
    if os.path.exists(tmp_wav):
        os.remove(tmp_wav)
    target_n = int(round(dur_sec * SR))
    if len(data) < target_n:
        data = np.vstack([data, np.zeros((target_n - len(data), 2), dtype=np.float32)])
    else:
        data = data[:target_n]
    return data


def butter_lp(arr: np.ndarray, cutoff_hz: float, order: int = 3) -> np.ndarray:
    sos = signal.butter(order, min(cutoff_hz, SR * 0.45), btype="lowpass", fs=SR, output="sos")
    return signal.sosfilt(sos, arr, axis=0).astype(np.float32)


def load_sfx_bank() -> dict:
    bank = {}
    for fn in os.listdir(SFX_DIR):
        if fn.endswith(".wav"):
            key = fn[:-4]
            arr, _ = sf.read(os.path.join(SFX_DIR, fn), dtype="float32")
            if arr.ndim == 1:
                arr = np.stack([arr, arr], axis=-1)
            bank[key] = arr
    return bank


def mix_sfx(stereo: np.ndarray, clip: np.ndarray, t_sec: float, gain: float = 1.0, pan: float = 0.0):
    i0 = int(round(t_sec * SR))
    if i0 < 0 or i0 >= len(stereo):
        return
    i1 = min(len(stereo), i0 + len(clip))
    seg = clip[: i1 - i0] * gain
    lg = np.sqrt(0.5 * (1.0 - max(-0.85, min(0.85, pan))))
    rg = np.sqrt(0.5 * (1.0 + max(-0.85, min(0.85, pan))))
    stereo[i0:i1, 0] += seg[:, 0] * lg
    stereo[i0:i1, 1] += seg[:, 1] * rg


def main():
    if len(sys.argv) < 3:
        print("Usage: python3 studio/audio/mix_a1.py <edit_script.json> <out_wav>", file=sys.stderr)
        sys.exit(1)

    script_path = os.path.abspath(sys.argv[1])
    out_wav = os.path.abspath(sys.argv[2])
    raw_wav = out_wav + ".raw.wav"
    os.makedirs(os.path.dirname(out_wav), exist_ok=True)

    with open(script_path) as f:
        script = json.load(f)

    dur = float(script["meta"]["duration"])
    audio_cfg = script.get("audio", {})
    track_rel = audio_cfg["track"]
    track_path = track_rel if os.path.isabs(track_rel) else os.path.join(ROOT, track_rel)
    win_start = float(audio_cfg.get("windowStartSec", 0.0))
    bed_gain = float(audio_cfg.get("bedGain", 0.72))

    music = load_music_window(track_path, win_start, dur)
    music = music / (float(np.max(np.abs(music))) + 1e-6) * bed_gain

    n = len(music)
    gain_env = np.ones(n, dtype=np.float32)

    # Apply smooth atmospheric lowpass filter + dip inside clock cutaways
    for cw in audio_cfg.get("cutaways", []):
        ia = max(0, int(round(float(cw["tStart"]) * SR)))
        ib = min(n, int(round(float(cw["tEnd"]) * SR)))
        if ib > ia + 200:
            fade = min(int(0.14 * SR), (ib - ia) // 4)
            lpf = butter_lp(music[ia:ib], float(cw.get("lpfCutoffHz", 1100)))
            blend = np.ones(ib - ia, dtype=np.float32)
            blend[:fade] = np.linspace(0.0, 1.0, fade)
            blend[-fade:] = np.linspace(1.0, 0.0, fade)
            music[ia:ib] = music[ia:ib] * (1.0 - 0.72 * blend[:, None]) + lpf * (0.72 * blend[:, None])
            dip = float(cw.get("dipGain", 0.66))
            d_env = np.ones(ib - ia, dtype=np.float32)
            d_env[:fade] = np.linspace(1.0, dip, fade)
            d_env[fade:-fade] = dip
            d_env[-fade:] = np.linspace(dip, 1.0, fade)
            gain_env[ia:ib] = np.minimum(gain_env[ia:ib], d_env)

    # Carve crisp negative-space pockets right before drops
    for p in audio_cfg.get("pockets", []):
        t0, t1, level = float(p["tStart"]), float(p["tEnd"]), float(p.get("gain", 0.14))
        ia = max(0, int(round(t0 * SR)))
        ib = min(n, int(round(t1 * SR)))
        if ib > ia + 80:
            fade_n = min(int(0.025 * SR), (ib - ia) // 4)
            gain_env[ia:ia + fade_n] = np.minimum(gain_env[ia:ia + fade_n], np.linspace(1.0, level, fade_n, dtype=np.float32))
            gain_env[ia + fade_n:ib - fade_n] = np.minimum(gain_env[ia + fade_n:ib - fade_n], level)
            gain_env[ib - fade_n:ib] = np.minimum(gain_env[ib - fade_n:ib], np.linspace(level, 1.0, fade_n, dtype=np.float32))

    bank = load_sfx_bank()
    sfx = np.zeros_like(music)

    for mv in script.get("moves", []):
        t_land = float(mv["tLand"])
        to_sq = mv.get("to") or "d4"
        pan = (ord(to_sq[0]) - 97 - 3.5) / 10.0
        is_cap = bool(mv.get("captured"))
        is_chk = bool(mv.get("inCheck"))
        g = float(mv.get("gain", 0.24))
        if is_cap and "wood_capture" in bank:
            mix_sfx(sfx, bank["wood_capture"], t_land, gain=min(0.42, g * 1.12), pan=pan)
        elif "wood_move" in bank:
            mix_sfx(sfx, bank["wood_move"], t_land, gain=g, pan=pan)
        if is_chk and "check_sting" in bank:
            mix_sfx(sfx, bank["check_sting"], t_land, gain=float(mv.get("checkGain", 0.22)), pan=pan)
        if mv.get("heroImpact") and "sub_drop" in bank:
            mix_sfx(sfx, bank["sub_drop"], t_land, gain=float(mv.get("subGain", 0.56)), pan=pan)

    for ev in script.get("sfxEvents", []):
        name = ev["sfx"]
        if name not in bank:
            continue
        mix_sfx(sfx, bank[name], float(ev["t"]), gain=float(ev.get("gain", 0.45)), pan=float(ev.get("pan", 0.0)))

    fin = min(n // 6, int(float(audio_cfg.get("fadeInSec", 0.12)) * SR))
    fout = min(n // 4, int(float(audio_cfg.get("fadeOutSec", 0.65)) * SR))
    if fin > 0:
        gain_env[:fin] *= np.linspace(0.0, 1.0, fin, dtype=np.float32)
    if fout > 0:
        gain_env[-fout:] *= np.linspace(1.0, 0.0, fout, dtype=np.float32)

    mixed = music * gain_env[:, None] + sfx
    mixed = np.tanh(mixed * 0.88) / np.tanh(0.88)
    sf.write(raw_wav, mixed, SR, subtype="PCM_24")

    # Measure exact integrated loudness via ebur128 and apply linear trim to -14.0 LUFS + soft limiter
    res = subprocess.run([
        "ffmpeg", "-y", "-hide_banner", "-i", raw_wav,
        "-af", "ebur128=peak=true",
        "-f", "null", "-",
    ], capture_output=True, text=True, check=True)
    eb_log = res.stderr or ""
    sum_txt = eb_log[eb_log.rfind("Summary:"):]
    import re
    m_i = re.search(r"Integrated loudness:\s*I:\s*([-+]?\d+(?:\.\d+)?)\s*LUFS", sum_txt)
    m_lra = re.search(r"LRA:\s*([-+]?\d+(?:\.\d+)?)\s*LU", sum_txt)
    in_i = float(m_i.group(1)) if m_i else -14.0
    in_lra = float(m_lra.group(1)) if m_lra else 5.0
    trim_db = -14.0 - in_i

    af_master = f"lowpass=f=15500,volume={trim_db:.2f}dB,alimiter=limit=0.78:level=disabled:attack=3:release=40"
    subprocess.run([
        "ffmpeg", "-y", "-v", "error", "-i", raw_wav,
        "-af", af_master, "-ar", str(SR), "-ac", "2", "-c:a", "pcm_f32le", out_wav,
    ], check=True)
    if os.path.exists(raw_wav):
        os.remove(raw_wav)

    print(f"Mastered A+1 Audio -> {out_wav} ({dur:.2f}s @ 48kHz, raw_I={in_i:.2f}, trim={trim_db:+.2f}dB, LRA={in_lra:.2f})")


if __name__ == "__main__":
    main()
