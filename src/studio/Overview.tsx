import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { useEditorSession } from '../editor/session/index.js'
import { Button, EmptyState, Icon, SearchInput, Tag, type IconName } from '../ui/index.js'
import { useStudio } from './context.js'
import { readRecent } from './recent.js'
import { buildSearchEntries, highlight, search, type SearchGroup } from './search.js'
import { isPending, type CollectionView, type PageView, type Row } from './model.js'
import type { Route } from './route.js'
import { PLAIN_QUERY } from './table.js'
import { languageName, plural } from './text.js'

const PAGE_SIZE = 20

export function Overview({ query: initial }: { query: string }): React.ReactNode {
  const { navigate } = useStudio()
  const [query, setQuery] = useState(initial)
  const inAddress = useRef(initial)

  // Going back, or to the overview itself, changes the address and with it the search.
  useEffect(() => {
    if (initial === inAddress.current) return
    inAddress.current = initial
    setQuery(initial)
  }, [initial])

  // In the address, so that coming back from a result finds the results.
  useEffect(() => {
    if (query === inAddress.current) return
    const timer = setTimeout(() => {
      inAddress.current = query
      navigate({ view: 'overview', query }, { replace: true })
    }, 250)
    return () => clearTimeout(timer)
  }, [query, navigate])

  // A finger did not ask for the keyboard to cover half of the screen.
  const [autoFocus] = useState(() => window.matchMedia?.('(pointer: fine)').matches ?? false)

  return (
    <div className="st-page">
      <h1 tabIndex={-1} className="ci-sr">
        Overview
      </h1>
      <div className="st-find" data-search-all="">
        <SearchInput
          label="Search all texts"
          placeholder="Search every text on the site"
          value={query}
          onChange={setQuery}
          autoFocus={autoFocus}
        />
      </div>
      {query.trim() === '' ? <Start /> : <Results query={query} />}
    </div>
  )
}

function Results({ query }: { query: string }): React.ReactNode {
  const { view } = useStudio()
  const [limit, setLimit] = useState(PAGE_SIZE)
  const list = useRef<HTMLOListElement | null>(null)
  const entries = useMemo(() => buildSearchEntries(view), [view])
  const deferred = useDeferredValue(query)
  const result = useMemo(() => search(entries, deferred, { limit }), [entries, deferred, limit])

  useEffect(() => setLimit(PAGE_SIZE), [deferred])

  if (result.total === 0) {
    return (
      <EmptyState icon="search" title={`Nothing found for “${deferred.trim()}”`}>
        Try fewer words, or a part of a word.
      </EmptyState>
    )
  }

  return (
    <section aria-label="Search results">
      <p className="st-found" role="status">
        Found in {plural(result.total, 'place')}
      </p>
      <ol className="st-results" ref={list}>
        {result.groups.map((group) => (
          <Result key={group.placeId} group={group} query={deferred} />
        ))}
      </ol>
      {result.total > result.groups.length ? (
        <Button onClick={() => setLimit(limit + PAGE_SIZE)}>
          Show {Math.min(PAGE_SIZE, result.total - result.groups.length)} more
        </Button>
      ) : null}
    </section>
  )
}

function Result({ group, query }: { group: SearchGroup; query: string }): React.ReactNode {
  const { href } = useStudio()

  return (
    <li>
      <a className="st-result-place" href={href(group.route)}>
        <strong>
          <Marked text={group.place} query={query} />
        </strong>{' '}
        <span>{group.kind}</span>
        {group.hidden ? <Tag>Hidden</Tag> : null}
      </a>
      {group.hits.map((hit) => (
        <a key={hit.label! + ('field' in hit.route ? hit.route.field : '')} className="st-result-field" href={href(hit.route)}>
          <span className="st-result-label">
            <Marked text={hit.label!} query={query} />
          </span>{' '}
          <span className="st-result-text">
            {hit.text === '' ? <em>Empty</em> : <Marked text={hit.text} query={query} length={150} />}
          </span>
        </a>
      ))}
    </li>
  )
}

