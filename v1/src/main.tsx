import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../../v2/src/index.css'
import '../../v2/src/App.css'
import '../../v2/src/Dashboard.css'
import App from './App'
import { STATIC_VG_BY_ID } from './data/a5a'

// Intercept API/data fetches in static v1 mode so v2 components (BookSection, VocabGuideShell)
// load bundled A5A JSONs seamlessly without a backend server.
const origFetch = window.fetch.bind(window)
window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
  for (const [id, data] of Object.entries(STATIC_VG_BY_ID)) {
    if (url.includes(id)) {
      return new Response(JSON.stringify({ id, content: data }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }
  }
  if (url.includes('/api/')) {
    return new Response(JSON.stringify({}), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  }
  return origFetch(input, init)
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
