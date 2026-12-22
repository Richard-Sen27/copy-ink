import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { UiRoot, type Theme } from './root.js'
import { adoptStyles } from './styles.js'

export interface MountOptions {
  /** Element id of the host node; mounting the same id twice is a no-op. */
  id: string
  /**
   * `overlay` floats above the page and takes no space, for the on-page editor.
   * `page` fills its parent, for the studio.
   */
  layout: 'overlay' | 'page'
  theme?: Theme
  parent?: HTMLElement
}

export interface MountedUi {
  /** The element in the host page. Everything visible is in its shadow root. */
  readonly host: HTMLElement
  readonly shadow: ShadowRoot
  render: (node: React.ReactNode) => void
  unmount: () => void
}

/**
 * `all: initial` cuts off what does cross a shadow boundary: inherited font,
 * colour and letter-spacing. Inline and important, so no host rule can win it
 * back. A zero-sized fixed host lets clicks through without `pointer-events`.
 */
const HOST_CSS = {
  overlay:
    'all: initial !important; position: fixed !important; top: 0 !important; left: 0 !important; width: 0 !important; height: 0 !important; z-index: 2147483000 !important;',
  page: 'all: initial !important; display: block !important; min-height: 100% !important;',
} as const

const KEY_EVENTS = ['keydown', 'keyup', 'keypress'] as const

/** Mounts a React tree the host page's CSS and key handlers cannot reach. */
export function mountUi(options: MountOptions): MountedUi | null {
  if (typeof document === 'undefined' || document.getElementById(options.id)) return null

  const host = document.createElement('div')
  host.id = options.id
  host.style.cssText = HOST_CSS[options.layout]

  const shadow = host.attachShadow({ mode: 'open' })
  adoptStyles(shadow)

  const container = document.createElement('div')
  shadow.appendChild(container)

  // Seen from outside, typing in here happens on a plain <div>, so a site with
  // single-key shortcuts would act on every letter. React listens further in.
  const contain = (event: Event): void => event.stopPropagation()
  for (const type of KEY_EVENTS) host.addEventListener(type, contain)

  const parent = options.parent ?? document.body
  parent.appendChild(host)

  const root = createRoot(container)

  return {
    host,
    shadow,
    render: (node) =>
      root.render(
        <StrictMode>
          <UiRoot theme={options.theme}>{node}</UiRoot>
        </StrictMode>,
      ),
    unmount: () => {
      root.unmount()
      host.remove()
    },
  }
}
