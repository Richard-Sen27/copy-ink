import { useMemo, useState } from 'react'
import type { FieldSchema, SelectOption } from '../config/index.js'
import type { ValueRecord } from '../core/fields.js'
import { slugify } from '../core/slug.js'
import { isValidSlug } from '../core/slug.js'
import type { EditorCollection } from './types.js'

export interface ItemFormValues {
  readonly slug: string
  readonly values: ValueRecord
}

export interface ItemFormProps {
  collection: EditorCollection
  takenSlugs: readonly string[]
  onCancel: () => void
  onCreate: (values: ItemFormValues) => void
}

function optionsOf(schema: FieldSchema): SelectOption[] {
  if (schema.type !== 'select') return []
  return schema.options.map((option) =>
    typeof option === 'string' ? { label: option, value: option } : option,
  )
}

function labelFor(key: string, schema: FieldSchema): string {
  if (schema.label) return schema.label
  const spaced = key.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase()
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

function defaultValue(schema: FieldSchema): unknown {
  switch (schema.type) {
    case 'boolean':
      return false
    case 'number':
      return ''
    default:
      return ''
  }
}

/** New items are driven entirely by the collection schema. */
export function ItemForm(props: ItemFormProps): React.ReactNode {
  const { collection } = props

  const editable = useMemo(
    () =>
      Object.entries(collection.fields).filter(
        // A list has no input in this form yet; sending it as text would be refused.
        ([, schema]) => schema.editable !== false && schema.type !== 'list',
      ),
    [collection],
  )

  const [values, setValues] = useState<Record<string, unknown>>(() =>
    Object.fromEntries(editable.map(([key, schema]) => [key, defaultValue(schema)])),
  )
  const [draft, setDraft] = useState(false)
  const [slug, setSlug] = useState('')
  const [slugTouched, setSlugTouched] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const seed = String(values[collection.slugFrom] ?? '')
  const effectiveSlug = slugTouched ? slug : seed === '' ? '' : slugify(seed)

  const set = (key: string, value: unknown): void => {
    setValues((previous) => ({ ...previous, [key]: value }))
  }

  const submit = (): void => {
    setError(null)

    if (effectiveSlug === '') {
      setError(`Enter a ${labelFor(collection.slugFrom, collection.fields[collection.slugFrom]!)}.`)
      return
    }

    if (!isValidSlug(effectiveSlug)) {
      setError('The web address may only contain lowercase letters, numbers and dashes.')
      return
    }

    if (props.takenSlugs.includes(effectiveSlug)) {
      setError(`“${effectiveSlug}” is already taken. Choose a different web address.`)
      return
    }

    for (const [key, schema] of editable) {
      if (schema.required && String(values[key] ?? '').trim() === '') {
        setError(`${labelFor(key, schema)} is required.`)
        return
      }
    }

    const cleaned = Object.fromEntries(
      editable
        .map(([key, schema]) => {
          const value = values[key]
          if (schema.type === 'number') {
            return [key, value === '' ? undefined : Number(value)] as const
          }
          if (schema.type === 'boolean') return [key, value === true] as const
          return [key, value] as const
        })
        .filter(([, value]) => value !== undefined && value !== ''),
    ) as ValueRecord

    props.onCreate({
      slug: effectiveSlug,
      values: draft ? { ...cleaned, _draft: true } : cleaned,
    })
  }

  return (
    <div className="ci-panel" role="dialog" aria-label={`New ${collection.label}`} style={{ position: 'static', transform: 'none', width: '100%' }}>
      <h2>New {collection.label.replace(/s$/, '')}</h2>

      {editable.map(([key, schema]) => {
        const label = labelFor(key, schema)
        const options = optionsOf(schema)

        return (
          <label key={key} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <span className="ci-meta">
              {label}
              {schema.required ? ' *' : ''}
            </span>

            {options.length > 0 ? (
              <select
                className="ci-select"
                aria-label={label}
                value={String(values[key] ?? '')}
                onChange={(event) => set(key, event.target.value)}
              >
                <option value="">—</option>
                {options.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            ) : schema.type === 'richtext' ? (
              <textarea
                className="ci-textarea"
                aria-label={label}
                value={String(values[key] ?? '')}
                onChange={(event) => set(key, event.target.value)}
              />
            ) : schema.type === 'boolean' ? (
              <input
                type="checkbox"
                aria-label={label}
                checked={values[key] === true}
                onChange={(event) => set(key, event.target.checked)}
              />
            ) : schema.type === 'image' ? (
              <span className="ci-note">
                Add the image by clicking it on the page once this item exists.
              </span>
            ) : (
              <input
                className="ci-input"
                aria-label={label}
                type={schema.type === 'date' ? 'date' : schema.type === 'number' ? 'number' : 'text'}
                value={String(values[key] ?? '')}
                onChange={(event) => set(key, event.target.value)}
              />
            )}
          </label>
        )
      })}

      <label style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
        <span className="ci-meta">Web address</span>
        <input
          className="ci-input"
          aria-label="Web address"
          value={effectiveSlug}
          onChange={(event) => {
            setSlugTouched(true)
            setSlug(event.target.value)
          }}
        />
      </label>

      <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <input
          type="checkbox"
          aria-label="Save as draft"
          checked={draft}
          onChange={(event) => setDraft(event.target.checked)}
        />
        <span className="ci-meta">Save as a draft — not visible on the live site</span>
      </label>

      {error ? (
        <p className="ci-error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="ci-actions">
        <button type="button" className="ci-btn" onClick={props.onCancel}>
          Cancel
        </button>
        <button type="button" className="ci-btn ci-btn-primary" onClick={submit}>
          Create
        </button>
      </div>
    </div>
  )
}
