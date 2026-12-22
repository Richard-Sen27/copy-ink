import { useEffect, useRef, useState } from 'react'
import { labelFor } from '../../core/fields.js'
import { itemHref } from '../../core/links.js'
import {
  Button,
  copy,
  Drawer,
  EmptyState,
  InlineError,
  Menu,
  SearchInput,
  Skeleton,
  Tag,
  useToast,
  type MenuItem,
} from '../../ui/index.js'
import { studioHref, type Place } from '../place.js'
import { ItemEditor, useEditorSession, useStudioIndex, type SessionItem, type Undo } from '../session/index.js'
import type { StudioCollection } from '../types.js'
import { words } from './words.js'

const text = words.panel

/** An item's form: which one, or a new one. */
export interface ItemTarget {
  readonly collection: string
  readonly slug: string | null
}

export interface ContentPanelProps {
  place: Place
  /** Set to start with an item's form instead of the overview. */
  initial: ItemTarget | null
  onClose: () => void
  onNavigate: (href: string) => void
}

/** Everything there is, to go to it or to change it without going there. */
export function ContentPanel(props: ContentPanelProps): React.ReactNode {
  const { place } = props
  const session = useEditorSession()
  const [target, setTarget] = useState<ItemTarget | null>(props.initial)
  const cameFrom = useRef<HTMLElement | null>(null)
  const panel = useRef<HTMLDivElement | null>(null)

  const { index, problem, retry } = useStudioIndex(place.locale)
  const [query, setQuery] = useState('')

  // Opening and leaving a form replaces the focused control, and a keyboard
  // user would otherwise be sent back to the start.
  const open = (next: ItemTarget): void => {
    cameFrom.current = panel.current
    setTarget(next)
  }
  const back = (): void => {
    if (props.initial) props.onClose()
    else setTarget(null)
  }
  useEffect(() => {
    if (cameFrom.current) panel.current?.querySelector<HTMLElement>('button, a, input, textarea')?.focus()
  }, [target])

  const item = target?.slug ? session.items(target.collection, place.locale).find((entry) => entry.slug === target.slug) : null
  const collection = target ? session.collection(target.collection, place.locale) : null
  const title = !target
    ? text.title
    : target.slug === null
      ? text.addTo(collection?.label ?? '')
      : text.editTitle(item?.title ?? labelFor(target.slug))

  const wanted = query.trim().toLowerCase()
  const matches = (value: string): boolean => value.toLowerCase().includes(wanted)
  const pages = (index?.pages ?? []).filter((page) => matches(page.label) || matches(page.scope))
  const collections = (index?.collections ?? []).map((entry) => ({
    collection: entry,
    items: session.items(entry.name, place.locale).filter((row) => matches(row.title) || matches(row.slug)),
  }))
  const nothing = wanted !== '' && pages.length === 0 && collections.every((entry) => entry.items.length === 0)

  return (
    <Drawer open side="left" size={target ? 'md' : 'sm'} title={title} onClose={props.onClose}>
      <div ref={panel}>
        {target ? (
          <>
            {props.initial ? null : (
              <Button className="ci-panel-back" variant="ghost" size="sm" icon="arrow-left" onClick={back}>
                {text.back}
              </Button>
            )}
            <ItemEditor
              collection={target.collection}
              locale={place.locale}
              slug={target.slug}
              onDone={back}
            />
          </>
        ) : (
          <div className="ci-panel">
            <div className="ci-panel-search">
              <SearchInput label={text.search} value={query} onChange={setQuery} />
            </div>

            {problem && !index ? (
              <InlineError
                problem={problem}
                onAction={problem.action === 'sign-in' ? () => location.assign(session.signInHref()) : retry}
              />
            ) : !index ? (
              <Skeleton lines={8} />
            ) : nothing ? (
              <EmptyState icon="search" title={text.nothing}>
                {text.nothingFor(query.trim())}
              </EmptyState>
            ) : (
              <>
                {pages.length > 0 ? (
                  <section>
                    <header>
                      <h3>{text.pages}</h3>
                    </header>
                    <ul className="ci-panel-list">
                      {pages.map((page) => {
                        const here = page.scope === place.scope && !place.item
                        return (
                          <li key={page.scope}>
                            <Go
                              href={page.href ?? studioHref(session.boot, { scope: page.scope, locale: place.locale })}
                              // The studio is a page of its own, with its own copy of everything.
                              onNavigate={page.href ? props.onNavigate : undefined}
                              here={here}
                            >
                              <span>{page.label}</span>
                              {here ? <Tag>{text.here}</Tag> : null}
                            </Go>
                          </li>
                        )
                      })}
                    </ul>
                  </section>
                ) : null}

                {collections.map(({ collection: entry, items }) =>
                  wanted !== '' && items.length === 0 ? null : (
                    <Collection
                      key={entry.name}
                      collection={entry}
                      items={items}
                      filtered={wanted !== ''}
                      place={place}
                      onNavigate={props.onNavigate}
                      onEdit={(slug) => open({ collection: entry.name, slug })}
                    />
                  ),
                )}
              </>
            )}
          </div>
        )}
      </div>
    </Drawer>
  )
}

function Go(props: {
  href: string
  here?: boolean
  gone?: boolean
  onNavigate: ((href: string) => void) | undefined
  children: React.ReactNode
}): React.ReactNode {
  return (
    <a
      className="ci-panel-row"
      href={props.href}
      aria-current={props.here ? 'page' : undefined}
      data-gone={props.gone ? '' : undefined}
      onClick={(event) => {
        if (!props.onNavigate || event.metaKey || event.ctrlKey || event.shiftKey) return
        event.preventDefault()
        props.onNavigate(props.href)
      }}
    >
      {props.children}
    </a>
  )
}

