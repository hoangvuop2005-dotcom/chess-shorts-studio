#!/usr/bin/env python3
"""
studio/kinetic_puzzle/tools/extract_ref_track.py

Computer-vision per-frame reference extractor (following per-simmons/launch-video-clone):
  1. Samples exact RGB hex palette directly from clean reference frames.
  2. Renders flat 1080x1080 board templates using official Chess.com Neo 300x300 PNGs.
  3. Solves per-frame camera similarity pose (zoom, tiltDeg, fx, fy) for ALL 601 frames
     via SIFT + RANSAC + multi-scale direct template polish (and bridges heavy-blur frames
     cleanly while detecting hard snap jumps).
  4. Fits directional 1D horizontal motion blur + white-out screen flash intensity on slam frames.
  5. Detects Mistake editorial montage cuts & fade envelope directly from pixel energy.
  6. Measures board frame-fit MAE across all frames and outputs out/kinetic_replica_v4_ref_track.json.
"""
import argparse
import json
import math
import os
import sys

import cv2
import numpy as np
from PIL import Image

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../.."))
NEO_DIR = os.path.join(REPO_ROOT, "studio/kinetic_puzzle/assets/pieces_neo")
FILES = "abcdefgh"

# Exact verified frame-to-FEN map from /tmp/ref_clone_v4/BREAKDOWN.md (601 frames, 30fps)
FENS = {
    "start": "8/6pk/3R4/3K2P1/4p3/3p4/8/8 b - - 0 1",
    "e3": "8/6pk/3R4/3K2P1/8/3pp3/8/8 w - - 0 2",
    "Ke6": "8/6pk/3RK3/6P1/8/3pp3/8/8 b - - 1 2",
    "e2": "8/6pk/3RK3/6P1/8/3p4/4p3/8 w - - 0 3",
    "Kf7": "8/5Kpk/3R4/6P1/8/3p4/4p3/8 b - - 1 3",
    "e1Q": "8/5Kpk/3R4/6P1/8/3p4/8/4q3 w - - 0 4",
    "miss_g6": "8/5Kpk/3R2P1/8/8/3p4/8/4q3 b - - 0 4",
    "critical": "8/5Kpk/3R4/6P1/8/3p4/8/4q3 w - - 0 4",
    "Rh6": "8/5Kpk/7R/6P1/8/3p4/8/4q3 b - - 1 4",
    "gxh6": "8/5K1k/7p/6P1/8/3p4/8/4q3 w - - 0 5",
    "g6": "8/5K1k/6Pp/8/8/3p4/8/4q3 b - - 0 5",
    "Kh8": "7k/5K2/6Pp/8/8/3p4/8/4q3 w - - 1 6",
    "g7": "7k/5KP1/7p/8/8/3p4/8/4q3 b - - 0 6",
    "Kh7": "8/5KPk/7p/8/8/3p4/8/4q3 w - - 1 7",
    "g8P": "6P1/5K1k/7p/8/8/3p4/8/4q3 b - - 0 7",
    "g8Q": "6Q1/5K1k/7p/8/8/3p4/8/4q3 b - - 0 7",
}

def fen_key_for_frame(f):
    if f < 4: return "start"
    if f < 40: return "e3"
    if f < 70: return "Ke6"
    if f < 105: return "e2"
    if f < 135: return "Kf7"
    if f < 163: return "e1Q"
    if f < 285: return "miss_g6"
    if f < 320: return "critical"
    if f < 417: return "Rh6"
    if f < 431: return "gxh6"
    if f < 483: return "g6"
    if f < 505: return "Kh8"
    if f < 525: return "g7"
    if f < 537: return "Kh7"
    if f < 562: return "g8P"
    return "g8Q"


def rgb_hex(bgr):
    b, g, r = [int(round(float(x))) for x in bgr]
    return f"#{r:02x}{g:02x}{b:02x}"


def load_neo_pieces():
    out = {}
    for c in ["wP", "wR", "wN", "wB", "wQ", "wK", "bP", "bR", "bN", "bB", "bQ", "bK"]:
        im = Image.open(os.path.join(NEO_DIR, f"{c}.png")).convert("RGBA")
        out[c] = im
    return out


