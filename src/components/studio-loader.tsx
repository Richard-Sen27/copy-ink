'use client'

import { useEffect, useState } from 'react'
import type { EditorBootConfig } from '../editor/types.js'
import { announceAdmin } from './admin-marker.js'

export interface StudioLoaderProps {
  boot: EditorBootConfig
  /** Where "View site" leads. */
  returnTo: string
}

/**
 * Pulls the studio in as its own chunk. Rendered by the admin page only, and
 * only with a session, so no visitor's page ever refers to it.
 */
export default function CopyInkStudioLoader({ boot, returnTo }: StudioLoaderProps): React.ReactNode {
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    announceAdmin()
    return announceAdmin
  }, [])

  useEffect(() => {
    let unmount: (() => void) | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    let cancelled = false

    import('../studio/index.js').then(
      (studio) => {
        // The on-page editor saves its last keystrokes as it leaves, and there
        // is to be one session on a page. A turn later both are certain.
        if (cancelled) return
        timer = setTimeout(() => {
          unmount = studio.mountStudio(boot, { returnTo })
        })
      },
      () => {
        if (!cancelled) setFailed(true)
      },
    )

    return () => {
      cancelled = true
      clearTimeout(timer)
      unmount?.()
    }
    // A session does not change under a mounted page, but a refresh of the page
    // hands over an equal `boot` as a new object.
  }, [])

  if (!failed) return null

  return (
    <div className="problem" role="alert">
      <strong>The studio could not be opened</strong>
      Check your internet connection, then <a href="">try again</a>.
    </div>
  )
}
