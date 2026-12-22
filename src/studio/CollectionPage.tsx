import { Fragment, memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useEditorSession } from '../editor/session/index.js'
import { labelFor } from '../core/fields.js'
import { isImageNode } from '../core/images.js'
import {
  Button,
  copy,
  EmptyState,
  Icon,
  IconButton,
  Menu,
  SearchInput,
  Tag,
  useToast,
  type FieldContext,
  type MenuItem,
} from '../ui/index.js'
import { moveEntry } from '../ui/fields/ListInput.js'
import { useStudio, type Studio } from './context.js'
import { duplicateRow } from './duplicate.js'
import { FilterBar } from './FilterBar.js'
import { isPending, itemScope, type CollectionView, type Row } from './model.js'
import {
  canArrange,
  columnsFor,
  countByStatus,
  describeOrder,
  nextSort,
  PLAIN_QUERY,
  queryRows,
  type Columns,
  type TableQuery,
} from './table.js'
import { cellText, languageName, plural } from './text.js'
import { shiftOf, useRowDrag, type RowDrag } from './useRowDrag.js'

/** Rows put on the page at a time; the rest follow as the list is scrolled. */
const BATCH = 80

export function CollectionPage({ name }: { name: string }): React.ReactNode {
  const { view } = useStudio()
  const collection = view.collections.find((entry) => entry.name === name)

  if (!collection) {
    return (
      <div className="st-page">
        <h1 tabIndex={-1} className="ci-sr">
          Not found
        </h1>
        <EmptyState icon="collection" title="This collection is not here">
          It may have been renamed since the link was made. Choose one from the list.
        </EmptyState>
      </div>
    )
  }

  return <CollectionTable collection={collection} />
}

const entries = (count: number): string => plural(count, 'entry', 'entries')

