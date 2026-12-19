#!/usr/bin/env node
/**
 * build_timeline.mjs — Stage 2 of CD Media - Why? Long-Form Documentary Pipeline.
 *
 * Reads script.json + audio/vo_durations.json and produces:
 *   - <episode_dir>/timeline.json (VO-driven deterministic 16:9 timeline)
 *   - <episode_dir>/chapters.txt  (YouTube chapters copy-paste ready)
 *   - <episode_dir>/metadata.md   (Title / description / chapters / CTA skeleton)
 */
import fs from 'node:fs';
import path from 'node:path';

function fmtChapTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

const scriptArg = process.argv[2];
if (!scriptArg) {
  console.error('Usage: node longform/tools/build_timeline.mjs <script.json>');
  process.exit(1);
}

const scriptPath = path.resolve(scriptArg);
const epDir = path.dirname(scriptPath);
const durPath = path.join(epDir, 'audio', 'vo_durations.json');
if (!fs.existsSync(durPath)) {
  console.error(`Missing ${durPath}. Run tts_voiceover.py first.`);
  process.exit(1);
}

const script = JSON.parse(fs.readFileSync(scriptPath, 'utf8'));
const voDoc = JSON.parse(fs.readFileSync(durPath, 'utf8'));
const voMap = new Map(voDoc.beats.map((b) => [b.id, b]));

const scenes = [];
const sfxEvents = [];
const chapters = [];
let activeChapter = null;

for (let i = 0; i < script.beats.length; i++) {
  const beat = script.beats[i];
  const vb = voMap.get(beat.id);
  if (!vb) throw new Error(`Missing VO timing for beat ${beat.id}`);

  const tStart = i === 0 ? 0.0 : vb.tStart;
  const tEnd = i === script.beats.length - 1 ? voDoc.totalDurationSec : vb.tEnd;
  const scType = beat.scene?.type || 'cold_open_card';

  if (beat.chapter) {
    activeChapter = beat.chapter;
    chapters.push({ t: tStart, title: beat.chapter });
  } else if (i === 0) {
    chapters.push({ t: 0, title: script.meta.openingChapter || (script.meta.lang === 'en' ? 'Opening' : 'Mở đầu') });
  }

  scenes.push({
    id: beat.id,
    act: beat.act || 'body',
    chapterLabel: activeChapter || '',
    tStart: Number(tStart.toFixed(4)),
    tEnd: Number(tEnd.toFixed(4)),
    voStart: vb.voStart,
    voEnd: vb.voEnd,
    voDuration: vb.voDuration,
    voMp3: vb.mp3,
    narration: beat.narration || '',
    scene: beat.scene || { type: scType },
  });

  if (beat.sfx) {
    sfxEvents.push({
      sfx: beat.sfx,
      t: Number(Math.max(0.02, tStart + 0.04).toFixed(4)),
      gain: beat.sfxGain ?? (scType === 'chapter_title' ? 0.34 : 0.24),
    });
  } else if (scType === 'chapter_title') {
    sfxEvents.push({ sfx: 'sub_hit', t: Number(tStart.toFixed(4)), gain: 0.36 });
    sfxEvents.push({ sfx: 'whoosh', t: Number(Math.max(0, tStart - 0.08).toFixed(4)), gain: 0.22 });
  } else if (i > 0 && ['animated_bar_chart', 'geo_map_pins', 'split_comparison'].includes(scType)) {
    sfxEvents.push({ sfx: 'paper_flip', t: Number(tStart.toFixed(4)), gain: 0.16 });
  }
}

const timeline = {
  meta: {
    ...script.meta,
    width: script.meta.width || 1920,
    height: script.meta.height || 1080,
    fps: script.meta.fps || 30,
    palette: script.meta.palette || 'cdmedia_editorial_dark',
    duration: voDoc.totalDurationSec,
    totalFrames: Math.ceil(voDoc.totalDurationSec * (script.meta.fps || 30)),
  },
  chapters,
  scenes,
  sfxEvents,
};

const tlPath = path.join(epDir, 'timeline.json');
fs.writeFileSync(tlPath, JSON.stringify(timeline, null, 2), 'utf8');

const chapTxt = chapters.map((c) => `${fmtChapTime(c.t)} ${c.title}`).join('\n') + '\n';
const chapPath = path.join(epDir, 'chapters.txt');
fs.writeFileSync(chapPath, chapTxt, 'utf8');

const isEn = script.meta.lang === 'en';
const metaMd = isEn
  ? `# ${script.meta.title}

## YouTube Description
${script.meta.description || script.meta.title}

## Chapters
\`\`\`
${chapTxt.trim()}
\`\`\`

## Hashtags
${(script.meta.hashtags || ['#chess', '#documentary', '#why', '#worldchesschampionship']).join(' ')}

## Pinned Comment
${script.meta.pinnedComment || 'What do you think? Share your perspective in the comments below.'}
`
  : `# ${script.meta.title}

## Mô tả (YouTube Description)
${script.meta.description || script.meta.title}

## Chapters
\`\`\`
${chapTxt.trim()}
\`\`\`

## Hashtags
${(script.meta.hashtags || ['#kienthuc', '#taisao', '#kinhte', '#diachinhtri', '#lichsu']).join(' ')}

## Bình luận ghim (Pinned Comment)
${script.meta.pinnedComment || 'Bạn nghĩ sao về vấn đề này? Hãy chia sẻ góc nhìn của bạn ở phần bình luận bên dưới.'}
`;
const metaPath = path.join(epDir, 'metadata.md');
fs.writeFileSync(metaPath, metaMd, 'utf8');

console.log(`[build_timeline] ${scenes.length} scenes | ${timeline.meta.duration.toFixed(2)}s (${timeline.meta.totalFrames} frames)`);
console.log(`[build_timeline] Written -> ${tlPath}`);
console.log(`[build_timeline] Chapters -> ${chapPath}`);
