#!/usr/bin/env python3
"""
tts_voiceover.py — Stage 1 of V2 Long-Form Documentary Pipeline.

Generates per-beat neural TTS audio via edge-tts with exact WordBoundary
word-level timestamps (SHA-256 cached with `wb2|` prefix), measures exact
durations with ffprobe, and writes:
  - <episode_dir>/audio/vo/<beat_id>.mp3
  - <episode_dir>/audio/vo/<beat_id>.words.json
  - <episode_dir>/audio/vo_durations.json (includes absolute-timed `words[]`)
  - <episode_dir>/subs/captions.srt
  - <episode_dir>/subs/captions.ass
"""
import asyncio
import hashlib
import json
import os
import subprocess
import sys
import edge_tts


def ffprobe_duration(path: str) -> float:
    res = subprocess.run(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path],
        capture_output=True, text=True, check=True,
    )
    return float(res.stdout.strip() or 0.0)


def fmt_srt_time(sec: float) -> str:
    ms = max(0, int(round(sec * 1000)))
    h, ms = divmod(ms, 3600_000)
    m, ms = divmod(ms, 60_000)
    s, ms = divmod(ms, 1000)
    return f"{h:02d}:{m:02d}:{s:02d},{ms:03d}"


def fmt_ass_time(sec: float) -> str:
    cs = max(0, int(round(sec * 100)))
    h, cs = divmod(cs, 360_000)
    m, cs = divmod(cs, 6_000)
    s, cs = divmod(cs, 100)
    return f"{h:d}:{m:02d}:{s:02d}.{cs:02d}"


def split_caption_chunks(text: str, max_chars: int = 64) -> list[str]:
    words = text.split()
    chunks = []
    cur = []
    cur_len = 0
    for w in words:
        add = len(w) + (1 if cur else 0)
        if cur and cur_len + add > max_chars:
            chunks.append(" ".join(cur))
            cur = [w]
            cur_len = len(w)
        else:
            cur.append(w)
            cur_len += add
        if w.endswith((".", "?", "!", ";", ":")) and cur_len >= 22:
            chunks.append(" ".join(cur))
            cur = []
            cur_len = 0
    if cur:
        chunks.append(" ".join(cur))
    return chunks or [text]


async def synth_beat(text: str, voice: str, rate: str, pitch: str, out_mp3: str) -> list[dict]:
    attempts = [
        (voice, rate, pitch),
        (voice, rate, "+0Hz"),
        (voice, "+0%", "+0Hz"),
        (voice, "+0%", "+0Hz"),
    ]
    last_err = None
    tmp_mp3 = out_mp3 + ".tmp"
    for i, (v, r, p) in enumerate(attempts):
        try:
            words: list[dict] = []
            comm = edge_tts.Communicate(
                text=text, voice=v, rate=r, pitch=p, boundary="WordBoundary"
            )
            with open(tmp_mp3, "wb") as f:
                async for chunk in comm.stream():
                    ctype = chunk.get("type")
                    if ctype == "audio":
                        f.write(chunk["data"])
                    elif ctype == "WordBoundary":
                        words.append({
                            "offsetSec": round(chunk["offset"] / 1e7, 4),
                            "durSec": round(chunk["duration"] / 1e7, 4),
                            "text": chunk["text"],
                        })
            if os.path.exists(tmp_mp3) and os.path.getsize(tmp_mp3) > 500:
                os.replace(tmp_mp3, out_mp3)
                return words
            raise RuntimeError("Empty audio received from edge-tts")
        except Exception as e:
            last_err = e
            if os.path.exists(tmp_mp3):
                try:
                    os.remove(tmp_mp3)
                except OSError:
                    pass
            wait_s = 1.5 * (i + 1)
            print(f"[tts] Retry {i + 1}/{len(attempts)} in {wait_s:.1f}s ({type(e).__name__})")
            await asyncio.sleep(wait_s)
    raise last_err


