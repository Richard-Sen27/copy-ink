import { useEffect, useMemo, useRef } from 'react'
import { ItemEditor } from '../editor/session/index.js'
import { EmptyState, Icon, IconButton, Tag } from '../ui/index.js'
import { useStudio } from './context.js'
import { PLAIN_QUERY, queryRows } from './table.js'
import { useSpotlight } from './useSpotlight.js'

export interface ItemPageProps {
  collection: string
  slug: string | null
  field: string | null
}

export function ItemPage({ collection: name, slug, field }: ItemPageProps): React.ReactNode {
  const { view, locale, href, navigate, tables } = useStudio()
  const root = useRef<HTMLDivElement | null>(null)
  const collection = view.collections.find((entry) => entry.name === name)
  const row = collection?.items.find((item) => item.slug === slug) ?? null

  // Through the list as it was left: filtered to hidden ones, "next" is the
  // next hidden one.
  const query = tables.get(name) ?? PLAIN_QUERY
  const siblings = useMemo(
    () => (collection ? queryRows(collection, query).filter((item) => !item.deleted) : []),
    [collection, query],
  )

  useSpotlight(root, field, findField)

  // Something not published yet is known by its address alone, so when the
  // client changes that in the form, this page has to follow it.
  const unpublished = useRef<readonly string[]>([])
  useEffect(() => {
    const now = collection?.items.filter((item) => item.published === null).map((item) => item.slug) ?? []
    const before = unpublished.current
    unpublished.current = now
    if (slug === null || row || !before.includes(slug)) return
    const renamed = now.find((entry) => !before.includes(entry))
    if (renamed) navigate({ view: 'item', collection: name, slug: renamed, field: null }, { replace: true })
  }, [collection, name, navigate, row, slug])

  const list = { view: 'collection', collection: name } as const

  if (!collection || (slug !== null && (!row || row.deleted))) {
    return (
      <div className="st-page">
        <h1 tabIndex={-1} className="ci-sr">
          Not found
        </h1>
        <EmptyState
          icon="collection"
          title={row?.deleted ? `“${row.title}” will be deleted` : 'This entry is not here'}
          action={
            collection
              ? { label: `Go to ${collection.label}`, onSelect: () => navigate(list, { replace: true }) }
              : undefined
          }
        >
          {row?.deleted
            ? 'You can still bring it back from the list.'
            : 'It may have been deleted, or its web address has changed since the link was made.'}
        </EmptyState>
      </div>
    )
  }

  const at = siblings.findIndex((item) => item.slug === slug)
  const open = (index: number): void =>
    navigate({ view: 'item', collection: name, slug: siblings[index]!.slug, field: null })

  return (
    <div className="st-page st-item" ref={root}>
      <div className="st-crumb">
        <a href={href(list)}>
          <Icon name="arrow-left" size={14} />
          {collection.label}
        </a>
        {at === -1 ? null : (
          <span className="st-pager">
            <span>
              {(at + 1).toLocaleString()} of {siblings.length.toLocaleString()}
            </span>
            <IconButton
              icon="chevron-right"
              className="st-flip"
              size="sm"
              label="Previous entry"
              aria-disabled={at === 0}
              onClick={() => open(at - 1)}
            />
            <IconButton
              icon="chevron-right"
              size="sm"
              label="Next entry"
              aria-disabled={at === siblings.length - 1}
              onClick={() => open(at + 1)}
            />
          </span>
        )}
      </div>

      <div className="st-head">
        <div>
          <h1 tabIndex={-1}>{row?.title ?? 'New entry'}</h1>
          <p className="st-tags">
            {row ? <Tag tone={row.status === 'live' ? 'success' : 'neutral'}>{row.status === 'live' ? 'Live' : 'Hidden'}</Tag> : null}
            {row && row.published === null ? <Tag tone="info">Not published yet</Tag> : null}
            {row && !row.translated ? <Tag tone="warning">Not translated</Tag> : null}
          </p>
        </div>
        {row?.href && row.published ? (
          <a className="ci-btn" data-variant="secondary" href={row.href}>
            <Icon name="external" />
            View on page
          </a>
        ) : null}
      </div>

      <ItemEditor
        key={`${locale}:${slug ?? '~new'}`}
        collection={name}
        locale={locale}
        slug={slug}
        onDone={() => navigate(list)}
      />
    </div>
  )
}

/** The shared form names its controls after their fields, and wraps each in a block. */
const findField = (root: HTMLElement, field: string): HTMLElement | null =>
  root.querySelector(`.ci-item [id$="-${CSS.escape(field)}"]`)?.closest<HTMLElement>('.ci-item > *') ?? null
