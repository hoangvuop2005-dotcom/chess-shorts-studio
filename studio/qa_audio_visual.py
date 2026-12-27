#!/usr/bin/env python3
"""
studio/qa_audio_visual.py
Automated Audio-Visual & Hygiene QA Gate for rendered vertical Chess Shorts (1080x1920 @ 30fps).

Usage:
  python3 studio/qa_audio_visual.py <video.mp4> <script.json> <report_out.json> [--allow-src-edit]

Exit codes:
  0 -> All 6 automated QA checks passed.
  2 -> One or more automated QA checks failed.
"""
import argparse
import json
import os
import re
import subprocess
import sys
import tempfile

import librosa
import numpy as np
import soundfile as sf


def run_cmd(cmd, capture=True, check=True):
    return subprocess.run(cmd, capture_output=capture, text=True, check=check)


def parse_fraction(frac_str):
    if not frac_str:
        return 0.0
    if "/" in frac_str:
        num, den = frac_str.split("/", 1)
        d = float(den)
        return float(num) / d if d else 0.0
    return float(frac_str)


def check_container_spec(video_path, script):
    proc = run_cmd([
        "ffprobe", "-v", "error",
        "-show_entries", "stream=codec_type,codec_name,width,height,r_frame_rate,sample_rate,channels",
        "-show_entries", "format=duration,size",
        "-of", "json",
        video_path,
    ])
    probe = json.loads(proc.stdout)
    streams = probe.get("streams", [])
    fmt = probe.get("format", {})

    v_stream = next((s for s in streams if s.get("codec_type") == "video"), None)
    a_stream = next((s for s in streams if s.get("codec_type") == "audio"), None)

    size_bytes = int(fmt.get("size") or os.path.getsize(video_path))
    size_mb = size_bytes / (1024.0 * 1024.0)
    duration = float(fmt.get("duration") or 0.0)
    target_dur = float(script.get("meta", {}).get("duration") or duration)

    width = int(v_stream.get("width", 0)) if v_stream else 0
    height = int(v_stream.get("height", 0)) if v_stream else 0
    fps = parse_fraction(v_stream.get("r_frame_rate", "0/1")) if v_stream else 0.0
    v_codec = v_stream.get("codec_name") if v_stream else None

    a_codec = a_stream.get("codec_name") if a_stream else None
    sample_rate = int(a_stream.get("sample_rate", 0)) if a_stream else 0
    channels = int(a_stream.get("channels", 0)) if a_stream else 0

    exp_w = int(script.get("meta", {}).get("width") or 1080)
    exp_h = int(script.get("meta", {}).get("height") or 1920)

    failures = []
    if (exp_w, exp_h) not in ((1080, 1920), (1080, 1080)):
        failures.append(f"script resolution {exp_w}x{exp_h} not in allowed pairs (1080x1920, 1080x1080)")
    if width != exp_w or height != exp_h:
        failures.append(f"resolution {width}x{height} != {exp_w}x{exp_h}")
    if not (29.5 <= fps <= 30.5):
        failures.append(f"fps {fps:.3f} outside 29.5..30.5")
    if v_codec != "h264":
        failures.append(f"video codec '{v_codec}' != h264")
    if a_codec != "aac":
        failures.append(f"audio codec '{a_codec}' != aac")
    if sample_rate != 48000 or channels != 2:
        failures.append(f"audio {sample_rate}Hz/{channels}ch != 48000Hz/2ch")
    if duration <= 0.0 or duration > 59.0:
        failures.append(f"duration {duration:.3f}s outside (0, 59.0]")
    if abs(duration - target_dur) > 0.5:
        failures.append(f"duration {duration:.3f}s differs from script {target_dur:.3f}s by >0.5s")
    if size_mb >= 20.0:
        failures.append(f"size {size_mb:.2f} MB >= 20.0 MB")

    return {
        "pass": len(failures) == 0,
        "failures": failures,
        "metrics": {
            "width": width,
            "height": height,
            "fps": round(fps, 3),
            "v_codec": v_codec,
            "a_codec": a_codec,
            "sample_rate": sample_rate,
            "channels": channels,
            "duration_sec": round(duration, 3),
            "script_duration_sec": round(target_dur, 3),
            "size_mb": round(size_mb, 3),
        },
    }, duration


