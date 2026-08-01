/**
 * The mark: a lens with the horizon line through it.
 *
 * Drawn, not animated. It sits in the corner of every screen, and a thing that
 * moves in the corner of every screen is a distraction, not a brand.
 */
export function Mark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden>
      <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.4" />
      <path d="M3.5 12h17" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="12" cy="12" r="2.6" fill="currentColor" />
    </svg>
  )
}
