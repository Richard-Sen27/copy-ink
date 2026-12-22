'use client'

import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useRef } from 'react'
import type { MountedEditor } from '../editor/index.js'
import type { EditorBootConfig } from '../editor/types.js'

/**
 * The only client component a visitor could ever reach — and it is rendered
 * exclusively in editor mode, so it never enters a visitor's bundle. The editor
 * itself arrives through a dynamic import, keeping it in its own chunk.
 */
export default function CopyInkEditorLoader({ boot }: { boot: EditorBootConfig }): null {
  const router = useRouter()
  const pathname = usePathname()
  const editor = useRef<MountedEditor | null>(null)
  const latest = useRef({ boot, pathname })
  latest.current = { boot, pathname }

  // Refreshing the page sends the same config as a new object. Starting over
  // for that would close whatever the client has open.
  const identity = JSON.stringify([boot.apiPath, boot.user.login])

  useEffect(() => {
    let cancelled = false

    void import('../editor/index.js').then(({ mountEditor }) => {
      if (cancelled) return
      editor.current = mountEditor(latest.current.boot, { router, pathname: latest.current.pathname })
    })

    return () => {
      cancelled = true
      editor.current?.()
      editor.current = null
    }
  }, [identity, router])

  useEffect(() => editor.current?.setPathname(pathname), [pathname])

  return null
}
