import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ReviewDialog, useEditorSession, type EditorSession } from '../editor/session/index.js'
import type { Change, EditorBootConfig, StudioIndex } from '../editor/types.js'
import {
  Button,
  Drawer,
  EmptyState,
  Icon,
  IconButton,
  InlineError,
  Skeleton,
  copy,
  deepActiveElement,
  describeProblem,
  useToast,
  type ToastOptions,
} from '../ui/index.js'
import { CollectionPage } from './CollectionPage.js'
import { StudioProvider, type NavigateOptions, type Studio } from './context.js'
import { ItemPage } from './ItemPage.js'
import { createOverlay } from './model.js'
import { Overview } from './Overview.js'
import { PagePage } from './PagePage.js'
import { rememberRecent } from './recent.js'
import { formatLocation, OVERVIEW, type Route } from './route.js'
import { Sidebar } from './Sidebar.js'
import { plural } from './text.js'
import type { TableQuery } from './table.js'
import { useLocation } from './useLocation.js'

/** Content someone else published while this tab was in the background. */
const STALE_MS = 2 * 60 * 1000

export interface AppProps {
  session: EditorSession
  boot: EditorBootConfig
  returnTo: string
}

export function App({ session: methods, boot, returnTo }: AppProps): React.ReactNode {
  const session = useEditorSession()
  const [location, go] = useLocation()
  const { route } = location
  const locale = location.locale && boot.locales.includes(location.locale) ? location.locale : boot.defaultLocale
  const { loadIndex, signInHref } = session

  const index = session.indexes[locale] ?? null
  const problem = session.indexProblems[locale] ?? null
  const [reloading, setReloading] = useState(false)

  const reload = useCallback(async () => {
    setReloading(true)
    await loadIndex(locale, { fresh: true })
    setReloading(false)
  }, [loadIndex, locale])

  useEffect(() => {
    let at = Date.now()
    void loadIndex(locale)

    const onReturn = (): void => {
      if (document.visibilityState !== 'visible' || Date.now() - at < STALE_MS) return
      at = Date.now()
      void loadIndex(locale, { fresh: true })
    }
    const onOnline = (): void => void loadIndex(locale, { fresh: true })
    document.addEventListener('visibilitychange', onReturn)
    window.addEventListener('online', onOnline)
    return () => {
      document.removeEventListener('visibilitychange', onReturn)
      window.removeEventListener('online', onOnline)
    }
  }, [loadIndex, locale])

  const [overlay] = useState(() => createOverlay({ defaultLocale: boot.defaultLocale }))
  const changes = useSettledChanges(session.changes, session.publishing, index)
  const view = useMemo(() => (index ? overlay(index, changes) : null), [overlay, index, changes])

  const [reviewing, setReviewing] = useState(false)
  /** The heading has gone out of view, so the bar says where this is. */
  const [scrolled, setScrolled] = useState(false)
  const [navOpen, setNavOpen] = useState(false)
  const [tables] = useState(() => new Map<string, TableQuery>())
  const [drawn] = useState(() => new Map<string, number>())

  const href = useCallback(
    (to: Route, language = locale) =>
      formatLocation({ route: to, locale: language === boot.defaultLocale ? null : language }),
    [locale, boot.defaultLocale],
  )
  const navigate = useCallback(
    (to: Route, options: NavigateOptions = {}) => {
      const language = options.locale ?? locale
      go({ route: to, locale: language === boot.defaultLocale ? null : language }, options)
    },
    [go, locale, boot.defaultLocale],
  )
  const toast = useToast()
  const notice = useRef<number | null>(null)
  const notify = useCallback(
    (message: ToastOptions) => {
      if (notice.current !== null) toast.dismiss(notice.current)
      notice.current = toast.show(message)
    },
    [toast],
  )
  const openReview = useCallback(() => {
    // The review has an undo for everything, and its buttons where messages go.
    toast.clear()
    setReviewing(true)
  }, [toast])

  const studio = useMemo<Studio | null>(
    () => (view ? { session: methods, boot, locale, view, route, href, navigate, openReview, notify, tables, drawn } : null),
    [methods, boot, locale, view, route, href, navigate, openReview, notify, tables, drawn],
  )

  // --- moving between places ---------------------------------------------------

  const scroller = useRef<HTMLDivElement | null>(null)
  const place = placeOf(route)
  const lastPlace = useRef(place)
  const positions = useRef(new Map<string, number>())

  // Before the effects of the page inside, which may have a field to focus.
  useLayoutEffect(() => {
    rememberRecent(boot.apiPath, route)
    if (lastPlace.current === place) return
    lastPlace.current = place
    setNavOpen(false)

    // Back to where the list was, as after following a link on any page.
    const top = route.view === 'collection' ? (positions.current.get(place) ?? 0) : 0
    if (!('field' in route && route.field)) scroller.current?.scrollTo({ top })
    // A new page in the browser starts reading at the top; so does this one.
    // Unless something in it has the focus already, such as the search.
    if (scroller.current?.contains(deepActiveElement())) return
    scroller.current?.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true })
  }, [place, route, boot.apiPath])

  const title = titleOf(route, studio)
  useEffect(() => {
    document.title = `${title} · Content studio`
  }, [title])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const find = event.key.toLowerCase() === 'k' && (event.metaKey || event.ctrlKey)
      // Within formatted text, the same keys make a link.
      const inText = event.composedPath().some((node) => node instanceof Element && node.classList.contains('ci-rich'))
      if (!find || inText || event.defaultPrevented) return
      event.preventDefault()
      if (route.view === 'overview') {
        scroller.current?.querySelector<HTMLInputElement>('[data-search-all] input')?.focus()
      } else navigate(OVERVIEW)
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => document.removeEventListener('keydown', onKeyDown, true)
  }, [navigate, route.view])

  const sidebar = studio ? (
    <StudioProvider value={studio}>
      <Sidebar returnTo={returnTo} onNavigate={() => setNavOpen(false)} />
    </StudioProvider>
  ) : (
    <div className="st-side-wait">{problem ? <a href={returnTo}>Back to the site</a> : <Skeleton lines={6} />}</div>
  )

  return (
    <div className="st-app">
      <a
        className="st-skip"
        href="#main"
        onClick={(event) => {
          // The hash is the address here, so the jump is made by hand.
          event.preventDefault()
          scroller.current?.focus()
        }}
      >
        Skip to content
      </a>

      <aside className="st-side">{sidebar}</aside>
      <Drawer open={navOpen} side="left" size="sm" title="Content studio" onClose={() => setNavOpen(false)}>
        {navOpen ? sidebar : null}
      </Drawer>

      <div className="st-main">
        <header className="st-top">
          <IconButton className="st-burger" icon="menu" label="Open navigation" onClick={() => setNavOpen(true)} />
          <span className="st-where" data-shown={scrolled ? '' : undefined} aria-hidden="true">
            {title}
          </span>
          <SaveStatus />
          <Button variant={session.count === 0 ? 'secondary' : 'primary'} aria-disabled={session.count === 0} onClick={openReview}>
            {session.publishing ? 'Publishing…' : 'Review and publish'}
            {session.count > 0 ? (
              <span className="st-count" aria-label={plural(session.count, 'change')}>
                {session.count}
              </span>
            ) : null}
          </Button>
        </header>

        <div
          className="st-scroll"
          ref={scroller}
          role="main"
          tabIndex={-1}
          onScroll={(event) => {
            const { scrollTop } = event.currentTarget
            positions.current.set(place, scrollTop)
            setScrolled(scrollTop > 72)
          }}
        >
          {session.signedOut && index ? (
            <div className="st-banner">
              <InlineError
                problem={describeProblem({ status: 401 })}
                onAction={() => window.location.assign(signInHref())}
              />
            </div>
          ) : problem && index ? (
            <div className="st-banner">
              <InlineError
                problem={{ ...problem, title: 'This may be out of date', message: 'The newest content could not be loaded. You can keep working.', actionLabel: 'Try again' }}
                onAction={() => void reload()}
              />
            </div>
          ) : null}

          {studio && session.ready ? (
            <StudioProvider value={studio}>
              <View key={`${locale}:${place}`} route={route} />
            </StudioProvider>
          ) : problem ? (
            <div className="st-page">
              <EmptyState
                icon={problem.action === 'sign-in' ? 'lock' : 'warning'}
                title={problem.action === 'sign-in' ? problem.title : 'The content could not be loaded'}
                action={
                  problem.actionLabel
                    ? {
                        label: reloading ? copy.loading : problem.actionLabel,
                        onSelect: () =>
                          problem.action === 'sign-in' ? window.location.assign(signInHref()) : void reload(),
                      }
                    : undefined
                }
              >
                {problem.message}
              </EmptyState>
            </div>
          ) : (
            <div className="st-page">
              <Skeleton lines={8} label="Loading your content…" />
            </div>
          )}
        </div>
      </div>

      <ReviewDialog openLabel="Open" open={reviewing} onClose={() => setReviewing(false)} onOpenChange={(change) => {
        setReviewing(false)
        openChange(change)
      }} />
    </div>
  )

  function openChange(change: Change): void {
    const language = { locale: change.locale }
    if (change.kind === 'field' || change.kind === 'image') {
      const item = session.addressOf(change.scope)
      navigate(
        item
          ? { view: 'item', ...item, field: change.field }
          : { view: 'page', scope: change.scope, field: change.field },
        language,
      )
    } else if (change.kind === 'item-reorder' || change.kind === 'item-delete') {
      navigate({ view: 'collection', collection: change.collection }, language)
    } else {
      navigate({ view: 'item', collection: change.collection, slug: change.slug, field: null }, language)
    }
  }
}

