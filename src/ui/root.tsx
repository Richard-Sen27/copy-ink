import { createContext, useContext, useState } from 'react'
import { createPortal } from 'react-dom'
import { ToastProvider } from './Toast.js'

export type Theme = 'auto' | 'light' | 'dark'

const LayerContext = createContext<HTMLElement | null>(null)

export interface UiRootProps {
  /** Defaults to `auto`, which follows the client's system. */
  theme?: Theme
  children: React.ReactNode
}

/** Everything from this kit has to render inside one. `mountUi` provides it. */
export function UiRoot({ theme = 'auto', children }: UiRootProps): React.ReactNode {
  const [layer, setLayer] = useState<HTMLElement | null>(null)

  return (
    <div className="ci-ui" data-theme={theme}>
      <LayerContext.Provider value={layer}>
        <ToastProvider>{children}</ToastProvider>
      </LayerContext.Provider>
      <div ref={setLayer} />
    </div>
  )
}

/**
 * Lifts dialogs and menus out of whatever scrolls or clips around them. The
 * layer sits inside the shadow root, so they keep their styles.
 */
export function Layer({ children }: { children: React.ReactNode }): React.ReactNode {
  const layer = useContext(LayerContext)
  return layer ? createPortal(children, layer) : null
}