def check_audio_loudness_continuity(video_path, wav_path, duration):
    subprocess.run([
        "ffmpeg", "-y", "-v", "error",
        "-i", video_path, "-ar", "48000", "-ac", "2", "-c:a", "pcm_f32le", wav_path,
    ], check=True)

    eb = subprocess.run([
        "ffmpeg", "-hide_banner", "-i", video_path, "-af", "ebur128=peak=true", "-f", "null", "-",
    ], capture_output=True, text=True, check=True)
    log_txt = (eb.stderr or "") + "\n" + (eb.stdout or "")

    # Extract from the Summary block at bottom of ffmpeg ebur128 output
    sum_idx = log_txt.rfind("Summary:")
    summary_txt = log_txt[sum_idx:] if sum_idx >= 0 else log_txt
    m_i = re.search(r"Integrated loudness:\s*I:\s*([-+]?\d+(?:\.\d+)?)\s*LUFS", summary_txt)
    m_tp = re.search(r"True peak:\s*Peak:\s*([-+]?\d+(?:\.\d+)?)\s*dBFS", summary_txt)
    lufs_i = float(m_i.group(1)) if m_i else None
    true_peak_db = float(m_tp.group(1)) if m_tp else None

    y, sr = sf.read(wav_path, dtype="float32")
    if y.ndim == 1:
        y = np.stack([y, y], axis=1)
    max_digital_peak = float(np.max(np.abs(y))) if len(y) else 0.0

    # 1-second RMS curve
    rms_1s = []
    sec_count = int(duration)
    for s in range(sec_count):
        seg = y[s * sr : min(len(y), (s + 1) * sr)]
        rms_1s.append({"t": s, "rms": round(float(np.sqrt(np.mean(seg ** 2))), 4)})

    # 50ms silence scan (excluding final 0.8s intentional fadeout and initial 0.2s fadein)
    win = int(0.05 * sr)
    start_scan = int(0.20 * sr)
    end_scan = max(start_scan, len(y) - int(0.80 * sr))
    max_silence_run_s = 0.0
    max_silence_at_s = None
    cur_run = 0
    for idx in range(start_scan, end_scan - win + 1, win):
        seg = y[idx : idx + win]
        r = float(np.sqrt(np.mean(seg ** 2)))
        if r < 0.002:
            cur_run += 1
            run_s = cur_run * 0.05
            if run_s > max_silence_run_s:
                max_silence_run_s = run_s
                max_silence_at_s = round((idx - cur_run * win + win) / sr, 2)
        else:
            cur_run = 0

    failures = []
    if lufs_i is None:
        failures.append("could not parse EBU R128 integrated loudness")
    elif not (-16.5 <= lufs_i <= -12.0):
        failures.append(f"integrated loudness {lufs_i:.2f} LUFS outside -16.5..-12.0")
    if true_peak_db is None:
        failures.append("could not parse EBU R128 True Peak")
    elif true_peak_db > -0.5:
        failures.append(f"true peak {true_peak_db:.2f} dBTP > -0.5 dBTP")
    if max_digital_peak >= 0.999:
        failures.append(f"max digital peak {max_digital_peak:.4f} >= 0.999 (clipping)")
    if max_silence_run_s > 0.75:
        failures.append(f"unintentional silence run of {max_silence_run_s:.2f}s around t={max_silence_at_s}s (>0.75s)")

    return {
        "pass": len(failures) == 0,
        "failures": failures,
        "metrics": {
            "lufs_i": lufs_i,
            "true_peak_db": true_peak_db,
            "max_digital_peak": round(max_digital_peak, 4),
            "max_silence_run_sec": round(max_silence_run_s, 3),
            "max_silence_at_sec": max_silence_at_s,
            "rms_1s": rms_1s,
        },
    }


