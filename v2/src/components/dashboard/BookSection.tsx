import { useState, useEffect, useRef, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { useHorizontalScrollRef } from '../../hooks/useHorizontalScrollRef'
import { getTextbookEmoji } from '../../lib/textbooks'
import { 
  PRACTICE_TYPE_ICONS, 
  getLastUnit, 
  saveLastUnit
} from '../../lib/dashboardUtils'
import { FadingPracticeName } from './DashboardShared'
import { TnRecallModal, type TnRecallSection, type TnRecallSentence } from './TnRecallModal'
import { TestSheetShell } from '../TestSheetShell'
import { VocabFlashcardModal } from '../VocabFlashcardModal'
import { VocabDictationModal } from '../VocabDictationModal'
import { VocabRecallModal } from '../VocabRecallModal'
import { VocabStoryPromptModal } from '../VocabStoryPromptModal'
import { VocabSongModal } from '../VocabSongModal'
import { decryptContent, OBSCURE_KEY } from '../../lib/crypto'
import { API_URL } from '../../lib/auth'
import { practiceCache } from '../../lib/practiceCache'
import {
  fetchAllRemoteWeights,
  loadLocalWeights,
  computeVocabDifficultyScore,
} from '../../lib/difficultyWeightService'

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
    const posRegex = /^([a-zA-Z]+\.\s*(?:&|and)?\s*[a-zA-Z]*\.?\s*)/i
    if (posRegex.test(meaning)) {
      return meaning.replace(posRegex, 'phr. ')
    }
    return `phr. ${meaning}`
  }
  return meaning
}

