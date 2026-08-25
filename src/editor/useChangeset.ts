import { useCallback, useSyncExternalStore } from 'react'
import type { Changeset } from './changeset.js'
import type { Change } from './types.js'

/** Stable empty snapshot for server rendering; a fresh array would loop. */
const EMPTY: Change[] = []

/** Subscribes a component to a `Changeset` without copying its state into React. */
export function useChanges(changeset: Changeset): Change[] {
  const subscribe = useCallback(
    (listener: () => void) => changeset.subscribe(listener),
    [changeset],
  )

  return useSyncExternalStore(
    subscribe,
    () => changeset.list(),
    () => EMPTY,
  )
}
