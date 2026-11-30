import { useState, useEffect } from 'react'
import '../../Dashboard.css'

export function ScrollDownHint() {
  const [isVisible, setIsVisible] = useState(false)

  useEffect(() => {
    const checkScroll = () => {
      const windowHeight = window.innerHeight
      const documentHeight = document.documentElement.scrollHeight
      const scrollTop = window.scrollY
      
      const atBottom = scrollTop + windowHeight >= documentHeight - 100
      const isScrollable = documentHeight > windowHeight + 200
      
      setIsVisible(!atBottom && isScrollable)
    }

    window.addEventListener('scroll', checkScroll)
    window.addEventListener('resize', checkScroll)
    const timer = setTimeout(checkScroll, 500)
    
    return () => {
      window.removeEventListener('scroll', checkScroll)
      window.removeEventListener('resize', checkScroll)
      clearTimeout(timer)
    }
  }, [])

  if (!isVisible) return null

  const handleScrollDown = () => {
    const startY = window.scrollY
    const targetDelta = window.innerHeight * 0.6
    const duration = 450
    const startTime = performance.now()

    const step = (now: number) => {
      const elapsed = now - startTime
      const progress = Math.min(elapsed / duration, 1)
      const ease = progress < 0.5
        ? 2 * progress * progress
        : 1 - Math.pow(-2 * progress + 2, 2) / 2
      window.scrollTo(0, startY + targetDelta * ease)
      if (progress < 1) {
        requestAnimationFrame(step)
      }
    }

    requestAnimationFrame(step)
  }

  return (
    <div className="db-scroll-down-hint" onClick={handleScrollDown}>
      <svg width="30" height="45" viewBox="0 0 30 45">
        <path d="M4 6 L15 17 L26 6" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" className="hint-arrow-1" />
        <path d="M4 18 L15 29 L26 18" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" className="hint-arrow-2" />
        <path d="M4 30 L15 41 L26 30" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" className="hint-arrow-3" />
      </svg>
    </div>
  )
}