function Marked({ text, query, length }: { text: string; query: string; length?: number }): React.ReactNode {
  return highlight(text, query, length).map((part, index) =>
    part.match ? <mark key={index}>{part.text}</mark> : part.text,
  )
}

interface Shortcut {
  readonly key: string
  readonly to: Route
  readonly icon: IconName
  readonly label: string
  readonly detail: string
}

function Start(): React.ReactNode {
  const { boot, view } = useStudio()
  const [recent] = useState(() => readRecent(boot.apiPath))

  const shortcuts = recent.flatMap((route): Shortcut[] => {
    if (route.view === 'page') {
      const page = view.pages.find((entry) => entry.scope === route.scope)
      return page
        ? [{ key: `page:${page.scope}`, to: route, icon: page.href === null ? 'globe' : 'page', label: page.label, detail: 'Page' }]
        : []
    }
    const collection = view.collections.find((entry) => entry.name === route.collection)
    const row = collection?.items.find((entry) => entry.slug === route.slug)
    return collection && row
      ? [{ key: `item:${collection.name}:${row.slug}`, to: route, icon: 'collection', label: row.title, detail: collection.label }]
      : []
  })

  return (
    <>
      <Unpublished />

      {shortcuts.length > 0 ? (
        <section className="st-block">
          <h2>Opened recently</h2>
          <ul className="st-lines">
            {shortcuts.map(({ key, ...shortcut }) => (
              <Line key={key} {...shortcut} />
            ))}
          </ul>
        </section>
      ) : null}

      {view.collections.length > 0 ? (
        <section className="st-block">
          <h2>Collections</h2>
          <ul className="st-lines">
            {view.collections.map((collection) => (
              <CollectionLine key={collection.name} collection={collection} />
            ))}
          </ul>
        </section>
      ) : null}

      <Untranslated />

      {shortcuts.length === 0 && view.pages.length > 0 ? (
        <section className="st-block">
          <h2>Pages</h2>
          <ul className="st-lines">
            {view.pages
              .filter((page) => !page.scope.includes('/'))
              .slice(0, 8)
              .map((page) => (
                <Line
                  key={page.scope}
                  to={{ view: 'page', scope: page.scope, field: null }}
                  icon={page.href === null ? 'globe' : 'page'}
                  label={page.label}
                  detail={plural(page.fields.length, 'field')}
                />
              ))}
          </ul>
        </section>
      ) : null}
    </>
  )
}

interface LineProps {
  to: Route
  icon: IconName
  label: string
  detail: React.ReactNode
  onFollow?: () => void
  children?: React.ReactNode
}

function Line({ to, icon, label, detail, onFollow, children }: LineProps): React.ReactNode {
  const { href } = useStudio()
  return (
    <li className="st-line">
      <a href={href(to)} onClick={onFollow}>
        <Icon name={icon} />
        <span className="st-line-label">{label}</span>
        <span className="st-line-detail">{detail}</span>
      </a>
      {children}
    </li>
  )
}

function CollectionLine({ collection }: { collection: CollectionView }): React.ReactNode {
  const { navigate } = useStudio()
  const items = collection.items.filter((item) => !item.deleted)
  const hidden = items.filter((item) => item.status === 'hidden').length

  return (
    <Line
      to={{ view: 'collection', collection: collection.name }}
      icon="collection"
      label={collection.label}
      detail={
        <>
          {items.length === 0 ? 'Empty' : plural(items.length, 'entry', 'entries')}
          {hidden > 0 ? <span className="st-extra">, {hidden} hidden</span> : null}
        </>
      }
    >
      <Button
        size="sm"
        icon="plus"
        aria-label={`Add a new entry to ${collection.label}`}
        onClick={() => navigate({ view: 'item', collection: collection.name, slug: null, field: null })}
      >
        New
      </Button>
    </Line>
  )
}

