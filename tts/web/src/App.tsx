import React, { useState, useEffect, useRef } from 'react';
import { Volume2, Sparkles, ChevronDown, ChevronUp, Headphones, Wand2, Scissors, Upload, Trash2, Loader2 } from 'lucide-react';
import { parseInputToTasks, md5, TaskItem } from './lib/parser';
import { extractTextsFromFiles } from './lib/fileImport';
import { detectSilences, AudioSilence } from './lib/audioCutter';
import { WaveformViewer } from './components/WaveformViewer';
import { getAllHistory, saveHistory, deleteHistory, getSetting, setSetting, migrateFromLocalStorage, HistoryRecord } from './lib/db';
import { API_BASE } from './lib/ttsApi';
import { AuthScreen } from './components/AuthScreen';
import { ProgressModal, ProgressModalData } from './components/ProgressModal';
import { ConfigPanel } from './components/ConfigPanel';
import { TaskQueueTable } from './components/TaskQueueTable';
import { useTtsWorkflow } from './hooks/useTtsWorkflow';

export default function App() {
  const [passcode, setPasscode] = useState('');
  const [isAuthed, setIsAuthed] = useState(false);
  const [authError, setAuthError] = useState('');

  const [bookName, setBookName] = useState('');
  const [bookError, setBookError] = useState('');
  const [rawInput, setRawInput] = useState('');
  const [model, setModel] = useState<'gemini-2.5-flash-preview-tts' | 'gemini-3.1-flash-tts-preview' | 'gemini-3.8-flash-lite-tts' | 'gemini-3.8-flash-tts'>('gemini-2.5-flash-preview-tts');
  const [voiceName, setVoiceName] = useState('Kore');
  const [keyType, setKeyType] = useState<'paid' | 'free' | 'custom'>('paid');
  const [customApiKey, setCustomApiKey] = useState('');
  const [batchMode, setBatchMode] = useState<'chars' | 'count'>('chars');
  const [batchCharLimit, setBatchCharLimit] = useState(300);
  const [batchSize, setBatchSize] = useState(10);
  const [silenceThresholdDb, setSilenceThresholdDb] = useState(-30);

  // Fold/Collapse Configuration after receiving audio or manually
  const [isConfigFolded, setIsConfigFolded] = useState(false);

  // History lists state (stored in IndexedDB)
  const [historyList, setHistoryList] = useState<HistoryRecord[]>([]);
  const [selectedHistoryId, setSelectedHistoryId] = useState<string>('');

  const [tasks, setTasks] = useState<TaskItem[]>([]);

  // Modal progress state for cutting and uploading
  const [progressModal, setProgressModal] = useState<ProgressModalData | null>(null);
  const [showGenerateModal, setShowGenerateModal] = useState(false);
  const [forceRegenerate, setForceRegenerate] = useState(false);

  // Active audio buffer from Gemini generation
  const [rawAudioBuffer, setRawAudioBuffer] = useState<AudioBuffer | null>(null);
  const [rawAudioSilences, setRawAudioSilences] = useState<AudioSilence[]>([]);
  const [activePlayRange, setActivePlayRange] = useState<{ start: number; end: number } | null>(null);
  const [lastEditedIndex, setLastEditedIndex] = useState<number | null>(null);

  const [logs, setLogs] = useState<string[]>([]);
  const [, setActiveAudioUrl] = useState<string | null>(null);
  const [editingOverrideIndex, setEditingOverrideIndex] = useState<number | null>(null);
  const [editingOverrideVal, setEditingOverrideVal] = useState<string>('');

  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const getAudioCtx = () => {
    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      audioCtxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    return audioCtxRef.current;
  };

  const addLog = (msg: string) => {
    const time = new Date().toLocaleTimeString();
    setLogs(prev => [`[${time}] ${msg}`, ...prev.slice(0, 100)]);
  };

  // Load IndexedDB data & settings on initial mount
  useEffect(() => {
    async function initDB() {
      await migrateFromLocalStorage();
      const records = await getAllHistory();
      setHistoryList(records);

      const savedPasscode = await getSetting<string>('tts_passcode', '');
      if (savedPasscode) {
        setPasscode(savedPasscode);
        fetch(`${API_BASE}/api/auth`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passcode: savedPasscode }),
        }).then(r => {
          if (r.ok) setIsAuthed(true);
        }).catch(() => {});
      }

      const savedApiKey = await getSetting<string>('tts_custom_api_key', '');
      if (savedApiKey) setCustomApiKey(savedApiKey);
    }
    initDB();
  }, []);

  const saveToHistory = async (book: string, input: string, count: number, currentTasks?: TaskItem[]) => {
    if (!input.trim() || count === 0) return;
    const title = input.trim().split('\n')[0].slice(0, 30);
    
    const overrides: Record<string, string> = {};
    const timestamps: Record<string, { start: number; end: number }> = {};
    const selectedMap: Record<string, boolean> = {};
    (currentTasks || tasks).forEach(t => {
      if (t.ttsOverrideText && t.ttsOverrideText.trim()) {
        overrides[t.hash] = t.ttsOverrideText.trim();
      }
      if (t.startTime !== undefined && t.endTime !== undefined) {
        timestamps[t.hash] = { start: t.startTime, end: t.endTime };
      }
      if (t.selected !== undefined) {
        selectedMap[t.hash] = t.selected;
      }
    });

    const newEntry: HistoryRecord = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: `${book.toUpperCase()} (${count} items) - ${title}`,
      book,
      timestamp: Date.now(),
      itemCount: count,
      rawInput: input,
      ttsOverrides: overrides,
      timestamps: timestamps,
      selectedMap: selectedMap,
    };

    await saveHistory(newEntry);
    const updated = [newEntry, ...historyList.filter(h => h.rawInput !== input)];
    setHistoryList(updated);
    setSelectedHistoryId(newEntry.id);
  };

  const loadHistoryItem = (id: string) => {
    setSelectedHistoryId(id);
    const found = historyList.find(h => h.id === id);
    if (found) {
      setBookName(found.book);
      setRawInput(found.rawInput);
      const parsed = parseInputToTasks(found.rawInput, found.book);
      
      parsed.forEach(t => {
        if (found.ttsOverrides?.[t.hash]) {
          t.ttsOverrideText = found.ttsOverrides[t.hash];
        }
        if (found.timestamps?.[t.hash]) {
          t.startTime = found.timestamps[t.hash].start;
          t.endTime = found.timestamps[t.hash].end;
        }
        if (found.selectedMap && found.selectedMap[t.hash] !== undefined) {
          t.selected = found.selectedMap[t.hash];
        } else {
          t.selected = true;
        }
      });

      setTasks(parsed);
      addLog(`Loaded history item from IndexedDB: "${found.name}" (${parsed.length} items).`);
    }
  };

  const toggleTaskSelection = async (index: number) => {
    const updated = tasks.map((t, idx) => {
      if (idx === index) {
        return { ...t, selected: t.selected === false ? true : false };
      }
      return t;
    });
    setTasks(updated);

    if (selectedHistoryId) {
      const found = historyList.find(h => h.id === selectedHistoryId);
      if (found) {
        const selectedMap: Record<string, boolean> = { ...(found.selectedMap || {}) };
        selectedMap[updated[index].hash] = updated[index].selected ?? true;
        const updatedRecord: HistoryRecord = { ...found, selectedMap };
        await saveHistory(updatedRecord);
        setHistoryList(prev => prev.map(h => h.id === selectedHistoryId ? updatedRecord : h));
      }
    }
  };

  const toggleAllSelection = async (select: boolean) => {
    const updated = tasks.map(t => ({ ...t, selected: select }));
    setTasks(updated);

    if (selectedHistoryId) {
      const found = historyList.find(h => h.id === selectedHistoryId);
      if (found) {
        const selectedMap: Record<string, boolean> = {};
        updated.forEach(t => {
          selectedMap[t.hash] = select;
        });
        const updatedRecord: HistoryRecord = { ...found, selectedMap };
        await saveHistory(updatedRecord);
        setHistoryList(prev => prev.map(h => h.id === selectedHistoryId ? updatedRecord : h));
      }
    }
  };

  const updateTaskTtsOverride = async (index: number, newTtsText: string) => {
    const updated = tasks.map((t, idx) => {
      if (idx === index) {
        return {
          ...t,
          ttsOverrideText: newTtsText.trim() ? newTtsText.trim() : undefined,
        };
      }
      return t;
    });
    setTasks(updated);

    if (selectedHistoryId) {
      const found = historyList.find(h => h.id === selectedHistoryId);
      if (found) {
        const overrides: Record<string, string> = { ...(found.ttsOverrides || {}) };
        const item = updated[index];
        if (item.ttsOverrideText) {
          overrides[item.hash] = item.ttsOverrideText;
        } else {
          delete overrides[item.hash];
        }
        const updatedRecord: HistoryRecord = { ...found, ttsOverrides: overrides };
        await saveHistory(updatedRecord);
        setHistoryList(prev => prev.map(h => h.id === selectedHistoryId ? updatedRecord : h));
      }
    }
  };

  const deleteHistoryItem = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    await deleteHistory(id);
    const updated = historyList.filter(h => h.id !== id);
    setHistoryList(updated);
    if (selectedHistoryId === id) {
      setSelectedHistoryId('');
    }
    addLog('Removed list from IndexedDB.');
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    try {
      const res = await fetch(`${API_BASE}/api/auth`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode }),
      });
      if (res.ok) {
        await setSetting('tts_passcode', passcode);
        setIsAuthed(true);
        addLog('Logged in successfully. Saved passcode to IndexedDB.');
      } else {
        setAuthError('Incorrect passcode');
      }
    } catch (err: any) {
      setAuthError(`Connection error: ${err.message}`);
    }
  };

  const startNewTask = () => {
    setBookName('');
    setBookError('');
    setRawInput('');
    setTasks([]);
    setRawAudioBuffer(null);
    setRawAudioSilences([]);
    setActivePlayRange(null);
    setLastEditedIndex(null);
    setSelectedHistoryId('');
    setIsConfigFolded(false);
    addLog('✨ Started a fresh new task. Book Key cleared.');
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    addLog(`📂 Reading and extracting audio texts...`);
    const { detectedBook, sentences: finalSentences, validFileCount } = await extractTextsFromFiles(files, addLog);

    if (validFileCount === 0) {
      addLog(`⚠️ No practice JSON or text files found in selection.`);
      return;
    }

    const currentBook = detectedBook || bookName;
    if (detectedBook) {
      setBookName(detectedBook);
      setBookError('');
      addLog(`🏷️ Auto-detected Book Key: "${detectedBook}"`);
    }

    const combinedText = finalSentences.join('\n');
    setRawInput(combinedText);

    if (!currentBook.trim()) {
      setBookError('Please enter a Book Key (e.g. a6a, a4a, sa1)');
      addLog(`📋 Extracted ${finalSentences.length} items. Please enter a Book Key and click "Parse Items".`);
      return;
    }

    const tasksList: TaskItem[] = finalSentences.map(s => ({
      text: s,
      hash: md5(s),
      book: currentBook.trim().toLowerCase(),
      status: 'pending',
      selected: true
    }));

    setTasks(tasksList);
    setLastEditedIndex(null);
    saveToHistory(currentBook.trim().toLowerCase(), combinedText, tasksList.length, tasksList);
    addLog(`✨ Extracted ${tasksList.length} unique audio items from ${validFileCount} file(s) for book "${currentBook.toLowerCase()}".`);
    
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (folderInputRef.current) folderInputRef.current.value = '';
  };


  const handleParse = () => {
    setBookError('');
    if (!bookName.trim()) {
      setBookError('Book Key is required (e.g. a4a, sa1, raz-b)');
      addLog('⚠️ Please enter a Book Key before parsing.');
      return;
    }
    const parsed = parseInputToTasks(rawInput, bookName.trim().toLowerCase());
    setTasks(parsed);
    setLastEditedIndex(null);
    saveToHistory(bookName.trim().toLowerCase(), rawInput, parsed.length);
    addLog(`Parsed ${parsed.length} items for book "${bookName.trim().toLowerCase()}". Saved to history.`);
  };

  const playAudio = (url: string) => {
    if (audioPlayerRef.current) {
      audioPlayerRef.current.src = url;
      audioPlayerRef.current.play();
      setActiveAudioUrl(url);
    }
  };

  const updateTaskTime = (index: number, field: 'startTime' | 'endTime', value: number) => {
    setLastEditedIndex(index);
    setTasks(prev => prev.map((t, idx) => idx === index ? { ...t, [field]: value } : t));
  };

  const previewInterval = (start: number, end: number) => {
    if (!rawAudioBuffer) return;
    setActivePlayRange({ start, end });
  };

  const analyzeAudioForward = () => {
    if (!rawAudioBuffer || tasks.length === 0) return;

    const silences = rawAudioSilences.length > 0 
      ? rawAudioSilences 
      : detectSilences(rawAudioBuffer, silenceThresholdDb, 0.4);
    
    setRawAudioSilences(silences);

    const fromIndex = lastEditedIndex !== null && lastEditedIndex >= 0 && lastEditedIndex < tasks.length 
      ? lastEditedIndex 
      : 0;

    const targetBatch = tasks[fromIndex]?.batchIndex;

    // Find batch boundary: first and last item indices with this batchIndex
    let batchStartIndex = 0;
    let batchEndIndex = tasks.length - 1;

    if (targetBatch !== undefined) {
      for (let i = 0; i < tasks.length; i++) {
        if (tasks[i].batchIndex === targetBatch) {
          batchStartIndex = i;
          break;
        }
      }
      for (let i = tasks.length - 1; i >= 0; i--) {
        if (tasks[i].batchIndex === targetBatch) {
          batchEndIndex = i;
          break;
        }
      }
    }

    const startFromTime = (fromIndex === batchStartIndex && lastEditedIndex === null) 
      ? (tasks[batchStartIndex]?.startTime ?? 0)
      : (tasks[fromIndex]?.endTime ?? tasks[fromIndex]?.startTime ?? 0);

    const batchUpperBound = tasks[batchEndIndex]?.endTime ?? rawAudioBuffer.duration;

    const subsequentSilences = silences
      .filter(s => s.start >= startFromTime - 0.05 && s.end <= batchUpperBound + 0.1)
      .map(s => ({ ...s, duration: s.end - s.start }))
      .sort((a, b) => a.start - b.start);

    const startIndexToUpdate = (fromIndex === batchStartIndex && lastEditedIndex === null) ? batchStartIndex : fromIndex + 1;
    const itemsToUpdateCount = Math.max(0, batchEndIndex - startIndexToUpdate + 1);

    addLog(`🔍 Analyzing audio for Batch ${targetBatch !== undefined ? targetBatch : 'All'} (items #${startIndexToUpdate + 1}..#${batchEndIndex + 1}, ${startFromTime.toFixed(2)}s..${batchUpperBound.toFixed(2)}s). Found ${subsequentSilences.length} gap(s) for ${itemsToUpdateCount} item(s)...`);

    let currentAnchor = startFromTime;
    const updated = [...tasks];
    let sIdx = 0;

    for (let i = startIndexToUpdate; i <= batchEndIndex; i++) {
      while (sIdx < subsequentSilences.length && subsequentSilences[sIdx].start < currentAnchor + 0.25) {
        sIdx++;
      }

      let nextEnd: number;
      if (sIdx < subsequentSilences.length && i < batchEndIndex) {
        const s = subsequentSilences[sIdx];
        nextEnd = (s.start + s.end) / 2;
        sIdx++;
      } else {
        nextEnd = (i === batchEndIndex) ? batchUpperBound : Math.min(batchUpperBound, currentAnchor + 5);
      }

      updated[i] = {
        ...updated[i],
        startTime: parseFloat(currentAnchor.toFixed(2)),
        endTime: parseFloat(nextEnd.toFixed(2)),
      };
      currentAnchor = nextEnd;
    }

    setTasks(updated);
    addLog(`✅ Audio analysis completed for Batch ${targetBatch !== undefined ? targetBatch : 'All'}. Items #${startIndexToUpdate + 1} to #${batchEndIndex + 1} realigned.`);
  };

  // Step 1: Request TTS Audio & Calculate Initial Cut Boundaries
  const {
    isRunning,
    isCutting,
    isUploading,
    elapsedSec,
    activeTtsStatus,
    stopProcessing,
    requestTtsOnly,
    cutAudioSlices,
    uploadToR2,
  } = useTtsWorkflow({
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
  });

  const handleGenerateClick = () => {
    setForceRegenerate(false);
    setShowGenerateModal(true);
  };

  if (!isAuthed) {
    return (
      <AuthScreen
        passcode={passcode}
        setPasscode={setPasscode}
        authError={authError}
        handleLogin={handleLogin}
      />
    );
  }

  const selectedCount = tasks.filter(t => t.selected !== false).length;

  return (
    <div style={{ maxWidth: '1440px', margin: '0 auto', padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Top Header */}
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-card)', padding: '1rem 1.5rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div style={{ padding: '0.5rem', background: 'var(--accent-primary)', borderRadius: 'var(--radius-sm)', color: '#fff' }}>
            <Volume2 size={24} />
          </div>
          <div>
            <h1 style={{ fontSize: '1.25rem', fontWeight: '800' }}>Cloudflare TTS Studio</h1>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Gemini Flash TTS • Interactive Waveform Slicing • Direct R2 Cloud Upload</p>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <button
            onClick={startNewTask}
            style={{
              padding: '0.45rem 0.9rem',
              background: 'rgba(59,130,246,0.15)',
              border: '1px solid rgba(59,130,246,0.4)',
              borderRadius: 'var(--radius-sm)',
              fontSize: '0.8rem',
              fontWeight: '600',
              color: 'var(--accent-primary)',
              display: 'flex',
              alignItems: 'center',
              gap: '0.35rem',
              cursor: 'pointer'
            }}
          >
            <Sparkles size={14} /> New Task
          </button>
          <button
            onClick={() => setIsConfigFolded(prev => !prev)}
            style={{
              padding: '0.45rem 0.8rem',
              background: 'var(--bg-input)',
              border: '1px solid var(--border)',
              borderRadius: 'var(--radius-sm)',
              fontSize: '0.8rem',
              color: 'var(--text-primary)',
              display: 'flex',
              alignItems: 'center',
              gap: '0.3rem'
            }}
          >
            {isConfigFolded ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
            {isConfigFolded ? 'Expand Configuration' : 'Fold Configuration'}
          </button>
          <button onClick={() => setIsAuthed(false)} style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>Lock</button>
        </div>
      </header>

      {/* Main Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: isConfigFolded ? '1fr' : '420px 1fr', gap: '1.5rem', transition: 'grid-template-columns 0.3s ease' }}>
        {/* Left Control Panel */}
        <ConfigPanel
          isFolded={isConfigFolded}
          onToggleFold={() => setIsConfigFolded(true)}
          bookName={bookName}
          setBookName={setBookName}
          bookError={bookError}
          setBookError={setBookError}
          keyType={keyType}
          setKeyType={setKeyType}
          voiceName={voiceName}
          setVoiceName={setVoiceName}
          customApiKey={customApiKey}
          setCustomApiKey={setCustomApiKey}
          batchMode={batchMode}
          setBatchMode={setBatchMode}
          batchCharLimit={batchCharLimit}
          setBatchCharLimit={setBatchCharLimit}
          batchSize={batchSize}
          setBatchSize={setBatchSize}
          model={model}
          setModel={setModel}
          silenceThresholdDb={silenceThresholdDb}
          setSilenceThresholdDb={setSilenceThresholdDb}
          historyList={historyList}
          selectedHistoryId={selectedHistoryId}
          loadHistoryItem={loadHistoryItem}
          deleteHistoryItem={deleteHistoryItem}
          fileInputRef={fileInputRef}
          folderInputRef={folderInputRef}
          handleFilesSelected={handleFilesSelected}
          rawInput={rawInput}
          setRawInput={setRawInput}
          handleParse={handleParse}
          handleClearAll={() => { setTasks([]); setRawInput(''); setRawAudioBuffer(null); }}
          tasksCount={tasks.filter(t => t.selected !== false).length}
          isRunning={isRunning}
          elapsedSec={elapsedSec}
          requestTtsOnly={handleGenerateClick}
          stopProcessing={stopProcessing}
        />

        {/* Right Task, Waveform & Cutter Viewer */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Waveform Visualization & Master Audio Controls */}
          {rawAudioBuffer && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Headphones size={20} color="var(--accent-primary)" />
                  <h2 style={{ fontSize: '1.05rem', fontWeight: '700' }}>Master Audio Waveform</h2>
                </div>
                {/* Action buttons: Analyze, Cut & Upload */}
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <button
                    onClick={analyzeAudioForward}
                    title={lastEditedIndex !== null ? `Recalculate and realign timestamps after item #${lastEditedIndex + 1}` : 'Recalculate timestamps for all items'}
                    style={{
                      padding: '0.5rem 1rem',
                      background: 'rgba(99, 102, 241, 0.2)',
                      border: '1px solid rgba(99, 102, 241, 0.5)',
                      color: '#a5b4fc',
                      borderRadius: 'var(--radius-sm)',
                      fontWeight: '700',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      fontSize: '0.85rem',
                      cursor: 'pointer'
                    }}
                  >
                    <Wand2 size={16} />
                    {lastEditedIndex !== null ? `Analyze Audio (from #${lastEditedIndex + 1})` : 'Analyze Audio'}
                  </button>

                  <button
                    onClick={cutAudioSlices}
                    disabled={isCutting || selectedCount === 0}
                    style={{
                      padding: '0.5rem 1rem',
                      background: 'var(--accent-amber)',
                      color: '#000',
                      borderRadius: 'var(--radius-sm)',
                      fontWeight: '700',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      fontSize: '0.85rem',
                      opacity: (isCutting || selectedCount === 0) ? 0.6 : 1,
                      cursor: (isCutting || selectedCount === 0) ? 'not-allowed' : 'pointer'
                    }}
                  >
                    <Scissors size={16} />
                    {isCutting 
                      ? 'Cutting...' 
                      : `Cut Audio (${selectedCount})`}
                  </button>

                  <button
                    onClick={uploadToR2}
                    disabled={isUploading || selectedCount === 0}
                    style={{
                      padding: '0.5rem 1rem',
                      background: 'var(--accent-emerald)',
                      color: '#fff',
                      borderRadius: 'var(--radius-sm)',
                      fontWeight: '700',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.4rem',
                      fontSize: '0.85rem',
                      opacity: (isUploading || selectedCount === 0) ? 0.6 : 1,
                      cursor: (isUploading || selectedCount === 0) ? 'not-allowed' : 'pointer'
                    }}
                  >
                    <Upload size={16} />
                    {isUploading 
                      ? 'Uploading to R2...' 
                      : `Upload (${selectedCount}) to R2`}
                  </button>
                </div>
              </div>

              <WaveformViewer
                audioBuffer={rawAudioBuffer}
                silences={rawAudioSilences}
                itemCuts={tasks.map(t => ({
                  start: t.startTime ?? 0,
                  end: t.endTime ?? 0,
                  text: t.text,
                  hash: t.hash,
                }))}
                activePlayRange={activePlayRange}
              />
            </div>
          )}

          {/* Task Status Table */}
          <TaskQueueTable
            tasks={tasks}
            rawAudioBuffer={rawAudioBuffer}
            toggleAllSelection={toggleAllSelection}
            toggleTaskSelection={toggleTaskSelection}
            updateTaskTime={updateTaskTime}
            updateTaskTtsOverride={updateTaskTtsOverride}
            previewInterval={previewInterval}
            playAudio={playAudio}
            editingOverrideIndex={editingOverrideIndex}
            setEditingOverrideIndex={setEditingOverrideIndex}
            editingOverrideVal={editingOverrideVal}
            setEditingOverrideVal={setEditingOverrideVal}
            requestTtsOnly={handleGenerateClick}
            isRunning={isRunning}
          />

          {/* Activity Console */}
          <div style={{ background: 'var(--bg-card)', padding: '1rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--border)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <h3 style={{ fontSize: '0.85rem', fontWeight: '700', margin: 0, color: 'var(--text-secondary)' }}>Activity Log</h3>
                {activeTtsStatus && (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.3rem',
                      padding: '0.15rem 0.5rem',
                      fontSize: '0.72rem',
                      fontWeight: '600',
                      borderRadius: '12px',
                      background: 'rgba(245, 158, 11, 0.15)',
                      color: '#f59e0b',
                      border: '1px solid rgba(245, 158, 11, 0.3)',
                      fontFamily: 'var(--font-mono)',
                      animation: 'pulse 1.5s infinite ease-in-out'
                    }}
                  >
                    <Loader2 size={11} className="spin" />
                    {activeTtsStatus}
                  </span>
                )}
              </div>
              {logs.length > 0 && (
                <button
                  onClick={() => setLogs([])}
                  title="Clear all logs"
                  style={{
                    padding: '0.2rem 0.5rem',
                    background: 'rgba(244, 63, 94, 0.1)',
                    border: '1px solid rgba(244, 63, 94, 0.25)',
                    borderRadius: '4px',
                    color: 'var(--accent-rose)',
                    fontSize: '0.72rem',
                    fontWeight: '600',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.25rem',
                    cursor: 'pointer'
                  }}
                >
                  <Trash2 size={11} /> Clear
                </button>
              )}
            </div>
            <div style={{ height: '120px', overflowY: 'auto', background: 'var(--bg-main)', padding: '0.5rem', borderRadius: 'var(--radius-sm)', fontFamily: 'var(--font-mono)', fontSize: '0.75rem', color: 'var(--text-muted)' }}>
              {logs.length === 0 ? (
                <div style={{ color: 'var(--text-muted)', fontStyle: 'italic', padding: '0.5rem 0' }}>No activity logs yet.</div>
              ) : (
                logs.map((log, i) => <div key={i}>{log}</div>)
              )}
            </div>
          </div>
        </div>
      </div>

      <audio ref={audioPlayerRef} style={{ display: 'none' }} />

      {/* Progress Modal */}
      {progressModal && <ProgressModal modal={progressModal} />}

      {/* Generate Audio Confirmation Modal */}
      {showGenerateModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.75)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 50,
            padding: '1rem',
          }}
        >
          <div
            className="glass-panel"
            style={{
              maxWidth: '440px',
              width: '100%',
              padding: '1.5rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '1.25rem',
            }}
          >
            <div>
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700, color: '#f8fafc' }}>
                Generate Audio
              </h3>
              <p style={{ margin: '0.35rem 0 0', fontSize: '0.85rem', color: '#94a3b8' }}>
                Choose how to handle items that already have audio in Cloudflare R2:
              </p>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '0.75rem',
                  padding: '0.85rem',
                  borderRadius: '0.6rem',
                  border: `1px solid ${!forceRegenerate ? '#3b82f6' : 'rgba(148, 163, 184, 0.2)'}`,
                  background: !forceRegenerate ? 'rgba(59, 130, 246, 0.12)' : 'rgba(15, 23, 42, 0.4)',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="radio"
                  name="generateMode"
                  checked={!forceRegenerate}
                  onChange={() => setForceRegenerate(false)}
                  style={{ marginTop: '0.2rem' }}
                />
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.9rem', color: '#f1f5f9' }}>
                    Keep Existing Audio (Default)
                  </div>
                  <div style={{ fontSize: '0.8rem', color: '#94a3b8', marginTop: '0.2rem' }}>
                    Check Cloudflare R2 and skip items that already have audio.
                  </div>
                </div>
              </label>

              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '0.75rem',
                  padding: '0.85rem',
                  borderRadius: '0.6rem',
                  border: `1px solid ${forceRegenerate ? '#f59e0b' : 'rgba(148, 163, 184, 0.2)'}`,
                  background: forceRegenerate ? 'rgba(245, 158, 11, 0.12)' : 'rgba(15, 23, 42, 0.4)',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="radio"
                  name="generateMode"
                  checked={forceRegenerate}
                  onChange={() => setForceRegenerate(true)}
                  style={{ marginTop: '0.2rem' }}
                />
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.9rem', color: '#f1f5f9' }}>
                    Force Regenerate
                  </div>
                  <div style={{ fontSize: '0.8rem', color: '#94a3b8', marginTop: '0.2rem' }}>
                    Ignore existing R2 audio and regenerate TTS for all selected items.
                  </div>
                </div>
              </label>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.25rem' }}>
              <button
                onClick={() => setShowGenerateModal(false)}
                style={{
                  padding: '0.5rem 1rem',
                  borderRadius: '0.5rem',
                  border: '1px solid rgba(148, 163, 184, 0.3)',
                  background: 'transparent',
                  color: '#cbd5e1',
                  cursor: 'pointer',
                  fontSize: '0.85rem',
                  fontWeight: 500,
                }}
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  setShowGenerateModal(false);
                  requestTtsOnly(forceRegenerate);
                }}
                style={{
                  padding: '0.5rem 1.1rem',
                  borderRadius: '0.5rem',
                  border: 'none',
                  background: forceRegenerate ? '#f59e0b' : '#3b82f6',
                  color: '#fff',
                  cursor: 'pointer',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                }}
              >
                Start Generation
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