/** A field is a spot within a place, not a place. */
function placeOf(route: Route): string {
  switch (route.view) {
    case 'overview':
      return 'overview'
    case 'page':
      return `page:${route.scope}`
    case 'collection':
      return `collection:${route.collection}`
    case 'item':
      return `item:${route.collection}:${route.slug ?? '~new'}`
  }
}

/**
 * Publishing empties the list of changes a moment before the new content has
 * arrived. Until it does, what was sent is still the best answer; without it
 * every field would flash back to its old text.
 */
function useSettledChanges(
  changes: readonly Change[],
  publishing: boolean,
  index: StudioIndex | null,
): readonly Change[] {
  const sent = useRef<{ changes: readonly Change[]; index: StudioIndex | null } | null>(null)
  if (publishing && changes.length > 0) sent.current = { changes, index }
  else if (sent.current && (sent.current.index !== index || changes.length > 0)) sent.current = null
  return sent.current?.changes ?? changes
}

function titleOf(route: Route, studio: Studio | null): string {
  if (!studio || route.view === 'overview') return 'Overview'
  if (route.view === 'page') {
    return studio.view.pages.find((page) => page.scope === route.scope)?.label ?? 'Not found'
  }
  const collection = studio.view.collections.find((entry) => entry.name === route.collection)
  if (!collection) return 'Not found'
  if (route.view === 'collection') return collection.label
  if (route.slug === null) return `New entry in ${collection.label}`
  return collection.items.find((item) => item.slug === route.slug)?.title ?? 'Not found'
}

function View({ route }: { route: Route }): React.ReactNode {
  switch (route.view) {
    case 'overview':
      return <Overview query={route.query} />
    case 'page':
      return <PagePage scope={route.scope} field={route.field} />
    case 'collection':
      return <CollectionPage name={route.collection} />
    case 'item':
      return <ItemPage collection={route.collection} slug={route.slug} field={route.field} />
  }
}

function SaveStatus(): React.ReactNode {
  const { saveStatus, count, ready } = useEditorSession()
  if (!ready || (count === 0 && saveStatus !== 'unsaved')) return <span className="st-saved" />

  return (
    <span className="st-saved" data-status={saveStatus} role={saveStatus === 'unsaved' ? 'alert' : undefined}>
      <Icon name={saveStatus === 'unsaved' ? 'warning' : saveStatus === 'saving' ? 'clock' : 'check'} size={14} />
      <span>{copy[saveStatus]}</span>
    </span>
  )
}
