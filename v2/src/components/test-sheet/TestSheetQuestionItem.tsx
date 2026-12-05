import { useState } from 'react'
import type React from 'react'
import type { Question, Section, HighlightedSentence } from './TestSheetTypes'
import {
  isAnswerCorrect,
  resolveOptionIndex,
  renderPromptText,
  cleanOptionText,
  formatOptionWithLetter,
  parseWordBlocks,
  formatSentenceFromBlocks,
  toRomanNumeral
} from './testSheetUtils'

import { TestSheetAudioPlayer } from './TestSheetAudioPlayer'
import { TestSheetInteractivePassage } from './TestSheetPassage'

interface TestSheetQuestionItemProps {
  q: Question
  section: Section
  index: number
  submitted: boolean
  userAnswers: Record<string, string | number | boolean>
  selectedBlocksMap: Record<string, number[]>
  setSelectedBlocksMap: React.Dispatch<React.SetStateAction<Record<string, number[]>>>
  handleAnswerChange: (qId: string, value: string | number | boolean, section?: Section) => void
  textbook: string
  replayCounts: Record<string, number>
  onPlayIncrement: (key: string) => void
  onPlayingStateChange?: (key: string, isPlaying: boolean, stopAudio: () => void) => void
  activePlayingKey?: string | null
  highlightedSentence?: HighlightedSentence | null
  setHighlightedSentence?: React.Dispatch<React.SetStateAction<HighlightedSentence | null>>
}

