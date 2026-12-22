import { useEffect, useId, useRef } from 'react'
import type { FieldSchema } from '../../config/index.js'
import { coerceValue, inferSchema, labelFor, validateValue, valuesEqual, type FieldValue } from '../../core/fields.js'
import {
  BottomSheet,
  Button,
  copy,
  deepActiveElement,
  Drawer,
  FieldInput,
  Icon,
  InlineError,
  Popover,
  Skeleton,
  useToast,
} from '../../ui/index.js'
import { studioHref } from '../place.js'
import { languageName, useEditorSession, useStudioIndex, type FieldInfo } from '../session/index.js'
import { rectOf, type PageField } from './layer.js'
import { useIsPhone } from './useIsPhone.js'
import { words } from './words.js'

/** Longer than this, a line of text wants more room than a popover has. */
const LONG_TEXT = 220

/**
 * What the content says a field is. The anchor only knows which component
 * renders it, and one component serves several types.
 */
export function schemaFor(field: PageField, info: FieldInfo | null, value: FieldValue): FieldSchema {
  const { kind } = field.anchor
  if (kind === 'image') return info?.schema?.type === 'image' ? info.schema : { type: 'image' }

  const known = info?.schema ?? inferSchema(value)
  // Nothing written yet, and a component that takes more than one line of text.
  if (kind === 'rich') return known && known.type !== 'text' ? known : { ...known, type: 'richtext' }
  if (kind === 'list') {
    return known && ['list', 'select'].includes(known.type) ? known : { type: 'list', of: { type: 'text' } }
  }
  return known ?? { type: 'text' }
}

export function needsRoom(schema: FieldSchema, value: FieldValue): boolean {
  if (schema.type === 'text') return schema.multiline === true || (typeof value === 'string' && value.length > LONG_TEXT)
  return ['richtext', 'image', 'list'].includes(schema.type)
}

export interface FieldEditorProps {
  /** Looked up again on every render: the page may have replaced its elements. */
  field: PageField
  cursorAt?: number
  onClose: () => void
}

/**
 * Edits one field in view of the page. Every keystroke is a pending change
 * already, which is what shows it on the page and keeps it through a reload;
 * cancelling goes back to how things were when this opened.
 */
