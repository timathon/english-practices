import { useState, useEffect } from 'react'
import { HashRouter, Routes, Route, useParams, useNavigate, Navigate } from 'react-router-dom'
import { BookSection } from '@v2/components/dashboard/BookSection'
import { VocabGuideShell } from '@v2/components/VocabGuideShell'
import { STATIC_TEXTBOOKS, STATIC_VG_BY_ID } from './data/a5a'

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
                padding: '20px',
                display: 'flex',
                alignItems: 'center',
                gap: '14px',
                border: '1px solid var(--border-color, #e2e8f0)',
              }}
            >
              <span style={{ fontSize: '2rem' }}>{book.emoji}</span>
              <div>
                <div style={{ fontWeight: 700, fontSize: '1.15rem' }}>{book.title}</div>
                <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                  {book.subtitle}
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--accent-color, #3b82f6)', marginTop: '6px' }}>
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
    <div className="db-container" style={{ maxWidth: '1000px', margin: '24px auto', padding: '0 16px' }}>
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