def check_beat_sync_and_drops(wav_path, script):
    y, sr = librosa.load(wav_path, sr=22050, mono=True)
    hop = 512
    oenv = librosa.onset.onset_strength(y=y, sr=sr, hop_length=hop)
    tempo_raw, beat_frames = librosa.beat.beat_track(y=y, sr=sr, onset_envelope=oenv)
    est_bpm = float(np.atleast_1d(tempo_raw)[0])
    target_bpm = float(script.get("meta", {}).get("music", {}).get("bpm") or 0.0)
    guided_bpm = None
    if target_bpm > 0.0:
        tempo_g, beat_frames_g = librosa.beat.beat_track(y=y, sr=sr, onset_envelope=oenv, start_bpm=target_bpm)
        guided_bpm = float(np.atleast_1d(tempo_g)[0])

    failures = []
    rel_err = None
    matched_mult = None
    if target_bpm > 0.0:
        pool = [est_bpm]
        if guided_bpm is not None:
            pool.append(guided_bpm)
        candidates = []
        for val in pool:
            for m in (1.0, 2.0, 0.5):
                candidates.append((m, val, abs(val * m - target_bpm) / target_bpm))
        best_m, best_v, best_e = min(candidates, key=lambda x: x[2])
        rel_err = round(best_e, 4)
        matched_mult = best_m
        if best_v == guided_bpm and best_e <= 0.05:
            beat_frames = beat_frames_g
            est_bpm = guided_bpm
        if best_e > 0.05:
            failures.append(
                f"estimated audio tempo {est_bpm:.2f} BPM does not match script music.bpm {target_bpm:.2f} "
                f"(best harmonic {best_m}x error {best_e*100:.1f}% > 5%)"
            )

    # Frame-level onset envelope (~23ms hop=512)
    times = librosa.frames_to_time(np.arange(len(oenv)), sr=sr, hop_length=hop)
    peaks = librosa.util.peak_pick(oenv, pre_max=3, post_max=3, pre_avg=3, post_avg=4, delta=0.5, wait=4)
    peak_times = times[peaks] if len(peaks) else np.array([])
    p90_onset = float(np.percentile(oenv, 85)) if len(oenv) else 0.0

    # Also locate spectral beat times
    beat_times = librosa.frames_to_time(beat_frames, sr=sr, hop_length=hop)

    drops_cfg = script.get("qaAnchors", {}).get("drops", [])
    drop_results = []
    for d in drops_cfg:
        t_drop = float(d["t"])
        label = d.get("label", f"drop@{t_drop:.2f}s")
        min_ratio = d.get("minRmsRatio")

        # Nearest onset peak OR strong local onset spike OR beat within +-0.16s
        win_mask = (times >= t_drop - 0.16) & (times <= t_drop + 0.16)
        local_max_onset = float(np.max(oenv[win_mask])) if np.any(win_mask) else 0.0
        nearest_peak_dist = float(np.min(np.abs(peak_times - t_drop))) if len(peak_times) else 999.0
        nearest_beat_dist = float(np.min(np.abs(beat_times - t_drop))) if len(beat_times) else 999.0
        transient_hit = (
            nearest_peak_dist <= 0.16
            or nearest_beat_dist <= 0.16
            or local_max_onset >= max(1.0, p90_onset)
        )

        # RMS ratio across drop
        pre_i0 = max(0, int((t_drop - 2.5) * sr))
        pre_i1 = max(pre_i0 + 1, int((t_drop - 0.10) * sr))
        post_i0 = max(0, int(t_drop * sr))
        post_i1 = min(len(y), int((t_drop + 2.0) * sr))
        pre_rms = float(np.sqrt(np.mean(y[pre_i0:pre_i1] ** 2))) if pre_i1 > pre_i0 else 0.0
        post_rms = float(np.sqrt(np.mean(y[post_i0:post_i1] ** 2))) if post_i1 > post_i0 else 0.0
        rms_ratio = post_rms / max(1e-5, pre_rms)

        drop_ok = True
        if not transient_hit:
            drop_ok = False
            failures.append(
                f"drop '{label}' at {t_drop:.3f}s lacks onset/beat within +-0.16s "
                f"(nearestPeak={nearest_peak_dist:.3f}s, nearestBeat={nearest_beat_dist:.3f}s)"
            )
        if min_ratio is not None and rms_ratio < float(min_ratio):
            drop_ok = False
            failures.append(
                f"drop '{label}' at {t_drop:.3f}s RMS jump ratio {rms_ratio:.2f} < minRmsRatio {min_ratio}"
            )

        drop_results.append({
            "label": label,
            "t": t_drop,
            "transient_hit": transient_hit,
            "nearest_peak_dist": round(nearest_peak_dist, 4),
            "nearest_beat_dist": round(nearest_beat_dist, 4),
            "local_max_onset": round(local_max_onset, 3),
            "pre_rms": round(pre_rms, 4),
            "post_rms": round(post_rms, 4),
            "rms_ratio": round(rms_ratio, 3),
            "min_rms_ratio": min_ratio,
            "pass": drop_ok,
        })

    # Optional cue alignment check against extracted beats (with subdivided 8th-note grid)
    beat_grid = set(beat_times.tolist())
    if len(beat_times) >= 2:
        mids = 0.5 * (beat_times[:-1] + beat_times[1:])
        beat_grid = np.sort(np.concatenate([beat_times, mids]))
    else:
        beat_grid = beat_times

    aligned_cues_cfg = script.get("qaAnchors", {}).get("beatAlignedCues", [])
    cue_results = []
    if aligned_cues_cfg and len(beat_grid):
        for c in aligned_cues_cfg:
            tc = float(c["t"])
            d_beat = float(np.min(np.abs(beat_grid - tc)))
            d_peak = float(np.min(np.abs(peak_times - tc))) if len(peak_times) else 999.0
            hit = min(d_beat, d_peak) <= 0.14
            cue_results.append({"label": c.get("label", f"cue@{tc:.2f}"), "t": tc, "dist_s": round(min(d_beat, d_peak), 4), "aligned": hit})
        hit_ratio = sum(1 for x in cue_results if x["aligned"]) / len(cue_results)
        if hit_ratio < 0.75:
            missed = [x for x in cue_results if not x["aligned"]]
            failures.append(f"only {hit_ratio*100:.0f}% of beatAlignedCues hit beat grid (<75%); missed={missed[:4]}")

    return {
        "pass": len(failures) == 0,
        "failures": failures,
        "metrics": {
            "estimated_bpm": round(est_bpm, 2),
            "target_bpm": target_bpm,
            "matched_harmonic": matched_mult,
            "bpm_rel_error": rel_err,
            "drops": drop_results,
            "beat_aligned_cues": cue_results,
        },
    }