export function TestSheetQuestionItem({
  q,
  section,
  index,
  submitted,
  userAnswers,
  selectedBlocksMap,
  setSelectedBlocksMap,
  handleAnswerChange,
  textbook,
  replayCounts,
  onPlayIncrement,
  onPlayingStateChange,
  activePlayingKey,
  highlightedSentence,
  setHighlightedSentence
}: TestSheetQuestionItemProps) {
  const isUserCorrect = isAnswerCorrect(userAnswers[q.id], q.answer, section, q.type, q.options)
  const [showOptions, setShowOptions] = useState(false)

  const renderAudioPlayer = () => {
    if (!q.audio) return null
    return (
      <TestSheetAudioPlayer
        audio={q.audio}
        audioKey={`q_${q.id}`}
        textbook={textbook}
        submitted={submitted}
        replayCounts={replayCounts}
        onPlayIncrement={onPlayIncrement}
        onPlayingStateChange={onPlayingStateChange}
        activePlayingKey={activePlayingKey}
      />
    )
  }

  const renderListeningScriptAfterSubmit = () => {
    if (!submitted || !q.audio?.text) return null
    return (
      <div
        className="ts-reading-comprehension-passage"
        style={{
          margin: '8px 0',
          padding: '10px 14px',
          background: '#f8fafc',
          borderLeft: '3px solid #8b5cf6',
          borderRadius: '4px',
          lineHeight: '1.6',
          fontSize: '0.98em',
          color: '#334155'
        }}
      >
        <div style={{ fontWeight: 700, fontSize: '0.85rem', color: '#6d28d9', marginBottom: '4px' }}>
          🎧 听力原文:
        </div>
        {setHighlightedSentence ? (
          <TestSheetInteractivePassage
            passageText={q.audio.text}
            highlightedSentence={highlightedSentence ?? null}
            setHighlightedSentence={setHighlightedSentence}
          />
        ) : (
          <div style={{ fontStyle: 'italic' }}>{q.audio.text}</div>
        )}
      </div>
    )
  }

  const effectiveSectionType = (q.type === 'multiple-choice' || (q.options && q.options.length > 0 && section.type !== 'reading-comprehension' && section.type !== 'cloze-passage' && section.type !== 'cloze-passage-wordbank' && section.type !== 'dialogue-completion'))
    ? 'multiple-choice'
    : section.type

  switch (effectiveSectionType) {
    case 'fill-in-the-blank-wordbank': {
      const promptText = q.prompt || ''
      const parts = promptText.split(/_{2,}/)
      const currentAnsRaw = String(userAnswers[q.id] || '')
      const currentAnswersList = currentAnsRaw.includes('|||')
        ? currentAnsRaw.split('|||')
        : (parts.length - 1 > 1 ? currentAnsRaw.split(' ') : [currentAnsRaw])

      const handleBlankChange = (blankIdx: number, val: string) => {
        if (parts.length - 1 === 1) {
          handleAnswerChange(q.id, val, section)
        } else {
          const nextList = []
          for (let b = 0; b < parts.length - 1; b++) {
            nextList.push(b === blankIdx ? val : (currentAnswersList[b] || ''))
          }
          handleAnswerChange(q.id, nextList.join('|||'), section)
        }
      }

      const isWordSelectedElsewhere = (word: string, currentBlankIdx: number) => {
        // Check other questions
        const inOtherQ = section.questions.some(otherQ => {
          if (otherQ.id === q.id) return false
          const ans = userAnswers[otherQ.id]
          if (ans === undefined || ans === null || ans === '') return false
          const tokens = String(ans).includes('|||') ? String(ans).split('|||') : [String(ans)]
          return tokens.some(t => t.trim().toLowerCase() === word.trim().toLowerCase())
        })
        if (inOtherQ) return true
        // Check other blanks in the same question
        for (let b = 0; b < currentAnswersList.length; b++) {
          if (b !== currentBlankIdx && (currentAnswersList[b] || '').trim().toLowerCase() === word.trim().toLowerCase()) {
            return true
          }
        }
        return false
      }

      return (
        <div key={q.id} className={`ts-question-card ${submitted ? (isUserCorrect ? 'correct' : 'wrong') : ''}`}>
          <div className="ts-question-header">
            <span className="ts-question-num">{index + 1}.</span>
            <span className="ts-question-prompt">
              {parts.map((part, pIdx) => {
                const val = currentAnswersList[pIdx] || ''
                return (
                  <span key={pIdx}>
                    {renderPromptText(part)}
                    {pIdx < parts.length - 1 && (
                      <select
                        className="ts-wordbank-select"
                        value={val}
                        disabled={submitted}
                        onChange={(e) => handleBlankChange(pIdx, e.target.value)}
                      >
                        <option value="">-- Choose --</option>
                        {section.wordbank?.map(word => {
                          const exampleQ = section.questions.find(otherQ => otherQ.isExample && String(otherQ.answer) === String(word))
                          const isUsed = isWordSelectedElsewhere(word, pIdx)

                          let suffix = ''
                          let isOptDisabled = false

                          if (exampleQ && !q.isExample) {
                            const exIdx = section.questions.findIndex(otherQ => otherQ.id === exampleQ.id)
                            suffix = ` 🔹(${exIdx + 1} 例)`
                            isOptDisabled = true
                          } else if (isUsed) {
                            isOptDisabled = true
                            suffix = ' 🔹(已选)'
                          }

                          return (
                            <option
                              key={word}
                              value={word}
                              disabled={isOptDisabled}
                              style={isOptDisabled ? { color: '#94a3b8' } : undefined}
                            >
                              {word.replace(/<[^>]+>/g, '')}{suffix}
                            </option>
                          )
                        })}
                      </select>
                    )}
                  </span>
                )
              })}
            </span>
          </div>

          {submitted && (
            <div className="ts-feedback-detail">
              {!isUserCorrect && (
                <p className="ts-correct-ans-reveal">Correct answer: <strong className="ts-reveal-word">
                  {typeof q.answer === 'number' && section.wordbank && section.wordbank[q.answer]
                    ? section.wordbank[q.answer]
                    : String(q.answer).split('|||').join(', ')}
                </strong></p>
              )}
              {q.translation && <p className="ts-translation">🇨🇳 {q.translation}</p>}
              {q.explanation && <p className="ts-explanation">💡 {q.explanation}</p>}
            </div>
          )}
        </div>
      )
    }

    case 'story-ordering': {
      const optionsList = section.options || section.wordbank || []
      const romanNumeral = toRomanNumeral(index + 1)
      return (
        <div key={q.id} className={`ts-question-card ${submitted ? (isUserCorrect ? 'correct' : 'wrong') : ''}`}>
          <div className="ts-question-header" style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', width: '100%', flexWrap: 'wrap' }}>
            <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '4px', width: '96px', minWidth: '96px', maxWidth: '96px', flexShrink: 0, boxSizing: 'border-box' }}>
              <span style={{ fontSize: '1.1rem', fontWeight: 600, color: '#475569' }}>(</span>
              <select
                className="ts-wordbank-select"
                style={{
                  width: '68px',
                  minWidth: '68px',
                  maxWidth: '68px',
                  padding: '4px 6px',
                  margin: '0 2px',
                  textAlign: 'center',
                  fontWeight: 700,
                  fontSize: '1rem',
                  borderRadius: '6px',
                  boxSizing: 'border-box',
                  ...(q.isExample ? { background: '#f1f5f9', cursor: 'not-allowed', color: '#1e293b' } : {})
                }}
                value={q.isExample ? String(q.answer) : (userAnswers[q.id] !== undefined ? String(userAnswers[q.id]) : '') as any}
                disabled={submitted || !!q.isExample}
                onChange={(e) => handleAnswerChange(q.id, e.target.value, section)}
              >
                <option value="">--</option>
                {optionsList.map((opt, optIdx) => {
                  const exampleQ = section.questions.find(otherQ => otherQ.isExample && String(otherQ.answer) === String(opt))
                  const usingQIdx = section.questions.findIndex(otherQ => !otherQ.isExample && String(userAnswers[otherQ.id]) === String(opt))

                  let showSuffix = false
                  let suffix = ''
                  let isOptDisabled = false

                  if (exampleQ && !q.isExample) {
                    const exIdx = section.questions.findIndex(otherQ => otherQ.id === exampleQ.id)
                    showSuffix = true
                    suffix = ` 🔹(${toRomanNumeral(exIdx + 1)} 例)`
                    isOptDisabled = true
                  } else if (usingQIdx !== -1 && section.questions[usingQIdx].id !== q.id) {
                    showSuffix = true
                    suffix = ` 🔹(${toRomanNumeral(usingQIdx + 1)})`
                  }

                  return (
                    <option
                      key={optIdx}
                      value={opt}
                      disabled={isOptDisabled}
                      style={showSuffix ? { color: isOptDisabled ? '#94a3b8' : '#2563eb', fontWeight: isOptDisabled ? 'normal' : 'bold' } : undefined}
                    >
                      {opt}{suffix}
                    </option>
                  )
                })}
              </select>
              <span style={{ fontSize: '1.1rem', fontWeight: 600, color: '#475569' }}>)</span>
            </div>
            <div className="ts-question-prompt" style={{ flex: 1, minWidth: '200px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              <div style={{ display: 'flex', alignItems: 'flex-start' }}>
                <strong style={{ marginRight: '6px', color: '#334155', flexShrink: 0, marginTop: '2px' }}>{romanNumeral}.</strong>
                <div style={{ flex: 1 }}>
                  {renderPromptText(q.prompt)}
                </div>
              </div>
              {q.isExample && (
                <div style={{ marginTop: '2px' }}>
                  <span style={{ fontSize: '0.8rem', color: '#64748b', background: '#f1f5f9', padding: '2px 6px', borderRadius: '4px', border: '1px solid #cbd5e1', display: 'inline-block' }}>
                    例 (Example)
                  </span>
                </div>
              )}
            </div>
          </div>

          {submitted && (
            <div className="ts-feedback-detail">
              {!isUserCorrect && (
                <p className="ts-correct-ans-reveal">Correct answer: <strong className="ts-reveal-word">{renderPromptText(String(q.answer))}</strong></p>
              )}
              {q.translation && <p className="ts-translation">🇨🇳 {q.translation}</p>}
              {q.explanation && <p className="ts-explanation">💡 {q.explanation}</p>}
            </div>
          )}
        </div>
      )
    }

    case 'matching':
    case 'definition-matching': {
      const optionsList = section.options || section.wordbank || []
      return (
        <div key={q.id} className={`ts-question-card ${submitted ? (isUserCorrect ? 'correct' : 'wrong') : ''}`}>
          <div className="ts-question-header" style={{ display: 'flex', flexDirection: 'column', gap: '8px', width: '100%' }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', width: '100%' }}>
              <span className="ts-question-num">{index + 1}.</span>
              <span className="ts-question-prompt" style={{ flex: 1, minWidth: 0, width: '100%' }}>
                {renderPromptText(q.prompt)}
              </span>
            </div>
            <div style={{ width: '100%', marginTop: '4px' }}>
              <select
                className="ts-wordbank-select"
                style={{ width: '100%', maxWidth: '100%', margin: 0, boxSizing: 'border-box' }}
                value={(userAnswers[q.id] !== undefined ? String(userAnswers[q.id]) : '') as any}
                disabled={submitted}
                onChange={(e) => handleAnswerChange(q.id, e.target.value, section)}
              >
                <option value="">-- Choose Option --</option>
                {optionsList.map((opt, optIdx) => {
                  const usingQIdx = section.questions.findIndex(otherQ => String(userAnswers[otherQ.id]) === String(opt))
                  const showSuffix = usingQIdx !== -1 && section.questions[usingQIdx].id !== q.id
                  const suffix = showSuffix ? ` 🔹(${usingQIdx + 1})` : ''
                  const label = formatOptionWithLetter(opt, optIdx)
                  const displayLabel = label.includes('[HTML:')
                    ? (label.replace(/\[HTML:\s*[\s\S]*?\]/g, '').trim() + ' 🖼️').trim()
                    : label
                  return (
                    <option
                      key={optIdx}
                      value={opt}
                      style={showSuffix ? { color: '#2563eb', fontWeight: 'bold' } : undefined}
                    >
                      {displayLabel}{suffix}
                    </option>
                  )
                })}
              </select>
            </div>
          </div>

          {submitted && (
            <div className="ts-feedback-detail">
              {!isUserCorrect && (
                <p className="ts-correct-ans-reveal">Correct answer: <strong className="ts-reveal-word">{renderPromptText(String(q.answer))}</strong></p>
              )}
              {q.translation && <p className="ts-translation">🇨🇳 {q.translation}</p>}
              {q.explanation && <p className="ts-explanation">💡 {q.explanation}</p>}
            </div>
          )}
        </div>
      )
    }

    case 'true-false': {
      const userVal = userAnswers[q.id]
      return (
        <div key={q.id} className={`ts-question-card ${submitted ? (isUserCorrect ? 'correct' : 'wrong') : ''}`}>
          <div className="ts-question-header">
            <span className="ts-question-num">{index + 1}.</span>
            {renderAudioPlayer()}
            <span className="ts-question-prompt">{renderPromptText(q.prompt)}</span>
          </div>
          <div className="ts-tf-container" style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
            {[true, false].map((val) => {
              const label = val ? 'T' : 'F'
              let btnClass = "ts-option-btn ts-tf-btn"
              if (userVal === val) btnClass += " selected"
              if (submitted) {
                if (q.answer === val) btnClass += " correct-reveal"
                else if (userVal === val) btnClass += " wrong-reveal"
              }
              return (
                <button
                  key={label}
                  className={btnClass}
                  disabled={submitted}
                  onClick={() => handleAnswerChange(q.id, val)}
                >
                  {label}
                </button>
              )
            })}
          </div>
          {submitted && (
            <div className="ts-feedback-detail">
              {renderListeningScriptAfterSubmit()}
              {q.translation && <p className="ts-translation">🇨🇳 {q.translation}</p>}
              {q.explanation && <p className="ts-explanation">💡 {q.explanation}</p>}
            </div>
          )}
        </div>
      )
    }

    case 'reading-comprehension': {
      const isMultipleChoice = q.type === 'multiple-choice' || (q.options && q.options.length > 0)
      const activeOptIdx = isMultipleChoice ? resolveOptionIndex(userAnswers[q.id], q.options) : null
      const shouldHideOptions = !!(section.hideOptionsInitially || section.title.includes('任务型阅读') || section.title.includes('阅读与表达'))
      const isOptionsVisible = !shouldHideOptions || submitted || activeOptIdx !== null || showOptions

      return (
        <div key={q.id} className={`ts-question-card ${submitted ? (isUserCorrect ? 'correct' : 'wrong') : ''}`}>
          <div className="ts-question-header">
            <span className="ts-question-num">{index + 1}.</span>
            {renderAudioPlayer()}
            <span className="ts-question-prompt">{renderPromptText(q.prompt)}</span>
          </div>

          {isMultipleChoice ? (
            !isOptionsVisible ? (
              <div className="ts-options-collapsed" style={{ marginTop: '12px' }}>
                <button
                  type="button"
                  className="ts-show-options-btn"
                  onClick={() => setShowOptions(true)}
                >
                  <span>💡 先思考一下，点击显示选项 (Show Options)</span>
                </button>
              </div>
            ) : (
              <div className={`ts-options-container ${q.options?.length ? `ts-options-count-${q.options.length}` : ''}`}>
                {q.options?.map((option, oIdx) => {
                  let btnClass = "ts-option-btn"
                  if (activeOptIdx === oIdx) btnClass += " selected"
                  
                  if (submitted) {
                    const isCorrectOpt = Number(q.answer) === oIdx || resolveOptionIndex(q.answer, q.options) === oIdx
                    if (isCorrectOpt) {
                      btnClass += " correct-reveal"
                    } else if (activeOptIdx === oIdx) {
                      btnClass += " wrong-reveal"
                    }
                  }

                  return (
                    <button
                      key={oIdx}
                      className={btnClass}
                      disabled={submitted}
                      onClick={() => handleAnswerChange(q.id, option)}
                    >
                      <span className="ts-option-letter">{String.fromCharCode(65 + oIdx)}.</span>
                      <span className="ts-option-text">{renderPromptText(cleanOptionText(option, oIdx), false)}</span>
                    </button>
                  )
                })}
              </div>
            )
          ) : (
            <div className="ts-short-answer-container" style={{ marginTop: '10px' }}>
              <textarea
                className="ts-blank-input"
                style={{ width: '100%', minHeight: '80px', padding: '10px', boxSizing: 'border-box' }}
                value={String(userAnswers[q.id] || '')}
                disabled={submitted}
                onChange={(e) => handleAnswerChange(q.id, e.target.value)}
                placeholder="Type your response here..."
              />
            </div>
          )}

          {submitted && (
            <div className="ts-feedback-detail">
              {renderListeningScriptAfterSubmit()}
              {!isMultipleChoice && (
                <p className="ts-correct-ans-reveal">Sample Answer: <strong className="ts-reveal-word">{String(q.answer)}</strong></p>
              )}
              {q.translation && <p className="ts-translation">🇨🇳 {q.translation}</p>}
              {q.explanation && <p className="ts-explanation">💡 {q.explanation}</p>}
            </div>
          )}
        </div>
      )
    }

    case 'cloze-passage':
    case 'cloze-passage-wordbank':
    case 'dialogue-completion': {
      const isClozeIndex = section.type === 'cloze-passage'
      const isWordbankIndex = section.type === 'cloze-passage-wordbank'
      const correctDisplay = isClozeIndex
        ? (typeof q.answer === 'number' && q.options?.[Number(q.answer)] !== undefined ? q.options[Number(q.answer)] : String(q.answer))
        : isWordbankIndex
          ? (typeof q.answer === 'number' && section.wordbank?.[Number(q.answer)] !== undefined ? section.wordbank[Number(q.answer)] : String(q.answer))
          : String(q.answer)

      const rawUserAns = userAnswers[q.id]
      const userDisplay = (rawUserAns !== undefined && rawUserAns !== null && rawUserAns !== '')
        ? (isClozeIndex && !isNaN(Number(rawUserAns)) && q.options?.[Number(rawUserAns)] !== undefined
            ? q.options[Number(rawUserAns)]
            : String(rawUserAns))
        : '--'

      return (
        <div key={q.id} className={`ts-question-card ${isUserCorrect ? 'correct' : 'wrong'}`}>
          <div className="ts-question-header">
            <span className="ts-question-num">Blank ({q.blankIndex}):</span>
            <span className="ts-question-prompt">
              Your Answer: <strong className="ts-user-ans">{String(userDisplay)}</strong>
            </span>
          </div>
          <div className="ts-feedback-detail">
            {!isUserCorrect && (
              <p className="ts-correct-ans-reveal">Correct answer: <strong className="ts-reveal-word">{correctDisplay}</strong></p>
            )}
            {q.translation && <p className="ts-translation">🇨🇳 {q.translation}</p>}
            {q.explanation && <p className="ts-explanation">💡 {q.explanation}</p>}
          </div>
        </div>
      )
    }

    case 'fill-in-the-blank-firstletter': {
      const promptText = q.prompt || ''
      const parts = promptText.split(/_{2,}/)
      const currentAnsRaw = String(userAnswers[q.id] || '')
      const currentAnswersList = currentAnsRaw.includes('|||')
        ? currentAnsRaw.split('|||')
        : (parts.length - 1 > 1 ? currentAnsRaw.split(' ') : [currentAnsRaw])

      const handleBlankChange = (blankIdx: number, val: string) => {
        if (parts.length - 1 === 1) {
          handleAnswerChange(q.id, val)
        } else {
          const nextList = []
          for (let b = 0; b < parts.length - 1; b++) {
            nextList.push(b === blankIdx ? val : (currentAnswersList[b] || ''))
          }
          handleAnswerChange(q.id, nextList.join('|||'))
        }
      }

      const dropdownOptions = (q.options && q.options.length > 0) ? q.options : (section.options && section.options.length > 0 ? section.options : null)

      const isSubBlankCorrect = (blankIdx: number, val: string) => {
        if (!submitted) return null
        const ans = String(q.answer).trim().toLowerCase()
        const cTokens = ans.split(/\|\|\||[;\s]+/).map(t => t.trim().replace(/^[;,]+|[;,]+$/g, '')).filter(Boolean)
        const targetToken = cTokens[blankIdx]
        if (!targetToken) return isUserCorrect
        const cleanVal = val.trim().toLowerCase()
        return cleanVal === targetToken || (targetToken.length > 1 && cleanVal === targetToken.substring(1))
      }

      return (
        <div key={q.id} className={`ts-question-card ${submitted ? (isUserCorrect ? 'correct' : 'wrong') : ''}`}>
          <div className="ts-question-header">
            <span className="ts-question-num">{index + 1}.</span>
            {renderAudioPlayer()}
            <span className="ts-question-prompt">
              {parts.map((part, pIdx) => {
                const val = currentAnswersList[pIdx] || ''
                const blankCorrect = isSubBlankCorrect(pIdx, val)
                const blankStatusClass = submitted
                  ? (blankCorrect ? ' correct' : ' wrong')
                  : ''
                return (
                  <span key={pIdx}>
                    {renderPromptText(part)}
                    {pIdx < parts.length - 1 && (
                      dropdownOptions ? (
                        <select
                          className={`ts-wordbank-select${blankStatusClass}`}
                          value={val}
                          disabled={submitted}
                          onChange={(e) => handleBlankChange(pIdx, e.target.value)}
                        >
                          <option value="">-- Choose --</option>
                          {dropdownOptions.map((opt, optIdx) => (
                            <option key={optIdx} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          className={`ts-blank-input${blankStatusClass}`}
                          value={val}
                          disabled={submitted}
                          onChange={(e) => handleBlankChange(pIdx, e.target.value)}
                          placeholder="type here..."
                        />
                      )
                    )}
                  </span>
                )
              })}
            </span>
          </div>

          {submitted && (
            <div className="ts-feedback-detail">
              {renderListeningScriptAfterSubmit()}
              {!isUserCorrect && (
                <p className="ts-correct-ans-reveal">Correct answer: <strong className="ts-reveal-word">{renderPromptText(String(q.answer))}</strong></p>
              )}
              {q.translation && <p className="ts-translation">🇨🇳 {q.translation}</p>}
              {q.explanation && <p className="ts-explanation">💡 {q.explanation}</p>}
            </div>
          )}
        </div>
      )
    }

    case 'multiple-choice': {
      const activeOptIdx = resolveOptionIndex(userAnswers[q.id], q.options)
      const isAnswered = activeOptIdx !== null
      const shouldHideOptions = !!(section.hideOptionsInitially || section.title.includes('任务型阅读') || section.title.includes('阅读与表达'))
      const isOptionsVisible = !shouldHideOptions || submitted || isAnswered || showOptions

      return (
        <div key={q.id} className={`ts-question-card ${submitted ? (isUserCorrect ? 'correct' : 'wrong') : ''}`}>
          <div className="ts-question-header">
            <span className="ts-question-num">{index + 1}.</span>
            {renderAudioPlayer()}
            <span className="ts-question-prompt">{renderPromptText(q.prompt)}</span>
          </div>

          {!isOptionsVisible ? (
            <div className="ts-options-collapsed" style={{ marginTop: '12px' }}>
              <button
                type="button"
                className="ts-show-options-btn"
                onClick={() => setShowOptions(true)}
              >
                <span>💡 先思考一下，点击显示选项 (Show Options)</span>
              </button>
            </div>
          ) : (
            <div className={`ts-options-container ${q.options?.length ? `ts-options-count-${q.options.length}` : ''}`}>
              {q.options?.map((option, oIdx) => {
                let btnClass = "ts-option-btn"
                if (activeOptIdx === oIdx) btnClass += " selected"
                
                if (submitted) {
                  const isCorrectOpt = Number(q.answer) === oIdx || resolveOptionIndex(q.answer, q.options) === oIdx
                  if (isCorrectOpt) {
                    btnClass += " correct-reveal"
                  } else if (activeOptIdx === oIdx) {
                    btnClass += " wrong-reveal"
                  }
                }

                return (
                  <button
                    key={oIdx}
                    className={btnClass}
                    disabled={submitted}
                    onClick={() => handleAnswerChange(q.id, option)}
                  >
                    <span className="ts-option-letter">{String.fromCharCode(65 + oIdx)}.</span>
                    <span className="ts-option-text">{renderPromptText(cleanOptionText(option, oIdx), false)}</span>
                  </button>
                )
              })}
            </div>
          )}

          {submitted && (
            <div className="ts-feedback-detail">
              {renderListeningScriptAfterSubmit()}
              {q.translation && <p className="ts-translation">🇨🇳 {q.translation}</p>}
              {q.explanation && <p className="ts-explanation">💡 {q.explanation}</p>}
            </div>
          )}
        </div>
      )
    }

    case 'short-answer': {
      return (
        <div key={q.id} className={`ts-question-card ${submitted ? (isUserCorrect ? 'correct' : 'wrong') : ''}`}>
          <div className="ts-question-header">
            <span className="ts-question-num">{index + 1}.</span>
            {renderAudioPlayer()}
            <span className="ts-question-prompt">{renderPromptText(q.prompt || '')}</span>
          </div>

          <div className="ts-short-answer-container" style={{ marginTop: '10px' }}>
            <input
              type="text"
              className="ts-blank-input"
              style={{ width: '100%', padding: '10px', boxSizing: 'border-box', borderRadius: '6px' }}
              value={String(userAnswers[q.id] || '')}
              disabled={submitted}
              onChange={(e) => handleAnswerChange(q.id, e.target.value)}
              placeholder="Type your answer here..."
            />
          </div>

          {submitted && (
            <div className="ts-feedback-detail">
              {renderListeningScriptAfterSubmit()}
              {!isUserCorrect && (
                <p className="ts-correct-ans-reveal">Correct answer: <strong className="ts-reveal-word">{renderPromptText(String(q.answer))}</strong></p>
              )}
              {q.translation && <p className="ts-translation">🇨🇳 {q.translation}</p>}
              {q.explanation && <p className="ts-explanation">💡 {q.explanation}</p>}
            </div>
          )}
        </div>
      )
    }

    case 'put-words-in-order': {
      const availableBlocks = parseWordBlocks(q.prompt)
      const selectedIndices = selectedBlocksMap[q.id] || []
      const userVal = String(userAnswers[q.id] || '')
      const isTranslationMode = section.original_type === 'translation'
      const isBlocksVisible = !isTranslationMode || submitted || !!userVal || showOptions

      return (
        <div key={q.id} className={`ts-question-card ${submitted ? (isUserCorrect ? 'correct' : 'wrong') : ''}`}>
          <div className="ts-question-header">
            <span className="ts-question-num">{index + 1}.</span>
            <span className="ts-question-prompt">
              {isTranslationMode && q.translation ? (
                <span style={{ fontSize: '1.05rem', fontWeight: 600, color: '#1e293b' }}>
                  {q.translation}
                </span>
              ) : (
                <span style={{ fontSize: '0.85em', color: '#64748b', fontWeight: 500, marginRight: '8px' }}>
                  (Click words to form sentence)
                </span>
              )}
            </span>
          </div>

          {!isBlocksVisible ? (
            <div className="ts-options-collapsed" style={{ marginTop: '12px', marginBottom: '8px' }}>
              <button
                type="button"
                className="ts-show-options-btn"
                onClick={() => setShowOptions(true)}
              >
                <span>💡 先想一想英文句子，点击显示单词卡片 (Show Words)</span>
              </button>
            </div>
          ) : (
            /* Available Word Blocks / Scrambled Pool */
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '12px', marginBottom: '14px' }}>
              {availableBlocks.map((block, bIdx) => {
                const isUsed = selectedIndices.includes(bIdx)
                return (
                  <button
                    key={bIdx}
                    disabled={submitted || isUsed}
                    className="ts-option-btn"
                    style={{
                    padding: '6px 14px',
                    fontSize: '0.95rem',
                    fontWeight: 600,
                    borderRadius: '8px',
                    opacity: isUsed ? 0.35 : 1,
                    cursor: (submitted || isUsed) ? 'default' : 'pointer',
                    border: '1.5px solid #cbd5e1',
                    background: isUsed ? '#f1f5f9' : '#ffffff',
                    color: isUsed ? '#94a3b8' : '#334155',
                    boxShadow: isUsed ? 'none' : '0 1px 2px rgba(0,0,0,0.05)'
                  }}
                  onClick={() => {
                    if (submitted || isUsed) return
                    const newIndices = [...selectedIndices, bIdx]
                    setSelectedBlocksMap(prev => ({ ...prev, [q.id]: newIndices }))
                    const newAns = formatSentenceFromBlocks(newIndices.map(i => availableBlocks[i]))
                    handleAnswerChange(q.id, newAns, section)
                  }}
                >
                  {block}
                </button>
              )
            })}
          </div>
          )}

          {/* Assembled Sentence Display */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', marginTop: '10px', minHeight: '44px', padding: '10px 14px', borderRadius: '8px', border: '1.5px solid #cbd5e1', background: '#f8fafc' }}>
            <div style={{ fontSize: '1.05rem', fontWeight: 600, color: userVal ? '#1e293b' : '#94a3b8', flex: 1 }}>
              {userVal || <span style={{ fontWeight: 400, fontStyle: 'italic' }}>Click word blocks above to form sentence...</span>}
            </div>

            {!submitted && userVal && (
              <button
                type="button"
                style={{
                  padding: '4px 10px',
                  borderRadius: '6px',
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  color: '#64748b',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
                onClick={() => {
                  setSelectedBlocksMap(prev => ({ ...prev, [q.id]: [] }))
                  handleAnswerChange(q.id, '', section)
                }}
              >
                Clear
              </button>
            )}
          </div>

          {/* Assembled Chips / Tokens Preview when clicked */}
          {selectedIndices.length > 0 && !submitted && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '8px', alignItems: 'center' }}>
              <span style={{ fontSize: '0.8rem', color: '#64748b', marginRight: '4px' }}>Selected:</span>
              {selectedIndices.map((bIdx, pos) => (
                <span
                  key={pos}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '3px 10px',
                    borderRadius: '6px',
                    background: '#eff6ff',
                    border: '1px solid #bfdbfe',
                    color: '#1d4ed8',
                    fontSize: '0.9rem',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                  title="Click to remove"
                  onClick={() => {
                    const newIndices = selectedIndices.filter((_, p) => p !== pos)
                    setSelectedBlocksMap(prev => ({ ...prev, [q.id]: newIndices }))
                    const newAns = formatSentenceFromBlocks(newIndices.map(i => availableBlocks[i]))
                    handleAnswerChange(q.id, newAns, section)
                  }}
                >
                  {availableBlocks[bIdx]} ✕
                </span>
              ))}
            </div>
          )}

          {submitted && (
            <div className="ts-feedback-detail">
              {!isUserCorrect && (
                <p className="ts-correct-ans-reveal">Correct answer: <strong className="ts-reveal-word">{renderPromptText(String(q.answer))}</strong></p>
              )}
              {q.translation && <p className="ts-translation">🇨🇳 {q.translation}</p>}
              {q.explanation && <p className="ts-explanation">💡 {q.explanation}</p>}
            </div>
          )}
        </div>
      )
    }

    default:
      return (
        <div key={q.id} className="ts-question-card">
          <p>Unsupported question type: {section.type}</p>
        </div>
      )
  }
}
