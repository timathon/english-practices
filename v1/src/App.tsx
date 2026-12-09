import { useState, useEffect } from 'react'
import { HashRouter, Routes, Route, useParams, useNavigate, Navigate } from 'react-router-dom'
import { BookSection } from '@v2/components/dashboard/BookSection'
import { VocabGuideShell } from '@v2/components/VocabGuideShell'
import { setLocalOnlyHooksMode } from '@v2/lib/vocabHookService'
import { STATIC_TEXTBOOKS, STATIC_VG_BY_ID } from './data/a5a'

setLocalOnlyHooksMode(true)

const BOOK_STORAGE_KEY = 'ep-v1-selected-book'

function PracticePage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const data = id ? STATIC_VG_BY_ID[id] : null

  if (!data) {
    return (
      <div className="db-container" style={{ maxWidth: '720px', margin: '40px auto', padding: '0 16px', textAlign: 'center' }}>
        <p style={{ marginBottom: '16px' }}>Practice not found.</p>
        <button type="button" className="db-book-change-btn" onClick={() => navigate('/')}>
          ← Back to Dashboard
        </button>
      </div>
    )
  }

  return (
    <VocabGuideShell
      data={data}
      textbook="A5A"
      practiceId={id}
    />
  )
}

function DashboardPage() {
  const [selectedBookId, setSelectedBookId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(BOOK_STORAGE_KEY)
    } catch {
      return null
    }
  })

  const selectedBook = STATIC_TEXTBOOKS.find((b) => b.id === selectedBookId)

  useEffect(() => {
    try {
      if (selectedBookId) {
        localStorage.setItem(BOOK_STORAGE_KEY, selectedBookId)
      } else {
        localStorage.removeItem(BOOK_STORAGE_KEY)
      }
    } catch {
      // ignore storage errors
    }
  }, [selectedBookId])

  if (!selectedBook) {
    return (
      <div className="db-container" style={{ maxWidth: '720px', margin: '40px auto', padding: '0 16px' }}>
        <div style={{ textAlign: 'center', marginBottom: '28px' }}>
          <h1 style={{ fontSize: '1.8rem', marginBottom: '8px' }}>English Practices</h1>
          <p style={{ color: 'var(--text-muted)', fontSize: '0.95rem' }}>
            Choose a textbook to preview Vocab Guide &amp; Rapid Thinking Practice
          </p>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '16px' }}>
          {STATIC_TEXTBOOKS.map((book) => (
            <button
              key={book.id}
              type="button"
              onClick={() => setSelectedBookId(book.id)}
              className="db-card"
              style={{
                textAlign: 'left',
                cursor: 'pointer',
                padding: '20px 22px',
                display: 'flex',
                alignItems: 'center',
                gap: '16px',
                background: 'rgba(30, 41, 59, 0.75)',
                color: '#f8fafc',
                border: '1px solid rgba(148, 163, 184, 0.22)',
                borderRadius: '16px',
                boxShadow: '0 4px 20px rgba(0, 0, 0, 0.25)',
                transition: 'transform 0.15s ease, border-color 0.15s ease, background 0.15s ease',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = 'translateY(-2px)'
                e.currentTarget.style.borderColor = 'rgba(96, 165, 250, 0.55)'
                e.currentTarget.style.background = 'rgba(30, 41, 59, 0.95)'
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = 'translateY(0)'
                e.currentTarget.style.borderColor = 'rgba(148, 163, 184, 0.22)'
                e.currentTarget.style.background = 'rgba(30, 41, 59, 0.75)'
              }}
            >
              <div
                style={{
                  width: '52px',
                  height: '52px',
                  borderRadius: '12px',
                  background: 'rgba(59, 130, 246, 0.15)',
                  border: '1px solid rgba(59, 130, 246, 0.28)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '1.75rem',
                  flexShrink: 0,
                }}
              >
                {book.emoji}
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: '1.15rem', color: '#f8fafc' }}>{book.title}</div>
                <div style={{ fontSize: '0.85rem', color: '#94a3b8', marginTop: '4px', lineHeight: 1.4 }}>
                  {book.subtitle}
                </div>
                <div
                  style={{
                    display: 'inline-block',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    color: '#60a5fa',
                    background: 'rgba(59, 130, 246, 0.14)',
                    padding: '2px 8px',
                    borderRadius: '999px',
                    marginTop: '8px',
                  }}
                >
                  {Object.keys(book.units).length} units · Vocab Guide
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="db-container" style={{ width: '100%', maxWidth: '1000px', margin: '24px auto', padding: '0 16px', boxSizing: 'border-box', overflowX: 'hidden' }}>
      <BookSection
        tb={selectedBook.id}
        units={selectedBook.units}
        records={[]}
        showChinese={true}
        isTestdrive={true}
        initiallyOpen={true}
        onResetTestdrive={() => setSelectedBookId(null)}
      />
    </div>
  )
}

export default function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/dashboard" element={<Navigate to="/" replace />} />
        <Route path="/practice/:id" element={<PracticePage />} />
      </Routes>
    </HashRouter>
  )
}
