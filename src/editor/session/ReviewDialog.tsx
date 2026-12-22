import { useEffect, useMemo, useState } from 'react'
import type { FieldSchema } from '../../config/index.js'
import { entryParts, labelFor, previewValue, validateValue, valuesEqual, type FieldValue } from '../../core/fields.js'
import { isImageNode } from '../../core/images.js'
import {
  Button,
  ConfirmDialog,
  copy,
  Dialog,
  EmptyState,
  Icon,
  InlineError,
  Skeleton,
  Tag,
  useToast,
  type FieldContext,
  type Problem,
} from '../../ui/index.js'
import { changeKey } from '../changeset.js'
import type { Change, FieldChange, ImageChange, PublishConflict } from '../types.js'
import { useEditorSession } from './context.js'
import type { ChangeDescription } from './describe.js'
import { diffList, diffText, displayValue, linkChanges, shorten } from './diff.js'
import { imageOf } from './session.js'
import { words } from './words.js'

const text = words.review
const MAX_ENTRIES = 8

export interface ReviewDialogProps {
  open: boolean
  onClose: () => void
  /** Goes to where a change can be looked at or corrected. */
  onOpenChange?: (change: Change) => void
  /** Text for that, e.g. "Open in studio"; null where there is nowhere to go. */
  openLabel?: string | ((change: Change) => string | null)
  /** Renames things; anything left out keeps its default name. */
  describe?: (change: Change) => Partial<ChangeDescription>
  onPublished?: () => void
}

/** The only way to publish: nothing goes online that was not on this list. */
export function ReviewDialog(props: ReviewDialogProps): React.ReactNode {
  const session = useEditorSession()
  const toast = useToast()
  const { changes, count, conflicts, publishing, ready, loadIndex } = session

  const [problem, setProblem] = useState<Problem | null>(null)
  const [asking, setAsking] = useState(false)

  const locales = [...new Set(changes.map((change) => change.locale))].join(',')
  useEffect(() => {
    if (!props.open) return
    for (const locale of locales.split(',').filter(Boolean)) void loadIndex(locale)
  }, [props.open, locales, loadIndex])

  useEffect(() => {
    if (!props.open) return setProblem(null)
    // Each change on the list has its own Undo, and an older one would cover them.
    toast.clear()
  }, [props.open, toast])

  const entries = changes.map((change) => {
    const description = { ...session.describe(change), ...props.describe?.(change) }
    return { change, description, error: problemWith(change, description.schema, session.collection) }
  })
  const flawed = entries.filter((entry) => entry.error !== null).length

  // Only where it tells two changes apart, or is not what one would assume.
  const languages = changes.some((change) => change.locale !== session.boot.defaultLocale)

  const groups = new Map<string, typeof entries>()
  for (const entry of entries) {
    const { place, group, language } = entry.description
    const key = JSON.stringify([group, place, language])
    groups.set(key, [...(groups.get(key) ?? []), entry])
  }

  const publish = async (): Promise<void> => {
    setProblem(null)
    const outcome = await session.publish()

    if (!outcome.ok) {
      // With the two versions on screen there is nothing to add in a banner.
      setProblem(outcome.conflicts.length > 0 ? null : outcome.problem)
      return
    }

    toast.clear()
    toast.show({ message: outcome.live === 'now' ? text.publishedNow : text.publishedLater, tone: 'success' })
    props.onPublished?.()
    props.onClose()
  }

  const act = (): void => {
    if (problem?.action === 'sign-in') location.assign(session.signInHref())
    else void publish()
  }

  const undoAll = (): void => {
    setAsking(false)
    const undo = session.revertAll()
    toast.show({ message: text.discarded, action: { label: copy.undo, onSelect: undo } })
    props.onClose()
  }

  const retryable = problem?.action === 'sign-in' || problem?.action === 'retry'

  return (
    <>
      <Dialog
        open={props.open}
        onClose={props.onClose}
        size="lg"
        title={text.title}
        description={count > 0 ? text.summary(count) : undefined}
        footer={
          count > 0 ? (
            <>
              <p className="ci-foot-note">
                {flawed > 0 ? text.fix(flawed) : session.boot.live === 'now' ? text.goesNow : text.goesLater}
              </p>
              <Button variant="ghost" aria-disabled={publishing || undefined} onClick={() => setAsking(true)}>
                {text.discard}
              </Button>
              <Button
                variant="primary"
                busy={publishing}
                data-autofocus=""
                aria-disabled={flawed > 0 || conflicts.length > 0 || undefined}
                onClick={() => void publish()}
              >
                {publishing ? text.publishing : text.publish(count)}
              </Button>
            </>
          ) : null
        }
      >
        {!ready ? (
          <Skeleton />
        ) : count === 0 ? (
          <EmptyState icon="check" title={text.emptyTitle}>
            {text.empty}
          </EmptyState>
        ) : (
          <div className="ci-review">
            {problem ? <InlineError problem={problem} onAction={retryable ? act : undefined} /> : null}
            {conflicts.length > 0 ? <Conflicts conflicts={conflicts} describe={props.describe} /> : null}

            {[...groups].map(([key, group]) => {
              const { place, group: collection, language, href } = group[0]!.description
              return (
                <section key={key} className="ci-review-group">
                  <header>
                    <h3>{place}</h3>
                    {collection ? <Tag>{collection}</Tag> : null}
                    {language && languages ? <Tag>{language}</Tag> : null}
                    {href && !props.onOpenChange ? <a href={href}>{text.show}</a> : null}
                  </header>
                  <div className="ci-review-rows">
                    {group.map((entry) => (
                      <Row
                        key={changeKey(entry.change)}
                        {...entry}
                        openLabel={
                          typeof props.openLabel === 'function'
                            ? props.openLabel(entry.change)
                            : (props.openLabel ?? (href ? text.show : null))
                        }
                        onOpen={props.onOpenChange}
                        busy={publishing}
                      />
                    ))}
                  </div>
                </section>
              )
            })}
          </div>
        )}
      </Dialog>

      <ConfirmDialog
        open={asking}
        danger
        title={text.discardTitle}
        message={text.discardMessage(count)}
        confirmLabel={text.discard}
        onConfirm={undoAll}
        onCancel={() => setAsking(false)}
      />
    </>
  )
}

