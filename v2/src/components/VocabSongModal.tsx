import React, { useEffect, useMemo, useRef, useState } from 'react'
import { API_URL } from '../lib/auth'
import { practiceCache } from '../lib/practiceCache'
import { audioCache } from '../lib/audioCache'
import { decryptContent, OBSCURE_KEY } from '../lib/crypto'
import './VocabSongModal.css'

const PUBLIC_URL_BASE = 'https://pub-eb040e4eac0d4c10a0afdebfe07b2fd0.r2.dev'

export interface VocabSongLine {
  id: string
  section?: string
  start: number | null
  end: number | null
  en: string
  cn?: string
  vocab?: string[]
}

export interface VocabSongData {
  level?: string
  part?: string
  title?: string
  title_cn?: string
  style?: string
  audio_url?: string
  duration_sec?: number | null
  lines: VocabSongLine[]
}

interface VocabItem {
  word: string
  ipa?: string
  meaning?: string
  syllable_type?: string
  memorization_hook?: string
  context_sentence?: string
  context_sentence_cn?: string
}

interface VocabSongModalProps {
  isOpen: boolean
  onClose: () => void
  vocabGuideId?: string
  vocab: VocabItem[]
  unitTitle?: string
}

function buildWordPattern(baseWord: string): string {
  const escaped = baseWord.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  if (baseWord.includes(' ')) {
    return escaped
  }
  return `${escaped}(?:s|es|ed|ing)?`
}

function renderLyricWithVocab(
  text: string,
  vocabKeys: string[] | undefined,
  vocabMap: Map<string, VocabItem>,
  onHover: (item: VocabItem, rect: DOMRect) => void,
  onLeave: () => void
) {
  if (!vocabKeys || vocabKeys.length === 0) return text

  const validKeys = [...vocabKeys]
    .filter((k) => vocabMap.has(k.toLowerCase()))
    .sort((a, b) => b.length - a.length)

  if (validKeys.length === 0) return text

  const pattern = validKeys.map(buildWordPattern).join('|')
  const regex = new RegExp(`\\b(${pattern})\\b`, 'gi')
  const parts: React.ReactNode[] = []
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.slice(lastIndex, match.index))
    }
    const matchedText = match[0]
    const matchedLower = matchedText.toLowerCase()
    const matchedKey =
      validKeys.find((k) => k.toLowerCase() === matchedLower) ||
      validKeys.find((k) => new RegExp(`^${buildWordPattern(k)}$`, 'i').test(matchedText))
    const item = matchedKey ? vocabMap.get(matchedKey.toLowerCase()) : undefined

    if (item) {
      parts.push(
        <span
          key={`${match.index}-${matchedText}`}
          className="vs-vocab-word"
          onMouseEnter={(e) => onHover(item, e.currentTarget.getBoundingClientRect())}
          onMouseLeave={onLeave}
          onClick={(e) => {
            e.stopPropagation()
            onHover(item, e.currentTarget.getBoundingClientRect())
          }}
        >
          {matchedText}
        </span>
      )
    } else {
      parts.push(matchedText)
    }
    lastIndex = match.index + matchedText.length
  }

  if (lastIndex < text.length) {
    parts.push(text.slice(lastIndex))
  }
  return parts
}

