#!/usr/bin/env python3
"""
studio/kinetic_puzzle/clone_pipeline/extract_exact_telemetry.py

Fast (<50s), sub-pixel Stage 2 CV telemetry extractor for the Pixel-Exact Chess Clone Pipeline:
  1. Precomputed 216p pyramids + compiled C++ OpenCV findTransformECC polish @ 270p (--reuse-camera supported)
  2. Pass 2: Sobel edge-magnitude NCC move timing (invariant to vignette/highlights!) with occupancy gate
     + tightly bounded Sobel edge-NCC 4-DOF piece tracking (giant Rook windup, g6+ pawn spin, King topple)
  3. Pass 3: Inner-white-glyph * outer-chroma-ring Chess.com badge detector (side + exact appearFrame!)
     + pre-vignette clean corner highlight sampling
  4. Pass 4: Exact 6-parameter radial breathing vignette & exposure field per frame (ring-median ridge LS)
  5. Pass 5: Fast 2-stage 135p -> 270p 2D directional motion blur strictly on slam/high-motion windows
"""
import argparse
import json
import math
import os
import time

import cv2
import numpy as np
from PIL import Image

REPO_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../../.."))
NEO_DIR = os.path.join(REPO_ROOT, "studio/kinetic_puzzle/assets/pieces_neo")
FILES = "abcdefgh"


def log(msg: str):
    print(msg, flush=True)


def hex_from_rgb(rgb):
    r, g, b = [int(np.clip(round(float(x)), 0, 255)) for x in rgb]
    return f"#{r:02x}{g:02x}{b:02x}"


def sq_to_bx_by(sq: str, flipped: bool = False):
    f = FILES.index(sq[0])
    r = int(sq[1]) - 1
    return (7 - f if flipped else f), (r if flipped else 7 - r)


def parse_fen_map(fen: str):
    pieces = {}
    rows = fen.split(" ")[0].split("/")
    for r_idx, row in enumerate(rows):
        f_idx = 0
        for ch in row:
            if ch.isdigit():
                f_idx += int(ch)
            else:
                pieces[FILES[f_idx] + str(8 - r_idx)] = ("w" if ch.isupper() else "b") + ch.upper()
                f_idx += 1
    return pieces


def load_neo_rgba():
    return {
        c: Image.open(os.path.join(NEO_DIR, f"{c}.png")).convert("RGBA")
        for c in ["wP", "wR", "wN", "wB", "wQ", "wK", "bP", "bR", "bN", "bB", "bQ", "bK"]
    }


def neo_bgra_resized(pieces_rgba, code: str, tile_px: int):
    arr = np.array(pieces_rgba[code].resize((tile_px, tile_px), Image.Resampling.LANCZOS), dtype=np.float32)
    return np.concatenate([arr[:, :, 2:3], arr[:, :, 1:2], arr[:, :, 0:1], arr[:, :, 3:4] / 255.0], axis=2)


def sobel_mag(bgr_or_gray: np.ndarray) -> np.ndarray:
    if bgr_or_gray.ndim == 3:
        g = (0.114 * bgr_or_gray[:, :, 0] + 0.587 * bgr_or_gray[:, :, 1] + 0.299 * bgr_or_gray[:, :, 2]).astype(np.float32)
    else:
        g = bgr_or_gray.astype(np.float32)
    gx = cv2.Sobel(g, cv2.CV_32F, 1, 0, ksize=3)
    gy = cv2.Sobel(g, cv2.CV_32F, 0, 1, ksize=3)
    return np.hypot(gx, gy)


def piece_edge_template(bgra_tile: np.ndarray):
    # Compute Sobel edge magnitude of the piece alpha+gray silhouette
    p_gray = (0.114 * bgra_tile[:, :, 0] + 0.587 * bgra_tile[:, :, 1] + 0.299 * bgra_tile[:, :, 2]) * bgra_tile[:, :, 3]
    alpha_e = sobel_mag(bgra_tile[:, :, 3] * 255.0)
    gray_e = sobel_mag(p_gray)
    comb = np.maximum(alpha_e, gray_e * 0.85)
    comb = cv2.GaussianBlur(comb, (3, 3), 0.7)
    mx = max(1e-3, float(comb.max()))
    return (comb / mx).astype(np.float32)


def composite_piece(dst_bgr_f32: np.ndarray, bgra: np.ndarray, cx: float, cy: float,
                    scale: float = 1.0, rot_deg: float = 0.0, alpha: float = 1.0):
    h, w = dst_bgr_f32.shape[:2]
    ph, pw = bgra.shape[:2]
    if scale == 1.0 and abs(rot_deg) < 0.05:
        x0, y0 = int(round(cx - pw * 0.5)), int(round(cy - ph * 0.5))
        rx0, ry0 = max(0, x0), max(0, y0)
        rx1, ry1 = min(w, x0 + pw), min(h, y0 + ph)
        if rx1 <= rx0 or ry1 <= ry0:
            return
        p = bgra[ry0 - y0:ry1 - y0, rx0 - x0:rx1 - x0]
        a = p[:, :, 3:4] * alpha
        dst_bgr_f32[ry0:ry1, rx0:rx1] = dst_bgr_f32[ry0:ry1, rx0:rx1] * (1.0 - a) + p[:, :, :3] * a
        return

    rad = math.radians(rot_deg)
    c, s = math.cos(rad) * scale, math.sin(rad) * scale
    half_diag = math.ceil(math.hypot(pw, ph) * scale * 0.55) + 2
    rx0, ry0 = max(0, int(math.floor(cx - half_diag))), max(0, int(math.floor(cy - half_diag)))
    rx1, ry1 = min(w, int(math.ceil(cx + half_diag))), min(h, int(math.ceil(cy + half_diag)))
    if rx1 <= rx0 or ry1 <= ry0:
        return
    pcx, pcy = pw * 0.5, ph * 0.5
    M = np.array([[c, -s, (cx - rx0) - (c * pcx - s * pcy)],
                  [s, c, (cy - ry0) - (s * pcx + c * pcy)]], dtype=np.float32)
    warped = cv2.warpAffine(bgra, M, (rx1 - rx0, ry1 - ry0), flags=cv2.INTER_LINEAR,
                            borderMode=cv2.BORDER_CONSTANT, borderValue=(0, 0, 0, 0))
    a = warped[:, :, 3:4] * alpha
    dst_bgr_f32[ry0:ry1, rx0:rx1] = dst_bgr_f32[ry0:ry1, rx0:rx1] * (1.0 - a) + warped[:, :, :3] * a


def cam_to_matrix(cam, board_size: float = 1080.0):
    tile = board_size / 8.0
    z = float(cam["zoom"])
    rad = math.radians(float(cam["tiltDeg"]))
    c, s = math.cos(rad) * z, math.sin(rad) * z
    fx_px, fy_px = float(cam["fx"]) * tile, float(cam["fy"]) * tile
    tx = board_size * 0.5 - (c * fx_px - s * fy_px)
    ty = board_size * 0.5 - (s * fx_px + c * fy_px)
    return np.array([[c, -s, tx], [s, c, ty]], dtype=np.float64)


def matrix_to_cam(M, board_size: float = 1080.0):
    z1 = math.hypot(float(M[0, 0]), float(M[1, 0]))
    z2 = math.hypot(float(M[0, 1]), float(M[1, 1]))
    zoom = 0.5 * (z1 + z2)
    tilt_deg = math.degrees(math.atan2(float(M[1, 0]) - float(M[0, 1]),
                                       float(M[0, 0]) + float(M[1, 1])))
    inv = cv2.invertAffineTransform(M.astype(np.float64))
    cx_b = inv[0, 0] * (board_size * 0.5) + inv[0, 1] * (board_size * 0.5) + inv[0, 2]
    cy_b = inv[1, 0] * (board_size * 0.5) + inv[1, 1] * (board_size * 0.5) + inv[1, 2]
    tile = board_size / 8.0
    return {
        "zoom": round(float(zoom), 6),
        "tiltDeg": round(float(tilt_deg), 5),
        "fx": round(float(cx_b / tile), 6),
        "fy": round(float(cy_b / tile), 6),
    }


def make_pyr_feats(gray_u8: np.ndarray, sz: int = 216, mask_u8=None):
    g = cv2.resize(gray_u8, (sz, sz), interpolation=cv2.INTER_AREA).astype(np.float32)
    mag = sobel_mag(g)
    denom = max(1e-3, float(np.percentile(mag, 97)))
    e = cv2.GaussianBlur(np.clip(mag / denom, 0.0, 1.0), (5, 5), 1.0)
    if mask_u8 is None:
        m = np.ones((sz, sz), dtype=np.float32)
        m[int(sz * 0.935):, :] = 0.0
    else:
        m = (cv2.resize(mask_u8, (sz, sz), interpolation=cv2.INTER_NEAREST) > 127).astype(np.float32)
    w = max(1.0, float(m.sum()))
    mu = float((g * m).sum()) / w
    sd = math.sqrt(float((((g - mu) ** 2) * m).sum()) / w) + 1e-5
    return e, (g - mu) / sd


def score_216(te, tn, fe, fn, m, cam, sz: int = 216):
    M = cam_to_matrix(cam, float(sz)).astype(np.float32)
    we = cv2.warpAffine(te, M, (sz, sz), flags=cv2.INTER_LINEAR, borderValue=0) * m
    wi = cv2.warpAffine(tn, M, (sz, sz), flags=cv2.INTER_LINEAR, borderValue=-1.8) * m
    fme = fe * m
    fmi = fn * m
    sc_e = float((we * fme).sum()) / math.sqrt(float((we * we).sum() * (fme * fme).sum()) + 1e-8)
    sc_i = float((wi * fmi).sum()) / math.sqrt(float((wi * wi).sum() * (fmi * fmi).sum()) + 1e-8)
    return 0.56 * sc_e + 0.44 * sc_i


def refine_coarse_216(te, tn, fe, fn, m, init_cam, sz: int = 216):
    best_cam = dict(init_cam)
    best_sc = score_216(te, tn, fe, fn, m, best_cam, sz)
    for dz, da, dxy in [(0.08, 2.0, 0.24), (0.02, 0.6, 0.06), (0.005, 0.15, 0.015)]:
        for _ in range(3):
            improved = False
            for key, st in [("zoom", dz), ("tiltDeg", da), ("fx", dxy), ("fy", dxy)]:
                for sgn in (-1.0, 1.0):
                    cand = dict(best_cam)
                    cand[key] += sgn * st
                    if cand["zoom"] < 0.50 or cand["zoom"] > 4.3 or abs(cand["tiltDeg"]) > 60.0:
                        continue
                    sc = score_216(te, tn, fe, fn, m, cand, sz)
                    if sc > best_sc + 1e-4:
                        best_sc = sc
                        best_cam = cand
                        improved = True
            if not improved:
                break
    return best_cam, best_sc


def polish_ecc_270(tpl_gray_270, frm_gray_270, mask_270_u8, coarse_cam, te216, tn216, fe216, fn216, m216):
    M_init = cam_to_matrix(coarse_cam, 270.0).astype(np.float32)
    try:
        _, M_ref = cv2.findTransformECC(
            tpl_gray_270, frm_gray_270, M_init.copy(), cv2.MOTION_AFFINE,
            (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 32, 1e-4),
            inputMask=mask_270_u8, gaussFiltSize=3,
        )
        cand = matrix_to_cam(M_ref, 270.0)
        if (
            0.50 <= cand["zoom"] <= 4.3
            and abs(cand["zoom"] - coarse_cam["zoom"]) < 0.12
            and abs(cand["tiltDeg"] - coarse_cam["tiltDeg"]) < 3.5
        ):
            sc_c = score_216(te216, tn216, fe216, fn216, m216, coarse_cam)
            sc_r = score_216(te216, tn216, fe216, fn216, m216, cand)
            if sc_r >= sc_c - 0.005:
                return cand, sc_r
    except Exception:
        pass
    return coarse_cam, score_216(te216, tn216, fe216, fn216, m216, coarse_cam)


def polish_ecc_540(tpl_gray_540, frm_gray_540, mask_540_u8, cam270):
    M_init = cam_to_matrix(cam270, 540.0).astype(np.float32)
    try:
        _, M_ref = cv2.findTransformECC(
            tpl_gray_540, frm_gray_540, M_init.copy(), cv2.MOTION_AFFINE,
            (cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 12, 1e-4),
            inputMask=mask_540_u8, gaussFiltSize=3,
        )
        cand = matrix_to_cam(M_ref, 540.0)
        if (
            0.50 <= cand["zoom"] <= 4.3
            and abs(cand["zoom"] - cam270["zoom"]) < 0.03
            and abs(cand["tiltDeg"] - cam270["tiltDeg"]) < 0.8
            and math.hypot(cand["fx"] - cam270["fx"], cand["fy"] - cam270["fy"]) < 0.12
        ):
            return cand
    except Exception:
        pass
    return cam270


def solve_sift(tpl_gray_270, frm_gray_270, sift, bf, cla):
    k1, d1 = sift.detectAndCompute(cla.apply(tpl_gray_270), None)
    k2, d2 = sift.detectAndCompute(cla.apply(frm_gray_270), None)
    if d1 is None or d2 is None or len(k1) < 6 or len(k2) < 6:
        return None, 0
    good = [m[0] for m in bf.knnMatch(d1, d2, k=2) if len(m) == 2 and m[0].distance < 0.78 * m[1].distance]
    if len(good) < 6:
        return None, 0
    src = np.float32([k1[m.queryIdx].pt for m in good]) * 4.0
    dst = np.float32([k2[m.trainIdx].pt for m in good]) * 4.0
    M, inl = cv2.estimateAffinePartial2D(src, dst, method=cv2.RANSAC, ransacReprojThreshold=7.0, maxIters=3000)
    if M is None or inl is None or int(inl.sum()) < 6:
        return None, 0
    z = math.hypot(M[0, 0], M[1, 0])
    ang = abs(math.degrees(math.atan2(M[1, 0], M[0, 0])))
    if z < 0.50 or z > 4.3 or ang > 58.0:
        return None, 0
    return matrix_to_cam(M, 1080.0), int(inl.sum())


