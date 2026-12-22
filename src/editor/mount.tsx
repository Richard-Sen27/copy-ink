import { adoptStyles, mountUi } from '../ui/index.js'
import { EditorRoot, type EditorRouter } from './EditorRoot.js'
import { EDITOR_CSS } from './page/styles-ui.js'
import { createEditorSession, EditorSessionProvider } from './session/index.js'
import type { EditorBootConfig } from './types.js'

export const EDITOR_CONTAINER_ID = 'copy-ink-editor'

export interface MountEditorOptions {
  /** Defaults to full page loads. */
  readonly router?: EditorRouter
  readonly pathname?: string
}

/** Call it to take the editor away again. */
export interface MountedEditor {
  (): void
  /** Tells the editor about a client-side navigation. */
  setPathname: (pathname: string) => void
}

const browserRouter: EditorRouter = {
  push: (href) => location.assign(href),
  refresh: () => location.reload(),
}

/**
 * Boots the editor into its own container. Called only from the lazily-loaded
 * chunk, which is only requested once a session exists.
 */
export function mountEditor(boot: EditorBootConfig, options: MountEditorOptions = {}): MountedEditor {
  const nothing: MountedEditor = Object.assign(() => {}, { setPathname: () => {} })
  if (typeof document === 'undefined') return nothing

  const router = options.router ?? browserRouter
  let running: { readonly stop: () => void; readonly render: (pathname: string) => void } | null = null

  const start = (): typeof running => {
    const ui = mountUi({ id: EDITOR_CONTAINER_ID, layout: 'overlay' })
    if (!ui) return null
    adoptStyles(ui.shadow, EDITOR_CSS)
    const session = createEditorSession({ boot })

    return {
      render: (pathname) =>
        ui.render(
          <EditorSessionProvider session={session}>
            <EditorRoot host={ui.host} pathname={pathname} router={router} />
          </EditorSessionProvider>,
        ),
      stop: () => {
        session.close()
        // The caller may be in the middle of rendering, where React cannot take
        // another tree down. Out of sight now, and gone in a moment. The next
        // editor must not mistake this one for a running one.
        ui.host.style.setProperty('display', 'none', 'important')
        ui.host.removeAttribute('id')
        setTimeout(ui.unmount)
      },
    }
  }

  // The studio has its own session for the same drafts. Two of them side by
  // side would write over each other, so there this one is closed, not hidden.
  const setPathname = (pathname: string): void => {
    if (pathname === boot.adminPath || pathname.startsWith(`${boot.adminPath}/`)) {
      running?.stop()
      running = null
      return
    }
    running ??= start()
    running?.render(pathname)
  }
  setPathname(options.pathname ?? location.pathname)

  return Object.assign(
    () => {
      running?.stop()
      running = null
    },
    { setPathname },
  )
}
