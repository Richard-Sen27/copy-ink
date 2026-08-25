import { createRoot } from 'react-dom/client'
import { Changeset } from './changeset.js'
import { EditorRoot } from './EditorRoot.js'
import { injectStyles, removeStyles } from './styles.js'
import type { EditorBootConfig } from './types.js'

export const EDITOR_CONTAINER_ID = 'copy-ink-editor'

/**
 * Boots the editor into its own container. Called only from the lazily-loaded
 * chunk, which is only requested once a session exists.
 */
export function mountEditor(boot: EditorBootConfig): () => void {
  if (typeof document === 'undefined') return () => {}

  const existing = document.getElementById(EDITOR_CONTAINER_ID)
  if (existing) return () => {}

  injectStyles()

  const container = document.createElement('div')
  container.id = EDITOR_CONTAINER_ID
  document.body.appendChild(container)

  const root = createRoot(container)
  root.render(<EditorRoot boot={boot} changeset={new Changeset()} />)

  return () => {
    root.unmount()
    container.remove()
    removeStyles()
  }
}