function whatChanged(row: Row): string {
  if (row.published === null) return 'New'
  if (row.deleted) return 'Will be deleted'
  const parts = [
    row.changedFields.length > 0 ? plural(row.changedFields.length, 'field') + ' changed' : '',
    row.statusChanged ? (row.status === 'hidden' ? 'will be hidden' : 'will be shown') : '',
    row.nextSlug ? 'new web address' : '',
  ].filter(Boolean)
  const text = parts.join(', ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

const SHOWN_CHANGES = 6

function Unpublished(): React.ReactNode {
  const { boot, view, locale, route, navigate } = useStudio()
  const session = useEditorSession()
  if (session.count === 0) return null

  const pages = view.pages.filter((page: PageView) => page.changes > 0)
  const lines = [
    ...pages.map((page) => ({
      key: `page:${page.scope}`,
      to: { view: 'page', scope: page.scope, field: null } as Route,
      icon: (page.href === null ? 'globe' : 'page') as IconName,
      label: page.label,
      detail: `${plural(page.changes, 'field')} changed`,
    })),
    ...view.collections.flatMap((collection) => [
      ...(collection.orderChanged
        ? [
            {
              key: `order:${collection.name}`,
              to: { view: 'collection', collection: collection.name } as Route,
              icon: 'collection' as IconName,
              label: collection.label,
              detail: 'New order',
            },
          ]
        : []),
      ...collection.items.filter(isPending).map((row) => ({
        key: `item:${collection.name}:${row.slug}`,
        to: (row.deleted
          ? { view: 'collection', collection: collection.name }
          : { view: 'item', collection: collection.name, slug: row.slug, field: null }) as Route,
        icon: 'collection' as IconName,
        label: row.title,
        detail: whatChanged(row),
      })),
    ]),
  ]

  const elsewhere = boot.locales
    .filter((other) => other !== locale)
    .map((other) => ({ other, count: session.changes.filter((change) => change.locale === other).length }))
    .filter((entry) => entry.count > 0)

  return (
    <section className="st-block">
      <h2>Not published yet</h2>
      <ul className="st-lines">
        {lines.slice(0, SHOWN_CHANGES).map(({ key, ...line }) => (
          <Line key={key} {...line} />
        ))}
      </ul>
      {lines.length > SHOWN_CHANGES ? <p className="st-more">and {lines.length - SHOWN_CHANGES} more</p> : null}
      {elsewhere.map(({ other, count }) => (
        <p key={other} className="st-more">
          {plural(count, 'change')} in {languageName(other)}.{' '}
          <button type="button" className="st-textlink" onClick={() => navigate(route, { locale: other })}>
            Show {languageName(other)}
          </button>
        </p>
      ))}
    </section>
  )
}

/** Only for a translation, and only for what is left to do. */
function Untranslated(): React.ReactNode {
  const { boot, view, locale, tables } = useStudio()
  if (locale === boot.defaultLocale) return null

  const pages = view.pages
    .map((page) => ({ page, left: page.fields.filter((field) => field.inherited && !field.locked).length }))
    .filter((entry) => entry.left > 0)
  const collections = view.collections
    .map((collection) => ({ collection, left: collection.items.filter((item) => !item.translated).length }))
    .filter((entry) => entry.left > 0)
  if (pages.length + collections.length === 0) return null

  return (
    <section className="st-block">
      <h2>Not in {languageName(locale)} yet</h2>
      <ul className="st-lines">
        {pages.map(({ page, left }) => (
          <Line
            key={page.scope}
            to={{ view: 'page', scope: page.scope, field: null }}
            icon={page.href === null ? 'globe' : 'page'}
            label={page.label}
            detail={plural(left, 'field')}
          />
        ))}
        {collections.map(({ collection, left }) => (
          <Line
            key={collection.name}
            to={{ view: 'collection', collection: collection.name }}
            icon="collection"
            label={collection.label}
            detail={plural(left, 'entry', 'entries')}
            onFollow={() => tables.set(collection.name, { ...PLAIN_QUERY, status: 'untranslated' })}
          />
        ))}
      </ul>
    </section>
  )
}