def decode_5fps_frames(video_path):
    proc = subprocess.run([
        "ffmpeg", "-v", "error", "-i", video_path,
        "-vf", "fps=5,scale=270:480",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1",
    ], capture_output=True, check=True)
    raw = proc.stdout
    frame_bytes = 480 * 270 * 3
    n_frames = len(raw) // frame_bytes
    arr = np.frombuffer(raw[: n_frames * frame_bytes], dtype=np.uint8).reshape((n_frames, 480, 270, 3)).astype(np.float32)
    return arr


def is_in_intervals(t_sec, intervals):
    for iv in intervals:
        if float(iv.get("tStart", 0)) - 0.1 <= t_sec <= float(iv.get("tEnd", 0)) + 0.1:
            return True
    return False


def check_visual_motion_health(frames, script):
    luma = 0.299 * frames[:, :, :, 0] + 0.587 * frames[:, :, :, 1] + 0.114 * frames[:, :, :, 2]
    mean_luma = luma.mean(axis=(1, 2))
    diffs = np.abs(luma[1:] - luma[:-1]).mean(axis=(1, 2)) if len(luma) > 1 else np.array([])

    # Consecutive runs > 0.4s (> 2 frames at 5fps)
    def max_run(cond_arr):
        best = 0
        best_idx = -1
        cur = 0
        for i, c in enumerate(cond_arr):
            if c:
                cur += 1
                if cur > best:
                    best = cur
                    best_idx = i - cur + 1
            else:
                cur = 0
        return best * 0.2, (best_idx * 0.2 if best_idx >= 0 else None)

    black_run_s, black_at = max_run(mean_luma < 4.0)
    white_run_s, white_at = max_run(mean_luma > 246.0)

    allowed_holds = script.get("qaAnchors", {}).get("allowedHolds", [])
    freeze_run_s = 0.0
    freeze_at = None
    cur_f = 0
    for i, d in enumerate(diffs):
        t_frame = (i + 1) * 0.2
        if d < 0.30 and not is_in_intervals(t_frame, allowed_holds):
            cur_f += 1
            if cur_f * 0.2 > freeze_run_s:
                freeze_run_s = cur_f * 0.2
                freeze_at = round((i - cur_f + 1) * 0.2, 2)
        else:
            cur_f = 0

    # Advisory pacing, tactical dwell & game-end inspection from edit script
    board_segs = script.get("boardSegments", [])
    callout_spans = script.get("calloutSpans", [])
    state_by_ply = {int(s["ply"]): s for s in script.get("states", []) if "ply" in s}

    def overlaps_callout_span(t0, t1):
        return any(
            float(sp.get("tEnd", 0.0)) > t0 + 0.05 and float(sp.get("tStart", 0.0)) < t1 - 0.05
            for sp in callout_spans
        )

    interesting_keys = (
        "calloutPill", "evalSurge", "miniClimax", "shatter",
        "zoom", "beatPunch", "lightning", "neonBeam",
        "starburst", "lasers", "pinLockSq", "gameEnd", "showGameEnd",
    )
    max_flat_flow_s = 0.0
    max_flat_at_s = None
    cur_flat_s = 0.0
    cur_flat_start = None
    rushed_tactical_moves = []
    for seg in board_segs:
        seg_t0 = float(seg.get("tStart", 0.0))
        seg_t1 = float(seg.get("tEnd", 0.0))
        dur_seg = max(0.0, seg_t1 - seg_t0)
        has_span = overlaps_callout_span(seg_t0, seg_t1)
        is_flat_flow = (seg.get("tier") == "flow") and not has_span and not any(bool(seg.get(k)) for k in interesting_keys)
        if is_flat_flow:
            if cur_flat_s <= 0.0:
                cur_flat_start = seg_t0
            cur_flat_s += dur_seg
            if cur_flat_s > max_flat_flow_s:
                max_flat_flow_s = cur_flat_s
                max_flat_at_s = round(cur_flat_start, 2)
        else:
            cur_flat_s = 0.0
            cur_flat_start = None

        if not seg.get("staticHold") and seg.get("tier") == "story":
            ply_val = seg.get("ply")
            st = state_by_ply.get(int(ply_val), {}) if ply_val is not None else {}
            cls = str(seg.get("badgeOverride") or st.get("classification") or "").lower()
            san = str(seg.get("san") or st.get("san") or f"ply_{ply_val}")
            if cls in ("blunder", "brilliant") and dur_seg < 1.8:
                rushed_tactical_moves.append({
                    "ply": ply_val, "san": san, "classification": cls,
                    "duration_sec": round(dur_seg, 2), "min_sec": 1.8,
                })
            elif cls == "mistake" and dur_seg < 1.2:
                rushed_tactical_moves.append({
                    "ply": ply_val, "san": san, "classification": cls,
                    "duration_sec": round(dur_seg, 2), "min_sec": 1.2,
                })

    has_game_end = bool(script.get("gameEnd")) or any(
        bool(seg.get("gameEnd") or seg.get("showGameEnd")) for seg in board_segs[-4:]
    )

    warnings = []
    if board_segs and max_flat_flow_s > 5.5:
        warnings.append(
            f"flat flow span of {max_flat_flow_s:.2f}s at t={max_flat_at_s:.1f}s (>5.5s without calloutPill/calloutSpans/evalSurge/beatPunch/zoom)"
        )
    if rushed_tactical_moves:
        sample = ", ".join(
            f"{m['san']} ({m['classification']} {m['duration_sec']}s < {m['min_sec']}s)"
            for m in rushed_tactical_moves[:4]
        )
        warnings.append(f"rushed tactical story moves detected: {sample}")
    if board_segs and not has_game_end:
        warnings.append("missing end-of-game King termination marker (gameEnd / showGameEnd) in final segments")

    failures = []
    if black_run_s > 0.4:
        failures.append(f"near-black run of {black_run_s:.2f}s at t={black_at:.1f}s (>0.4s)")
    if white_run_s > 0.4:
        failures.append(f"stuck pure-white run of {white_run_s:.2f}s at t={white_at:.1f}s (>0.4s)")
    if freeze_run_s > 3.5:
        failures.append(f"unintentional static freeze of {freeze_run_s:.2f}s at t={freeze_at:.1f}s (>3.5s)")

    return {
        "pass": len(failures) == 0,
        "failures": failures,
        "warnings": warnings,
        "metrics": {
            "frames_5fps": int(len(frames)),
            "min_mean_luma": round(float(mean_luma.min()), 2),
            "max_mean_luma": round(float(mean_luma.max()), 2),
            "max_black_run_sec": round(black_run_s, 2),
            "max_white_run_sec": round(white_run_s, 2),
            "max_unintentional_freeze_sec": round(freeze_run_s, 2),
            "max_unintentional_freeze_at_sec": freeze_at,
            "max_flat_flow_span_sec": round(max_flat_flow_s, 2),
            "max_flat_flow_at_sec": max_flat_at_s,
            "has_game_end_marker": has_game_end,
            "rushed_tactical_moves": rushed_tactical_moves,
        },
    }


