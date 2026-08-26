import { useEffect, useMemo, useState } from 'react'
import type { CollectionItemsResponse, EditorApi } from './api.js'
import { ItemForm, type ItemFormValues } from './ItemForm.js'
import { itemHref, scopeHref } from './links.js'
import { buildScopeTree } from './tree.js'
import type { EditorCollection } from './types.js'

export interface ContentPanelProps {
  api: EditorApi
  collections: readonly EditorCollection[]
  locale: string
  defaultLocale: string
  /** Scope of the page being edited, marked in the tree as "you are here". */
  scope: string
  pendingSlugs: readonly string[]
  onCreate: (collection: string, values: ItemFormValues) => void
  onDelete: (collection: string, slug: string) => void
  onToggleDraft: (collection: string, slug: string, draft: boolean) => void
  draftOverride: (collection: string, slug: string) => boolean | null
  onReorder: (collection: string, order: readonly string[]) => void
  onNavigate: (href: string) => void
  onClose: () => void
}

function matches(haystack: string, needle: string): boolean {
  return haystack.toLowerCase().includes(needle.toLowerCase())
}

/**
 * Pages and collections in one panel.
 *
 * They were two, and navigating between them meant closing one to open the
 * other — while the collection list, the one place that knows an item exists,
 * had no way to reach the page that renders it. Here a page row navigates and
 * a collection row fills the pane beside it, so "find the thing and go to it"
 * is one gesture.
 */
export function ContentPanel(props: ContentPanelProps): React.ReactNode {
  const [scopes, setScopes] = useState<string[] | null>(null)
  const [active, setActive] = useState(props.collections[0]?.name ?? null)
  const [data, setData] = useState<CollectionItemsResponse | null>(null)
  const [order, setOrder] = useState<string[]>([])
  const [filter, setFilter] = useState('')
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    props.api
      .siteMap(props.locale)
      .then((response) => {
        if (!cancelled) setScopes(response.scopes.map((entry) => entry.scope))
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'Could not load pages.')
      })

    return () => {
      cancelled = true
    }
  }, [props.api, props.locale])

  useEffect(() => {
    if (!active) return

    let cancelled = false
    setData(null)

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

  const tree = useMemo(
    () => buildScopeTree((scopes ?? []).filter((scope) => scope !== '_global')),
    [scopes],
  )

  // Filtering a tree would orphan matched children from unmatched parents, so
  // a search flattens it instead — which is what a search result should be.
  const pages = filter
    ? tree.filter((node) => node.navigable && matches(node.scope || '/', filter))
    : tree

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

  const titleOf = (slug: string): string => {
    const item = data?.items.find((entry) => entry.slug === slug)
    return String(item?.values[data?.collection.slugFrom ?? ''] ?? slug)
  }

  const visibleSlugs = filter
    ? order.filter((slug) => matches(titleOf(slug), filter) || matches(slug, filter))
    : order

  return (
    <div className="ci-panel ci-panel-wide" role="dialog" aria-label="Content">
      <h2>Content</h2>

      <input
        className="ci-input"
        type="search"
        aria-label="Filter pages and items"
        placeholder="Filter pages and items"
        value={filter}
        autoFocus
        onChange={(event) => setFilter(event.target.value)}
      />

      {error ? (
        <p className="ci-error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="ci-content">
        <div className="ci-pane">
          <h3 className="ci-pane-title">Pages</h3>

          {scopes === null && !error ? <p className="ci-note">Loading…</p> : null}

          {scopes ? (
            <ul className="ci-list">
              {pages.length === 0 ? <li className="ci-empty">Nothing matches.</li> : null}

              {pages.map((node) => (
                <li key={node.scope} className="ci-row">
                  {node.navigable ? (
                    <button
                      type="button"
                      className="ci-link"
                      style={{ paddingLeft: filter ? 0 : node.depth * 10 }}
                      aria-current={node.scope === props.scope ? 'page' : undefined}
                      onClick={() =>
                        props.onNavigate(
                          scopeHref(node.scope, props.locale, props.defaultLocale),
                        )
                      }
                    >
                      {node.label}
                    </button>
                  ) : (
                    <span
                      className="ci-row-main ci-note"
                      style={{ paddingLeft: node.depth * 10 }}
                    >
                      {node.label}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          ) : null}

          {props.collections.length > 0 ? (
            <>
              <h3 className="ci-pane-title">Collections</h3>
              <ul className="ci-list">
                {props.collections.map((entry) => (
                  <li key={entry.name} className="ci-row">
                    <button
                      type="button"
                      className="ci-link"
                      aria-pressed={entry.name === active}
                      onClick={() => setActive(entry.name)}
                    >
                      {entry.label}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
        </div>

        <div className="ci-pane">
          {!collection ? (
            <p className="ci-empty">No collections are configured for this site.</p>
          ) : (
            <>
              <h3 className="ci-pane-title">{collection.label}</h3>

              {data === null && !error ? <p className="ci-note">Loading…</p> : null}

              {data ? (
                <ul className="ci-list">
                  {visibleSlugs.length === 0 ? (
                    <li className="ci-empty">{filter ? 'Nothing matches.' : 'No items yet.'}</li>
                  ) : null}

                  {visibleSlugs.map((slug) => {
                    const item = data.items.find((entry) => entry.slug === slug)
                    const pendingDraft = props.draftOverride(collection.name, slug)
                    const isDraft = pendingDraft ?? item?.draft ?? false
                    const href = collection.route
                      ? itemHref(collection.route, slug, props.locale, props.defaultLocale)
                      : null

                    return (
                      <li key={slug} className="ci-row">
                        <span className="ci-row-main">{titleOf(slug)}</span>
                        {isDraft ? <span className="ci-tag">draft</span> : null}

                        {href ? (
                          <button
                            type="button"
                            className="ci-btn"
                            aria-label={`Open ${slug}`}
                            onClick={() => props.onNavigate(href)}
                          >
                            Open
                          </button>
                        ) : null}

                        <button
                          type="button"
                          className="ci-btn"
                          onClick={() => props.onToggleDraft(collection.name, slug, !isDraft)}
                        >
                          {isDraft ? 'Publish' : 'Hide'}
                        </button>
                        <button
                          type="button"
                          className="ci-btn"
                          aria-label={`Move ${slug} up`}
                          disabled={filter !== ''}
                          onClick={() => move(slug, -1)}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className="ci-btn"
                          aria-label={`Move ${slug} down`}
                          disabled={filter !== ''}
                          onClick={() => move(slug, 1)}
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          className="ci-btn"
                          aria-label={`Delete ${slug}`}
                          onClick={() => {
                            props.onDelete(collection.name, slug)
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

              {collection.route === null && data && order.length > 0 ? (
                <p className="ci-note">
                  Nothing in your JSX says which route renders these, so they cannot be opened
                  from here. Run `copy-ink types`, or set the collection's `route`.
                </p>
              ) : null}
            </>
          )}
        </div>
      </div>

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