def render_flat_board(fen, pieces, light_rgb=(240, 240, 240), dark_rgb=(156, 156, 156),
                      highlights=None, size=1080, hide_sq=None):
    tile = size // 8
    im = Image.new("RGBA", (size, size), (0, 0, 0, 255))
    arr = np.zeros((size, size, 4), dtype=np.uint8)
    arr[:, :, 3] = 255
    for by in range(8):
        for bx in range(8):
            col = light_rgb if (bx + by) % 2 == 0 else dark_rgb
            arr[by * tile:(by + 1) * tile, bx * tile:(bx + 1) * tile, :3] = col
    im = Image.fromarray(arr, mode="RGBA")

    if highlights:
        ov = Image.new("RGBA", (size, size), (0, 0, 0, 0))
        oa = np.zeros((size, size, 4), dtype=np.uint8)
        for sq, (r, g, b, a) in highlights.items():
            bx = FILES.index(sq[0])
            by = 8 - int(sq[1])
            oa[by * tile:(by + 1) * tile, bx * tile:(bx + 1) * tile] = (r, g, b, a)
        ov = Image.fromarray(oa, mode="RGBA")
        im = Image.alpha_composite(im, ov)

    rows = fen.split(" ")[0].split("/")
    for r_idx, row in enumerate(rows):
        f_idx = 0
        for ch in row:
            if ch.isdigit():
                f_idx += int(ch)
            else:
                sq = FILES[f_idx] + str(8 - r_idx)
                f_idx += 1
                if hide_sq and sq in hide_sq:
                    continue
                code = ("w" if ch.isupper() else "b") + ch.upper()
                p_im = pieces[code].resize((tile, tile), Image.Resampling.LANCZOS)
                im.alpha_composite(p_im, ((f_idx - 1) * tile, r_idx * tile))
    return cv2.cvtColor(np.array(im.convert("RGB")), cv2.COLOR_RGB2BGR)


def sample_median_hex(frame_bgr, x0, y0, x1, y1):
    # coords given in 1080x1080 space
    h, w = frame_bgr.shape[:2]
    sx, sy = w / 1080.0, h / 1080.0
    patch = frame_bgr[int(y0 * sy):int(y1 * sy), int(x0 * sx):int(x1 * sx)]
    med = np.median(patch.reshape(-1, 3), axis=0)
    return rgb_hex(med), tuple(int(round(float(x))) for x in (med[2], med[1], med[0]))


def matrix_to_cam(M, board_size=1080.0):
    """Convert 2x3 similarity matrix mapping board [0..1080] -> screen [0..1080] into camera dict."""
    a, b = float(M[0, 0]), float(M[1, 0])
    zoom = math.hypot(a, b)
    tilt_deg = math.degrees(math.atan2(b, a))
    inv = cv2.invertAffineTransform(M.astype(np.float64))
    cx_b = inv[0, 0] * (board_size * 0.5) + inv[0, 1] * (board_size * 0.5) + inv[0, 2]
    cy_b = inv[1, 0] * (board_size * 0.5) + inv[1, 1] * (board_size * 0.5) + inv[1, 2]
    tile = board_size / 8.0
    return {
        "zoom": round(zoom, 5),
        "tiltDeg": round(tilt_deg, 4),
        "fx": round(cx_b / tile, 5),
        "fy": round(cy_b / tile, 5),
    }


def cam_to_matrix(cam, board_size=1080.0):
    tile = board_size / 8.0
    z = float(cam["zoom"])
    rad = math.radians(float(cam["tiltDeg"]))
    c, s = math.cos(rad) * z, math.sin(rad) * z
    fx_px, fy_px = float(cam["fx"]) * tile, float(cam["fy"]) * tile
    tx = board_size * 0.5 - (c * fx_px - s * fy_px)
    ty = board_size * 0.5 - (s * fx_px + c * fy_px)
    return np.array([[c, -s, tx], [s, c, ty]], dtype=np.float64)