def check_safe_zone_and_cutaway_bleed(frames, script):
    luma = 0.299 * frames[:, :, :, 0] + 0.587 * frames[:, :, :, 1] + 0.114 * frames[:, :, :, 2]
    timeline = script.get("timeline", [])
    n_frames = len(frames)

    # Sample board gameplay segments (mode 25d or omitted) away from transitions
    gp_samples = []
    for seg in timeline:
        mode = seg.get("mode", "25d")
        if mode != "25d":
            continue
        t0, t1 = float(seg["tStart"]), float(seg["tEnd"])
        if t1 - t0 >= 0.35:
            gp_samples.append((t0 + t1) * 0.5)
    # Limit to up to 24 evenly spaced gameplay timestamps
    if len(gp_samples) > 24:
        idxs = np.linspace(0, len(gp_samples) - 1, 24, dtype=int)
        gp_samples = [gp_samples[i] for i in idxs]

    exp_w = int(script.get("meta", {}).get("width") or 1080)
    exp_h = int(script.get("meta", {}).get("height") or 1920)
    is_full_bleed_board = bool(script.get("meta", {}).get("fullBleedBoard")) or (exp_w == exp_h)

    failures = []
    safe_zone_details = []
    max_top_edge = 0.0
    max_bot_edge = 0.0
    if not is_full_bleed_board:
        for t_s in gp_samples:
            fi = min(n_frames - 1, max(0, int(round(t_s * 5.0))))
            fr = luma[fi]
            # Top y=0..95 -> 0..24; Bottom y=1720..1920 -> 430..480
            top_hi = float((np.abs(np.diff(fr[:24, :], axis=1)) > 18).mean() + (np.abs(np.diff(fr[:24, :], axis=0)) > 18).mean())
            bot_hi = float((np.abs(np.diff(fr[430:, :], axis=1)) > 18).mean() + (np.abs(np.diff(fr[430:, :], axis=0)) > 18).mean())
            max_top_edge = max(max_top_edge, top_hi)
            max_bot_edge = max(max_bot_edge, bot_hi)
            if top_hi > 0.05 or bot_hi > 0.05:
                safe_zone_details.append({"t": round(t_s, 2), "top_edge": round(top_hi, 4), "bot_edge": round(bot_hi, 4)})
        if len(safe_zone_details) >= 2:
            failures.append(f"HUD/text edge density > 0.05 inside Shorts extreme top/bottom zone across {len(safe_zone_details)} frames: {safe_zone_details[:3]}")

    # Check cutaways for full-bleed (detect hard neon card rectangle at x~64px/1016px)
    cutaways = script.get("qaAnchors", {}).get("cutaways", [])
    if not cutaways:
        for seg in timeline:
            if seg.get("mode") == "photo_cutaway":
                cutaways.append({"t": (float(seg["tStart"]) + float(seg["tEnd"])) * 0.5, "label": seg.get("headline", "cutaway"), "expectFullBleed": True})
    cutaway_results = []
    for cw in cutaways:
        t_c = float(cw["t"])
        label = cw.get("label", f"cutaway@{t_c:.2f}s")
        expect_full = bool(cw.get("expectFullBleed", True))
        fi = min(n_frames - 1, max(0, int(round(t_c * 5.0))))
        fr = luma[fi]
        # Middle vertical band y=440..1000 -> y=110..250 on 270x480
        mid = fr[110:250, :]
        gx = np.abs(np.diff(mid, axis=1))
        left_strip = float(mid[:, :12].mean())
        right_strip = float(mid[:, -12:].mean())
        left_spike = float(gx[:, 12:20].mean(axis=0).max())
        right_spike = float(gx[:, 249:258].mean(axis=0).max())
        boxed_card_detected = (left_spike > 28.0 and right_spike > 28.0 and left_strip < 28.0 and right_strip < 28.0)
        ok = (not expect_full) or (not boxed_card_detected)
        if not ok:
            failures.append(
                f"cutaway '{label}' at {t_c:.2f}s shows PowerPoint card border (L_spk={left_spike:.1f}, R_spk={right_spike:.1f}, L_str={left_strip:.1f}, R_str={right_strip:.1f})"
            )
        cutaway_results.append({
            "label": label,
            "t": t_c,
            "expect_full_bleed": expect_full,
            "left_spike": round(left_spike, 2),
            "right_spike": round(right_spike, 2),
            "left_strip_luma": round(left_strip, 2),
            "right_strip_luma": round(right_strip, 2),
            "boxed_card_detected": boxed_card_detected,
            "pass": ok,
        })

    return {
        "pass": len(failures) == 0,
        "failures": failures,
        "metrics": {
            "gameplay_samples": len(gp_samples),
            "max_top_edge": round(max_top_edge, 4),
            "max_bot_edge": round(max_bot_edge, 4),
            "cutaways": cutaway_results,
        },
    }