interface CollectionProps {
  collection: StudioCollection
  items: readonly SessionItem[]
  filtered: boolean
  place: Place
  onNavigate: (href: string) => void
  onEdit: (slug: string | null) => void
}

function Collection(props: CollectionProps): React.ReactNode {
  const { collection, items, place } = props
  const { locale } = place
  const session = useEditorSession()
  const toast = useToast()

  const pending = session.changes.find(
    (change) => change.kind === 'item-reorder' && change.collection === collection.name && change.locale === locale,
  )
  const byHand = pending?.kind === 'item-reorder' ? pending.order.length > 0 : collection.manualOrder
  const order = items.filter((item) => !item.state.deleted).map((item) => item.slug)

  const say = (message: string, undo: Undo): void =>
    void toast.show({ message, action: { label: copy.undo, onSelect: undo } })

  const move = (item: SessionItem, by: number): void => {
    const next = [...order]
    const from = next.indexOf(item.slug)
    next.splice(from, 1)
    next.splice(from + by, 0, item.slug)
    session.reorder(collection.name, locale, next)
    toast.announce(copy.list.moved(item.title, from + by + 1, next.length))
  }

  const sorting = (): string => {
    const { orderBy } = collection
    if (!orderBy) return text.sortedPlain
    const schema = collection.fields[orderBy.field]
    return text.sortedBy(labelFor(orderBy.field, schema), orderBy.direction === 'desc', schema?.type === 'date')
  }

  const actionsFor = (item: SessionItem): MenuItem[] => {
    const at = order.indexOf(item.slug)
    return [
      { label: text.editDetails, icon: 'edit', onSelect: () => props.onEdit(item.slug) },
      ...(item.href ? [{ label: text.open, icon: 'external' as const, onSelect: () => props.onNavigate(item.href!) }] : []),
      {
        label: item.state.hidden ? text.show : text.hide,
        icon: item.state.hidden ? 'eye' : 'eye-off',
        onSelect: () => {
          const { hidden } = item.state
          const undo = session.setHidden(collection.name, locale, item.slug, !hidden)
          say(hidden ? text.shownToast(item.title) : text.hiddenToast(item.title), undo)
        },
      },
      ...(byHand && !props.filtered
        ? [
            { label: text.moveUp, icon: 'arrow-up' as const, disabled: at <= 0, separated: true, onSelect: () => move(item, -1) },
            { label: text.moveDown, icon: 'arrow-down' as const, disabled: at === order.length - 1, onSelect: () => move(item, 1) },
          ]
        : []),
      {
        label: text.delete,
        icon: 'trash',
        danger: true,
        separated: true,
        onSelect: () => {
          const undo = session.deleteItem(collection.name, locale, item.slug)
          say(item.state.created ? text.removedToast(item.title) : text.deletedToast(item.title), undo)
        },
      },
    ]
  }

  return (
    <section>
      <header>
        <h3>{collection.label}</h3>
        <Button size="sm" icon="plus" aria-label={text.addTo(collection.label)} onClick={() => props.onEdit(null)}>
          {text.add}
        </Button>
      </header>

      {items.length > 1 && !props.filtered ? (
        <div className="ci-panel-order">
          <span>{byHand ? text.ownOrder : sorting()}</span>
          <Button
            size="sm"
            variant="ghost"
            onClick={() => session.reorder(collection.name, locale, byHand ? [] : order)}
          >
            {byHand ? text.automatic : text.arrange}
          </Button>
        </div>
      ) : null}

      {items.length === 0 ? <p className="ci-quiet">{text.emptyCollection}</p> : null}
      <ul className="ci-panel-list">
        {items.map((item) => {
          const here = place.item?.collection === collection.name && place.item.slug === item.slug
          const { created, deleted, hidden, edits, movedTo } = item.state
          const inside = (
            <>
              <span>{item.title}</span>
              {here ? <Tag>{text.here}</Tag> : null}
              {created ? <Tag tone="info">{text.isNew}</Tag> : null}
              {hidden && !deleted ? <Tag>{text.hidden}</Tag> : null}
              {deleted ? <Tag tone="danger">{text.deleted}</Tag> : null}
              {!created && !deleted && (edits > 0 || movedTo) ? <Tag tone="warning">{text.changed}</Tag> : null}
            </>
          )

          return (
            <li key={item.slug}>
              {deleted ? (
                <div className="ci-panel-row" data-gone="">
                  {inside}
                </div>
              ) : item.href ? (
                <Go
                  // The site knows it by its published address until then.
                  href={collection.route ? (itemHref(collection.route, item.slug, locale, session.boot.defaultLocale) ?? item.href) : item.href}
                  here={here}
                  onNavigate={props.onNavigate}
                >
                  {inside}
                </Go>
              ) : (
                <button type="button" className="ci-panel-row" onClick={() => props.onEdit(item.slug)}>
                  {inside}
                </button>
              )}
              {deleted ? (
                <Button
                  size="sm"
                  variant="ghost"
                  icon="undo"
                  aria-label={`${text.restore}: ${item.title}`}
                  onClick={() => {
                    const change = session.changes.find(
                      (entry) =>
                        entry.kind === 'item-delete' &&
                        entry.collection === collection.name &&
                        entry.locale === locale &&
                        entry.slug === item.slug,
                    )
                    if (change) session.revert(change)
                  }}
                >
                  {text.restore}
                </Button>
              ) : (
                <Menu label={text.actions(item.title)} size="sm" items={actionsFor(item)} />
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
