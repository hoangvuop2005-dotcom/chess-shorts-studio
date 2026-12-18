#!/usr/bin/env python3
"""
mix_edit.py — Universal Audio Master Mixer for Chess Edit Studio.
Usage:
  python3 studio/audio/mix_edit.py <edit_script.json> <out_wav>

Features:
- Loads selected music track (WAV/MP3) starting at audio.windowStartSec
- Carves crisp 70-90ms negative-space silence pockets immediately before hero SFX/cuts
- Stereo-pans move wood taps & combo chimes by destination file
- Runs 2-pass EBU R128 loudnorm (-14 LUFS, TP -2.8) + alimiter=0.74 for <= -1.0 dBTP post-AAC
"""
import json
import os
import subprocess
import sys
import numpy as np
import soundfile as sf

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SFX_DIR = os.path.join(ROOT, "assets", "sfx_studio")
SR = 48000


def load_audio_window(audio_path: str, start_sec: float, dur_sec: float) -> np.ndarray:
    tmp_wav = os.path.join(ROOT, "out", "_tmp_mix_src.wav")
    os.makedirs(os.path.dirname(tmp_wav), exist_ok=True)
    subprocess.run(
        [
            "ffmpeg", "-y", "-v", "error",
            "-ss", f"{start_sec:.3f}",
            "-t", f"{dur_sec:.3f}",
            "-i", audio_path,
            "-ar", str(SR), "-ac", "2", "-c:a", "pcm_f32le",
            tmp_wav,
        ],
        check=True,
    )
    data, _ = sf.read(tmp_wav, dtype="float32")
    if os.path.exists(tmp_wav):
        os.remove(tmp_wav)
    target_n = int(round(dur_sec * SR))
    if len(data) < target_n:
        data = np.vstack([data, np.zeros((target_n - len(data), 2), dtype=np.float32)])
    else:
        data = data[:target_n]
    return data


def load_sfx_bank() -> dict:
    bank = {}
    if not os.path.isdir(SFX_DIR):
        raise FileNotFoundError(f"SFX bank missing at {SFX_DIR}; run python3 studio/audio/sfx_bank.py first.")
    for fn in os.listdir(SFX_DIR):
        if fn.endswith(".wav"):
            key = fn[:-4]
            arr, sr = sf.read(os.path.join(SFX_DIR, fn), dtype="float32")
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
    lg = np.sqrt(0.5 * (1.0 - max(-0.9, min(0.9, pan))))
    rg = np.sqrt(0.5 * (1.0 + max(-0.9, min(0.9, pan))))
    stereo[i0:i1, 0] += seg[:, 0] * lg
    stereo[i0:i1, 1] += seg[:, 1] * rg


