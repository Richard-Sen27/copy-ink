import { useEffect, useId, useRef, useState } from 'react'
import { coerceValue, emptyValue, isLockedBy, labelFor, validateValue, valuesEqual, type FieldValue } from '../../core/fields.js'
import { itemHref } from '../../core/links.js'
import { isValidSlug, slugify, uniqueSlug } from '../../core/slug.js'
import { Button, copy, EmptyState, FieldInput, Icon, InlineError, Skeleton, useToast } from '../../ui/index.js'
import type { EditorCollection } from '../types.js'
import { useEditorSession, useStudioIndex } from './context.js'
import { languageName } from './describe.js'
import type { SessionItem } from './session.js'
import { words } from './words.js'

const text = words.item

export interface ItemEditorProps {
  collection: string
  locale: string
  /** Null to add a new one. */
  slug: string | null
  /** After "Done" with the item's address, or with null when a new one was given up. */
  onDone: (slug: string | null) => void
  /** Rows above the buttons, e.g. a link to the page. */
  children?: React.ReactNode
}

/**
 * The form for one item. An existing one is edited like text on the page:
 * every change is pending at once, so closing the form loses nothing. A new one
 * becomes a change when it is added, and is remembered until then.
 */
export function ItemEditor(props: ItemEditorProps): React.ReactNode {
  const { collection: name, locale, slug } = props
  const session = useEditorSession()
  const { index, problem, retry } = useStudioIndex(locale)
  const collection = session.collection(name, locale)
  const item = slug === null ? null : session.items(name, locale).find((entry) => entry.slug === slug)

  if (item && collection) return <ExistingItem key={slug} {...props} collection={collection} item={item} />
  if (problem) return <InlineError problem={problem} onAction={retry} />
  if (!index) return <Skeleton lines={6} />
  if (slug === null && collection) return <NewItem {...props} collection={collection} />
  return <EmptyState icon="warning" title={text.missing} />
}

type FormProps = Omit<ItemEditorProps, 'collection'> & { collection: EditorCollection }

/** The link a visitor will use, so the last part of it means something. */
function linkHint(collection: EditorCollection, slug: string, locale: string, defaultLocale: string): string {
  const href = collection.route && isValidSlug(slug) ? itemHref(collection.route, slug, locale, defaultLocale) : null
  return href ? ` ${href}` : ''
}

function ExistingItem({ collection, item, locale, ...props }: FormProps & { item: SessionItem }): React.ReactNode {
  const session = useEditorSession()
  const toast = useToast()
  const id = useId()
  const scope = session.itemScope(collection.name, item.slug)
  const context = session.fieldContext(scope, locale)
  const language = languageName(session.boot.defaultLocale)

  const address = item.state.movedTo ?? item.slug
  const [typed, setTyped] = useState<string | null>(null)
  const taken = session
    .items(collection.name, locale)
    .some((entry) => entry.slug !== item.slug && (entry.state.movedTo ?? entry.slug) === typed && !entry.state.deleted)
  const addressProblem = typed === null ? null : !isValidSlug(typed) ? text.addressInvalid : taken ? text.addressTaken : null

  // An address is only finished once the client leaves the field: applying each
  // letter would put half a word into the list of changes. For an item that is
  // not published yet it also changes which item this form is about.
  const applyAddress = (): string => {
    if (typed === null || addressProblem || typed === address) return item.state.created ? address : item.slug
    session.renameItem(collection.name, locale, item.slug, typed)
    setTyped(null)
    return item.state.created ? typed : item.slug
  }

  const edited = item.state.edits > 0 || item.state.movedTo !== null
  const undoEdits = (): void => {
    const undo = session.changeset.undoable(() => {
      for (const field of Object.keys(collection.fields)) session.revertField(scope, locale, field)
      session.renameItem(collection.name, locale, item.slug, item.slug)
    })
    setTyped(null)
    toast.show({ message: words.review.undone, action: { label: copy.undo, onSelect: undo } })
  }

  return (
    <form
      className="ci-item"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        if (!addressProblem) props.onDone(applyAddress())
      }}
    >
      {Object.entries(collection.fields).map(([field, schema]) => {
        const info = session.fieldInfo(scope, locale, field)
        const original = item.state.created ? null : (info?.value ?? null)
        const value = session.valueOf(scope, locale, field, original)
        const changed = item.state.created || session.isChanged(scope, locale, field)
        const locked = info?.locked ?? (schema.editable === false || isLockedBy(item.locked, field))

        return (
          <div key={field}>
            <FieldInput
              id={`${id}-${field}`}
              schema={schema}
              label={labelFor(field, schema)}
              value={value}
              original={original}
              locked={locked}
              context={context}
              error={changed ? validateValue(schema, value) : null}
              onChange={(next) =>
                session.setValue({ scope, locale, field, before: original, after: coerceValue(schema, next), schema })
              }
            />
            {info?.inherited && !changed ? (
              <p className="ci-borrowed">
                <Icon name="globe" size={14} />
                {text.inherited(language)}
              </p>
            ) : null}
          </div>
        )
      })}

      <div className="ci-item-settings">
        <FieldInput
          id={`${id}-visible`}
          schema={{ type: 'boolean', description: text.statusHint }}
          label={text.status}
          value={!item.state.hidden}
          context={context}
          onChange={(visible) => session.setHidden(collection.name, locale, item.slug, visible !== true)}
        />
        {/* An address belongs to a translation once there is one. */}
        {item.translated ? (
          <div onBlur={applyAddress}>
            <FieldInput
              id={`${id}-address`}
              schema={{
                type: 'text',
                description: `${text.addressHint}${linkHint(collection, typed ?? address, locale, session.boot.defaultLocale)}`,
              }}
              label={text.address}
              value={typed ?? address}
              error={addressProblem}
              context={context}
              onChange={(next) => setTyped(String(next ?? ''))}
            />
          </div>
        ) : null}
      </div>

      {props.children}
      <div className="ci-item-foot">
        <p className="ci-foot-note">{text.saved}</p>
        {edited ? (
          <Button variant="ghost" icon="undo" onClick={undoEdits}>
            {text.undoEdits}
          </Button>
        ) : null}
        <Button type="submit" variant="primary">
          {copy.done}
        </Button>
      </div>
    </form>
  )
}

