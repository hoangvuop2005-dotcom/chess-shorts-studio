---
name: video-sfx-designer
description: Analyze a supplied video, timestamped frames, or storyboard and choose sound effects that make its visual motion, cuts, UI interactions, and reveals read clearly. Return a timecoded cue sheet and generator-ready SFX prompts; generate isolated audio only when requested and supported.
---

# Video SFX Designer

Make the viewer hear what moved, changed, or landed. Design for the supplied cut, not for a preset style, reference soundtrack, or a fixed effects count.

## Establish the source and mode

- Prefer the actual video. Record its duration and timeline origin; identify whether you observed video and heard its mix, saw only frames, or used a timed storyboard. Inspect the original audio when accessible, noting dialogue, music, and useful source effects before placing anything.
- If the link is inaccessible, request an upload or timestamped frames. If frames are sparse, use estimated ranges. If timing is unavailable, give an untimed conditional plan rather than fabricating timecodes. A reference describes a direction, not what happens in the user's footage.
- Default to an editable cue sheet and one self-contained English generation prompt per distinct cue. Keep explanation in the user's language. If the user asks for audio and an authorized generator is available, use it; otherwise deliver prompts and explicitly say no audio was rendered. Do not submit private source video to a third-party generator without authorization.

## Read the edit

1. Watch once for the story, motion rhythm, and moments that need emphasis. Scrub important moments on a second pass. Record the visible event, movement direction, speed/size, and the contact, stop or reveal frame. Call out which timing is approximate.
2. Rank cues as hero, support, or optional. Group repeated movement into a family; don't accent every cut. Use contrast: leave space before a key impact and preserve intentional silence. Leave dialogue and existing strong effects room.
3. Match the effect's envelope to the action. Start a travel sound before the landing, peak on contact, and end the tail before the next moment if it would mask it. Use a short dry tick for a small snap, a soft rising texture for gradual assembly, a directional sweep for fast translation, and a bigger transient only for an important reveal. These are candidates, not defaults; choose by material, scale, speed, and mood. Maintain the same palette across related cues.
4. Give prompts that a sound generator can use without seeing the video: specify sound source/texture, envelope, target duration and peak offset inside the asset, and exclusions such as no voice or music. Avoid requesting an exact copy of a branded sound or commercial soundtrack.

## Deliver

Start with a one-line sound direction and what you actually inspected. For each selected cue give:
`ID | time or window | sync anchor | visual beat | suggested SFX and priority | target duration | generator prompt`.
Default to time relative to clip start. Use `MM:SS.mmm` only with measured timing; otherwise label timecodes approximate. Give seconds or frames as needed and name the frame rate if known. A cue's placement on the video and its generated asset duration are separate fields. If an asset peaks 140 ms into the file and the target anchor is 2.400 s, start the asset at 2.260 s. For a cue near the clip boundaries, trim, shorten, or omit the asset rather than delivering negative start times or an unexplained tail beyond the clip.

If producing audio, name files by cue ID and use isolated WAV assets if supported. Preview them against the cut where possible; check sync, overlap, speech intelligibility, clipping, and actual duration. Distinguish generated stems from a mixed preview, and distinguish unverified sync from verified sync. Preserve the source and keep dialogue and music unchanged unless asked. If only prompts were delivered, do not imply audio was generated.

For a machine-readable handoff, return JSON with `schema_version: 1`, `source_mode` (`video_audio`, `video_only`, `timed_frames`, or `untimed_storyboard`), `clip_duration_ms` (positive integer or null), and `cues`. Each cue uses `id`, `priority`, `precision`, `visual`, `effect`, `prompt`, `placement_ms`, `anchor_ms`, `duration_ms`, and `peak_offset_ms`. Use integer milliseconds; for unknown timing use `precision: "unknown"` and null for placement and anchor. See [cue sheet specification](https://github.com/AnkitPandit120/video-sfx-designer/blob/main/docs/cue-sheet-format.md).

For a worked cue sheet and ready-to-copy example prompts, see [the original motion example](references/motion-demo.md).
