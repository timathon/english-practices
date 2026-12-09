import { useState, useEffect, useRef, useCallback } from 'react'
import { audioCache } from '../lib/audioCache'
import { getAudioUrl, shuffle } from '../lib/practiceAudio'
import { AnimatedWordSVG } from './VocabTraceModal'
import './VocabMasterShell.css'
import { VocabHookSelector } from './VocabHookSelector'
import { fetchVocabHooks } from '../lib/vocabHookService'
import { authClient } from '../lib/auth'
import {
    loadLocalWeights,
    saveLocalWeights,
    syncWeightsFromRemote,
    queueRemoteWeightSync,
    flushPendingWeightSync,
} from '../lib/difficultyWeightService'

type RecallDirection = 'cn2en' | 'en2cn'
type RecallMode = 'mixed' | RecallDirection

interface VocabRecallModalProps {
    vocab: any[]
    formatMeaning?: (item: any) => string
    practiceId?: string
    textbook?: string
    isCf?: boolean
    onClose: () => void
}

export function VocabRecallModal({
    vocab,
    formatMeaning,
    practiceId,
    textbook,
    isCf,
    onClose,
}: VocabRecallModalProps) {
    const [deck, setDeck] = useState<any[]>([])
    const [originalDeckLength, setOriginalDeckLength] = useState(0)
    const [currentIndex, setCurrentIndex] = useState(0)
    const [isRevealed, setIsRevealed] = useState(false)
    const [timeLeft, setTimeLeft] = useState(10)
    const [isFinished, setIsFinished] = useState(false)
    const [playingTarget, setPlayingTarget] = useState<'word' | 'sentence' | null>(null)
    const [isRateLocked, setIsRateLocked] = useState(false)
    const [isShowNowLocked, setIsShowNowLocked] = useState(false)
    const [showNextBtn, setShowNextBtn] = useState(false)
    const [weightDeltaAnim, setWeightDeltaAnim] = useState<number | null>(null)
    const [showHintModal, setShowHintModal] = useState(false)
    const [hintTimeLeft, setHintTimeLeft] = useState(5)
    const [isClosing, setIsClosing] = useState(false)
    const [weights, setWeights] = useState<Record<string, number>>({})
    const [showSentenceCn, setShowSentenceCn] = useState(false)
    const [highlightContext, setHighlightContext] = useState(false)
    const [isLoggedIn, setIsLoggedIn] = useState(false)
    const [recallMode, setRecallMode] = useState<RecallMode>('mixed')
    const sentenceCnTimerRef = useRef<any>(null)

    useEffect(() => {
        authClient.getSession().then(s => {
            setIsLoggedIn(!!s?.data?.user)
        })
    }, [])

    useEffect(() => {
        if (!vocab || vocab.length === 0) return
        const words = vocab.map((v: any) => v.word).filter(Boolean)
        fetchVocabHooks(words)
    }, [vocab])
    const highlightTimerRef = useRef<any>(null)

    const weightsKey = `ep-vg-weights-${practiceId || textbook || 'default'}`

    const loadWeights = useCallback((): Record<string, number> => {
        return loadLocalWeights(weightsKey)
    }, [weightsKey])

    const getWeightKey = useCallback((wordText: string, direction: RecallDirection = 'cn2en'): string => {
        const base = wordText.trim().toLowerCase()
        return direction === 'en2cn' ? `${base}:en2cn` : base
    }, [])

    const getWordWeight = useCallback((wordText: string, direction: RecallDirection = 'cn2en', currentWeightsMap: Record<string, number> = weights): number => {
        const key = getWeightKey(wordText, direction)
        if (currentWeightsMap[key] !== undefined) return currentWeightsMap[key]
        return 3 // Default initial index is 3
    }, [weights, getWeightKey])

    const timerRef = useRef<any>(null)
    const rateLockTimerRef = useRef<any>(null)
    const weightAnimTimerRef = useRef<any>(null)
    const hintIntervalRef = useRef<any>(null)
    const audioRef = useRef<HTMLAudioElement | null>(null)
    const isEditingHintRef = useRef<boolean>(false)

    const forceResetHint = useCallback(() => {
        isEditingHintRef.current = false
        setShowHintModal(false)
        setIsClosing(false)
        if (hintIntervalRef.current) {
            clearInterval(hintIntervalRef.current)
            hintIntervalRef.current = null
        }
    }, [])

    const closeHintModal = useCallback(() => {
        if (isEditingHintRef.current) return
        setShowHintModal(prev => {
            if (!prev) return false
            setIsClosing(true)
            setTimeout(() => {
                setShowHintModal(false)
                setIsClosing(false)
                if (hintIntervalRef.current) {
                    clearInterval(hintIntervalRef.current)
                    hintIntervalRef.current = null
                }
            }, 200)
            return prev
        })
    }, [])

    const startHintCountdown = useCallback((initialSeconds: number = 5) => {
        if (hintIntervalRef.current) clearInterval(hintIntervalRef.current)
        setHintTimeLeft(initialSeconds)
        let secondsLeft = initialSeconds
        hintIntervalRef.current = setInterval(() => {
            if (isEditingHintRef.current) return
            secondsLeft -= 1
            setHintTimeLeft(secondsLeft)
            if (secondsLeft <= 0) {
                closeHintModal()
            }
        }, 1000)
    }, [closeHintModal])

    const handleShowHint = useCallback(() => {
        setIsClosing(false)
        setShowHintModal(true)
        isEditingHintRef.current = false
        startHintCountdown(5)
    }, [startHintCountdown])

    const handlePauseHintCountdown = useCallback(() => {
        isEditingHintRef.current = true
        if (hintIntervalRef.current) {
            clearInterval(hintIntervalRef.current)
            hintIntervalRef.current = null
        }
    }, [])

    const handleResumeHintCountdown = useCallback(() => {
        isEditingHintRef.current = false
        // Restart countdown with fresh 5 seconds after user finishes editing/selecting
        startHintCountdown(5)
    }, [startHintCountdown])

    const initDeck = useCallback((mode: RecallMode = recallMode) => {
        const loadedWeights = loadWeights()
        setWeights(loadedWeights)

        const activeDeck = [...vocab]
        // Assign direction per card and shuffle first, then sort by weight descending so ties remain randomly distributed
        const withDirection = activeDeck.map(item => ({
            ...item,
            direction: (mode === 'mixed' ? (Math.random() < 0.5 ? 'cn2en' : 'en2cn') : mode) as RecallDirection,
        }))
        const shuffled = shuffle(withDirection)
        shuffled.sort((a, b) => {
            const wA = getWordWeight(a.word, a.direction, loadedWeights)
            const wB = getWordWeight(b.word, b.direction, loadedWeights)
            return wB - wA
        })

        setDeck(shuffled)
        setOriginalDeckLength(shuffled.length)
        setCurrentIndex(0)
        setIsRevealed(false)
        setShowNextBtn(false)
        setTimeLeft(10)
        setIsFinished(false)
    }, [vocab, loadWeights, recallMode, getWordWeight])

    useEffect(() => {
        initDeck()
        syncWeightsFromRemote(weightsKey).then(merged => {
            if (merged) setWeights(merged)
        })

        // Pre-load and save all audio files to IndexedDB for seamless Rapid Thinking practice
        if (textbook && vocab && vocab.length > 0) {
            for (const item of vocab) {
                if (item?.word) {
                    const url = getAudioUrl(item.word, textbook, isCf)
                    if (url) {
                        audioCache.preloadAndSync(url)
                    }
                }
            }
        }

        return () => {
            if (timerRef.current) clearInterval(timerRef.current)
            if (rateLockTimerRef.current) clearTimeout(rateLockTimerRef.current)
            if (weightAnimTimerRef.current) clearTimeout(weightAnimTimerRef.current)
            if (hintIntervalRef.current) clearInterval(hintIntervalRef.current)
            if (audioRef.current) audioRef.current.pause()
        }
    }, [])

    const playWordAudio = useCallback(async (wordText: string, target: 'word' | 'sentence' = 'word') => {
        if (!textbook) return
        setPlayingTarget(target)
        const url = getAudioUrl(wordText, textbook, isCf)
        try {
            const blob = await audioCache.cacheAudio(url)
            if (blob) {
                if (audioRef.current) {
                    audioRef.current.pause()
                }
                const objectUrl = URL.createObjectURL(blob)
                const audio = new Audio(objectUrl)
                audioRef.current = audio
                const cleanup = () => {
                    URL.revokeObjectURL(objectUrl)
                    setPlayingTarget(null)
                }
                audio.onended = cleanup
                audio.onerror = cleanup
                audio.play().catch(cleanup)
            } else {
                setPlayingTarget(null)
            }
        } catch (e) {
            console.error('Audio playback error:', e)
            setPlayingTarget(null)
        }
    }, [textbook, isCf])

    const revealCurrentWord = useCallback(() => {
        if (timerRef.current) {
            clearInterval(timerRef.current)
            timerRef.current = null
        }
        setIsRevealed(true)
        setTimeLeft(0)

        const currentItem = deck[currentIndex]
        if (currentItem) {
            playWordAudio(currentItem.word)
        }
    }, [deck, currentIndex, playWordAudio])

    // Lock Easy/Hard buttons for 1 second when word is revealed
    useEffect(() => {
        if (isRevealed) {
            setIsRateLocked(true)
            if (rateLockTimerRef.current) clearTimeout(rateLockTimerRef.current)
            rateLockTimerRef.current = setTimeout(() => {
                setIsRateLocked(false)
                rateLockTimerRef.current = null
            }, 1000)
        } else {
            setIsRateLocked(false)
            if (rateLockTimerRef.current) {
                clearTimeout(rateLockTimerRef.current)
                rateLockTimerRef.current = null
            }
        }
        return () => {
            if (rateLockTimerRef.current) {
                clearTimeout(rateLockTimerRef.current)
                rateLockTimerRef.current = null
            }
        }
    }, [isRevealed])

    useEffect(() => {
        if (deck.length === 0 || isFinished || isRevealed) {
            setIsShowNowLocked(false)
            return
        }
        setIsShowNowLocked(true)
        const t = setTimeout(() => setIsShowNowLocked(false), 1000)
        return () => clearTimeout(t)
    }, [currentIndex, isRevealed, isFinished, deck.length, recallMode])

    // Handle timer for current question
    useEffect(() => {
        if (deck.length === 0 || isFinished || isRevealed) return

        setTimeLeft(10)
        if (timerRef.current) clearInterval(timerRef.current)

        timerRef.current = setInterval(() => {
            setTimeLeft(prev => {
                if (prev <= 1) {
                    clearInterval(timerRef.current)
                    timerRef.current = null
                    setIsRevealed(true)
                    const currentItem = deck[currentIndex]
                    if (currentItem) {
                        playWordAudio(currentItem.word)
                    }
                    return 0
                }
                return prev - 1
            })
        }, 1000)

        return () => {
            if (timerRef.current) clearInterval(timerRef.current)
        }
    }, [currentIndex, isRevealed, isFinished, deck.length, recallMode])

    useEffect(() => {
        setShowSentenceCn(false)
        setHighlightContext(false)
        if (sentenceCnTimerRef.current) clearTimeout(sentenceCnTimerRef.current)
        if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current)
    }, [currentIndex])

    useEffect(() => {
        return () => {
            if (sentenceCnTimerRef.current) clearTimeout(sentenceCnTimerRef.current)
            if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current)
        }
    }, [])

    const handleNext = () => {
        forceResetHint()
        if (weightAnimTimerRef.current) {
            clearTimeout(weightAnimTimerRef.current)
            weightAnimTimerRef.current = null
        }
        setWeightDeltaAnim(null)
        if (audioRef.current) {
            audioRef.current.pause()
        }
        setPlayingTarget(null)

        if (currentIndex + 1 >= deck.length) {
            setIsFinished(true)
        } else {
            setCurrentIndex(prev => prev + 1)
            setIsRevealed(false)
            setShowNextBtn(false)
            setTimeLeft(10)
        }
    }

    /**
     * In-Session "Forgot Again" Loop (当堂错词回炉):
     * - Clicking 不认识 (delta > 0) on an original card updates its difficulty index and
     *   re-queues a copy 3 cards ahead (`isRequeued: true, requeueCount: 1`).
     * - Re-queued cards do NOT affect the session's total word count (`originalDeckLength`)
     *   and do NOT modify the difficulty index on 认识/不认识.
     * - If a re-queued card is still marked 不认识, it re-queues again up to 3 times total.
     */
    const updateWeight = (delta: number) => {
        if (deck.length === 0 || isRateLocked || weightDeltaAnim !== null) return
        const currentItem = deck[currentIndex]

        if (currentItem?.isRequeued) {
            // Re-queued items do not affect difficulty index
            if (delta > 0 && (currentItem.requeueCount || 1) < 3) {
                const nextRequeue = {
                    ...currentItem,
                    isRequeued: true,
                    requeueCount: (currentItem.requeueCount || 1) + 1,
                }
                setDeck(prev => {
                    const insertAt = Math.min(currentIndex + 4, prev.length)
                    const copy = [...prev]
                    copy.splice(insertAt, 0, nextRequeue)
                    return copy
                })
            }
            if (delta > 0) {
                setShowNextBtn(true)
            } else {
                handleNext()
            }
            return
        }

        if (currentItem) {
            const dir: RecallDirection = currentItem.direction || 'cn2en'
            const currentW = getWordWeight(currentItem.word, dir)
            const newW = delta > 0 && currentW < 3 ? 3 : Math.max(1, currentW + delta)
            const wordKey = getWeightKey(currentItem.word, dir)
            const newWeights = { ...weights, [wordKey]: newW }

            setWeights(newWeights)
            saveLocalWeights(weightsKey, newWeights)
            queueRemoteWeightSync(weightsKey, newWeights)

            if (delta > 0) {
                const requeuedItem = {
                    ...currentItem,
                    isRequeued: true,
                    requeueCount: 1,
                }
                setDeck(prev => {
                    const insertAt = Math.min(currentIndex + 4, prev.length)
                    const copy = [...prev]
                    copy.splice(insertAt, 0, requeuedItem)
                    return copy
                })
            }

            setIsRateLocked(true)
            setWeightDeltaAnim(delta > 0 && currentW < 3 ? 3 - currentW : delta)
        } else {
            setIsRateLocked(true)
            setWeightDeltaAnim(delta)
        }

        if (weightAnimTimerRef.current) clearTimeout(weightAnimTimerRef.current)
        weightAnimTimerRef.current = setTimeout(() => {
            weightAnimTimerRef.current = null
            setWeightDeltaAnim(null)
            if (delta > 0) {
                setIsRateLocked(false)
                setShowNextBtn(true)
            } else {
                handleNext()
            }
        }, 1000)
    }

    const handleClose = () => {
        flushPendingWeightSync()
        forceResetHint()
        if (timerRef.current) clearInterval(timerRef.current)
        if (rateLockTimerRef.current) clearTimeout(rateLockTimerRef.current)
        if (weightAnimTimerRef.current) clearTimeout(weightAnimTimerRef.current)
        if (audioRef.current) audioRef.current.pause()
        onClose()
    }

    const handleModeChange = (newMode: RecallMode) => {
        if (newMode === recallMode) return
        forceResetHint()
        if (timerRef.current) clearInterval(timerRef.current)
        if (weightAnimTimerRef.current) clearTimeout(weightAnimTimerRef.current)
        if (audioRef.current) audioRef.current.pause()
        setPlayingTarget(null)
        setWeightDeltaAnim(null)
        setRecallMode(newMode)
        initDeck(newMode)
    }

    if (deck.length === 0) return null

    const currentItem = deck[currentIndex]
    const currentDirection: RecallDirection = currentItem?.direction || 'cn2en'
    const isRequeued = Boolean(currentItem?.isRequeued)
    const completedOriginalCount = deck.slice(0, currentIndex + 1).filter(x => !x.isRequeued).length
    const displayTotal = originalDeckLength || deck.length
    const progressPercent = (completedOriginalCount / displayTotal) * 100
    const meaningText = formatMeaning ? formatMeaning(currentItem) : (currentItem?.meaning || '')
    const currentWeight = currentItem ? getWordWeight(currentItem.word, currentDirection) : 3
    const hardClass = currentWeight >= 4 ? (currentDirection === 'en2cn' ? 'hard-en2cn' : 'hard') : currentWeight <= 2 ? 'easy' : ''

    return (
        <div className="vg-modal-backdrop" onClick={(e) => e.stopPropagation()}>
            <div className="vg-flashcard-modal vg-recall-modal" onClick={(e) => e.stopPropagation()}>
                <div className="vg-card-header">
                    <span className="vg-card-header-title">💡 Rapid Thinking Practice</span>
                    <div className="vg-recall-mode-toggle" role="group" aria-label="Practice direction">
                        <button
                            type="button"
                            className={`vg-recall-mode-btn ${recallMode === 'mixed' ? 'active' : ''}`}
                            onClick={() => handleModeChange('mixed')}
                        >
                            Mixed
                        </button>
                        <button
                            type="button"
                            className={`vg-recall-mode-btn ${recallMode === 'cn2en' ? 'active' : ''}`}
                            onClick={() => handleModeChange('cn2en')}
                        >
                            CE
                        </button>
                        <button
                            type="button"
                            className={`vg-recall-mode-btn ${recallMode === 'en2cn' ? 'active' : ''}`}
                            onClick={() => handleModeChange('en2cn')}
                        >
                            EC
                        </button>
                    </div>
                    <button className="vg-modal-close-btn" onClick={handleClose}>&times;</button>
                </div>

                <div className="vg-card-progress-container">
                    <div className="vg-card-progress-bar" style={{ width: `${isFinished ? 100 : progressPercent}%` }}></div>
                </div>

                {!isFinished && (
                    <div className="vg-card-index-bar">
                        <span className="vg-card-index">
                            Word {completedOriginalCount} of {displayTotal}
                            {isRequeued && (
                                <span className="vg-recall-requeue-badge">
                                    🔄 错词回炉 ({currentItem.requeueCount}/3)
                                </span>
                            )}
                        </span>
                        <span 
                            key={`${currentItem ? currentItem.word : currentIndex}-${currentDirection}-${weightDeltaAnim ?? 'none'}`} 
                            className={`vg-card-weight-badge ${hardClass} ${weightDeltaAnim !== null ? (weightDeltaAnim < 0 ? 'anim-easy' : 'anim-hard') : ''}`}
                        >
                            Difficulty Index: <b>{currentWeight}</b>
                            {weightDeltaAnim !== null && (
                                <span className={`vg-badge-delta-floating ${weightDeltaAnim < 0 ? 'delta-minus' : 'delta-plus'}`}>
                                    {weightDeltaAnim > 0 ? `+${weightDeltaAnim}` : weightDeltaAnim}
                                </span>
                            )}
                        </span>
                    </div>
                )}

                {isFinished ? (
                    <div className="vg-recall-content-container" style={{ minHeight: '260px', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center' }}>
                        <div className="vg-flashcard-success-hero">
                            <div className="hero-emoji">🎯</div>
                            <h3>Practice Complete!</h3>
                            <p>You have reviewed all {displayTotal} words in this session.</p>
                        </div>
                    </div>
                ) : (
                    <div className="vg-recall-content-container">
                        <div className={`vg-recall-box ${isRequeued ? 'vg-recall-box-requeued' : ''}`}>
                            {/* Question prompt */}
                            <div className="vg-recall-prompt-section">
                                {currentDirection === 'cn2en' ? (
                                    <div className="vg-recall-word-row">
                                        <span className="vg-recall-lang-tag">CN</span>
                                        <div className="vg-recall-meaning">{meaningText}</div>
                                    </div>
                                ) : (
                                    <div className="vg-recall-word-row">
                                        <span className="vg-recall-lang-tag">EN</span>
                                        <div className="vg-recall-word-title">{currentItem.word}</div>
                                        {isRevealed && (
                                            <button 
                                                className={`vg-word-play-btn ${playingTarget === 'word' ? 'playing' : ''}`}
                                                onClick={() => playWordAudio(currentItem.word, 'word')}
                                                title="Replay pronunciation"
                                            >
                                                <svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>
                                            </button>
                                        )}
                                    </div>
                                )}
                            </div>

                            {/* Countdown status */}
                            {!isRevealed ? (
                                <>
                                    <div className="vg-recall-word-row">
                                        {currentDirection === 'cn2en' ? (
                                            <>
                                                <span className="vg-recall-lang-tag">EN</span>
                                                <div className="vg-recall-word-title">?</div>
                                            </>
                                        ) : (
                                            <>
                                                <span className="vg-recall-lang-tag">CN</span>
                                                <div className="vg-recall-meaning">?</div>
                                            </>
                                        )}
                                    </div>
                                    <div className="vg-recall-timer-badge">
                                        <span className="timer-icon">⏳</span>
                                        <b style={{ color: `hsl(${Math.round(((Math.max(1, Math.min(10, timeLeft)) - 1) / 9) * 120)}, 78%, 38%)` }}>{timeLeft}s</b>
                                    </div>
                                </>
                            ) : (
                                <div className="vg-recall-answer-section">
                                    <div className="vg-recall-word-row">
                                        {currentDirection === 'cn2en' ? (
                                            <>
                                                <span className="vg-recall-lang-tag">EN</span>
                                                <div className="vg-recall-word-title">{currentItem.word}</div>
                                                <button 
                                                    className={`vg-word-play-btn ${playingTarget === 'word' ? 'playing' : ''}`}
                                                    onClick={() => playWordAudio(currentItem.word, 'word')}
                                                    title="Replay pronunciation"
                                                >
                                                    <svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>
                                                </button>
                                            </>
                                        ) : (
                                            <>
                                                <span className="vg-recall-lang-tag">CN</span>
                                                <div className="vg-recall-meaning">{meaningText}</div>
                                            </>
                                        )}
                                    </div>
                                    <AnimatedWordSVG word={currentItem.word} onRoundsComplete={handleNext} />
                                    {((currentItem.ipa && currentItem.ipa !== 'none') || currentItem.memorization_hook || currentItem.hint) && (
                                        <div className="vg-card-detail" style={{ justifyContent: 'center', alignItems: 'center', marginTop: '6px', display: 'flex', gap: '8px' }}>
                                            {currentItem.ipa && currentItem.ipa !== 'none' && (
                                                <span className="vg-card-value font-ipa">{currentItem.ipa}</span>
                                            )}
                                            {(currentItem.memorization_hook || currentItem.hint) && (
                                                <button 
                                                    className="vm-prompt-hint-btn" 
                                                    onClick={(e) => {
                                                        e.stopPropagation()
                                                        handleShowHint()
                                                    }}
                                                    title="Hint"
                                                >
                                                    💡
                                                </button>
                                            )}
                                        </div>
                                    )}
                                    {currentItem.context_sentence && (
                                        <div className={`vg-card-context ${highlightContext ? 'is-highlighted' : ''}`} style={{ marginTop: '12px' }}>
                                            <button 
                                                className={`vg-play-btn ${playingTarget === 'sentence' ? 'playing' : ''}`}
                                                onClick={(e) => {
                                                    e.stopPropagation()
                                                    playWordAudio(currentItem.context_sentence, 'sentence')
                                                }}
                                                title="Play context sentence audio"
                                            >
                                                <svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"></path></svg>
                                            </button>
                                            <div className="vg-context-body">
                                                <span
                                                    className={`vg-sentence ${(currentItem.context_sentence_cn || currentItem.cn) ? 'has-translation' : ''}`}
                                                    onClick={(e) => {
                                                        e.stopPropagation()
                                                        setHighlightContext(true)
                                                        if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current)
                                                        highlightTimerRef.current = setTimeout(() => {
                                                            setHighlightContext(false)
                                                        }, 5000)

                                                        if (!(currentItem.context_sentence_cn || currentItem.cn)) return
                                                        setShowSentenceCn(true)
                                                        if (sentenceCnTimerRef.current) clearTimeout(sentenceCnTimerRef.current)
                                                        sentenceCnTimerRef.current = setTimeout(() => {
                                                            setShowSentenceCn(false)
                                                        }, 5000)
                                                    }}
                                                    title={(currentItem.context_sentence_cn || currentItem.cn) ? "点击查看中文翻译 (显示5秒)" : undefined}
                                                >
                                                    "{currentItem.context_sentence}"
                                                </span>
                                                {(currentItem.context_sentence_cn || currentItem.cn) && showSentenceCn && (
                                                    <div className="vg-sentence-cn-popup">
                                                        🇨🇳 {currentItem.context_sentence_cn || currentItem.cn}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>
                )}

                <div className={`vg-modal-footer ${isFinished ? 'vertical' : ''}`}>
                    {isFinished ? (
                        <>
                            <button className="vg-btn-primary" onClick={() => initDeck()}>Practice Again</button>
                            <button className="vg-btn-secondary" onClick={handleClose}>Exit</button>
                        </>
                    ) : (
                        <>
                            {!isRevealed ? (
                                <button className="vg-btn-dont-know" onClick={revealCurrentWord} disabled={isShowNowLocked}>
                                    Show Now
                                </button>
                            ) : showNextBtn ? (
                                <button className="vg-btn-primary" onClick={handleNext}>
                                    Next →
                                </button>
                            ) : (
                                <>
                                    <button 
                                        className="vg-btn-easy" 
                                        onClick={() => updateWeight(-1)}
                                        disabled={isRateLocked}
                                        title="Reduce index (easier)"
                                    >
                                        Easy
                                    </button>
                                    <button 
                                        className="vg-btn-hard" 
                                        onClick={() => updateWeight(1)}
                                        disabled={isRateLocked}
                                        title="Increase index (harder)"
                                    >
                                        Hard
                                    </button>
                                </>
                            )}
                        </>
                    )}
                </div>

                {(showHintModal || isClosing) && (
                    <div className={`vm-modal-overlay${isClosing ? ' closing' : ''}`} onClick={closeHintModal} style={{ zIndex: 1200 }}>
                        <div className={`vm-modal-content${isClosing ? ' closing' : ''}`} onClick={e => e.stopPropagation()} style={{ textAlign: 'center', background: '#ffffff' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '15px' }}>
                                <span style={{ fontSize: '1.2rem', fontWeight: 'bold', color: 'var(--primary, #3b82f6)' }}>
                                    💡 Hint (提示) <span style={{ fontSize: '0.9rem', color: '#999', marginLeft: '6px' }}>({hintTimeLeft}s)</span>
                                </span>
                                <button className="vm-close-btn" style={{ margin: 0, width: 'auto', fontSize: '1.2rem' }} onClick={closeHintModal}>✕</button>
                            </div>
                            <div style={{ fontSize: '1.05rem', color: '#333', lineHeight: '1.4', wordBreak: 'break-word', textAlign: 'left' }}>
                                <VocabHookSelector
                                    word={currentItem?.word}
                                    defaultHook={currentItem?.memorization_hook || currentItem?.hint || ''}
                                    isLoggedIn={isLoggedIn}
                                    inlineDisplay={true}
                                    onOpenModal={handlePauseHintCountdown}
                                    onCloseModal={handleResumeHintCountdown}
                                />
                            </div>
                        </div>
                    </div>
                )}
            </div>
        </div>
    )
}
