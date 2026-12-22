import { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import type { EditorSession } from '../editor/session/index.js'
import { labelFor, validateValue, type FieldValue } from '../core/fields.js'
import { Button, EmptyState, FieldInput, Icon, Menu, SearchInput, Tag, focusableIn } from '../ui/index.js'
import { FilterBar } from './FilterBar.js'
import { useStudio } from './context.js'
import type { PageField } from './model.js'
import { sectionsOf, shortLabel, type FieldSection } from './pages.js'
import { fold, termsOf } from './search.js'
import { useSpotlight } from './useSpotlight.js'
import { languageName, plural, searchText } from './text.js'

type Show = 'all' | 'changed' | 'inherited'

/** Below these, the tools for a long page are longer than the page. */
const FILTER_FROM = 12
const OUTLINE_FROM = 3

export function PagePage({ scope, field }: { scope: string; field: string | null }): React.ReactNode {
  const { view, locale, boot } = useStudio()
  const page = view.pages.find((entry) => entry.scope === scope)

  if (!page) {
    return (
      <div className="st-page">
        <h1 tabIndex={-1} className="ci-sr">
          Page not found
        </h1>
        <EmptyState icon="page" title="This page is not here">
          It may have been removed or renamed since the link was made. Choose a page from the list.
        </EmptyState>
      </div>
    )
  }

  return <PageForm key={`${locale}:${scope}`} page={page} field={field} translation={locale !== boot.defaultLocale} />
}

interface PageFormProps {
  page: ReturnType<typeof useStudio>['view']['pages'][number]
  field: string | null
  translation: boolean
}

function PageForm({ page, field, translation }: PageFormProps): React.ReactNode {
  const { boot, locale, session } = useStudio()
  const root = useRef<HTMLDivElement | null>(null)
  const [filter, setFilter] = useState('')
  const [show, setShow] = useState<Show>('all')
  const query = useDeferredValue(filter)

  const inherited = page.fields.filter((entry) => entry.inherited && !entry.locked).length
  // The filter's own list is fixed when it is chosen. A field that left it with
  // the first letter typed would take the cursor along.
  const [frozen, setFrozen] = useState<ReadonlySet<string> | null>(null)
  const choose = (next: Show): void => {
    setShow(next)
    setFrozen(
      next === 'all'
        ? null
        : new Set(page.fields.filter((entry) => (next === 'changed' ? entry.changed : entry.inherited)).map((entry) => entry.field)),
    )
  }

  const names = useMemo(() => {
    const terms = termsOf(query)
    return page.fields
      .filter((entry) => {
        if (frozen && !frozen.has(entry.field)) return false
        if (terms.length === 0) return true
        const text = fold(`${entry.label} ${labelFor(entry.field)} ${searchText(entry.published, entry.schema)}`)
        return terms.every((term) => text.includes(term))
      })
      .map((entry) => entry.field)
      .join('\n')
    // By what is published, for the same reason: typing must not move things.
  }, [page.scope, page.fields.length, query, frozen])

  const sections = useMemo(() => {
    const wanted = new Set(names.split('\n'))
    return sectionsOf(page.fields.filter((entry) => wanted.has(entry.field)))
  }, [page.fields, names])

  useSpotlight(root, field, findField)

  const single = sections.length === 1 && sections[0]!.id === 'general'
  const outline = sections.length >= OUTLINE_FROM

  return (
    <div className="st-page" data-outline={outline ? '' : undefined} ref={root}>
      <div className="st-head">
        <div>
          <h1 tabIndex={-1}>{page.label}</h1>
          <p>{page.href === null ? 'Used on every page: menus, footer and the like' : page.href}</p>
        </div>
        {page.href === null ? null : (
          <a className="ci-btn" data-variant="secondary" href={page.href}>
            <Icon name="external" />
            View on page
          </a>
        )}
      </div>

      {page.fields.length === 0 ? (
        <EmptyState icon="page" title="Nothing to edit here">
          This page has no texts or images that can be changed.
        </EmptyState>
      ) : null}

      {page.fields.length >= FILTER_FROM || page.changes > 0 || inherited > 0 ? (
        <div className="st-tools">
          {page.fields.length >= FILTER_FROM ? (
            <SearchInput label="Find on this page" value={filter} onChange={setFilter} />
          ) : null}
          {page.changes > 0 || inherited > 0 || show !== 'all' ? (
            <FilterBar
              label="Show fields"
              value={show}
              onChange={choose}
              options={[
                { value: 'all', label: 'All', count: page.fields.length },
                { value: 'changed', label: 'Changed', count: page.changes },
                ...(translation ? [{ value: 'inherited' as const, label: 'Not translated', count: inherited }] : []),
              ]}
            />
          ) : null}
          {outline ? (
            <span className="st-jump">
              <Menu
                label="Jump to a section"
                text="Jump to"
                variant="secondary"
                size="sm"
                items={sections.map((section) => ({
                  label: section.label,
                  onSelect: () => jumpTo(root.current, section.id),
                }))}
              />
            </span>
          ) : null}
        </div>
      ) : null}

      <div className="st-columns">
        <div className="st-form">
          {sections.length === 0 && page.fields.length > 0 ? (
            <EmptyState
              icon="search"
              title="No fields match"
              action={{
                label: 'Show all fields',
                onSelect: () => {
                  setFilter('')
                  choose('all')
                },
              }}
            />
          ) : null}
          {sections.map((section) => (
            <section key={section.id} data-section={section.id} aria-label={single ? undefined : section.label}>
              {single ? null : <h2>{section.label}</h2>}
              {section.groups.map((group) => (
                <div key={group.id} className="st-group">
                  {group.label === null ? null : <h3>{group.label}</h3>}
                  <div className="ci-form">
                    {group.fields.map((entry) => (
                      <FieldRow
                        key={entry.field}
                        session={session}
                        scope={page.scope}
                        locale={locale}
                        field={entry}
                        original={translation ? languageName(boot.defaultLocale) : null}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </section>
          ))}
        </div>
        {outline ? <Outline sections={sections} root={root} /> : null}
      </div>
    </div>
  )
}

interface FieldRowProps {
  /** Handed down rather than looked up: watching it would redraw every field on every key. */
  session: EditorSession
  scope: string
  locale: string
  field: PageField
  /** Name of the site's main language when this is another one. */
  original: string | null
}

const FieldRow = memo(function FieldRow({ session, scope, locale, field, original }: FieldRowProps): React.ReactNode {
  const id = `${locale}-${scope}-${field.field}`.replace(/[^\w-]/g, '_')
  const label = shortLabel(field)

  if (!field.schema) {
    return (
      <div className="st-field" data-field={field.field}>
        <div className="ci-field">
          <div className="ci-field-head">
            <span className="ci-field-label">{label}</span>
            <Icon name="lock" size={13} />
          </div>
          <p className="ci-field-hint">Only your developer can change this.</p>
        </div>
      </div>
    )
  }

  const { schema } = field

  return (
    <div className="st-field" data-field={field.field} data-changed={field.changed ? '' : undefined}>
      <FieldInput
        id={id}
        schema={schema}
        label={label}
        value={field.value}
        original={field.published}
        locked={field.locked}
        error={field.changed ? validateValue(schema, field.value) : null}
        context={session.fieldContext(scope, locale)}
        onChange={(after: FieldValue) =>
          session.setValue({ scope, locale, field: field.field, before: field.published, after, schema })
        }
      />
      {field.changed ? (
        <div className="st-field-state">
          <Tag tone="info">Changed</Tag>
          <Button
            size="sm"
            variant="ghost"
            icon="undo"
            aria-label={`Undo the change to ${label}`}
            onClick={(event) => {
              const row = event.currentTarget.closest('.st-field')
              session.revertField(scope, locale, field.field)
              // The button is about to go; the field it belonged to stays.
              if (row) focusableIn(row)[0]?.focus()
            }}
          >
            Undo
          </Button>
        </div>
      ) : field.inherited && original && !field.locked ? (
        <div className="st-field-state">
          <Tag tone="warning">Not translated</Tag>
          <span>Visitors see the {original} text until you change it.</span>
        </div>
      ) : null}
    </div>
  )
})

function jumpTo(root: HTMLElement | null, id: string): void {
  const section = root?.querySelector<HTMLElement>(`[data-section="${CSS.escape(id)}"]`)
  if (!section) return
  section.scrollIntoView({ block: 'start' })
  focusableIn(section)[0]?.focus({ preventScroll: true })
}

function Outline({ sections, root }: { sections: readonly FieldSection[]; root: React.RefObject<HTMLElement | null> }): React.ReactNode {
  const [active, setActive] = useState(sections[0]?.id)
  const ids = sections.map((section) => section.id).join('\n')

  useEffect(() => {
    const scroller = root.current?.closest('.st-scroll')
    if (!scroller) return

    const update = (): void => {
      const top = scroller.getBoundingClientRect().top + 140
      const all = [...(root.current?.querySelectorAll<HTMLElement>('[data-section]') ?? [])]
      const passed = all.filter((element) => element.getBoundingClientRect().top <= top).at(-1)
      const atEnd = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4
      setActive((atEnd && scroller.scrollTop > 0 ? all.at(-1) : (passed ?? all[0]))?.dataset.section)
    }
    update()
    scroller.addEventListener('scroll', update, { passive: true })
    return () => scroller.removeEventListener('scroll', update)
  }, [root, ids])

  return (
    <nav className="st-outline" aria-label="Sections of this page">
      <ul>
        {sections.map((section) => {
          const changes = section.groups.flatMap((group) => group.fields).filter((field) => field.changed).length
          return (
            <li key={section.id}>
              <button
                type="button"
                aria-current={active === section.id ? 'true' : undefined}
                onClick={() => jumpTo(root.current, section.id)}
              >
                <span>{section.label}</span>
                {changes > 0 ? <span className="st-dot" title={plural(changes, 'change')} /> : null}
              </button>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}

const findField = (root: HTMLElement, field: string): HTMLElement | null =>
  root.querySelector<HTMLElement>(`[data-field="${CSS.escape(field)}"]`)
