#!/usr/bin/env python3
"""
studio/kinetic_puzzle/clone_pipeline/audit_retarget.py

Strict automated frame-by-frame continuity & quality gate for `--mode retarget`:
  1. Camera smoothness (max |dZoom|, |dTilt|, panPx/frame)
  2. Piece motion physics (0 stuck dups, true ease-in, soft settle, 0 overlaps)
  3. Pacing & beat sync (max idle gap <= 1.45s, landings within <= 75ms of beat/kick/onset)
  4. MP4 pixel health (when --mp4 supplied: decode EVERY frame checking zero whiteout/black flashes)

Exits non-zero if ANY check fails.
"""
import argparse
import json
import math
import subprocess
import sys

import numpy as np

FILES = "abcdefgh"


def sq_xy(sq: str, flipped: bool = False):
    f = FILES.index(sq[0])
    r = int(sq[1]) - 1
    return ((7 - f) if flipped else f) + 0.5, (r if flipped else (7 - r)) + 0.5


def parse_fen_pos(fen: str, flipped: bool = False):
    out = {}
    rows = fen.split(" ")[0].split("/")
    for ry, row in enumerate(rows):
        fi = 0
        for ch in row:
            if ch.isdigit():
                fi += int(ch)
            else:
                code = ("w" if ch.isupper() else "b") + ch.upper()
                f_idx = (7 - fi) if flipped else fi
                r_idx = ry if flipped else (7 - ry)
                sq = FILES[f_idx] + str(r_idx + 1)
                out[sq] = (code, fi + 0.5, ry + 0.5)
                fi += 1
    return out


def compute_music_anchors(audio_meta: dict, script: dict, fps: float):
    """Build union of real kick peaks + beat/onset anchors in frame units."""
    anchors = set()
    if audio_meta and audio_meta.get("kick_frames"):
        for k in audio_meta["kick_frames"]:
            anchors.add(float(k))
    # Also compute librosa beats & strong onsets from raw master track (no SFX contamination)
    if audio_meta and audio_meta.get("master_audio") and audio_meta.get("start_sec") is not None:
        try:
            import librosa
            y, sr = librosa.load(audio_meta["master_audio"], sr=48000, mono=True)
            st = float(audio_meta["start_sec"])
            dur = float(script["meta"]["duration"])
            clip = y[int(round(st * sr)):int(round((st + dur) * sr))]
            hop = 512
            oenv = librosa.onset.onset_strength(y=clip, sr=sr, hop_length=hop)
            _, beats = librosa.beat.beat_track(onset_envelope=oenv, sr=sr, hop_length=hop)
            for bt in librosa.frames_to_time(beats, sr=sr, hop_length=hop):
                anchors.add(float(bt * fps))
            onsets = librosa.onset.onset_detect(onset_envelope=oenv, sr=sr, hop_length=hop, backtrack=False, delta=0.15)
            for ot in librosa.frames_to_time(onsets, sr=sr, hop_length=hop):
                anchors.add(float(ot * fps))
        except Exception as exc:
            print(f"[audit_retarget] WARN: librosa beat extraction skipped ({exc})")
    return sorted(anchors)


