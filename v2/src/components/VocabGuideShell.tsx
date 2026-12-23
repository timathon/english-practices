import { useState, useEffect, useRef, memo } from 'react'
import { Link } from 'react-router-dom'
import './VocabGuideShell.css'
import { audioCache } from '../lib/audioCache'
import { getAudioUrl } from '../lib/practiceAudio'
import { VocabTraceModal } from './VocabTraceModal'
import { VocabFlashcardModal } from './VocabFlashcardModal'
import { VocabDictationModal } from './VocabDictationModal'
import { VocabRecallModal } from './VocabRecallModal'
import { VocabStoryPromptModal } from './VocabStoryPromptModal'
import { VocabSongModal } from './VocabSongModal'
import { VocabMindmapModal } from './VocabMindmapModal'
import { VocabSyllableModal } from './VocabSyllableModal'
import { VocabHookSelector } from './VocabHookSelector'
import { fetchVocabHooks } from '../lib/vocabHookService'
import { authClient } from '../lib/auth'

function formatMeaning(item: any): string {
    if (!item || !item.meaning) return ''
    const meaning = String(item.meaning)
    const isPhrase = item.syllable_type === 'phrase' || (typeof item.word === 'string' && item.word.trim().includes(' '))
    if (isPhrase) {
        if (/^phr\.\s*/i.test(meaning)) {
            return meaning
        }
        if (/^phrase\b\s*/i.test(meaning)) {
            return meaning.replace(/^phrase\b\s*/i, 'phr. ')
        }
        // If it starts with a standard single-word POS prefix like "v. ", "n. ", "adj. ", etc., replace with "phr. "
        const posRegex = /^([a-zA-Z]+\.\s*(?:&|and)?\s*[a-zA-Z]*\.?\s*)/i
        if (posRegex.test(meaning)) {
            return meaning.replace(posRegex, 'phr. ')
        }
        return `phr. ${meaning}`
    }
    return meaning
}

function PopupCountdown({ seconds = 5 }: { seconds?: number }) {
    const [left, setLeft] = useState(seconds)
    useEffect(() => {
        setLeft(seconds)
        const id = setInterval(() => setLeft(p => Math.max(1, p - 1)), 1000)
        return () => clearInterval(id)
    }, [seconds])
    return <span className="vg-popup-countdown">{left}s</span>
}

interface MemoVocabCardProps {
    item: any
    isSelected: boolean
    isCurrentlyAutoPlaying: boolean
    isWordPlaying: boolean
    isSentencePlaying: boolean
    isSentenceCnVisible: boolean
    hideCN: boolean
    isCnRevealed: boolean
    isLoggedIn: boolean
    ceDiff: number
    ecDiff: number
    render: () => React.ReactNode
}

const MemoVocabCard = memo(
    function MemoVocabCard({ render }: MemoVocabCardProps) {
        return <>{render()}</>
    },
    (prev, next) =>
        prev.item === next.item &&
        prev.isSelected === next.isSelected &&
        prev.isCurrentlyAutoPlaying === next.isCurrentlyAutoPlaying &&
        prev.isWordPlaying === next.isWordPlaying &&
        prev.isSentencePlaying === next.isSentencePlaying &&
        prev.isSentenceCnVisible === next.isSentenceCnVisible &&
        prev.hideCN === next.hideCN &&
        prev.isCnRevealed === next.isCnRevealed &&
        prev.isLoggedIn === next.isLoggedIn &&
        prev.ceDiff === next.ceDiff &&
        prev.ecDiff === next.ecDiff
)