function CollectionTable({ collection }: { collection: CollectionView }): React.ReactNode {
  const { boot, locale, tables, drawn: drawnBefore, href, navigate, notify } = useStudio()
  const session = useEditorSession()
  const toast = useToast()
  const { name } = collection

  const [query, setQueryState] = useState<TableQuery>(() => tables.get(name) ?? PLAIN_QUERY)
  const setQuery = (patch: Partial<TableQuery>): void => {
    const next = { ...query, ...patch }
    tables.set(name, next)
    setQueryState(next)
    setLimit(BATCH)
  }

  const columns = useMemo(() => columnsFor(collection), [collection.fields, collection.slugFrom, collection.orderBy])
  const rows = useMemo(() => queryRows(collection, query), [collection, query])
  const counts = useMemo(() => countByStatus(collection.items), [collection.items])
  const arranging = canArrange(collection, query)

  // --- which rows are drawn and chosen --------------------------------------------

  const [limit, setLimit] = useState(() => drawnBefore.get(name) ?? BATCH)
  useEffect(() => void drawnBefore.set(name, limit), [drawnBefore, name, limit])
  const drawn = rows.slice(0, limit)
  const more = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const element = more.current
    if (!element || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(
      (seen) => {
        if (seen.some((entry) => entry.isIntersecting)) setLimit((current) => current + BATCH)
      },
      { root: element.closest('.st-scroll'), rootMargin: '1200px' },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [limit, rows.length])

  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set())
  const lastChosen = useRef<string | null>(null)
  // Only what is listed: nobody expects "Delete" to reach rows a filter hides.
  const selected = useMemo(() => rows.filter((row) => chosen.has(row.slug) && !row.deleted), [rows, chosen])

  const current = useRef({ rows, collection })
  current.current = { rows, collection }

  const choose = useCallback((slug: string, on: boolean, range: boolean) => {
    const all = current.current.rows
    const from = range && lastChosen.current ? all.findIndex((row) => row.slug === lastChosen.current) : -1
    const to = all.findIndex((row) => row.slug === slug)
    const affected = from === -1 ? [slug] : all.slice(Math.min(from, to), Math.max(from, to) + 1).map((row) => row.slug)
    lastChosen.current = slug
    setChosen((previous) => {
      const next = new Set(previous)
      for (const entry of affected) if (on) next.add(entry)
      else next.delete(entry)
      return next
    })
  }, [])

  // --- what can be done to rows ------------------------------------------------------

  /** Many small changes with one way back, undone last to first. */
  const together = (targets: readonly Row[], work: (row: Row) => () => void, message: string): void => {
    const undo = targets.map(work)
    notify({
      message,
      action: { label: copy.undo, onSelect: () => undo.reverse().forEach((step) => step()) },
    })
  }

  const setHidden = (targets: readonly Row[], hidden: boolean): void => {
    const affected = targets.filter((row) => (row.status === 'hidden') !== hidden)
    if (affected.length === 0) {
      notify({ message: `Already ${hidden ? 'hidden' : 'live'}. Nothing to change.` })
      return
    }
    const what = affected.length === 1 ? `“${affected[0]!.title}”` : entries(affected.length)
    together(
      affected,
      (row) => session.setHidden(name, locale, row.slug, hidden),
      `${what} will be ${hidden ? 'hidden' : 'shown'} once you publish.`,
    )
  }

  const remove = (targets: readonly Row[]): void => {
    const what = targets.length === 1 ? `“${targets[0]!.title}”` : entries(targets.length)
    const unpublished = targets.every((row) => row.published === null)
    together(
      targets,
      (row) => session.deleteItem(name, locale, row.slug),
      unpublished ? `${what} deleted.` : `${what} will be deleted once you publish.`,
    )
    setChosen(new Set())
  }

  const restore = (row: Row): void => {
    const change = session.changes.find(
      (entry) =>
        entry.kind === 'item-delete' && entry.collection === name && entry.locale === locale && entry.slug === row.slug,
    )
    if (change) session.revert(change)
    notify({ message: `“${row.title}” stays.` })
  }

  const discard = (row: Row): void => {
    const scope = itemScope(collection, row.slug)
    const own = session.changes.filter(
      (entry) =>
        entry.locale === locale &&
        ('scope' in entry
          ? entry.scope === scope
          : entry.collection === name && 'slug' in entry && entry.slug === row.slug),
    )
    const undo = own.map((change) => session.revert(change))
    notify({
      message: `Changes to “${row.title}” discarded.`,
      action: { label: copy.undo, onSelect: () => undo.reverse().forEach((step) => step()) },
    })
  }

  const duplicate = async (row: Row): Promise<void> => {
    const result = await duplicateRow(session, collection, row, locale)
    navigate({ view: 'item', collection: name, slug: result.slug, field: null })
    notify({
      message:
        result.skipped.length > 0
          ? `Copy made, without ${result.skipped.join(', ')}. It stays hidden until you show it.`
          : 'Copy made. It stays hidden until you show it.',
      action: {
        label: copy.undo,
        onSelect: () => {
          navigate({ view: 'collection', collection: name }, { replace: true })
          result.undo()
        },
      },
    })
  }

  // --- order ---------------------------------------------------------------------------

  const body = useRef<HTMLTableSectionElement | null>(null)
  const focusNext = useRef<{ slug: string; part: string } | null>(null)

  const move = (from: number, to: number, part = 'grip'): void => {
    const all = current.current.rows
    if (to < 0 || to >= all.length || from === to) return
    const row = all[from]!
    session.reorder(name, locale, moveEntry(all.map((entry) => entry.slug), from, to))
    focusNext.current = { slug: row.slug, part }
    if (to >= limit) setLimit(to + BATCH)
    toast.announce(copy.list.moved(row.title, to + 1, all.length))
  }

  // Moving a node in the document drops its focus, so it is put back after.
  useLayoutEffect(() => {
    const target = focusNext.current
    if (!target) return
    focusNext.current = null
    const row = body.current?.querySelector(`[data-slug="${CSS.escape(target.slug)}"]`)
    row?.querySelector<HTMLElement>(`[data-part="${target.part}"]`)?.focus({ preventScroll: true })
    row?.scrollIntoView?.({ block: 'nearest' })
  })

  const { drag, start } = useRowDrag(body, move)

  const setOrder = (manual: boolean): void => {
    if (manual === collection.manualOrder) {
      setQuery({ sort: null, search: '', status: 'all' })
      return
    }
    const undo = session.reorder(name, locale, manual ? collection.items.map((row) => row.slug) : [])
    setQuery(manual ? { sort: null, search: '', status: 'all' } : { sort: null })
    notify({
      message: manual
        ? 'You can now arrange entries yourself. Drag them, or use the arrow keys on a handle.'
        : `Entries are sorted automatically again: ${automatic}.`,
      action: { label: copy.undo, onSelect: undo },
    })
  }

  const automatic =
    locale === boot.defaultLocale || !collection.orderBy
      ? describeOrder(collection.orderBy, collection.fields)
      : `as in ${languageName(boot.defaultLocale)}`

  // One object for all rows, so that a row re-renders only for its own reasons.
  const actions = useRef<RowActions>(null!)
  actions.current = {
    show: (row) => setHidden([row], false),
    hide: (row) => setHidden([row], true),
    remove: (row) => remove([row]),
    restore,
    discard,
    duplicate: (row) => void duplicate(row),
    move,
  }

  const create = (): void => navigate({ view: 'item', collection: name, slug: null, field: null })
  const sorted = query.sort
  const sortLabel =
    sorted &&
    (sorted.by === '' ? 'Title' : sorted.by === '_status' ? 'Status' : labelFor(sorted.by, collection.fields[sorted.by]))
  const filtered = query.search.trim() !== '' || query.status !== 'all'

  const header = (by: string, label: string, className?: string): React.ReactNode => {
    const direction = sorted?.by === by ? sorted.direction : null
    return (
      <th
        scope="col"
        className={className}
        aria-sort={direction ? (direction === 'asc' ? 'ascending' : 'descending') : undefined}
      >
        <button
          type="button"
          className="st-sort"
          onClick={() => setQuery({ sort: nextSort(sorted, by, collection.fields[by]) })}
        >
          {label}
          <Icon name={direction === 'desc' ? 'arrow-down' : 'arrow-up'} size={12} />
        </button>
      </th>
    )
  }

  return (
    <div className="st-page st-wide">
      <div className="st-head">
        <div>
          <h1 tabIndex={-1}>{collection.label}</h1>
        </div>
        {collection.items.length === 0 ? null : (
          <Button icon="plus" onClick={create}>
            New entry
          </Button>
        )}
      </div>

      {collection.items.length === 0 ? (
        <EmptyState
          icon="collection"
          title="Nothing here yet"
          action={{ label: 'New entry', icon: 'plus', onSelect: create }}
        >
          What you add appears here, and on the site once you publish.
        </EmptyState>
      ) : (
        <>
          <div className="st-tools">
            {selected.length > 0 ? (
              <div className="st-bulk" role="group" aria-label="Actions for the selected entries">
                <strong role="status">{entries(selected.length)} selected</strong>
                <Button size="sm" icon="eye" onClick={() => setHidden(selected, false)}>
                  Show
                </Button>
                <Button size="sm" icon="eye-off" onClick={() => setHidden(selected, true)}>
                  Hide
                </Button>
                <Button size="sm" icon="trash" onClick={() => remove(selected)}>
                  Delete
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setChosen(new Set())}>
                  Clear selection
                </Button>
              </div>
            ) : (
              <>
                <SearchInput
                  label={`Search in ${collection.label}`}
                  placeholder="Search"
                  value={query.search}
                  onChange={(value) => setQuery({ search: value })}
                />
                <FilterBar
                  label="Show entries"
                  value={query.status}
                  onChange={(status) => setQuery({ status })}
                  options={[
                    { value: 'all', label: 'All', count: counts.all },
                    // With nothing hidden, "Live" is "All" under another name.
                    { value: 'live', label: 'Live', count: counts.hidden === 0 ? 0 : counts.live },
                    { value: 'hidden', label: 'Hidden', count: counts.hidden },
                    { value: 'changed', label: 'Changed', count: counts.changed },
                    { value: 'untranslated', label: 'Not translated', count: counts.untranslated },
                  ]}
                />
                <span className="st-order">
                  <Menu
                    label="Order on the site"
                    variant="secondary"
                    size="sm"
                    text={collection.manualOrder ? 'Arranged by hand' : 'Sorted automatically'}
                    items={[
                      {
                        label: `Automatic: ${automatic}`,
                        icon: collection.manualOrder ? undefined : 'check',
                        onSelect: () => setOrder(false),
                      },
                      {
                        label: 'Arrange by hand',
                        icon: collection.manualOrder ? 'check' : undefined,
                        onSelect: () => setOrder(true),
                      },
                    ]}
                  />
                </span>
              </>
            )}
          </div>

          {sorted ? (
            <p className="st-hint">
              Sorted by {sortLabel} for you only. The order on the site stays as it is.{' '}
              <button type="button" className="st-textlink" onClick={() => setQuery({ sort: null })}>
                Show the order on the site
              </button>
            </p>
          ) : collection.manualOrder && filtered ? (
            <p className="st-hint">
              To move entries, show all of them first.{' '}
              <button type="button" className="st-textlink" onClick={() => setQuery({ search: '', status: 'all' })}>
                Show all
              </button>
            </p>
          ) : null}

          {rows.length === 0 ? (
            <EmptyState
              icon="search"
              title="No entries match"
              action={{ label: 'Show all entries', onSelect: () => setQuery(PLAIN_QUERY) }}
            />
          ) : (
            <table className="ci-table st-table" data-arranging={arranging ? '' : undefined}>
              <caption className="ci-sr">
                {collection.label}, {entries(rows.length)}
              </caption>
              <thead>
                <tr>
                  <th scope="col" className="st-check">
                    <label>
                      <input
                        type="checkbox"
                        className="ci-check"
                        aria-label="Select all"
                        checked={selected.length > 0 && selected.length === rows.filter((row) => !row.deleted).length}
                        ref={(input) => {
                          if (input) {
                            input.indeterminate =
                              selected.length > 0 && selected.length < rows.filter((row) => !row.deleted).length
                          }
                        }}
                        onChange={(event) =>
                          setChosen(event.target.checked ? new Set(rows.map((row) => row.slug)) : new Set())
                        }
                      />
                    </label>
                  </th>
                  {header('', labelFor(collection.slugFrom, collection.fields[collection.slugFrom]), 'st-title')}
                  {header('_status', 'Status', 'st-status')}
                  {columns.details.map((column, index) => (
                    <Fragment key={column.field}>
                      {header(column.field, column.label, `st-detail st-detail-${index}`)}
                    </Fragment>
                  ))}
                  <th scope="col" className="st-actions">
                    <span className="ci-sr">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody ref={body}>
                {drawn.map((row, index) => (
                  <TableRow
                    key={row.slug}
                    row={row}
                    index={index}
                    last={rows.length - 1}
                    collection={name}
                    fields={collection.fields}
                    columns={columns}
                    arranging={arranging}
                    chosen={chosen.has(row.slug)}
                    context={session.fieldContext(itemScope(collection, row.slug), locale)}
                    shift={shiftOf(drag, index)}
                    dragState={dragStateOf(drag, index)}
                    onChoose={choose}
                    onDragStart={start}
                    actions={actions}
                    href={href}
                    navigate={navigate}
                  />
                ))}
              </tbody>
            </table>
          )}
          {drawn.length < rows.length ? (
            <div ref={more} className="st-more-rows">
              <Button onClick={() => setLimit(limit + BATCH)}>Show more</Button>
            </div>
          ) : null}
        </>
      )}
    </div>
  )
}

