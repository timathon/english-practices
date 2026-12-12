#!/usr/bin/env node
/**
 * 4-cut.cjs
 * Cut full_audio into individual sentence clips using timestamps.json and ffmpeg.
 *
 * Usage:
 *   node scripts/audio-pipeline/4-cut.cjs <work_dir>
 */

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const workDir = process.argv[2];
if (!workDir) {
  console.error('Usage: node scripts/audio-pipeline/4-cut.cjs <work_dir>');
  process.exit(1);
}

const tsPath = path.join(workDir, 'timestamps.json');
const audioPath = ['full_audio.mp3', 'full_audio.wav', 'full_audio.m4a']
  .map((f) => path.join(workDir, f))
  .find((p) => fs.existsSync(p));

if (!fs.existsSync(tsPath) || !audioPath) {
  console.error(`Missing timestamps.json or full_audio.* in ${workDir}`);
  process.exit(1);
}

const clipsDir = path.join(workDir, 'clips');
fs.mkdirSync(clipsDir, { recursive: true });

const items = JSON.parse(fs.readFileSync(tsPath, 'utf8'));
for (const item of items) {
  const outFile = path.join(clipsDir, `${item.hash}.mp3`);
  execFileSync('ffmpeg', [
    '-y',
    '-i', audioPath,
    '-ss', String(item.start),
    '-to', String(item.end),
    '-c:a', 'libmp3lame',
    '-q:a', '2',
    outFile,
  ], { stdio: 'ignore' });
  if (item.sectionDir) {
    const secClipsDir = path.join(item.sectionDir, 'clips');
    fs.mkdirSync(secClipsDir, { recursive: true });
    fs.copyFileSync(outFile, path.join(secClipsDir, `${item.hash}.mp3`));
  }
  console.log(`Cut ${item.id} (${item.start}s -> ${item.end}s) -> ${outFile}`);
}

console.log(`Done! ${items.length} clips saved in ${clipsDir}`);