export function VocabGuideShell({ data, practiceId, textbook, unit }: any) {
    const isCf = data?.tts?.by === 'melotts';
    const [vocab, setVocab] = useState<any[]>([])
    const [sortMode, setSortMode] = useState<'default' | 'alpha' | 'difficulty'>('default')
    const [hideCN, setHideCN] = useState(true)
    const [forceShowCN, setForceShowCN] = useState<Set<number>>(new Set())
    const cnTimersRef = useRef<Record<number, ReturnType<typeof setTimeout>>>({})

    const [playingIndex, setPlayingIndex] = useState<number | null>(null)
    const [isAutoPlaying, setIsAutoPlaying] = useState(false)
    const [autoPlayingIndex, setAutoPlayingIndex] = useState<number | null>(null)
    const [selectedCardIndex, setSelectedCardIndex] = useState<number | null>(null)
    const autoPlayAbortRef = useRef<boolean>(false)
    const autoPlaySessionRef = useRef<number>(0)
    const currentAudioRef = useRef<HTMLAudioElement | null>(null)
    const cardRefs = useRef<Map<number, HTMLDivElement>>(new Map())
    const [printMode, setPrintMode] = useState<'guide' | 'test-sheet' | null>(null)
    const [showPrintModal, setShowPrintModal] = useState<false | 'main' | 'test-order'>(false)
    const [printTestWords, setPrintTestWords] = useState<{ c2e: any[]; e2c: any[] } | null>(null)
    const [visibleSentenceCn, setVisibleSentenceCn] = useState<Record<number, boolean>>({})
    const sentenceCnTimersRef = useRef<Record<number, any>>({})

    useEffect(() => {
        return () => {
            Object.values(sentenceCnTimersRef.current).forEach(clearTimeout)
        }
    }, [])

    // Modal Triggers
    const [showFlashcards, setShowFlashcards] = useState(false)
    const [showStoryPromptModal, setShowStoryPromptModal] = useState(false)
    const [showSongModal, setShowSongModal] = useState(false)
    const [showDictationModal, setShowDictationModal] = useState(false)
    const [showRecallModal, setShowRecallModal] = useState(false)
    const [showMindmapModal, setShowMindmapModal] = useState(false)
    const [showSyllableModal, setShowSyllableModal] = useState(false)
    const [traceList, setTraceList] = useState<any[] | null>(null)
    const [weights, setWeights] = useState<Record<string, number>>({})
    const [isLoggedIn, setIsLoggedIn] = useState(false)

    useEffect(() => {
        authClient.getSession().then(s => {
            setIsLoggedIn(!!s?.data?.user)
        })
    }, [])

    const shellRef = useRef<HTMLDivElement>(null)
    const weightsKey = `ep-vg-weights-${practiceId || textbook || 'default'}`

    const loadWeights = () => {
        try {
            const raw = localStorage.getItem(weightsKey)
            if (raw) return JSON.parse(raw)
        } catch (e) {
            console.error('Failed to load weights:', e)
        }
        return {}
    }

    const getWordWeight = (wordText: string, direction: 'cn2en' | 'en2cn' = 'cn2en'): number => {
        const base = wordText.trim().toLowerCase()
        const key = direction === 'en2cn' ? `${base}:en2cn` : base
        if (weights[key] !== undefined) return weights[key]
        return 3 // Default initial difficulty index is 3
    }

    const chunks: any[][] = []
    for (let i = 0; i < vocab.length; i += 10) {
        chunks.push(vocab.slice(i, i + 10))
    }

    useEffect(() => {
        const handleAfterPrint = () => {
            setPrintMode(null)
        }
        window.addEventListener('afterprint', handleAfterPrint)
        return () => {
            window.removeEventListener('afterprint', handleAfterPrint)
        }
    }, [])

    useEffect(() => {
        const originalStyle = {
            maxWidth: document.body.style.maxWidth,
            margin: document.body.style.margin,
            background: document.body.style.background,
            fontSize: document.body.style.fontSize,
            lineHeight: document.body.style.lineHeight,
            color: document.body.style.color,
            position: document.body.style.position,
            padding: document.body.style.padding,
            boxSizing: document.body.style.boxSizing
        }

        document.body.style.maxWidth = '800px'
        document.body.style.margin = '0 auto'
        document.body.style.background = '#fff'
        document.body.style.fontSize = '14px'
        document.body.style.lineHeight = '1.5'
        document.body.style.color = '#333'
        document.body.style.position = 'relative'
        document.body.style.padding = '15px'
        document.body.style.boxSizing = 'border-box'
        document.body.classList.add('vg-active')
        window.scrollTo(0, 0)

        const initialVocab = data.unit_vocabulary.map((v: any, i: number) => ({ ...v, originalIndex: i }))
        setVocab(initialVocab)

        // Batch prefetch community hooks for all words in this unit
        const wordList = initialVocab.map((v: any) => v.word).filter(Boolean)
        fetchVocabHooks(wordList)

        initialVocab.forEach((item: any) => {
            if (item.context_sentence && textbook) {
                audioCache.preloadAndSync(getAudioUrl(item.context_sentence, textbook, isCf))
            }
            if (item.word && textbook) {
                audioCache.preloadAndSync(getAudioUrl(item.word, textbook, isCf))
            }
        })

        setWeights(loadWeights())

        const handleWeightsUpdated = (e: Event) => {
            const detailKey = (e as CustomEvent<{ weightsKey?: string }>).detail?.weightsKey
            if (!detailKey || detailKey === weightsKey) {
                setWeights(loadWeights())
            }
        }
        const handleStorage = (e: StorageEvent) => {
            if (e.key === weightsKey) {
                setWeights(loadWeights())
            }
        }
        window.addEventListener('ep-weights-updated', handleWeightsUpdated)
        window.addEventListener('storage', handleStorage)

        return () => {
            window.removeEventListener('ep-weights-updated', handleWeightsUpdated)
            window.removeEventListener('storage', handleStorage)
            Object.assign(document.body.style, originalStyle)
            document.body.classList.remove('vg-active')
        }
    }, [data, practiceId, textbook, weightsKey, isCf])

    const toggleSort = () => {
        let nextMode: 'default' | 'alpha' | 'difficulty' = 'default'
        if (sortMode === 'default') nextMode = 'alpha'
        else if (sortMode === 'alpha') nextMode = 'difficulty'
        else nextMode = 'default'

        setSortMode(nextMode)
        const sorted = [...vocab].sort((a, b) => {
            if (nextMode === 'alpha') {
                return a.word.localeCompare(b.word)
            }
            if (nextMode === 'difficulty') {
                const ceA = getWordWeight(a.word, 'cn2en')
                const ecA = getWordWeight(a.word, 'en2cn')
                const ceB = getWordWeight(b.word, 'cn2en')
                const ecB = getWordWeight(b.word, 'en2cn')
                const maxA = Math.max(ceA, ecA)
                const maxB = Math.max(ceB, ecB)
                if (maxB !== maxA) {
                    return maxB - maxA // Highest CE/EC difficulty first
                }
                const sumA = ceA + ecA
                const sumB = ceB + ecB
                if (sumB !== sumA) {
                    return sumB - sumA
                }
                return a.word.localeCompare(b.word) // Then A-Z
            }
            return a.originalIndex - b.originalIndex
        })
        setVocab(sorted)
    }



    const playSingleAudio = (text: string): Promise<void> => {
        return new Promise(async (resolve) => {
            if (!textbook || autoPlayAbortRef.current) {
                resolve()
                return
            }
            try {
                const url = getAudioUrl(text, textbook, isCf)
                const blob = await audioCache.cacheAudio(url)
                if (autoPlayAbortRef.current) {
                    resolve()
                    return
                }
                if (blob) {
                    const audio = new Audio(URL.createObjectURL(blob))
                    currentAudioRef.current = audio
                    audio.onended = () => {
                        currentAudioRef.current = null
                        resolve()
                    }
                    audio.onerror = () => {
                        currentAudioRef.current = null
                        resolve()
                    }
                    audio.play().catch(() => resolve())
                } else {
                    resolve()
                }
            } catch (e) {
                console.error(e)
                resolve()
            }
        })
    }

    const waitDelay = (ms: number) => new Promise(res => setTimeout(res, ms))

    const stopAutoPlay = () => {
        autoPlayAbortRef.current = true
        if (currentAudioRef.current) {
            currentAudioRef.current.pause()
            currentAudioRef.current = null
        }
        setIsAutoPlaying(false)
        setAutoPlayingIndex(null)
    }

    const startAutoPlay = async (startFromIndex?: number) => {
        // If already playing and clicked play button without a specific target, stop
        if (isAutoPlaying && startFromIndex === undefined) {
            stopAutoPlay()
            return
        }

        // Interrupt any existing playback
        const sessionId = ++autoPlaySessionRef.current
        autoPlayAbortRef.current = true
        if (currentAudioRef.current) {
            currentAudioRef.current.pause()
            currentAudioRef.current.currentTime = 0
            currentAudioRef.current = null
        }

        // Tiny delay to ensure previous async loop terminates
        await waitDelay(50)
        if (autoPlaySessionRef.current !== sessionId) return

        autoPlayAbortRef.current = false
        setIsAutoPlaying(true)

        // Iterate through visible items in current vocab order
        const itemsToPlay = vocab

        const targetIndex = startFromIndex !== undefined ? startFromIndex : (selectedCardIndex ?? null)
        let startIndex = 0
        if (targetIndex !== null) {
            const foundIdx = itemsToPlay.findIndex(item => item.originalIndex === targetIndex)
            if (foundIdx !== -1) {
                startIndex = foundIdx
            }
        }

        for (let i = startIndex; i < itemsToPlay.length; i++) {
            if (autoPlayAbortRef.current) break
            const item = itemsToPlay[i]
            setAutoPlayingIndex(item.originalIndex)

            // Scroll card into view at a comfortable vertical position
            const cardEl = cardRefs.current.get(item.originalIndex)
            if (cardEl) {
                cardEl.scrollIntoView({ behavior: 'smooth', block: 'center' })
            }

            // Read word 1st time
            if (item.word) {
                await playSingleAudio(item.word)
                if (autoPlayAbortRef.current) break
                await waitDelay(500)
            }

            // Read word 2nd time
            if (item.word) {
                await playSingleAudio(item.word)
                if (autoPlayAbortRef.current) break
                await waitDelay(500)
            }

            // Read sentence 1 time
            if (item.context_sentence) {
                await playSingleAudio(item.context_sentence)
                if (autoPlayAbortRef.current) break
                await waitDelay(1000)
            }
        }

        if (!autoPlayAbortRef.current) {
            stopAutoPlay()
        }
    }

    // Cleanup audio on unmount
    useEffect(() => {
        return () => {
            autoPlayAbortRef.current = true
            if (currentAudioRef.current) {
                currentAudioRef.current.pause()
                currentAudioRef.current = null
            }
        }
    }, [])

    const playAudio = async (sentence: string, index: number) => {
        if (!textbook) return
        setPlayingIndex(index)
        const url = getAudioUrl(sentence, textbook, isCf)
        try {
            const blob = await audioCache.cacheAudio(url)
            if (blob) {
                const audio = new Audio(URL.createObjectURL(blob))
                audio.onended = () => setPlayingIndex(null)
                audio.onerror = () => setPlayingIndex(null)
                audio.play()
            } else {
                setPlayingIndex(null)
            }
        } catch (e) {
            console.error(e)
            setPlayingIndex(null)
        }
    }

    const handlePrint = () => {
        setShowPrintModal('main');
    };

    const triggerPrint = (mode: 'guide' | 'test-sheet', showChinese?: boolean, shuffleTestSheet = false) => {
        if (mode === 'guide' && showChinese !== undefined) {
            setHideCN(!showChinese);
        }
        if (mode === 'test-sheet') {
            if (shuffleTestSheet) {
                const shuffleArr = (list: any[]) => {
                    const arr = [...list];
                    for (let i = arr.length - 1; i > 0; i--) {
                        const j = Math.floor(Math.random() * (i + 1));
                        [arr[i], arr[j]] = [arr[j], arr[i]];
                    }
                    return arr;
                };
                setPrintTestWords({ c2e: shuffleArr(vocab), e2c: shuffleArr(vocab) });
            } else {
                setPrintTestWords(null);
            }
        }
        setPrintMode(mode);
        setShowPrintModal(false);
        setTimeout(() => {
            window.print();
        }, 150);
    };

    const scrollToTop = () => window.scrollTo({ top: 0, behavior: 'smooth' })
    const scrollToBottom = () => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'smooth' })

    const c2eWords = printTestWords ? printTestWords.c2e : vocab
    const e2cWords = printTestWords ? printTestWords.e2c : vocab

    return (
        <div className={`vg-shell ${printMode === 'test-sheet' ? 'vg-print-c2e-mode' : ''}`} ref={shellRef}>
            <style media="print">{`
                @page {
                    ${printMode === 'test-sheet' ? 'size: landscape;' : ''}
                    margin: 14mm 10mm 14mm 10mm;
                    @top-left {
                        content: "${(data?.level || `${textbook || ''} ${unit || ''}`).replace(/"/g, '\\"')}";
                        font-size: 9pt;
                        color: #64748b;
                        font-family: system-ui, sans-serif;
                    }
                    @top-right {
                        content: counter(page) " of " counter(pages);
                        font-size: 9pt;
                        color: #64748b;
                        font-family: system-ui, sans-serif;
                    }
                }
            `}</style>
            <table className="vg-print-table">
                <thead className="vg-print-header-group">
                    <tr>
                        <td>
                            <header className="vg-header-main">
                                <div className="vg-header-top">
                                    <Link to="/dashboard" state={{ textbook, unit }} className="vg-back-btn">🏠</Link>
                                    <h1>Vocabulary Guide</h1>
                                </div>
                                <h2>{data.level}</h2>
                                <span className="vg-print-page-num"></span>
                            </header>
                        </td>
                    </tr>
                </thead>
                <tbody>
                    <tr>
                        <td>
                            <div className="vg-stats-bar-wrapper">
                                <div className="vg-stats-bar-container">
                                    <div className="vg-stats-bar">
                                        <span>Total: <b>{vocab.length}</b></span>
                                        <div className="vg-stats-buttons">
                                            {data?.has_vocab_song && (
                                                <button className="vg-song-btn" onClick={() => setShowSongModal(true)} title="Vocab Song">🎵</button>
                                            )}
                                            <button className="vg-story-prompt-btn" onClick={() => setShowStoryPromptModal(true)} title="AI Story Prompt">🤖</button>
                                            <button className="vg-dictation-btn" onClick={() => setShowDictationModal(true)} title="Start Dictation">✍️</button>
                                            <button className="vg-recall-btn" onClick={() => setShowRecallModal(true)} title="Start Rapid Thinking Practice">💡</button>
                                            {data?.unit_vocabulary_mindmap && (
                                                <button className="vg-mindmap-btn" onClick={() => setShowMindmapModal(true)} title="Open Unit Vocabulary Mindmap">🌳</button>
                                            )}
                                            <button className="vg-syllable-btn" onClick={() => setShowSyllableModal(true)} title="Syllable Types Table">🔤</button>
                                        </div>
                                    </div>
                                    <div className="vg-stats-play-row">
                                        <button
                                            type="button"
                                            className={`vg-level-play-btn ${isAutoPlaying ? 'playing' : ''}`}
                                            onClick={() => startAutoPlay()}
                                            title={isAutoPlaying ? 'Stop Auto Play' : 'Play all words (Word x2, Sentence x1)'}
                                        >
                                            {isAutoPlaying ? '⏹️ Stop Playback' : '▶️ Play All'}
                                        </button>
                                    </div>
                                </div>
                            </div>

                            <div className="vg-controls-container desktop-only">
                                <button id="sort-toggle" onClick={toggleSort} className="vg-control-btn">
                                    <span>
                                        {sortMode === 'default' && 'Textbook Order'}
                                        {sortMode === 'alpha' && 'Sort A-Z'}
                                        {sortMode === 'difficulty' && 'Difficulty (High-Low)'}
                                    </span>
                                </button>
                                <button id="toggle-cn" onClick={() => setHideCN(!hideCN)} className="vg-control-btn">
                                    <span>{hideCN ? 'Show CN' : 'Hide CN'}</span>
                                </button>
                                <button id="print-btn" onClick={handlePrint} className="vg-control-btn">
                                    <span>Print 🖨️</span>
                                </button>
                            </div>

                            <div className="vg-grid">
                                {vocab.map((item) => {
                                    const isCurrentlyAutoPlaying = autoPlayingIndex === item.originalIndex
                                    const isSelected = selectedCardIndex === item.originalIndex

                                    const handleCardClick = () => {
                                        if (isAutoPlaying) {
                                            if (autoPlayingIndex !== item.originalIndex) {
                                                setSelectedCardIndex(item.originalIndex)
                                                startAutoPlay(item.originalIndex)
                                            }
                                        } else {
                                            setSelectedCardIndex(item.originalIndex)
                                        }
                                    }

                                    const ceDiff = getWordWeight(item.word, 'cn2en')
                                    const ecDiff = getWordWeight(item.word, 'en2cn')

                                    return (
                                        <MemoVocabCard
                                            key={item.originalIndex}
                                            item={item}
                                            isSelected={isSelected}
                                            isCurrentlyAutoPlaying={isCurrentlyAutoPlaying}
                                            isWordPlaying={playingIndex === item.originalIndex + 10000}
                                            isSentencePlaying={playingIndex === item.originalIndex}
                                            isSentenceCnVisible={!!visibleSentenceCn[item.originalIndex]}
                                            hideCN={hideCN}
                                            isCnRevealed={forceShowCN.has(item.originalIndex)}
                                            isLoggedIn={isLoggedIn}
                                            ceDiff={ceDiff}
                                            ecDiff={ecDiff}
                                            render={() => (
                                        <div
                                            ref={(el) => {
                                                if (el) cardRefs.current.set(item.originalIndex, el)
                                                else cardRefs.current.delete(item.originalIndex)
                                            }}
                                            onClick={handleCardClick}
                                            className={`vg-item ${isCurrentlyAutoPlaying ? 'is-auto-playing' : ''} ${isSelected && !isCurrentlyAutoPlaying ? 'is-selected' : ''}`}
                                        >
                                            <div className="vg-item-watermark">{item.originalIndex + 1}</div>
                                            <div className="vg-word-header">
                                                <h2 className="vg-word-title">
                                                    <span className="vg-word-num">{item.originalIndex + 1}. </span>
                                                    <span
                                                        className="vg-word-text"
                                                        onClick={() => setTraceList([item])}
                                                        title="Click to see stroke order"
                                                    >
                                                        {item.word}
                                                    </span>
                                                    <span className="vg-ipa-container">
                                                        {item.ipa && item.ipa !== 'none' && <span className="vg-ipa">{item.ipa}</span>}
                                                        {item.syllable_type && <span className="vg-syllable-print">{item.syllable_type.replace(/\s*\([^)]*\)/g, '').trim()}</span>}
                                                        <button
                                                            className={`vg-word-play-btn ${playingIndex === item.originalIndex + 10000 ? 'playing' : ''}`}
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                playAudio(item.word, item.originalIndex + 10000);
                                                            }}
                                                            title="Play word audio"
                                                        >
                                                            <svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z" /></svg>
                                                        </button>
                                                    </span>
                                                </h2>
                                                <div className="vg-item-actions">
                                                    {item.unit && <span className="vg-unit">Unit {item.unit}</span>}
                                                    {item.page_number && <span className="vg-page">P{item.page_number}</span>}
                                                    {(() => {
                                                        const ceDiff = getWordWeight(item.word, 'cn2en');
                                                        const ecDiff = getWordWeight(item.word, 'en2cn');
                                                        return (
                                                            <div className="vg-difficulty-stack">
                                                                <span className="vg-difficulty-print-badge">C{ceDiff}E{ecDiff}</span>
                                                                <span 
                                                                    className={`vg-difficulty-badge ${ceDiff >= 4 ? 'hard' : ceDiff <= 2 ? 'easy' : ''}`}
                                                                    title={`CE Difficulty Index: ${ceDiff}`}
                                                                >
                                                                    <span className="vg-difficulty-label">CE:</span>
                                                                    <b>{ceDiff}</b>
                                                                </span>
                                                                <span 
                                                                    className={`vg-difficulty-badge ${ecDiff >= 4 ? 'hard-en2cn' : ecDiff <= 2 ? 'easy' : ''}`}
                                                                    title={`EC Difficulty Index: ${ecDiff}`}
                                                                >
                                                                    <span className="vg-difficulty-label">EC:</span>
                                                                    <b>{ecDiff}</b>
                                                                </span>
                                                            </div>
                                                        );
                                                    })()}
                                                </div>
                                            </div>

                                            <div className="vg-details vg-meaning-row" onClick={() => {
                                                const idx = item.originalIndex
                                                if (cnTimersRef.current[idx]) {
                                                    clearTimeout(cnTimersRef.current[idx])
                                                    delete cnTimersRef.current[idx]
                                                }
                                                setForceShowCN(prev => {
                                                    const next = new Set(prev)
                                                    if (next.has(idx)) {
                                                        next.delete(idx)
                                                    } else {
                                                        next.add(idx)
                                                        cnTimersRef.current[idx] = setTimeout(() => {
                                                            setForceShowCN(cur => {
                                                                const updated = new Set(cur)
                                                                updated.delete(idx)
                                                                return updated
                                                            })
                                                            delete cnTimersRef.current[idx]
                                                        }, 5000)
                                                    }
                                                    return next
                                                })
                                            }}>
                                                <span className="vg-label">🇨🇳 中文释义:</span>
                                                <span className="vg-value">
                                                    {!hideCN ? formatMeaning(item) : forceShowCN.has(item.originalIndex) ? <span className="vg-meaning-cn-popup"><span>{formatMeaning(item)}</span><PopupCountdown /></span> : <span className="vg-placeholder">Click to show</span>}
                                                </span>
                                            </div>

                                            <div className="vg-details vg-syllable-row">
                                                <span className="vg-label">🎵 音节类型:</span>
                                                <span className="vg-value">{item.syllable_type}</span>
                                            </div>

                                            <div className="vg-details">
                                                <span className="vg-label">🔍 易混辨析:</span>
                                                <span className="vg-value">{item.comparison}</span>
                                            </div>

                                            <div className="vg-context">
                                                <button
                                                    className={`vg-play-btn ${playingIndex === item.originalIndex ? 'playing' : ''}`}
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        playAudio(item.context_sentence, item.originalIndex);
                                                    }}
                                                    disabled={playingIndex === item.originalIndex}
                                                >
                                                    <svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"></path></svg>
                                                </button>
                                                <div className="vg-context-body">
                                                    <span
                                                        className={`vg-sentence ${(item.context_sentence_cn || item.cn) ? 'has-translation' : ''}`}
                                                        onClick={(e) => {
                                                            const idx = item.originalIndex;
                                                            setSelectedCardIndex(idx);
                                                            if (!(item.context_sentence_cn || item.cn)) return;
                                                            e.stopPropagation();
                                                            setVisibleSentenceCn(prev => ({ ...prev, [idx]: true }));
                                                            if (sentenceCnTimersRef.current[idx]) {
                                                                clearTimeout(sentenceCnTimersRef.current[idx]);
                                                            }
                                                            sentenceCnTimersRef.current[idx] = setTimeout(() => {
                                                                setVisibleSentenceCn(prev => {
                                                                    const updated = { ...prev };
                                                                    delete updated[idx];
                                                                    return updated;
                                                                });
                                                            }, 5000);
                                                        }}
                                                        title={(item.context_sentence_cn || item.cn) ? "点击查看中文翻译 (显示5秒)" : undefined}
                                                    >
                                                        "{item.context_sentence}"
                                                    </span>
                                                    {(item.context_sentence_cn || item.cn) && visibleSentenceCn[item.originalIndex] && (
                                                        <div className="vg-sentence-cn-popup">
                                                            <span>🇨🇳 {item.context_sentence_cn || item.cn}</span>
                                                            <PopupCountdown />
                                                        </div>
                                                    )}
                                                </div>
                                            </div>

                                            <div className="vg-hook">
                                                <span className="vg-hook-label">🧠 核心记忆法:</span>
                                                <VocabHookSelector 
                                                    word={item.word} 
                                                    defaultHook={item.memorization_hook || item.hint || ''} 
                                                    isLoggedIn={isLoggedIn}
                                                    inlineDisplay={true}
                                                />
                                            </div>
                                        </div>
                                            )}
                                        />
                                    )
                                })}
                            </div>
                        </td>
                    </tr>
                </tbody>
            </table>

            <div className="vg-scroll-btns">
                <button className="vg-scroll-btn" onClick={scrollToTop}>▲</button>
                <button className="vg-scroll-btn" onClick={scrollToBottom}>▼</button>
            </div>

            <div className="vg-mobile-nav mobile-only">
                <button onClick={toggleSort} className="vg-mobile-btn">
                    <span>
                        {sortMode === 'default' && '↕️📖'}
                        {sortMode === 'alpha' && '↕️🔤'}
                        {sortMode === 'difficulty' && '↕️🔥'}
                    </span>
                    <small>
                        {sortMode === 'default' && 'Textbook Order'}
                        {sortMode === 'alpha' && 'A-Z'}
                        {sortMode === 'difficulty' && 'Difficulty (High-Low)'}
                    </small>
                </button>
                <button onClick={() => setHideCN(!hideCN)} className="vg-mobile-btn">
                    <span>{hideCN ? '㊙️' : '👁️'}</span>
                    <small>{hideCN ? 'Show CN' : 'Hide CN'}</small>
                </button>
                <button onClick={handlePrint} className="vg-mobile-btn">
                    <span>🖨️</span>
                    <small>Print</small>
                </button>
            </div>

            {/* Test Sheet Printable Document (Landscape, Foldable C2E + E2C) */}
            <div className="vg-c2e-print-doc">
                <div className="vg-test-sheet-spread">
                    <div className="vg-test-sheet-half vg-test-sheet-left">
                        <div className="vg-c2e-header">
                            <div className="vg-c2e-title-row">
                                <h1 className="vg-c2e-title">汉译英</h1>
                                <span className="vg-c2e-level">{data.level}</span>
                            </div>
                            <div className="vg-c2e-meta-row">
                                <span className="vg-c2e-meta-item">姓名: <span className="vg-c2e-meta-line"></span></span>
                                <span className="vg-c2e-meta-item">班级: <span className="vg-c2e-meta-line"></span></span>
                                <span className="vg-c2e-meta-item">得分: <span className="vg-c2e-meta-line short"></span> / {c2eWords.length}</span>
                            </div>
                        </div>
                        <div className="vg-c2e-grid">
                            {c2eWords.map((item, idx) => (
                                <div key={`c2e-${item.originalIndex ?? idx}`} className="vg-c2e-item">
                                    <span className="vg-c2e-num">{idx + 1}.</span>
                                    <span className="vg-c2e-meaning">{formatMeaning(item)}</span>
                                    <span className="vg-c2e-blank-line"></span>
                                </div>
                            ))}
                        </div>
                    </div>

                    <div className="vg-test-sheet-half vg-test-sheet-right">
                        <div className="vg-c2e-header">
                            <div className="vg-c2e-title-row">
                                <h1 className="vg-c2e-title">英译汉</h1>
                                <span className="vg-c2e-level">{data.level}</span>
                            </div>
                            <div className="vg-c2e-meta-row">
                                <span className="vg-c2e-meta-item">姓名: <span className="vg-c2e-meta-line"></span></span>
                                <span className="vg-c2e-meta-item">班级: <span className="vg-c2e-meta-line"></span></span>
                                <span className="vg-c2e-meta-item">得分: <span className="vg-c2e-meta-line short"></span> / {c2eWords.length}</span>
                            </div>
                        </div>
                        <div className="vg-c2e-grid">
                            {e2cWords.map((item, idx) => (
                                <div key={`e2c-${item.originalIndex ?? idx}`} className="vg-c2e-item">
                                    <span className="vg-c2e-num">{idx + 1}.</span>
                                    <span className="vg-c2e-meaning">{item.word}</span>
                                    <span className="vg-c2e-blank-line"></span>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            </div>

            {showPrintModal && (
                <div className="vg-modal-backdrop" onClick={() => setShowPrintModal(false)}>
                    <div className="vg-print-modal" onClick={(e) => e.stopPropagation()}>
                        <div className="vg-card-header">
                            <span className="vg-card-header-title">
                                {showPrintModal === 'main' ? '🖨️ Print Options' : '📝 Print Test Sheet'}
                            </span>
                            <button className="vg-modal-close-btn" onClick={() => setShowPrintModal(false)}>×</button>
                        </div>
                        {showPrintModal === 'main' ? (
                            <div className="vg-print-modal-actions">
                                <button className="vg-print-option-btn" onClick={() => triggerPrint('guide', true)}>
                                    <span>🃏 Print Card List</span>
                                    <small>打印词汇卡片列表</small>
                                </button>
                                <button className="vg-print-option-btn" onClick={() => setShowPrintModal('test-order')}>
                                    <span>📝 Print Test Sheet</span>
                                    <small>横版对折默写卷：左中译英 (C2E) + 右英译中 (E2C)</small>
                                </button>
                            </div>
                        ) : (
                            <div className="vg-print-modal-actions">
                                <p className="vg-print-modal-desc">Choose word order for the test sheet:</p>
                                <button className="vg-print-option-btn" onClick={() => triggerPrint('test-sheet', undefined, true)}>
                                    <span>🔀 Shuffle</span>
                                    <small>随机打乱顺序（中译英、英译中各自独立打乱）</small>
                                </button>
                                <button className="vg-print-option-btn" onClick={() => triggerPrint('test-sheet', undefined, false)}>
                                    <span>📋 In Vocab List Order</span>
                                    <small>按词汇表顺序</small>
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {showFlashcards && (
                <VocabFlashcardModal
                    vocab={vocab}
                    textbook={textbook}
                    practiceId={practiceId}
                    isCf={isCf}
                    onClose={() => setShowFlashcards(false)}
                />
            )}

            {showSongModal && (
                <VocabSongModal
                    isOpen={showSongModal}
                    vocabGuideId={practiceId}
                    vocab={vocab}
                    unitTitle={data?.level}
                    onClose={() => setShowSongModal(false)}
                />
            )}

            {showStoryPromptModal && (
                <VocabStoryPromptModal
                    vocab={vocab}
                    onClose={() => setShowStoryPromptModal(false)}
                />
            )}

            {showDictationModal && (
                <VocabDictationModal
                    vocab={vocab}
                    chunks={chunks}
                    textbook={textbook}
                    isCf={isCf}
                    onClose={() => setShowDictationModal(false)}
                />
            )}

            {showRecallModal && (
                <VocabRecallModal
                    vocab={vocab}
                    formatMeaning={formatMeaning}
                    textbook={textbook}
                    practiceId={practiceId}
                    isCf={isCf}
                    onClose={() => {
                        setShowRecallModal(false)
                        requestAnimationFrame(() => {
                            setWeights(loadWeights())
                        })
                    }}
                />
            )}

            {showMindmapModal && data?.unit_vocabulary_mindmap && (
                <VocabMindmapModal
                    tree={data.unit_vocabulary_mindmap}
                    title={`${data.title || 'Unit Vocabulary'} Mindmap`}
                    level={data.level}
                    textbook={textbook}
                    isCf={isCf}
                    onClose={() => setShowMindmapModal(false)}
                />
            )}

            {showSyllableModal && (
                <VocabSyllableModal
                    vocab={vocab}
                    level={data?.level}
                    onClose={() => setShowSyllableModal(false)}
                />
            )}

            {traceList && traceList.length > 0 && (
                <VocabTraceModal
                    vocabList={traceList}
                    startIndex={0}
                    onClose={() => setTraceList(null)}
                />
            )}
        </div>
    )
}