async def main() -> None:
    if len(sys.argv) < 2:
        print("Usage: python3 longform/tools/tts_voiceover.py <script.json>", file=sys.stderr)
        sys.exit(1)

    script_path = os.path.abspath(sys.argv[1])
    ep_dir = os.path.dirname(script_path)
    with open(script_path, "r", encoding="utf-8") as f:
        script = json.load(f)

    meta = script.get("meta", {})
    voice = meta.get("voice", "vi-VN-NamMinhNeural")
    rate = meta.get("voiceRate", "-4%")
    pitch = meta.get("voicePitch", "-2Hz")
    default_gap = float(meta.get("defaultGapSec", 0.35))
    chapter_gap = float(meta.get("chapterGapSec", 1.1))
    lead_in = float(meta.get("leadInSec", 0.35))

    vo_dir = os.path.join(ep_dir, "audio", "vo")
    subs_dir = os.path.join(ep_dir, "subs")
    os.makedirs(vo_dir, exist_ok=True)
    os.makedirs(subs_dir, exist_ok=True)

    cache_path = os.path.join(vo_dir, "_cache.json")
    cache = {}
    if os.path.exists(cache_path):
        try:
            with open(cache_path, "r", encoding="utf-8") as f:
                cache = json.load(f)
        except Exception:
            cache = {}

    beats_out = []
    srt_lines = []
    ass_events = []
    srt_idx = 1
    cursor = lead_in

    for beat in script.get("beats", []):
        bid = beat["id"]
        text = (beat.get("narration") or "").strip()
        is_chapter = beat.get("scene", {}).get("type") == "chapter_title"
        gap_before = float(beat.get("gapBeforeSec", 0.0))
        gap_after = float(beat.get("gapAfterSec", chapter_gap if is_chapter else default_gap))
        cursor += gap_before

        mp3_path = os.path.join(vo_dir, f"{bid}.mp3")
        words_path = os.path.join(vo_dir, f"{bid}.words.json")
        dur = 0.0
        rel_words: list[dict] = []

        if text:
            sig = hashlib.sha256(f"wb2|{voice}|{rate}|{pitch}|{text}".encode("utf-8")).hexdigest()[:16]
            need_synth = (
                cache.get(bid) != sig
                or not os.path.exists(mp3_path)
                or os.path.getsize(mp3_path) < 500
                or not os.path.exists(words_path)
            )
            if need_synth:
                print(f"[tts] Synthesizing {bid} ({len(text)} chars, WordBoundary) -> {voice}")
                rel_words = await synth_beat(text, voice, rate, pitch, mp3_path)
                with open(words_path, "w", encoding="utf-8") as wf:
                    json.dump(rel_words, wf, indent=2, ensure_ascii=False)
                cache[bid] = sig
                with open(cache_path, "w", encoding="utf-8") as cf:
                    json.dump(cache, cf, indent=2)
                await asyncio.sleep(0.35)
            else:
                print(f"[tts] Cached {bid} (with WordBoundary)")
                with open(words_path, "r", encoding="utf-8") as wf:
                    rel_words = json.load(wf)
            dur = round(ffprobe_duration(mp3_path), 4)
        else:
            dur = float(beat.get("minDurationSec", 3.0))
            mp3_path = None

        vo_start = round(cursor, 4)
        vo_end = round(vo_start + dur, 4)
        seg_dur = round(max(dur, float(beat.get("minDurationSec", 0.0))), 4)
        seg_end = round(vo_start + seg_dur + gap_after, 4)

        abs_words = [
            {
                "t": round(vo_start + float(w["offsetSec"]), 4),
                "dur": round(float(w["durSec"]), 4),
                "text": w["text"],
            }
            for w in rel_words
        ]

        beats_out.append({
            "id": bid,
            "mp3": os.path.relpath(mp3_path, ep_dir) if mp3_path else None,
            "voStart": vo_start,
            "voEnd": vo_end,
            "voDuration": dur,
            "tStart": round(vo_start - (gap_before if gap_before > 0 else 0.0), 4),
            "tEnd": seg_end,
            "gapAfter": gap_after,
            "text": text,
            "words": abs_words,
        })

        if text and dur > 0.2:
            chunks = split_caption_chunks(text, max_chars=66)
            total_chars = sum(len(c) for c in chunks) or 1
            ct = vo_start
            for i, ch in enumerate(chunks):
                frac = len(ch) / total_chars
                cd = dur * frac
                c_end = vo_end if i == len(chunks) - 1 else round(ct + cd, 4)
                srt_lines.append(f"{srt_idx}\n{fmt_srt_time(ct)} --> {fmt_srt_time(c_end)}\n{ch}\n")
                srt_idx += 1
                ass_txt = ch.replace("\n", "\\N")
                ass_events.append(f"Dialogue: 0,{fmt_ass_time(ct)},{fmt_ass_time(c_end)},DocSub,,0,0,0,,{ass_txt}")
                ct = c_end

        cursor = seg_end

    with open(cache_path, "w", encoding="utf-8") as f:
        json.dump(cache, f, indent=2)

    out_doc = {
        "voice": voice,
        "rate": rate,
        "pitch": pitch,
        "leadInSec": lead_in,
        "totalDurationSec": round(cursor + float(meta.get("tailOutSec", 1.2)), 4),
        "beats": beats_out,
    }
    dur_path = os.path.join(ep_dir, "audio", "vo_durations.json")
    with open(dur_path, "w", encoding="utf-8") as f:
        json.dump(out_doc, f, indent=2, ensure_ascii=False)

    srt_path = os.path.join(subs_dir, "captions.srt")
    with open(srt_path, "w", encoding="utf-8") as f:
        f.write("\n".join(srt_lines))

    ass_header = """[Script Info]
Title: Long-Form Documentary Subtitles
ScriptType: v4.00+
PlayResX: 1920
PlayResY: 1080
WrapStyle: 0

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: DocSub,Inter,38,&H00F2E8D5,&H0005B7F2,&H00101216,&HAA0D1117,-1,0,0,0,100,100,0.4,0,3,12,0,2,120,120,56,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    ass_path = os.path.join(subs_dir, "captions.ass")
    with open(ass_path, "w", encoding="utf-8") as f:
        f.write(ass_header + "\n".join(ass_events) + "\n")

    total_words = sum(len(b["words"]) for b in beats_out)
    print(f"[tts] Done! {len(beats_out)} beats | {total_words} WordBoundary tokens | Total={out_doc['totalDurationSec']:.2f}s")
    print(f"[tts] Durations -> {dur_path}")
    print(f"[tts] Captions  -> {srt_path} / {ass_path}")


if __name__ == "__main__":
    asyncio.run(main())
