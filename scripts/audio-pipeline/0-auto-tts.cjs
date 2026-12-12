#!/usr/bin/env node
/**
 * 0-auto-tts.cjs
 * Auto mode: runs Step 1 (extract) -> Step 2 (Gemini 2.5 TTS) -> Step 3 (ASR align) -> Step 4 (Editor server).
 *
 * Usage:
 *   node scripts/audio-pipeline/0-auto-tts.cjs <tn_json_path> <section_name> [port]
 */

const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { execFileSync, spawn } = require('child_process');

function promptYesNo(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(`${question} (Y/n): `, (ans) => {
      rl.close();
      resolve(!ans.trim() || /^y(es)?$/i.test(ans.trim()));
    });
  });
}

function parseSectionSelection(input, sections) {
  const trimmed = input.trim().toLowerCase();
  if (!trimmed || trimmed === 'all' || trimmed === 'a') {
    return sections.map((s) => s.section);
  }
  const indices = new Set();
  for (const part of trimmed.split(',')) {
    const m = part.trim().match(/^(\d+)-(\d+)$/);
    if (m) {
      const a = parseInt(m[1], 10);
      const b = parseInt(m[2], 10);
      for (let i = Math.min(a, b); i <= Math.max(a, b); i++) {
        if (i >= 1 && i <= sections.length) indices.add(i - 1);
      }
    } else {
      const idx = parseInt(part.trim(), 10) - 1;
      if (idx >= 0 && idx < sections.length) indices.add(idx);
    }
  }
  if (indices.size === 0) {
    console.error('Invalid selection.');
    process.exit(1);
  }
  return [...indices].sort((a, b) => a - b).map((i) => sections[i].section);
}

function estimateSectionTokens(section) {
  let chars = 0;
  function walk(node) {
    if (!node || typeof node !== 'object') return;
    const isSentence = node.id !== 'root' && (node.statement !== undefined || node.notes !== undefined || (Array.isArray(node.children) && node.children.length === 0));
    if (isSentence && node.text) chars += node.text.trim().length + 1;
    if (Array.isArray(node.children)) node.children.forEach(walk);
  }
  walk(section.tree);
  return Math.ceil(chars / 4);
}

function promptSections(sections) {
  return new Promise((resolve) => {
    console.log('Available sections:');
    let totalTokens = 0;
    sections.forEach((s, i) => {
      const tokens = estimateSectionTokens(s);
      totalTokens += tokens;
      console.log(`  ${i + 1}. ${s.section} (~${tokens} tokens)`);
    });
    console.log(`Total estimated: ~${totalTokens} tokens`);
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question('Select section(s) (e.g. 1, 1,3, 1-3, or all) [all]: ', (ans) => {
      rl.close();
      resolve(parseSectionSelection(ans, sections));
    });
  });
}