export const VocabSongModal: React.FC<VocabSongModalProps> = ({
  isOpen,
  onClose,
  vocabGuideId,
  vocab,
  unitTitle,
}) => {
  const [song, setSong] = useState<VocabSongData | null>(null)
  const [audioSrc, setAudioSrc] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [currentTime, setCurrentTime] = useState(0)
  const [hoveredCard, setHoveredCard] = useState<{ item: VocabItem; x: number; y: number } | null>(null)

  const audioRef = useRef<HTMLAudioElement | null>(null)
  const lineRefs = useRef<Map<string, HTMLDivElement>>(new Map())

  const vocabMap = useMemo(() => {
    const map = new Map<string, VocabItem>()
    for (const item of vocab) {
      if (item?.word) {
        map.set(item.word.toLowerCase(), item)
      }
    }
    return map
  }, [vocab])

  useEffect(() => {
    if (!isOpen || !vocabGuideId) return
    let cancelled = false
    const songId = vocabGuideId.replace(/vocab-guide/i, 'vocab-song')

    const load = async () => {
      setLoading(true)
      setError(null)
      setSong(null)
      setCurrentTime(0)
      try {
        const cached = practiceCache.getSync(songId) || (await practiceCache.get(songId))
        if (cached && cached.content) {
          const decrypted =
            cached.isEncrypted && typeof cached.content === 'string'
              ? decryptContent(cached.content, OBSCURE_KEY)
              : cached.content
          if (!cancelled) {
            setSong(decrypted as VocabSongData)
            setLoading(false)
          }
          return
        }

        const res = await fetch(`${API_URL}/api/practices/${songId}`, { credentials: 'include' })
        if (!res.ok) {
          throw new Error('Vocab song is not available for this unit yet.')
        }
        const json = await res.json()
        if (!json || !json.content) {
          throw new Error('Vocab song data is empty.')
        }
        await practiceCache.set(songId, json)
        const decrypted =
          json.isEncrypted && typeof json.content === 'string'
            ? decryptContent(json.content, OBSCURE_KEY)
            : json.content
        if (!cancelled) {
          setSong(decrypted as VocabSongData)
        }
      } catch (e: any) {
        if (!cancelled) {
          setError(e?.message || 'Failed to load vocab song.')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    load()
    return () => {
      cancelled = true
    }
  }, [isOpen, vocabGuideId])

  useEffect(() => {
    if (!isOpen || !song?.audio_url) {
      setAudioSrc(null)
      return
    }
    const remoteUrl = song.audio_url.startsWith('http')
      ? song.audio_url
      : `${PUBLIC_URL_BASE}/ep/songs/${song.audio_url}`

    let objectUrl: string | null = null
    let cancelled = false

    audioCache
      .cacheAudio(remoteUrl)
      .then((blob) => {
        if (cancelled) return
        if (blob) {
          objectUrl = URL.createObjectURL(blob)
          setAudioSrc(objectUrl)
        } else {
          setAudioSrc(remoteUrl)
        }
      })
      .catch(() => {
        if (!cancelled) setAudioSrc(remoteUrl)
      })

    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [isOpen, song?.audio_url])

  const activeLineId = useMemo(() => {
    if (!song?.lines) return null
    const found = song.lines.find(
      (l) => l.start !== null && l.end !== null && currentTime >= l.start && currentTime < l.end
    )
    return found?.id || null
  }, [song, currentTime])

  useEffect(() => {
    if (!activeLineId) return
    const el = lineRefs.current.get(activeLineId)
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }, [activeLineId])

  if (!isOpen) return null

  const handleHoverVocab = (item: VocabItem, rect: DOMRect) => {
    const x = Math.min(Math.max(12, rect.left), window.innerWidth - 312)
    const y = rect.bottom + 8 > window.innerHeight - 160 ? Math.max(12, rect.top - 140) : rect.bottom + 8
    setHoveredCard({ item, x, y })
  }

  let lastSection = ''

  return (
    <div className="vs-modal-overlay" onClick={onClose}>
      <div className="vs-modal" onClick={(e) => e.stopPropagation()}>
        <div className="vs-header">
          <div className="vs-title-group">
            <h3 className="vs-title">🎵 {song?.title || unitTitle || 'Vocab Song'}</h3>
            {song?.title_cn && <span className="vs-subtitle">{song.title_cn}</span>}
          </div>
          <button className="vs-close-btn" onClick={onClose} title="Close">
            ×
          </button>
        </div>

        {loading && <div className="vs-state">Loading vocab song...</div>}
        {!loading && error && <div className="vs-state">🎶 {error}</div>}

        {!loading && !error && song && (
          <>
            {audioSrc && (
              <div className="vs-player-bar">
                <audio
                  ref={audioRef}
                  src={audioSrc}
                  controls
                  onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
                  onSeeked={(e) => setCurrentTime(e.currentTarget.currentTime)}
                />
                <span className="vs-hint">
                  Click any lyric line to jump. Hover or tap bold words to view vocab cards.
                </span>
              </div>
            )}

            <div className="vs-lyrics" onScroll={() => setHoveredCard(null)}>
              {song.lines.map((line) => {
                const showSection = line.section && line.section !== lastSection
                if (line.section) lastSection = line.section
                const isActive = line.id === activeLineId

                return (
                  <React.Fragment key={line.id}>
                    {showSection && <div className="vs-section-tag">{line.section}</div>}
                    <div
                      ref={(node) => {
                        if (node) lineRefs.current.set(line.id, node)
                        else lineRefs.current.delete(line.id)
                      }}
                      className={`vs-line ${isActive ? 'active' : ''}`}
                      onClick={() => {
                        if (audioRef.current && line.start !== null) {
                          audioRef.current.currentTime = line.start
                          audioRef.current.play().catch(() => {})
                        }
                      }}
                    >
                      <div className="vs-line-en">
                        {renderLyricWithVocab(
                          line.en,
                          line.vocab,
                          vocabMap,
                          handleHoverVocab,
                          () => setHoveredCard(null)
                        )}
                      </div>
                      {line.cn && <div className="vs-line-cn">{line.cn}</div>}
                    </div>
                  </React.Fragment>
                )
              })}
            </div>
          </>
        )}
      </div>

      {hoveredCard && (
        <div
          className="vs-tooltip-card"
          style={{ left: hoveredCard.x, top: hoveredCard.y }}
        >
          <div className="vs-card-word-row">
            <span className="vs-card-word">{hoveredCard.item.word}</span>
            {hoveredCard.item.ipa && <span className="vs-card-ipa">{hoveredCard.item.ipa}</span>}
          </div>
          {hoveredCard.item.meaning && (
            <div className="vs-card-meaning">{hoveredCard.item.meaning}</div>
          )}
          {hoveredCard.item.memorization_hook && (
            <div className="vs-card-hook">{hoveredCard.item.memorization_hook}</div>
          )}
          {hoveredCard.item.context_sentence && (
            <div className="vs-card-context">{hoveredCard.item.context_sentence}</div>
          )}
        </div>
      )}
    </div>
  )
}
