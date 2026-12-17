#!/usr/bin/env node
/**
 * Unified 1-Command Pipeline Orchestrator (V1 / V2 / V3 2.5D Viral Edition)
 */
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { buildTimeline } from './build_timeline.mjs';
import { renderVideo } from './render.mjs';
import { verifyVideo } from './verify_qa.mjs';

const rootDir = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const specArg = process.argv[2] || 'specs/game7_v3_en.json';
const specPath = path.isAbsolute(specArg) ? specArg : path.resolve(rootDir, specArg);
const spec = JSON.parse(fs.readFileSync(specPath, 'utf8'));

const isV4 = spec.engineVersion === 'v4';
const isV3 = spec.engineVersion === 'v3';
const isV2 = !isV4 && !isV3 && spec.acts.some((a) => a.type === 'cold_open' || a.type === 'split_vs');
const templateFile = isV4 ? 'template_v4.html' : (isV3 ? 'template_v3.html' : (isV2 ? 'template_v2.html' : 'template.html'));
const audioScript = (isV4 || isV3) ? 'audio_synth_v3.py' : (isV2 ? 'audio_synth_v2.py' : 'audio_synth.py');

const outDir = path.join(rootDir, 'out');
fs.mkdirSync(outDir, { recursive: true });

const audioWav = spec.reuseAudio ? path.resolve(rootDir, spec.reuseAudio) : path.join(outDir, `${spec.id}_audio.wav`);
const finalMp4 = path.join(outDir, spec.outputName || `${spec.id}_final.mp4`);
const qaSheet = path.join(outDir, `${spec.id}_qa_sheet.png`);

console.log(`\n▶ Engine Mode: ${isV4 ? `V4 Multi-Combo (${spec.theme})` : (isV3 ? 'V3 2.5D Viral Edition' : (isV2 ? 'V2 Director FX Cut' : 'V1 Clone'))}`);
console.log(`▶ Stage 1/4: Validating PGN & injecting real Stockfish 16 evals (${spec.id})...`);
const tl = buildTimeline(specPath, rootDir);
console.log(`  ✓ ${tl.states.length - 1} legal half-moves, Acc: W ${tl.stockfish.whiteAccuracy}% / B ${tl.stockfish.blackAccuracy}%, ${tl.meta.totalFrames} frames.`);

if (spec.reuseAudio && fs.existsSync(audioWav)) {
  console.log(`\n▶ Stage 2/4: Reusing mastered orchestral audio -> ${audioWav}`);
} else {
  console.log(`\n▶ Stage 2/4: Mixing epic orchestral score + 2.5D chess SFX (-14 LUFS) via ${audioScript}...`);
  execFileSync('python3', [path.join(rootDir, 'src', audioScript), specPath, audioWav], { stdio: 'inherit' });
}

console.log(`\n▶ Stage 3/4: Rendering 1080x1920 @ ${spec.fps}fps via ${templateFile} -> FFmpeg (<16MB target)...`);
await renderVideo(specPath, audioWav, finalMp4, rootDir, templateFile);

console.log(`\n▶ Stage 4/4: Running automated Visual & Technical QA...`);
verifyVideo(finalMp4, qaSheet, spec.durationSec);

console.log(`\n✅ PIPELINE COMPLETE: ${finalMp4}\n   QA Sheet: ${qaSheet}`);