def audit_camera(cams, fps, pump_windows=None, blur_frames=None):
    errors = []
    pump_windows = pump_windows or []
    blur_frames = blur_frames or {}
    norm_max_dz = 0.0
    norm_max_dt = 0.0
    norm_max_pan = 0.0
    pump_max_dz = 0.0
    pump_max_dt = 0.0
    pump_max_pan = 0.0
    worst = {}

    def find_win(f):
        for w in pump_windows:
            if int(w["fStart"]) <= f <= int(w["fEnd"]):
                return w
        return None

    win_stats = {
        w.get("label", f"{w['fStart']}-{w['fEnd']}"): {"w": w, "max_dz": 0.0, "max_dt": 0.0, "blur_cnt": 0}
        for w in pump_windows
    }

    for f in range(1, len(cams)):
        c0, c1 = cams[f - 1], cams[f]
        dz = abs(c1["zoom"] - c0["zoom"])
        dt = abs(c1["tiltDeg"] - c0["tiltDeg"])
        pan_px = math.hypot(c1["fx"] - c0["fx"], c1["fy"] - c0["fy"]) * 135.0 * c1["zoom"]
        w = find_win(f)
        if w is None:
            if dz > norm_max_dz:
                norm_max_dz = dz
                worst["dz"] = f
            if dt > norm_max_dt:
                norm_max_dt = dt
                worst["dt"] = f
            if pan_px > norm_max_pan:
                norm_max_pan = pan_px
                worst["pan"] = f
            if dz > 0.08:
                errors.append(f"CAMERA NORMAL dZoom={dz:.3f} > 0.08 @ f{f} ({f/fps:.2f}s)")
            if dt > 1.8:
                errors.append(f"CAMERA NORMAL dTilt={dt:.2f}deg > 1.8 @ f{f} ({f/fps:.2f}s)")
            if pan_px > 32.0:
                errors.append(f"CAMERA NORMAL panPx={pan_px:.1f} > 32.0 @ f{f} ({f/fps:.2f}s)")
        else:
            lbl = w.get("label", f"{w['fStart']}-{w['fEnd']}")
            ws = win_stats[lbl]
            ws["max_dz"] = max(ws["max_dz"], dz)
            ws["max_dt"] = max(ws["max_dt"], dt)
            pump_max_dz = max(pump_max_dz, dz)
            pump_max_dt = max(pump_max_dt, dt)
            pump_max_pan = max(pump_max_pan, pan_px)
            if dz > 0.55:
                errors.append(f"CAMERA PUMP({lbl}) dZoom={dz:.3f} > 0.55 @ f{f}")
            if dt > 14.0:
                errors.append(f"CAMERA PUMP({lbl}) dTilt={dt:.2f}deg > 14.0 @ f{f}")
            if pan_px > 135.0:
                errors.append(f"CAMERA PUMP({lbl}) panPx={pan_px:.1f} > 135.0 @ f{f}")

    for lbl, ws in win_stats.items():
        w = ws["w"]
        for f in range(int(w["fStart"]), int(w["fEnd"]) + 1):
            if blur_frames.get(str(f), {}).get("lengthPx", 0) >= 15:
                ws["blur_cnt"] += 1
        min_dz = float(w.get("minDz", 0.18))
        min_dt = float(w.get("minDt", 3.0))
        if ws["max_dz"] < min_dz:
            errors.append(f"PUMP ENERGY FAIL ({lbl}): max|dZoom|={ws['max_dz']:.3f} < {min_dz:.2f}")
        if ws["max_dt"] < min_dt:
            errors.append(f"PUMP ENERGY FAIL ({lbl}): max|dTilt|={ws['max_dt']:.2f} < {min_dt:.1f}")
        if lbl == "brilliant_pump" and ws["blur_cnt"] < 12:
            errors.append(f"PUMP BLUR FAIL ({lbl}): activeBlurFrames={ws['blur_cnt']} < 12")
        print(
            f"[PUMP:{lbl}] f{w['fStart']}..f{w['fEnd']} max|dZoom|={ws['max_dz']:.3f} "
            f"max|dTilt|={ws['max_dt']:.2f}deg blurFrames>=15px={ws['blur_cnt']}"
        )

    print(
        f"[CAMERA NORMAL] frames={len(cams)} max|dZoom|={norm_max_dz:.4f}(@f{worst.get('dz',0)}) "
        f"max|dTilt|={norm_max_dt:.2f}deg(@f{worst.get('dt',0)}) maxPan={norm_max_pan:.1f}px/f(@f{worst.get('pan',0)})"
    )
    if pump_windows:
        print(
            f"[CAMERA PUMP] max|dZoom|={pump_max_dz:.4f} max|dTilt|={pump_max_dt:.2f}deg maxPan={pump_max_pan:.1f}px/f"
        )
    return errors