export function FieldEditor(props: FieldEditorProps): React.ReactNode {
  const { field, onClose } = props
  const { scope, locale, field: name } = field.anchor
  const session = useEditorSession()
  const { index, problem, retry } = useStudioIndex(locale)
  const toast = useToast()
  const phone = useIsPhone()
  const id = useId()

  const returnFocus = useRef<HTMLElement | null>(null)
  returnFocus.current = field.elements[0] ?? null

  const info = session.fieldInfo(scope, locale, name)
  // Without the index, what the page shows is still a fair original for text,
  // unless the site made that text out of something else.
  const rendered = field.anchor.kind === 'text' && !field.anchor.empty && !field.anchor.formatted ? (field.elements[0]?.textContent ?? null) : null
  const original = info ? info.value : session.isChanged(scope, locale, name) ? null : index ? rendered : null
  const value = session.valueOf(scope, locale, name, original)
  const schema = schemaFor(field, info, value)
  const label = info?.label ?? labelFor(name)
  const loaded = info !== null || index !== null

  const start = useRef<{ value: FieldValue } | null>(null)
  if (loaded) start.current ??= { value }

  // Decided once: a popover that turns into a drawer in the middle of a
  // sentence would take the cursor with it.
  const roomy = useRef<boolean | null>(null)
  if (loaded) roomy.current ??= needsRoom(schema, value)
  const inDrawer = roomy.current ?? field.anchor.kind !== 'text'

  const set = (next: FieldValue): void =>
    void session.setValue({ scope, locale, field: name, before: original, after: next, schema })

  const error = validateValue(schema, value)
  const changed = start.current !== null && !valuesEqual(start.current.value, value)
  const pending = session.isChanged(scope, locale, name)

  const finish = (): void => {
    if (pending && error) toast.show({ message: words.invalid })
    onClose()
  }

  const cancel = (): void => {
    if (changed) {
      const mine = value
      set(start.current!.value)
      toast.show({ message: words.discarded, action: { label: copy.undo, onSelect: () => set(mine) } })
    }
    onClose()
  }

  const reset = (): void => {
    const undo = session.revertField(scope, locale, name)
    toast.show({ message: words.resetDone, action: { label: copy.undo, onSelect: undo } })
    onClose()
  }

  useEffect(() => {
    if (!inDrawer) return
    const element = field.elements[0]
    const target = field.boxless ? element?.firstElementChild : element
    const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    target?.scrollIntoView?.({ block: phone ? 'start' : 'center', behavior: calm ? 'auto' : 'smooth' })
    // Once, on opening. The client may scroll on from there.
  }, [])

  // The cursor starts in front of the text, where hardly anyone wants to write.
  const editable = loaded && session.ready
  useEffect(() => {
    const active = editable ? deepActiveElement() : null
    // A long text would open at its end, far from where it was clicked.
    if (active instanceof HTMLTextAreaElement && schema.type !== 'richtext') active.setSelectionRange(active.value.length, active.value.length)
  }, [editable])

  const body = problem && !loaded ? (
    <InlineError problem={problem} onAction={problem.action === 'sign-in' ? () => location.assign(session.signInHref()) : retry} />
  ) : !editable ? (
    <Skeleton lines={inDrawer ? 5 : 2} />
  ) : (
    <>
      <FieldInput
        id={id}
        schema={schema}
        label={label}
        // The drawer's title says it already.
        hideLabel={inDrawer}
        value={value}
        original={original}
        context={session.fieldContext(scope, locale)}
        locked={info?.locked}
        error={pending ? error : null}
        autoFocus
        cursorAt={props.cursorAt}
        onChange={(next) => set(coerceValue(schema, next))}
        onSubmit={finish}
      />
      {field.anchor.fallback && !pending ? (
        <p className="ci-borrowed">
          <Icon name="globe" size={14} />
          {words.untranslated(languageName(field.anchor.fallback))}
        </p>
      ) : null}
      {schema.type === 'list' || field.anchor.formatted ? (
        <p className="ci-field-hint ci-list-note">{schema.type === 'list' ? words.listHint : words.formattedHint}</p>
      ) : null}
    </>
  )

  const actions = (
    <>
      {pending && !changed ? (
        <Button variant="ghost" size={inDrawer ? 'md' : 'sm'} icon="undo" onClick={reset}>
          {words.reset}
        </Button>
      ) : null}
      <Button size={inDrawer ? 'md' : 'sm'} onClick={cancel}>
        {words.cancel}
      </Button>
      <Button size={inDrawer ? 'md' : 'sm'} variant="primary" onClick={finish}>
        {words.done}
      </Button>
    </>
  )

  if (inDrawer) {
    const Panel = phone ? BottomSheet : Drawer
    const target = session.addressOf(scope)
    return (
      <Panel
        open
        seeThrough
        size={schema.type === 'richtext' || schema.type === 'list' ? 'md' : 'sm'}
        title={label}
        onClose={finish}
        onEscape={cancel}
        returnFocus={returnFocus}
        footer={
          <>
            <a
              className="ci-foot-link"
              href={studioHref(session.boot, { ...(target ? { item: target } : { scope }), field: name, locale })}
            >
              {words.openInStudio}
            </a>
            {actions}
          </>
        }
      >
        {/* Enter alone starts a new line in here. */}
        <div onKeyDown={(event) => event.key === 'Enter' && (event.metaKey || event.ctrlKey) && finish()}>{body}</div>
      </Panel>
    )
  }

  return (
    <Popover
      anchor={() => rectOf(field)}
      label={words.edit(label, '')}
      onEscape={cancel}
      onOutside={finish}
      returnFocus={returnFocus}
    >
      {body}
      <div className="ci-popover-foot">{actions}</div>
    </Popover>
  )
}