const dragStateOf = (drag: RowDrag | null, index: number): 'self' | 'aside' | undefined =>
  drag ? (drag.from === index ? 'self' : 'aside') : undefined

interface RowActions {
  show: (row: Row) => void
  hide: (row: Row) => void
  remove: (row: Row) => void
  restore: (row: Row) => void
  discard: (row: Row) => void
  duplicate: (row: Row) => void
  move: (from: number, to: number, part?: string) => void
}

interface TableRowProps {
  row: Row
  index: number
  last: number
  collection: string
  fields: CollectionView['fields']
  columns: Columns
  arranging: boolean
  chosen: boolean
  context: FieldContext
  shift: number
  dragState: 'self' | 'aside' | undefined
  onChoose: (slug: string, on: boolean, range: boolean) => void
  onDragStart: (event: React.PointerEvent, from: number) => void
  actions: React.RefObject<RowActions>
  href: Studio['href']
  navigate: Studio['navigate']
}

const TableRow = memo(function TableRow(props: TableRowProps): React.ReactNode {
  const { row, index, last, columns, arranging, actions } = props
  const { href, navigate } = props
  const to = { view: 'item', collection: props.collection, slug: row.slug, field: null } as const
  const image = columns.image === null ? undefined : row.values[columns.image]
  const act = (): RowActions => actions.current

  const menu: MenuItem[] = [
    ...(row.href && row.published ? [{ label: 'View on page', icon: 'external' as const, href: row.href }] : []),
    { label: 'Duplicate', icon: 'copy', onSelect: () => act().duplicate(row) },
    row.status === 'live'
      ? { label: 'Hide', icon: 'eye-off', onSelect: () => act().hide(row) }
      : { label: 'Show', icon: 'eye', onSelect: () => act().show(row) },
    ...(row.published && isPending(row)
      ? [{ label: 'Discard changes', icon: 'undo' as const, onSelect: () => act().discard(row) }]
      : []),
    ...(arranging
      ? [
          { label: 'Move to the top', icon: 'arrow-up' as const, separated: true, disabled: index === 0, onSelect: () => act().move(index, 0, 'menu') },
          { label: 'Move to the end', icon: 'arrow-down' as const, disabled: index === last, onSelect: () => act().move(index, last, 'menu') },
        ]
      : []),
    { label: 'Delete', icon: 'trash', danger: true, separated: true, onSelect: () => act().remove(row) },
  ]

  return (
    <tr
      data-slug={row.slug}
      data-deleted={row.deleted ? '' : undefined}
      data-chosen={props.chosen && !row.deleted ? '' : undefined}
      data-drag={props.dragState}
      style={props.shift === 0 ? undefined : { transform: `translateY(${props.shift}px)` }}
      onClick={(event) => {
        // The whole row is the target; the title is the link that keyboards,
        // screen readers and a new tab need.
        if (row.deleted || (event.target as Element).closest('a, button, input, label')) return
        if (event.metaKey || event.ctrlKey) window.open(href(to), '_blank')
        else navigate(to)
      }}
    >
      <td className="st-check">
        <label>
          <input
            type="checkbox"
            className="ci-check"
            aria-label={`Select ${row.title}`}
            checked={props.chosen && !row.deleted}
            disabled={row.deleted}
            onChange={(event) =>
              props.onChoose(row.slug, event.target.checked, (event.nativeEvent as MouseEvent).shiftKey === true)
            }
          />
        </label>
      </td>
      <td className="st-title">
        <div>
          {arranging ? (
            <button
              type="button"
              className="ci-grip"
              data-part="grip"
              aria-label={`Move ${row.title}. Position ${index + 1} of ${last + 1}. Use the arrow keys.`}
              onPointerDown={(event) => props.onDragStart(event, index)}
              onKeyDown={(event) => {
                const step = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0
                if (step === 0) return
                event.preventDefault()
                act().move(index, index + step)
              }}
            >
              <Icon name="grip" />
            </button>
          ) : null}
          {columns.image === null ? null : (
            <Thumb src={isImageNode(image) ? props.context.imageUrl(image.src) : null} />
          )}
          <span className="st-name">
            {row.deleted ? <s>{row.title}</s> : <a href={href(to)}>{row.title}</a>}
            <span className="st-under">
              {columns.details
                .map((column) => cellText(row.values[column.field], column.schema))
                .filter(Boolean)
                .join(' · ')}
            </span>
          </span>
          {row.deleted ? (
            <Tag tone="danger">Will be deleted</Tag>
          ) : row.published === null ? (
            <Tag tone="info">New</Tag>
          ) : isPending(row) ? (
            <Tag tone="info">Changed</Tag>
          ) : null}
        </div>
      </td>
      <td className="st-status">
        {row.deleted ? null : (
          <>
            <Tag tone={row.status === 'live' ? 'success' : 'neutral'}>{row.status === 'live' ? 'Live' : 'Hidden'}</Tag>
            {row.translated ? null : <Tag tone="warning">Not translated</Tag>}
          </>
        )}
      </td>
      {columns.details.map((column, at) => (
        <td
          key={column.field}
          className={`st-detail st-detail-${at}`}
          data-number={column.schema.type === 'number' ? '' : undefined}
        >
          <span>{cellText(row.values[column.field], column.schema)}</span>
        </td>
      ))}
      <td className="st-actions">
        {row.deleted ? (
          <Button size="sm" onClick={() => act().restore(row)} aria-label={`Keep ${row.title}`}>
            Keep
          </Button>
        ) : (
          <Menu label={copy.list.more(row.title)} items={menu} />
        )}
      </td>
    </tr>
  )
})

function Thumb({ src }: { src: string | null }): React.ReactNode {
  const [broken, setBroken] = useState<string | null>(null)
  return (
    <span className="st-thumb">
      {src && broken !== src ? (
        <img src={src} alt="" loading="lazy" decoding="async" onError={() => setBroken(src)} />
      ) : (
        <Icon name="image" size={15} />
      )}
    </span>
  )
}