def audit_pieces(script, fps):
    errors = []
    ec = script["exactClone"]
    flipped = bool(script["meta"].get("flipped", False))
    tracks = ec.get("pieceTracks", {})
    hides = ec.get("hiddenSquaresByFrame", {})
    fens = ec.get("fenByFrame", {})

    for ev in script.get("events", []):
        if ev["type"] not in ("move", "miss"):
            continue
        fS = int(round(ev["t"] * fps))
        fDur = max(1, int(round(ev.get("tMoveDur", 0.0) * fps)))
        fE = fS + fDur
        code = ("w" if ev["color"] == "w" else "b") + ev["piece"].upper()
        ex1, ey1 = sq_xy(ev["to"], flipped)

        pts = []
        dups = 0
        prev = None
        for f in range(fS, fE):
            arr = [p for p in tracks.get(str(f), []) if p["code"] == code]
            if not arr:
                errors.append(f"PIECE MISSING {ev.get('san')} {code} @ f{f}")
                continue
            tr = arr[0]
            if prev is not None:
                d = math.hypot(tr["x"] - prev["x"], tr["y"] - prev["y"])
                if d < 1e-4:
                    dups += 1
                pts.append(d)
            prev = tr
        if dups > 0:
            errors.append(f"PIECE STUCK/DUP {ev.get('san')} f{fS}..{fE-1}: dups={dups}")
        if not pts or prev is None:
            continue
        max_v = max(pts)
        first_v = pts[0]
        last_v = pts[-1]
        end_err = math.hypot(prev["x"] - ex1, prev["y"] - ey1)
        is_mate_slam = bool(ev.get("isCheckmate"))
        print(
            f"[PIECE] {ev.get('san','?'):5s} f{fS:03d}..f{fE-1:03d} ({fDur:2d}f) "
            f"v0={first_v:.3f} vmax={max_v:.3f} vEnd={last_v:.3f} endErr={end_err:.4f}t dups={dups}"
            f"{' (mate_slam)' if is_mate_slam else ''}"
        )
        if first_v >= max_v * 0.65:
            errors.append(f"PIECE EASE-IN FAIL {ev.get('san')}: v0={first_v:.3f} >= 0.65*vmax({max_v:.3f})")
        if not is_mate_slam and last_v >= max_v * 0.55:
            errors.append(f"PIECE SETTLE FAIL {ev.get('san')}: vEnd={last_v:.3f} >= 0.55*vmax({max_v:.3f})")
        if end_err > 0.025 and not is_mate_slam:
            errors.append(f"PIECE END ERR {ev.get('san')}: {end_err:.4f} > 0.025t")

    # Overlap check (exclude subtle capture shrink tracks where piece matches captured code underneath)
    overlaps = 0
    for fk, trs in tracks.items():
        if fk not in fens:
            continue
        pm = parse_fen_pos(fens[fk], flipped)
        hs = set(hides.get(fk, []))
        for tr in trs:
            if tr.get("alpha", 1.0) < 0.99:
                continue
            for sq, (code, x, y) in pm.items():
                if sq not in hs and code == tr["code"] and math.hypot(x - tr["x"], y - tr["y"]) < 0.30:
                    errors.append(f"OVERLAP f{fk}: FEN {code}@{sq} unhidden while track@{tr['x']:.2f},{tr['y']:.2f}")
                    overlaps += 1
                    if overlaps >= 8:
                        break
    return errors


def audit_pacing_and_beats(script, audio_meta, fps):
    errors = []
    anchors = compute_music_anchors(audio_meta, script, fps)
    outro_t = float((script.get("hardCutEnd") or {}).get("tCut", script["meta"]["duration"]))
    # Active interval timeline for idle-gap check
    active_pts = [0.0, outro_t]
    for ev in script.get("events", []):
        et = ev["type"]
        if et in ("move", "miss"):
            t0 = float(ev["t"])
            t1 = t0 + float(ev.get("tMoveDur", 0.0))
            active_pts.extend([t0, t1])
            if et == "move" or et == "miss":
                # Check landing beat sync
                if anchors:
                    land_f = t1 * fps
                    nearest = min(anchors, key=lambda a: abs(a - land_f))
                    err_ms = (land_f - nearest) * (1000.0 / fps)
                    print(f"[BEAT] {ev.get('san','?'):5s} land@f{land_f:5.1f} nearest={nearest:5.1f} err={err_ms:+6.1f}ms")
                    if abs(err_ms) > 75.0:
                        errors.append(f"BEAT SYNC FAIL {ev.get('san')}: {err_ms:+.1f}ms > 75ms")
        elif et == "brilliantDrop":
            t0 = float(ev["t"])
            active_pts.append(t0)
            for pb in ev.get("pulseBeats", []):
                active_pts.append(float(pb))
            if anchors:
                land_f = t0 * fps
                nearest = min(anchors, key=lambda a: abs(a - land_f))
                err_ms = (land_f - nearest) * (1000.0 / fps)
                print(f"[BEAT] {ev.get('san','?'):5s} DROP@f{land_f:5.1f} nearest={nearest:5.1f} err={err_ms:+6.1f}ms")
                if abs(err_ms) > 75.0:
                    errors.append(f"BEAT SYNC FAIL DROP {ev.get('san')}: {err_ms:+.1f}ms > 75ms")
        elif et in ("rewind", "giantWindup", "mistakeMontage", "kingTopple"):
            t0 = float(ev.get("tStart", ev.get("t", 0.0)))
            t1 = float(ev.get("tEnd", t0))
            active_pts.extend([t0, t1])
            # Sample intermediate points inside long continuous choreography spans
            if et in ("mistakeMontage", "giantWindup", "rewind"):
                t = t0
                while t < t1:
                    active_pts.append(t)
                    t += 0.6

    # Also add charge/cage VFX spans as active choreography beats
    fx = script["exactClone"].get("fxPack") or {}
    for ch in fx.get("charges", []):
        t = ch["fStart"] / fps
        while t <= ch["fEnd"] / fps:
            active_pts.append(t)
            t += 0.5
    for cg in fx.get("cageSquares", []):
        active_pts.append(cg["fStart"] / fps)
        active_pts.append(cg["fEnd"] / fps)

    active_pts = sorted(set(round(t, 4) for t in active_pts if 0.0 <= t <= outro_t))
    max_gap = 0.0
    gap_pair = (0.0, 0.0)
    for i in range(1, len(active_pts)):
        g = active_pts[i] - active_pts[i - 1]
        if g > max_gap:
            max_gap = g
            gap_pair = (active_pts[i - 1], active_pts[i])
    print(f"[PACING] outro={outro_t:.2f}s maxIdleGap={max_gap:.2f}s ({gap_pair[0]:.2f}s..{gap_pair[1]:.2f}s)")
    if max_gap > 1.45:
        errors.append(f"PACING FAIL maxIdleGap={max_gap:.2f}s > 1.45s ({gap_pair[0]:.2f}s..{gap_pair[1]:.2f}s)")
    return errors


