#!/usr/bin/env python3
"""
studio/kinetic_puzzle/clone_pipeline/compare_clone.py

Stage 5 of the Pixel-Exact Chess Clone Pipeline:
  Grades a rendered clone MP4 frame-for-frame against the reference MP4:
    - Per-frame MAE, PSNR, Gaussian SSIM across all frames
    - Clean-frame (non-montage, non-slam) MAE / PSNR / SSIM
    - 16-segment lag check (-3..+3 frames)
    - Residual ECC (dx, dy, dRot, dScale) on 12 clean benchmark frames
    - Outputs compare_report.json, 20-tile blend_sheet.jpg, 12-tile heatmap_sheet.jpg
    - Optionally outputs 1920x1080 side-by-side labeled comparison MP4 (-movflags +faststart)
"""
import argparse
import json
import os
import subprocess
import tempfile

import cv2
import numpy as np
from PIL import Image, ImageDraw

SEGMENTS = [
    ("01_e3_f0_39", 0, 40),
    ("02_Ke6_f40_69", 40, 70),
    ("03_e2_f70_104", 70, 105),
    ("04_Kf7_f105_134", 105, 135),
    ("05_e1Q_f135_162", 135, 163),
    ("06_miss_g6_f163_186", 163, 187),
    ("07_Mistake_f187_281", 187, 282),
    ("08_rewind_f282_285", 282, 286),
    ("09_windup_f286_319", 286, 320),
    ("10_drop_Rh6_f320_414", 320, 415),
    ("11_gxh6_g6_f415_460", 415, 461),
    ("12_greenSlam_f461_482", 461, 483),
    ("13_Kh8_g7_Kh7_f483_536", 483, 537),
    ("14_g8Q_morph_f537_554", 537, 555),
    ("15_mate_pull_f555_588", 555, 589),
    ("16_outro_f589_600", 589, 601),
]

SLAM_SET = set([320, 321, 338, 339, 355, 356, 373, 374, 390, 391, 460, 461, 462, 463, 464, 555, 556])


def load_video_rgb(path: str, sz: int = 270):
    raw = subprocess.check_output([
        "ffmpeg", "-v", "error", "-i", path,
        "-vf", f"scale={sz}:{sz}",
        "-f", "rawvideo", "-pix_fmt", "rgb24", "-",
    ])
    n = len(raw) // (sz * sz * 3)
    return np.frombuffer(raw[:n * sz * sz * 3], dtype=np.uint8).reshape((n, sz, sz, 3))


def ssim_gray(a_f32: np.ndarray, b_f32: np.ndarray) -> float:
    C1 = (0.01 * 255.0) ** 2
    C2 = (0.03 * 255.0) ** 2
    mu1 = cv2.GaussianBlur(a_f32, (11, 11), 1.5)
    mu2 = cv2.GaussianBlur(b_f32, (11, 11), 1.5)
    mu1_sq, mu2_sq, mu12 = mu1 * mu1, mu2 * mu2, mu1 * mu2
    s1 = cv2.GaussianBlur(a_f32 * a_f32, (11, 11), 1.5) - mu1_sq
    s2 = cv2.GaussianBlur(b_f32 * b_f32, (11, 11), 1.5) - mu2_sq
    s12 = cv2.GaussianBlur(a_f32 * b_f32, (11, 11), 1.5) - mu12
    num = (2.0 * mu12 + C1) * (2.0 * s12 + C2)
    den = (mu1_sq + mu2_sq + C1) * (s1 + s2 + C2)
    return float(np.mean(num / np.maximum(1e-6, den)))


