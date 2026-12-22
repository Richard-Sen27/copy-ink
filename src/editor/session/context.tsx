import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { adoptStyles, type Problem } from '../../ui/index.js'
import type { StudioIndex } from '../types.js'
import type { EditorSession, SessionState } from './session.js'
import { SESSION_CSS } from './styles.js'

const SessionContext = createContext<EditorSession | null>(null)
const styled = new WeakSet<ShadowRoot>()

export interface EditorSessionProviderProps {
  session: EditorSession
  children: React.ReactNode
}

export function EditorSessionProvider({ session, children }: EditorSessionProviderProps): React.ReactNode {
  const marker = useRef<HTMLSpanElement | null>(null)

  useLayoutEffect(() => {
    const root = marker.current?.getRootNode()
    if (!(root instanceof ShadowRoot) || styled.has(root)) return
    styled.add(root)
    adoptStyles(root, SESSION_CSS)
  }, [])

  return (
    <SessionContext.Provider value={session}>
      <span ref={marker} hidden />
      {children}
    </SessionContext.Provider>
  )
}

/** The session and its current state. Renders again whenever either changes. */
export function useEditorSession(): EditorSession & SessionState {
  const session = useContext(SessionContext)
  if (!session) throw new Error('copy-ink: useEditorSession needs an <EditorSessionProvider> above it.')

  const state = useSyncExternalStore(session.subscribe, session.getState, session.getState)
  return useMemo(() => ({ ...session, ...state }), [session, state])
}

export interface IndexState {
  /** Null while loading, or when it failed. */
  readonly index: StudioIndex | null
  readonly problem: Problem | null
  readonly retry: () => void
}

/** Published content of one locale, asked for on first use. */
export function useStudioIndex(locale: string): IndexState {
  const { loadIndex, indexes, indexProblems } = useEditorSession()
  const retry = useCallback(() => void loadIndex(locale, { fresh: true }), [loadIndex, locale])

  useEffect(() => void loadIndex(locale), [loadIndex, locale])

  return { index: indexes[locale] ?? null, problem: indexProblems[locale] ?? null, retry }
}
