import { useRef, useState } from 'react';
import { TaskItem } from '../lib/parser';
import { detectSilences, trimAudioBuffer, pcmToAudioBuffer, AudioSilence } from '../lib/audioCutter';
import { audioBufferToMp3Blob } from '../lib/mp3Encoder';
import { setSetting } from '../lib/db';
import { API_BASE, checkR2AudioExists, PUBLIC_R2_BASE } from '../lib/ttsApi';
import { ProgressModalData } from '../components/ProgressModal';

export interface UseTtsWorkflowParams {
  passcode: string;
  bookName: string;
  model: 'gemini-2.5-flash-preview-tts' | 'gemini-3.1-flash-tts-preview' | 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts';
  voiceName: string;
  keyType: 'paid' | 'free' | 'custom';
  customApiKey: string;
  batchCharLimit: number;
  silenceThresholdDb: number;
  tasks: TaskItem[];
  setTasks: React.Dispatch<React.SetStateAction<TaskItem[]>>;
  rawAudioBuffer: AudioBuffer | null;
  setRawAudioBuffer: React.Dispatch<React.SetStateAction<AudioBuffer | null>>;
  setRawAudioSilences: React.Dispatch<React.SetStateAction<AudioSilence[]>>;
  setIsConfigFolded: React.Dispatch<React.SetStateAction<boolean>>;
  setProgressModal: React.Dispatch<React.SetStateAction<ProgressModalData | null>>;
  getAudioCtx: () => AudioContext;
  addLog: (msg: string) => void;
}

function sliceAudioToMp3(
  audioCtx: AudioContext,
  rawAudioBuffer: AudioBuffer,
  startTime: number,
  endTime: number
): { mp3Blob: Blob; localUrl: string } {
  const sampleRate = rawAudioBuffer.sampleRate;
  const startSample = Math.floor(startTime * sampleRate);
  const endSample = Math.min(rawAudioBuffer.length, Math.floor(endTime * sampleRate));
  const sliceLength = Math.max(1, endSample - startSample);

  const sliceBuffer = audioCtx.createBuffer(rawAudioBuffer.numberOfChannels, sliceLength, sampleRate);
  for (let ch = 0; ch < rawAudioBuffer.numberOfChannels; ch++) {
    sliceBuffer.copyToChannel(rawAudioBuffer.getChannelData(ch).subarray(startSample, endSample), ch);
  }

  const trimmed = trimAudioBuffer(audioCtx, sliceBuffer, -32, 0.08);
  const mp3Blob = audioBufferToMp3Blob(trimmed, 128);
  const localUrl = URL.createObjectURL(mp3Blob);
  return { mp3Blob, localUrl };
}