def audit_mp4_luma(mp4_path, script, fps):
    errors = []
    outro_f = int(round(float((script.get("hardCutEnd") or {}).get("tCut", 999)) * fps))
    w, h = 180, 320
    cmd = [
        "ffmpeg", "-v", "error", "-i", mp4_path,
        "-vf", f"scale={w}:{h},format=gray", "-f", "rawvideo", "-"
    ]
    raw = subprocess.check_output(cmd)
    frame_sz = w * h
    n_f = len(raw) // frame_sz
    arr = np.frombuffer(raw[:n_f * frame_sz], dtype=np.uint8).reshape(n_f, frame_sz)
    means = arr.mean(axis=1)
    max_luma = float(means.max())
    max_f = int(means.argmax())
    pre_outro = means[:min(outro_f, n_f)]
    min_pre_luma = float(pre_outro.min()) if len(pre_outro) else 0.0
    min_pre_f = int(pre_outro.argmin()) if len(pre_outro) else 0
    print(f"[MP4 LUMA] decoded={n_f}f maxMean={max_luma:.1f}(@f{max_f}) minPreOutro={min_pre_luma:.1f}(@f{min_pre_f}, outro@f{outro_f})")
    if max_luma > 215.0:
        errors.append(f"MP4 WHITEOUT FAIL maxMeanLuma={max_luma:.1f} > 215.0 @ f{max_f}")
    if min_pre_luma < 18.0:
        errors.append(f"MP4 BLACK FLASH FAIL minPreOutroLuma={min_pre_luma:.1f} < 18.0 @ f{min_pre_f}")
    return errors


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--script", required=True)
    ap.add_argument("--audio-meta", default=None)
    ap.add_argument("--mp4", default=None)
    args = ap.parse_args()

    script = json.load(open(args.script, encoding="utf-8"))
    audio_meta = json.load(open(args.audio_meta, encoding="utf-8")) if args.audio_meta else None
    fps = float(script["meta"].get("fps", 30))

    errs = []
    pump_windows = ((script["exactClone"].get("fxPack") or {}).get("beatPumpWindows") or [])
    blur_frames = script["exactClone"].get("blurFrames") or {}
    errs.extend(audit_camera(script["cameraFrames"], fps, pump_windows, blur_frames))
    errs.extend(audit_pieces(script, fps))
    errs.extend(audit_pacing_and_beats(script, audio_meta, fps))
    if args.mp4:
        errs.extend(audit_mp4_luma(args.mp4, script, fps))

    if errs:
        print(f"\n[audit_retarget] FAILED ({len(errs)} error(s)):")
        for e in errs[:40]:
            print("  -", e)
        sys.exit(1)
    print("\n[audit_retarget] ALL CHECKS PASSED (0 errors).")


if __name__ == "__main__":
    main()
