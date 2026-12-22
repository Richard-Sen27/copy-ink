import { useEffect, useMemo, useState } from 'react'
import { useEditorSession } from '../editor/session/index.js'
import { Icon, Menu, SearchInput, type IconName } from '../ui/index.js'
import { useStudio } from './context.js'
import { ancestorsOf, filterTree, pageTree, type PageNode } from './pages.js'
import { OVERVIEW, type Route } from './route.js'
import { languageName, plural } from './text.js'

/** Below this a filter is one more thing to look at, not a help. */
const FILTER_FROM = 8

export interface SidebarProps {
  returnTo: string
  /** A link was followed, so a drawer showing this can close. */
  onNavigate: () => void
}

export function Sidebar({ returnTo, onNavigate }: SidebarProps): React.ReactNode {
  const { boot, view, route, locale } = useStudio()
  const [filter, setFilter] = useState('')

  const tree = useMemo(() => pageTree(view.pages), [view.pages])
  const shown = useMemo(() => filterTree(tree, filter), [tree, filter])
  const current = route.view === 'page' ? route.scope : null

  const [open, setOpen] = useState<ReadonlySet<string>>(
    () => new Set([...tree.map((node) => node.scope), ...(current ? ancestorsOf(current) : [])]),
  )
  useEffect(() => {
    if (!current) return
    setOpen((previous) => new Set([...previous, ...ancestorsOf(current)]))
  }, [current])

  const toggle = (scope: string): void =>
    setOpen((previous) => {
      const next = new Set(previous)
      if (!next.delete(scope)) next.add(scope)
      return next
    })

  const branch = (nodes: readonly PageNode[], depth: number): React.ReactNode => (
    <ul>
      {nodes.map((node) => {
        const expandable = node.children.length > 0
        const expanded = expandable && (filter !== '' || open.has(node.scope))
        return (
          <li key={node.scope}>
            <div className="st-node" style={{ paddingInlineStart: depth * 14 }}>
              {expandable ? (
                <button
                  type="button"
                  className="st-twist"
                  aria-expanded={expanded}
                  aria-label={`Pages under ${node.label}`}
                  onClick={() => toggle(node.scope)}
                >
                  <Icon name="chevron-right" size={13} />
                </button>
              ) : (
                <span className="st-twist">{node.scope === '_global' ? <Icon name="globe" /> : null}</span>
              )}
              {node.page ? (
                <NavLink
                  to={{ view: 'page', scope: node.scope, field: null }}
                  current={current === node.scope}
                  label={node.label}
                  changes={node.page.changes}
                  onNavigate={onNavigate}
                />
              ) : (
                <span className="st-folder">{node.label}</span>
              )}
            </div>
            {expanded ? branch(node.children, depth + 1) : null}
          </li>
        )
      })}
    </ul>
  )

  return (
    <div className="st-nav">
      <a className="st-site" href={returnTo}>
        <span>{window.location.host}</span>
        <small>
          View site <Icon name="external" size={12} />
        </small>
      </a>

      <nav className="st-nav-scroll" aria-label="Content">
        <NavLink
          to={OVERVIEW}
          current={route.view === 'overview'}
          label="Overview"
          icon="search"
          onNavigate={onNavigate}
        />

        {view.collections.length > 0 ? (
          <section>
            <h2>Collections</h2>
            <ul>
              {view.collections.map((collection) => (
                <li key={collection.name}>
                  <NavLink
                    to={{ view: 'collection', collection: collection.name }}
                    current={
                      (route.view === 'collection' || route.view === 'item') && route.collection === collection.name
                    }
                    label={collection.label}
                    icon="collection"
                    changes={collection.changes}
                    count={collection.items.filter((item) => !item.deleted).length}
                    onNavigate={onNavigate}
                  />
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section>
          <h2>Pages</h2>
          {view.pages.length >= FILTER_FROM ? (
            <SearchInput label="Filter pages" value={filter} onChange={setFilter} />
          ) : null}
          {shown.length > 0 ? (
            <div className="st-tree">{branch(shown, 0)}</div>
          ) : (
            <p className="st-none">{filter === '' ? 'There are no pages yet.' : `No page is called “${filter}”.`}</p>
          )}
        </section>
      </nav>

      <footer>
        {boot.locales.length > 1 ? <LanguageMenu key={locale} /> : null}
        <UserMenu />
      </footer>
    </div>
  )
}

interface NavLinkProps {
  to: Route
  current: boolean
  label: string
  icon?: IconName
  count?: number
  changes?: number
  onNavigate: () => void
}

function NavLink(props: NavLinkProps): React.ReactNode {
  const { href } = useStudio()
  const { changes = 0, count } = props

  return (
    <a
      className="st-link"
      href={href(props.to)}
      aria-current={props.current ? 'page' : undefined}
      onClick={props.onNavigate}
    >
      {props.icon ? <Icon name={props.icon} /> : null}
      <span className="st-link-label">{props.label}</span>
      {changes > 0 ? (
        <span className="st-dot" title={plural(changes, 'unpublished change')}>
          <span className="ci-sr">, {plural(changes, 'unpublished change')}</span>
        </span>
      ) : null}
      {count === undefined ? null : <span className="st-link-count">{count.toLocaleString()}</span>}
    </a>
  )
}

function LanguageMenu(): React.ReactNode {
  const { boot, locale, route, navigate } = useStudio()

  return (
    <Menu
      label={`Language: ${languageName(locale)}`}
      text={languageName(locale)}
      icon="globe"
      items={boot.locales.map((language) => ({
        label: languageName(language),
        icon: language === locale ? ('check' as const) : undefined,
        // The same place in the other language, which is what comparing takes.
        onSelect: () => navigate(route, { locale: language }),
      }))}
    />
  )
}

function UserMenu(): React.ReactNode {
  const { boot } = useStudio()
  const session = useEditorSession()
  const name = boot.user.name ?? boot.user.login

  return (
    <Menu
      label={`Account: ${name}`}
      text={name}
      items={[
        {
          label: session.count > 0 ? 'Sign out (your changes are kept)' : 'Sign out',
          icon: 'sign-out',
          onSelect: () => void session.signOut(),
        },
      ]}
    />
  )
}