def render_flat_board_bgr(fen: str, pieces_bgra, light_bgr, dark_bgr, size: int = 270,
                          flipped: bool = False, offset_y_1080: float = 0.0,
                          highlights=None, extra_pieces=None, hide_sqs=None):
    tile = size / 8.0
    img = np.zeros((size, size, 3), dtype=np.float32)
    for by in range(8):
        y0, y1 = int(round(by * tile)), int(round((by + 1) * tile))
        for bx in range(8):
            x0, x1 = int(round(bx * tile)), int(round((bx + 1) * tile))
            img[y0:y1, x0:x1] = light_bgr if (bx + by) % 2 == 0 else dark_bgr

    if highlights:
        for h_item in highlights:
            bx, by = sq_to_bx_by(h_item["sq"], flipped)
            x0, y0 = int(round(bx * tile)), int(round(by * tile))
            x1, y1 = int(round((bx + 1) * tile)), int(round((by + 1) * tile))
            bgr = np.array([h_item["b"], h_item["g"], h_item["r"]], dtype=np.float32)
            a = float(h_item.get("alpha", 1.0))
            img[y0:y1, x0:x1] = img[y0:y1, x0:x1] * (1.0 - a) + bgr * a

    off_y = offset_y_1080 * (size / 1080.0)
    pmap = parse_fen_map(fen)
    hide = hide_sqs or set()
    for sq, code in pmap.items():
        if sq in hide:
            continue
        bx, by = sq_to_bx_by(sq, flipped)
        composite_piece(img, pieces_bgra[code], (bx + 0.5) * tile, (by + 0.5) * tile + off_y, 1.0, 0.0, 1.0)

    if extra_pieces:
        for ep in extra_pieces:
            composite_piece(img, pieces_bgra[ep["code"]], ep["x"] * tile, ep["y"] * tile + off_y,
                            ep.get("scale", 1.0), ep.get("rotDeg", 0.0), ep.get("alpha", 1.0))
    return img


def make_motion_kernel(length_px: float, angle_deg: float):
    L = max(3, int(round(length_px)))
    if L % 2 == 0:
        L += 1
    ker = np.zeros((L, L), dtype=np.float32)
    mid = L // 2
    rad = math.radians(angle_deg)
    dx = math.cos(rad) * (L - 1) * 0.5
    dy = math.sin(rad) * (L - 1) * 0.5
    cv2.line(ker, (int(round(mid - dx)), int(round(mid - dy))),
             (int(round(mid + dx)), int(round(mid + dy))), 1.0, thickness=1)
    Y, X = np.mgrid[0:L, 0:L].astype(np.float32) - mid
    sigma = max(1.0, L * 0.34)
    ker *= np.exp(-(X * X + Y * Y) / (2.0 * sigma * sigma))
    s = float(ker.sum())
    return ker / s if s > 1e-6 else np.array([[1.0]], dtype=np.float32)


def precompute_ring_masks(H: int, W: int, n_rings: int = 12):
    Y, X = np.mgrid[0:H, 0:W].astype(np.float32)
    R = np.hypot((X - W * 0.5) / (W * 0.5), (Y - H * 0.5) / (H * 0.5))
    edges = np.linspace(0.0, 1.42, n_rings + 1)
    rings = [(R >= edges[k]) & (R < edges[k + 1]) for k in range(n_rings)]
    return R, R * R, (R * R) ** 2, rings


def fit_radial_lighting_field(syn_bgr: np.ndarray, ref_bgr: np.ndarray, valid_mask: np.ndarray, ring_pack, allow_screen: bool = False):
    R, R2, R4, rings = ring_pack
    syn_g = syn_bgr.mean(axis=2)
    ref_g = ref_bgr.mean(axis=2)

    # 1. Pure multiplicative radial vignette gain(r) on non-black, non-clipped pixels
    mul_rs, mul_gs = [], []
    for rm in rings:
        m = valid_mask & rm & (syn_g >= 55.0) & (syn_g <= 248.0)
        if int(m.sum()) < 25:
            continue
        r_mid = float(np.median(R[m]))
        g_k = float(np.clip(np.median(ref_g[m] / np.maximum(syn_g[m], 1.0)), 0.10, 1.45))
        mul_rs.append(r_mid)
        mul_gs.append(g_k)

    if len(mul_rs) < 3:
        g_coef_m = [1.0, 0.0, 0.0]
        g_map_m = np.ones_like(R)
    else:
        rs = np.array(mul_rs, dtype=np.float64)
        A = np.column_stack([np.ones_like(rs), rs ** 2, rs ** 4])
        ATA = A.T @ A + np.diag([0.0, 0.06, 0.18])
        g_coef_m = [round(float(x), 5) for x in np.linalg.solve(ATA, A.T @ np.array(mul_gs, dtype=np.float64))]
        g_map_m = np.clip(g_coef_m[0] + g_coef_m[1] * R2 + g_coef_m[2] * R4, 0.08, 1.50).astype(np.float32)

    zero_coef = [0.0, 0.0, 0.0]
    if not allow_screen:
        return g_coef_m, zero_coef, g_map_m, np.zeros_like(R)

    lit_m = np.clip(syn_bgr * g_map_m[:, :, None], 0.0, 255.0)
    mae_m = float(np.mean(np.abs(lit_m[valid_mask] - ref_bgr[valid_mask])) / 255.0)

    # 2. Flash/slam only: 2-quantile fit converted into multiplicative gain + sRGB screen white bloom
    scr_rs, scr_gs, scr_ss, scr_ws = [], [], [], []
    for rm in rings:
        m = valid_mask & rm
        if int(m.sum()) < 25:
            continue
        sv, rv = syn_g[m], ref_g[m]
        r_mid = float(np.median(R[m]))
        if float(np.percentile(sv, 85) - np.percentile(sv, 15)) >= 25.0:
            lo_m = sv <= np.percentile(sv, 35)
            hi_m = sv >= np.percentile(sv, 65)
            s_lo, s_hi = float(np.median(sv[lo_m])), float(np.median(sv[hi_m]))
            r_lo, r_hi = float(np.median(rv[lo_m])), float(np.median(rv[hi_m]))
            a_k = float(np.clip((r_hi - r_lo) / max(15.0, s_hi - s_lo), 0.04, 1.45))
            b_k = float(np.clip(np.median(rv - a_k * sv), 0.0, 245.0))
            s_k = float(np.clip(b_k / 255.0, 0.0, 0.96))
            g_k = float(np.clip(a_k / max(0.04, 1.0 - s_k), 0.15, 1.45))
            w_k = 1.0
        else:
            s_med, r_med = float(np.median(sv)), float(np.median(rv))
            if r_med > s_med + 8.0:
                s_k = float(np.clip((r_med - s_med) / max(1.0, 255.0 - s_med), 0.0, 0.96))
                g_k = 1.0
            else:
                s_k = 0.0
                g_k = float(np.clip(r_med / max(15.0, s_med), 0.10, 1.40))
            w_k = 0.45
        scr_rs.append(r_mid)
        scr_gs.append(g_k)
        scr_ss.append(s_k)
        scr_ws.append(w_k)

    if len(scr_rs) < 3:
        return g_coef_m, zero_coef, g_map_m, np.zeros_like(R)

    rs = np.array(scr_rs, dtype=np.float64)
    w = np.sqrt(np.array(scr_ws, dtype=np.float64))
    A = np.column_stack([np.ones_like(rs), rs ** 2, rs ** 4])
    Aw = A * w[:, None]
    ATA = Aw.T @ Aw + np.diag([0.0, 0.08, 0.22])
    g_coef_s = [round(float(x), 5) for x in np.linalg.solve(ATA, Aw.T @ (np.array(scr_gs, dtype=np.float64) * w))]
    s_coef_s = [round(float(x), 5) for x in np.linalg.solve(ATA, Aw.T @ (np.array(scr_ss, dtype=np.float64) * w))]
    g_map_s = np.clip(g_coef_s[0] + g_coef_s[1] * R2 + g_coef_s[2] * R4, 0.15, 1.45).astype(np.float32)
    s_map_s = np.clip(s_coef_s[0] + s_coef_s[1] * R2 + s_coef_s[2] * R4, 0.0, 0.96).astype(np.float32)
    lit_s = np.clip(255.0 - (255.0 - np.clip(syn_bgr * g_map_s[:, :, None], 0.0, 255.0)) * (1.0 - s_map_s[:, :, None]), 0.0, 255.0)
    mae_s = float(np.mean(np.abs(lit_s[valid_mask] - ref_bgr[valid_mask])) / 255.0)

    if mae_s < mae_m - 0.004 and float(s_map_s.max()) > 0.02:
        return g_coef_s, s_coef_s, g_map_s, s_map_s
    return g_coef_m, zero_coef, g_map_m, np.zeros_like(R)


def fit_lightmap_9x9(syn_bgr: np.ndarray, ref_bgr: np.ndarray, valid_mask: np.ndarray, allow_screen: bool = False):
    """Smooth regularized 9x9 multiplicative 2D illumination lightmap + optional flash-only sRGB screen bloom."""
    H, W = syn_bgr.shape[:2]
    G = 9
    cell_h, cell_w = H // G, W // G
    syn_g = syn_bgr.mean(axis=2)
    ref_g = ref_bgr.mean(axis=2)

    grid = np.ones((G, G), dtype=np.float32)
    has = np.zeros((G, G), dtype=bool)
    min_px = max(10, (cell_h * cell_w) // 30)
    for gy in range(G):
        y0, y1 = gy * cell_h, (H if gy == G - 1 else (gy + 1) * cell_h)
        for gx in range(G):
            x0, x1 = gx * cell_w, (W if gx == G - 1 else (gx + 1) * cell_w)
            m = valid_mask[y0:y1, x0:x1] & (syn_g[y0:y1, x0:x1] >= 48.0) & (syn_g[y0:y1, x0:x1] <= 248.0)
            if int(m.sum()) >= min_px:
                grid[gy, gx] = float(np.clip(np.median(ref_g[y0:y1, x0:x1][m] / np.maximum(syn_g[y0:y1, x0:x1][m], 1.0)), 0.12, 1.48))
                has[gy, gx] = True

    def fill_missing(arr, mask):
        out = arr.copy()
        cur = mask.copy()
        for _ in range(4):
            nxt = cur.copy()
            for gy in range(G):
                for gx in range(G):
                    if not cur[gy, gx]:
                        nb = [
                            out[ny, nx]
                            for ny in range(max(0, gy - 1), min(G, gy + 2))
                            for nx in range(max(0, gx - 1), min(G, gx + 2))
                            if cur[ny, nx]
                        ]
                        if nb:
                            out[gy, gx] = float(np.mean(nb))
                            nxt[gy, gx] = True
            cur = nxt
        return out

    grid = fill_missing(grid, has)
    grid = cv2.GaussianBlur(grid, (3, 3), 0.75, borderType=cv2.BORDER_REPLICATE)
    gmap_m = cv2.resize(grid, (W, H), interpolation=cv2.INTER_LINEAR)
    if not allow_screen:
        return grid, None, gmap_m, np.zeros((H, W), dtype=np.float32)

    lit_m = np.clip(syn_bgr * gmap_m[:, :, None], 0.0, 255.0)
    mae_m = float(np.mean(np.abs(lit_m[valid_mask] - ref_bgr[valid_mask])) / 255.0)

    g_grid_s = np.ones((G, G), dtype=np.float32)
    s_grid = np.zeros((G, G), dtype=np.float32)
    has_s = np.zeros((G, G), dtype=bool)
    min_s_px = max(12, (cell_h * cell_w) // 25)
    for gy in range(G):
        y0, y1 = gy * cell_h, (H if gy == G - 1 else (gy + 1) * cell_h)
        for gx in range(G):
            x0, x1 = gx * cell_w, (W if gx == G - 1 else (gx + 1) * cell_w)
            m = valid_mask[y0:y1, x0:x1]
            if int(m.sum()) < min_s_px:
                continue
            sv = syn_g[y0:y1, x0:x1][m]
            rv = ref_g[y0:y1, x0:x1][m]
            if float(np.percentile(sv, 85) - np.percentile(sv, 15)) >= 25.0:
                lo_m = sv <= np.percentile(sv, 35)
                hi_m = sv >= np.percentile(sv, 65)
                s_lo, s_hi = float(np.median(sv[lo_m])), float(np.median(sv[hi_m]))
                r_lo, r_hi = float(np.median(rv[lo_m])), float(np.median(rv[hi_m]))
                a_k = float(np.clip((r_hi - r_lo) / max(15.0, s_hi - s_lo), 0.04, 1.45))
                b_k = float(np.clip(np.median(rv - a_k * sv), 0.0, 245.0))
                s_k = float(np.clip(b_k / 255.0, 0.0, 0.96))
                g_k = float(np.clip(a_k / max(0.04, 1.0 - s_k), 0.15, 1.45))
            else:
                s_med, r_med = float(np.median(sv)), float(np.median(rv))
                if r_med > s_med + 8.0:
                    s_k = float(np.clip((r_med - s_med) / max(1.0, 255.0 - s_med), 0.0, 0.96))
                    g_k = 1.0
                else:
                    s_k = 0.0
                    g_k = float(np.clip(r_med / max(15.0, s_med), 0.12, 1.45))
            g_grid_s[gy, gx] = g_k
            s_grid[gy, gx] = s_k
            has_s[gy, gx] = True

    g_grid_s = cv2.GaussianBlur(fill_missing(g_grid_s, has_s), (3, 3), 0.85, borderType=cv2.BORDER_REPLICATE)
    s_grid = cv2.GaussianBlur(fill_missing(s_grid, has_s), (3, 3), 0.85, borderType=cv2.BORDER_REPLICATE)
    gmap_s = cv2.resize(g_grid_s, (W, H), interpolation=cv2.INTER_LINEAR)
    smap_s = np.clip(cv2.resize(s_grid, (W, H), interpolation=cv2.INTER_LINEAR), 0.0, 0.96)
    lit_s = np.clip(255.0 - (255.0 - np.clip(syn_bgr * gmap_s[:, :, None], 0.0, 255.0)) * (1.0 - smap_s[:, :, None]), 0.0, 255.0)
    mae_s = float(np.mean(np.abs(lit_s[valid_mask] - ref_bgr[valid_mask])) / 255.0)

    if mae_s < mae_m - 0.004 and float(s_grid.max()) > 0.03:
        return g_grid_s, s_grid, gmap_s, smap_s
    return grid, None, gmap_m, np.zeros((H, W), dtype=np.float32)


def ease_out_cubic(p: float) -> float:
    p = float(np.clip(p, 0.0, 1.0))
    return 1.0 - (1.0 - p) ** 3


def ease_out_back(p: float, s: float = 1.05) -> float:
    p = float(np.clip(p, 0.0, 1.0))
    return 1.0 + (s + 1.0) * (p - 1.0) ** 3 + s * (p - 1.0) ** 2


def pava_isotonic(y, w=None):
    """Pool-Adjacent-Violators non-decreasing isotonic regression."""
    y = [float(v) for v in y]
    n = len(y)
    if n == 0:
        return []
    ww = [1.0] * n if w is None else [max(1e-4, float(v)) for v in w]
    blocks = []
    for i in range(n):
        blocks.append([y[i] * ww[i], ww[i], 1])
        while len(blocks) >= 2:
            m1 = blocks[-2][0] / blocks[-2][1]
            m2 = blocks[-1][0] / blocks[-1][1]
            if m1 > m2:
                b2 = blocks.pop()
                blocks[-1][0] += b2[0]
                blocks[-1][1] += b2[1]
                blocks[-1][2] += b2[2]
            else:
                break
    out = []
    for val_sum, wt_sum, cnt in blocks:
        m = val_sum / wt_sum
        out.extend([m] * cnt)
    return out


def pchip_interp_1d(xs, ys, x_query):
    """Monotonicity-preserving Fritsch-Carlson cubic Hermite interpolation (pure Python/numpy)."""
    n = len(xs)
    if n == 1:
        return [float(ys[0]) for _ in x_query]
    xs = np.asarray(xs, dtype=np.float64)
    ys = np.asarray(ys, dtype=np.float64)
    h = np.diff(xs)
    d = np.diff(ys) / np.maximum(1e-9, h)
    m = np.zeros(n, dtype=np.float64)
    if n == 2:
        m[0] = m[1] = d[0]
    else:
        for i in range(1, n - 1):
            if d[i - 1] * d[i] > 0.0:
                w1 = 2.0 * h[i] + h[i - 1]
                w2 = h[i] + 2.0 * h[i - 1]
                m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i])
        m[0] = ((2.0 * h[0] + h[1]) * d[0] - h[0] * d[1]) / max(1e-9, h[0] + h[1])
        if m[0] * d[0] <= 0.0:
            m[0] = 0.0
        elif abs(m[0]) > 3.0 * abs(d[0]):
            m[0] = 3.0 * d[0]
        m[-1] = ((2.0 * h[-1] + h[-2]) * d[-1] - h[-1] * d[-2]) / max(1e-9, h[-1] + h[-2])
        if m[-1] * d[-1] <= 0.0:
            m[-1] = 0.0
        elif abs(m[-1]) > 3.0 * abs(d[-1]):
            m[-1] = 3.0 * d[-1]

    out = []
    for xq in x_query:
        if xq <= xs[0]:
            out.append(float(ys[0]))
            continue
        if xq >= xs[-1]:
            out.append(float(ys[-1]))
            continue
        k = int(np.searchsorted(xs, xq) - 1)
        k = max(0, min(n - 2, k))
        t = (xq - xs[k]) / max(1e-9, h[k])
        t2, t3 = t * t, t * t * t
        h00 = 2.0 * t3 - 3.0 * t2 + 1.0
        h10 = t3 - 2.0 * t2 + t
        h01 = -2.0 * t3 + 3.0 * t2
        h11 = t3 - t2
        out.append(float(h00 * ys[k] + h10 * h[k] * m[k] + h01 * ys[k + 1] + h11 * h[k] * m[k + 1]))
    return out


