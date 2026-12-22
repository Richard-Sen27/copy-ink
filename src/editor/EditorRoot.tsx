import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Button, Popover, useToast } from '../ui/index.js'
import { anchorId } from './anchors.js'
import { readMode, storeMode, type EditorMode } from './mode.js'
import { ContentPanel, type ItemTarget } from './page/ContentPanel.js'
import { FieldEditor } from './page/FieldEditor.js'
import { PageLayer, rectOf, spotKey, spotsOf, visibleRectOf, type LayerState, type OpenRequest } from './page/layer.js'
import { ListFrames } from './page/ListFrames.js'
import { Toolbar } from './page/Toolbar.js'
import { words } from './page/words.js'
import { placeOf, studioHref } from './place.js'
import { ReviewDialog, useEditorSession } from './session/index.js'
import type { Change } from './types.js'

/** The host framework's navigation, so that following a link is not a reload. */
export interface EditorRouter {
  readonly push: (href: string) => void
  /** Renders the current page again with fresh content. */
  readonly refresh: () => void
}

export interface EditorRootProps {
  /** Our element in the page. */
  host: HTMLElement
  pathname: string
  router: EditorRouter
}

const SEEN_KEY = 'copy-ink:hint-seen'
const EMPTY: LayerState = { fields: new Map(), behind: 0, hovered: null }
const noSubscription = (): (() => void) => () => {}
/** How long a page may take to show a field that a link promised. */
const ARRIVAL_MS = 6000

/** The first visit needs one sentence, and only the first. */
function firstVisit(): boolean {
  try {
    if (localStorage.getItem(SEEN_KEY)) return false
    localStorage.setItem(SEEN_KEY, '1')
    return true
  } catch {
    return false
  }
}

