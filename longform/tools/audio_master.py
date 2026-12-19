#!/usr/bin/env python3
"""
audio_master.py — Stage 3 of CD Media - Why? Long-Form Documentary Pipeline.

Builds mastered 48kHz stereo WAV from timeline.json:
  - Places each VO beat WAV with 30ms fade-in/out (zero pops/clicks)
  - Loops/slices background music bed with dynamic envelope ducking
    (ducks under voiceover, swells smoothly on chapter dividers & outro)
  - Layers subtle procedural documentary SFX (reusing assets/sfx_studio/)
  - Normalizes via FFmpeg loudnorm (-14 LUFS / -1.0 dBTP)
"""
import json
import os
import subprocess
import sys
import tempfile
import numpy as np
import soundfile as sf

SR = 48000
REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

SFX_MAP = {
    "sub_hit": "assets/sfx_studio/sub_drop.wav",
    "whoosh": "assets/sfx_studio/whip_whoosh.wav",
    "riser": "assets/sfx_studio/riser_850ms.wav",
    "paper_flip": "assets/sfx_studio/wood_move.wav",
    "stamp": "assets/sfx_studio/wood_capture.wav",
    "chime": "assets/sfx_studio/promotion_chime.wav",
    "tick": "assets/sfx_studio/clock_tick.wav",
}


def decode_to_stereo_48k(path: str, tmp_dir: str, tag: str) -> np.ndarray:
    out_wav = os.path.join(tmp_dir, f"{tag}.wav")
    subprocess.run(
        [
            "ffmpeg", "-y", "-v", "error", "-i", path,
            "-ar", str(SR), "-ac", "2", "-c:a", "pcm_f32le", out_wav,
        ],
        check=True,
    )
    data, _ = sf.read(out_wav, dtype="float32", always_2d=True)
    return data