def build_sbs_mp4(ref_mp4: str, clone_mp4: str, out_mp4: str, audio_wav: str = None):
    os.makedirs(os.path.dirname(os.path.abspath(out_mp4)), exist_ok=True)
    ov = Image.new("RGBA", (1920, 1080), (0, 0, 0, 0))
    draw = ImageDraw.Draw(ov)
    # Minimal crisp top labels strictly above the 1:1 videos (centered vertically in 1920x1080)
    draw.rectangle([20, 14, 240, 52], fill=(0, 0, 0, 195))
    draw.text((34, 26), "ORIGINAL REF (1440p)", fill=(0, 255, 160, 255))
    draw.rectangle([980, 14, 1230, 52], fill=(0, 0, 0, 195))
    draw.text((994, 26), "EXACT CLONE V1 (BATIDA)", fill=(255, 220, 70, 255))
    with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as tf:
        ov_png = tf.name
    try:
        ov.save(ov_png)
        cmd = ["ffmpeg", "-y", "-v", "error", "-i", ref_mp4, "-i", clone_mp4, "-i", ov_png]
        if audio_wav and os.path.exists(audio_wav):
            cmd += ["-i", audio_wav]
        filt = (
            "[0:v]scale=952:-2,setsar=1[a];"
            "[1:v]scale=952:-2,setsar=1[b];"
            "[a]pad=960:ih:0:0[a2];"
            "[b]pad=960:ih:8:0[b2];"
            "[a2][b2]hstack=inputs=2,pad=1920:1080:0:(1080-ih)/2:black[bg];"
            "[bg][2:v]overlay=0:0[v]"
        )
        cmd += ["-filter_complex", filt, "-map", "[v]"]
        if audio_wav and os.path.exists(audio_wav):
            cmd += ["-map", "3:a", "-c:a", "aac", "-b:a", "192k", "-shortest"]
        else:
            cmd += ["-map", "1:a?", "-c:a", "copy"]
        cmd += ["-c:v", "libx264", "-crf", "18", "-preset", "medium", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out_mp4]
        subprocess.run(cmd, check=True)
    finally:
        if os.path.exists(ov_png):
            os.remove(ov_png)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ref", required=True)
    ap.add_argument("--clone", required=True)
    ap.add_argument("--out-dir", required=True)
    ap.add_argument("--sbs-out", default=None)
    ap.add_argument("--audio", default=None)
    args = ap.parse_args()

    os.makedirs(args.out_dir, exist_ok=True)
    ref = load_video_rgb(args.ref, 270)
    cln = load_video_rgb(args.clone, 270)
    n = min(len(ref), len(cln))

    maes = np.zeros(n, dtype=np.float32)
    psnrs = np.zeros(n, dtype=np.float32)
    ssims = np.zeros(n, dtype=np.float32)
    for f in range(n):
        r_f = ref[f].astype(np.float32)
        c_f = cln[f].astype(np.float32)
        maes[f] = float(np.mean(np.abs(r_f - c_f)) / 255.0)
        mse = float(np.mean((r_f - c_f) ** 2))
        psnrs[f] = 48.0 if mse < 1e-4 else float(10.0 * np.log10((255.0 ** 2) / mse))
        rg = cv2.cvtColor(ref[f], cv2.COLOR_RGB2GRAY).astype(np.float32)
        cg = cv2.cvtColor(cln[f], cv2.COLOR_RGB2GRAY).astype(np.float32)
        ssims[f] = ssim_gray(rg, cg)

    clean_idxs = [f for f in range(min(n, 589)) if not (187 <= f <= 281) and f not in SLAM_SET]
    seg_rows = []
    for name, a, b in SEGMENTS:
        b = min(b, n)
        if a >= b:
            continue
        sm, sp, ss = maes[a:b], psnrs[a:b], ssims[a:b]
        wf = a + int(np.argmax(sm))
        best_lag, best_d = 0, 999.0
        if name != "16_outro_f589_600":
            for lag in range(-3, 4):
                va, vb = a + lag, b + lag
                if va < 0 or vb > n:
                    continue
                d = float(np.mean(np.abs(ref[a:b].astype(np.float32) - cln[va:vb].astype(np.float32))) / 255.0)
                if d < best_d:
                    best_d, best_lag = d, lag
        seg_rows.append({
            "segment": name,
            "mean_MAE": round(float(sm.mean()), 4),
            "max_MAE": round(float(sm.max()), 4),
            "worst_frame": int(wf),
            "mean_PSNR": round(float(sp.mean()), 2),
            "mean_SSIM": round(float(ss.mean()), 4),
            "best_lag": int(best_lag),
        })

    # Residual ECC check at 540p on 12 clean benchmark frames
    bench = [0, 30, 60, 120, 150, 178, 285, 335, 425, 475, 525, 571]
    ref_540 = load_video_rgb(args.ref, 540)
    cln_540 = load_video_rgb(args.clone, 540)
    ecc_rows = []
    for f in bench:
        if f >= n:
            continue
        rg = cv2.cvtColor(ref_540[f], cv2.COLOR_RGB2GRAY)
        cg = cv2.cvtColor(cln_540[f], cv2.COLOR_RGB2GRAY)
        warp = np.eye(2, 3, dtype=np.float32)
        try:
            _, warp = cv2.findTransformECC(rg, cg, warp, cv2.MOTION_AFFINE,
                                           (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 60, 1e-4))
            dx, dy = float(warp[0, 2]), float(warp[1, 2])
            rot = float(np.degrees(np.arctan2(warp[1, 0], warp[0, 0])))
            sc = float(np.hypot(warp[0, 0], warp[1, 0]))
        except Exception:
            dx = dy = rot = 0.0
            sc = 1.0
        ecc_rows.append({"f": f, "dx_540": round(dx, 2), "dy_540": round(dy, 2), "rot_deg": round(rot, 3), "scale": round(sc, 4)})

    # 20-tile 50/50 blend sheet
    blend_fs = [0, 15, 28, 60, 90, 120, 150, 178, 200, 230, 260, 298, 318, 320, 335, 355, 460, 525, 571, 599]
    blend_fs = [f for f in blend_fs if f < n]
    w = 270
    b_cv = Image.new("RGB", (5 * w, 4 * w), (10, 10, 12))
    b_dr = ImageDraw.Draw(b_cv)
    for idx, f in enumerate(blend_fs):
        rr, cc = divmod(idx, 5)
        bl = ((ref[f].astype(np.float32) + cln[f].astype(np.float32)) * 0.5).astype(np.uint8)
        b_cv.paste(Image.fromarray(bl), (cc * w, rr * w))
        b_dr.rectangle([cc * w + 2, rr * w + 2, cc * w + 150, rr * w + 20], fill=(0, 0, 0))
        b_dr.text((cc * w + 6, rr * w + 5), f"f{f:03d} d={maes[f]:.4f}", fill=(0, 255, 160))
    blend_path = os.path.join(args.out_dir, "blend_sheet.jpg")
    b_cv.save(blend_path, quality=92)

    # 12-tile REF | CLONE | 4x |DIFF| heatmap sheet (8 key frames + top 4 worst frames spaced >= 6f)
    worst_sorted = np.argsort(maes)[::-1]
    worst_pick = []
    for wf in worst_sorted:
        wf = int(wf)
        if all(abs(wf - p) >= 6 for p in worst_pick):
            worst_pick.append(wf)
        if len(worst_pick) == 4:
            break
    h_frames = [0, 30, 178, 222, 335, 461, 525, 571] + worst_pick
    h_frames = [f for f in h_frames if f < n]
    h_cv = Image.new("RGB", (w * 6, w * 6), (10, 10, 12))
    h_dr = ImageDraw.Draw(h_cv)
    for idx, f in enumerate(h_frames[:12]):
        rr, cp = divmod(idx, 2)
        x0, y0 = cp * (w * 3), rr * w
        r_im, c_im = ref[f], cln[f]
        err = np.clip(np.abs(r_im.astype(np.float32) - c_im.astype(np.float32)) * 4.0, 0, 255).astype(np.uint8)
        h_cv.paste(Image.fromarray(r_im), (x0, y0))
        h_cv.paste(Image.fromarray(c_im), (x0 + w, y0))
        h_cv.paste(Image.fromarray(err), (x0 + 2 * w, y0))
        h_dr.rectangle([x0 + 2, y0 + 2, x0 + 160, y0 + 20], fill=(0, 0, 0))
        h_dr.text((x0 + 5, y0 + 5), f"REF f{f:03d} d={maes[f]:.4f}", fill=(0, 255, 140))
        h_dr.rectangle([x0 + w + 2, y0 + 2, x0 + w + 95, y0 + 20], fill=(0, 0, 0))
        h_dr.text((x0 + w + 5, y0 + 5), f"CLN f{f:03d}", fill=(255, 200, 60))
        h_dr.rectangle([x0 + 2 * w + 2, y0 + 2, x0 + 2 * w + 100, y0 + 20], fill=(0, 0, 0))
        h_dr.text((x0 + 2 * w + 5, y0 + 5), "4x |DIFF|", fill=(255, 80, 120))
    hm_path = os.path.join(args.out_dir, "heatmap_sheet.jpg")
    h_cv.save(hm_path, quality=92)

    if args.sbs_out:
        build_sbs_mp4(args.ref, args.clone, args.sbs_out, args.audio)

    report = {
        "ref": args.ref,
        "clone": args.clone,
        "frames_compared": int(n),
        "global": {
            "mean_MAE": round(float(maes.mean()), 4),
            "median_MAE": round(float(np.median(maes)), 4),
            "max_MAE": round(float(maes.max()), 4),
            "worst_frame": int(np.argmax(maes)),
            "mean_PSNR": round(float(psnrs.mean()), 2),
            "mean_SSIM": round(float(ssims.mean()), 4),
        },
        "clean_frames": {
            "count": len(clean_idxs),
            "mean_MAE": round(float(maes[clean_idxs].mean()), 4),
            "mean_PSNR": round(float(psnrs[clean_idxs].mean()), 2),
            "mean_SSIM": round(float(ssims[clean_idxs].mean()), 4),
        },
        "segments": seg_rows,
        "ecc_residuals": ecc_rows,
        "blend_sheet": blend_path,
        "heatmap_sheet": hm_path,
        "sbs_mp4": args.sbs_out,
    }
    rep_path = os.path.join(args.out_dir, "compare_report.json")
    with open(rep_path, "w", encoding="utf-8") as fp:
        json.dump(report, fp, indent=2)

    print(f"\n=== CLONE PIXEL GRADE REPORT ({n} frames) ===")
    print(f"GLOBAL: mean_MAE={report['global']['mean_MAE']:.4f}  median_MAE={report['global']['median_MAE']:.4f}  mean_PSNR={report['global']['mean_PSNR']:.2f} dB  mean_SSIM={report['global']['mean_SSIM']:.4f}  worst=f{report['global']['worst_frame']} ({report['global']['max_MAE']:.4f})")
    print(f"CLEAN : mean_MAE={report['clean_frames']['mean_MAE']:.4f}  mean_PSNR={report['clean_frames']['mean_PSNR']:.2f} dB  mean_SSIM={report['clean_frames']['mean_SSIM']:.4f}  (n={len(clean_idxs)})")
    print("\nPER-SEGMENT:")
    for r in seg_rows:
        print(f"  {r['segment']:<24} MAE={r['mean_MAE']:.4f} (max={r['max_MAE']:.4f} f{r['worst_frame']:03d})  PSNR={r['mean_PSNR']:5.2f} dB  SSIM={r['mean_SSIM']:.4f}  lag={r['best_lag']:+d}")
    print("\nECC RESIDUALS (540p):")
    for e in ecc_rows:
        print(f"  f{e['f']:03d}: dx={e['dx_540']:+5.2f}px  dy={e['dy_540']:+5.2f}px  rot={e['rot_deg']:+6.3f}d  sc={e['scale']:.4f}")
    print(f"\nArtifacts: {rep_path} | {blend_path} | {hm_path}")


if __name__ == "__main__":
    main()
