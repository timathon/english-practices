import React from 'react'
import type { TestSheetData } from './TestSheetTypes'
import {
  renderFormattedInlineText,
  renderPromptText,
  renderOptionContent
} from './testSheetUtils'



interface TestSheetPrintViewProps {
  data: TestSheetData
}

export function TestSheetPrintView({ data }: TestSheetPrintViewProps) {
  const renderPrintPassage = (passageText: string | string[], isCloze: boolean = false) => {
    const normalizedText = Array.isArray(passageText) ? passageText.join('\n\n') : (passageText || '')
    const lines = normalizedText.split('\n')
    const renderedBlocks: React.ReactNode[] = []
    
    let inTable = false
    let tableHeaders: string[] = []
    let tableRows: string[][] = []

    const parseLine = (lineText: string) => {
      const trimmed = lineText.trim()
      if (trimmed.startsWith('[HTML:') && trimmed.endsWith(']')) {
        const rawHtml = trimmed.slice(6, -1)
        return <div key="html" className="ts-print-html-block" dangerouslySetInnerHTML={{ __html: rawHtml }} />
      }

      if (isCloze) {
        const parts = lineText.split(/(\[\d+\])/g)
        return parts.map((part, index) => {
          const match = part.match(/^\[(\d+)\]$/)
          if (match) {
            const blankNum = match[1]
            return (
              <span key={index} className="ts-print-inline-blank">
                &nbsp;<strong>({blankNum})</strong> <span className="ts-print-blank-line">____________________</span>&nbsp;
              </span>
            )
          }
          return <span key={`text-${index}`}>{renderFormattedInlineText(part)}</span>
        })
      }

      return renderFormattedInlineText(lineText)
    }

    const flushTable = (key: string | number) => {
      if (tableRows.length > 0 || tableHeaders.length > 0) {
        renderedBlocks.push(
          <div key={`table-${key}`} className="ts-print-table-wrapper">
            <table className="ts-print-table">
              {tableHeaders.length > 0 && (
                <thead>
                  <tr>
                    {tableHeaders.map((h, i) => (
                      <th key={i}>{parseLine(h)}</th>
                    ))}
                  </tr>
                </thead>
              )}
              <tbody>
                {tableRows.map((row, rowIndex) => (
                  <tr key={rowIndex}>
                    {row.map((cell, cellIndex) => (
                      <td key={cellIndex}>{parseLine(cell)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
        tableHeaders = []
        tableRows = []
      }
      inTable = false
    }

    for (let i = 0; i < lines.length; i++) {
      const rawLine = lines[i]
      const line = rawLine.trim()
      if (line.startsWith('|') && line.endsWith('|')) {
        const cells = line.split('|').map(c => c.trim()).slice(1, -1)
        if (cells.every(c => /^:-*-*:*$/.test(c) || /^-+$/.test(c))) {
          continue
        }
        if (!inTable) {
          inTable = true
          tableHeaders = cells
        } else {
          tableRows.push(cells)
        }
      } else {
        if (inTable) flushTable(i)
        if (line) {
          if (line.startsWith('[HTML:') && line.endsWith(']')) {
            const rawHtml = line.slice(6, -1)
            // If followed by paragraph, render side-by-side
            if (i + 1 < lines.length && lines[i + 1].trim() && !lines[i + 1].trim().startsWith('#') && !lines[i + 1].trim().startsWith('[HTML:') && !lines[i + 1].trim().startsWith('|')) {
              const nextPara = lines[i + 1].trim()
              renderedBlocks.push(
                <div key={`side-${i}`} className="ts-print-passage-side-by-side" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px', margin: '8px 0' }}>
                  <div style={{ flex: 1 }}>
                    <p className="ts-print-passage-p" style={{ margin: 0 }}>
                      {parseLine(nextPara)}
                    </p>
                  </div>
                  <div style={{ flexShrink: 0, maxWidth: '140px' }} dangerouslySetInnerHTML={{ __html: rawHtml }} />
                </div>
              )
              i++
              continue
            }
            renderedBlocks.push(
              <div key={`html-${i}`} className="ts-print-html-block" dangerouslySetInnerHTML={{ __html: rawHtml }} />
            )
            continue
          }
          if (line.startsWith('#')) {
            const match = line.match(/^(#+)\s*(.*)$/)
            if (match) {
              renderedBlocks.push(
                <div key={`h-${i}`} className="ts-print-passage-heading">
                  {renderFormattedInlineText(match[2])}
                </div>
              )
              continue
            }
          }
          const listMatch = rawLine.match(/^(\s*)([*+-])\s+(.*)$/)
          if (listMatch) {
            const spaces = listMatch[1].length
            const content = listMatch[3]
            const indentLevel = Math.floor(spaces / 2)
            renderedBlocks.push(
              <div
                key={`li-${i}`}
                className="ts-print-passage-li"
                style={{
                  paddingLeft: `${10 + indentLevel * 14}px`,
                  margin: '2px 0',
                  lineHeight: '1.45'
                }}
              >
                <span style={{ marginRight: '4px', color: '#475569' }}>•</span>
                {parseLine(content)}
              </div>
            )
            continue
          }
          renderedBlocks.push(
            <p key={`p-${i}`} className="ts-print-passage-p">
              {parseLine(line)}
            </p>
          )
        }
      }
    }

    if (inTable) flushTable('end')
    return renderedBlocks
  }

  return (
    <div className="ts-print-document">
      <div className="ts-print-header">
        <div className="ts-print-title-group">
          <h1 className="ts-print-title">{data.title}</h1>
          <span className="ts-print-subtitle">({data.level})</span>
        </div>
        <div className="ts-print-meta-info">
          <span>姓名: ____________</span>
          <span>班级: ____________</span>
          <span>学号: ____________</span>
          <span>得分: ____________</span>
        </div>
      </div>

      <div className="ts-print-columns">
        {data.sections.map((sec, sIdx) => {
          const hasInlineBlanks = sec.type === 'cloze-passage' || sec.type === 'cloze-passage-wordbank' || sec.questions.some(q => q.blankIndex !== undefined)
          const allInline = sec.questions.length > 0 && sec.questions.every(q => q.blankIndex !== undefined)
          const hidePrintOptions = sec.title?.includes('短文填空') || sec.title?.includes('语篇填空')
          const upsideDownOptions = sec.title?.includes('任务型阅读') || sec.title?.includes('阅读与表达')
          const upsideDownStyle = upsideDownOptions ? { transform: 'rotate(180deg)' } : undefined

          return (
            <section
              key={sec.id || sIdx}
              className="ts-print-section"
              style={sec.columnBreakBefore ? { breakBefore: 'column', WebkitColumnBreakBefore: 'always' } : undefined}
            >
              <div className="ts-print-section-header">
                <div className="ts-print-sec-title">
                  {sec.title}
                </div>
                {sec.instruction && (
                  <div className="ts-print-sec-instruction">{renderPromptText(sec.instruction)}</div>
                )}
              </div>

              {/* Dialogue completion options if present */}
              {!hidePrintOptions && sec.type === 'dialogue-completion' && sec.options && sec.options.length > 0 && (
                <div className="ts-print-box">
                  <div className="ts-print-box-title">【 补全对话备选选项 / Options 】</div>
                  <div className="ts-print-dialogue-options-grid" style={upsideDownStyle}>
                    {sec.options.map((opt, oIdx) => (
                      <div key={oIdx} className="ts-print-dialogue-opt-item">
                        {renderOptionContent(opt, oIdx)}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Dialogue body */}
              {sec.type === 'dialogue-completion' && sec.dialogue && (
                <div className="ts-print-dialogue">
                  {sec.dialogue.map((turn, tIdx) => {
                    const speaker = typeof turn === 'string' ? '' : (turn?.speaker || '')
                    const rawText = typeof turn === 'string' ? turn : (turn?.text || '')
                    const parts = rawText.split(/(\[\d+\])/g)
                    return (
                      <div key={tIdx} className="ts-print-dialogue-turn">
                        {speaker ? <strong>{speaker}: </strong> : null}
                        <span>
                          {parts.map((p, pIdx) => {
                            const m = p.match(/^\[(\d+)\]$/)
                            if (m) {
                              return <span key={pIdx} className="ts-print-blank"> ___({m[1]})___ </span>
                            }
                            return <span key={pIdx}>{renderFormattedInlineText(p)}</span>
                          })}
                        </span>
                      </div>
                    )
                  })}
                </div>
              )}

              {/* Passage for cloze, reading, or information cards */}
              {sec.passage && (
                <div className="ts-print-passage">
                  {renderPrintPassage(sec.passage, hasInlineBlanks)}
                </div>
              )}

              {/* Wordbank or Matching options if present */}
              {!hidePrintOptions && (sec.wordbank || sec.options) && sec.type !== 'dialogue-completion' && (
                <div className="ts-print-box">
                  <div className="ts-print-box-title">【 {sec.type === 'matching' || sec.type === 'definition-matching' ? '匹配备选选项 / Options' : '词汇备选框 / Word Bank'} 】</div>
                  <div className="ts-print-wordbank-list" style={upsideDownStyle}>
                    {(sec.options || sec.wordbank)?.map((w, wIdx) => (
                      <span key={wIdx} className="ts-print-word-item">{renderOptionContent(w, wIdx)}</span>
                    ))}
                  </div>
                </div>
              )}

              {/* Cloze questions options list */}
              {!hidePrintOptions && sec.type === 'cloze-passage' && (
                <div className="ts-print-cloze-questions">
                  {sec.questions.map((q, qIdx) => (
                    <div key={q.id || qIdx} className="ts-print-cloze-q-row">
                      <span className="ts-print-q-num">({q.blankIndex || qIdx + 1})</span>
                      <div className="ts-print-options-grid" style={upsideDownStyle}>
                        {q.options?.map((opt, oIdx) => (
                          <span key={oIdx} className="ts-print-option-item">
                            {renderOptionContent(opt, oIdx)}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* General questions list for other types (omit if all questions are inline in the passage) */}
              {sec.type !== 'cloze-passage' && sec.type !== 'cloze-passage-wordbank' && sec.type !== 'dialogue-completion' && !allInline && (
                sec.questions.some(q => q.prompt?.includes('[HTML:')) && sec.type !== 'multiple-choice' ? (
                  <div className="ts-print-img-questions-grid">
                    {sec.questions.map((q, qIdx) => (
                      <div key={q.id || qIdx} className="ts-print-img-q-card">
                        <div className="ts-print-img-q-prefix">( &nbsp;&nbsp;&nbsp; ) {qIdx + 1}.</div>
                        <div className="ts-print-img-q-body">{renderPromptText(q.prompt)}</div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="ts-print-questions-list">
                    {sec.questions.map((q, qIdx) => {
                      if (sec.type === 'multiple-choice' || (sec.type === 'reading-comprehension' && (q.type === 'multiple-choice' || (q.options && q.options.length > 0)))) {
                        return (
                          <div key={q.id || qIdx} className="ts-print-q-card">
                            <div className="ts-print-q-prompt">
                              <span className="ts-print-q-prefix">( &nbsp;&nbsp;&nbsp; ) {qIdx + 1}.</span> {renderPromptText(q.prompt)}
                            </div>
                            {!hidePrintOptions && q.options && q.options.length > 0 && (
                              <div className="ts-print-options-grid" style={upsideDownStyle}>
                                {q.options.map((opt, oIdx) => (
                                  <span key={oIdx} className="ts-print-option-item">
                                    {renderOptionContent(opt, oIdx)}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        )
                      }



                    if (sec.type === 'fill-in-the-blank-wordbank') {
                      return (
                        <div key={q.id || qIdx} className="ts-print-q-card">
                          <div className="ts-print-q-prompt">
                            <span className="ts-print-q-prefix">{qIdx + 1}.</span>{' '}
                            {renderPromptText(q.prompt?.replace(/_{2,}/g, ' _______________ '))}
                          </div>
                        </div>
                      )
                    }

                    if (sec.type === 'story-ordering') {
                      const prefixText = q.isExample ? `(  ${q.answer}  )` : `( &nbsp;&nbsp;&nbsp; )`
                      return (
                        <div key={q.id || qIdx} className="ts-print-q-card">
                          <div className="ts-print-q-prompt">
                            <span className="ts-print-q-prefix" dangerouslySetInnerHTML={{ __html: prefixText }} /> {renderPromptText(q.prompt)}
                          </div>
                        </div>
                      )
                    }

                    if (sec.type === 'definition-matching' || sec.type === 'matching' || sec.type === 'true-false') {
                      return (
                        <div key={q.id || qIdx} className="ts-print-q-card">
                          <div className="ts-print-q-prompt">
                            <span className="ts-print-q-prefix">( &nbsp;&nbsp;&nbsp; ) {qIdx + 1}.</span> {renderPromptText(q.prompt)}
                          </div>
                        </div>
                      )
                    }

                  if (sec.type === 'put-words-in-order') {
                    return (
                      <div key={q.id || qIdx} className="ts-print-q-card">
                        <div className="ts-print-q-prompt">
                          <span className="ts-print-q-prefix">{qIdx + 1}.</span> [ {q.prompt} ]
                        </div>
                        <div className="ts-print-answer-line">答: ________________________________________________________________</div>
                      </div>
                    )
                  }

                  if (sec.type === 'fill-in-the-blank-firstletter') {
                    return (
                      <div key={q.id || qIdx} className="ts-print-q-card">
                        <div className="ts-print-q-prompt">
                          <span className="ts-print-q-prefix">{qIdx + 1}.</span> {renderPromptText(q.prompt)}
                        </div>
                      </div>
                    )
                  }

                    // Default or Short Answer
                    return (
                      <div key={q.id || qIdx} className="ts-print-q-card">
                        <div className="ts-print-q-prompt">
                          <span className="ts-print-q-prefix">{qIdx + 1}.</span> {renderPromptText(q.prompt)}
                        </div>
                        <div className="ts-print-answer-line">答: ________________________________________________________________</div>
                      </div>
                    )
                  })}
                </div>
              )
            )}
          </section>
        )
      })}
    </div>
  </div>
)
}


