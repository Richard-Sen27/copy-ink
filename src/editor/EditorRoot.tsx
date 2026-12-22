import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { isImageNode } from '../core/images.js'
import { getAtPath, parseFieldPath } from '../core/path-expr.js'
import { renderMarkdown } from '../rich/markdown.js'
import { anchorId, readAnchor, type Anchor } from './anchors.js'
import { ApiError, EditorApi } from './api.js'
import type { Changeset } from './changeset.js'
import { ChangesPanel } from './ChangesPanel.js'
import { ContentPanel } from './ContentPanel.js'
import {
  applyImageOverride,
  applyTextOverride,
  clearDirty,
  disableEditingChrome,
  enableEditingChrome,
  markDirty,
  setActive,
  setFollowMode,
} from './dom.js'
import { FieldPopover, type ImageEdit } from './FieldPopover.js'
import type { ItemFormValues } from './ItemForm.js'
import { isFollowModifier, isPassThroughClick, readMode, storeMode, type EditorMode } from './mode.js'
import { Toolbar, type PanelId } from './Toolbar.js'
import { useChanges } from './useChangeset.js'
import type { EditorBootConfig } from './types.js'

const PUBLISHED_MESSAGE = 'Published — live in about 2 minutes.'
const STALE_MESSAGE = 'Someone else changed this page — reload before publishing again.'

export interface EditorRootProps {
  boot: EditorBootConfig
  changeset: Changeset
  api?: EditorApi
}

interface OpenField {
  anchor: Anchor
  value: string
  alt: string
}

