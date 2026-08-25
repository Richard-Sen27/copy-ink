'use client'

import { useEffect } from 'react'
import type { EditorBootConfig } from '../editor/types.js'

/**
 * The only client component a visitor could ever reach — and it is rendered
 * exclusively in editor mode, so it never enters a visitor's bundle. The editor
 * itself arrives through a dynamic import, keeping it in its own chunk.
 */
export default function CopyInkEditorLoader({ boot }: { boot: EditorBootConfig }): null {
  useEffect(() => {
    let unmount: (() => void) | undefined
    let cancelled = false

    void import('../editor/index.js').then((editor) => {
      if (cancelled) return
      unmount = editor.mountEditor(boot)
    })

    return () => {
      cancelled = true
      unmount?.()
    }
  }, [boot])

  return null
}