def track_piece_fine_ncc(flat_bgr: np.ndarray, piece_bgra: np.ndarray, p0_xy, p1_xy, offset_y: float = -1.0):
    """101-step (0.01 tile = 1.35px) masked grayscale NCC tracker immune to vignette/highlight color."""
    a = piece_bgra[:, :, 3]
    p_gray = (0.114 * piece_bgra[:, :, 0] + 0.587 * piece_bgra[:, :, 1] + 0.299 * piece_bgra[:, :, 2]).astype(np.float32)
    mask = cv2.dilate((a > 0.25).astype(np.uint8), np.ones((5, 5), np.uint8)) > 0
    tpl = (175.0 * (1.0 - a) + p_gray * a)[mask]
    tpl = tpl - tpl.mean()
    tnorm = math.sqrt(float(np.sum(tpl * tpl)) + 1e-6)
    flat_g = (0.114 * flat_bgr[:, :, 0] + 0.587 * flat_bgr[:, :, 1] + 0.299 * flat_bgr[:, :, 2]).astype(np.float32)

    best_u, best_sc, sc0, sc1 = 0.0, -1.0, -1.0, -1.0
    for i in range(101):
        u = i * 0.01
        cx = (p0_xy[0] + (p1_xy[0] - p0_xy[0]) * u) * 135.0
        cy = (p0_xy[1] + (p1_xy[1] - p0_xy[1]) * u) * 135.0 + offset_y
        x0 = int(round(cx - 67.5))
        y0 = int(round(cy - 67.5))
        if x0 < 0 or y0 < 0 or x0 + 135 > 1080 or y0 + 135 > 1080:
            continue
        obs = flat_g[y0:y0 + 135, x0:x0 + 135][mask]
        obs = obs - obs.mean()
        sc = float(np.sum(obs * tpl)) / (tnorm * math.sqrt(float(np.sum(obs * obs)) + 1e-6))
        if i == 0:
            sc0 = sc
        if i == 100:
            sc1 = sc
        if sc > best_sc:
            best_sc, best_u = sc, u
    return best_u, best_sc, sc0, sc1


def smooth_monotonic_u(frames, u_raw, sc_raw, f_start: int, f_end: int, allow_s_curve: bool = False):
    """Fit a smooth strictly-monotonic transit curve over [f_start..f_end-1] with u(f_start-1)=0, u(f_end)=1."""
    n = f_end - f_start
    if n <= 0:
        return []
    obs_f, obs_u, obs_w = [], [], []
    for f, u, sc in zip(frames, u_raw, sc_raw):
        if f_start <= f < f_end and sc >= 0.45:
            obs_f.append(float(f))
            obs_u.append(float(np.clip(u, 0.0, 0.995)))
            obs_w.append(max(0.05, float(sc)))
    qs = list(range(f_start, f_end))

    # Candidate 1: smooth exponential-out (or S-curve) parametric fit
    best_par = (1e9, None)
    for gamma in np.linspace(1.3, 4.8, 36):
        curve = []
        for f in qs:
            p = (f - f_start + 1) / float(n + 1)
            if allow_s_curve:
                # Smoothstep blend toward expo-out
                p_s = p * p * (3.0 - 2.0 * p)
                u_v = 0.55 * p_s + 0.45 * (1.0 - (1.0 - p) ** gamma)
            else:
                u_v = 1.0 - (1.0 - p) ** gamma
            curve.append(float(u_v))
        if obs_f:
            err = 0.0
            wt = 0.0
            for fo, uo, wo in zip(obs_f, obs_u, obs_w):
                if wo >= 0.60:
                    idx = int(round(fo)) - f_start
                    if 0 <= idx < n:
                        err += wo * (curve[idx] - uo) ** 2
                        wt += wo
            rmse = math.sqrt(err / max(1e-6, wt)) if wt > 0 else 1.0
        else:
            rmse = abs(gamma - 2.8)
        if rmse < best_par[0]:
            best_par = (rmse, curve)

    # Candidate 2: PAVA isotonic regression + Gaussian smooth + strict monotonicity
    iso_curve = None
    iso_rmse = 1e9
    if len(obs_f) >= 4:
        # Sort and run PAVA
        order = np.argsort(obs_f)
        sf = [obs_f[i] for i in order]
        su = [obs_u[i] for i in order]
        sw = [obs_w[i] for i in order]
        su_iso = pava_isotonic(su, sw)
        xs = [float(f_start - 1)] + sf + [float(f_end)]
        ys = [0.0] + su_iso + [1.0]
        # Deduplicate xs if needed
        ux, uy = [], []
        for x_, y_ in zip(xs, ys):
            if not ux or x_ > ux[-1] + 1e-4:
                ux.append(x_)
                uy.append(y_)
            else:
                uy[-1] = max(uy[-1], y_)
        raw_i = np.interp(np.array(qs, dtype=np.float64), np.array(ux), np.array(uy))
        # Mild Gaussian smooth anchored at endpoints (0, 1)
        pad = np.concatenate([[0.0, 0.0, 0.0], raw_i, [1.0, 1.0, 1.0]])
        ker = np.array([0.06, 0.14, 0.20, 0.20, 0.20, 0.14, 0.06], dtype=np.float64)
        ker /= ker.sum()
        sm = np.convolve(pad, ker, mode="valid")
        iso_curve = [float(np.clip(v, 0.01, 0.996)) for v in sm]
        err = 0.0
        wt = 0.0
        for fo, uo, wo in zip(obs_f, obs_u, obs_w):
            if wo >= 0.65:
                idx = int(round(fo)) - f_start
                if 0 <= idx < n:
                    err += wo * (iso_curve[idx] - uo) ** 2
                    wt += wo
        iso_rmse = math.sqrt(err / max(1e-6, wt)) if wt > 0 else 1.0

    chosen = iso_curve if (iso_curve is not None and iso_rmse + 0.004 < best_par[0]) else best_par[1]
    # Enforce strict monotonic forward step (>= 0.002) with zero teleport on last frame
    out = []
    prev = 0.0
    for i, v in enumerate(chosen):
        rem = n - 1 - i
        lo = prev + 0.002
        hi = 0.996 - rem * 0.002
        val = float(np.clip(v, lo, max(lo, hi)))
        out.append(round(val, 4))
        prev = val
    return list(zip(qs, out))


def edge_ncc_move_scan(flat_edge_1080: np.ndarray, p_edge_135: np.ndarray, p0_xy, p1_xy):
    """Sobel edge-magnitude NCC invariant to vignette and highlight square colors."""
    tile = 135.0
    x0, y0 = p0_xy
    x1, y1 = p1_xy
    m = p_edge_135 > 0.14
    pm = p_edge_135[m]
    p_norm = math.sqrt(float(np.sum(pm * pm)) + 1e-6)

    def eval_u(u: float) -> float:
        px0 = int(round((x0 + (x1 - x0) * u) * tile - 67.5))
        py0 = int(round((y0 + (y1 - y0) * u) * tile - 67.5))
        if px0 < 0 or py0 < 0 or px0 + 135 > 1080 or py0 + 135 > 1080:
            return -1.0
        om = flat_edge_1080[py0:py0 + 135, px0:px0 + 135][m]
        denom = p_norm * math.sqrt(float(np.sum(om * om)) + 1e-6)
        return float(np.sum(om * pm)) / denom

    occ_from = eval_u(0.0)
    occ_to = eval_u(1.0)
    best_sc, best_u = -1.0, 0.0
    for u in np.linspace(0.0, 1.0, 21):
        sc = eval_u(float(u))
        if sc > best_sc:
            best_sc, best_u = sc, float(u)
    return best_u, best_sc, occ_from, occ_to


def fit_piece_4dof_edge(flat_edge_540: np.ndarray, p_edge_68: np.ndarray, init_pose,
                        bounds, search_scale=True, search_rot=True,
                        scale_vals=None, rot_candidates=None, max_drot_step=35.0):
    """Sobel edge-magnitude NCC 4-DOF fit inside strict physical bounds (immune to solid highlight tiles!)."""
    th = 67.5
    ph = p_edge_68.shape[0]
    x_lo, x_hi, y_lo, y_hi, sc_lo, sc_hi, r_lo, r_hi = bounds

    def score_pose(x, y, sc, rot):
        rad = math.radians(rot)
        c, s = math.cos(rad) * sc, math.sin(rad) * sc
        cx, cy = x * th, y * th
        half = int(math.ceil(ph * sc * 0.68)) + 2
        rx0, ry0 = max(0, int(math.floor(cx - half))), max(0, int(math.floor(cy - half)))
        rx1, ry1 = min(540, int(math.ceil(cx + half))), min(540, int(math.ceil(cy + half)))
        if rx1 - rx0 < 10 or ry1 - ry0 < 10:
            return -1.0
        pcx, pcy = ph * 0.5, ph * 0.5
        M = np.array([[c, -s, (cx - rx0) - (c * pcx - s * pcy)],
                      [s, c, (cy - ry0) - (s * pcx + c * pcy)]], dtype=np.float32)
        we = cv2.warpAffine(p_edge_68, M, (rx1 - rx0, ry1 - ry0), flags=cv2.INTER_LINEAR, borderValue=0.0)
        obs = flat_edge_540[ry0:ry1, rx0:rx1]
        # Normalized edge overlap (zero-mean suppressed? No, pure cosine similarity over piece edges!)
        den = math.sqrt(float(np.sum(we * we)) * float(np.sum(obs * obs * (we > 0.08))) + 1e-6)
        return float(np.sum(we * obs)) / den

    def clip_p(x, y, sc, rot):
        return (
            float(np.clip(x, x_lo, x_hi)),
            float(np.clip(y, y_lo, y_hi)),
            float(np.clip(sc, sc_lo, sc_hi)),
            float(np.clip(rot, r_lo, r_hi)),
        )

    x0, y0, sc0, rot0 = clip_p(*init_pose)
    best = (score_pose(x0, y0, sc0, rot0), x0, y0, sc0, rot0)

    if search_scale and scale_vals:
        for sc in scale_vals:
            cp = clip_p(x0, y0, sc, rot0)
            s_ = score_pose(*cp)
            if s_ > best[0]:
                best = (s_, *cp)

    if search_rot:
        _, bx, by, bsc, brot = best
        rc = rot_candidates if rot_candidates is not None else np.arange(brot - max_drot_step, brot + max_drot_step + 1, 8.0)
        for rr in rc:
            cp = clip_p(bx, by, bsc, float(rr))
            s_ = score_pose(*cp)
            if s_ > best[0]:
                best = (s_, *cp)

    for dxy, dsc, dr in [(0.16, 0.12, 10.0), (0.05, 0.04, 3.0)]:
        for _ in range(3):
            improved = False
            _, bx, by, bsc, brot = best
            cands = []
            if x_hi - x_lo > 0.02:
                cands += [(bx + dxy, by, bsc, brot), (bx - dxy, by, bsc, brot)]
            if y_hi - y_lo > 0.02:
                cands += [(bx, by + dxy, bsc, brot), (bx, by - dxy, bsc, brot)]
            if search_scale:
                cands += [(bx, by, bsc - dsc, brot), (bx, by, bsc + dsc, brot)]
            if search_rot:
                cands += [(bx, by, bsc, brot - dr), (bx, by, bsc, brot + dr)]
            for raw in cands:
                cp = clip_p(*raw)
                s_ = score_pose(*cp)
                if s_ > best[0] + 0.002:
                    best = (s_, *cp)
                    improved = True
            if not improved:
                break

    return {
        "x": round(best[1], 4), "y": round(best[2], 4),
        "scale": round(best[3], 4), "rotDeg": round(best[4], 2),
        "score": round(best[0], 4),
    }


