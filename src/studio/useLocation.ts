import { useCallback, useEffect, useState } from 'react'
import { formatLocation, parseLocation, type Location } from './route.js'

/**
 * The studio's place in the browser's history. Next patches `history` and
 * reacts to what goes through it, so moves are made by setting the hash, and
 * only a replacement, which a hash cannot express, goes through `history`.
 */
export function useLocation(): [Location, (next: Location, options?: { replace?: boolean }) => void] {
  const [location, setLocation] = useState(() => parseLocation(window.location.hash))

  useEffect(() => {
    const read = (): void => setLocation(parseLocation(window.location.hash))
    window.addEventListener('hashchange', read)
    window.addEventListener('popstate', read)
    return () => {
      window.removeEventListener('hashchange', read)
      window.removeEventListener('popstate', read)
    }
  }, [])

  const go = useCallback((next: Location, options: { replace?: boolean } = {}) => {
    const hash = formatLocation(next)
    if (hash === window.location.hash) return
    if (options.replace) {
      window.history.replaceState(window.history.state, '', hash)
      setLocation(next)
    } else {
      window.location.hash = hash
    }
  }, [])

  return [location, go]
}
