import { createContext, useContext } from 'react'
import type { EditorBootConfig } from '../editor/types.js'
import type { EditorSession } from '../editor/session/index.js'
import type { ToastOptions } from '../ui/index.js'
import type { StudioView } from './model.js'
import type { Route } from './route.js'
import type { TableQuery } from './table.js'

export interface NavigateOptions {
  /** Changes the address without a step to go back to. */
  readonly replace?: boolean
  readonly locale?: string
}

export interface Studio {
  /** Its methods only, which never change. `useEditorSession` also follows its state. */
  readonly session: EditorSession
  readonly boot: EditorBootConfig
  readonly locale: string
  readonly view: StudioView
  readonly route: Route
  /** A real address for a link, so it can be opened in a new tab. */
  readonly href: (route: Route, locale?: string) => string
  readonly navigate: (route: Route, options?: NavigateOptions) => void
  readonly openReview: () => void
  /**
   * Shows a message in place of the last one. Undoing an older step after newer
   * ones is a puzzle, and a pile of messages covers what is being worked on.
   */
  readonly notify: (toast: ToastOptions) => void
  /** How each table was last looked at, so coming back finds it unchanged. */
  readonly tables: Map<string, TableQuery>
  /** And how many of its rows were drawn, so the page is long enough to scroll back to. */
  readonly drawn: Map<string, number>
}

const StudioContext = createContext<Studio | null>(null)
export const StudioProvider = StudioContext.Provider

export function useStudio(): Studio {
  const studio = useContext(StudioContext)
  if (!studio) throw new Error('Rendered outside the studio.')
  return studio
}
