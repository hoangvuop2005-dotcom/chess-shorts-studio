#!/usr/bin/env node
/**
 * Stage 4: Automated Visual & Technical QA Verifier
 * - Validates video dimensions (1080x1920), fps (30), duration, and stereo 48kHz audio track
 * - Extracts 12 representative keyframes across every Act + climax flash/countdown
 * - Stitches a crisp 4x3 QA contact sheet PNG for visual inspection (never ship blind!)
 */
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';

export function verifyVideo(mp4Path, contactSheetPath, expectedDur = 59) {
  const probeRaw = execFileSync('ffprobe', [
    '-v', 'error',
    '-show_streams', '-show_format',
    '-of', 'json',
    mp4Path,
  ], { encoding: 'utf8' });

  const info = JSON.parse(probeRaw);
  const vStream = info.streams.find((s) => s.codec_type === 'video');
  const aStream = info.streams.find((s) => s.codec_type === 'audio');
  const dur = parseFloat(info.format.duration);
  const sizeMB = (parseInt(info.format.size, 10) / (1024 * 1024)).toFixed(2);

  const checks = {
    playable: !!vStream,
    resolution1080x1920: vStream && vStream.width === 1080 && vStream.height === 1920,
    fps30: vStream && (vStream.r_frame_rate === '30/1' || vStream.avg_frame_rate === '30/1'),
    durationMatchesSpec: Math.abs(dur - expectedDur) <= 1.2,
    hasAudio48kStereo: aStream && aStream.sample_rate === '48000' && aStream.channels === 2,
  };

  console.log('=== QA PROBE REPORT ===');
  console.log(`File: ${mp4Path} (${sizeMB} MB)`);
  console.log(`Video: ${vStream.width}x${vStream.height} @ ${vStream.r_frame_rate}, codec=${vStream.codec_name}, dur=${dur.toFixed(2)}s`);
  console.log(`Audio: ${aStream ? `${aStream.codec_name} ${aStream.sample_rate}Hz ${aStream.channels}ch` : 'MISSING'}`);
  console.log('Checks:', checks);

  // Extract 12 representative frames proportionally across the video
  const ratios = [0.02, 0.055, 0.125, 0.26, 0.34, 0.45, 0.58, 0.64, 0.73, 0.76, 0.86, 0.945];
  const timestamps = ratios.map((r) => +(r * dur).toFixed(2));
  const tmpDir = path.dirname(contactSheetPath) + '/_qa_frames';
  fs.mkdirSync(tmpDir, { recursive: true });

  const framePaths = [];
  timestamps.forEach((ts, i) => {
    const fp = path.join(tmpDir, `f_${String(i).padStart(2, '0')}.png`);
    execFileSync('ffmpeg', [
      '-y', '-v', 'error',
      '-ss', String(ts),
      '-i', mp4Path,
      '-frames:v', '1',
      '-vf', 'scale=360:640',
      fp,
    ]);
    framePaths.push(fp);
  });

  // Tile 4x3 contact sheet with timestamp labels
  execFileSync('ffmpeg', [
    '-y', '-v', 'error',
    '-pattern_type', 'glob',
    '-i', `${tmpDir}/f_*.png`,
    '-filter_complex', 'tile=4x3:padding=8:margin=8:color=black',
    contactSheetPath,
  ]);

  fs.rmSync(tmpDir, { recursive: true, force: true });
  console.log(`QA contact sheet -> ${contactSheetPath}`);

  const allPass = Object.values(checks).every(Boolean);
  if (!allPass) {
    throw new Error('QA checks failed: ' + JSON.stringify(checks));
  }
  return { checks, dur, sizeMB };
}

if (process.argv[1] && process.argv[1].endsWith('verify_qa.mjs')) {
  const mp4 = process.argv[2];
  const sheet = process.argv[3];
  verifyVideo(mp4, sheet);
}