def apply_fades(buf: np.ndarray, fade_ms: float = 30.0) -> np.ndarray:
    n = min(int(SR * fade_ms / 1000.0), buf.shape[0] // 2)
    if n <= 1:
        return buf
    ramp = np.linspace(0.0, 1.0, n, dtype=np.float32)[:, None]
    out = buf.copy()
    out[:n] *= ramp
    out[-n:] *= ramp[::-1]
    return out


def add_at(dst: np.ndarray, start_sec: float, src: np.ndarray, gain: float = 1.0) -> None:
    idx = max(0, int(round(start_sec * SR)))
    if idx >= dst.shape[0]:
        return
    end = min(dst.shape[0], idx + src.shape[0])
    dst[idx:end] += src[: end - idx] * gain


def main() -> None:
    if len(sys.argv) < 2:
        print("Usage: python3 longform/tools/audio_master.py <timeline.json> [out_wav]", file=sys.stderr)
        sys.exit(1)

    tl_path = os.path.abspath(sys.argv[1])
    ep_dir = os.path.dirname(tl_path)
    out_wav = os.path.abspath(sys.argv[2]) if len(sys.argv) >= 3 else os.path.join(ep_dir, "audio", "master_audio.wav")
    os.makedirs(os.path.dirname(out_wav), exist_ok=True)

    with open(tl_path, "r", encoding="utf-8") as f:
        tl = json.load(f)

    meta = tl["meta"]
    dur = float(meta["duration"])
    total_samples = int(np.ceil(dur * SR))

    vo_bus = np.zeros((total_samples, 2), dtype=np.float32)
    sfx_bus = np.zeros((total_samples, 2), dtype=np.float32)
    bgm_bus = np.zeros((total_samples, 2), dtype=np.float32)

    with tempfile.TemporaryDirectory(prefix="doc-audio-") as tmp_dir:
        # 1. Place VO beats + build voice activity mask for smooth ducking
        active = np.zeros(total_samples, dtype=np.float32)
        for i, sc in enumerate(tl.get("scenes", [])):
            mp3_rel = sc.get("voMp3")
            if not mp3_rel:
                continue
            mp3_abs = os.path.join(ep_dir, mp3_rel)
            if not os.path.exists(mp3_abs):
                continue
            vo = decode_to_stereo_48k(mp3_abs, tmp_dir, f"vo_{i}")
            vo = apply_fades(vo, fade_ms=30.0)
            s_idx = int(round(float(sc["voStart"]) * SR))
            e_idx = min(total_samples, s_idx + vo.shape[0])
            add_at(vo_bus, float(sc["voStart"]), vo, gain=1.0)
            if e_idx > s_idx:
                active[max(0, s_idx - int(0.18 * SR)) : min(total_samples, e_idx + int(0.28 * SR))] = 1.0

        # 2. Background Music Bed with Dynamic Envelope Ducking
        music_rel = meta.get("musicTrack")
        if music_rel:
            music_abs = music_rel if os.path.isabs(music_rel) else os.path.join(REPO_ROOT, music_rel)
            if os.path.exists(music_abs):
                raw_m = decode_to_stereo_48k(music_abs, tmp_dir, "music_src")
                start_off = int(float(meta.get("musicStartSec", 0.0)) * SR)
                if start_off < raw_m.shape[0] - SR:
                    raw_m = raw_m[start_off:]
                # Loop smoothly with 1.5s crossfade if shorter than episode
                xf = int(1.5 * SR)
                pos = 0
                while pos < total_samples:
                    chunk = raw_m.copy()
                    if chunk.shape[0] > xf * 2:
                        r = np.linspace(0.0, 1.0, xf, dtype=np.float32)[:, None]
                        chunk[:xf] *= r
                        chunk[-xf:] *= r[::-1]
                    end = min(total_samples, pos + chunk.shape[0])
                    bgm_bus[pos:end] += chunk[: end - pos]
                    pos += max(SR, chunk.shape[0] - xf)

                bed_gain = float(meta.get("musicBedGain", 0.14))
                swell_gain = float(meta.get("musicSwellGain", 0.36))
                # Downsample envelope to 100Hz for smooth attack/release
                hop = SR // 100
                env_n = (total_samples + hop - 1) // hop
                env_ds = np.full(env_n, swell_gain, dtype=np.float32)
                for k in range(env_n):
                    a = k * hop
                    b = min(total_samples, a + hop)
                    if b > a and active[a:b].mean() > 0.2:
                        env_ds[k] = bed_gain
                # Smooth moving average (0.55s window)
                win = np.hanning(55).astype(np.float32)
                win /= win.sum()
                env_smooth = np.convolve(np.pad(env_ds, 27, mode="edge"), win, mode="valid")[:env_n]
                env_full = np.interp(
                    np.arange(total_samples, dtype=np.float32),
                    np.arange(env_n, dtype=np.float32) * hop,
                    env_smooth,
                ).astype(np.float32)[:, None]
                bgm_bus *= env_full
                # Clean fade in/out on episode edges
                fi = min(int(1.0 * SR), total_samples // 4)
                fo = min(int(2.2 * SR), total_samples // 3)
                bgm_bus[:fi] *= np.linspace(0.0, 1.0, fi, dtype=np.float32)[:, None]
                bgm_bus[-fo:] *= np.linspace(1.0, 0.0, fo, dtype=np.float32)[:, None]

        # 3. Subtle Documentary SFX Cues
        sfx_cache = {}
        for ev in tl.get("sfxEvents", []):
            key = ev.get("sfx")
            rel = SFX_MAP.get(key)
            if not rel:
                continue
            abspath = os.path.join(REPO_ROOT, rel)
            if not os.path.exists(abspath):
                continue
            if key not in sfx_cache:
                sfx_cache[key] = decode_to_stereo_48k(abspath, tmp_dir, f"sfx_{key}")
            add_at(sfx_bus, float(ev["t"]), sfx_cache[key], gain=float(ev.get("gain", 0.28)))

        raw_mix = vo_bus + bgm_bus + sfx_bus
        peak = float(np.max(np.abs(raw_mix)) + 1e-9)
        if peak > 0.98:
            raw_mix *= 0.95 / peak

        pre_wav = os.path.join(tmp_dir, "pre_master.wav")
        sf.write(pre_wav, raw_mix, SR, subtype="PCM_24")

        # 4. EBU R128 Loudness Mastering (-14 LUFS / -1.0 dBTP)
        subprocess.run(
            [
                "ffmpeg", "-y", "-v", "error", "-i", pre_wav,
                "-af", "loudnorm=I=-14:TP=-1.0:LRA=11",
                "-ar", str(SR), "-ac", "2", "-c:a", "pcm_s16le", out_wav,
            ],
            check=True,
        )

    print(f"[audio_master] Mastered {dur:.2f}s @ 48kHz (-14 LUFS) -> {out_wav}")


if __name__ == "__main__":
    main()