export function BookSection({ tb, units, records, initialUnit, initialPage, showChinese, isTestdrive, onResetTestdrive, initiallyOpen }: { tb: string; units: Record<string, any[]>; records: any[]; initialUnit?: string; initialPage?: string; showChinese: boolean; isTestdrive?: boolean; onResetTestdrive?: () => void; initiallyOpen: boolean }) {
  const [isOpen, setIsOpen] = useState(initiallyOpen)
  const sectionRef = useRef<HTMLElement>(null)
  const wasOpenRef = useRef(initiallyOpen)

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      requestAnimationFrame(() => {
        const el = sectionRef.current
        if (!el) return
        const rect = el.getBoundingClientRect()
        if (rect.bottom > window.innerHeight) {
          el.scrollIntoView({
            behavior: 'smooth',
            block: rect.height <= window.innerHeight ? 'nearest' : 'start',
          })
        }
      })
    }
    wasOpenRef.current = isOpen
  }, [isOpen])
  const [remoteWeights, setRemoteWeights] = useState<Record<string, Record<string, number>>>({})

  useEffect(() => {
    if (!isOpen) return
    let cancelled = false
    fetchAllRemoteWeights().then((data) => {
      if (!cancelled && data) {
        setRemoteWeights(data)
      }
    })
    return () => {
      cancelled = true
    }
  }, [isOpen])
  
  const [selectedTestPractice, setSelectedTestPractice] = useState<any | null>(null)
  const [selectedTestAttempts, setSelectedTestAttempts] = useState<any[] | null>(null)
  const [selectedAttemptForDetails, setSelectedAttemptForDetails] = useState<any | null>(null)
  const [activeTestFullContent, setActiveTestFullContent] = useState<any | null>(null)
  const [loadingContent, setLoadingContent] = useState(false)
  const [loadingVg, setLoadingVg] = useState(false)

  // Vocab Guide Modals State
  const [tnRecallModal, setTnRecallModal] = useState<{ title: string; sentences: TnRecallSentence[]; sections?: TnRecallSection[]; book?: string; isCf?: boolean } | null>(null)

  const handleOpenTnRecall = async (p: any) => {
    const collected: TnRecallSentence[] = []
    const sectionsList: TnRecallSection[] = []
    const seen = new Set<string>()
    const collectFromTree = (tree: any, secTitle: string) => {
      const secSentences: TnRecallSentence[] = []
      let prevText: string | undefined
      const walk = (node: any) => {
        if (!node) return
        if (node.text && node.cn) {
          const item: TnRecallSentence = {
            id: node.id || node.text,
            text: node.text,
            cn: node.cn,
            hasChildren: Boolean(Array.isArray(node.children) && node.children.length > 0),
            prevText,
            keywords: node.keywords,
            highlight: node.highlight,
          }
          prevText = node.text
          secSentences.push(item)
          if (!seen.has(node.text)) {
            seen.add(node.text)
            collected.push(item)
          }
        }
        if (Array.isArray(node.children)) node.children.forEach(walk)
      }
      walk(tree)
      if (secSentences.length > 0) {
        sectionsList.push({ title: secTitle, sentences: secSentences })
      }
    }

    if (Array.isArray(p.content?.sections) && p.content.sections.some((s: any) => s?.tree?.id)) {
      p.content.sections.forEach((s: any, idx: number) => collectFromTree(s.tree, s.section || `Section ${idx + 1}`))
    } else if (p.content?.tree?.id) {
      collectFromTree(p.content.tree, p.content.section || p.title || 'Section 1')
    }

    if (collected.length === 0) {
      const ids: string[] = [p.id, ...(Array.isArray(p._tnSiblingIds) ? p._tnSiblingIds : [])].filter(Boolean)
      for (const id of ids) {
        let content: any = null
        const cached = practiceCache.getSync(id) || await practiceCache.get(id)
        if (cached && cached.content) {
          content = (cached.isEncrypted && typeof cached.content === 'string')
            ? decryptContent(cached.content, OBSCURE_KEY)
            : cached.content
        } else {
          try {
            const res = await fetch(`${API_URL}/api/practices/${id}`, { credentials: 'include' })
            if (res.ok) {
              const json = await res.json()
              content = (json.isEncrypted && typeof json.content === 'string')
                ? decryptContent(json.content, OBSCURE_KEY)
                : json.content
            }
          } catch {
            // ignore fetch errors
          }
        }
        if (content?.tree) collectFromTree(content.tree, content.section || `Section ${sectionsList.length + 1}`)
        if (Array.isArray(content?.sections)) {
          content.sections.forEach((s: any, idx: number) => collectFromTree(s.tree, s.section || `Section ${idx + 1}`))
        }
      }
    }

    if (collected.length > 0) {
      setTnRecallModal({
        title: `${p.unit ? `${p.unit.toUpperCase()} · ` : ''}Sentence Recall`,
        sentences: collected,
        sections: sectionsList.length > 1 ? sectionsList : undefined,
        book: p.textbook,
        isCf: Boolean(p.isCf),
      })
    }
  }

  const [activeVgModal, setActiveVgModal] = useState<{
    type: 'flashcards' | 'dictation' | 'recall' | 'story-prompt' | 'song'
    practice: any
    vocab: any[]
    chunks: any[][]
    isCf: boolean
  } | null>(null)

  const handleOpenVgModal = async (p: any, modalType: 'flashcards' | 'dictation' | 'recall' | 'story-prompt' | 'song') => {
    let content = p.content
    if (!content || !content.unit_vocabulary) {
      // 1. Check synchronous mem cache or IndexedDB first
      const cached = practiceCache.getSync(p.id) || await practiceCache.get(p.id)
      if (cached && cached.content) {
        let decrypted = cached.content
        if (cached.isEncrypted && typeof cached.content === 'string') {
          decrypted = decryptContent(cached.content, OBSCURE_KEY)
        }
        content = decrypted
      } else {
        setLoadingVg(true)
        try {
          const res = await fetch(`${API_URL}/api/practices/${p.id}`, { credentials: 'include' })
          const json = await res.json()
          if (json && json.content) {
            await practiceCache.set(p.id, json)
            let decrypted = json.content
            if (json.isEncrypted && typeof json.content === 'string') {
              decrypted = decryptContent(json.content, OBSCURE_KEY)
            }
            content = decrypted
          }
        } catch (e) {
          console.error("Failed to load vocab guide content:", e)
          setLoadingVg(false)
          return
        }
      }
    }

    if (!content || !Array.isArray(content.unit_vocabulary)) {
      setLoadingVg(false)
      return
    }

    const initialVocab = content.unit_vocabulary.map((v: any, i: number) => ({ ...v, originalIndex: i }))

    const chunks: any[][] = []
    for (let i = 0; i < initialVocab.length; i += 10) {
      chunks.push(initialVocab.slice(i, i + 10))
    }

    const isCf = content?.tts?.by === 'melotts'

    setActiveVgModal({
      type: modalType,
      practice: p,
      vocab: initialVocab,
      chunks,
      isCf
    })
    setLoadingVg(false)
  }

  const handleViewAttemptDetails = async (attempt: any) => {
    setSelectedAttemptForDetails(attempt)
    if (selectedTestPractice) {
      const cached = practiceCache.getSync(selectedTestPractice.id) || await practiceCache.get(selectedTestPractice.id)
      if (cached && cached.content) {
        let decrypted = cached.content
        if (cached.isEncrypted && typeof cached.content === 'string') {
          decrypted = decryptContent(cached.content, OBSCURE_KEY)
        }
        setActiveTestFullContent(decrypted)
        return
      }

      setLoadingContent(true)
      try {
        const res = await fetch(`${API_URL}/api/practices/${selectedTestPractice.id}`, { credentials: 'include' })
        const json = await res.json()
        if (json && json.content) {
          await practiceCache.set(selectedTestPractice.id, json)
          let decrypted = json.content
          if (json.isEncrypted && typeof json.content === 'string') {
            decrypted = decryptContent(json.content, OBSCURE_KEY)
          }
          setActiveTestFullContent(decrypted)
        }
      } catch (e) {
        console.error("Failed to load full practice content:", e)
      } finally {
        setLoadingContent(false)
      }
    }
  }

  const [recallMapTitles, setRecallMapTitles] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    const recallPractices = Object.values(units)
      .flat()
      .filter((p: any) => (p.type || '').toLowerCase().includes('recall') && !recallMapTitles[p.id]);
    if (recallPractices.length === 0) return;

    (async () => {
      const updates: Record<string, string> = {};
      await Promise.all(recallPractices.map(async (p: any) => {
        try {
          let json = await practiceCache.get(p.id);
          if (!json) {
            const res = await fetch(`${API_URL}/api/practices/${p.id}`, { credentials: 'include' });
            if (!res.ok) return;
            json = await res.json();
            if (json && json.content) await practiceCache.set(p.id, json);
          }
          let content = json?.content;
          if (json?.isEncrypted && typeof content === 'string') {
            content = decryptContent(content, OBSCURE_KEY);
          }
          const rootText = content?.tree?.text || content?.root?.text || content?.text || content?.title;
          if (rootText && typeof rootText === 'string') {
            updates[p.id] = rootText;
          }
        } catch {
          // ignore
        }
      }));
      if (!cancelled && Object.keys(updates).length > 0) {
        setRecallMapTitles(prev => ({ ...prev, ...updates }));
      }
    })();

    return () => { cancelled = true; };
  }, [isOpen, units]);

  useEffect(() => {
    if (initiallyOpen) {
      setIsOpen(true);
    }
  }, [initiallyOpen]);

  const lettersScrollRef = useHorizontalScrollRef()
  const unitsScrollRef = useHorizontalScrollRef()
  const unitsContainerRef = useRef<HTMLDivElement | null>(null)

  const setUnitsScrollRef = useCallback((el: HTMLDivElement | null) => {
    unitsScrollRef(el)
    unitsContainerRef.current = el
  }, [unitsScrollRef])
  const unitKeys = Object.keys(units).sort((a, b) => {
    const isStdA = /^[UM]\d+/i.test(a.trim())
    const isStdB = /^[UM]\d+/i.test(b.trim())
    if (isStdA && !isStdB) return -1
    if (!isStdA && isStdB) return 1
    return a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
  })
  const isRazB = tb === 'RAZ-B'
  const isBThink1 = tb === 'B-THINK1' || tb === 'B-Think1'
  const isBNce2 = tb === 'B-NCE2' || tb === 'B-Nce2'
  const isCGiu = tb === 'C-GIU'
  const isELyrics = tb === 'E-LYRICS' || tb === 'E-Lyrics'

  const getNce2Unit = (lessonName: string): string => {
    const match = lessonName.match(/^L(\d+)/i)
    if (match) {
      const num = parseInt(match[1], 10)
      if (num >= 1 && num <= 24) return "U1"
      if (num >= 25 && num <= 48) return "U2"
      if (num >= 49 && num <= 72) return "U3"
      if (num >= 73 && num <= 96) return "U4"
    }
    return "U1"
  }

  const formatUnitDisplay = (unitName: string) => {
    if (tb === 'A10') {
      const u = unitName.toLowerCase();
      if (u === 'dc-0' || u === 'dc 0') return '零级词汇 (DC 0)';
      if (u === 'dc-1a' || u === 'dc 1a') return '一级A (DC 1A)';
      if (u === 'dc-1b' || u === 'dc 1b') return '一级B (DC 1B)';
      if (u === 'dc-1c' || u === 'dc 1c') return '一级C (DC 1C)';
      if (u === 'dc-1d' || u === 'dc 1d') return '一级D (DC 1D)';
      if (u === 'dc-1e' || u === 'dc 1e') return '一级E (DC 1E)';
      if (u === 'dc-2' || u === 'dc 2') return '二级词汇 (DC 2)';
      if (u === 'dc-3' || u === 'dc 3') return '三级词汇 (DC 3)';
      if (u === 'dc-4' || u === 'dc 4') return '四级词汇 (DC 4)';
      if (u === 'dc-z' || u === 'dc z') return '词根词缀 (DC Z)';
      if (u === 'uz') return '真题模考 (UZ)';
      if (u === 'yb') return '阅读表达 (YB)';
      if (u === 'yp') return '语篇完形 (YP)';
    }

    const escapedTb = tb.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const prefixReg = new RegExp(`^${escapedTb}\\b`, 'i')
    if (prefixReg.test(unitName)) {
      return unitName.replace(prefixReg, '').trim()
    }
    return unitName
  }

  const getPageStart = (p: any) => {
    const match = p.type.match(/^p\d+/i)
    return match ? match[0].toUpperCase() : ''
  }

  const [activeUnit, setActiveUnit] = useState<string>(() => {
    // Priority: router-state (just navigated back) > localStorage > first unit
    if (initialUnit && unitKeys.includes(initialUnit)) { saveLastUnit(tb, initialUnit); return initialUnit }
    const stored = getLastUnit(tb)
    if (stored && unitKeys.includes(stored)) return stored
    return unitKeys[0] || ''
  })

  const letters = (isRazB || isELyrics)
    ? Array.from(new Set(unitKeys.map(key => key.trim().charAt(0).toUpperCase()))).sort()
    : []

  const [activeLetter, setActiveLetter] = useState<string>(() => {
    if (!isRazB && !isELyrics) return ''
    return activeUnit ? activeUnit.trim().charAt(0).toUpperCase() : (letters[0] || '')
  })

  const nce2Units = isBNce2
    ? Array.from(new Set(unitKeys.map(key => getNce2Unit(key)))).sort()
    : []

  const [activeNce2Unit, setActiveNce2Unit] = useState<string>(() => {
    if (!isBNce2) return ''
    return activeUnit ? getNce2Unit(activeUnit) : 'U1'
  })

  const cgiuGroups = isCGiu
    ? Array.from(new Set(unitKeys.map(key => {
        const firstPractice = (units[key] || [])[0];
        if (firstPractice) {
          const match = firstPractice.id.match(/^C-GIU_([a-zA-Z0-9-]+)_/i);
          if (match) return match[1];
        }
        return 'c-giu-1-10';
      }))).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
    : []

  const [activeCgiuGroup, setActiveCgiuGroup] = useState<string>(() => {
    if (!isCGiu) return ''
    if (activeUnit) {
      const firstPractice = (units[activeUnit] || [])[0];
      if (firstPractice) {
        const match = firstPractice.id.match(/^C-GIU_([a-zA-Z0-9-]+)_/i);
        if (match) return match[1];
      }
    }
    return cgiuGroups[0] || ''
  })

  const pageStarts = isBThink1
    ? Array.from(new Set((units[activeUnit] || []).map(p => getPageStart(p)).filter(Boolean))).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
    : []

  const [activePageStart, setActivePageStart] = useState<string>(() => {
    if (!isBThink1) return ''
    const activeUnitItems = units[activeUnit] || []
    const starts = Array.from(new Set(activeUnitItems.map(p => getPageStart(p)).filter(Boolean))).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
    if (initialPage && starts.includes(initialPage)) {
      return initialPage
    }
    return starts[0] || ''
  })

  const handleUnitChange = (unit: string) => {
    setActiveUnit(unit)
    saveLastUnit(tb, unit)
  }

  const handleLetterChange = (letter: string) => {
    setActiveLetter(letter)
    const firstUnitForLetter = unitKeys.find(key => key.trim().charAt(0).toUpperCase() === letter)
    if (firstUnitForLetter) {
      handleUnitChange(firstUnitForLetter)
    }
  }

  const handleNce2UnitChange = (u: string) => {
    setActiveNce2Unit(u)
    const firstLesson = unitKeys.find(key => getNce2Unit(key) === u)
    if (firstLesson) {
      handleUnitChange(firstLesson)
    }
  }

  const handleCgiuGroupChange = (group: string) => {
    setActiveCgiuGroup(group)
    const firstUnitForGroup = unitKeys.find(key => {
      const firstPractice = (units[key] || [])[0];
      if (firstPractice) {
        const match = firstPractice.id.match(/^C-GIU_([a-zA-Z0-9-]+)_/i);
        return match && match[1] === group;
      }
      return false;
    })
    if (firstUnitForGroup) {
      handleUnitChange(firstUnitForGroup)
    }
  }

  useEffect(() => {
    if (!units[activeUnit] && unitKeys.length > 0) {
      handleUnitChange(unitKeys[0])
    }
  }, [units, activeUnit, unitKeys])

  useEffect(() => {
    if ((isRazB || isELyrics) && activeUnit) {
      const letter = activeUnit.trim().charAt(0).toUpperCase()
      if (letter && letter !== activeLetter) {
        setActiveLetter(letter)
      }
    }
  }, [activeUnit, isRazB, isELyrics, activeLetter])

  useEffect(() => {
    if (isBNce2 && activeUnit) {
      const u = getNce2Unit(activeUnit)
      if (u && u !== activeNce2Unit) {
        setActiveNce2Unit(u)
      }
    }
  }, [activeUnit, isBNce2, activeNce2Unit])

  useEffect(() => {
    if (isCGiu && activeUnit) {
      const firstPractice = (units[activeUnit] || [])[0];
      if (firstPractice) {
        const match = firstPractice.id.match(/^C-GIU_([a-zA-Z0-9-]+)_/i);
        const group = match ? match[1] : '';
        if (group && group !== activeCgiuGroup) {
          setActiveCgiuGroup(group)
        }
      }
    }
  }, [activeUnit, isCGiu, activeCgiuGroup])

  useEffect(() => {
    if (isBThink1 && activeUnit) {
      const activeUnitItems = units[activeUnit] || []
      const starts = Array.from(new Set(activeUnitItems.map(p => getPageStart(p)).filter(Boolean))).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))
      if (starts.length > 0 && !starts.includes(activePageStart)) {
        setActivePageStart(starts[0])
      }
    }
  }, [activeUnit, isBThink1, units, activePageStart])

  if (unitKeys.length === 0) return null

  const items = (units[activeUnit] || [])
    .filter((p: any) => !isBThink1 || getPageStart(p) === activePageStart)
    .sort((a: any, b: any) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' }))

  const level2Tabs = isBThink1
    ? pageStarts
    : (isRazB || isELyrics)
      ? unitKeys.filter(unit => unit.trim().charAt(0).toUpperCase() === activeLetter)
      : isBNce2
        ? unitKeys.filter(unit => getNce2Unit(unit) === activeNce2Unit)
        : isCGiu
          ? unitKeys.filter(unit => {
              const firstPractice = (units[unit] || [])[0];
              if (firstPractice) {
                const match = firstPractice.id.match(/^C-GIU_([a-zA-Z0-9-]+)_/i);
                return match && match[1] === activeCgiuGroup;
              }
              return false;
            })
          : unitKeys

  const activeLevel2Tab = isBThink1 ? activePageStart : activeUnit

  useEffect(() => {
    const timer = setTimeout(() => {
      if (unitsContainerRef.current) {
        const activeBtn = unitsContainerRef.current.querySelector('.db-tab-btn.active') as HTMLElement
        if (activeBtn) {
          const container = unitsContainerRef.current
          const left = activeBtn.offsetLeft - (container.clientWidth / 2) + (activeBtn.clientWidth / 2)
          container.scrollTo({ left, behavior: 'smooth' })
        }
      }
    }, 150)
    return () => clearTimeout(timer)
  }, [activeLevel2Tab])

  const handleLevel2TabChange = (val: string) => {
    if (isBThink1) {
      setActivePageStart(val)
    } else {
      handleUnitChange(val)
    }
  }

  return (
    <section className="db-book" id={`book-${tb}`} ref={sectionRef}>
      <div className="db-book-header">
        <span className="db-book-emoji">{getTextbookEmoji(tb)}</span>
        <h3 className="db-book-title" onClick={() => setIsOpen(!isOpen)} style={{ cursor: 'pointer' }}>{tb}</h3>
        {isTestdrive && onResetTestdrive && (
          <button 
            className="db-book-change-btn"
            onClick={onResetTestdrive}
            style={{
              padding: '4px 0',
              width: '85px',
              fontSize: '0.72rem',
              background: 'var(--accent)',
              color: '#fff',
              border: 'none',
              borderRadius: '4px',
              cursor: 'pointer',
              marginRight: '10px',
              overflow: 'hidden'
            }}
          >
            <span className="db-title-grid">
              <span className={showChinese ? "anim-fade-out" : "anim-fade-in"} key={showChinese ? "en-out" : "en-in"}>
                Change Book
              </span>
              <span className={showChinese ? "anim-fade-in" : "anim-fade-out"} key={showChinese ? "cn-in" : "cn-out"}>
                更换教材
              </span>
            </span>
          </button>
        )}
        <span className="db-book-count">{unitKeys.length} units</span>
        <button
          className="db-book-toggle-btn"
          onClick={() => setIsOpen(!isOpen)}
          aria-label={isOpen ? "Fold book" : "Open book"}
          style={{
            background: 'none',
            border: 'none',
            color: 'var(--text-muted)',
            cursor: 'pointer',
            padding: '4px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            transition: 'transform 0.2s',
          }}
        >
          {isOpen ? (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="18 15 12 9 6 15"></polyline>
            </svg>
          ) : (
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="6 9 12 15 18 9"></polyline>
            </svg>
          )}
        </button>
      </div>

      {isOpen && (
        <div>
        {(isRazB || isELyrics) && (
          <div ref={lettersScrollRef} className="db-letters-tabs" style={{ display: 'flex', gap: '8px', overflowX: 'auto', marginBottom: '2px' }}>
            {letters.map(letter => (
              <button
                key={letter}
                onClick={() => handleLetterChange(letter)}
                className={`db-tab-btn ${activeLetter === letter ? 'active' : ''}`}
                style={{
                  padding: '4px 10px',
                  border: 'none',
                  borderBottom: activeLetter === letter ? '2px solid var(--tab-active-text)' : '2px solid transparent',
                  background: activeLetter === letter ? 'var(--accent-bg)' : 'transparent',
                  cursor: 'pointer',
                  fontWeight: activeLetter === letter ? 'bold' : 'normal',
                  color: activeLetter === letter ? 'var(--tab-active-text)' : 'var(--tab-text)',
                  borderRadius: '4px',
                  whiteSpace: 'nowrap',
                  fontSize: '0.85rem',
                  transition: 'all 0.2s',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minWidth: '28px'
                }}
              >
                {letter}
              </button>
            ))}
          </div>
        )}

        {isBThink1 && (
          <div ref={lettersScrollRef} className="db-letters-tabs" style={{ display: 'flex', gap: '8px', overflowX: 'auto', marginBottom: '2px' }}>
            {unitKeys.map(unit => (
              <button
                key={unit}
                onClick={() => handleUnitChange(unit)}
                className={`db-tab-btn ${activeUnit === unit ? 'active' : ''}`}
                style={{
                  padding: '4px 10px',
                  border: 'none',
                  borderBottom: activeUnit === unit ? '2px solid var(--tab-active-text)' : '2px solid transparent',
                  background: activeUnit === unit ? 'var(--accent-bg)' : 'transparent',
                  cursor: 'pointer',
                  fontWeight: activeUnit === unit ? 'bold' : 'normal',
                  color: activeUnit === unit ? 'var(--tab-active-text)' : 'var(--tab-text)',
                  borderRadius: '4px',
                  whiteSpace: 'nowrap',
                  fontSize: '0.85rem',
                  transition: 'all 0.2s',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minWidth: '28px'
                }}
              >
                {unit}
              </button>
            ))}
          </div>
        )}

        {isBNce2 && (
          <div ref={lettersScrollRef} className="db-letters-tabs" style={{ display: 'flex', gap: '8px', overflowX: 'auto', marginBottom: '2px' }}>
            {nce2Units.map(u => (
              <button
                key={u}
                onClick={() => handleNce2UnitChange(u)}
                className={`db-tab-btn ${activeNce2Unit === u ? 'active' : ''}`}
                style={{
                  padding: '4px 10px',
                  border: 'none',
                  borderBottom: activeNce2Unit === u ? '2px solid var(--tab-active-text)' : '2px solid transparent',
                  background: activeNce2Unit === u ? 'var(--accent-bg)' : 'transparent',
                  cursor: 'pointer',
                  fontWeight: activeNce2Unit === u ? 'bold' : 'normal',
                  color: activeNce2Unit === u ? 'var(--tab-active-text)' : 'var(--tab-text)',
                  borderRadius: '4px',
                  whiteSpace: 'nowrap',
                  fontSize: '0.85rem',
                  transition: 'all 0.2s',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minWidth: '28px'
                }}
              >
                {u}
              </button>
            ))}
          </div>
        )}

        {isCGiu && (
          <div ref={lettersScrollRef} className="db-letters-tabs" style={{ display: 'flex', gap: '8px', overflowX: 'auto', marginBottom: '2px' }}>
            {cgiuGroups.map(group => (
              <button
                key={group}
                onClick={() => handleCgiuGroupChange(group)}
                className={`db-tab-btn ${activeCgiuGroup === group ? 'active' : ''}`}
                style={{
                  padding: '4px 10px',
                  border: 'none',
                  borderBottom: activeCgiuGroup === group ? '2px solid var(--tab-active-text)' : '2px solid transparent',
                  background: activeCgiuGroup === group ? 'var(--accent-bg)' : 'transparent',
                  cursor: 'pointer',
                  fontWeight: activeCgiuGroup === group ? 'bold' : 'normal',
                  color: activeCgiuGroup === group ? 'var(--tab-active-text)' : 'var(--tab-text)',
                  borderRadius: '4px',
                  whiteSpace: 'nowrap',
                  fontSize: '0.85rem',
                  transition: 'all 0.2s',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minWidth: '28px'
                }}
              >
                {group.replace(/^c-giu-/i, '')}
              </button>
            ))}
          </div>
        )}

        <div ref={setUnitsScrollRef} className="db-units-tabs" style={{ display: 'flex', gap: '5px', overflowX: 'auto' }}>
          {level2Tabs.map(tabVal => (
            <button
              key={tabVal}
              onClick={() => handleLevel2TabChange(tabVal)}
              className={`db-tab-btn ${activeLevel2Tab === tabVal ? 'active' : ''}`}
              style={{
                padding: '6px 14px',
                border: 'none',
                borderBottom: activeLevel2Tab === tabVal ? '3px solid var(--tab-active-text)' : '3px solid transparent',
                background: activeLevel2Tab === tabVal ? 'var(--card-bg)' : 'transparent',
                cursor: 'pointer',
                fontWeight: activeLevel2Tab === tabVal ? 'bold' : 'normal',
                color: activeLevel2Tab === tabVal ? 'var(--tab-active-text)' : 'var(--tab-text)',
                borderRadius: '5px 5px 0 0',
                whiteSpace: 'nowrap',
                transition: 'all 0.2s'
              }}
            >
              {formatUnitDisplay(tabVal)}
            </button>
          ))}
        </div>

        <div className="db-unit-card">
          <div key={isBThink1 ? `${activeUnit}-${activePageStart}` : activeUnit} className="db-unit-body">
            {(() => {
              const recallMapItems = items
                .filter((p: any) => p.type.toLowerCase().includes('recall-map'))
                .sort((a: any, b: any) => a.id.localeCompare(b.id, undefined, { numeric: true, sensitivity: 'base' }));

              const getVocabPriority = (type: string) => {
                const t = type.toLowerCase();
                if (t.includes('vocab-guide')) return 1;
                if (t.includes('vocab-master')) return 2;
                if (t.includes('vocab-magician')) return 2.5;
                if (t.includes('spelling-hero')) return 3;
                if (t.includes('phonics-ninja') || t.includes('phonics')) return 4;
                return 5;
              };
              const vocabItems = items
                .filter((p: any) => {
                  const t = p.type.toLowerCase();
                  return (t.includes('vocab') || t.includes('spelling') || t.includes('phonics')) && !t.includes('vocab-song');
                })
                .sort((a: any, b: any) => {
                  const pA = getVocabPriority(a.type);
                  const pB = getVocabPriority(b.type);
                  if (pA !== pB) return pA - pB;
                  return a.id.localeCompare(b.id, undefined, { numeric: true, sensitivity: 'base' });
                });

              const textNavigatorItems = items
                .filter((p: any) => p.type.toLowerCase().includes('text-navigator'))
                .sort((a: any, b: any) => a.id.localeCompare(b.id, undefined, { numeric: true, sensitivity: 'base' }));

              // Collapse multiple separate TN files into a single dashboard entry
              const tnGroupItems: any[] = textNavigatorItems.length > 1
                ? [{
                    ...textNavigatorItems[0],
                    type: 'text-navigator',
                    _tnSiblingIds: textNavigatorItems.slice(1).map((i: any) => i.id),
                    content: {
                      level: textNavigatorItems[0].content?.level,
                      part: textNavigatorItems[0].content?.part,
                      sections: textNavigatorItems.map((i: any) => ({
                        section: i.content?.section ?? i.type,
                        tree: i.content?.tree ?? {},
                      }))
                    }
                  }]
                : textNavigatorItems;

              const passageDecoderItems = items
                .filter((p: any) => p.type.toLowerCase().includes('passage-decoder'))
                .sort((a: any, b: any) => a.id.localeCompare(b.id, undefined, { numeric: true, sensitivity: 'base' }));

              const audioDetectiveItems: any[] = [];
              passageDecoderItems.forEach((p: any) => {
                if (p.type.toLowerCase().endsWith('-s')) {
                  audioDetectiveItems.push({
                    ...p,
                    id: p.id + '-ad',
                    type: 'audio-detective',
                    title: 'Audio Detective'
                  });
                }
              });

              const writingMapItems = items
                .filter((p: any) => p.type.toLowerCase().includes('writing-map'))
                .sort((a: any, b: any) => a.id.localeCompare(b.id, undefined, { numeric: true, sensitivity: 'base' }));

              // Group writing maps by base ID (strip -model-X to combine model essays, keep others separate)
              const wmGroups: { [key: string]: any[] } = {};
              for (const item of writingMapItems) {
                const groupKey = item.id.replace(/-model-x-?\d+$/i, '').replace(/-model-?\d+$/i, '');
                if (!wmGroups[groupKey]) {
                  wmGroups[groupKey] = [];
                }
                wmGroups[groupKey].push(item);
              }

              const wmGroupItems: any[] = [];
              for (const key of Object.keys(wmGroups)) {
                const group = wmGroups[key];
                if (group.length > 1) {
                  wmGroupItems.push({
                    ...group[0],
                    type: 'writing-map',
                    _tnSiblingIds: group.slice(1).map((i: any) => i.id),
                    content: {
                      level: group[0].content?.level,
                      part: group[0].content?.part,
                      writingPrompt: group[0].content?.writingPrompt,
                      tts: group[0].content?.tts,
                      sections: group.flatMap((i: any) => {
                        if (i.content?.sections) return i.content.sections;
                        return [{
                          section: i.content?.section ?? i.type,
                          tree: i.content?.tree ?? {},
                        }];
                      })
                    }
                  });
                } else {
                  wmGroupItems.push(group[0]);
                }
              }

              const sentenceArchitectItems = items
                .filter((p: any) => p.type.toLowerCase().includes('sentence-architect'))
                .sort((a: any, b: any) => a.id.localeCompare(b.id, undefined, { numeric: true, sensitivity: 'base' }));

              const grammarWizardItems = items
                .filter((p: any) => p.type.toLowerCase().includes('grammar-wizard'))
                .sort((a: any, b: any) => a.id.localeCompare(b.id, undefined, { numeric: true, sensitivity: 'base' }));

              const grammarGuardItems = items
                .filter((p: any) => p.type.toLowerCase().includes('grammar-guard'))
                .sort((a: any, b: any) => a.id.localeCompare(b.id, undefined, { numeric: true, sensitivity: 'base' }));

              const readingExpressionItems = items
                .filter((p: any) => p.type.toLowerCase().includes('reading-expression') || p.type.toLowerCase().includes('yb'))
                .sort((a: any, b: any) => (a.title || '').localeCompare(b.title || '', undefined, { numeric: true, sensitivity: 'base' }));

              const matchedIds = new Set([
                ...recallMapItems.map((p: any) => p.id),
                ...vocabItems.map((p: any) => p.id),
                ...textNavigatorItems.map((p: any) => p.id),
                ...passageDecoderItems.map((p: any) => p.id),
                ...readingExpressionItems.map((p: any) => p.id),
                ...audioDetectiveItems.map((p: any) => p.id),
                ...writingMapItems.map((p: any) => p.id),
                ...sentenceArchitectItems.map((p: any) => p.id),
                ...grammarWizardItems.map((p: any) => p.id),
                ...grammarGuardItems.map((p: any) => p.id)
              ]);
              const otherItems = items
                .filter((p: any) => !matchedIds.has(p.id) && !p.type.toLowerCase().includes('vocab-song'))
                .sort((a: any, b: any) => {
                  const typeA = (a.type || '').toLowerCase();
                  const typeB = (b.type || '').toLowerCase();
                  if (typeA && typeB && typeA !== typeB) {
                    return typeA.localeCompare(typeB, undefined, { numeric: true, sensitivity: 'base' });
                  }
                  const idA = (a.id || '').toLowerCase();
                  const idB = (b.id || '').toLowerCase();
                  if (idA && idB && idA !== idB) {
                    return idA.localeCompare(idB, undefined, { numeric: true, sensitivity: 'base' });
                  }
                  return (a.title || '').localeCompare(b.title || '', undefined, { numeric: true, sensitivity: 'base' });
                });

              const groups = [
                { title: '1. Recall Map', items: recallMapItems },
                { title: '2. Vocabulary, Spelling & Phonics', items: vocabItems },
                { title: '3. Text Navigators, Passage Decoders & Reading', items: [...tnGroupItems, ...passageDecoderItems, ...readingExpressionItems, ...audioDetectiveItems] },
                { title: '4. Sentence & Grammar', items: [...grammarWizardItems, ...grammarGuardItems, ...sentenceArchitectItems] },
                { title: '5. Writing Maps', items: wmGroupItems },
                { title: 'Other Practices', items: otherItems }
              ].filter(g => g.items.length > 0);

              const getIcon = (typeStr: string) => {
                const t = typeStr.toLowerCase();
                if (t.includes('vocab-guide')) return '📚';
                if (t.includes('vocab-master')) return '🔥';
                if (t.includes('vocab-magician')) return '🪄';
                if (t.includes('vocab')) return '📚';
                if (t.includes('spelling')) return '✏️';
                if (t.includes('phonics-ninja') || t.includes('phonics')) return '🥷';
                if (t.includes('sentence')) return '🏗️';
                if (t.includes('recall')) return '🗺️';
                if (t.includes('writing')) return '📝';
                if (t.includes('text-navigator')) return '🧭';
                if (t.includes('grammar-wizard')) return '🧙‍♂️';
                if (t.includes('grammar-guard')) return '🛡️';
                if (t.includes('reading-expression') || t.includes('yb')) return '💡';
                if (t.includes('passage-decoder')) return '📖';
                if (t.includes('audio-detective')) return '🎧';
                if (t.includes('bug-hunter')) return '🐛';
                if (t.includes('irregular-verb') || t.includes('irregular')) return '⚡';
                if (t.includes('verb-expression') || t.includes('expression')) return '💡';
                return PRACTICE_TYPE_ICONS[typeStr] ?? '▶️';
              };

              const formatType = (t: string) => t.split('-').map((w: string) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

              return groups.map((group, idx) => (
                <div key={group.title} className="db-practice-group">
                  {idx > 0 && <div style={{ height: '1px', background: 'var(--border)', margin: '12px 16px', opacity: 0.6 }} />}
                  <ul className="db-practice-list">
                    {group.items.map((p: any) => {
                      let doneCount = 0;
                      let total = 0;
                      let avg = 0;
                      const isVM = p.type.toLowerCase().includes('vocab-master');
                      const isSH = p.type.toLowerCase().includes('spelling-hero');
                      const isPN = p.type.toLowerCase().includes('phonics-ninja') || p.type.toLowerCase().includes('phonics');
                      const isSA = p.type.toLowerCase().includes('sentence-architect');
                      const isGW = p.type.toLowerCase().includes('grammar-wizard');
                      const isGG = p.type.toLowerCase().includes('grammar-guard');
                      const isYB = p.type.toLowerCase().includes('reading-expression') || p.type.toLowerCase().includes('yb');
                      const isPD = p.type.toLowerCase().includes('passage-decoder');
                      const isAD = p.type.toLowerCase().includes('audio-detective');
                      const isTN = p.type.toLowerCase().includes('text-navigator');
                      const isWM = p.type.toLowerCase().includes('writing-map');
                      const isCloze = p.type.toLowerCase().includes('cloze');

                      if ((isVM || isSA || isGW || isGG || isPN || isYB) && p.content?.challenges) {
                        total = p.content.challenges.length;
                        let sumMax = 0;
                        for (const chal of p.content.challenges) {
                          const chalRecords = records.filter((r: any) => r.unit === `${p.id} (${chal.title})` && !r.unfinished);
                          if (chalRecords.length > 0) {
                            doneCount++;
                            sumMax += Math.max(...chalRecords.map((r: any) => r.score));
                          }
                        }
                        if (doneCount > 0) avg = Math.round(sumMax / doneCount);
                      } else if ((isPD || isAD || isCloze) && p.content?.sections) {
                        total = p.content.sections.length;
                        let sumMax = 0;
                        const baseId = isAD ? p.id.replace(/-ad$/, '') : p.id;
                        for (const sec of p.content.sections) {
                          const secRecords = records.filter((r: any) => (r.unit === `${baseId} (${sec.title})` || r.unit === `${p.id} (${sec.title})`) && !r.unfinished);
                          if (secRecords.length > 0) {
                            doneCount++;
                            sumMax += Math.max(...secRecords.map((r: any) => r.score));
                          }
                        }
                        if (doneCount > 0) avg = Math.round(sumMax / doneCount);
                      } else if (isTN) {
                        // Multi-section format: { sections: [{section, tree}] }; single: { tree, section }
                        const tnSections: { section: string }[] = p.content?.sections ?? (p.content?.tree ? [{ section: p.content.section }] : []);
                        total = tnSections.length;
                        let sumMax = 0;
                        for (const sec of tnSections) {
                          const secRecords = records.filter((r: any) => r.unit === `${p.id} (${sec.section})` && !r.unfinished);
                          if (secRecords.length > 0) {
                            doneCount++;
                            sumMax += Math.max(...secRecords.map((r: any) => r.score));
                          }
                        }
                        if (doneCount > 0) avg = Math.round(sumMax / doneCount);
                      }


                      if (isSH && p.content?.spelling_words) {
                        const wordCount = p.content.spelling_words.length;
                        total = Math.ceil((wordCount * 2) / 10);
                        let sumMax = 0;
                        for (let i = 1; i <= total; i++) {
                          const chalRecords = records.filter((r: any) => r.unit === `${p.id} (Challenge ${i})` && !r.unfinished);
                          if (chalRecords.length > 0) {
                            doneCount++;
                            sumMax += Math.max(...chalRecords.map((r: any) => r.score));
                          }
                        }
                        if (doneCount > 0) {
                          avg = Math.round(sumMax / doneCount);
                        } else {
                          try {
                            const raw = localStorage.getItem(`sh-stats-${p.id}`);
                            if (raw) {
                              const allStats = JSON.parse(raw);
                              let sumBest = 0;
                              for (let i = 1; i <= total; i++) {
                                const s = allStats[`ch-${i}`];
                                if (s && s.lifetime.attempts > 0) {
                                  doneCount++;
                                  sumBest += s.lifetime.best;
                                }
                              }
                              if (doneCount > 0) avg = Math.round(sumBest / doneCount);
                            }
                          } catch { }
                        }
                      }

                      const getGrade = (a: number) => {
                        if (a >= 100) return 'S';
                        if (a >= 90) return 'A';
                        if (a >= 80) return 'B';
                        if (a >= 70) return 'C';
                        return 'F';
                      };

                      const cleanType = p.type.replace(/^p\d+-p\d+-/i, '').replace(/^p\d+-/i, '').toLowerCase();
                      const isTest = cleanType === 'test' || cleanType.endsWith('-test') || cleanType.startsWith('test-') || cleanType.includes('-test-') || cleanType.split('-').includes('test');
                      const testRecords = isTest ? records.filter((r: any) => r.unit === `${p.id} (Test Sheet)` && !r.unfinished) : [];
                      let highestGrade = null;
                      if (isTest && testRecords.length > 0) {
                        const highestScore = Math.max(...testRecords.map((r: any) => r.score));
                        highestGrade = getGrade(highestScore);
                      }

                      const percent = total > 0 ? Math.round((doneCount / total) * 100) : 0;
                      const getProgressColor = (p: number) => {
                        if (p <= 20) return '#f97316';
                        if (p <= 40) return '#f59e0b';
                        if (p <= 60) return '#eab308';
                        if (p <= 80) return '#84cc16';
                        return '#22c55e';
                      };

                      const isVG = p.type.toLowerCase().includes('vocab-guide');

                      return (
                        <li key={p.id}>
                          <Link 
                            to={`/practice/${p.id}`}
                            state={p._tnSiblingIds ? { tnSiblingIds: p._tnSiblingIds } : undefined}
                            className="db-practice-link"
                            onClick={() => {
                              sessionStorage.setItem('last-active-textbook', p.textbook);
                              sessionStorage.setItem('last-active-unit', p.unit);
                              const pageStart = matchPageStart(p.type); // Helper needed or imported
                              if (pageStart) {
                                sessionStorage.setItem('last-active-page', pageStart);
                              }
                            }}
                          >
                            <span className="db-practice-icon">{getIcon(p.type)}</span>
                            <span className="db-practice-name">
                              <FadingPracticeName 
                                name={(() => {
                                  if (p.type.toLowerCase().includes('bug-hunter')) {
                                    return 'Bug Hunter';
                                  }
                                  if (p.type.toLowerCase().includes('writing-map')) {
                                    const matchSuffix = p.type.match(/writing-map-(.+)$/i);
                                    if (matchSuffix) {
                                      const suffix = matchSuffix[1];
                                      if (suffix.toLowerCase() === 'jz') {
                                        return 'Writing Map JZ';
                                      }
                                      return `Writing Map ${suffix.split('-').map((w: string) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')}`;
                                    }
                                    return 'Writing Map';
                                  }
                                  const matchYb = p.type.match(/^(?:a10-)?yb(?:-(\d+))?(?:-reading-expression)?$/i) || p.type.match(/^reading-expression(?:-(\d+))?$/i);
                                  if (matchYb) {
                                    return matchYb[1] ? `Reading & Expression ${matchYb[1]}` : 'Reading & Expression';
                                  }
                                  const matchYp = p.type.match(/^(?:a10-)?yp-(\d+)$/i) || p.type.match(/^passage-cloze(?:-(\d+))?$/i);
                                  if (matchYp) {
                                    return matchYp[1] ? `Grammar Fill ${matchYp[1]}` : 'Grammar Fill';
                                  }
                                  return formatType(p.type);
                                })()} 
                                showChinese={showChinese} 
                              />
                            </span>
                            {p.type.toLowerCase().includes('recall') && recallMapTitles[p.id] && (
                              <span style={{ marginLeft: 'auto', fontSize: '0.85em', color: 'var(--text-secondary)', fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '55%' }}>
                                {recallMapTitles[p.id]}
                              </span>
                            )}
                            {isVG && (
                              <div 
                                className="vg-stats-buttons"
                                style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                }}
                              >
                                {(p?.has_vocab_song || p?.content?.has_vocab_song || items.some((x: any) => x.id === p.id.replace(/vocab-guide/i, 'vocab-song'))) && (
                                <button 
                                  className="vg-song-btn no-shake" 
                                  onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    handleOpenVgModal(p, 'song');
                                  }} 
                                  title="Vocab Song"
                                  style={{ padding: '1px 7px', fontSize: '0.75rem', height: '22px' }}
                                >
                                  🎵
                                </button>
                                )}
                                <button 
                                  className="vg-story-prompt-btn no-shake" 
                                  onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    handleOpenVgModal(p, 'story-prompt');
                                  }} 
                                  title="AI Story Prompt"
                                  style={{ padding: '1px 7px', fontSize: '0.75rem', height: '22px' }}
                                >
                                  🤖
                                </button>
                                <button 
                                  className="vg-dictation-btn no-shake" 
                                  onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    handleOpenVgModal(p, 'dictation');
                                  }} 
                                  title="Start Dictation"
                                  style={{ padding: '1px 7px', fontSize: '0.75rem', height: '22px' }}
                                >
                                  ✍️
                                </button>
                                <button 
                                  className="vg-recall-btn no-shake" 
                                  onClick={(e) => {
                                    e.preventDefault();
                                    e.stopPropagation();
                                    handleOpenVgModal(p, 'recall');
                                  }} 
                                  title="Start Rapid Thinking Practice"
                                  style={{ padding: '1px 7px', fontSize: '0.75rem', height: '22px' }}
                                >
                                  💡
                                </button>
                                {(() => {
                                  const weightsKey = `ep-vg-weights-${p.id}`;
                                  const weights = { ...loadLocalWeights(weightsKey), ...(remoteWeights[weightsKey] || {}) };
                                  const totalWords = typeof p.content?.wordCount === 'number' ? p.content.wordCount : typeof p.total === 'number' ? p.total : typeof p.wordCount === 'number' ? p.wordCount : undefined;
                                  const diffScore = computeVocabDifficultyScore(weights, totalWords);
                                  return (
                                    <span
                                      className={`vg-difficulty-score-badge ${diffScore >= 4 ? 'hard' : diffScore <= 2 ? 'easy' : ''}`}
                                      title={`Vocab Difficulty Index: ${diffScore.toFixed(1)}`}
                                    >
                                      {diffScore.toFixed(1)}
                                    </span>
                                  );
                                })()}
                              </div>
                            )}
                            {(isTN || isWM) && (
                              <button
                                className="tn-recall-btn no-shake"
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  handleOpenTnRecall(p);
                                }}
                                title="Start Sentence Recall Practice"
                                style={{ padding: '1px 7px', fontSize: '0.75rem', height: '22px' }}
                              >
                                💡
                              </button>
                            )}
                            {(isVM || isSH || isPN || isSA || isGW || isGG || isYB || isPD || isAD || isTN) && total > 0 && (
                              <div
                                style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.68rem', opacity: 0.9 }}
                                title={doneCount > 0 ? `Completed ${doneCount} practices out of ${total}. Average score ${avg}% (grade ${getGrade(avg)})` : `Completed 0 practices out of ${total}.`}
                              >
                                <div style={{ position: 'relative', width: '48px', height: '18px', background: 'var(--code-bg)', borderRadius: '4px', border: '1px solid var(--border)', overflow: 'hidden' }}>
                                  <div style={{ position: 'absolute', top: 0, left: 0, height: '100%', width: `${percent}%`, background: getProgressColor(percent), opacity: 0.4, transition: 'width 0.3s ease, background-color 0.3s ease' }} />
                                  <div style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold' }}>
                                    {doneCount}/{total}
                                  </div>
                                </div>
                                {doneCount > 0 && (
                                  <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', height: '18px', width: '20px', background: 'var(--text-h)', color: 'var(--bg)', borderRadius: '4px', fontWeight: 'bold' }}>
                                    {getGrade(avg)}
                                  </span>
                                )}
                              </div>
                            )}
                            {isTest && (
                              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.68rem', opacity: 0.9 }}>
                                {highestGrade && (
                                  <span style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', height: '18px', width: '20px', background: 'var(--text-h)', color: 'var(--bg)', borderRadius: '4px', fontWeight: 'bold' }}>
                                    {highestGrade}
                                  </span>
                                )}
                                {testRecords.length > 0 && (
                                  <span 
                                    onClick={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      setSelectedTestPractice(p);
                                      setSelectedTestAttempts(testRecords);
                                    }}
                                    className="test-attempts-count-badge"
                                    style={{
                                      cursor: 'pointer',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      height: '18px',
                                      width: '20px',
                                      background: 'var(--tab-active-text)',
                                      color: 'var(--bg)',
                                      borderRadius: '4px',
                                      fontWeight: 'bold',
                                      pointerEvents: 'auto'
                                    }}
                                    title={showChinese ? '查看测试历史' : 'View Test History'}
                                  >
                                    {testRecords.length}
                                  </span>
                                )}
                              </div>
                            )}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ));
            })()}
          </div>
        </div>
      </div>
    )}
    
    {selectedTestAttempts && selectedTestPractice && (
      <div style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100vw',
        height: '100vh',
        background: 'rgba(0, 0, 0, 0.75)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 9999
      }}>
        <div style={{
          background: 'var(--card-bg)',
          border: '1px solid var(--border)',
          borderRadius: '16px',
          width: '90%',
          maxWidth: '500px',
          padding: '24px',
          boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.5)'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
            <h3 style={{ color: 'var(--text-h)', margin: 0, fontSize: '1.2rem' }}>
              {showChinese ? '测试记录历史' : 'Test Attempt History'}
            </h3>
            <button 
              onClick={() => {
                setSelectedTestAttempts(null);
                setSelectedTestPractice(null);
              }}
              style={{
                background: 'transparent',
                border: 'none',
                color: 'var(--text)',
                fontSize: '1.2rem',
                cursor: 'pointer'
              }}
            >
              ❌
            </button>
          </div>
          
          <div style={{ maxHeight: '300px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {selectedTestAttempts.map((attempt, index) => {
              const dateStr = new Date(attempt.createdAt).toLocaleString();
              const scorePercent = attempt.score;
              const getAttemptGrade = (a: number) => {
                if (a >= 100) return 'S';
                if (a >= 90) return 'A';
                if (a >= 80) return 'B';
                if (a >= 70) return 'C';
                return 'F';
              };
              return (
                <div 
                  key={attempt.id}
                  onClick={() => handleViewAttemptDetails(attempt)}
                  style={{
                    padding: '12px 16px',
                    background: 'var(--bg)',
                    border: '1px solid var(--border)',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    transition: 'transform 0.15s, border-color 0.15s'
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = 'var(--tab-active-text)';
                    e.currentTarget.style.transform = 'scale(1.02)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.borderColor = 'var(--border)';
                    e.currentTarget.style.transform = 'scale(1)';
                  }}
                >
                  <div>
                    <div style={{ color: 'var(--text-h)', fontWeight: 'bold', fontSize: '0.9rem' }}>
                      Attempt #{selectedTestAttempts.length - index}
                    </div>
                    <div style={{ color: 'var(--text)', fontSize: '0.75rem', marginTop: '2px' }}>
                      {dateStr}
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{
                      fontSize: '0.85rem',
                      fontWeight: 'bold',
                      color: scorePercent >= 60 ? '#10b981' : '#ef4444'
                    }}>
                      {scorePercent}%
                    </span>
                    <span style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      height: '18px',
                      width: '20px',
                      background: 'var(--text-h)',
                      color: 'var(--bg)',
                      borderRadius: '4px',
                      fontWeight: 'bold',
                      fontSize: '0.7rem'
                    }}>
                      {getAttemptGrade(scorePercent)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    )}

    {selectedAttemptForDetails && selectedTestPractice && (
      <div style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100vw',
        height: '100vh',
        background: 'var(--bg)',
        zIndex: 10000,
        overflowY: 'auto'
      }}>
        {loadingContent ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', color: 'var(--text-h)' }}>
            <div style={{ width: '32px', height: '32px', border: '4px solid var(--border)', borderTopColor: 'var(--tab-active-text)', borderRadius: '50%', animation: 'spin 1s linear infinite', marginBottom: '16px' }} />
            <div>{showChinese ? '正在加载测试内容...' : 'Loading test content...'}</div>
            <style>{`
              @keyframes spin {
                to { transform: rotate(360deg); }
              }
            `}</style>
          </div>
        ) : activeTestFullContent ? (
          <TestSheetShell 
            data={activeTestFullContent}
            practiceId={selectedTestPractice.id}
            unit={selectedTestPractice.unit}
            textbook={selectedTestPractice.textbook}
            initialAnswers={selectedAttemptForDetails.answers || {}}
            initialSubmitted={true}
            initialScore={selectedAttemptForDetails.score}
            onCloseReadOnly={() => {
              setSelectedAttemptForDetails(null);
              setActiveTestFullContent(null);
            }}
          />
        ) : null}
      </div>
    )}
    {loadingVg && (
      <div style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100vw',
        height: '100vh',
        background: 'rgba(0, 0, 0, 0.65)',
        backdropFilter: 'blur(6px)',
        zIndex: 10000,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        color: '#ffffff'
      }}>
        <div style={{
          width: '36px',
          height: '36px',
          border: '4px solid rgba(255, 255, 255, 0.2)',
          borderTopColor: 'var(--tab-active-text, #3b82f6)',
          borderRadius: '50%',
          animation: 'vg-spin 0.8s linear infinite',
          marginBottom: '16px'
        }} />
        <div style={{ fontSize: '1.05rem', fontWeight: 600, letterSpacing: '0.5px' }}>
          {showChinese ? '正在加载...' : 'Loading...'}
        </div>
        <style>{`
          @keyframes vg-spin {
            to { transform: rotate(360deg); }
          }
        `}</style>
      </div>
    )}

    {activeVgModal && activeVgModal.type === 'flashcards' && (
      <VocabFlashcardModal
        vocab={activeVgModal.vocab}
        textbook={activeVgModal.practice.textbook}
        practiceId={activeVgModal.practice.id}
        isCf={activeVgModal.isCf}
        onClose={() => setActiveVgModal(null)}
      />
    )}

    {activeVgModal && activeVgModal.type === 'song' && (
      <VocabSongModal
        isOpen={true}
        vocabGuideId={activeVgModal.practice.id}
        vocab={activeVgModal.vocab}
        unitTitle={activeVgModal.practice.title}
        onClose={() => setActiveVgModal(null)}
      />
    )}

    {activeVgModal && activeVgModal.type === 'story-prompt' && (
      <VocabStoryPromptModal
        vocab={activeVgModal.vocab}
        onClose={() => setActiveVgModal(null)}
      />
    )}

    {activeVgModal && activeVgModal.type === 'dictation' && (
      <VocabDictationModal
        vocab={activeVgModal.vocab}
        chunks={activeVgModal.chunks}
        textbook={activeVgModal.practice.textbook}
        isCf={activeVgModal.isCf}
        onClose={() => setActiveVgModal(null)}
      />
    )}

    {activeVgModal && activeVgModal.type === 'recall' && (
      <VocabRecallModal
        vocab={activeVgModal.vocab}
        formatMeaning={formatMeaning}
        textbook={activeVgModal.practice.textbook}
        practiceId={activeVgModal.practice.id}
        isCf={activeVgModal.isCf}
        onClose={() => setActiveVgModal(null)}
      />
    )}
      <TnRecallModal
        isOpen={Boolean(tnRecallModal)}
        title={tnRecallModal?.title || ''}
        sentences={tnRecallModal?.sentences || []}
        sections={tnRecallModal?.sections}
        book={tnRecallModal?.book}
        isCf={tnRecallModal?.isCf}
        onClose={() => setTnRecallModal(null)}
      />
    </section>
  )
}

function matchPageStart(type: string) {
  const match = type.match(/^p\d+/i)
  return match ? match[0].toUpperCase() : ''
}
