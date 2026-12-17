#!/usr/bin/env python3
"""
gen_depth_maps.py — Generates smooth 2.5D portrait & scene depth relief maps
from authentic official FIDE photographs for Three.js displacementMap 2.5D meshes.
Uses luminance-weighted subject separation + anatomical face/torso relief dome
+ multi-scale Gaussian smoothing so the 3D mesh deforms smoothly without noise spikes.
"""
import os
import numpy as np
from PIL import Image, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "assets/v6_depth")
os.makedirs(OUT_DIR, exist_ok=True)


def make_portrait_depth(src_rel: str, dst_name: str, face_cx: float = 0.50, face_cy: float = 0.34, face_rx: float = 0.24, face_ry: float = 0.25):
    src = os.path.join(ROOT, src_rel)
    img = Image.open(src).convert("RGB").resize((512, 682), Image.LANCZOS)
    arr = np.asarray(img, dtype=np.float32) / 255.0
    h, w, _ = arr.shape

    # Smooth luminance channel (official Salesforce FIDE studio portraits have bright illuminated face/subject against dark studio backdrop!)
    lum = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]

    # Coordinate grids
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    nx = xx / w
    ny = yy / h

    # 1. Anatomical head/face dome (nose & brow closest to camera)
    df = np.sqrt(((nx - face_cx) / face_rx) ** 2 + ((ny - face_cy) / face_ry) ** 2)
    face_dome = np.clip(1.0 - df, 0.0, 1.0) ** 1.35

    # 2. Shoulders / torso forward relief below head
    dt = np.sqrt(((nx - face_cx) / 0.44) ** 2 + ((ny - (face_cy + 0.46)) / 0.36) ** 2)
    torso_dome = np.clip(1.0 - dt, 0.0, 1.0) ** 1.2 * 0.72

    # 3. Subject foreground silhouette mask from luminance + local contrast
    # Smooth soft threshold so dark studio background recedes cleanly to Z=0
    subj_mask = np.clip((lum - 0.06) / 0.38, 0.0, 1.0) ** 0.85

    # Combine anatomical relief + subtle fine facial surface luminance contours
    depth = np.maximum(face_dome, torso_dome) * (0.45 + 0.55 * subj_mask) + 0.22 * lum * subj_mask
    depth = np.clip(depth, 0.0, 1.0)

    # Multi-pass Gaussian blur for silky-smooth 3D mesh displacement (zero jagged spikes)
    d_img = Image.fromarray((depth * 255).astype(np.uint8), mode="L")
    d_img = d_img.filter(ImageFilter.GaussianBlur(radius=9))
    d_arr = np.asarray(d_img, dtype=np.float32) / 255.0

    # Add gentle fine detail (eyes/nose/collar relief) back at low amplitude
    fine_img = Image.fromarray((np.clip(lum * subj_mask, 0, 1) * 255).astype(np.uint8), mode="L").filter(ImageFilter.GaussianBlur(radius=2.5))
    fine_arr = np.asarray(fine_img, dtype=np.float32) / 255.0
    final_d = np.clip(0.84 * d_arr + 0.16 * fine_arr, 0.0, 1.0)

    # Normalize full dynamic range 0..255
    lo, hi = np.percentile(final_d, 2), np.percentile(final_d, 99.5)
    final_d = np.clip((final_d - lo) / max(1e-4, hi - lo), 0.0, 1.0)

    out_path = os.path.join(OUT_DIR, dst_name)
    Image.fromarray((final_d * 255).astype(np.uint8), mode="L").save(out_path)
    print(f"Saved 2.5D depth map -> {out_path} ({w}x{h})")


def make_scene_depth(src_rel: str, dst_name: str, cx: float = 0.5, cy: float = 0.45):
    src = os.path.join(ROOT, src_rel)
    img = Image.open(src).convert("RGB").resize((640, 480), Image.LANCZOS)
    arr = np.asarray(img, dtype=np.float32) / 255.0
    h, w, _ = arr.shape
    lum = 0.299 * arr[:, :, 0] + 0.587 * arr[:, :, 1] + 0.114 * arr[:, :, 2]
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    nx, ny = xx / w, yy / h
    radial = np.clip(1.0 - np.sqrt(((nx - cx) / 0.55) ** 2 + ((ny - cy) / 0.58) ** 2), 0.0, 1.0)
    # Foreground bottom + central subject pops toward camera
    depth = 0.55 * radial + 0.25 * ny + 0.20 * lum
    d_img = Image.fromarray((np.clip(depth, 0, 1) * 255).astype(np.uint8), mode="L").filter(ImageFilter.GaussianBlur(radius=10))
    out_path = os.path.join(OUT_DIR, dst_name)
    d_img.save(out_path)
    print(f"Saved 2.5D scene depth -> {out_path}")


if __name__ == "__main__":
    make_portrait_depth("assets/salesforce_fide/sindarov-p1.jpg", "sindarov_depth.png", 0.50, 0.35, 0.24, 0.24)
    make_portrait_depth("assets/salesforce_fide/gukesh-p1.jpg", "gukesh_depth.png", 0.50, 0.34, 0.24, 0.25)
    make_scene_depth("assets/fide_g13/WCM-2026-D13-Handshake.jpg", "handshake_depth.png", 0.50, 0.52)
    make_scene_depth("assets/fide_g13/WCM-2026-Closing.jpg", "trophy_depth.png", 0.50, 0.42)