export function EditorRoot({ host, pathname, router }: EditorRootProps): React.ReactNode {
  const session = useEditorSession()
  const { boot, loadIndex, onPublished } = session
  const toast = useToast()
  const place = placeOf(pathname, boot)

  const [mode, setMode] = useState<EditorMode>(readMode)
  const [open, setOpen] = useState<OpenRequest | null>(null)
  const [choosing, setChoosing] = useState<OpenRequest | null>(null)
  const [panel, setPanel] = useState<{ initial: ItemTarget | null } | null>(null)
  const [reviewing, setReviewing] = useState(false)
  /** A field to open as soon as the page shows it. */
  const [awaited, setAwaited] = useState<Change | null>(null)

  // --- the page -------------------------------------------------------------------

  const [layer, setLayer] = useState<PageLayer | null>(null)
  const page = useSyncExternalStore(layer?.subscribe ?? noSubscription, layer?.getState ?? (() => EMPTY))

  const hint = useRef<number | null>(null)
  const request = useCallback((next: OpenRequest) => {
    // Whoever gets here has understood it.
    if (hint.current !== null) latest.current.toast.dismiss(hint.current)
    hint.current = null
    if (next.control) setChoosing(next)
    else setOpen(next)
  }, [])

  const latest = useRef({ request, toast })
  latest.current = { request, toast }
  const { current: stable } = useRef(session)

  useEffect(() => {
    const created = new PageLayer({
      host,
      session: stable,
      onOpen: (next) => latest.current.request(next),
      onLocked: () => latest.current.toast.show({ message: words.locked }),
    })
    setLayer(created)
    return () => created.dispose()
  }, [host, stable])

  useLayoutEffect(() => layer?.setMode(mode), [layer, mode])
  useLayoutEffect(() => layer?.setActive((open ?? choosing)?.field.id ?? null), [layer, open, choosing])

  // Labels, types and newer values all come from here. An untranslated image
  // also needs to know the original's files.
  useEffect(() => {
    void loadIndex(place.locale)
    if (place.locale !== boot.defaultLocale) void loadIndex(boot.defaultLocale)
  }, [loadIndex, place.locale, boot.defaultLocale])

  useEffect(() => onPublished(() => router.refresh()), [onPublished, router])

  // Whatever was open belongs to the page that is gone.
  useEffect(() => {
    setOpen(null)
    setChoosing(null)
  }, [pathname])

  const found = page.fields.size > 0
  useEffect(() => {
    if (!found || mode !== 'edit' || !firstVisit()) return
    const touch = globalThis.matchMedia?.('(pointer: coarse)').matches
    hint.current = latest.current.toast.show({ message: touch ? words.firstUseTouch : words.firstUse, duration: 9000 })
  }, [found, mode])

  // --- getting to a change ----------------------------------------------------------

  const awaitedId = awaited && (awaited.kind === 'field' || awaited.kind === 'image') ? anchorId(awaited) : null
  const arrived = awaitedId ? page.fields.get(awaitedId) : undefined

  useEffect(() => {
    if (!awaited) return
    if (arrived) {
      setAwaited(null)
      const spots = spotsOf(arrived)
      const spot = spots.find((field) => visibleRectOf(field).rect) ?? spots[0]!
      spot.elements[0]?.scrollIntoView({ block: 'center' })
      setOpen({ field: spot, control: null })
      return
    }

    const timer = setTimeout(() => {
      setAwaited(null)
      openElsewhere(awaited)
    }, ARRIVAL_MS)
    return () => clearTimeout(timer)
  }, [awaited, arrived])

  /** For a change no page shows: the item's form, or the studio. */
  const openElsewhere = (change: Change): void => {
    if (change.kind !== 'field' && change.kind !== 'image') {
      if ('slug' in change) setPanel({ initial: { collection: change.collection, slug: change.slug } })
      return
    }
    const item = session.addressOf(change.scope)
    if (item) setPanel({ initial: item })
    else location.assign(studioHref(boot, { scope: change.scope, field: change.field, locale: change.locale }))
  }

  const openChange = (change: Change): void => {
    setReviewing(false)
    if (change.kind !== 'field' && change.kind !== 'image') return openElsewhere(change)

    changeMode('edit')
    if (page.fields.has(anchorId(change))) return setAwaited(change)

    const { href } = session.describe(change)
    if (!href || href === pathname) return openElsewhere(change)
    setAwaited(change)
    router.push(href)
  }

  const labelOf = (change: Change): string | null => {
    if (change.kind === 'item-create' || change.kind === 'item-rename' || change.kind === 'item-draft') return words.panel.editDetails
    if (change.kind !== 'field' && change.kind !== 'image') return null
    if (page.fields.has(anchorId(change))) return words.onPage
    const { href } = session.describe(change)
    return href && href !== pathname ? words.onPage : words.panel.editDetails
  }

  const changeMode = (next: EditorMode): void => {
    setMode(next)
    storeMode(next)
    setOpen(null)
    setChoosing(null)
  }

  const navigate = (href: string): void => {
    setPanel(null)
    router.push(href)
  }

  // Only the id and the spot are kept: React may have made new elements.
  const latestField = open && page.fields.get(open.field.id)
  const current = open && ((latestField && spotsOf(latestField)[open.field.spot ?? 0]) ?? open.field)
  const lists = mode === 'edit' ? [...page.fields.values()].filter((field) => field.boxless && !field.anchor.locked) : []

  return (
    <>
      <ListFrames
        fields={lists}
        hovered={page.hovered}
        active={current ? spotKey(current) : choosing ? spotKey(choosing.field) : null}
        quiet={Boolean(current || choosing || panel || reviewing)}
        isChanged={({ anchor }) => session.isChanged(anchor.scope, anchor.locale, anchor.field)}
        onOpen={request}
      />

      <Toolbar
        place={place}
        mode={mode}
        behind={page.behind}
        onMode={changeMode}
        onContent={() => setPanel({ initial: null })}
        onReview={() => setReviewing(true)}
        onNavigate={navigate}
      />

      {current ? <FieldEditor key={spotKey(current)} field={current} cursorAt={open?.cursorAt} onClose={() => setOpen(null)} /> : null}

      {choosing ? (
        <Popover
          size="sm"
          label={words.choice}
          anchor={() => rectOf(choosing.field)}
          onEscape={() => setChoosing(null)}
          onOutside={() => setChoosing(null)}
        >
          <div className="ci-choice">
            <Button
              variant="ghost"
              icon="edit"
              onClick={() => {
                setChoosing(null)
                setOpen({ ...choosing, control: null })
              }}
            >
              {choosing.field.anchor.kind === 'text' && !choosing.field.anchor.formatted ? words.editText : words.editThis(choosing.field.label)}
            </Button>
            <Button
              variant="ghost"
              icon={choosing.control instanceof HTMLAnchorElement ? 'link' : 'chevron-right'}
              onClick={() => {
                setChoosing(null)
                if (choosing.control) layer?.follow(choosing.control)
              }}
            >
              {choosing.control instanceof HTMLAnchorElement ? words.followLink : words.useButton}
            </Button>
          </div>
        </Popover>
      ) : null}

      {panel ? (
        <ContentPanel place={place} initial={panel.initial} onClose={() => setPanel(null)} onNavigate={navigate} />
      ) : null}

      <ReviewDialog
        open={reviewing}
        onClose={() => setReviewing(false)}
        onOpenChange={openChange}
        openLabel={labelOf}
      />
    </>
  )
}
