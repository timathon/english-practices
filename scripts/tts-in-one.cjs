#!/usr/bin/env node
/**
 * tts-in-one.cjs
 * 
 * Usage:
 *   node scripts/tts-in-one.cjs <unit_directory_path> [flags]
 * 
 * Flags:
 *   --regenerate   Force regeneration of all audios even if they exist on R2.
 *   --xs           Use GOOGLE_API_KEY with small batches (chunks of 10).
 *   --xl           (Default) Increase word count limit to 300 words per batch using GOOGLE_API_KEY_FREE.
 *   --resume       Resume from the last saved tts-job-*.json job state file.
 *   --3.1, --flash-tts
 *                  Force priority of gemini-3.8-flash-lite-tts and gemini-3.8-flash-tts over gemini-2.5.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execSync } = require('child_process');
const { S3Client, HeadObjectCommand } = require("@aws-sdk/client-s3");
const { getAudioBatch } = require('./tts-gen-cut-save-3.cjs');

// R2 Configuration
const s3Client = new S3Client({
    region: "auto",
    endpoint: "https://11927bf8264141e4f5b12471ea4d95d8.r2.cloudflarestorage.com",
    credentials: {
        accessKeyId: process.env.AWS_ACCESS_KEY_ID,
        secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    },
});
const BUCKET_NAME = "embroid-001";

function getCleanText(text) {
    if (!text) return "";
    return text.trim();
}

function chunkTasksByWordCount(tasks, maxWords) {
    const chunks = [];
    let currentChunk = [];
    let currentWords = 0;

    for (const task of tasks) {
        const text = task.context_sentence || task.text || task.word || task.en || "";
        const wordCount = text.split(/\s+/).filter(Boolean).length;
        if (currentChunk.length > 0 && (currentWords + wordCount > maxWords)) {
            chunks.push(currentChunk);
            currentChunk = [task];
            currentWords = wordCount;
        } else {
            currentChunk.push(task);
            currentWords += wordCount;
        }
    }
    if (currentChunk.length > 0) {
        chunks.push(currentChunk);
    }
    return chunks;
}

// Traverse node tree recursively for Text Navigator or Writing Map
function extractTreeText(node, textsSet) {
    if (!node) return;
    if (node.text) {
        const txt = getCleanText(node.text);
        if (txt) textsSet.add(txt);
    }
    if (node.children && Array.isArray(node.children)) {
        node.children.forEach(child => extractTreeText(child, textsSet));
    }
}

// Helper to resolve target audio record JSON path in temp/audio_records
function getAudioRecordInfo(absPath) {
    const repoRoot = path.resolve(__dirname, '../');

    let relativeToData = path.relative(path.resolve(repoRoot, 'v2-data'), absPath);
    if (relativeToData.startsWith('..')) {
        relativeToData = path.relative(path.resolve(repoRoot, 'data'), absPath);
    }

    const isDir = fs.statSync(absPath).isDirectory();
    const unitDirRel = isDir ? relativeToData : path.dirname(relativeToData);
    const folderName = path.basename(unitDirRel);
    const targetJsonPath = path.join(repoRoot, 'temp/audio_records', unitDirRel, `${folderName}-records.json`);

    return { targetJsonPath, relativeToData };
}

// Helper to sync audio records JSON (only items with upload-done === 1 or confirmed on R2)
function syncAudioRecords(targetAbsPath, items, bName) {
    try {
        const recordInfo = getAudioRecordInfo(targetAbsPath);
        const targetJsonPath = recordInfo.targetJsonPath;
        const targetDir = path.dirname(targetJsonPath);
        if (!fs.existsSync(targetDir)) {
            fs.mkdirSync(targetDir, { recursive: true });
        }

        let existingRecords = { bookName: bName, items: [] };
        if (fs.existsSync(targetJsonPath)) {
            try {
                existingRecords = JSON.parse(fs.readFileSync(targetJsonPath, 'utf8'));
                if (!Array.isArray(existingRecords.items)) existingRecords.items = [];
            } catch (e) { }
        }

        const recordMap = new Map();
        existingRecords.items.forEach(item => {
            if (item.hash) recordMap.set(item.hash, item);
        });

        items.forEach(item => {
            if (item["upload-done"] === 1 || item["upload-done"] === "1") {
                const rec = recordMap.get(item.hash) || {};
                recordMap.set(item.hash, {
                    ...rec,
                    text: item.text,
                    hash: item.hash,
                    voice: item.voice || rec.voice || "Gemini-TTS",
                    "tts-done": 1,
                    "upload-done": 1,
                    r2Url: item.r2Url || rec.r2Url || `https://r2.smartedu.com/ep/${bName}/${item.hash}.mp3`,
                    updatedAt: new Date().toISOString()
                });
            }
        });

        existingRecords.bookName = bName;
        existingRecords.items = Array.from(recordMap.values());

        fs.writeFileSync(targetJsonPath, JSON.stringify(existingRecords, null, 2), 'utf8');
        console.log(`📝 Updated audio record index: ${targetJsonPath}`);
    } catch (e) {
        console.error(`⚠️ Failed to update audio_records: ${e.message}`);
    }
}

async function checkAudioExists(text, bookName) {
    const hash = crypto.createHash('md5').update(text).digest('hex');
    const r2Key = `ep/${bookName}/${hash}.mp3`;
    try {
        await s3Client.send(new HeadObjectCommand({ Bucket: BUCKET_NAME, Key: r2Key }));
        return { text, exists: true, hash, r2Key };
    } catch (e) {
        return { text, exists: false, hash, r2Key };
    }
}

async function main() {
    const forceRegenerate = process.argv.includes('--regenerate');
    const noUpload = true; // Always skip upload, handle manually via report UI
    const useXs = process.argv.includes('--xs') || process.argv.includes('xs');
    const useXl = !useXs; // xl is now default, unless --xs/xs flag is specified
    let use31 = process.argv.includes('--3.1') || process.argv.includes('--flash-tts');
    const resume = process.argv.includes('--resume') || process.argv.includes('resume');

    if (useXl) {
        if (process.env.GOOGLE_API_KEY_FREE) {
            process.env.GOOGLE_API_KEY = process.env.GOOGLE_API_KEY_FREE;
            console.log("🔑 Switched to GOOGLE_API_KEY_FREE (xl mode)");
        } else {
            console.warn("⚠️ Warning: GOOGLE_API_KEY_FREE is not set in environment!");
        }
    } else {
        console.log("🔑 Using GOOGLE_API_KEY (xs mode)");
    }

    let bookName = "";
    let tongjiaMap = {};
    let jobFilePath = "";
    let jobState = null;

    if (resume) {
        const reportDir = path.resolve(__dirname, '../temp/audio');
        if (fs.existsSync(reportDir)) {
            const jobFiles = fs.readdirSync(reportDir)
                .filter(f => f.startsWith('tts-job-') && f.endsWith('.json'))
                .sort();
            if (jobFiles.length > 0) {
                const lastJobFile = jobFiles[jobFiles.length - 1];
                jobFilePath = path.join(reportDir, lastJobFile);
                console.log(`Resuming from last job file: ${lastJobFile}`);
                try {
                    jobState = JSON.parse(fs.readFileSync(jobFilePath, 'utf8'));
                    bookName = jobState.bookName;
                    tongjiaMap = jobState.tongjiaMap || {};
                    if (jobState.use31 !== undefined) {
                        use31 = jobState.use31;
                    }
                } catch (e) {
                    console.error(`❌ Failed to parse job file: ${e.message}`);
                    process.exit(1);
                }
            } else {
                console.error("❌ No previous tts-job-*.json file found to resume.");
                process.exit(1);
            }
        } else {
            console.error("❌ No temp/audio directory found to resume.");
            process.exit(1);
        }
    } else {
        const inputPath = process.argv[2];
        if (!inputPath) {
            console.error("Usage: node scripts/tts-in-one.cjs [unit_directory_or_file_path] [--regenerate] [--xs] [--resume] [--3.1] [--flash-tts]");
            process.exit(1);
        }

        const absoluteTarget = path.resolve(inputPath);
        if (!fs.existsSync(absoluteTarget)) {
            console.error(`❌ Target not found: ${absoluteTarget}`);
            process.exit(1);
        }

        const isDir = fs.statSync(absoluteTarget).isDirectory();
        const baseDir = isDir ? absoluteTarget : path.dirname(absoluteTarget);

        // Determine bookName (e.g. raz-b, a7a, sa1) from the directory/file path relative to data or v2-data directory
        let relativeToData = path.relative(path.resolve(__dirname, '../v2-data'), absoluteTarget);
        if (relativeToData.startsWith('..')) {
            relativeToData = path.relative(path.resolve(__dirname, '../data'), absoluteTarget);
        }
        bookName = relativeToData.split(path.sep)[0].toLowerCase();

        if (isDir) {
            console.log(`Scanning unit directory: ${absoluteTarget}`);
        } else {
            console.log(`Scanning single file: ${absoluteTarget}`);
        }
        console.log(`Resolved category/book name: ${bookName}`);

        const textsSet = new Set();

        function getFilesRecursively(dir) {
            let results = [];
            const list = fs.readdirSync(dir);
            list.forEach(file => {
                const filePath = path.join(dir, file);
                const stat = fs.statSync(filePath);
                if (stat && stat.isDirectory()) {
                    results = results.concat(getFilesRecursively(filePath));
                } else {
                    results.push(filePath);
                }
            });
            return results;
        }

        const files = isDir ? getFilesRecursively(absoluteTarget) : [absoluteTarget];

        // Load tongjia mapping if it exists in any directory
        const tongjiaFiles = isDir
            ? files.filter(f => f.endsWith('tongjia.cjs'))
            : [path.join(baseDir, 'tongjia.cjs')].filter(f => fs.existsSync(f));
        for (const tongjiaPath of tongjiaFiles) {
            try {
                const subMap = require(tongjiaPath);
                tongjiaMap = { ...tongjiaMap, ...subMap };
                console.log(`Loaded tongjia mapping from ${path.basename(tongjiaPath)}`);
            } catch (e) {
                console.error(`⚠️ Failed to load tongjia mapping from ${tongjiaPath}: ${e.message}`);
            }
        }

        for (const filePath of files) {
            const file = path.basename(filePath);
            if (!file.endsWith('.json') || file.includes('-recall-map') || file.includes('-writing-map') || file.includes('-grammar-wizard')) continue;
            console.log(`Reading file: ${filePath}`);

            try {
                const content = JSON.parse(fs.readFileSync(filePath, 'utf8'));
                if (file.includes('-vocab-guide')) {
                    if (content.unit_vocabulary && Array.isArray(content.unit_vocabulary)) {
                        content.unit_vocabulary.forEach(item => {
                            if (item.context_sentence) textsSet.add(getCleanText(item.context_sentence));
                            if (item.word) textsSet.add(getCleanText(item.word));
                        });
                    }
                } else if (file.includes('-vocab-master')) {
                    if (content.challenges && Array.isArray(content.challenges)) {
                        content.challenges.forEach(challenge => {
                            if (challenge.questions && Array.isArray(challenge.questions)) {
                                challenge.questions.forEach(q => {
                                    if (q.context_sentence) textsSet.add(getCleanText(q.context_sentence));
                                });
                            }
                        });
                    }
                } else if (file.includes('-spelling-hero')) {
                    if (content.spelling_words && Array.isArray(content.spelling_words)) {
                        content.spelling_words.forEach(w => {
                            if (w.word) textsSet.add(getCleanText(w.word));
                        });
                    }
                } else if (file.includes('-sentence-architect')) {
                    if (content.challenges && Array.isArray(content.challenges)) {
                        content.challenges.forEach(challenge => {
                            const items = challenge.sentences || challenge.data || [];
                            items.forEach(item => {
                                if (item.en) textsSet.add(getCleanText(item.en));
                            });
                        });
                    }
                } else if (file.includes('-text-navigator') || file.includes('-writing-map')) {
                    if (content.sections && Array.isArray(content.sections)) {
                        content.sections.forEach(sec => {
                            if (sec.tree) extractTreeText(sec.tree, textsSet);
                        });
                    } else {
                        const treeData = content.tree || content;
                        extractTreeText(treeData, textsSet);
                    }
                } else if (file.includes('-passage-decoder-s')) {
                    if (content.sections && Array.isArray(content.sections)) {
                        content.sections.forEach(section => {
                            if (section.sentences && Array.isArray(section.sentences)) {
                                section.sentences.forEach(item => {
                                    if (item.en) textsSet.add(getCleanText(item.en));
                                });
                            }
                        });
                    }
                } else if (file.includes('-irregular-verbs')) {
                    if (content.verbs && Array.isArray(content.verbs)) {
                        content.verbs.forEach(v => {
                            if (v.base) textsSet.add(getCleanText(v.base));
                            if (v.examples && Array.isArray(v.examples)) {
                                v.examples.forEach(ex => {
                                    if (ex.sentence) textsSet.add(getCleanText(ex.sentence));
                                });
                            }
                        });
                    }
                } else if (file.includes('-verb-expressions')) {
                    if (content.expressions && Array.isArray(content.expressions)) {
                        content.expressions.forEach(e => {
                            if (e.examples && Array.isArray(e.examples)) {
                                e.examples.forEach(ex => {
                                    if (ex.sentence) textsSet.add(getCleanText(ex.sentence));
                                });
                            }
                        });
                    }
                } else if (file.includes('-test')) {
                    if (content.sections && Array.isArray(content.sections)) {
                        content.sections.forEach(section => {
                            if (section.audio && section.audio.text) {
                                textsSet.add(getCleanText(section.audio.text));
                            }
                            if (section.questions && Array.isArray(section.questions)) {
                                section.questions.forEach(q => {
                                    if (q.audio && q.audio.text) {
                                        textsSet.add(getCleanText(q.audio.text));
                                    }
                                });
                            }
                        });
                    }
                }
            } catch (e) {
                console.error(`❌ Failed to parse ${filePath}: ${e.message}`);
            }
        }

        console.log(`Found ${textsSet.size} unique texts requiring audio.`);

        if (textsSet.size === 0) {
            console.log("No texts found to process.");
            return;
        }

        let tasksToProcess = [];
        if (forceRegenerate) {
            tasksToProcess = Array.from(textsSet).map(text => ({ context_sentence: text }));
            console.log(`--regenerate flag active. Processing all ${tasksToProcess.length} items...`);
        } else {
            // Load existing audio_records map if available
            const audioRecordsMap = new Map(); // hash -> record object
            let recordInfo = null;
            try {
                recordInfo = getAudioRecordInfo(absoluteTarget);
                if (fs.existsSync(recordInfo.targetJsonPath)) {
                    const existingData = JSON.parse(fs.readFileSync(recordInfo.targetJsonPath, 'utf8'));
                    if (existingData && existingData.items && Array.isArray(existingData.items)) {
                        existingData.items.forEach(item => {
                            if (item.hash) audioRecordsMap.set(item.hash, item);
                        });
                    }
                }
            } catch (e) {
                console.error(`⚠️ Notice parsing audio_records: ${e.message}`);
            }

            const textsArray = Array.from(textsSet);
            const neededAfterLocalCache = [];
            const r2ConfirmedItems = [];

            // 1. Check local audio_records first
            for (const text of textsArray) {
                const hash = crypto.createHash('md5').update(text).digest('hex');
                if (audioRecordsMap.has(hash)) {
                    // Cached locally
                } else {
                    neededAfterLocalCache.push({ text, hash });
                }
            }

            const cachedCount = textsArray.length - neededAfterLocalCache.length;
            if (cachedCount > 0) {
                console.log(`⚡ Found ${cachedCount} item(s) in local audio_records cache. Skipping R2 check & TTS for those.`);
            }

            // 2. Check R2 for items not found in local audio_records
            if (neededAfterLocalCache.length > 0) {
                console.log(`Checking existing audios on R2 for ${neededAfterLocalCache.length} remaining item(s) in batches of 5...`);
                const checkResults = [];
                const checkBatchSize = 5;
                let checkedCount = 0;
                let existingCount = 0;

                for (let i = 0; i < neededAfterLocalCache.length; i += checkBatchSize) {
                    const batch = neededAfterLocalCache.slice(i, i + checkBatchSize);
                    const batchResults = await Promise.all(batch.map(async (item) => {
                        const res = await checkAudioExists(item.text, bookName);
                        checkedCount++;
                        if (res.exists) {
                            existingCount++;
                            r2ConfirmedItems.push({
                                text: res.text,
                                hash: res.hash,
                                "upload-done": 1
                            });
                        }
                        process.stdout.write(`\r🔍 Checking R2 cache [${checkedCount}/${neededAfterLocalCache.length}] (Found existing: ${existingCount})`);
                        return res;
                    }));
                    checkResults.push(...batchResults);
                }
                process.stdout.write('\n');

                // Sync newly discovered R2 items into audio_records immediately
                if (r2ConfirmedItems.length > 0) {
                    syncAudioRecords(absoluteTarget, r2ConfirmedItems, bookName);
                }

                const missing = checkResults.filter(r => !r.exists);
                console.log(`Check complete: ${cachedCount + (checkResults.length - missing.length)} exist (${cachedCount} local records + ${checkResults.length - missing.length} R2), ${missing.length} missing.`);
                tasksToProcess = missing.map(m => ({ context_sentence: m.text }));
            } else {
                console.log(`Check complete: all ${textsArray.length} items exist in local audio_records. 0 missing.`);
                tasksToProcess = [];
            }
        }

        const now = new Date();
        const pad = n => String(n).padStart(2, '0');
        const ts = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
        const reportDir = path.resolve(__dirname, '../temp/audio');
        if (!fs.existsSync(reportDir)) fs.mkdirSync(reportDir, { recursive: true });
        jobFilePath = path.join(reportDir, `tts-job-${ts}.json`);

        jobState = {
            bookName,
            targetPath: absoluteTarget,
            tongjiaMap,
            noUpload,
            forceRegenerate,
            use31,
            items: tasksToProcess.map(t => ({
                text: t.context_sentence,
                done: 0,
                batchId: null,
                hash: null
            }))
        };

        try {
            fs.writeFileSync(jobFilePath, JSON.stringify(jobState, null, 2), 'utf8');
            console.log(`📄 Created initial job state file with ${jobState.items.length} items: ${jobFilePath}`);
        } catch (e) {
            console.error(`⚠️ Failed to save initial job state file: ${e.message}`);
        }
    }

    try {
        const remainingItems = jobState.items.filter(item => item.hash === null);
        if (remainingItems.length === 0) {
            console.log("✨ All items in the job are already done.");
            return;
        }

        let chunks = [];
        if (useXl) {
            chunks = chunkTasksByWordCount(remainingItems.map(item => ({ context_sentence: item.text })), 300);
            console.log(`Generating audio in batches of max 300 words (xl mode, using GOOGLE_API_KEY_FREE)...`);
        } else {
            const tasksArray = remainingItems.map(item => ({ context_sentence: item.text }));
            for (let i = 0; i < tasksArray.length; i += 10) {
                chunks.push(tasksArray.slice(i, i + 10));
            }
            console.log(`Generating audio for ${remainingItems.length} items in chunks of 10 (xs mode, using GOOGLE_API_KEY)...`);
        }

        const MIN_INTERVAL = 21000; // 21 seconds for < 3 RPM
        let lastRequestTime = 0;

        console.log(`Split tasks into ${chunks.length} batches.`);

        for (let i = 0; i < chunks.length; i++) {
            const batch = chunks[i];
            console.log(`\nProcessing batch ${i + 1}/${chunks.length} (${batch.length} items)...`);

            const now = Date.now();
            const timeSinceLast = now - lastRequestTime;
            if (i > 0 && timeSinceLast < MIN_INTERVAL) {
                const waitTime = MIN_INTERVAL - timeSinceLast;
                console.log(`Waiting ${waitTime / 1000}s to maintain RPM < 3...`);
                await new Promise(r => setTimeout(r, waitTime));
            }

            // Generate batchId beforehand
            const batchId = crypto.randomBytes(4).toString('hex');

            // Update batchId in JSON state for the items in this batch
            const batchTexts = new Set(batch.map(item => item.context_sentence));
            for (const item of jobState.items) {
                if (batchTexts.has(item.text) && item.hash === null) {
                    item.batchId = batchId;
                }
            }
            try {
                fs.writeFileSync(jobFilePath, JSON.stringify(jobState, null, 2), 'utf8');
            } catch (e) {
                console.error(`⚠️ Failed to persist batchId update: ${e.message}`);
            }

            lastRequestTime = Date.now();
            const totalWords = batch.reduce((acc, item) => {
                const text = item.text || item.context_sentence || item.word || item.en || "";
                return acc + text.split(/\s+/).length;
            }, 0);
            const calculatedTimeout = Math.max(240000, totalWords * 3000);
            console.log(`⏱️  Setting timeout to ${calculatedTimeout / 1000}s based on word count (${totalWords} words).`);

            const result = await getAudioBatch(batch, bookName, {
                skipUpload: jobState.noUpload,
                tongjiaMap,
                timeout: calculatedTimeout,
                batchId: batchId,
                use31: use31
            });

            if (!result.success) {
                console.error(`❌ Batch ${i + 1} failed: ${result.reason}`);
                process.exit(1);
            }

            if (result.quotaExhausted) {
                console.warn(`⚠️ Quota warning or limit hit in batch ${i + 1}.`);
            }

            // Update hash/wav/timing after TTS+cutting; done stays 0 until upload completes
            if (result.files) {
                for (const f of result.files) {
                    const item = jobState.items.find(it => it.text === f.text && it.hash === null);
                    if (item) {
                        // done remains 0; set to 1 only after upload via report UI
                        item.hash = f.hash;
                        item.wav = f.wav;
                        item.start = f.start;
                        item.end = f.end;
                    }
                }
                try {
                    fs.writeFileSync(jobFilePath, JSON.stringify(jobState, null, 2), 'utf8');
                    console.log(`📄 Saved progress to: ${jobFilePath}`);
                } catch (e) {
                    console.error(`⚠️ Failed to save progress file: ${e.message}`);
                }
            }

            if (i < chunks.length - 1) {
                console.log('⏸️  Pausing 10s before next batch (Ctrl+C to stop safely)...');
                await new Promise(resolve => setTimeout(resolve, 10000));
            }
        }

        console.log(`\n✅ Successfully generated${jobState.noUpload ? ' (local only, no R2 upload)' : ' and uploaded'} all missing audios!`);
    } finally {
        if (jobFilePath) {
            console.log(`\n📊 Launching generate-report.cjs for: ${jobFilePath}`);
            try {
                execSync(`node scripts/generate-report.cjs "${jobFilePath}"`, { stdio: 'inherit' });
            } catch (err) {
                console.error("⚠️ Failed to execute generate-report.cjs:", err.message);
            }
        }
    }
}

main().catch(e => {
    console.error("Fatal error:", e);
    process.exit(1);
});