def check_env_hygiene(repo_root, allow_src_edit=False):
    failures = []
    # 1. Check orphan Chrome processes (exclude agy-browser-companion)
    pg = subprocess.run(["pgrep", "-af", r"chrome|chromium|headless_shell"], capture_output=True, text=True)
    orphans = [
        line.strip()
        for line in (pg.stdout or "").splitlines()
        if line.strip() and "agy-browser-companion" not in line
    ]
    if orphans:
        failures.append(f"orphan Chrome/headless processes detected: {orphans[:3]}")

    # 2. Check git diff src/
    src_diff_lines = []
    if not allow_src_edit:
        gd = subprocess.run(["git", "-C", repo_root, "diff", "--stat", "src/"], capture_output=True, text=True)
        src_diff_lines = [l.strip() for l in (gd.stdout or "").splitlines() if l.strip()]
        if src_diff_lines:
            failures.append(f"src/ directory was modified: {src_diff_lines}")

    return {
        "pass": len(failures) == 0,
        "failures": failures,
        "metrics": {
            "orphan_chrome_count": len(orphans),
            "src_diff_empty": len(src_diff_lines) == 0,
        },
    }


def main():
    parser = argparse.ArgumentParser(description="Automated QA Gate for Chess Shorts MP4")
    parser.add_argument("video", help="Path to rendered MP4")
    parser.add_argument("script", help="Path to edit_script.json")
    parser.add_argument("report_out", help="Path to write JSON QA report")
    parser.add_argument("--allow-src-edit", action="store_true", help="Allow changes under src/")
    args = parser.parse_args()

    video_path = os.path.abspath(args.video)
    script_path = os.path.abspath(args.script)
    report_path = os.path.abspath(args.report_out)
    repo_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

    if not os.path.exists(video_path):
        print(f"[qa_audio_visual] Missing video: {video_path}", file=sys.stderr)
        sys.exit(2)
    with open(script_path) as f:
        script = json.load(f)

    os.makedirs(os.path.dirname(report_path), exist_ok=True)
    tmp_wav = None
    try:
        fd, tmp_wav = tempfile.mkstemp(prefix="qa_audio_", suffix=".wav")
        os.close(fd)

        c1, duration = check_container_spec(video_path, script)
        c2 = check_audio_loudness_continuity(video_path, tmp_wav, duration)
        c3 = check_beat_sync_and_drops(tmp_wav, script)
        frames = decode_5fps_frames(video_path)
        c4 = check_visual_motion_health(frames, script)
        c5 = check_safe_zone_and_cutaway_bleed(frames, script)
        c6 = check_env_hygiene(repo_root, allow_src_edit=args.allow_src_edit)

        checks = {
            "container_spec": c1,
            "audio_loudness_continuity": c2,
            "beat_sync_and_drops": c3,
            "visual_motion_health": c4,
            "safe_zone_and_cutaway_bleed": c5,
            "env_hygiene": c6,
        }
        all_passed = all(c["pass"] for c in checks.values())
        report = {
            "video": video_path,
            "script": script_path,
            "autoPassed": all_passed,
            "checks": checks,
        }
        with open(report_path, "w") as f:
            json.dump(report, f, indent=2)

        for name, res in checks.items():
            tag = "PASS" if res["pass"] else "FAIL"
            print(f"  [{tag}] {name}" + (f" -> {res['failures']}" if not res["pass"] else ""))
        sys.exit(0 if all_passed else 2)
    finally:
        if tmp_wav and os.path.exists(tmp_wav):
            os.remove(tmp_wav)


if __name__ == "__main__":
    main()
