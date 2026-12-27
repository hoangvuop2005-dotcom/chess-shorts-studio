#!/usr/bin/env python3
"""sbs.py <ref.mp4> <clone.mp4> <out.mp4> [--left REAL] [--right CLONE]
16:9 1920x1080 side-by-side for review: reference left, clone right, labels above each half,
reference audio. Labels are a PIL-made transparent PNG (many ffmpeg builds have no drawtext)."""
import argparse, subprocess, tempfile, os
from PIL import Image, ImageDraw, ImageFont

ap = argparse.ArgumentParser()
ap.add_argument("ref"); ap.add_argument("clone"); ap.add_argument("out")
ap.add_argument("--left", default="REAL"); ap.add_argument("--right", default="CLONE")
a = ap.parse_args()

fps = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=r_frame_rate",
                      "-of", "csv=p=0", a.ref], capture_output=True, text=True).stdout.strip() or "30"
import json
_st = json.loads(subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0",
    "-show_entries", "stream=width,height", "-of", "json", a.ref], capture_output=True, text=True).stdout)["streams"][0]
_rw, _rh = int(_st["width"]), int(_st["height"])
_is_sq = _rw == _rh
_hw = 952
_hh = int(round(_hw * _rh / _rw / 2)) * 2
_out_w, _out_h = (1920, max(1080, _hh + 120)) if _is_sq else (1920, 1080)
_pad_y = (_out_h - _hh) // 2
im = Image.new("RGBA", (_out_w, _out_h), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
f = None
for p in ["/System/Library/Fonts/Supplemental/Arial Bold.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
          "C:/Windows/Fonts/arialbd.ttf"]:
    if os.path.exists(p):
        f = ImageFont.truetype(p, 40); break
if f is None:
    f = ImageFont.load_default()
_ly = max(10, _pad_y - 52)
for cx, t, c in [(480, a.left, (255, 255, 255)), (1440, a.right, (255, 80, 80))]:
    b = d.textbbox((0, 0), t, font=f); d.text((cx - (b[2] - b[0]) // 2, _ly), t, font=f, fill=c)
lab = os.path.join(tempfile.mkdtemp(), "labels.png"); im.save(lab)
subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", a.ref, "-i", a.clone, "-i", lab, "-filter_complex",
                f"[0:v]scale={_hw}:{_hh},setsar=1[a];[1:v]scale={_hw}:{_hh},setsar=1[b];[a]pad=960:ih:0:0[a2];"
                f"[b]pad=960:ih:8:0[b2];[a2][b2]hstack=inputs=2,pad={_out_w}:{_out_h}:0:{_pad_y}:black[s];[s][2:v]overlay=0:0[v]",
                "-map", "[v]", "-map", "0:a?", "-c:v", "libx264", "-crf", "17", "-pix_fmt", "yuv420p", "-r", fps,
                "-c:a", "aac", "-shortest", a.out], check=True)
print(a.out)