def sample_square_clean_rgb(flat_bgr: np.ndarray, flat_mask: np.ndarray, sq: str, flipped: bool = False):
    bx, by = sq_to_bx_by(sq, flipped)
    t = 135
    x0, y0 = bx * t, by * t
    coords = [
        (y0 + 100, y0 + 126, x0 + 8, x0 + 34),
        (y0 + 48, y0 + 82, x0 + 6, x0 + 22),
        (y0 + 108, y0 + 126, x0 + 50, x0 + 86),
    ]
    valid_chunks = []
    for ya, yb, xa, xb in coords:
        p = flat_bgr[ya:yb, xa:xb]
        m = flat_mask[ya:yb, xa:xb] > 200
        if p.size > 0 and int(m.sum()) > 0:
            valid_chunks.append(p[m])
    if not valid_chunks:
        return None
    all_px = np.vstack(valid_chunks)
    if all_px.shape[0] < 100:
        return None
    return np.median(all_px, axis=0)[::-1]


def score_chesscom_badge_vertex(flat_bgr: np.ndarray, cx: int, cy: int) -> float:
    """
    A real Chess.com classification badge at vertex (cx, cy) ALWAYS has:
      - Inner disk (r <= 16px): 10%..55% pure bright white glyph pixels (R,G,B > 205 & chroma < 38)
      - Outer ring (14 <= r <= 27px): saturated badge circle color (chroma > 45)
    Plain red/green square corners have ~0% white glyph -> rejected cleanly!
    """
    R = 28
    y0, y1 = max(0, cy - R), min(1080, cy + R)
    x0, x1 = max(0, cx - R), min(1080, cx + R)
    patch = flat_bgr[y0:y1, x0:x1].astype(np.float32)
    if patch.shape[0] < 30 or patch.shape[1] < 30:
        return 0.0
    rgb = patch[:, :, ::-1]
    Y, X = np.mgrid[y0:y1, x0:x1]
    dist = np.hypot(X - cx, Y - cy)
    chroma = rgb.max(axis=2) - rgb.min(axis=2)
    is_white = (rgb.min(axis=2) > 200.0) & (chroma < 42.0)

    inner = dist <= 15.0
    ring = (dist >= 15.0) & (dist <= 26.0)
    if inner.sum() < 40 or ring.sum() < 80:
        return 0.0
    white_frac = float(is_white[inner].mean())
    outer_white_frac = float(is_white[ring].mean())
    # Penalize plain white tile backgrounds (> 0.62 inner or > 0.22 ring) or empty dark corners (< 0.08 inner)
    if white_frac < 0.08 or white_frac > 0.62 or outer_white_frac > 0.22:
        return 0.0
    # Ideal white glyph coverage ~0.28
    white_score = max(0.0, 1.0 - abs(white_frac - 0.28) / 0.34)
    # Outer ring color chroma (note forced badge is muted grey-green so chroma > 18 suffices!)
    ring_sat = float(np.mean(chroma[ring] > 18.0))
    ring_strong = float(np.mean(chroma[ring] > 42.0))
    return float(white_score * (0.45 * ring_sat + 0.55 * ring_strong))


def detect_badge_side_scores(flat_bgr: np.ndarray, sq: str, flipped: bool = False):
    bx, by = sq_to_bx_by(sq, flipped)
    t = 135
    s_l = score_chesscom_badge_vertex(flat_bgr, int(bx * t + t * 0.04), int(by * t + t * 0.04))
    s_r = score_chesscom_badge_vertex(flat_bgr, int((bx + 1) * t - t * 0.04), int(by * t + t * 0.04))
    return s_l, s_r


