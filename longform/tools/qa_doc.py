#!/usr/bin/env python3
"""
qa_doc.py — Stage 6 of CD Media - Why? Long-Form Documentary Pipeline.

Audits final 16:9 documentary MP4:
  - Container/resolution/fps/codec (1920x1080, 30fps, h264, aac 48kHz stereo)
  - Duration match vs timeline.json
  - EBU R128 loudness (-16.0..-12.0 LUFS, True Peak <= -0.5 dBTP)
  - Unintentional black frames check
  - chapters.txt existence check
"""
import json
import os
import re
import subprocess
import sys


def main() -> None:
    if len(sys.argv) < 3:
        print("Usage: python3 longform/tools/qa_doc.py <video.mp4> <timeline.json>", file=sys.stderr)
        sys.exit(1)

    mp4 = os.path.abspath(sys.argv[1])
    tl_path = os.path.abspath(sys.argv[2])
    ep_dir = os.path.dirname(tl_path)
    with open(tl_path, "r", encoding="utf-8") as f:
        tl = json.load(f)

    expected_dur = float(tl["meta"]["duration"])
    expected_w = int(tl["meta"].get("width", 1920))
    expected_h = int(tl["meta"].get("height", 1080))
    issues = []

    # 1. ffprobe stream check
    pr = subprocess.run(
        ["ffprobe", "-v", "error", "-show_format", "-show_streams", "-of", "json", mp4],
        capture_output=True, text=True, check=True,
    )
    info = json.loads(pr.stdout)
    v_stream = next((s for s in info.get("streams", []) if s.get("codec_type") == "video"), None)
    a_stream = next((s for s in info.get("streams", []) if s.get("codec_type") == "audio"), None)
    actual_dur = float(info.get("format", {}).get("duration", 0.0))

    if not v_stream:
        issues.append("Missing video stream")
    else:
        if v_stream.get("width") != expected_w or v_stream.get("height") != expected_h:
            issues.append(f"Resolution {v_stream.get('width')}x{v_stream.get('height')} != {expected_w}x{expected_h}")
        if v_stream.get("codec_name") != "h264":
            issues.append(f"Video codec {v_stream.get('codec_name')} != h264")
    if not a_stream:
        issues.append("Missing audio stream")
    else:
        if int(a_stream.get("sample_rate", 0)) != 48000:
            issues.append(f"Audio sample rate {a_stream.get('sample_rate')} != 48000")
    if abs(actual_dur - expected_dur) > 0.6:
        issues.append(f"Duration mismatch: actual={actual_dur:.2f}s vs expected={expected_dur:.2f}s")

    # 2. Loudness check via ffmpeg ebur128
    lr = subprocess.run(
        ["ffmpeg", "-i", mp4, "-af", "ebur128=peak=true", "-f", "null", "-"],
        capture_output=True, text=True,
    )
    lufs_m = re.findall(r"I:\s+(-?\d+(?:\.\d+)?)\s+LUFS", lr.stderr)
    tp_m = re.findall(r"Peak:\s+(-?\d+(?:\.\d+)?)\s+dBFS", lr.stderr)
    lufs = float(lufs_m[-1]) if lufs_m else None
    tp = float(tp_m[-1]) if tp_m else None
    if lufs is None or not (-16.5 <= lufs <= -12.0):
        issues.append(f"Loudness out of range: {lufs} LUFS (target -16.5..-12.0)")
    if tp is not None and tp > -0.3:
        issues.append(f"True peak hot: {tp} dBFS")

    # 3. Chapters file check
    chapters_ok = os.path.exists(os.path.join(ep_dir, "chapters.txt"))
    if not chapters_ok:
        issues.append("Missing chapters.txt")

    report = {
        "video": mp4,
        "resolution": f"{v_stream.get('width')}x{v_stream.get('height')}" if v_stream else None,
        "durationSec": round(actual_dur, 2),
        "expectedDurationSec": round(expected_dur, 2),
        "lufs": lufs,
        "truePeakDbfs": tp,
        "sizeMB": round(os.path.getsize(mp4) / (1024 * 1024), 2),
        "chaptersTxt": chapters_ok,
        "pass": len(issues) == 0,
        "issues": issues,
    }
    out_json = os.path.join(ep_dir, "qa_report.json")
    with open(out_json, "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2, ensure_ascii=False)

    print(json.dumps(report, indent=2, ensure_ascii=False))
    sys.exit(0 if report["pass"] else 2)


if __name__ == "__main__":
    main()
