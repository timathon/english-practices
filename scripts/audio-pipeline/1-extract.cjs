#!/usr/bin/env node
/**
 * 1-extract.cjs
 * Extract full passage text & sentence metadata from a Text Navigator JSON section.
 *
 * Usage:
 *   node scripts/audio-pipeline/1-extract.cjs <tn_json_path> <section_name> [out_dir]
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const readline = require('readline');

function slugify(str) {
  return str.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function inferBookName(filePath) {
  const parts = path.resolve(filePath).split(path.sep);
  const v2Idx = parts.indexOf('v2-data');
  if (v2Idx !== -1 && parts[v2Idx + 1]) {
    return parts[v2Idx + 1].toLowerCase();
  }
  return 'unknown';
}

function walkTree(node, out) {
  if (!node || typeof node !== 'object') return;
  const isSentence = node.id !== 'root' && (node.statement !== undefined || node.notes !== undefined || (Array.isArray(node.children) && node.children.length === 0));
  if (isSentence && node.text) {
    out.push({
      id: node.id,
      speaker: node.speaker || null,
      text: node.text.trim(),
    });
  }
  if (Array.isArray(node.children)) {
    for (const child of node.children) {
      walkTree(child, out);
    }
  }
}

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
    return sections;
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
  return [...indices].sort((a, b) => a - b).map((i) => sections[i]);
}

function estimateSectionTokens(section) {
  const sents = [];
  walkTree(section.tree, sents);
  const chars = sents.reduce((sum, s) => sum + s.text.length + 1, 0);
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
  const [, , tnPath, sectionArg, customOutDir] = process.argv;
  if (!tnPath) {
    console.error('Usage: node scripts/audio-pipeline/1-extract.cjs <tn_json_path> [section_name] [out_dir]');
    process.exit(1);
  }

  const tnData = JSON.parse(fs.readFileSync(tnPath, 'utf8'));
  const sections = tnData.sections || (tnData.tree ? [{ section: tnData.section || 'default', tree: tnData.tree }] : []);
  if (sections.length === 0) {
    console.error('No sections found in file.');
    process.exit(1);
  }

  let targets;
  if (sectionArg && sectionArg.toLowerCase() === 'all') {
    targets = sections;
  } else if (sectionArg) {
    const found = sections.find((s) => s.section === sectionArg);
    if (!found) {
      console.error(`Section "${sectionArg}" not found. Available: ${sections.map((s) => s.section).join(', ')}`);
      process.exit(1);
    }
    targets = [found];
  } else {
    targets = await promptSections(sections);
  }

  const bookName = inferBookName(tnPath);
  const unitBase = path.basename(tnPath).replace(/-text-navigator.*\.json$/, '');

  for (const target of targets) {
    const sectionName = target.section;
    const outDir = (targets.length === 1 && customOutDir) || path.join('temp', 'audio', `${unitBase}-${slugify(sectionName)}`);
    fs.mkdirSync(outDir, { recursive: true });

    const sentencesPath = path.join(outDir, 'sentences.json');
    const fullTextPath = path.join(outDir, 'full_text.txt');
    if (fs.existsSync(sentencesPath) && fs.existsSync(fullTextPath)) {
      const reuse = await promptYesNo(`Found existing sentences.json and full_text.txt in ${outDir}. Reuse?`);
      if (reuse) {
        console.log(`Reusing existing extracted files in ${outDir}`);
        continue;
      }
    }

    const rawSentences = [];
    walkTree(target.tree, rawSentences);

    const sentences = rawSentences.map((item) => {
      const hash = crypto.createHash('md5').update(item.text).digest('hex');
      return {
        ...item,
        hash,
        r2_key: `ep/${bookName}/${hash}.mp3`,
      };
    });

    fs.writeFileSync(sentencesPath, JSON.stringify(sentences, null, 2));
    fs.writeFileSync(fullTextPath, sentences.map((s) => s.text).join('\n') + '\n');

    console.log(`Extracted ${sentences.length} sentences to ${outDir}`);
    console.log(`- ${sentencesPath}`);
    console.log(`- ${fullTextPath}`);
  }
}

main();