async function main() {
  const [, , tnPath, sectionArg, port = '4173'] = process.argv;
  if (!tnPath) {
    console.error('Usage: node scripts/audio-pipeline/0-auto-tts.cjs <tn_json_path> [section_name|all] [port]');
    process.exit(1);
  }

  const tnData = JSON.parse(fs.readFileSync(tnPath, 'utf8'));
  const sections = tnData.sections || (tnData.tree ? [{ section: tnData.section || 'default', tree: tnData.tree }] : []);
  if (sections.length === 0) {
    console.error('No sections found in file.');
    process.exit(1);
  }

  let selectedSections;
  if (sectionArg && sectionArg.toLowerCase() === 'all') {
    selectedSections = sections.map((s) => s.section);
  } else if (sectionArg) {
    selectedSections = [sectionArg];
  } else {
    selectedSections = await promptSections(sections);
  }

  const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const unitBase = path.basename(tnPath).replace(/-text-navigator.*\.json$/, '');

  let targetWorkDir;
  if (selectedSections.length === 1) {
    const sectionName = selectedSections[0];
    targetWorkDir = path.join('temp', 'audio', `${unitBase}-${slugify(sectionName)}`);
    console.log(`\n==============================\nProcessing: ${sectionName}\n==============================`);
    console.log('=== Step 1: Extract ===');
    execFileSync('node', ['scripts/audio-pipeline/1-extract.cjs', tnPath, sectionName, targetWorkDir], { stdio: 'inherit' });
  } else {
    const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
    targetWorkDir = path.join('temp', 'audio', `${unitBase}-batch-${stamp}`);
    fs.mkdirSync(targetWorkDir, { recursive: true });

    const combinedSentences = [];
    const textParts = [];

    console.log('=== Step 1: Extract All Selected Sections ===');
    for (const sectionName of selectedSections) {
      const secDir = path.join('temp', 'audio', `${unitBase}-${slugify(sectionName)}`);
      execFileSync('node', ['scripts/audio-pipeline/1-extract.cjs', tnPath, sectionName, secDir], { stdio: 'inherit' });
      const secSentences = JSON.parse(fs.readFileSync(path.join(secDir, 'sentences.json'), 'utf8'));
      secSentences.forEach((s) => combinedSentences.push({ ...s, sectionDir: secDir }));
      textParts.push(fs.readFileSync(path.join(secDir, 'full_text.txt'), 'utf8').trim());
    }

    fs.writeFileSync(path.join(targetWorkDir, 'sentences.json'), JSON.stringify(combinedSentences, null, 2));
    fs.writeFileSync(path.join(targetWorkDir, 'full_text.txt'), textParts.join('\n\n...\n\n') + '\n');
    console.log(`Created batch folder: ${targetWorkDir} (${combinedSentences.length} sentences)`);
  }

  const workDir = targetWorkDir;

console.log('=== Step 2: Gemini 2.5 TTS ===');
const mp3Path = path.join(workDir, 'full_audio.mp3');
const reuseAudio = fs.existsSync(mp3Path) && await promptYesNo(`Found existing ${mp3Path}. Reuse?`);
if (reuseAudio) {
  console.log(`Reusing ${mp3Path}`);
} else {
  const fullText = fs.readFileSync(path.join(workDir, 'full_text.txt'), 'utf8').trim();
  const apiKey = process.env.GOOGLE_API_KEY_FREE || process.env.GOOGLE_API_KEY;
  if (!apiKey) {
    console.error('Error: GOOGLE_API_KEY_FREE or GOOGLE_API_KEY must be set for auto TTS.');
    process.exit(1);
  }

  const rawPcmPath = path.join(workDir, 'full_audio.pcm');

  const pyScript = `
import os, base64, time
from google import genai
from google.genai import types

client = genai.Client(api_key=os.environ["TTS_API_KEY"])
last_err = None
for attempt in range(1, 4):
    try:
        resp = client.models.generate_content(
            model="gemini-2.5-flash-preview-tts",
            contents=${JSON.stringify(fullText)},
            config=types.GenerateContentConfig(
                response_modalities=["AUDIO"],
                speech_config=types.SpeechConfig(
                    voice_config=types.VoiceConfig(
                        prebuilt_voice_config=types.PrebuiltVoiceConfig(voice_name="Kore")
                    )
                ),
            ),
        )
        audio_bytes = resp.candidates[0].content.parts[0].inline_data.data
        if isinstance(audio_bytes, str):
            audio_bytes = base64.b64decode(audio_bytes)
        with open(${JSON.stringify(rawPcmPath)}, "wb") as f:
            f.write(audio_bytes)
        last_err = None
        break
    except Exception as e:
        last_err = e
        print(f"TTS attempt {attempt} failed: {e}")
        if attempt < 3:
            time.sleep(2 * attempt)
if last_err:
    raise last_err
`;

  const startMs = Date.now();
  const timer = setInterval(() => {
    const sec = Math.floor((Date.now() - startMs) / 1000);
    process.stdout.write(`\rGenerating TTS audio... ${sec}s`);
  }, 1000);

  try {
    await new Promise((resolve, reject) => {
      const proc = spawn('python3', ['-c', pyScript], {
        stdio: ['ignore', 'inherit', 'inherit'],
        env: { ...process.env, TTS_API_KEY: apiKey },
      });
      proc.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`TTS python process exited with code ${code}`));
      });
      proc.on('error', reject);
    });
  } finally {
    clearInterval(timer);
    const sec = ((Date.now() - startMs) / 1000).toFixed(1);
    process.stdout.write(`\rGenerated TTS audio in ${sec}s\n`);
  }

  execFileSync('ffmpeg', ['-y', '-f', 's16le', '-ar', '24000', '-ac', '1', '-i', rawPcmPath, '-c:a', 'libmp3lame', '-b:a', '128k', mp3Path], {
    stdio: 'inherit',
  });
  fs.unlinkSync(rawPcmPath);
  console.log(`Generated ${mp3Path}`);
}

    console.log('=== Step 3: ASR Alignment ===');
    const tsPath = path.join(workDir, 'timestamps.json');
    const reuseTs = fs.existsSync(tsPath) && await promptYesNo(`Found existing ${tsPath}. Reuse?`);
    if (reuseTs) {
      console.log(`Reusing ${tsPath}`);
    } else {
      execFileSync('python3', ['scripts/audio-pipeline/2-align-asr.py', workDir], { stdio: 'inherit' });
    }

  console.log('\n=== Step 4: Starting Waveform Editor ===');
  const server = spawn('node', ['scripts/audio-pipeline/3-editor-server.cjs', workDir, port], { stdio: 'inherit' });
  server.on('exit', (code) => process.exit(code || 0));
}

main();