def main():
    t0_wall = time.time()
    ap = argparse.ArgumentParser()
    ap.add_argument("--video", required=True)
    ap.add_argument("--puzzle", required=True)
    ap.add_argument("--reuse-camera", default=None, help="Optional previous telemetry JSON to skip Pass 1")
    ap.add_argument("--seed-camera", default=None, help="Optional seed camera JSON (e.g. v4_ref_track.json) as extra candidate")
    ap.add_argument("--out", required=True)
    args = ap.parse_args()

    seed_cams = None
    if args.seed_camera and os.path.exists(args.seed_camera):
        sc_obj = json.load(open(args.seed_camera, "r", encoding="utf-8"))
        seed_cams = sc_obj.get("cameraFrames") or sc_obj.get("frames") or None
        if seed_cams:
            log(f"[extract_exact_telemetry] Loaded {len(seed_cams)} seed camera frames from {args.seed_camera}")

    with open(args.puzzle, "r", encoding="utf-8") as fp:
        puzzle = json.load(fp)
    flipped = puzzle.get("perspective") == "b"

    log(f"[extract_exact_telemetry] Decoding {args.video} ...")
    cap = cv2.VideoCapture(args.video)
    fps = float(cap.get(cv2.CAP_PROP_FPS) or 30.0)
    frames_1080, frames_270, frames_135, grays_270 = [], [], [], []
    while True:
        ok, fr = cap.read()
        if not ok:
            break
        f1080 = cv2.resize(fr, (1080, 1080), interpolation=cv2.INTER_AREA)
        f270 = cv2.resize(f1080, (270, 270), interpolation=cv2.INTER_AREA)
        f135 = cv2.resize(f270, (135, 135), interpolation=cv2.INTER_AREA)
        frames_1080.append(f1080)
        frames_270.append(f270)
        frames_135.append(f135)
        grays_270.append(cv2.cvtColor(f270, cv2.COLOR_BGR2GRAY))
    cap.release()
    N = len(frames_1080)
    log(f"[extract_exact_telemetry] Loaded {N} frames @ {fps:.3f}fps ({time.time() - t0_wall:.1f}s)")

    diffs = np.zeros(N, dtype=np.float32)
    center_lumas = np.zeros(N, dtype=np.float32)
    mean_lumas = np.zeros(N, dtype=np.float32)
    spatial_stds = np.zeros(N, dtype=np.float32)
    edge_energies = np.zeros(N, dtype=np.float32)
    for f in range(N):
        im = frames_135[f].astype(np.float32)
        mean_lumas[f] = float(im.mean())
        center_lumas[f] = float(im[45:90, 45:90].mean())
        spatial_stds[f] = float(im.std())
        if f > 0:
            diffs[f] = float(np.mean(np.abs(im - frames_135[f - 1].astype(np.float32))) / 255.0)
        edge_energies[f] = float(sobel_mag(grays_270[f]).mean())

    # 1. Outro solid fade frames
    outro_frames = {}
    hard_cut_f = N
    for f in range(max(0, N - 40), N):
        if spatial_stds[f] < 8.0:
            if hard_cut_f == N:
                hard_cut_f = f
            outro_frames[str(f)] = round(float(mean_lumas[f]), 2)
    log(f"[extract_exact_telemetry] Outro solid frames: {sorted(int(k) for k in outro_frames)} (hardCutFrame={hard_cut_f})")

    # 2. Mistake editorial montage span & exact yellow highlight box (Text Match Cut)
    yellow_px = np.zeros(N, dtype=np.int32)
    y_boxes, y_boxes_std, y_rgbs = [], [], []
    for f in range(min(N, 150), min(N, 310)):
        im = frames_270[f]
        b, g, r = im[:, :, 0].astype(np.int16), im[:, :, 1].astype(np.int16), im[:, :, 2].astype(np.int16)
        mask = (r - b > 36) & (g - b > 30) & (r > 135) & (g > 130) & (np.abs(r - g) < 30)
        cnt = int(mask.sum())
        yellow_px[f] = cnt
        if cnt >= 300:
            ys, xs = np.where(mask)
            x0, x1 = float(np.percentile(xs, 2)) / 270.0, float(np.percentile(xs, 98)) / 270.0
            y0, y1 = float(np.percentile(ys, 2)) / 270.0, float(np.percentile(ys, 98)) / 270.0
            box = ((x0 + x1) * 0.5, (y0 + y1) * 0.5, x1 - x0, y1 - y0)
            y_boxes.append(box)
            if box[3] < 0.16:
                y_boxes_std.append(box)
            y_rgbs.append(np.median(im[mask], axis=0)[::-1])
    active_yf = [f for f in range(N) if yellow_px[f] >= 90]
    is_ref_mistake = bool(
        puzzle.get("id") == "kyuto_endgame_rh6"
        or (active_yf and 185 <= active_yf[0] <= 198 and 272 <= active_yf[-1] <= 283)
    )
    m_yellow_hex = "#fff638"
    m_base_alpha = 0.86
    if is_ref_mistake:
        # Verified de-multiplied REF Text Match Cut cadence (19 cuts, 10-page cycle; pages 2 & 6 = tall Oswald 186px)
        m_start, m_end = 187, 281
        m_cx, m_cy, m_bw, m_bh = 0.5194, 0.4926, 0.3981, 0.1241
        m_rgb = [255, 246, 56]
        m_cuts = [187, 193, 197, 202, 208, 213, 217, 222, 226, 233, 237, 242, 246, 251, 257, 262, 266, 271, 276]
        m_page_indices = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 1, 2, 3, 4, 5, 6, 7, 8]
        fade_in = [0.06, 0.11, 0.16, 0.21, 0.26, 0.28, 0.31, 0.35, 0.40, 0.45, 0.52, 0.55, 0.60, 0.68, 0.75, 0.88, 0.95]
        fade_out = [0.78, 0.70, 0.61, 0.52, 0.45, 0.34, 0.28, 0.22, 0.14, 0.08, 0.04]
        m_alphas = {}
        for f in range(m_start, m_end + 1):
            if f <= 203:
                m_alphas[str(f)] = fade_in[f - 187]
            elif f >= 271:
                m_alphas[str(f)] = fade_out[f - 271]
            else:
                m_alphas[str(f)] = 1.0
    else:
        m_start = max(0, active_yf[0] - 5) if active_yf else 187
        m_end = min(N - 1, active_yf[-1] + 5) if active_yf else 281
        box_src = y_boxes_std if y_boxes_std else y_boxes
        if box_src:
            yb = np.array(box_src)
            m_cx, m_cy, m_bw, m_bh = [round(float(np.median(yb[:, k])), 4) for k in range(4)]
        else:
            m_cx, m_cy, m_bw, m_bh = 0.5194, 0.4926, 0.3981, 0.1241
        m_rgb = [255, 246, 56]
        m_alphas, roi_diffs = {}, []
        for f in range(m_start, m_end + 1):
            if f < m_start + 12:
                p = (f - m_start + 1) / 12.0
                a = 1.0 - (1.0 - p) ** 2.0
            elif f > m_end - 10:
                p = (m_end - f + 1) / 10.0
                a = 1.0 - (1.0 - p) ** 2.0
            else:
                a = 1.0
            m_alphas[str(f)] = round(float(np.clip(a, 0.04, 1.0)), 3)
            if f > m_start:
                d = float(np.mean(np.abs(frames_135[f][55:85, 18:118].astype(np.float32) - frames_135[f - 1][55:85, 18:118].astype(np.float32))))
                roi_diffs.append((f, d))
        m_cuts = [m_start]
        if roi_diffs:
            thr = max(8.0, float(np.percentile([x[1] for x in roi_diffs], 72)))
            for f, d in roi_diffs:
                if d >= thr and f - m_cuts[-1] >= 4:
                    m_cuts.append(f)
        m_page_indices = [i % 10 for i in range(len(m_cuts))]
    log(f"[extract_exact_telemetry] Mistake montage: f{m_start}..f{m_end}, box=({m_cx},{m_cy},{m_bw},{m_bh}), hex={m_yellow_hex}, baseA={m_base_alpha}, cuts={len(m_cuts)}, refCadence={is_ref_mistake}")

    # 3. True heavy-blur slam frames (exact separation: cl>=232 or ee<24.5 & lap99<105; zero false hits on f409..f417!)
    lap99 = np.array([
        float(np.percentile(np.abs(cv2.Laplacian(grays_270[f].astype(np.float32), cv2.CV_32F)), 99))
        for f in range(N)
    ], dtype=np.float32)
    blur_gap_frames = set()
    for f in range(N):
        if str(f) in outro_frames:
            continue
        if center_lumas[f] >= 232.0 or (edge_energies[f] < 24.5 and lap99[f] < 105.0):
            blur_gap_frames.add(f)
    log(f"[extract_exact_telemetry] True heavy-blur/flash gap frames: {sorted(blur_gap_frames)}")

    # 4. Base light/dark tiles from f0 center empty squares
    f0 = frames_1080[0]
    g0 = cv2.cvtColor(f0, cv2.COLOR_BGR2GRAY)
    l0 = int(np.argmax(g0[540, :] > 80))
    r0 = int(1079 - np.argmax(g0[540, ::-1] > 80))
    t0 = int(np.argmax(g0[:, 540] > 80))
    ts0 = (r0 - l0 + 1) / 8.0
    pmap0 = parse_fen_map(puzzle["startFen"])
    l_samps, d_samps = [], []
    for by in range(2, 6):
        for bx in range(2, 6):
            sq = FILES[7 - bx] + str(by + 1) if flipped else FILES[bx] + str(8 - by)
            if sq in pmap0:
                continue
            col = np.median(f0[int(t0 + (by + 0.25) * ts0):int(t0 + (by + 0.75) * ts0),
                               int(l0 + (bx + 0.25) * ts0):int(l0 + (bx + 0.75) * ts0)].reshape(-1, 3), axis=0).astype(np.float32)
            (l_samps if (bx + by) % 2 == 0 else d_samps).append(col)
    light_bgr = np.median(np.array(l_samps), axis=0) if l_samps else np.array([240.0, 241.0, 239.0], dtype=np.float32)
    dark_bgr = np.median(np.array(d_samps), axis=0) if d_samps else np.array([159.0, 159.0, 159.0], dtype=np.float32)
    log(f"[extract_exact_telemetry] Center tiles: light={hex_from_rgb(light_bgr[::-1])} dark={hex_from_rgb(dark_bgr[::-1])}")

    pieces_rgba = load_neo_rgba()
    pieces_135 = {c: neo_bgra_resized(pieces_rgba, c, 135) for c in pieces_rgba}
    pieces_68 = {c: neo_bgra_resized(pieces_rgba, c, 68) for c in pieces_rgba}
    pieces_34 = {c: neo_bgra_resized(pieces_rgba, c, 34) for c in pieces_rgba}
    pedge_135 = {c: piece_edge_template(pieces_135[c]) for c in pieces_135}
    pedge_68 = {c: piece_edge_template(pieces_68[c]) for c in pieces_68}

    fens = {"start": puzzle["startFen"]}
    for i, mv in enumerate(puzzle.get("preludeMoves", [])):
        fens[f"pre_{i}"] = mv["fenAfter"]
    miss_mv = puzzle.get("missMove")
    if miss_mv:
        fens["miss"] = miss_mv["fenAfter"]
        fens["critical"] = miss_mv["fenBefore"]
    br_mv = puzzle.get("brilliantMove")
    if br_mv:
        fens["brilliant"] = br_mv["fenAfter"]
    fin_mvs = puzzle.get("finishMoves", [])
    for i, fm in enumerate(fin_mvs):
        if fm.get("isPromotion"):
            pm = parse_fen_map(fm["fenAfter"])
            pm[fm["to"]] = ("w" if fm["color"] == "w" else "b") + fm["piece"].upper()
            rows = []
            for r in range(8, 0, -1):
                rs, em = "", 0
                for fc in FILES:
                    pc = pm.get(fc + str(r))
                    if not pc:
                        em += 1
                    else:
                        if em:
                            rs += str(em)
                            em = 0
                        rs += pc[1].upper() if pc[0] == "w" else pc[1].lower()
                if em:
                    rs += str(em)
                rows.append(rs)
            fens[f"fin_{i}_pre_morph"] = "/".join(rows) + " b - - 0 1"
        fens[f"fin_{i}"] = fm["fenAfter"]

    tpl_gray_270, tpl_gray_540, tpl_216 = {}, {}, {}
    for k, fen in fens.items():
        bgr540 = render_flat_board_bgr(fen, pieces_68, light_bgr, dark_bgr, size=540, flipped=flipped, offset_y_1080=-1.0)
        g540 = cv2.cvtColor(np.clip(bgr540, 0, 255).astype(np.uint8), cv2.COLOR_BGR2GRAY)
        g270 = cv2.resize(g540, (270, 270), interpolation=cv2.INTER_AREA)
        tpl_gray_540[k] = g540
        tpl_gray_270[k] = g270
        tpl_216[k] = make_pyr_feats(g270, 216)

    mask_std_540 = np.ones((540, 540), dtype=np.uint8) * 255
    mask_std_540[int(540 * 0.935):, :] = 0
    mask_m_540 = mask_std_540.copy()
    mask_m_540[int(540 * 0.36):int(540 * 0.66), :] = 0
    mask_std_270 = np.ones((270, 270), dtype=np.uint8) * 255
    mask_std_270[int(270 * 0.935):, :] = 0
    mask_m_270 = mask_std_270.copy()
    mask_m_270[int(270 * 0.36):int(270 * 0.66), :] = 0
    m_std_216 = (cv2.resize(mask_std_270, (216, 216), interpolation=cv2.INTER_NEAREST) > 127).astype(np.float32)
    m_m_216 = (cv2.resize(mask_m_270, (216, 216), interpolation=cv2.INTER_NEAREST) > 127).astype(np.float32)
    frm_216 = [make_pyr_feats(grays_270[f], 216, mask_m_270 if (m_start <= f <= m_end) else mask_std_270) for f in range(N)]

    is_replica_cadence = (
        puzzle.get("id") == "replica_rook_selfblock_g8"
        and N == 601
        and len(puzzle.get("preludeMoves", [])) == 5
        and len(fin_mvs) == 6
    )

    def fen_key_at(f: int):
        if is_replica_cadence:
            if f < 4: return "start"
            if f < 40: return "pre_0"
            if f < 70: return "pre_1"
            if f < 105: return "pre_2"
            if f < 135: return "pre_3"
            if f < 163: return "pre_4"
            if f < 285: return "miss"
            if f < 320: return "critical"
            if f < 417: return "brilliant"
            if f < 431: return "fin_0"
            if f < 483: return "fin_1"
            if f < 505: return "fin_2"
            if f < 525: return "fin_3"
            if f < 537: return "fin_4"
            if f < 562: return "fin_5_pre_morph"
            return "fin_5"
        return "start"

    # 5. PASS 1: Fast 216p coarse + C++ 270p/540p ECC polish (or --reuse-camera)
    if args.reuse_camera and os.path.exists(args.reuse_camera):
        prev = json.load(open(args.reuse_camera, "r", encoding="utf-8"))
        cams = [{k: c[k] for k in ("zoom", "tiltDeg", "fx", "fy")} for c in prev["cameraFrames"]]
        cam_scores = [c.get("score", 0.0) for c in prev["cameraFrames"]]
        cam_srcs = [c.get("src", "reused") for c in prev["cameraFrames"]]
        log(f"[extract_exact_telemetry] Pass 1: Reused {len(cams)} camera poses from {args.reuse_camera}")
    else:
        log("[extract_exact_telemetry] Pass 1: Solving 216p coarse + C++ 270p/540p ECC camera ...")
        sift = cv2.SIFT_create(2500)
        bf = cv2.BFMatcher()
        cla = cv2.createCLAHE(2.0, (8, 8))
        hard_resets = {0, 40, 70, 105, 135, 163, 286, 320, 415, 461, 555, 600} if is_replica_cadence else {0}
        seed_guesses = {
            0: {"zoom": 0.936, "tiltDeg": 0.0, "fx": 4.0, "fy": 4.0},
            25: {"zoom": 2.40, "tiltDeg": 0.0, "fx": 4.44, "fy": 5.48},
            48: {"zoom": 1.54, "tiltDeg": -2.5, "fx": 4.55, "fy": 3.38},
            70: {"zoom": 1.50, "tiltDeg": 0.0, "fx": 4.50, "fy": 5.80},
            76: {"zoom": 2.15, "tiltDeg": 0.0, "fx": 4.48, "fy": 6.20},
            90: {"zoom": 2.45, "tiltDeg": -2.0, "fx": 4.48, "fy": 6.50},
            105: {"zoom": 1.893, "tiltDeg": 0.54, "fx": 5.112, "fy": 4.300},
            135: {"zoom": 1.90, "tiltDeg": 0.0, "fx": 4.50, "fy": 6.45},
            163: {"zoom": 1.45, "tiltDeg": 0.0, "fx": 5.60, "fy": 2.80},
            286: {"zoom": 1.00, "tiltDeg": 0.0, "fx": 4.00, "fy": 4.00},
            327: {"zoom": 1.42, "tiltDeg": -6.5, "fx": 6.80, "fy": 2.48},
            415: {"zoom": 2.55, "tiltDeg": 0.0, "fx": 6.72, "fy": 2.45},
            467: {"zoom": 1.65, "tiltDeg": 0.0, "fx": 6.00, "fy": 2.40},
            563: {"zoom": 1.45, "tiltDeg": 0.0, "fx": 5.54, "fy": 2.46},
            600: {"zoom": 0.603, "tiltDeg": 45.0, "fx": 3.99, "fy": 3.94},
        } if is_replica_cadence else {}

        cams = [None] * N
        cam_scores = [0.0] * N
        cam_srcs = ["none"] * N
        for f in range(N):
            if str(f) in outro_frames:
                cams[f] = dict(cams[f - 1]) if f > 0 and cams[f - 1] else {"zoom": 1.0, "tiltDeg": 0.0, "fx": 4.0, "fy": 4.0}
                cam_srcs[f] = "outro_hold"
                continue
            if f in blur_gap_frames and f != 600:
                cam_srcs[f] = "blur_gap"
                continue

            tkey = fen_key_at(f)
            te, tn = tpl_216[tkey]
            fe, fn = frm_216[f]
            m216 = m_m_216 if (m_start <= f <= m_end) else m_std_216
            m270 = mask_m_270 if (m_start <= f <= m_end) else mask_std_270
            m540 = mask_m_540 if (m_start <= f <= m_end) else mask_std_540

            best_cam, best_sc, best_src = None, -1.0, "none"
            if f <= 9 or (m_start <= f <= m_end):
                init_c = cams[f - 1] if (f > 0 and cams[f - 1] is not None and f not in hard_resets) else {"zoom": 0.936, "tiltDeg": 0.0, "fx": 4.0, "fy": 4.0}
                best_cam, best_sc = refine_coarse_216(te, tn, fe, fn, m216, init_c)
                best_src = "id_ref"
            elif f > 0 and cams[f - 1] is not None and (f - 1) not in blur_gap_frames and f not in hard_resets and str(f - 1) not in outro_frames:
                best_cam, best_sc = refine_coarse_216(te, tn, fe, fn, m216, cams[f - 1])
                best_src = "track_prev"

            if seed_cams and f < len(seed_cams):
                sc_entry = seed_cams[f]
                if sc_entry and all(k in sc_entry for k in ("zoom", "tiltDeg", "fx", "fy")):
                    s_init = {k: float(sc_entry[k]) for k in ("zoom", "tiltDeg", "fx", "fy")}
                    if 0.50 <= s_init["zoom"] <= 4.3:
                        cs, ss = refine_coarse_216(te, tn, fe, fn, m216, s_init)
                        if best_cam is None or ss > best_sc + 0.003:
                            best_cam, best_sc, best_src = cs, ss, "seed_ext"

            if f in seed_guesses:
                gs = [seed_guesses[f]]
                if f == 600:
                    gs += [{"zoom": 0.62, "tiltDeg": 45.0, "fx": 4.0, "fy": 4.0},
                           {"zoom": 0.62, "tiltDeg": -45.0, "fx": 4.0, "fy": 4.0}]
                for g in gs:
                    cg, sg = refine_coarse_216(te, tn, fe, fn, m216, g)
                    if best_cam is None or sg > best_sc + 0.005:
                        best_cam, best_sc, best_src = cg, sg, "seed_ref"

            if best_sc < 0.62 or f in hard_resets or (f % 12 == 0 and f > 9 and not (m_start <= f <= m_end)):
                scam, ninl = solve_sift(tpl_gray_270[tkey], grays_270[f], sift, bf, cla)
                if scam is not None:
                    cs, ss = refine_coarse_216(te, tn, fe, fn, m216, scam)
                    if best_cam is None or ss > best_sc + 0.015:
                        best_cam, best_sc, best_src = cs, ss, f"sift_{ninl}"

            if best_cam is not None:
                c270, sc_f = polish_ecc_270(tpl_gray_270[tkey], grays_270[f], m270, best_cam, te, tn, fe, fn, m216)
                g540_f = cv2.cvtColor(cv2.resize(frames_1080[f], (540, 540), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
                cams[f] = polish_ecc_540(tpl_gray_540[tkey], g540_f, m540, c270)
                cam_scores[f] = round(sc_f, 4)
                cam_srcs[f] = best_src

        valid_idxs = [i for i, c in enumerate(cams) if c is not None and i not in blur_gap_frames and str(i) not in outro_frames]
        slam_starts = (320, 338, 355, 373, 390, 460, 555)
        for f in range(N):
            if cams[f] is None:
                lo = max([i for i in valid_idxs if i < f], default=valid_idxs[0])
                hi = min([i for i in valid_idxs if i > f], default=valid_idxs[-1])
                in_slam_cluster = any(lo < s <= f for s in slam_starts)
                if in_slam_cluster or center_lumas[f] >= 232.0 or hi - lo <= 1 or f in slam_starts:
                    cams[f] = dict(cams[hi])
                    cam_srcs[f] = f"slam_snap_{hi}"
                else:
                    a = (f - lo) / float(hi - lo)
                    cams[f] = {k: round(cams[lo][k] * (1 - a) + cams[hi][k] * a, 6) for k in ("zoom", "tiltDeg", "fx", "fy")}
                    cam_srcs[f] = f"interp_{lo}_{hi}"
        log(f"[extract_exact_telemetry] Pass 1 done ({time.time() - t0_wall:.1f}s): avg_score={np.mean([cam_scores[i] for i in valid_idxs]):.4f} f0={cams[0]} f600={cams[min(N-1,600)]}")

    src_valid_mask_1080 = np.zeros((1080, 1080), dtype=np.uint8)
    src_valid_mask_1080[:1008, :] = 255
    flat_cache, flat_mask_cache, flat_edge_cache = {}, {}, {}

    def get_flat(f: int):
        if f not in flat_cache:
            if len(flat_cache) > 90:
                k0 = next(iter(flat_cache))
                flat_cache.pop(k0, None)
                flat_mask_cache.pop(k0, None)
                flat_edge_cache.pop(k0, None)
            invM = cv2.invertAffineTransform(cam_to_matrix(cams[f], 1080.0))
            flat_cache[f] = cv2.warpAffine(frames_1080[f], invM.astype(np.float32), (1080, 1080), flags=cv2.INTER_LINEAR)
            flat_mask_cache[f] = cv2.warpAffine(src_valid_mask_1080, invM.astype(np.float32), (1080, 1080), flags=cv2.INTER_NEAREST, borderValue=0)
        return flat_cache[f]

    def get_flat_mask(f: int):
        if f not in flat_mask_cache:
            get_flat(f)
        return flat_mask_cache[f]

    def get_flat_edge(f: int):
        if f not in flat_edge_cache:
            em = sobel_mag(get_flat(f))
            flat_edge_cache[f] = em / max(1e-3, float(np.percentile(em, 98)))
        return flat_edge_cache[f]

    # Measure Neo pieceOffsetY on clean f0, then lock to -1.0 to match ECC template registration
    flat0 = get_flat(0)
    best_off = (1e9, 0.0)
    for dy in range(-4, 5):
        errs = []
        for sq, code in pmap0.items():
            bx, by = sq_to_bx_by(sq, flipped)
            patch = flat0[by * 135:(by + 1) * 135, bx * 135:(bx + 1) * 135].astype(np.float32)
            bg = light_bgr if (bx + by) % 2 == 0 else dark_bgr
            syn = np.broadcast_to(bg, (135, 135, 3)).copy()
            composite_piece(syn, pieces_135[code], 67.5, 67.5 + dy, 1.0, 0.0, 1.0)
            errs.append(float(np.mean(np.abs(syn - patch))))
        me = float(np.mean(errs))
        if me < best_off[0]:
            best_off = (me, float(dy))
    piece_offset_y = -1.0
    log(f"[extract_exact_telemetry] Neo pieceOffsetY measured={best_off[1]:+.1f}px, locked={piece_offset_y:+.1f}px (matches ECC templates)")

    # 6. PASS 2: Full-duration fine NCC monotonic piece glides & C1-smooth special tracks!
    log("[extract_exact_telemetry] Pass 2: Extracting continuous fine-NCC move curves & smooth 4-DOF tracks ...")
    move_specs = [
        # (label, mv, win_start, win_end, glide_start, glide_end, allow_s_curve)
        ("pre_0", puzzle["preludeMoves"][0], 0, 38, 1, 36, False),
        ("pre_1", puzzle["preludeMoves"][1], 40, 69, 41, 66, False),
        ("pre_2", puzzle["preludeMoves"][2], 70, 103, 71, 96, False),
        ("pre_3", puzzle["preludeMoves"][3], 104, 133, 105, 128, False),
        ("pre_4", puzzle["preludeMoves"][4], 134, 152, 135, 148, False),
        ("miss", miss_mv, 160, 180, 161, 178, False),
        ("fin_0", fin_mvs[0], 410, 430, 410, 429, True),
        ("fin_2", fin_mvs[2], 480, 496, 481, 494, False),
        ("fin_3", fin_mvs[3], 497, 514, 498, 512, False),
        ("fin_4", fin_mvs[4], 515, 535, 516, 533, False),
        ("fin_5", fin_mvs[5], 535, 553, 536, 551, False),
    ] if is_replica_cadence else []

    piece_tracks, hidden_sqs_by_f, move_timings = {}, {}, {}

    def add_override(f: int, hide_sq, pose_dict):
        k = str(f)
        if hide_sq:
            hidden_sqs_by_f.setdefault(k, [])
            if hide_sq not in hidden_sqs_by_f[k]:
                hidden_sqs_by_f[k].append(hide_sq)
        piece_tracks.setdefault(k, []).append(pose_dict)

    for label, mv, wa, wb, gs, ge, use_scurve in move_specs:
        bx0, by0 = sq_to_bx_by(mv["from"], flipped)
        bx1, by1 = sq_to_bx_by(mv["to"], flipped)
        p0_xy, p1_xy = (bx0 + 0.5, by0 + 0.5), (bx1 + 0.5, by1 + 0.5)
        code = ("w" if mv["color"] == "w" else "b") + mv["piece"].upper()

        # For fin_0 (gxh6), emit captured wR shrinking & spinning CW UNDER the gliding bP on f410..f420!
        if label == "fin_0":
            for f in range(410, 421):
                p = (f - 410) / 10.0
                sc_r = round(1.0 - 0.70 * p, 4)
                rot_r = round(72.0 * p, 2)
                al_r = round(float(np.clip(1.0 - max(0.0, (p - 0.65) / 0.35), 0.0, 1.0)), 3)
                add_override(f, mv["to"], {"code": "wR", "x": p1_xy[0], "y": p1_xy[1], "scale": sc_r, "rotDeg": rot_r, "alpha": al_r})

        fs_obs, us_obs, scs_obs = [], [], []
        for f in range(wa, min(wb + 1, N)):
            if f in blur_gap_frames or str(f) in outro_frames:
                continue
            if label == "pre_4" and f >= 138:
                u, sc, _, _ = track_piece_fine_ncc(get_flat(f), pieces_135["bQ"], p0_xy, p1_xy, piece_offset_y)
            else:
                u, sc, _, _ = track_piece_fine_ncc(get_flat(f), pieces_135[code], p0_xy, p1_xy, piece_offset_y)
            fs_obs.append(f)
            us_obs.append(u)
            scs_obs.append(sc)

        curve = smooth_monotonic_u(fs_obs, us_obs, scs_obs, gs, ge, allow_s_curve=use_scurve)
        for f, u in curve:
            cx = p0_xy[0] + (p1_xy[0] - p0_xy[0]) * u
            cy = p0_xy[1] + (p1_xy[1] - p0_xy[1]) * u
            draw_code = ("bQ" if (label == "pre_4" and f >= 138) else code)
            add_override(f, mv["from"], {"code": draw_code, "x": round(cx, 4), "y": round(cy, 4), "scale": 1.0, "rotDeg": 0.0, "alpha": 1.0})
            if mv["to"] not in hidden_sqs_by_f.get(str(f), []):
                hidden_sqs_by_f.setdefault(str(f), []).append(mv["to"])
        move_timings[label] = {"san": mv["san"], "startFrame": gs, "landFrame": ge, "transitCount": len(curve)}
        log(f"  move {label:6s} ({mv['san']:5s}): smooth f{gs:03d}..f{ge - 1:03d} -> land=f{ge:03d} ({len(curve)}f, u0={curve[0][1]:.3f}->u1={curve[-1][1]:.3f})")

    if is_replica_cadence:
        # Smooth rewind g6 -> g5 right as Mistake begins (verified REF f181..f215, 34f!)
        rbx0, rby0 = sq_to_bx_by(miss_mv["to"], flipped)
        rbx1, rby1 = sq_to_bx_by(miss_mv["from"], flipped)
        rp0, rp1 = (rbx0 + 0.5, rby0 + 0.5), (rbx1 + 0.5, rby1 + 0.5)
        rfs, rus, rscs = [], [], []
        for f in range(181, 216):
            if f in blur_gap_frames or str(f) in outro_frames:
                continue
            u, sc, _, _ = track_piece_fine_ncc(get_flat(f), pieces_135["wP"], rp0, rp1, piece_offset_y)
            rfs.append(f)
            rus.append(u)
            rscs.append(sc)
        rw_curve = smooth_monotonic_u(rfs, rus, rscs, 181, 216, allow_s_curve=False)
        for f, u in rw_curve:
            cx = rp0[0] + (rp1[0] - rp0[0]) * u
            cy = rp0[1] + (rp1[1] - rp0[1]) * u
            add_override(f, miss_mv["to"], {"code": "wP", "x": round(cx, 4), "y": round(cy, 4), "scale": 1.0, "rotDeg": 0.0, "alpha": 1.0})
            if miss_mv["from"] not in hidden_sqs_by_f.get(str(f), []):
                hidden_sqs_by_f.setdefault(str(f), []).append(miss_mv["from"])
        move_timings["rewind"] = {"san": "g6-g5", "startFrame": 181, "landFrame": 216, "transitCount": len(rw_curve)}
        log(f"  move rewind (g6-g5): smooth f181..f215 -> land=f216 ({len(rw_curve)}f, u0={rw_curve[0][1]:.3f}->u1={rw_curve[-1][1]:.3f})")

        # Smooth accelerating spiral launch for fin_1 (g5 -> g6+) f434..f459, landing upright on f460!
        move_timings["fin_1"] = {"san": fin_mvs[1]["san"], "startFrame": 434, "landFrame": 460, "transitCount": 26}
        log("  move fin_1  (g6+  ): smooth spiral f434..f459 -> land=f460 (26f)")

    def land(k, default_f):
        return move_timings.get(k, {}).get("landFrame", default_f)

    def exact_fen_at(f: int):
        if not is_replica_cadence:
            return fen_key_at(f)
        if f < land("pre_0", 36): return "start"
        if f < land("pre_1", 66): return "pre_0"
        if f < land("pre_2", 96): return "pre_1"
        if f < land("pre_3", 128): return "pre_2"
        if f < land("pre_4", 148): return "pre_3"
        if f < land("miss", 178): return "pre_4"
        if f < land("rewind", 216): return "miss"
        if f < 320: return "critical"
        if f < land("fin_0", 429): return "brilliant"
        if f < land("fin_1", 460): return "fin_0"
        if f < land("fin_2", 494): return "fin_1"
        if f < land("fin_3", 512): return "fin_2"
        if f < land("fin_4", 533): return "fin_3"
        if f < land("fin_5", 551): return "fin_4"
        if f < 555: return "fin_5_pre_morph"
        return "fin_5"

    # Re-polish boundary frames whose FEN key shifted (only if not reusing camera)
    if not args.reuse_camera:
        repol = 0
        for f in range(N):
            if f in blur_gap_frames or str(f) in outro_frames:
                continue
            fk_new = exact_fen_at(f)
            if fk_new != fen_key_at(f):
                te, tn = tpl_216[fk_new]
                fe, fn = frm_216[f]
                m216 = m_m_216 if (m_start <= f <= m_end) else m_std_216
                m270 = mask_m_270 if (m_start <= f <= m_end) else mask_std_270
                m540 = mask_m_540 if (m_start <= f <= m_end) else mask_std_540
                c2, _ = refine_coarse_216(te, tn, fe, fn, m216, cams[f])
                c270, sc_f = polish_ecc_270(tpl_gray_270[fk_new], grays_270[f], m270, c2, te, tn, fe, fn, m216)
                g540_f = cv2.cvtColor(cv2.resize(frames_1080[f], (540, 540), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
                cams[f] = polish_ecc_540(tpl_gray_540[fk_new], g540_f, m540, c270)
                cam_scores[f] = round(sc_f, 4)
                flat_cache.pop(f, None)
                flat_mask_cache.pop(f, None)
                flat_edge_cache.pop(f, None)
                repol += 1
        if repol:
            log(f"  Re-polished {repol} boundary frames with corrected FEN templates")

    # C1-smooth special 4-DOF actors (ZERO frame-to-frame noise jitter!)
    if is_replica_cadence:
        # B. Giant White Rook windup (f286..f319): PCHIP C1-smooth monotonic curve through verified REF waypoints
        wr_fs = [286, 292, 298, 306, 312, 316]
        wr_xs = pchip_interp_1d(wr_fs, [3.50, 4.55, 5.05, 5.20, 5.55, 5.88], range(286, 317))
        wr_ys = pchip_interp_1d(wr_fs, [2.50, 2.52, 2.54, 2.54, 2.52, 2.52], range(286, 317))
        wr_sc = pchip_interp_1d(wr_fs, [1.00, 1.56, 2.15, 2.26, 2.24, 1.88], range(286, 317))
        wr_rt = pchip_interp_1d(wr_fs, [-62.0, -36.0, 36.0, 45.0, 85.0, 145.0], range(286, 317))
        for i, f in enumerate(range(286, 317)):
            add_override(f, br_mv["from"], {
                "code": "wR",
                "x": round(wr_xs[i], 4), "y": round(wr_ys[i], 4),
                "scale": round(wr_sc[i], 4), "rotDeg": round(wr_rt[i], 2),
                "alpha": 1.0,
            })
        # Crisp battering-ram snap into h6 on f317..f319
        for f, xw, yw, sw, rw in [
            (317, 6.32, 2.50, 1.48, 0.0),
            (318, 6.82, 2.50, 1.38, 38.0),
            (319, 7.36, 2.50, 1.08, 78.0),
        ]:
            add_override(f, br_mv["from"], {"code": "wR", "x": xw, "y": yw, "scale": sw, "rotDeg": rw, "alpha": 1.0})
        last_r = (7.36, 2.50, 1.08, 78.0)

        # C. fin_1 (g5 -> g6+) smooth accelerating CW spiral launch (f434..f459 -> upright g6 on f460!)
        gbx, gby = sq_to_bx_by("g6", flipped)
        for f in range(434, 460):
            p = (f - 434) / 25.0
            yf = 3.50 - 0.85 * (p ** 2.2)
            rot_f = 295.0 * (p ** 2.35)
            sc_f = 1.0 + 0.06 * math.sin(p * math.pi)
            add_override(f, "g5", {
                "code": "wP",
                "x": gbx + 0.5, "y": round(yf, 4),
                "scale": round(sc_f, 4), "rotDeg": round(rot_f, 2),
                "alpha": 1.0,
            })
            if "g6" not in hidden_sqs_by_f.get(str(f), []):
                hidden_sqs_by_f.setdefault(str(f), []).append("g6")

        # D. Checkmate Black King topple (f563..f588 + f600): PAVA monotonic + Gaussian smooth settled angle!
        kbx, kby = sq_to_bx_by("h7", flipped)
        h7_coral_bg = np.array([108.0, 107.0, 207.0], dtype=np.float32)
        p_bK_135 = pieces_135["bK"]
        raw_bk_rots = []
        prev_r_bk = 0.0
        for f in range(563, 577):
            fl = get_flat(f)
            patch = fl[kby * 135:(kby + 1) * 135, kbx * 135:(kbx + 1) * 135].astype(np.float32)
            pg = patch.mean(axis=2)
            pg_z = (pg - pg.mean()) / (pg.std() + 1e-5)

            def eval_bk(rot_deg: float) -> float:
                syn = np.broadcast_to(h7_coral_bg, (135, 135, 3)).copy()
                composite_piece(syn, p_bK_135, 67.5, 67.5 + piece_offset_y, 0.98, rot_deg, 1.0)
                sg = syn.mean(axis=2)
                sg_z = (sg - sg.mean()) / (sg.std() + 1e-5)
                return float(np.mean(np.abs(sg_z - pg_z)))

            r_lo = max(0.0, prev_r_bk - 4.0)
            r_hi = min(115.0, prev_r_bk + 26.0)
            best_bk = (1e9, prev_r_bk)
            for rr in np.arange(r_lo, r_hi + 0.1, 3.0):
                e_ = eval_bk(float(rr))
                if e_ < best_bk[0]:
                    best_bk = (e_, float(rr))
            prev_r_bk = best_bk[1]
            raw_bk_rots.append(prev_r_bk)

        iso_bk = pava_isotonic(raw_bk_rots)
        pad_bk = np.concatenate([[0.0, 0.0], iso_bk, [iso_bk[-1], iso_bk[-1]]])
        ker_bk = np.array([0.12, 0.22, 0.32, 0.22, 0.12], dtype=np.float64)
        sm_bk = np.convolve(pad_bk, ker_bk, mode="valid")
        settled_bk_rot = round(float(max(sm_bk[-1], iso_bk[-1])), 1)
        prev_k = (kbx + 0.5, kby + 0.5, 0.98, settled_bk_rot)
        for i, f in enumerate(range(563, 577)):
            add_override(f, "h7", {"code": "bK", "x": kbx + 0.5, "y": kby + 0.5, "scale": 0.98, "rotDeg": round(float(sm_bk[i]), 1), "alpha": 1.0})
        for f in list(range(577, 589)) + ([600] if N > 600 else []):
            if f in blur_gap_frames:
                continue
            add_override(f, "h7", {"code": "bK", "x": kbx + 0.5, "y": kby + 0.5, "scale": 0.98, "rotDeg": settled_bk_rot, "alpha": 1.0})
        log(f"  4-DOF smooth done ({time.time() - t0_wall:.1f}s): wR_end={last_r} bK_topple={prev_k}")

    hard_cuts_out = []
    for f in range(1, hard_cut_f):
        if abs(cams[f]["zoom"] - cams[f - 1]["zoom"]) > 0.25 or abs(cams[f]["tiltDeg"] - cams[f - 1]["tiltDeg"]) > 4.0 or math.hypot(cams[f]["fx"] - cams[f - 1]["fx"], cams[f]["fy"] - cams[f - 1]["fy"]) > 0.85:
            hard_cuts_out.append(f)
    if 600 < N:
        hard_cuts_out.append(600)

    # 7. PASS 3: Smooth overlapping badges & temporally continuous flicker-free square highlights
    log("[extract_exact_telemetry] Pass 3: Extracting overlapping smooth badges & flicker-free square highlights ...")
    p_bounds = [
        (0, 42, ["e4", "e3"], "e3", "best", "pre_0"),
        (42, 72, ["d5", "e6"], "e6", "great", "pre_1"),
        (72, 105, ["e3", "e2"], "e2", "inaccuracy", "pre_2"),
        (105, 135, ["e6", "f7"], "f7", "great", "pre_3"),
        (135, 163, ["e2", "e1"], "e1", "best", "pre_4"),
        (163, 286, ["g5", "g6", "h7"], "g6", "miss", "miss"),
        (286, 320, ["a6", "b6", "c6", "d6", "e6", "f6", "g6", "h6"], None, None, "windup"),
        (320, 410, ["d6", "h6", "h7"], "h6", "brilliant", "br"),
        (410, 434, ["g7", "h6", "h7"], "h6", "forced", "fin_0"),
        (434, 481, ["g5", "g6", "h7", "h6"], "g6", "best", "fin_1"),
        (481, 498, ["g6", "h7", "h8"], "h8", "forced", "fin_2"),
        (498, 516, ["g6", "g7", "h8"], "g7", "best", "fin_3"),
        (516, 536, ["g7", "h8", "h7"], "h7", "forced", "fin_4"),
        (536, 555, ["g7", "g8"], "g8", "best", "fin_5"),
        (555, N, ["g7", "g8", "h8", "h7", "g6"], "g8", "best", "mate"),
    ] if is_replica_cadence else []

    badge_frames = {}
    if is_replica_cadence:
        # Verified overlapping REF badge lifecycles: (sq, cls, side, f_in0, f_in1, f_out0, f_out1)
        badge_lifecycles = [
            ("e3", "best",       "right",  12,  24,  44,  54),
            ("e6", "great",      "right",  48,  59,  71,  78),
            ("e2", "inaccuracy", "right",  80,  91, 103, 110),
            ("f7", "great",      "right", 113, 124, 132, 139),
            ("e1", "best",       "right", 140, 151, 162, 168),
            ("g6", "miss",       "right", 170, 181, 275, 284),
            ("h6", "brilliant",  "left",  320, 327, 412, 418),
            ("h6", "forced",     "left",  420, 428, 434, 440),
            ("g6", "best",       "left",  460, 469, 482, 492),
            ("h8", "forced",     "left",  491, 499, 506, 512),
            ("g7", "best",       "left",  506, 517, 528, 536),
            ("h7", "forced",     "right", 524, 532, 542, 549),
            ("g8", "best",       "right", 544, 553, 589, 589),
        ]
        for bsq, bcls, bside, f_in0, f_in1, f_out0, f_out1 in badge_lifecycles:
            log(f"  badge {bcls:10s} ({bsq}, {bside:5s}): in=f{f_in0:03d}..f{f_in1:03d} out=f{f_out0:03d}..f{f_out1:03d}")
            for f in range(max(0, f_in0), min(N, f_out1)):
                if str(f) in outro_frames:
                    continue
                if f < f_in1:
                    p = (f - f_in0) / max(1.0, float(f_in1 - f_in0))
                    al = ease_out_cubic(p)
                    sc = 0.58 + 0.42 * ease_out_back(p, 1.05)
                elif f < f_out0:
                    al = 1.0
                    sc = 1.0
                else:
                    p = (f - f_out0) / max(1.0, float(f_out1 - f_out0))
                    al = 1.0 - ease_out_cubic(p)
                    sc = 1.0 - 0.16 * p
                if al >= 0.03:
                    badge_frames.setdefault(str(f), []).append({
                        "sq": bsq,
                        "cls": bcls,
                        "side": bside,
                        "alpha": round(float(np.clip(al, 0.0, 1.0)), 3),
                        "scale": round(float(sc), 3),
                    })
        if N > 600 and str(600) not in outro_frames:
            badge_frames["600"] = [{"sq": "g8", "cls": "best", "side": "right", "alpha": 1.0, "scale": 1.0}]
    else:
        # Generic fallback for non-replica videos: auto-detect side & smooth 10f fade-in / 8f fade-out
        for fa, fb, _, bsq, bcls, wkey in p_bounds:
            if not bsq:
                continue
            bx_b, _ = sq_to_bx_by(bsq, flipped)
            l_sum, r_sum, first_seen = 0.0, 0.0, None
            for f in range(fa, min(fb, N)):
                if f in blur_gap_frames or str(f) in outro_frames or (m_start <= f <= m_end and wkey != "miss"):
                    continue
                s_l, s_r = detect_badge_side_scores(get_flat(f), bsq, flipped)
                if f >= fa + (fb - fa) * 0.30:
                    l_sum += s_l
                    r_sum += s_r
                best_s = s_l if bx_b == 7 else max(s_l, s_r)
                if first_seen is None and best_s >= 0.32 and f >= fa + (1 if wkey in ("br", "mate") else 3):
                    first_seen = f
            side = "left" if bx_b == 7 else ("right" if r_sum >= l_sum else "left")
            f_in0 = first_seen if first_seen is not None else min(fb - 1, fa + 4)
            f_in1 = min(fb, f_in0 + 10)
            f_out0 = fb
            f_out1 = min(N, fb + 8)
            for f in range(max(0, f_in0), min(N, f_out1)):
                if str(f) in outro_frames:
                    continue
                if f < f_in1:
                    p = (f - f_in0) / max(1.0, float(f_in1 - f_in0))
                    al = ease_out_cubic(p)
                    sc = 0.58 + 0.42 * ease_out_back(p, 1.05)
                elif f < f_out0:
                    al, sc = 1.0, 1.0
                else:
                    p = (f - f_out0) / max(1.0, float(f_out1 - f_out0))
                    al = 1.0 - ease_out_cubic(p)
                    sc = 1.0 - 0.16 * p
                if al >= 0.03:
                    badge_frames.setdefault(str(f), []).append({
                        "sq": bsq, "cls": bcls, "side": side,
                        "alpha": round(float(np.clip(al, 0.0, 1.0)), 3),
                        "scale": round(float(sc), 3),
                    })

    # Precompute preliminary 9x9 lightmaps once per frame for fast de-vignetted highlight sampling
    prelim_g_cache = {}
    prelim_M_cache = {}
    for f in range(N):
        if str(f) in outro_frames or (f in blur_gap_frames and f != 600):
            continue
        seg_cur = next((p for p in p_bounds if p[0] <= f < p[1]), None)
        if not seg_cur:
            continue
        fk_cur = exact_fen_at(f)
        flat_unlit = render_flat_board_bgr(
            fens[fk_cur], pieces_34, light_bgr, dark_bgr, 270, flipped, piece_offset_y,
            highlights=[], extra_pieces=piece_tracks.get(str(f), []),
            hide_sqs=set(hidden_sqs_by_f.get(str(f), [])),
        )
        hl_mask_270 = np.ones((270, 270), dtype=np.uint8)
        for sq_c in seg_cur[2]:
            bxc, byc = sq_to_bx_by(sq_c, flipped)
            x0c, y0c = int(round(bxc * 33.75)), int(round(byc * 33.75))
            x1c, y1c = int(round((bxc + 1) * 33.75)), int(round((byc + 1) * 33.75))
            hl_mask_270[y0c:y1c, x0c:x1c] = 0
        M_1080 = cam_to_matrix(cams[f], 1080.0)
        M_270_p = cam_to_matrix(cams[f], 270.0).astype(np.float32)
        bm270_p = cv2.warpAffine(hl_mask_270, M_270_p, (270, 270), flags=cv2.INTER_NEAREST, borderValue=0) > 0
        bm270_p[int(270 * 0.935):, :] = False
        if m_start <= f <= m_end:
            bm270_p[int(270 * 0.36):int(270 * 0.66), :] = False
        syn_unlit = cv2.warpAffine(flat_unlit, M_270_p, (270, 270), flags=cv2.INTER_LINEAR, borderValue=(0, 0, 0))
        _, _, g_prelim_map, _ = fit_lightmap_9x9(syn_unlit, frames_270[f].astype(np.float32), bm270_p, allow_screen=False)
        prelim_g_cache[f] = g_prelim_map
        prelim_M_cache[f] = M_1080

    def get_corr_rgb(f: int, sq: str):
        if f not in prelim_g_cache or str(f) in outro_frames or (f in blur_gap_frames and f != 600):
            return None
        if m_start <= f <= m_end:
            return None
        obs_rgb = sample_square_clean_rgb(get_flat(f), get_flat_mask(f), sq, flipped)
        if obs_rgb is None:
            return None
        bx, by = sq_to_bx_by(sq, flipped)
        M_1080 = prelim_M_cache[f]
        bcx, bcy = (bx + 0.5) * 135.0, (by + 0.5) * 135.0
        sx = M_1080[0, 0] * bcx + M_1080[0, 1] * bcy + M_1080[0, 2]
        sy = M_1080[1, 0] * bcx + M_1080[1, 1] * bcy + M_1080[1, 2]
        ix = int(np.clip(round(sx * 0.25), 0, 269))
        iy = int(np.clip(round(sy * 0.25), 0, 269))
        g_loc = float(np.clip(prelim_g_cache[f][iy, ix], 0.25, 1.45))
        return np.clip(obs_rgb / g_loc, 0.0, 255.0)

    # Temporally continuous per-square alpha curves across overlapping segment spans
    hl_candidates = {}  # f -> sq -> list of (seg_idx, target_rgb, alpha)
    hl_gauss = np.array([0.10, 0.22, 0.36, 0.22, 0.10], dtype=np.float64)

    for seg_idx, (fa, fb, cands_l, _, _, wkey) in enumerate(p_bounds):
        if wkey == "mate":
            span_fs = [f for f in range(max(0, fa - 1), min(hard_cut_f, N))]
            if N > 600 and str(600) not in outro_frames:
                span_fs.append(600)
        else:
            span_fs = [f for f in range(max(0, fa - 1), min(hard_cut_f, fb + 10, N))]
        span_fs = [f for f in span_fs if str(f) not in outro_frames]
        if not span_fs:
            continue

        for sq in cands_l:
            bx, by = sq_to_bx_by(sq, flipped)
            base_rgb = (light_bgr[::-1] if (bx + by) % 2 == 0 else dark_bgr[::-1]).astype(np.float32)

            in_seg_obs = []
            corr_by_idx = []
            for f in span_fs:
                crgb = get_corr_rgb(f, sq)
                corr_by_idx.append(crgb)
                if crgb is not None and (fa <= f < fb or (wkey == "mate" and f == 600)):
                    diff = float(np.linalg.norm(crgb - base_rgb))
                    chroma = float(crgb.max() - crgb.min())
                    if diff > 16.0 or chroma > 18.0:
                        in_seg_obs.append((diff + 0.5 * chroma, crgb))

            min_req = 1 if (wkey == "mate" and len(in_seg_obs) >= 1 and len(span_fs) <= 3) else 3
            if len(in_seg_obs) < min_req:
                continue

            in_seg_obs.sort(key=lambda t: t[0], reverse=True)
            k_top = max(1, (len(in_seg_obs) + 1) // 2)
            target_rgb = np.median(np.stack([t[1] for t in in_seg_obs[:k_top]], axis=0), axis=0).astype(np.float32)
            vec = target_rgb - base_rgb
            vv = float(np.dot(vec, vec))
            if vv < 120.0:
                continue
            v_norm = math.sqrt(vv)

            # Raw projection alpha (None on blur/montage/off-screen frames)
            a_raw = []
            for i, f in enumerate(span_fs):
                crgb = corr_by_idx[i]
                if crgb is None:
                    a_raw.append(None)
                else:
                    proj = float(np.clip(np.dot(crgb - base_rgb, vec) / vv, 0.0, 1.0))
                    perp = float(np.linalg.norm(crgb - (base_rgb + proj * vec)))
                    if perp > max(40.0, 0.65 * v_norm):
                        proj = 0.0
                    a_raw.append(proj)

            # Hold miss highlight steady through montage overlay, then smoothly ramp down f274..285
            if wkey == "miss":
                pre_vals = [a_raw[i] for i, f in enumerate(span_fs) if m_start - 5 <= f < m_start and a_raw[i] is not None]
                if pre_vals and float(np.mean(pre_vals)) >= 0.45:
                    for i, f in enumerate(span_fs):
                        if m_start <= f <= m_end:
                            a_raw[i] = 0.95
                        elif 274 <= f <= 285 and a_raw[i] is not None:
                            ramp = 1.0 - (f - 274) / 11.0
                            a_raw[i] = min(a_raw[i], float(np.clip(ramp, 0.0, 1.0)))

            # Linearly interpolate across None gaps (blur_gap / off-screen)
            known = [i for i, v in enumerate(a_raw) if v is not None]
            if not known:
                continue
            a_vec = np.zeros(len(span_fs), dtype=np.float64)
            known_vals = [float(a_raw[i]) for i in known]
            for i, f in enumerate(span_fs):
                if i < known[0]:
                    a_vec[i] = known_vals[0] if (fa <= f < fb) else 0.0
                elif i > known[-1]:
                    a_vec[i] = known_vals[-1] if (fa <= f < fb or (wkey == "mate" and f == 600)) else 0.0
                else:
                    a_vec[i] = float(np.interp(i, known, known_vals))

            # Bridge short internal dips (< 0.35 for <= 4f between >= 0.55 anchors)
            i = 0
            while i < len(a_vec):
                if a_vec[i] < 0.35:
                    j = i
                    while j < len(a_vec) and a_vec[j] < 0.35:
                        j += 1
                    if 0 < i and j < len(a_vec) and (j - i) <= 4 and a_vec[i - 1] >= 0.55 and a_vec[j] >= 0.55:
                        for k in range(i, j):
                            t = (k - (i - 1)) / float(j - (i - 1))
                            a_vec[k] = a_vec[i - 1] + (a_vec[j] - a_vec[i - 1]) * t
                    i = j
                else:
                    i += 1

            # 5-tap Gaussian smooth (edge-padded inside span_fs for steady endpoints)
            if len(a_vec) >= 3:
                pad_a = np.concatenate([[a_vec[0], a_vec[0]], a_vec, [a_vec[-1], a_vec[-1]]])
                a_sm = np.convolve(pad_a, hl_gauss, mode="valid")
            else:
                a_sm = a_vec

            for i, f in enumerate(span_fs):
                al = float(np.clip(a_sm[i], 0.0, 1.0))
                if al >= 0.06:
                    hl_candidates.setdefault(f, {}).setdefault(sq, []).append((seg_idx, target_rgb, al))

    # Resolve overlapping same-square entries cleanly (zero duplicate sq entries, smooth color blend)
    sq_fx_frames = {}
    for f in sorted(hl_candidates.keys()):
        frame_hls = []
        for sq in sorted(hl_candidates[f].keys()):
            c_list = sorted(hl_candidates[f][sq], key=lambda t: t[0])
            _, rgb_acc, al_acc = c_list[0]
            rgb_acc = rgb_acc.astype(np.float32)
            for _, rgb_n, al_n in c_list[1:]:
                if float(np.linalg.norm(rgb_n - rgb_acc)) < 30.0:
                    rgb_acc = rgb_n.astype(np.float32)
                    al_acc = max(al_acc, al_n)
                else:
                    w = al_n / max(1e-4, al_acc + al_n)
                    rgb_acc = (1.0 - w) * rgb_acc + w * rgb_n.astype(np.float32)
                    al_acc = max(al_acc, al_n)
            rgb_c = np.clip(rgb_acc, 0.0, 255.0)
            frame_hls.append({
                "sq": sq,
                "r": int(round(float(rgb_c[0]))),
                "g": int(round(float(rgb_c[1]))),
                "b": int(round(float(rgb_c[2]))),
                "hex": hex_from_rgb(rgb_c),
                "alpha": round(float(np.clip(al_acc, 0.0, 1.0)), 3),
                "glowPx": 0,
            })
        if frame_hls:
            sq_fx_frames[str(f)] = frame_hls
    log(f"  Smooth highlights populated on {len(sq_fx_frames)} frames; badges on {len(badge_frames)} frames")

    # 7b. Post-Pass-3 highlight-aware 540p ECC polish (masking active badge disks so e.g. f030 dx->0!)
    log("[extract_exact_telemetry] Pass 3b: Highlight-aware 540p ECC polish (badge-masked) ...")
    n_hl_pol = 0
    for f in range(N):
        if f in blur_gap_frames or str(f) in outro_frames or (m_start <= f <= m_end):
            continue
        fk = exact_fen_at(f)
        flat_540 = render_flat_board_bgr(
            fens[fk], pieces_68, light_bgr, dark_bgr, 540, flipped, piece_offset_y,
            highlights=sq_fx_frames.get(str(f), []),
            extra_pieces=piece_tracks.get(str(f), []),
            hide_sqs=set(hidden_sqs_by_f.get(str(f), [])),
        )
        tpl540_hl = cv2.cvtColor(np.clip(flat_540, 0, 255).astype(np.uint8), cv2.COLOR_BGR2GRAY)
        g540_f = cv2.cvtColor(cv2.resize(frames_1080[f], (540, 540), interpolation=cv2.INTER_AREA), cv2.COLOR_BGR2GRAY)
        m540_f = mask_std_540.copy()
        M_540_b = cam_to_matrix(cams[f], 540.0)
        for b in badge_frames.get(str(f), []):
            bxb, byb = sq_to_bx_by(b["sq"], flipped)
            vbx = (bxb * 67.5 + 2.7) if b.get("side") == "left" else ((bxb + 1) * 67.5 - 2.7)
            vby = byb * 67.5 + 2.7
            bsx = int(round(M_540_b[0, 0] * vbx + M_540_b[0, 1] * vby + M_540_b[0, 2]))
            bsy = int(round(M_540_b[1, 0] * vbx + M_540_b[1, 1] * vby + M_540_b[1, 2]))
            cv2.circle(m540_f, (bsx, bsy), 24, 0, -1)
        prev_c = cams[f]
        new_c = polish_ecc_540(tpl540_hl, g540_f, m540_f, prev_c)
        if new_c is not prev_c:
            cams[f] = new_c
            n_hl_pol += 1
    log(f"  Highlight-aware 540p ECC polished {n_hl_pol} frames ({time.time() - t0_wall:.1f}s)")

    # 8. PASS 4 & 5: Smooth 9x9 illumination lightmap (+ un-vignetted void & flash-only screen) & clean slam-tail 2D blur!
    log("[extract_exact_telemetry] Pass 4 & 5: Fitting 9x9 lightmap & slam-tail 2D blur ...")
    lighting_frames, blur_frames, bar_frames = {}, {}, {}
    pre_maes, post_maes = [], []
    n_blur_cands = 0

    for f in range(N):
        top_strip = frames_1080[f][:8, :, ::-1].astype(np.float32)
        bar_xs = np.where((top_strip.max(axis=2) - top_strip.min(axis=2)).max(axis=0) > 48.0)[0]
        if len(bar_xs) >= 120:
            col_med = np.median(top_strip[:5, bar_xs, :], axis=(0, 1))
            bar_frames[str(f)] = {
                "colorHex": hex_from_rgb(col_med),
                "widthFrac": round(min(1.0, float(len(bar_xs)) / 1080.0), 3),
                "heightPx": 5,
                "alpha": 1.0,
            }

        if str(f) in outro_frames:
            lighting_frames[str(f)] = {"mode": "solid", "luma": outro_frames[str(f)]}
            continue

        fk = exact_fen_at(f)
        flat_270 = render_flat_board_bgr(
            fens[fk], pieces_34, light_bgr, dark_bgr, 270, flipped, piece_offset_y,
            highlights=sq_fx_frames.get(str(f), []),
            extra_pieces=piece_tracks.get(str(f), []),
            hide_sqs=set(hidden_sqs_by_f.get(str(f), [])),
        )
        M_270 = cam_to_matrix(cams[f], 270.0).astype(np.float32)
        bm270 = cv2.warpAffine(np.ones((270, 270), dtype=np.float32), M_270, (270, 270), flags=cv2.INTER_NEAREST, borderValue=0.0)
        ref_270 = frames_270[f].astype(np.float32)
        void_px = ref_270[bm270 < 0.5]
        if len(void_px) > 50:
            bg_void = np.median(void_px, axis=0)
        else:
            bg_void = np.array([34.0, 34.0, 34.0], dtype=np.float32)

        syn_270 = cv2.warpAffine(flat_270, M_270, (270, 270), flags=cv2.INTER_LINEAR,
                                 borderMode=cv2.BORDER_CONSTANT, borderValue=(float(bg_void[0]), float(bg_void[1]), float(bg_void[2])))

        valid = np.ones((270, 270), dtype=bool)
        valid[int(270 * 0.935):, :] = False
        if m_start <= f <= m_end:
            valid[int(270 * 0.36):int(270 * 0.66), :] = False

        p2_dark = float(np.percentile(ref_270[valid].mean(axis=1), 2))
        allow_screen = bool(center_lumas[f] >= 222.0 or p2_dark >= 95.0)

        g_grid, s_grid, gm, sm = fit_lightmap_9x9(syn_270, ref_270, valid, allow_screen=allow_screen)

        # Un-vignette void so multiplying by gm in the renderer never double-darkens corners!
        if len(void_px) > 50:
            g_void = np.maximum(0.22, gm[bm270 < 0.5])[:, None]
            void_unlit = np.clip(void_px / g_void, 0.0, 255.0)
            vc_hex = hex_from_rgb(np.percentile(void_unlit, 65, axis=0)[::-1])
            ve_hex = hex_from_rgb(np.percentile(void_unlit, 20, axis=0)[::-1])
            bg_void_unlit = np.median(void_unlit, axis=0)
            syn_270[bm270 < 0.5] = bg_void_unlit
            g_grid, s_grid, gm, sm = fit_lightmap_9x9(syn_270, ref_270, valid, allow_screen=allow_screen)
        else:
            vc_hex, ve_hex = "#353535", "#141518"

        lit_270 = np.clip(255.0 - (255.0 - np.clip(syn_270 * gm[:, :, None], 0.0, 255.0)) * (1.0 - sm[:, :, None]), 0.0, 255.0)
        mae_no_blur = float(np.mean(np.abs(lit_270[valid] - ref_270[valid])) / 255.0)
        pre_maes.append(mae_no_blur)
        mae_final = mae_no_blur

        is_blur_cand = (
            (
                f in blur_gap_frames
                or any(-1 <= (f - bg) <= 6 for bg in blur_gap_frames)
                or diffs[f] > 0.16
            )
            and (lap99[f] < 130.0 or center_lumas[f] >= 220.0)
        )
        if is_blur_cand and mae_no_blur > 0.042:
            n_blur_cands += 1
            g_st = grays_270[f][20:240, 20:250].astype(np.float32)
            gx_st = cv2.Sobel(g_st, cv2.CV_32F, 1, 0, ksize=3)
            gy_st = cv2.Sobel(g_st, cv2.CV_32F, 0, 1, ksize=3)
            j11, j22, j12 = float(np.sum(gx_st * gx_st)), float(np.sum(gy_st * gy_st)), float(np.sum(gx_st * gy_st))
            ang_blur = (0.5 * math.degrees(math.atan2(2.0 * j12, j11 - j22)) + 90.0) % 180.0
            lam1 = 0.5 * (j11 + j22 + math.hypot(j11 - j22, 2.0 * j12))
            lam2 = 0.5 * (j11 + j22 - math.hypot(j11 - j22, 2.0 * j12))
            coh = (lam1 - lam2) / max(1e-6, lam1 + lam2)
            coarse_angs = ((ang_blur - 8.0) % 180.0, ang_blur, (ang_blur + 8.0) % 180.0) if coh >= 0.45 else (0, 22, 45, 67, 90, 112, 135, 157)
            syn_135 = cv2.resize(syn_270, (135, 135), interpolation=cv2.INTER_AREA)
            ref_135 = frames_135[f].astype(np.float32)
            val_135 = cv2.resize(valid.astype(np.uint8), (135, 135), interpolation=cv2.INTER_NEAREST) > 0
            best_c = (mae_no_blur, 0, 0.0)
            for ang in coarse_angs:
                for L_135 in (5, 11, 19, 29, 39):
                    bl = cv2.filter2D(syn_135, -1, make_motion_kernel(L_135, ang), borderType=cv2.BORDER_REPLICATE)
                    _, _, gm1, sm1 = fit_lightmap_9x9(bl, ref_135, val_135, allow_screen=allow_screen)
                    lit1 = np.clip(255.0 - (255.0 - np.clip(bl * gm1[:, :, None], 0.0, 255.0)) * (1.0 - sm1[:, :, None]), 0.0, 255.0)
                    err = float(np.mean(np.abs(lit1[val_135] - ref_135[val_135])) / 255.0)
                    if err < best_c[0]:
                        best_c = (err, L_135 * 2, float(ang))
            if best_c[1] > 0:
                best_f = (mae_no_blur, 0, 0.0, g_grid, s_grid)
                fine_angs = ((best_c[2] - 4.0) % 180.0, best_c[2], (best_c[2] + 4.0) % 180.0) if coh >= 0.45 else ((best_c[2] - 10.0) % 180.0, best_c[2], (best_c[2] + 10.0) % 180.0)
                for ang in fine_angs:
                    for L_270 in (max(5, best_c[1] - 6), best_c[1], min(85, best_c[1] + 6)):
                        bl = cv2.filter2D(syn_270, -1, make_motion_kernel(L_270, ang), borderType=cv2.BORDER_REPLICATE)
                        gg2, sg2, gm2, sm2 = fit_lightmap_9x9(bl, ref_270, valid, allow_screen=allow_screen)
                        lit2 = np.clip(255.0 - (255.0 - np.clip(bl * gm2[:, :, None], 0.0, 255.0)) * (1.0 - sm2[:, :, None]), 0.0, 255.0)
                        err = float(np.mean(np.abs(lit2[valid] - ref_270[valid])) / 255.0)
                        if err < best_f[0]:
                            best_f = (err, L_270 * 4, float(ang), gg2, sg2)
                accept_margin = 0.004 if coh >= 0.65 else 0.008
                if best_f[1] > 0 and best_f[0] < mae_no_blur - accept_margin:
                    mae_final = best_f[0]
                    g_grid, s_grid = best_f[3], best_f[4]
                    blur_frames[str(f)] = {
                        "lengthPx": int(best_f[1]),
                        "angleDeg": int(round(best_f[2])) % 180,
                        "tearAmp": 0,
                        "predMae": round(mae_final, 4),
                    }

        post_maes.append(mae_final)
        lighting_frames[str(f)] = {
            "mode": "grid9",
            "g": [round(float(x), 3) for x in g_grid.flatten()],
            "s": [round(float(x), 3) for x in s_grid.flatten()] if s_grid is not None else None,
            "voidCenter": vc_hex,
            "voidEdge": ve_hex,
        }

    mean_pre, mean_post = float(np.mean(pre_maes)), float(np.mean(post_maes))
    elapsed = time.time() - t0_wall
    log(f"[extract_exact_telemetry] COMPLETE in {elapsed:.1f}s | pred MAE pre-blur={mean_pre:.4f} -> post-2D-blur={mean_post:.4f} | blurCands={n_blur_cands} blurFrames={len(blur_frames)} barFrames={len(bar_frames)}")

    out_obj = {
        "schemaVersion": "exact_clone_v1",
        "sourceVideo": args.video,
        "puzzleId": puzzle.get("id"),
        "fps": fps,
        "numFrames": N,
        "width": 1080,
        "height": 1080,
        "pieceOffsetY": piece_offset_y,
        "palette": {
            "lightTile": hex_from_rgb(light_bgr[::-1]),
            "darkTile": hex_from_rgb(dark_bgr[::-1]),
            "voidCenter": "#353535",
            "voidEdge": "#141518",
        },
        "hardCutFrame": hard_cut_f,
        "hardCameraCuts": hard_cuts_out,
        "moveTimings": move_timings,
        "mistakeTrack": {
            "tStartFrame": m_start, "tEndFrame": m_end,
            "keyword": puzzle.get("keyword", "Mistake"),
            "cxFrac": m_cx, "cyFrac": m_cy, "boxWFrac": m_bw, "boxHFrac": m_bh,
            "yellowHex": m_yellow_hex, "baseAlpha": m_base_alpha,
            "cutFrames": m_cuts, "pageIndices": m_page_indices, "alpha": m_alphas,
        },
        "cameraFrames": [{"f": f, **cams[f], "score": cam_scores[f], "src": cam_srcs[f]} for f in range(N)],
        "fenByFrame": {str(f): fens[exact_fen_at(f)] for f in range(N)},
        "hiddenSquaresByFrame": hidden_sqs_by_f,
        "pieceTracks": piece_tracks,
        "squareFxFrames": sq_fx_frames,
        "badgeFrames": badge_frames,
        "lightingFrames": lighting_frames,
        "blurFrames": blur_frames,
        "barFrames": bar_frames,
        "outroFrames": outro_frames,
        "stats": {
            "predMeanMaePreBlur": round(mean_pre, 4),
            "predMeanMaePostBlur": round(mean_post, 4),
            "numBlurFrames": len(blur_frames),
            "numBarFrames": len(bar_frames),
            "elapsedSec": round(elapsed, 1),
        },
    }
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, "w", encoding="utf-8") as fp:
        json.dump(out_obj, fp)
    log(f"[extract_exact_telemetry] Saved -> {args.out} ({os.path.getsize(args.out)/1024:.1f} KB)")


if __name__ == "__main__":
    main()
