import { useEffect, useState } from 'react'
import type { EditorApi, CollectionItemsResponse } from './api.js'
import { ItemForm, type ItemFormValues } from './ItemForm.js'
import type { EditorCollection } from './types.js'

export interface CollectionsPanelProps {
  api: EditorApi
  collections: readonly EditorCollection[]
  locale: string
  pendingSlugs: readonly string[]
  onCreate: (collection: string, values: ItemFormValues) => void
  onDelete: (collection: string, slug: string) => void
  onToggleDraft: (collection: string, slug: string, draft: boolean) => void
  draftOverride: (collection: string, slug: string) => boolean | null
  onReorder: (collection: string, order: readonly string[]) => void
  onClose: () => void
}

export function CollectionsPanel(props: CollectionsPanelProps): React.ReactNode {
  const [active, setActive] = useState(props.collections[0]?.name ?? null)
  const [data, setData] = useState<CollectionItemsResponse | null>(null)
  const [order, setOrder] = useState<string[]>([])
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!active) return

    let cancelled = false
    setData(null)
    setError(null)

    props.api
      .collectionItems(active, props.locale)
      .then((response) => {
        if (cancelled) return
        setData(response)
        setOrder(response.items.map((item) => item.slug))
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'Could not load items.')
      })

    return () => {
      cancelled = true
    }
  }, [active, props.locale, props.api])

  const collection = props.collections.find((entry) => entry.name === active) ?? null

  const move = (slug: string, delta: number): void => {
    const index = order.indexOf(slug)
    const target = index + delta
    if (index < 0 || target < 0 || target >= order.length) return

    const next = [...order]
    next.splice(index, 1)
    next.splice(target, 0, slug)
    setOrder(next)
    if (collection) props.onReorder(collection.name, next)
  }

  if (props.collections.length === 0) {
    return (
      <div className="ci-panel" role="dialog" aria-label="Collections">
        <h2>Collections</h2>
        <p className="ci-empty">No collections are configured for this site.</p>
        <div className="ci-actions">
          <button type="button" className="ci-btn" onClick={props.onClose}>
            Close
          </button>
        </div>
      </div>
    )
  }

  if (creating && collection) {
    return (
      <ItemForm
        collection={collection}
        takenSlugs={[...order, ...props.pendingSlugs]}
        onCancel={() => setCreating(false)}
        onCreate={(values) => {
          props.onCreate(collection.name, values)
          setOrder((previous) => [...previous, values.slug])
          setCreating(false)
        }}
      />
    )
  }

  return (
    <div className="ci-panel" role="dialog" aria-label="Collections">
      <h2>Collections</h2>

      {props.collections.length > 1 ? (
        <select
          className="ci-select"
          aria-label="Collection"
          value={active ?? ''}
          onChange={(event) => setActive(event.target.value)}
        >
          {props.collections.map((entry) => (
            <option key={entry.name} value={entry.name}>
              {entry.label}
            </option>
          ))}
        </select>
      ) : null}

      {error ? (
        <p className="ci-error" role="alert">
          {error}
        </p>
      ) : null}

      {data === null && !error ? <p className="ci-note">Loading…</p> : null}

      {data ? (
        <ul className="ci-list">
          {order.length === 0 ? <li className="ci-empty">No items yet.</li> : null}

          {order.map((slug) => {
            const item = data.items.find((entry) => entry.slug === slug)
            const pendingDraft = collection ? props.draftOverride(collection.name, slug) : null
            const isDraft = pendingDraft ?? item?.draft ?? false

            return (
              <li key={slug} className="ci-row">
                <span className="ci-row-main">
                  {String(item?.values[data.collection.slugFrom] ?? slug)}
                </span>
                {isDraft ? <span className="ci-tag">draft</span> : null}
                <button
                  type="button"
                  className="ci-btn"
                  onClick={() => {
                    if (collection) props.onToggleDraft(collection.name, slug, !isDraft)
                  }}
                >
                  {isDraft ? 'Publish' : 'Hide'}
                </button>
                <button
                  type="button"
                  className="ci-btn"
                  aria-label={`Move ${slug} up`}
                  onClick={() => move(slug, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  className="ci-btn"
                  aria-label={`Move ${slug} down`}
                  onClick={() => move(slug, 1)}
                >
                  ↓
                </button>
                <button
                  type="button"
                  className="ci-btn"
                  aria-label={`Delete ${slug}`}
                  onClick={() => {
                    if (collection) props.onDelete(collection.name, slug)
                    setOrder((previous) => previous.filter((entry) => entry !== slug))
                  }}
                >
                  Delete
                </button>
              </li>
            )
          })}
        </ul>
      ) : null}

      <div className="ci-actions">
        <button type="button" className="ci-btn" onClick={props.onClose}>
          Close
        </button>
        <button
          type="button"
          className="ci-btn ci-btn-primary"
          disabled={!collection}
          onClick={() => setCreating(true)}
        >
          New item
        </button>
      </div>
    </div>
  )
}