export function useTtsWorkflow({
  passcode,
  bookName,
  model,
  voiceName,
  keyType,
  customApiKey,
  batchCharLimit,
  silenceThresholdDb,
  tasks,
  setTasks,
  rawAudioBuffer,
  setRawAudioBuffer,
  setRawAudioSilences,
  setIsConfigFolded,
  setProgressModal,
  getAudioCtx,
  addLog,
}: UseTtsWorkflowParams) {
  const [isRunning, setIsRunning] = useState(false);
  const [isCutting, setIsCutting] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [activeTtsStatus, setActiveTtsStatus] = useState<string | null>(null);
  const [, setCurrentBatchIdx] = useState(0);
  const [, setTotalBatches] = useState(0);

  const stopRequestedRef = useRef(false);
  const timerIntervalRef = useRef<any>(null);

  const stopProcessing = () => {
    stopRequestedRef.current = true;
    addLog('Stopping after current operation...');
  };

  const requestTtsOnly = async (forceRegenerate = false) => {
    const targetTasks = tasks.filter(t => t.selected !== false);
    if (targetTasks.length === 0) {
      addLog('⚠️ No items selected for TTS generation. Please select at least one item.');
      return;
    }

    setIsRunning(true);
    stopRequestedRef.current = false;
    setElapsedSec(0);

    const startTime = Date.now();
    if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
    timerIntervalRef.current = setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - startTime) / 1000));
    }, 1000);

    if (keyType === 'custom' && customApiKey) {
      setSetting('tts_custom_api_key', customApiKey);
    }

    const audioCtx = getAudioCtx();
    const is31 = model.includes('3.1');
    const WARMUP = "Warmup sentence. Let's begin.";

    let accumulatedBuffer: AudioBuffer | null = null;
    let accumulatedSilences: AudioSilence[] = [];
    let accumulatedTasks: TaskItem[] = [];
    const completedHashes = new Set<string>();

    const effectiveBook = bookName.trim().toLowerCase();
    const maxChars = Math.max(50, batchCharLimit);

    try {
      addLog(
        forceRegenerate
          ? `🔄 Force regenerating TTS for ${targetTasks.length} selected item(s)...`
          : `🔍 Starting R2 existence checks & TTS generation for ${targetTasks.length} selected item(s)...`
      );

      let taskIndex = 0;
      let batchNumber = 0;

      const buildNextBatch = async (): Promise<TaskItem[]> => {
        const batch: TaskItem[] = [];
        let batchChars = 0;
        const R2_PARALLEL_LIMIT = 10;

        while (taskIndex < targetTasks.length) {
          if (stopRequestedRef.current) break;

          const windowItems = targetTasks.slice(taskIndex, taskIndex + R2_PARALLEL_LIMIT);
          const results = forceRegenerate
            ? windowItems.map(item => ({ item, exists: false, url: '' }))
            : await Promise.all(
                windowItems.map(async (item) => {
                  const { exists, url } = await checkR2AudioExists(effectiveBook, item.hash);
                  return { item, exists, url };
                })
              );

          let batchFull = false;
          for (let i = 0; i < results.length; i++) {
            if (stopRequestedRef.current) break;

            const { item, exists, url } = results[i];
            const currentItemIdx = taskIndex + 1;
            taskIndex++;

            if (exists) {
              addLog(`⚡ R2 Cache Hit: [${currentItemIdx}/${targetTasks.length}] "${item.text.slice(0, 30)}" already in R2.`);
              const confirmedItem: TaskItem = {
                ...item,
                status: 'done',
                audioUrl: url,
                selected: false,
              };
              accumulatedTasks.push(confirmedItem);
              completedHashes.add(item.hash);
              setTasks(prev => prev.map(t => t.hash === item.hash ? confirmedItem : t));
              continue;
            }

            const itemLen = (item.ttsOverrideText || item.text).length + 15;
            if (batch.length > 0 && batchChars + itemLen > maxChars) {
              taskIndex--;
              batchFull = true;
              break;
            }

            batch.push(item);
            batchChars += itemLen;
          }

          if (batchFull) {
            break;
          }
        }

        return batch;
      };

      const callGeminiTtsWithRetry = async (combinedPrompt: string, batchLabel: string): Promise<any> => {
        const maxRetries = 2;
        let attempt = 0;

        while (attempt <= maxRetries) {
          if (stopRequestedRef.current) {
            throw new Error('Terminated by user');
          }

          const controller = new AbortController();
          const timeoutMs = 180000;
          const timeoutId = setTimeout(() => {
            controller.abort(new Error("TTS request timed out after 180s"));
          }, timeoutMs);

          const attemptStart = Date.now();
          let waitTimer: any = null;

          try {
            if (attempt > 0) {
              addLog(`🔁 Retrying batch ${batchLabel} (Attempt ${attempt + 1}/${maxRetries + 1})...`);
            } else {
              addLog(`⏳ Sending batch ${batchLabel} request to Gemini TTS endpoint...`);
            }

            setActiveTtsStatus(`Batch ${batchLabel}: 0s elapsed...`);

            waitTimer = setInterval(() => {
              const seconds = Math.floor((Date.now() - attemptStart) / 1000);
              const remaining = Math.max(0, 180 - seconds);
              setActiveTtsStatus(`Batch ${batchLabel}: ${seconds}s elapsed (timeout in ${remaining}s)`);
            }, 1000);

            const ttsRes = await fetch(`${API_BASE}/api/tts`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'X-Passcode': passcode,
              },
              body: JSON.stringify({
                prompt: combinedPrompt,
                model: model,
                voiceName: voiceName,
                keyType: keyType,
                customApiKey: keyType === 'custom' ? customApiKey : undefined,
              }),
              signal: controller.signal,
            });

            clearInterval(waitTimer);
            clearTimeout(timeoutId);
            setActiveTtsStatus(null);

            const clientElapsedMs = Date.now() - attemptStart;

            if (!ttsRes.ok) {
              const errData = await ttsRes.json().catch(() => ({}));
              const msg = errData.details || errData.error || `HTTP ${ttsRes.status}`;
              throw new Error(`Gemini rejected batch ${batchLabel}: ${msg} (${(clientElapsedMs / 1000).toFixed(1)}s)`);
            }

            const ttsData = await ttsRes.json();
            ttsData.elapsedMs = ttsData.elapsedMs || clientElapsedMs;
            return ttsData;
          } catch (err: any) {
            if (waitTimer) clearInterval(waitTimer);
            clearTimeout(timeoutId);
            setActiveTtsStatus(null);

            if (stopRequestedRef.current) {
              throw new Error('Terminated by user');
            }

            if (attempt < maxRetries) {
              attempt++;
              addLog(`⚠️ Batch ${batchLabel} failed: ${err.message}. Retrying in 30s (${attempt}/${maxRetries})...`);

              const countdownSec = 30;
              for (let c = countdownSec; c > 0; c--) {
                if (stopRequestedRef.current) {
                  setActiveTtsStatus(null);
                  throw new Error('Terminated by user');
                }
                setActiveTtsStatus(`Batch ${batchLabel} retry in ${c}s...`);
                await new Promise(r => setTimeout(r, 1000));
              }
              setActiveTtsStatus(null);
              continue;
            }

            throw err;
          }
        }
      };

      while (taskIndex < targetTasks.length) {
        if (stopRequestedRef.current) {
          addLog('🛑 Process terminated by user.');
          break;
        }

        const currentBatch: TaskItem[] = await buildNextBatch();

        if (currentBatch.length === 0) {
          if (taskIndex >= tasks.length) break;
          continue;
        }

        batchNumber++;
        setCurrentBatchIdx(batchNumber);
        const chunkChars = currentBatch.reduce((sum, c) => sum + (c.ttsOverrideText || c.text).length, 0);
        addLog(`Processing TTS batch ${batchNumber} (${currentBatch.length} items, ~${chunkChars} chars)...`);

        let combinedPrompt = '';
        if (is31) {
          const parts = [
            "Read the provided sentences one by one. Insert a silent 3-second gap between every single sentence. Do not blend the sentences together. Do not shorten the silence. Treat each line break as a hard stop.\n",
            `${WARMUP} ...`
          ];
          for (let i = 0; i < currentBatch.length; i++) {
            const spokenText = currentBatch[i].ttsOverrideText || currentBatch[i].text;
            if (i === currentBatch.length - 1) {
              parts.push(`... ${spokenText}`);
            } else {
              parts.push(`... ${spokenText} ...`);
            }
          }
          combinedPrompt = parts.join('\n[long pause: hold silence for 3 seconds]\n');
        } else {
          combinedPrompt = [WARMUP, ...currentBatch.map(c => c.ttsOverrideText || c.text)].join(' \n\n. . . . . . . . . .\n\n ');
        }

        setTasks(prev => prev.map(t => {
          if (currentBatch.some(c => c.hash === t.hash)) {
            return { ...t, status: 'generating', batchIndex: batchNumber };
          }
          return t;
        }));

        const ttsData = await callGeminiTtsWithRetry(combinedPrompt, `${batchNumber}`);
        const base64Audio = ttsData.data;
        addLog(`📡 Batch ${batchNumber} response OK in ${(ttsData.elapsedMs ? ttsData.elapsedMs / 1000 : 0).toFixed(1)}s`);

        const binaryStr = atob(base64Audio);
        const bytes = new Uint8Array(binaryStr.length);
        for (let i = 0; i < binaryStr.length; i++) {
          bytes[i] = binaryStr.charCodeAt(i);
        }

        let chunkBuffer: AudioBuffer;
        if (ttsData.mimeType && ttsData.mimeType.includes('pcm')) {
          chunkBuffer = pcmToAudioBuffer(audioCtx, bytes, 24000);
        } else {
          try {
            chunkBuffer = await audioCtx.decodeAudioData(bytes.buffer.slice(0));
          } catch {
            chunkBuffer = pcmToAudioBuffer(audioCtx, bytes, 24000);
          }
        }

        const chunkSilences = detectSilences(chunkBuffer, silenceThresholdDb, 0.4);
        const candidateSilences = chunkSilences.filter(s => s.start > 0.1);

        let warmupSkipped = false;
        let expectedPauses = currentBatch.length;
        if (candidateSilences.length === currentBatch.length - 1) {
          warmupSkipped = true;
          expectedPauses = currentBatch.length - 1;
        }

        let sortedSilences = candidateSilences
          .map(s => ({ ...s, duration: s.end - s.start }))
          .sort((a, b) => b.duration - a.duration)
          .slice(0, expectedPauses)
          .sort((a, b) => a.start - b.start);

        const bufferOffset = accumulatedBuffer ? accumulatedBuffer.duration : 0;

        let currentCutStart = 0;
        if (!warmupSkipped && sortedSilences.length > 0) {
          currentCutStart = (sortedSilences[0].start + sortedSilences[0].end) / 2;
        }

        const updatedChunkTasks = currentBatch.map((item, i) => {
          const silenceIndex = warmupSkipped ? i : i + 1;
          const s = sortedSilences[silenceIndex];
          const cutEnd = s ? (s.start + s.end) / 2 : (i === currentBatch.length - 1 ? chunkBuffer.duration : currentCutStart + 15);
          const taskWithTime: TaskItem = {
            ...item,
            status: 'pending',
            batchIndex: batchNumber,
            startTime: parseFloat((bufferOffset + currentCutStart).toFixed(2)),
            endTime: parseFloat((bufferOffset + cutEnd).toFixed(2)),
          };
          currentCutStart = cutEnd;
          completedHashes.add(item.hash);
          return taskWithTime;
        });

        accumulatedTasks = [...accumulatedTasks, ...updatedChunkTasks];
        const taskMap = new Map(accumulatedTasks.map(t => [t.hash, t]));
        setTasks(prev => prev.map(t => taskMap.get(t.hash) || t));

        if (!accumulatedBuffer) {
          accumulatedBuffer = chunkBuffer;
          accumulatedSilences = chunkSilences;
        } else {
          const combinedLength = accumulatedBuffer.length + chunkBuffer.length;
          const combined = audioCtx.createBuffer(1, combinedLength, accumulatedBuffer.sampleRate);
          const combinedData = combined.getChannelData(0);
          combinedData.set(accumulatedBuffer.getChannelData(0), 0);
          combinedData.set(chunkBuffer.getChannelData(0), accumulatedBuffer.length);

          accumulatedSilences = [
            ...accumulatedSilences,
            ...chunkSilences.map(s => ({ start: s.start + bufferOffset, end: s.end + bufferOffset }))
          ];
          accumulatedBuffer = combined;
        }

        setRawAudioBuffer(accumulatedBuffer);
        setRawAudioSilences(accumulatedSilences);
      }

      setTotalBatches(batchNumber);
      if (accumulatedBuffer) {
        setIsConfigFolded(true);
        addLog(`✅ TTS generation completed: ${batchNumber} batch(es) received (${accumulatedBuffer.duration.toFixed(1)}s total).`);
      } else {
        addLog(`✅ All items already existed in Cloudflare R2! No new audio needed.`);
      }
    } catch (err: any) {
      addLog(`❌ TTS Error: ${err.message}`);
      setTasks(prev => prev.map(t => {
        if (!completedHashes.has(t.hash)) {
          return { ...t, selected: false };
        }
        return t;
      }));
      addLog('ℹ️ Unchecked current batch and all remaining unprocessed items due to failure.');
    } finally {
      if (timerIntervalRef.current) clearInterval(timerIntervalRef.current);
      setActiveTtsStatus(null);
      setIsRunning(false);
    }
  };

  const cutAudioSlices = async () => {
    if (!rawAudioBuffer || tasks.length === 0) return;
    const selectedTasks = tasks.filter(t => t.selected !== false);
    if (selectedTasks.length === 0) {
      addLog('⚠️ No items selected for cutting. Check at least one item.');
      return;
    }

    setIsCutting(true);
    setProgressModal({
      open: true,
      type: 'cutting',
      current: 0,
      total: selectedTasks.length,
      currentText: selectedTasks[0]?.text || '',
    });
    addLog(`✂️ Cutting ${selectedTasks.length} selected item(s) (of ${tasks.length} total) using adjusted timestamps...`);

    const audioCtx = getAudioCtx();
    const newTasks = [...tasks];
    let cutCount = 0;

    for (let i = 0; i < newTasks.length; i++) {
      const item = newTasks[i];
      if (item.selected === false) continue;

      cutCount++;
      setProgressModal({
        open: true,
        type: 'cutting',
        current: cutCount,
        total: selectedTasks.length,
        currentText: item.text,
      });

      await new Promise(resolve => setTimeout(resolve, 0));

      const { mp3Blob, localUrl } = sliceAudioToMp3(
        audioCtx,
        rawAudioBuffer,
        item.startTime ?? 0,
        item.endTime ?? rawAudioBuffer.duration
      );

      newTasks[i] = {
        ...item,
        status: 'pending',
        audioBlob: mp3Blob,
        audioUrl: localUrl,
      };
    }

    setTasks(newTasks);
    setIsCutting(false);
    setProgressModal(null);
    addLog(`🎉 Cut ${selectedTasks.length} selected item(s) to MP3. Ready for preview or Cloudflare R2 Upload.`);
  };

  const uploadToR2 = async () => {
    const selectedTasks = tasks.filter(t => t.selected !== false);
    if (selectedTasks.length === 0) {
      addLog('⚠️ No items selected for upload. Check at least one item.');
      return;
    }

    setIsUploading(true);
    setProgressModal({
      open: true,
      type: 'uploading',
      current: 0,
      total: selectedTasks.length,
      currentText: selectedTasks[0]?.text || '',
    });
    addLog(`🚀 Uploading ${selectedTasks.length} selected MP3 file(s) (of ${tasks.length} total) to Cloudflare R2...`);

    let uploadedCount = 0;

    for (let i = 0; i < tasks.length; i++) {
      const item = tasks[i];
      if (item.selected === false) continue;

      uploadedCount++;
      setProgressModal({
        open: true,
        type: 'uploading',
        current: uploadedCount,
        total: selectedTasks.length,
        currentText: item.text,
      });

      await new Promise(resolve => setTimeout(resolve, 0));

      if (!item.audioBlob) {
        addLog(`⚠️ Item #${i + 1} (${item.text}) has no cut audio. Cutting now...`);
        const audioCtx = getAudioCtx();
        if (rawAudioBuffer) {
          const { mp3Blob, localUrl } = sliceAudioToMp3(
            audioCtx,
            rawAudioBuffer,
            item.startTime || 0,
            item.endTime || rawAudioBuffer.duration
          );
          item.audioBlob = mp3Blob;
          item.audioUrl = localUrl;
        }
      }

      if (item.audioBlob) {
        setTasks(prev => prev.map(t => t.hash === item.hash ? { ...t, status: 'uploading' } : t));
        const r2Key = `ep/${bookName}/${item.hash}.mp3`;

        try {
          const upRes = await fetch(`${API_BASE}/api/upload?key=${encodeURIComponent(r2Key)}`, {
            method: 'POST',
            headers: {
              'Content-Type': 'audio/mpeg',
              'X-Passcode': passcode,
            },
            body: item.audioBlob,
          });

          if (upRes.ok) {
            const upData = await upRes.json();
            const fullUrl = upData.url || `${PUBLIC_R2_BASE}/${r2Key}`;
            setTasks(prev => prev.map(t => t.hash === item.hash ? { ...t, status: 'done', audioUrl: fullUrl } : t));
            addLog(`✅ [${uploadedCount}/${selectedTasks.length}] Uploaded: ${fullUrl}`);
          } else {
            const errData = await upRes.json().catch(() => ({}));
            setTasks(prev => prev.map(t => t.hash === item.hash ? { ...t, status: 'error', error: 'Upload failed' } : t));
            addLog(`❌ [${uploadedCount}/${selectedTasks.length}] Upload failed for ${r2Key}: ${errData.error || upRes.statusText}`);
          }
        } catch (e: any) {
          setTasks(prev => prev.map(t => t.hash === item.hash ? { ...t, status: 'error', error: e.message } : t));
          addLog(`❌ [${uploadedCount}/${selectedTasks.length}] Upload error for ${r2Key}: ${e.message}`);
        }
      }
    }

    setIsUploading(false);
    setProgressModal(null);
    addLog(`✨ Cloudflare R2 Upload Completed for selected items!`);
  };

  return {
    isRunning,
    isCutting,
    isUploading,
    elapsedSec,
    activeTtsStatus,
    stopProcessing,
    requestTtsOnly,
    cutAudioSlices,
    uploadToR2,
  };
}
