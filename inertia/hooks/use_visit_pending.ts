import { useEffect, useState } from 'react'
import { router } from '@inertiajs/react'

/**
 * True while an Inertia GET visit to the current pathname is in flight (search,
 * filter, pagination). Partial reloads (`only`), such as polling, are ignored so
 * they never flash a skeleton.
 */
export function useVisitPending() {
  const [pending, setPending] = useState(false)
  useEffect(() => {
    const offStart = router.on('start', (event) => {
      const { visit } = event.detail
      if (visit.method !== 'get' || visit.only.length > 0 || visit.except.length > 0) return
      if (visit.url.pathname === window.location.pathname) setPending(true)
    })
    const offFinish = router.on('finish', () => setPending(false))
    return () => {
      offStart()
      offFinish()
    }
  }, [])
  return pending
}
