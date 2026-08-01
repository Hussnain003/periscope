'use client'

import { useEffect, useState } from 'react'
import Lottie from 'lottie-react'

/**
 * Lottie, loaded at runtime from /public rather than imported.
 *
 * Used in exactly one place: the live-browser card, while the browser is
 * actually working. Motion in this app has to MEAN something — a rotating ring
 * next to a page being driven does; a looping mark in the corner of the screen
 * is just something blinking at you.
 *
 * Fetched rather than imported so its frames cost the first paint nothing, and
 * so a failure to load changes no layout: the box is already sized.
 */
export function LottieMark({ name, className }: { name: 'sweep'; className?: string }) {
  const [data, setData] = useState<object | null>(null)

  useEffect(() => {
    let live = true
    fetch(`/lottie/${name}.json`)
      .then((r) => r.json())
      .then((json) => live && setData(json))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [name])

  return <div className={className}>{data && <Lottie animationData={data} loop className="size-full" />}</div>
}
