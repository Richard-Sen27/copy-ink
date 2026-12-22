import type { EditorBootConfig } from '../editor/types.js'
import { createEditorSession, EditorSessionProvider } from '../editor/session/index.js'
import { adoptStyles, mountUi } from '../ui/index.js'
import { App } from './App.js'
import { STUDIO_CSS } from './styles.js'

export const STUDIO_ID = 'copy-ink-studio'

export interface StudioOptions {
  /** Where "View site" leads. Defaults to the home page. */
  returnTo?: string
}

/**
 * Takes over the window. The site's own header and footer stay in the document
 * behind it, but out of reach of the keyboard and of screen readers.
 */
export function mountStudio(boot: EditorBootConfig, options: StudioOptions = {}): () => void {
  if (typeof document === 'undefined' || document.getElementById(STUDIO_ID)) return () => {}

  const frame = document.createElement('div')
  frame.style.cssText =
    'all: initial !important; position: fixed !important; inset: 0 !important; z-index: 2147483000 !important; display: block !important;'
  document.body.appendChild(frame)

  const ui = mountUi({ id: STUDIO_ID, layout: 'page', parent: frame })
  if (!ui) {
    frame.remove()
    return () => {}
  }
  adoptStyles(ui.shadow, STUDIO_CSS)

  const behind = [...document.body.children].filter(
    (element) => element !== frame && !element.hasAttribute('inert'),
  )
  for (const element of behind) element.setAttribute('inert', '')
  const { overflow } = document.documentElement.style
  document.documentElement.style.overflow = 'hidden'

  const session = createEditorSession({ boot })
  ui.render(
    <EditorSessionProvider session={session}>
      <App session={session} boot={boot} returnTo={options.returnTo ?? '/'} />
    </EditorSessionProvider>,
  )

  return () => {
    frame.remove()
    session.close()
    // The host is in the middle of rendering when it takes the page away, and
    // React does not finish one root while it works on another.
    setTimeout(() => ui.unmount())
    for (const element of behind) element.removeAttribute('inert')
    document.documentElement.style.overflow = overflow
  }
}