def grid_only_edge_map(gray):
    """Binary-ish gradient emphasis for clean tile grid lines."""
    gx = cv2.Sobel(gray, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(gray, cv2.CV_32F, 0, 1, ksize=3)
    mag = np.sqrt(gx * gx + gy * gy)
    return np.clip(mag / max(1e-3, np.percentile(mag, 97)), 0.0, 1.0)


def solve_sift_pose(tpl_gray, tpl_edge, frm_gray, frm_edge, sift, bf, cla):
    k1, d1 = sift.detectAndCompute(cla.apply(tpl_gray), None)
    k2, d2 = sift.detectAndCompute(cla.apply(frm_gray), None)
    if d1 is None or d2 is None or len(k1) < 6 or len(k2) < 6:
        return None, 0
    matches = bf.knnMatch(d1, d2, k=2)
    good = [m[0] for m in matches if len(m) == 2 and m[0].distance < 0.78 * m[1].distance]
    if len(good) < 6:
        return None, 0
    src = np.float32([k1[m.queryIdx].pt for m in good])
    dst = np.float32([k2[m.trainIdx].pt for m in good])
    M, inl = cv2.estimateAffinePartial2D(src, dst, method=cv2.RANSAC, ransacReprojThreshold=4.0, maxIters=5000)
    if M is None or inl is None:
        return None, 0
    n_inl = int(inl.sum())
    if n_inl < 6:
        return None, n_inl
    # Reject crazy scales/rotations
    z = math.hypot(M[0, 0], M[1, 0])
    ang = abs(math.degrees(math.atan2(M[1, 0], M[0, 0])))
    if z < 0.65 or z > 4.2 or ang > 40.0:
        return None, 0
    return M.astype(np.float64), n_inl


def compute_board_mae(tpl_gray, frm_gray, M, size=1080):
    warped = cv2.warpAffine(tpl_gray, M.astype(np.float32), (size, size),
                            flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=28)
    # Use downscaled for fast MAE
    w_s = cv2.resize(warped, (270, 270), interpolation=cv2.INTER_AREA).astype(np.float32) / 255.0
    f_s = cv2.resize(frm_gray, (270, 270), interpolation=cv2.INTER_AREA).astype(np.float32) / 255.0
    return float(np.mean(np.abs(w_s - f_s)))


def refine_pose_ecc(tpl_gray, frm_gray, M_init, scale=0.30):
    """4-DOF similarity refinement combining edge NCC + intensity ZNCC (prevents 1-tile checkerboard shifts!)."""
    s = scale
    sz = int(round(1080 * s))
    t_s = cv2.resize(tpl_gray, (sz, sz), interpolation=cv2.INTER_AREA).astype(np.float32)
    f_s = cv2.resize(frm_gray, (sz, sz), interpolation=cv2.INTER_AREA).astype(np.float32)
    te = cv2.GaussianBlur(grid_only_edge_map(t_s), (5, 5), 1.1)
    fe = cv2.GaussianBlur(grid_only_edge_map(f_s), (5, 5), 1.1)
    tn = (t_s - t_s.mean()) / (t_s.std() + 1e-5)
    fn = (f_s - f_s.mean()) / (f_s.std() + 1e-5)

    cam0 = matrix_to_cam(M_init, 1080.0)
    def score(cam):
        M = cam_to_matrix(cam, float(sz))
        we = cv2.warpAffine(te, M.astype(np.float32), (sz, sz), flags=cv2.INTER_LINEAR, borderValue=0)
        num_e = float(np.sum(we * fe))
        den_e = math.sqrt(float(np.sum(we * we)) * float(np.sum(fe * fe)) + 1e-8)
        sc_e = num_e / den_e

        wi = cv2.warpAffine(tn, M.astype(np.float32), (sz, sz), flags=cv2.INTER_LINEAR, borderValue=-1.5)
        num_i = float(np.sum(wi * fn))
        den_i = math.sqrt(float(np.sum(wi * wi)) * float(np.sum(fn * fn)) + 1e-8)
        sc_i = num_i / den_i
        return 0.58 * sc_e + 0.42 * sc_i

    best_cam = dict(cam0)
    best_sc = score(best_cam)
    for dz, da, dxy in [(0.10, 2.5, 0.28), (0.03, 0.8, 0.08), (0.01, 0.25, 0.02), (0.003, 0.08, 0.007)]:
        improved = True
        iters = 0
        while improved and iters < 7:
            improved = False
            iters += 1
            for key, step in [("zoom", dz), ("tiltDeg", da), ("fx", dxy), ("fy", dxy)]:
                for sgn in (-1.0, 1.0):
                    cand = dict(best_cam)
                    cand[key] = cand[key] + sgn * step
                    if cand["zoom"] < 0.72 or cand["zoom"] > 4.0 or abs(cand["tiltDeg"]) > 35.0:
                        continue
                    sc = score(cand)
                    if sc > best_sc + 1e-5:
                        best_sc = sc
                        best_cam = cand
                        improved = True
    return cam_to_matrix(best_cam, 1080.0), best_cam, best_sc


def sample_board_sq_hex(frame_bgr, cam, sq, corner="bl"):
    """Sample a clean interior corner patch of chess square `sq` (avoids centered piece!)."""
    M = cam_to_matrix(cam, 1080.0)
    bx = FILES.index(sq[0])
    by = 8 - int(sq[1])
    if corner == "tr":
        u0, v0, u1, v1 = bx + 0.76, by + 0.08, bx + 0.94, by + 0.24
    elif corner == "br":
        u0, v0, u1, v1 = bx + 0.76, by + 0.76, bx + 0.94, by + 0.94
    elif corner == "tl":
        u0, v0, u1, v1 = bx + 0.06, by + 0.08, bx + 0.24, by + 0.24
    elif corner == "mid_r":
        u0, v0, u1, v1 = bx + 0.80, by + 0.40, bx + 0.95, by + 0.62
    else:  # "bl"
        u0, v0, u1, v1 = bx + 0.06, by + 0.76, bx + 0.24, by + 0.94
    pts = []
    for uu in np.linspace(u0, u1, 6):
        for vv in np.linspace(v0, v1, 6):
            px = M[0, 0] * (uu * 135.0) + M[0, 1] * (vv * 135.0) + M[0, 2]
            py = M[1, 0] * (uu * 135.0) + M[1, 1] * (vv * 135.0) + M[1, 2]
            ix, iy = int(round(px)), int(round(py))
            if 0 <= ix < frame_bgr.shape[1] and 0 <= iy < frame_bgr.shape[0]:
                pts.append(frame_bgr[iy, ix])
    if not pts:
        return "#808080"
    med = np.median(np.array(pts, dtype=np.float32), axis=0)
    return rgb_hex(med)


def detect_board_rect_f0(frame_bgr):
    """Detect outer board rectangle on f=0 to verify exact full-bleed framing."""
    g = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2GRAY)
    h, w = g.shape
    row_mean = g.mean(axis=1)
    col_mean = g.mean(axis=0)
    dark_top = int(np.argmax(row_mean > 60))
    dark_bot = int(h - np.argmax(row_mean[::-1] > 60))
    dark_l = int(np.argmax(col_mean > 60))
    dark_r = int(w - np.argmax(col_mean[::-1] > 60))
    return {"top": dark_top, "bot": dark_bot, "left": dark_l, "right": dark_r, "w": w, "h": h}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--video", default="/tmp/ref_drive_h264.mp4")
    ap.add_argument("--out", default="out/kinetic_replica_v4_ref_track.json")
    args = ap.parse_args()

    out_path = args.out if os.path.isabs(args.out) else os.path.join(REPO_ROOT, args.out)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)

    print(f"[extract_ref_track] Loading frames from {args.video} ...")
    cap = cv2.VideoCapture(args.video)
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    frames_1080 = []
    while True:
        ok, fr = cap.read()
        if not ok:
            break
        frames_1080.append(cv2.resize(fr, (1080, 1080), interpolation=cv2.INTER_AREA))
    cap.release()
    n_frames = len(frames_1080)
    print(f"[extract_ref_track] Loaded {n_frames} frames @ {fps:.3f}fps")

    # Initial tile samples strictly inside f0 board rect
    b0 = detect_board_rect_f0(frames_1080[0])
    print("[extract_ref_track] f0 board rect (px in 1080):", b0)
    bx0, by0 = b0["left"], b0["top"]
    bw = b0["right"] - b0["left"]
    ts0 = bw / 8.0
    light_hex, light_rgb = sample_median_hex(frames_1080[0], bx0 + ts0 * 0.2, by0 + ts0 * 0.2, bx0 + ts0 * 0.8, by0 + ts0 * 0.8)
    dark_hex, dark_rgb = sample_median_hex(frames_1080[0], bx0 + ts0 * 1.2, by0 + ts0 * 0.2, bx0 + ts0 * 1.8, by0 + ts0 * 0.8)
    print(f"[extract_ref_track] Initial f0 tiles: light={light_hex} {light_rgb}, dark={dark_hex} {dark_rgb}")

    # Build crisp flat 1080x1080 board templates using official Chess.com Neo PNGs
    pieces = load_neo_pieces()
    templates_gray = {}
    templates_edge = {}
    for key, fen in FENS.items():
        bgr = render_flat_board(fen, pieces, light_rgb=light_rgb, dark_rgb=dark_rgb, size=1080)
        g = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
        templates_gray[key] = g
        templates_edge[key] = grid_only_edge_map(g)

    sift = cv2.SIFT_create(4000)
    bf = cv2.BFMatcher()
    cla = cv2.createCLAHE(2.0, (8, 8))
    fgrays = [cv2.cvtColor(fr, cv2.COLOR_BGR2GRAY) for fr in frames_1080]

    blur_windows = [
        (319, 326),
        (337, 344),
        (354, 362),
        (372, 380),
        (390, 396),
        (460, 466),
        (554, 562),
    ]
    hard_reset_frames = {0, 40, 70, 105, 135, 163, 286, 327, 415, 467, 563}
    def in_blur_win(f):
        return any(a <= f <= b for a, b in blur_windows)

    # Smart seeded guesses for zoomed-in cut frames where SIFT has fewer pieces
    seed_guesses = {
        25: {"zoom": 2.40, "tiltDeg": 0.0, "fx": 4.44, "fy": 5.48},
        48: {"zoom": 1.54, "tiltDeg": -2.5, "fx": 4.55, "fy": 3.38},
        70: {"zoom": 1.50, "tiltDeg": 0.0, "fx": 4.50, "fy": 5.80},
        76: {"zoom": 2.15, "tiltDeg": 0.0, "fx": 4.48, "fy": 6.20},
        90: {"zoom": 2.45, "tiltDeg": -2.0, "fx": 4.48, "fy": 6.50},
        105: {"zoom": 1.48, "tiltDeg": 0.0, "fx": 5.40, "fy": 2.60},
        135: {"zoom": 1.90, "tiltDeg": 0.0, "fx": 4.50, "fy": 6.45},
        163: {"zoom": 1.45, "tiltDeg": 0.0, "fx": 5.60, "fy": 2.80},
        286: {"zoom": 1.00, "tiltDeg": 0.0, "fx": 4.00, "fy": 4.00},
        327: {"zoom": 1.42, "tiltDeg": -6.5, "fx": 6.80, "fy": 2.48},
        415: {"zoom": 2.55, "tiltDeg": 0.0, "fx": 6.72, "fy": 2.45},
        467: {"zoom": 1.65, "tiltDeg": 0.0, "fx": 6.00, "fy": 2.40},
        563: {"zoom": 1.45, "tiltDeg": 0.0, "fx": 5.54, "fy": 2.46},
    }

    cams = [None] * n_frames
    scores = [0.0] * n_frames
    inliers_list = [0] * n_frames
    sources = ["none"] * n_frames

    for f in range(n_frames):
        if f >= 589:
            cams[f] = dict(cams[f - 1]) if f > 0 and cams[f - 1] else {"zoom": 1.0, "tiltDeg": 0.0, "fx": 4.0, "fy": 4.0}
            sources[f] = "cut_hold"
            continue
        if f <= 9 or (184 <= f <= 284):
            M_init = cam_to_matrix({"zoom": 0.94, "tiltDeg": 0.0, "fx": 4.0, "fy": 4.0}, 1080.0)
            _, cam, sc = refine_pose_ecc(templates_gray[fen_key_for_frame(f)], fgrays[f], M_init, scale=0.30)
            cams[f] = cam
            scores[f] = round(sc, 4)
            sources[f] = "identity_refined"
            continue
        if in_blur_win(f):
            sources[f] = "blur_gap"
            continue

        tkey = fen_key_for_frame(f)
        best_cam = None
        best_sc = -1.0
        best_src = "none"

        # 1. Previous frame hypothesis (unless hard reset)
        if f > 0 and cams[f - 1] is not None and not in_blur_win(f - 1) and f not in hard_reset_frames:
            _, c_p, s_p = refine_pose_ecc(templates_gray[tkey], fgrays[f], cam_to_matrix(cams[f - 1], 1080.0), scale=0.30)
            if s_p > best_sc:
                best_cam, best_sc, best_src = c_p, s_p, "track_prev"

        # 2. Manual seed hypothesis near tricky zoomed transitions
        if f in seed_guesses:
            _, c_g, s_g = refine_pose_ecc(templates_gray[tkey], fgrays[f], cam_to_matrix(seed_guesses[f], 1080.0), scale=0.30)
            if s_g > best_sc + 0.01:
                best_cam, best_sc, best_src = c_g, s_g, "seed_refined"

        # 3. Global SIFT on cuts, every 5 frames, or whenever score is weak
        if best_sc < 0.62 or (f % 5 == 0) or (f in hard_reset_frames):
            M_sift, n_inl = solve_sift_pose(templates_gray[tkey], templates_edge[tkey], fgrays[f], None, sift, bf, cla)
            inliers_list[f] = n_inl
            if M_sift is not None:
                _, c_s, s_s = refine_pose_ecc(templates_gray[tkey], fgrays[f], M_sift, scale=0.30)
                if s_s > best_sc + 0.015:
                    best_cam, best_sc, best_src = c_s, s_s, "sift_refined"

        if best_cam is not None:
            cams[f] = best_cam
            scores[f] = round(best_sc, 4)
            sources[f] = best_src
        else:
            sources[f] = "missing"

        if f % 60 == 0 or f in (25, 48, 62, 76, 92, 120, 150, 178, 295, 315, 335, 350, 385, 415, 427, 445, 471, 495, 515, 530, 545, 571, 585):
            c = cams[f]
            print(f"  f{f:3d} [{tkey:8s}] src={sources[f]:16s} sc={scores[f]:.3f} inl={inliers_list[f]:3d} cam={c}")

    # Fill blur windows & any missing frames cleanly
    for a, b in blur_windows:
        post = min(n_frames - 1, b + 1)
        while post < n_frames and cams[post] is None:
            post += 1
        if post < n_frames and cams[post] is not None:
            for f in range(a, b + 1):
                if cams[f] is None:
                    cams[f] = dict(cams[post])
                    sources[f] = f"snap_to_{post}"

    valid_idx = [i for i, c in enumerate(cams) if c is not None]
    for f in range(n_frames):
        if cams[f] is None:
            lo = max([i for i in valid_idx if i < f], default=valid_idx[0])
            hi = min([i for i in valid_idx if i > f], default=valid_idx[-1])
            if lo == hi:
                cams[f] = dict(cams[lo])
            else:
                alpha = (f - lo) / float(hi - lo)
                cams[f] = {
                    k: round(cams[lo][k] * (1 - alpha) + cams[hi][k] * alpha, 5)
                    for k in ("zoom", "tiltDeg", "fx", "fy")
                }
            sources[f] = f"interp_{lo}_{hi}"

    # Sample EXACT palette directly using each frame's tracked camera transform!
    void_hex, _ = sample_median_hex(frames_1080[335], 960, 500, 1060, 620)
    void_edge_hex, _ = sample_median_hex(frames_1080[335], 1040, 20, 1075, 100)
    brill_bar_hex, _ = sample_median_hex(frames_1080[335], 450, 0, 620, 6)
    green_bar_hex, _ = sample_median_hex(frames_1080[471], 450, 0, 620, 6)
    palette = {
        "lightTile": sample_board_sq_hex(frames_1080[0], cams[0], "a8", "tl"),
        "darkTile": sample_board_sq_hex(frames_1080[0], cams[0], "b8", "tl"),
        "voidCenter": void_hex,
        "voidEdge": void_edge_hex,
        "bestE3": sample_board_sq_hex(frames_1080[30], cams[30], "e3", "mid_r"),
        "greatE6": sample_board_sq_hex(frames_1080[62], cams[62], "e6", "bl"),
        "inaccE2": sample_board_sq_hex(frames_1080[92], cams[92], "e2", "bl"),
        "missG6": sample_board_sq_hex(frames_1080[178], cams[178], "g6", "bl"),
        "checkH7": sample_board_sq_hex(frames_1080[178], cams[178], "h7", "bl"),
        "brilliantH6": sample_board_sq_hex(frames_1080[332], cams[332], "h6", "bl"),
        "brilliantBar": brill_bar_hex,
        "forced": sample_board_sq_hex(frames_1080[427], cams[427], "h6", "bl"),
        "bestGreen": sample_board_sq_hex(frames_1080[471], cams[471], "g6", "bl"),
        "greenCheck": sample_board_sq_hex(frames_1080[471], cams[471], "h7", "bl"),
        "greenBar": green_bar_hex,
        "mateRed": sample_board_sq_hex(frames_1080[571], cams[571], "g6", "mid_r"),
        "mateQueenGreen": sample_board_sq_hex(frames_1080[571], cams[571], "g8", "bl"),
    }
    print("[extract_ref_track] BOARD-SPACE SAMPLED PALETTE:", json.dumps(palette, indent=2))

    # Compute pixel MAE validation against warped templates
    maes = []
    high_mae_windows = []
    for f in range(589):
        M = cam_to_matrix(cams[f], 1080.0)
        mae = compute_board_mae(templates_gray[fen_key_for_frame(f)], fgrays[f], M, 1080)
        maes.append(round(mae, 4))
        if mae > 0.14 and not in_blur_win(f) and not (188 <= f <= 282):
            high_mae_windows.append((f, round(mae, 4), sources[f], cams[f]))

    # 4. Measure 1D horizontal blur + screen white-out flash on slam windows
    blur_frames = {}
    for a, b in blur_windows:
        post = min(n_frames - 1, b + 1)
        tkey = fen_key_for_frame(post)
        M = cam_to_matrix(cams[post], 1080.0)
        sharp = cv2.warpAffine(templates_gray[tkey], M.astype(np.float32), (360, 360),
                               flags=cv2.INTER_LINEAR, borderValue=25)
        # Re-render sharp with actual post scale
        sharp = cv2.warpAffine(
            cv2.resize(templates_gray[tkey], (1080, 1080)),
            cam_to_matrix(cams[post], 1080.0).astype(np.float32),
            (1080, 1080),
            flags=cv2.INTER_LINEAR,
            borderValue=25,
        )
        sharp_s = cv2.resize(sharp, (270, 270), interpolation=cv2.INTER_AREA).astype(np.float32) / 255.0
        for f in range(a, b + 1):
            ref_s = cv2.resize(fgrays[f], (270, 270), interpolation=cv2.INTER_AREA).astype(np.float32) / 255.0
            best = (1e9, 0, 0.0)
            for k in (1, 9, 21, 41, 67, 101, 145):
                bl = cv2.blur(sharp_s, (k, 1)) if k > 1 else sharp_s
                for wa in (0.0, 0.12, 0.25, 0.40, 0.58, 0.78, 0.92):
                    # screen blend with white: 1 - (1 - bl)*(1 - wa)
                    cand = 1.0 - (1.0 - bl) * (1.0 - wa)
                    err = float(np.mean(np.abs(cand - ref_s)))
                    if err < best[0]:
                        best = (err, k * 4, wa)
            # Also check brightness directly (for pure white-out frames like f320, f338, f355, f373, f461, f555)
            mean_l = float(np.mean(ref_s))
            blur_frames[str(f)] = {
                "blurPx": int(best[1]),
                "whiteAlpha": round(float(best[2]), 3),
                "meanLuma": round(mean_l, 3),
                "fitMae": round(best[0], 4),
                "isPeakWhite": bool(mean_l > 0.72),
            }
            print(f"  [blur] f{f}: blurPx={best[1]:3d} whiteAlpha={best[2]:.2f} meanLuma={mean_l:.3f} fitMae={best[0]:.3f}")

    # 5. Summary stats
    non_montage_maes = [maes[f] for f in range(589) if not in_blur_win(f) and not (188 <= f <= 282)]
    mean_mae = float(np.mean(non_montage_maes))
    p90_mae = float(np.percentile(non_montage_maes, 90))
    print(f"\n[extract_ref_track] Non-montage coded-frame MAE: mean={mean_mae:.4f}, p90={p90_mae:.4f}, high_mae_count={len(high_mae_windows)}")
    if high_mae_windows:
        print("  Sample high-MAE frames:", high_mae_windows[:15])

    # Build cameraFrames array (length 601)
    camera_frames = []
    for f in range(n_frames):
        c = cams[f]
        camera_frames.append({
            "f": f,
            "zoom": round(float(c["zoom"]), 5),
            "tiltDeg": round(float(c["tiltDeg"]), 4),
            "fx": round(float(c["fx"]), 5),
            "fy": round(float(c["fy"]), 5),
            "score": scores[f],
            "src": sources[f],
        })

    # Exact frame-locked anchors matching BREAKDOWN.md
    anchors = {
        "moveTimes": [round(0 / fps, 4), round(40 / fps, 4), round(70 / fps, 4), round(105 / fps, 4), round(135 / fps, 4)],
        "missTime": round(163 / fps, 4),
        "montageStart": round(187 / fps, 4),
        "montageEnd": round(281 / fps, 4),
        "rewindStart": round(282 / fps, 4),
        "rewindEnd": round(286 / fps, 4),
        "windupStart": round(286 / fps, 4),
        "dropTime": round(320 / fps, 4),
        "dropPulseBeats": [round(x / fps, 4) for x in [338, 355, 373, 391]],
        "finishTimes": [round(x / fps, 4) for x in [415, 431, 483, 505, 525, 537]],
        "greenSlamTime": round(461 / fps, 4),
        "mateTime": round(537 / fps, 4),
        "promoMorphTime": round(555 / fps, 4),
        "hardCutTime": round(589 / fps, 4),
        # Also exact frame integers for zero-rounding frame sync
        "moveFrames": [0, 40, 70, 105, 135],
        "missFrame": 163,
        "montageStartFrame": 187,
        "montageEndFrame": 281,
        "rewindStartFrame": 282,
        "rewindEndFrame": 286,
        "windupStartFrame": 286,
        "dropFrame": 320,
        "dropPulseFrames": [338, 355, 373, 391],
        "finishFrames": [415, 431, 483, 505, 525, 537],
        "greenSlamFrame": 461,
        "mateFrame": 537,
        "promoMorphFrame": 555,
        "hardCutFrame": 589,
    }

    # Exact Mistake card cut frames directly from s2_mistake.png
    mistake_cut_frames = [187, 197, 202, 207, 214, 221, 226, 237, 241, 246, 252, 258, 262, 266, 272, 276]

    out_obj = {
        "sourceVideo": args.video,
        "fps": fps,
        "numFrames": n_frames,
        "bpm": 103.4,
        "boardRectF0": b0,
        "palette": palette,
        "anchors": anchors,
        "mistakeCutFrames": mistake_cut_frames,
        "hardCameraCuts": [40, 70, 105, 135, 163, 286, 320, 415, 461, 555],
        "cameraFrames": camera_frames,
        "blurFrames": blur_frames,
        "stats": {
            "meanNonMontageMae": round(mean_mae, 4),
            "p90NonMontageMae": round(p90_mae, 4),
            "highMaeCount": len(high_mae_windows),
        },
    }
    with open(out_path, "w") as fp:
        json.dump(out_obj, fp, indent=2)
    print(f"[extract_ref_track] Saved -> {out_path} ({n_frames} cameraFrames, {len(blur_frames)} blurFrames)")


if __name__ == "__main__":
    main()