export function EditorRoot({ boot, changeset, api: injected }: EditorRootProps): React.ReactNode {
  const api = useMemo(() => injected ?? new EditorApi(boot.apiPath), [injected, boot.apiPath])
  const changes = useChanges(changeset)

  const [panel, setPanel] = useState<PanelId>(null)
  const [mode, setMode] = useState<EditorMode>(readMode)
  const [open, setOpen] = useState<OpenField | null>(null)
  const [richOverrides, setRichOverrides] = useState<
    Map<string, { element: HTMLElement; source: string }>
  >(new Map())
  const [publishing, setPublishing] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const baseSha = useRef(boot.baseSha)
  const contentCache = useRef(new Map<string, Record<string, unknown>>())

  useEffect(() => {
    if (mode === 'edit') enableEditingChrome()
    else disableEditingChrome()

    return () => disableEditingChrome()
  }, [mode])

  const changeMode = useCallback((next: EditorMode): void => {
    setMode(next)
    storeMode(next)
    setOpen(null)
    setActive(null)
  }, [])

  // Holding the modifier says the next click is for the page. Showing that
  // before the click lands is the difference between a shortcut a client can
  // find and one only its author knows about.
  useEffect(() => {
    if (mode !== 'edit') return

    const sync = (event: KeyboardEvent): void => setFollowMode(isFollowModifier(event))
    const clear = (): void => setFollowMode(false)

    window.addEventListener('keydown', sync)
    window.addEventListener('keyup', sync)
    window.addEventListener('blur', clear)

    return () => {
      window.removeEventListener('keydown', sync)
      window.removeEventListener('keyup', sync)
      window.removeEventListener('blur', clear)
      clear()
    }
  }, [mode])

  // A full reload loses optimistic state, so warn before one happens.
  useEffect(() => {
    if (changes.length === 0) return

    const onBeforeUnload = (event: BeforeUnloadEvent): void => {
      event.preventDefault()
      event.returnValue = ''
    }

    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [changes.length])

  const loadScopeData = useCallback(
    async (scope: string, locale: string): Promise<Record<string, unknown>> => {
      const key = `${locale}:${scope}`
      const cached = contentCache.current.get(key)
      if (cached) return cached

      const response = await api.content(scope, locale)
      contentCache.current.set(key, response.data)
      return response.data
    },
    [api],
  )

  const openAnchor = useCallback(
    async (anchor: Anchor): Promise<void> => {
      setError(null)
      setActive(anchor)

      const pendingField = changeset.getField(anchor.scope, anchor.locale, anchor.field)
      const pendingImage = changeset.getImage(anchor.scope, anchor.locale, anchor.field)

      let raw: unknown
      try {
        raw = getAtPath(
          await loadScopeData(anchor.scope, anchor.locale),
          parseFieldPath(anchor.field),
        )
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Could not load this field.')
        return
      }

      if (anchor.kind === 'image') {
        const node = isImageNode(raw) ? raw : null
        setOpen({
          anchor,
          value: '',
          alt: pendingImage?.alt ?? node?.alt ?? '',
        })
        return
      }

      const original = typeof raw === 'string' ? raw : raw === undefined ? '' : String(raw)
      const pending = pendingField ? String(pendingField.after ?? '') : null
      setOpen({ anchor, value: pending ?? original, alt: '' })
    },
    [changeset, loadScopeData],
  )

  // Anchors are plain server-rendered elements, so a delegated listener covers
  // everything on the page — including anything a client navigation adds.
  // View mode registers nothing at all, so the page behaves as a visitor's.
  useEffect(() => {
    if (mode !== 'edit') return

    const onClick = (event: MouseEvent): void => {
      const target = event.target
      if (!(target instanceof Element)) return

      // Editor chrome is not part of the page: a click inside the popover,
      // toolbar or a panel must not be read as a click away from the field.
      // This listener runs in the capture phase, so stopPropagation on the
      // popover itself would be too late.
      if (target.closest('.ci-root')) return

      // A ⌘/Ctrl-click belongs to the page, not the editor — it is how a client
      // follows a link whose own text is an editable field.
      if (isPassThroughClick(event)) return

      const element = target.closest('[data-copy-field]')
      if (!element) {
        setOpen(null)
        setActive(null)
        return
      }

      const anchor = readAnchor(element)
      if (!anchor) return

      event.preventDefault()
      event.stopPropagation()
      void openAnchor(anchor)
    }

    document.addEventListener('click', onClick, true)
    return () => document.removeEventListener('click', onClick, true)
  }, [openAnchor, mode])

  const originalFor = useCallback(
    (anchor: Anchor): string | null => {
      const data = contentCache.current.get(`${anchor.locale}:${anchor.scope}`)
      if (!data) return null
      const value = getAtPath(data, parseFieldPath(anchor.field))
      return typeof value === 'string' ? value : value === undefined ? null : String(value)
    },
    [],
  )

  const saveText = (anchor: Anchor, value: string): void => {
    changeset.setField({
      scope: anchor.scope,
      locale: anchor.locale,
      field: anchor.field,
      before: originalFor(anchor),
      after: value,
    })

    if (anchor.kind === 'rich') {
      anchor.element.replaceChildren()
      setRichOverrides((previous) =>
        new Map(previous).set(anchorId(anchor), { element: anchor.element, source: value }),
      )
      markDirty(anchor)
    } else {
      applyTextOverride(anchor, value)
    }

    setOpen(null)
    setActive(null)
  }

  const saveImage = (anchor: Anchor, edit: ImageEdit): void => {
    const before = (() => {
      const data = contentCache.current.get(`${anchor.locale}:${anchor.scope}`)
      const node = data ? getAtPath(data, parseFieldPath(anchor.field)) : undefined
      return isImageNode(node) ? node.src : null
    })()

    if (edit.remoteUrl) {
      changeset.setImage({
        scope: anchor.scope,
        locale: anchor.locale,
        field: anchor.field,
        before,
        path: '',
        filename: edit.remoteUrl,
        width: 0,
        height: 0,
        alt: edit.alt,
        data: '',
      })
      applyImageOverride(anchor, edit.remoteUrl, edit.alt)
    } else if (edit.upload) {
      changeset.setImage({
        scope: anchor.scope,
        locale: anchor.locale,
        field: anchor.field,
        before,
        path: `${anchor.mirror}/${edit.upload.filename}`,
        filename: edit.upload.filename,
        width: edit.upload.width,
        height: edit.upload.height,
        alt: edit.alt,
        data: edit.upload.base64,
      })
      applyImageOverride(anchor, edit.upload.dataUrl, edit.alt)
    } else if (before !== null) {
      // Alt text only.
      changeset.setImage({
        scope: anchor.scope,
        locale: anchor.locale,
        field: anchor.field,
        before,
        path: '',
        filename: before,
        width: 0,
        height: 0,
        alt: edit.alt,
        data: '',
      })
      markDirty(anchor)
    }

    setOpen(null)
    setActive(null)
  }

  const publish = async (): Promise<void> => {
    setPublishing(true)
    setError(null)
    setStatus(null)

    try {
      const result = await api.publish(changeset.toRequest(baseSha.current))

      if (!result.ok) {
        setError(result.code === 'STALE_BASE' ? STALE_MESSAGE : (result.error ?? 'Publish failed.'))
        return
      }

      // The next edit starts from what was just published, not from what this
      // page was rendered with.
      baseSha.current = result.commitSha ?? baseSha.current
      contentCache.current.clear()

      changeset.clear()
      clearDirty()
      setPanel(null)
      setStatus(PUBLISHED_MESSAGE)
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === 'STALE_BASE') setError(STALE_MESSAGE)
      else setError(cause instanceof Error ? cause.message : 'Publish failed.')
    } finally {
      setPublishing(false)
    }
  }

  const pendingSlugs = changes
    .filter((change) => change.kind === 'item-create')
    .map((change) => change.slug)

  const schemaFor = (anchor: Anchor) => {
    if (!anchor.collection) return null
    const collection = boot.collections.find((entry) => entry.name === anchor.collection)
    return collection?.fields[parseFieldPath(anchor.field)[0]!] ?? null
  }

  return (
    <div className="ci-root">
      {open ? (
        <FieldPopover
          key={anchorId(open.anchor)}
          anchor={open.anchor}
          schema={schemaFor(open.anchor)}
          label={open.anchor.field}
          initialValue={open.value}
          initialAlt={open.alt}
          allowedHosts={boot.allowedHosts}
          maxUploadBytes={boot.maxUploadBytes}
          onSaveText={(value) => saveText(open.anchor, value)}
          onSaveImage={(edit) => saveImage(open.anchor, edit)}
          onClose={() => {
            setOpen(null)
            setActive(null)
          }}
        />
      ) : null}

      {panel === 'changes' ? (
        <ChangesPanel
          changes={changes}
          currentScope={boot.scope}
          publishing={publishing}
          onDiscard={() => {
            changeset.clear()
            clearDirty()
            setPanel(null)
            window.location.reload()
          }}
          onPublish={() => void publish()}
          onClose={() => setPanel(null)}
        />
      ) : null}

      {panel === 'content' ? (
        <ContentPanel
          api={api}
          collections={boot.collections}
          locale={boot.locale}
          defaultLocale={boot.defaultLocale}
          scope={boot.scope}
          pendingSlugs={pendingSlugs}
          onCreate={(collection, values: ItemFormValues) =>
            changeset.createItem({
              collection,
              locale: boot.locale,
              slug: values.slug,
              values: values.values,
            })
          }
          onDelete={(collection, slug) => changeset.deleteItem(collection, boot.locale, slug)}
          onToggleDraft={(collection, slug, draft) =>
            changeset.setItemDraft(collection, boot.locale, slug, draft)
          }
          draftOverride={(collection, slug) =>
            changeset.getItemDraft(collection, boot.locale, slug)
          }
          onReorder={(collection, order) =>
            changeset.reorderItems(collection, boot.locale, order)
          }
          onNavigate={(href) => {
            window.location.href = href
          }}
          onClose={() => setPanel(null)}
        />
      ) : null}

      {status || error ? (
        <div className="ci-panel" role="status" style={{ bottom: 'auto', top: 16 }}>
          <p className={error ? 'ci-error' : undefined}>{error ?? status}</p>
          <div className="ci-actions">
            <button
              type="button"
              className="ci-btn"
              onClick={() => {
                setStatus(null)
                setError(null)
              }}
            >
              Dismiss
            </button>
          </div>
        </div>
      ) : null}

      <Toolbar
        user={boot.user}
        changeCount={changes.length}
        activePanel={panel}
        mode={mode}
        scope={boot.scope}
        locales={boot.locales}
        locale={boot.locale}
        publishing={publishing}
        onTogglePanel={(next) => setPanel((current) => (current === next ? null : next))}
        onModeChange={changeMode}
        onLocaleChange={(locale) => {
          const path = boot.scope === '' ? '' : `/${boot.scope}`
          window.location.href =
            locale === boot.defaultLocale ? path || '/' : `/${locale}${path}`
        }}
        onPublish={() => void publish()}
        onSignOut={() => {
          void api.signOut().then(() => window.location.reload())
        }}
      />

      {[...richOverrides].map(([id, override]) => (
        <RichOverride key={id} element={override.element} source={override.source} />
      ))}
    </div>
  )
}

/** Renders edited Markdown into its original element, through the same allowlist. */
function RichOverride({ element, source }: { element: HTMLElement; source: string }): React.ReactNode {
  return createPortal(renderMarkdown(source), element)
}