/** The server checks this again. Here it can still be put right in place. */
function problemWith(
  change: Change,
  schema: FieldSchema | null,
  collection: ReturnType<typeof useEditorSession>['collection'],
): string | null {
  if (change.kind === 'field') return schema ? validateValue(schema, change.after) : null
  if (change.kind !== 'item-create') return null

  for (const [name, field] of Object.entries(collection(change.collection, change.locale)?.fields ?? {})) {
    if (field.editable === false) continue
    const problem = validateValue(field, change.values[name])
    if (problem) return `${labelFor(name, field)}: ${problem}`
  }
  return null
}

interface RowProps {
  change: Change
  description: ChangeDescription
  error: string | null
  openLabel: string | null
  onOpen: ((change: Change) => void) | undefined
  busy: boolean
}

function Row({ change, description, error, openLabel, onOpen, busy }: RowProps): React.ReactNode {
  const session = useEditorSession()
  const toast = useToast()

  const undo = (): void => {
    const restore = session.revert(change)
    toast.show({ message: text.undone, action: { label: copy.undo, onSelect: restore } })
  }

  return (
    <div className="ci-review-row">
      <div className="ci-review-what">{description.what}</div>
      <div className="ci-review-actions">
        {onOpen && openLabel ? (
          <Button
            size="sm"
            variant="ghost"
            aria-label={`${openLabel}: ${description.what}`}
            onClick={() => onOpen(change)}
          >
            {openLabel}
          </Button>
        ) : null}
        <Button
          size="sm"
          variant="ghost"
          icon="undo"
          aria-disabled={busy || undefined}
          aria-label={text.undoNamed(description.what)}
          onClick={undo}
        >
          {copy.undo}
        </Button>
      </div>
      <div className="ci-review-body">
        <ChangeBody change={change} schema={description.schema} />
        {error ? (
          <p className="ci-field-error">
            <Icon name="warning" size={14} />
            {error}
          </p>
        ) : null}
      </div>
    </div>
  )
}

