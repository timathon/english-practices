import React, { useMemo, useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';

function speakWord(text: string) {
  if (typeof window === 'undefined' || !window.speechSynthesis) return;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = 'en-GB';
  window.speechSynthesis.speak(utter);
}

interface VocabItem {
  word: string;
  meaning?: string;
  syllable_type?: string;
}

interface VocabSyllableModalProps {
  vocab: VocabItem[];
  level?: string;
  onClose: () => void;
}

const VOWELS = ['a', 'e', 'i', 'o', 'u'] as const;

const VOWEL_TEAMS = [
  'igh', 'eigh', 'augh', 'ough',
  'ai', 'ay', 'ea', 'ee', 'ei', 'ey',
  'ie', 'oa', 'oe', 'oi', 'oy', 'oo',
  'ou', 'ow', 'au', 'aw', 'eu', 'ew',
  'ui', 'ue', 'uy',
];

function getPrimaryVowel(word: string): (typeof VOWELS)[number] | null {
  const clean = word.toLowerCase().replace(/[^a-z]/g, '');
  for (const ch of clean) {
    if ((VOWELS as readonly string[]).includes(ch)) {
      return ch as (typeof VOWELS)[number];
    }
  }
  return null;
}

function getVowelTeam(word: string): string {
  const clean = word.toLowerCase().replace(/[^a-z]/g, '');
  for (const team of VOWEL_TEAMS) {
    if (clean.includes(team)) return team;
  }
  return 'other';
}

export const VocabSyllableModal: React.FC<VocabSyllableModalProps> = ({
  vocab,
  level,
  onClose,
}) => {
  const [selectedWord, setSelectedWord] = useState<{ item: VocabItem; x: number; y: number } | null>(null);
  const pillTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
      if (pillTimerRef.current) window.clearTimeout(pillTimerRef.current);
    };
  }, []);
  const { closedOpenMatrix, vowelTeamRows, otherRows } = useMemo(() => {
    const matrix: Record<string, { closed: VocabItem[]; open: VocabItem[] }> = {
      a: { closed: [], open: [] },
      e: { closed: [], open: [] },
      i: { closed: [], open: [] },
      o: { closed: [], open: [] },
      u: { closed: [], open: [] },
    };

    const teamsMap: Record<string, VocabItem[]> = {};
    const rControlled: VocabItem[] = [];
    const cLe: VocabItem[] = [];
    const multiSyllable: VocabItem[] = [];
    const phrases: VocabItem[] = [];

    for (const item of vocab) {
      const word = (item.word || '').trim();
      const st = (item.syllable_type || '').trim();
      const isPhrase = st === 'phrase' || word.includes(' ');

      if (isPhrase) {
        phrases.push(item);
        continue;
      }

      if (st.includes('闭音节') || /closed/i.test(st)) {
        const v = getPrimaryVowel(word);
        if (v) matrix[v].closed.push(item);
      } else if (st.includes('开音节') || /open|vce/i.test(st)) {
        const v = getPrimaryVowel(word);
        if (v) matrix[v].open.push(item);
      } else if (st.includes('元音字母组合') || /vowel\s*team/i.test(st)) {
        const team = getVowelTeam(word);
        if (!teamsMap[team]) teamsMap[team] = [];
        teamsMap[team].push(item);
      } else if (st.includes('r控制') || /r-controlled/i.test(st)) {
        rControlled.push(item);
      } else if (st.includes('辅音+le') || /c-le/i.test(st)) {
        cLe.push(item);
      } else if (st.includes('-')) {
        multiSyllable.push(item);
      } else if (st) {
        multiSyllable.push(item);
      }
    }

    const sortedTeams = Object.entries(teamsMap).sort(([a], [b]) => a.localeCompare(b));

    const others: { label: string; items: VocabItem[] }[] = [];
    if (rControlled.length > 0) others.push({ label: 'r控制音节 (R-Controlled)', items: rControlled });
    if (cLe.length > 0) others.push({ label: '辅音+le音节 (C-le)', items: cLe });
    if (multiSyllable.length > 0) others.push({ label: '多音节 (Multi-syllable)', items: multiSyllable });
    if (phrases.length > 0) others.push({ label: '词组 / 短语 (Phrases)', items: phrases });

    return {
      closedOpenMatrix: matrix,
      vowelTeamRows: sortedTeams,
      otherRows: others,
    };
  }, [vocab]);

  const renderWordChip = (item: VocabItem, showBreakdown = false) => {
    const isSelected = selectedWord?.item.word === item.word;
    return (
      <button
        key={item.word}
        type="button"
        className={`vg-syllable-chip ${isSelected ? 'active' : ''}`}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const x = Math.min(Math.max(rect.left + rect.width / 2, 100), window.innerWidth - 100);
          const y = Math.max(rect.top - 10, 44);
          setSelectedWord({ item, x, y });
          if (pillTimerRef.current) window.clearTimeout(pillTimerRef.current);
          pillTimerRef.current = window.setTimeout(() => setSelectedWord(null), 2500);
          speakWord(item.word);
        }}
      >
        <span className="vg-syllable-chip-word">
          {showBreakdown && item.syllable_type?.includes('-') ? item.syllable_type : item.word}
        </span>
      </button>
    );
  };

  return createPortal(
    <div className="vg-syllable-modal-overlay" onClick={onClose}>
      <div className="vg-syllable-modal" onClick={(e) => e.stopPropagation()}>
        <div className="vg-syllable-modal-header">
          <div>
            <h3>🔤 音节分类表 (Syllable Types)</h3>
            {level && <span className="vg-syllable-modal-sub">{level}</span>}
          </div>
          <button type="button" className="vg-syllable-modal-close" onClick={onClose}>
            &times;
          </button>
        </div>

        <div className="vg-syllable-modal-body">
          {/* Table 1: 2D Closed vs Open */}
          <div className="vg-syllable-section">
            <h4 className="vg-syllable-section-title">1. 闭音节 &amp; 开音节 (Closed &amp; Open Syllables)</h4>
            <div className="vg-syllable-table-wrap">
              <table className="vg-syllable-table">
                <thead>
                  <tr>
                    <th style={{ width: '56px' }}>元音</th>
                    <th>闭音节 (Closed)</th>
                    <th>开音节 (Open / VCe)</th>
                  </tr>
                </thead>
                <tbody>
                  {VOWELS.map((v) => (
                    <tr key={v}>
                      <td className="vg-syllable-row-title">{v.toUpperCase()} / {v}</td>
                      <td>
                        <div className="vg-syllable-chip-list">
                          {closedOpenMatrix[v].closed.length > 0
                            ? closedOpenMatrix[v].closed.map((item) => renderWordChip(item))
                            : <span className="vg-syllable-empty">—</span>}
                        </div>
                      </td>
                      <td>
                        <div className="vg-syllable-chip-list">
                          {closedOpenMatrix[v].open.length > 0
                            ? closedOpenMatrix[v].open.map((item) => renderWordChip(item))
                            : <span className="vg-syllable-empty">—</span>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Table 2: Vowel Teams */}
          {vowelTeamRows.length > 0 && (
            <div className="vg-syllable-section">
              <h4 className="vg-syllable-section-title">2. 元音字母组合 (Vowel Teams)</h4>
              <div className="vg-syllable-table-wrap">
                <table className="vg-syllable-table">
                  <thead>
                    <tr>
                      <th style={{ width: '80px' }}>组合</th>
                      <th>单词</th>
                    </tr>
                  </thead>
                  <tbody>
                    {vowelTeamRows.map(([team, items]) => (
                      <tr key={team}>
                        <td className="vg-syllable-row-title">{team}</td>
                        <td>
                          <div className="vg-syllable-chip-list">
                            {items.map((item) => renderWordChip(item))}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Table 3: Other Syllable Types */}
          {otherRows.length > 0 && (
            <div className="vg-syllable-section">
              <h4 className="vg-syllable-section-title">3. 其他音节与词组 (Other Types)</h4>
              <div className="vg-syllable-table-wrap">
                <table className="vg-syllable-table">
                  <thead>
                    <tr>
                      <th style={{ width: '160px' }}>类型</th>
                      <th>单词</th>
                    </tr>
                  </thead>
                  <tbody>
                    {otherRows.map((row) => (
                      <tr key={row.label}>
                        <td className="vg-syllable-row-title">{row.label}</td>
                        <td>
                          <div className="vg-syllable-chip-list">
                            {row.items.map((item) =>
                              renderWordChip(item, row.label.includes('Multi-syllable'))
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
      {selectedWord && (
        <div
          className="vg-syllable-meaning-pill"
          style={{ left: selectedWord.x, top: selectedWord.y }}
        >
          <span className="vg-syllable-pill-cn">{selectedWord.item.meaning || '暂无释义'}</span>
        </div>
      )}
    </div>,
    document.body
  );
};