interface NewDraft {
  readonly values: Readonly<Record<string, FieldValue>>
  readonly address: string | null
  readonly visible: boolean
}

function storedDraft(key: string): NewDraft | null {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? 'null') as NewDraft | null
  } catch {
    return null
  }
}

function storeDraft(key: string, draft: NewDraft | null): void {
  try {
    if (draft) sessionStorage.setItem(key, JSON.stringify(draft))
    else sessionStorage.removeItem(key)
  } catch {
    // Full or switched off: the form still works, it just is not remembered.
  }
}

function NewItem({ collection, locale, ...props }: FormProps): React.ReactNode {
  const session = useEditorSession()
  const toast = useToast()
  const id = useId()
  const form = useRef<HTMLFormElement | null>(null)
  const scope = session.newItemScope(collection.name)
  const context = session.fieldContext(scope, locale)
  const key = `copy-ink:new:${session.boot.apiPath}:${locale}:${collection.name}`

  const blank: NewDraft = {
    values: Object.fromEntries(Object.entries(collection.fields).map(([field, schema]) => [field, emptyValue(schema)])),
    address: null,
    visible: true,
  }
  const [draft, setDraft] = useState<NewDraft>(() => {
    const stored = storedDraft(key)
    return stored ? { ...blank, ...stored, values: { ...blank.values, ...stored.values } } : blank
  })
  const [checked, setChecked] = useState(false)

  const edited = !valuesEqual(draft as unknown as FieldValue, blank as unknown as FieldValue)
  useEffect(() => storeDraft(key, edited ? draft : null), [key, draft, edited])

  const items = session.items(collection.name, locale)
  const taken = items.filter((item) => !item.state.deleted).map((item) => item.state.movedTo ?? item.slug)
  const title = draft.values[collection.slugFrom]
  const suggested =
    typeof title === 'string' && title.trim() !== '' ? uniqueSlug(slugify(title), [...taken, ...items.map((item) => item.slug)]) : ''
  const address = draft.address ?? suggested

  const errors = Object.fromEntries(
    Object.entries(collection.fields).map(([field, schema]) => [
      field,
      schema.editable === false ? null : validateValue(schema, draft.values[field]),
    ]),
  )
  const addressProblem =
    address === '' ? text.addressMissing : !isValidSlug(address) ? text.addressInvalid : taken.includes(address) ? text.addressTaken : null
  const flawed = addressProblem !== null || Object.values(errors).some(Boolean)

  const submit = (event: React.FormEvent): void => {
    event.preventDefault()
    setChecked(true)

    if (flawed) {
      toast.announce(text.problems)
      // Once the messages are there, the first of them is where to go on.
      setTimeout(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus())
      return
    }

    const values = Object.fromEntries(
      Object.entries(draft.values).filter(
        ([field, value]) => collection.fields[field]?.editable !== false && value !== null && value !== '',
      ),
    )
    storeDraft(key, null)
    const undo = session.createItem({
      collection: collection.name,
      locale,
      slug: address,
      values: draft.visible ? values : { ...values, _draft: true },
    })
    toast.show({ message: text.created, tone: 'success', action: { label: copy.undo, onSelect: undo } })
    props.onDone(address)
  }

  return (
    <form ref={form} className="ci-item" noValidate onSubmit={submit}>
      {Object.entries(collection.fields).map(([field, schema], index) =>
        schema.editable === false ? null : (
          <FieldInput
            key={field}
            id={`${id}-${field}`}
            schema={schema}
            label={labelFor(field, schema)}
            value={draft.values[field]}
            context={context}
            autoFocus={index === 0}
            error={checked ? errors[field] : null}
            onChange={(next) =>
              setDraft((current) => ({ ...current, values: { ...current.values, [field]: coerceValue(schema, next) } }))
            }
          />
        ),
      )}

      <div className="ci-item-settings">
        <FieldInput
          id={`${id}-visible`}
          schema={{ type: 'boolean', description: text.statusHint }}
          label={text.status}
          value={draft.visible}
          context={context}
          onChange={(visible) => setDraft((current) => ({ ...current, visible: visible === true }))}
        />
        <FieldInput
          id={`${id}-address`}
          schema={{
            type: 'text',
            description: `${text.addressNewHint}${linkHint(collection, address, locale, session.boot.defaultLocale)}`,
          }}
          label={text.address}
          value={address}
          error={checked || draft.address !== null ? addressProblem : null}
          context={context}
          onChange={(next) => setDraft((current) => ({ ...current, address: next === '' ? null : String(next ?? '') }))}
        />
      </div>

      {props.children}
      <div className="ci-item-foot">
        <Button
          variant="ghost"
          onClick={() => {
            storeDraft(key, null)
            props.onDone(null)
          }}
        >
          {text.discardNew}
        </Button>
        <Button type="submit" variant="primary">
          {text.create(collection.label)}
        </Button>
      </div>
    </form>
  )
}