function ChangeBody({ change, schema }: { change: Change; schema: FieldSchema | null }): React.ReactNode {
  const session = useEditorSession()

  switch (change.kind) {
    case 'field':
    case 'image':
      return <ValueChange change={change} schema={schema} context={session.fieldContext(change.scope, change.locale)} />

    case 'item-create': {
      const fields = session.collection(change.collection, change.locale)?.fields ?? {}
      const filled = Object.entries(change.values).filter(([name, value]) => name !== '_draft' && previewValue(value) !== '')
      return (
        <ul className="ci-changes-list">
          {filled.map(([name, value]) => (
            <li key={name}>
              <span className="ci-quiet">{labelFor(name, fields[name])}</span>
              <span>{clip(displayValue(fields[name] ?? null, value))}</span>
            </li>
          ))}
          {change.values._draft === true ? <li className="ci-quiet">{words.change.hidden}</li> : null}
        </ul>
      )
    }

    case 'item-rename':
      return <TextDiff before={change.slug} after={change.nextSlug} />

    case 'item-reorder': {
      if (change.order.length === 0) return null
      const items = session.items(change.collection, change.locale)
      return (
        <p className="ci-quiet">
          {clip(change.order.map((slug, index) => `${index + 1}. ${items.find((item) => item.slug === slug)?.title ?? slug}`).join('   '), 400)}
        </p>
      )
    }

    default:
      return null
  }
}

const clip = (value: string, length = 160): string => (value.length > length ? `${value.slice(0, length).trimEnd()} …` : value)

function ValueChange(props: { change: FieldChange | ImageChange; schema: FieldSchema | null; context: FieldContext }): React.ReactNode {
  const { change, schema, context } = props
  const before = change.kind === 'image' ? (change.original ?? null) : change.before
  const after = change.kind === 'image' ? imageOf(change) : change.after

  if (schema?.type === 'image' || isImageNode(before) || isImageNode(after)) {
    return <ImageDiff before={before} after={after} context={context} />
  }

  if (schema?.type === 'list' || (Array.isArray(before) && schema?.type !== 'select')) {
    return <ListDiff before={asList(before)} after={asList(after)} schema={schema} />
  }

  const [old, next] = [displayValue(schema, before), displayValue(schema, after)]
  if (schema && !['text', 'richtext'].includes(schema.type)) {
    return (
      <p className="ci-diff">
        {old === '' ? null : <del>{old}</del>} {next === '' ? <span className="ci-quiet">{text.removed}</span> : <ins>{next}</ins>}
      </p>
    )
  }
  if (schema?.type === 'richtext') return <RichDiff before={String(before ?? '')} after={String(after ?? '')} words={[old, next]} />
  return <TextDiff before={old} after={next} />
}

function RichDiff(props: { before: string; after: string; words: readonly [string, string] }): React.ReactNode {
  const { before, after, words } = props
  const links = useMemo(() => linkChanges(before, after), [before, after])
  const relinked = links.removed.length + links.added.length > 0

  return (
    <>
      {words[0] !== words[1] ? <TextDiff before={words[0]} after={words[1]} /> : null}
      {words[0] === words[1] && !relinked ? (
        <>
          <p className="ci-quiet">{text.onlyFormatting}</p>
          <TextDiff before={before} after={after} />
        </>
      ) : null}
      {relinked ? (
        <p className="ci-diff">
          <span className="ci-quiet">{text.links}</span>{' '}
          {links.removed.map((href) => <del key={href}>{href} </del>)}
          {links.added.map((href) => <ins key={href}>{href} </ins>)}
        </p>
      ) : null}
    </>
  )
}

const asList = (value: FieldValue): readonly FieldValue[] => (Array.isArray(value) ? (value as readonly FieldValue[]) : [])

function TextDiff({ before, after }: { before: string; after: string }): React.ReactNode {
  const parts = useMemo(() => shorten(diffText(before, after)), [before, after])

  return (
    <p className="ci-diff">
      {parts.map((part, index) =>
        part.kind === 'same' ? (
          <span key={index}>{part.text}</span>
        ) : part.kind === 'added' ? (
          <ins key={index}>{part.text}</ins>
        ) : (
          <del key={index}>{part.text}</del>
        ),
      )}
    </p>
  )
}

function Shot({ value, caption, context }: { value: FieldValue; caption: string; context: FieldContext }): React.ReactNode {
  const url = isImageNode(value) ? context.imageUrl(value.src) : null
  const [failed, setFailed] = useState<string | null>(null)

  return (
    <figure>
      <figcaption>{caption}</figcaption>
      <div className="ci-shot">
        {!isImageNode(value) ? (
          text.nothing
        ) : url === null || failed === url ? (
          copy.image.unavailable
        ) : (
          <img src={url} alt={value.alt ?? ''} onError={() => setFailed(url)} />
        )}
      </div>
    </figure>
  )
}