def main():
    if len(sys.argv) < 3:
        print("Usage: python3 studio/audio/mix_edit.py <edit_script.json> <out_wav>", file=sys.stderr)
        sys.exit(1)

    script_path = os.path.abspath(sys.argv[1])
    out_wav = os.path.abspath(sys.argv[2])
    raw_wav = out_wav + ".raw.wav"
    os.makedirs(os.path.dirname(out_wav), exist_ok=True)

    with open(script_path) as f:
        script = json.load(f)

    dur = float(script["meta"]["duration"])
    audio_cfg = script.get("audio", {})
    track_rel = audio_cfg.get("track", "assets/music/studio/fur_elise_edit.wav")
    track_path = track_rel if os.path.isabs(track_rel) else os.path.join(ROOT, track_rel)
    win_start = float(audio_cfg.get("windowStartSec", 0.0))
    bed_gain = float(audio_cfg.get("bedGain", 0.72))

    music = load_audio_window(track_path, win_start, dur)
    music = music / (float(np.max(np.abs(music))) + 1e-6) * bed_gain

    n = len(music)
    gain_env = np.ones(n, dtype=np.float32)

    def carve_pocket(t_hit: float, dip: float = 0.16, pre_ms: float = 95.0):
        i_a = max(0, int(round((t_hit - pre_ms / 1000.0) * SR)))
        i_b = min(n, int(round((t_hit - 0.012) * SR)))
        i_c = min(n, int(round((t_hit + 0.045) * SR)))
        if i_b > i_a + 120:
            r1 = min(i_b, i_a + int(0.025 * SR))
            gain_env[i_a:r1] = np.minimum(gain_env[i_a:r1], np.linspace(1.0, dip, r1 - i_a, dtype=np.float32))
            gain_env[r1:i_b] = np.minimum(gain_env[r1:i_b], dip)
        if i_c > i_b:
            gain_env[i_b:i_c] = np.minimum(gain_env[i_b:i_c], np.linspace(dip, 1.0, i_c - i_b, dtype=np.float32))

    # Carve clean negative-space pockets for specified drops/pockets & high-impact SFX events
    for p in audio_cfg.get("pockets", []):
        t0, t1, level = float(p["tStart"]), float(p["tEnd"]), float(p.get("gain", 0.18))
        ia = max(0, int(round(t0 * SR)))
        ib = min(n, int(round(t1 * SR)))
        if ib > ia:
            fade_n = min(int(0.03 * SR), (ib - ia) // 4)
            gain_env[ia:ia + fade_n] = np.minimum(gain_env[ia:ia + fade_n], np.linspace(1.0, level, fade_n, dtype=np.float32))
            gain_env[ia + fade_n:ib - fade_n] = np.minimum(gain_env[ia + fade_n:ib - fade_n], level)
            gain_env[ib - fade_n:ib] = np.minimum(gain_env[ib - fade_n:ib], np.linspace(level, 1.0, fade_n, dtype=np.float32))

    bank = load_sfx_bank()
    sfx = np.zeros_like(music)

    # Mix per-move wood taps, checks, combo chimes
    for mv in script.get("moves", []):
        t_land = float(mv["tLand"])
        to_sq = mv.get("to") or "d4"
        pan = (ord(to_sq[0]) - 97 - 3.5) / 10.0
        cls = mv.get("classification", "good")
        is_cap = bool(mv.get("captured"))
        is_chk = bool(mv.get("inCheck"))
        combo_idx = int(mv.get("comboCount") or 0)

        cap_gain = float(mv.get("gain", 0.40))
        mv_gain = float(mv.get("gain", 0.28))
        if is_cap and "wood_capture" in bank:
            mix_sfx(sfx, bank["wood_capture"], t_land, gain=cap_gain, pan=pan)
        elif "wood_move" in bank:
            mix_sfx(sfx, bank["wood_move"], t_land, gain=mv_gain, pan=pan)

        if is_chk and "check_sting" in bank:
            mix_sfx(sfx, bank["check_sting"], t_land, gain=float(mv.get("checkGain", 0.34)), pan=pan)

        if combo_idx >= 1:
            ckey = f"combo_{min(12, combo_idx):02d}"
            if ckey in bank:
                mix_sfx(sfx, bank[ckey], t_land, gain=0.46, pan=pan)

        if (mv.get("autoImpact", True) and cls in ("brilliant", "great")) or mv.get("heroImpact"):
            carve_pocket(t_land, dip=float(mv.get("pocketDip", 0.16)), pre_ms=float(mv.get("pocketPreMs", 95.0)))
            if "sub_drop" in bank:
                mix_sfx(sfx, bank["sub_drop"], t_land, gain=float(mv.get("subGain", 0.62)), pan=pan)

    # Mix explicit script SFX events (glass_shatter, katana_slash, lightning_strike, pin_lock, etc.)
    impact_types = {"glass_shatter", "katana_slash", "lightning_strike", "sub_drop", "king_topple", "boss_hp_tick"}
    for ev in script.get("sfxEvents", []):
        name = ev["sfx"]
        if name not in bank:
            print(f"[warn] Missing SFX '{name}', skipping", file=sys.stderr)
            continue
        t_ev = float(ev["t"])
        gain = float(ev.get("gain", 0.72))
        pan = float(ev.get("pan", 0.0))
        if name in impact_types and ev.get("pocket", True):
            carve_pocket(t_ev, dip=0.14, pre_ms=90.0)
        mix_sfx(sfx, bank[name], t_ev, gain=gain, pan=pan)

    # Clean fade-in & fade-out on music bed
    fin = min(n // 4, int(float(audio_cfg.get("fadeInSec", 0.18)) * SR))
    fout = min(n // 3, int(float(audio_cfg.get("fadeOutSec", 0.95)) * SR))
    if fin > 0:
        gain_env[:fin] *= np.linspace(0.0, 1.0, fin, dtype=np.float32)
    if fout > 0:
        gain_env[-fout:] *= np.linspace(1.0, 0.0, fout, dtype=np.float32)

    mixed = music * gain_env[:, None] + sfx
    mixed = np.tanh(mixed * 0.88) / np.tanh(0.88)
    sf.write(raw_wav, mixed.astype(np.float32), SR, subtype="FLOAT")

    p1 = subprocess.run(
        [
            "ffmpeg", "-y", "-i", raw_wav,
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
            "-i", raw_wav,
            "-af", ln_filter,
            "-ar", str(SR), "-ac", "2", "-c:a", "pcm_s16le",
            out_wav,
        ],
        check=True,
    )
    if os.path.exists(raw_wav):
        os.remove(raw_wav)
    print(f"Mastered Edit Audio -> {out_wav} ({dur:.2f}s @ 48kHz, in_I={stats['input_i']}, LRA={stats['input_lra']})")


if __name__ == "__main__":
    main()
