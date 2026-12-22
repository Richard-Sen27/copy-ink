import { useState } from 'react'
import { labelFor } from '../../core/fields.js'
import { Button, ConfirmDialog, Dialog, Icon, IconButton, Menu, useToast, type MenuItem } from '../../ui/index.js'
import type { EditorMode } from '../mode.js'
import { hrefIn, studioHref, type Place } from '../place.js'
import { languageName, pageName, useEditorSession } from '../session/index.js'
import { words } from './words.js'

export interface ToolbarProps {
  place: Place
  mode: EditorMode
  /** Published values this page does not show yet by itself. */
  behind: number
  onMode: (mode: EditorMode) => void
  onContent: () => void
  onReview: () => void
  onNavigate: (href: string) => void
}

export function Toolbar(props: ToolbarProps): React.ReactNode {
  const { place, mode, behind } = props
  const session = useEditorSession()
  const toast = useToast()
  const { boot, count, ready, saveStatus, signedOut, indexes } = session

  const [hidden, setHidden] = useState(false)
  const [helping, setHelping] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const [busy, setBusy] = useState(false)

  const title = place.item
    ? (session.items(place.item.collection, place.locale).find((item) => item.slug === place.item!.slug)?.title ??
      labelFor(place.item.slug))
    : pageName(place.scope, indexes[place.locale] ?? null)

  const status = signedOut
    ? words.signedOut
    : !ready
      ? '…'
      : count > 0
        ? `${words.changes(count)}, ${words.status[saveStatus]}`
        : behind > 0 && boot.live !== 'now'
          ? words.updating
          : words.changes(0)

  const signOut = async (): Promise<void> => {
    setBusy(true)
    try {
      await session.signOut()
      location.reload()
    } catch (problem) {
      setBusy(false)
      setLeaving(false)
      toast.show({ message: `${(problem as { title: string }).title}. ${(problem as { message: string }).message}`, tone: 'error' })
    }
  }

  if (hidden) {
    return (
      <div className="ci-bar-dock">
        <div className="ci-bar">
          <Button variant="ghost" icon="edit" autoFocus onClick={() => setHidden(false)}>
            {words.show}
            {count > 0 ? <span className="ci-bar-count">{count}</span> : null}
          </Button>
        </div>
      </div>
    )
  }

  const items: MenuItem[] = [
    { label: words.studio, icon: 'collection', href: studioHref(boot) },
    {
      label: words.pageInStudio,
      icon: 'page',
      href: studioHref(boot, { ...(place.item ? { item: place.item } : { scope: place.scope }), locale: place.locale }),
    },
    ...boot.locales
      .filter((locale) => locale !== place.locale)
      .map((locale, index): MenuItem => ({
        label: words.language(languageName(locale)),
        icon: 'globe',
        separated: index === 0,
        onSelect: () => props.onNavigate(hrefIn(place, locale, boot)),
      })),
    { label: words.help, icon: 'info', separated: true, onSelect: () => setHelping(true) },
    { label: words.hide, icon: 'eye-off', onSelect: () => setHidden(true) },
    {
      label: words.signOut,
      icon: 'sign-out',
      separated: true,
      onSelect: () => (count > 0 ? setLeaving(true) : void signOut()),
    },
  ]

  return (
    <>
      <div className="ci-bar-dock">
        <div className="ci-bar" role="region" aria-label={words.toolbar}>
          <button type="button" className="ci-bar-place" onClick={props.onContent}>
            <Icon name="menu" />
            <span>
              <strong>{title}</strong>
              <small data-tone={signedOut || saveStatus === 'unsaved' ? 'warning' : undefined}>{status}</small>
            </span>
            <span className="ci-sr">{words.openContent}</span>
          </button>

          <IconButton
            icon={mode === 'view' ? 'edit' : 'eye'}
            label={mode === 'view' ? words.previewing : words.previewLabel}
            aria-pressed={mode === 'view'}
            onClick={() => props.onMode(mode === 'view' ? 'edit' : 'view')}
          />
          <Menu label={words.more} items={items} />

          {signedOut ? (
            <Button variant="primary" onClick={() => location.assign(session.signInHref())}>
              {words.signIn}
            </Button>
          ) : (
            <Button
              variant="primary"
              aria-label={count > 0 ? `${words.review}, ${words.changes(count)}` : words.review}
              aria-disabled={count === 0 || undefined}
              onClick={props.onReview}
            >
              <span className="ci-bar-long">{words.review}</span>
              <span className="ci-bar-short">{words.reviewShort}</span>
              {count > 0 ? <span className="ci-bar-count">{count}</span> : null}
            </Button>
          )}
        </div>
      </div>

      <Dialog open={helping} size="sm" title={words.help} onClose={() => setHelping(false)}>
        <p>{words.helpText}</p>
      </Dialog>

      <ConfirmDialog
        open={leaving}
        title={words.signOutTitle}
        message={words.signOutMessage(count)}
        confirmLabel={words.signOut}
        busy={busy}
        onConfirm={() => void signOut()}
        onCancel={() => setLeaving(false)}
      />
    </>
  )
}