function ImageDiff({ before, after, context }: { before: FieldValue; after: FieldValue; context: FieldContext }): React.ReactNode {
  const [old, next] = [isImageNode(before) ? before : null, isImageNode(after) ? after : null]
  const samePicture = old !== null && old.src === next?.src

  return (
    <div className="ci-form" style={{ gap: 10 }}>
      <div className="ci-shots">
        {samePicture ? null : <Shot value={before} caption={text.before} context={context} />}
        <Shot value={after} caption={samePicture ? text.descriptionOnly : text.after} context={context} />
      </div>
      {next && (old?.alt ?? '') !== (next.alt ?? '') ? (
        <div>
          <span className="ci-quiet">{copy.image.description}</span>
          <TextDiff before={old?.alt ?? ''} after={next.alt ?? ''} />
        </div>
      ) : null}
    </div>
  )
}

function ListDiff(props: { before: readonly FieldValue[]; after: readonly FieldValue[]; schema: FieldSchema | null }): React.ReactNode {
  const { before, after, schema } = props
  const differences = diffList(before, after)
  const shown = differences.slice(0, MAX_ENTRIES)
  const tags = { added: text.added, removed: text.taken, edited: text.edited }
  const tones = { added: 'success', removed: 'danger', edited: 'info' } as const

  return (
    <ul className="ci-changes-list">
      {shown.map((difference, index) => (
        <li key={index}>
          <Tag tone={tones[difference.kind]}>{tags[difference.kind]}</Tag>
          {difference.kind === 'edited' ? (
            <TextDiff before={entryParts(difference.before, schema).join(' · ')} after={entryParts(difference.after, schema).join(' · ')} />
          ) : (
            <span>{clip(entryParts(difference.kind === 'added' ? difference.after : difference.before, schema)[0] ?? '') || text.nothing}</span>
          )}
        </li>
      ))}
      {differences.length === 0 && !valuesEqual(before as FieldValue, after as FieldValue) ? <li>{text.moved}</li> : null}
      {differences.length > shown.length ? <li className="ci-quiet">+ {text.entries(differences.length - shown.length)}</li> : null}
    </ul>
  )
}

function Conflicts(props: {
  conflicts: readonly PublishConflict[]
  describe: ReviewDialogProps['describe']
}): React.ReactNode {
  const session = useEditorSession()

  return (
    <section className="ci-form" aria-label={words.conflict.title}>
      <div className="ci-warn" role="alert">
        <Icon name="warning" />
        <div>
          <strong>{words.conflict.title}</strong>
          {words.conflict.intro}
        </div>
      </div>

      {props.conflicts.map((conflict) => {
        const { scope, locale, field, theirs } = conflict
        const mine = field === null ? null : session.valueOf(scope, locale, field)
        const change: FieldChange = { kind: 'field', scope, locale, field: field ?? '', before: theirs, after: mine }
        const { place, what, schema } = { ...session.describe(change), ...props.describe?.(change) }
        const context = session.fieldContext(scope, locale)

        return (
          <div key={`${locale}:${scope}:${field}`} className="ci-review-group">
            <header>
              <h3>{field === null ? place : `${place}: ${what}`}</h3>
            </header>
            {field === null ? (
              <div className="ci-version">
                <p>{words.conflict.gone}</p>
                <Button size="sm" onClick={() => session.resolveConflict(conflict, 'theirs')}>
                  {words.conflict.dropMine}
                </Button>
              </div>
            ) : (
              <div className="ci-versions">
                {(['theirs', 'mine'] as const).map((side) => (
                  <div key={side} className="ci-version">
                    <h4>{words.conflict[side]}</h4>
                    <div className="ci-version-value">
                      <Version value={side === 'mine' ? mine : theirs} schema={schema} context={context} />
                    </div>
                    <Button
                      size="sm"
                      aria-label={`${side === 'mine' ? words.conflict.keepMine : words.conflict.keepTheirs}: ${what}`}
                      onClick={() => session.resolveConflict(conflict, side)}
                    >
                      {side === 'mine' ? words.conflict.keepMine : words.conflict.keepTheirs}
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )
      })}
    </section>
  )
}

function Version(props: { value: FieldValue; schema: FieldSchema | null; context: FieldContext }): React.ReactNode {
  const { value, schema, context } = props
  if (isImageNode(value)) return <Shot value={value} caption={value.alt ?? ''} context={context} />
  if (Array.isArray(value) && schema?.type !== 'select') {
    return (
      <ul>
        {value.map((entry, index) => (
          <li key={index}>{entryParts(entry, schema).join(' · ')}</li>
        ))}
      </ul>
    )
  }
  return displayValue(schema, value) || <span className="ci-quiet">{text.nothing}</span>
}
