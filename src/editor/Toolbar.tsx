import type { CopyInkUser } from '../server/session.js'

export type PanelId = 'changes' | 'collections' | 'sitemap' | null

/** Decorative glyph — the button's text carries the accessible name. */
function Icon(props: { path: string }): React.ReactNode {
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={props.path} />
    </svg>
  )
}

const COLLECTIONS_ICON = 'M4 5.5h16v4.5H4z M4 14h16v4.5H4z'
const PAGES_ICON = 'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z M14 3v6h6'

export interface ToolbarProps {
  user: CopyInkUser
  changeCount: number
  activePanel: PanelId
  locales: readonly string[]
  locale: string
  publishing: boolean
  onTogglePanel: (panel: Exclude<PanelId, null>) => void
  onLocaleChange: (locale: string) => void
  onPublish: () => void
  onSignOut: () => void
}

export function Toolbar(props: ToolbarProps): React.ReactNode {
  const { changeCount, publishing } = props

  return (
    <div className="ci-toolbar" role="toolbar" aria-label="copy-ink editor">
      <button
        type="button"
        className="ci-btn"
        aria-pressed={props.activePanel === 'collections'}
        onClick={() => props.onTogglePanel('collections')}
      >
        <Icon path={COLLECTIONS_ICON} />
        Collections
      </button>

      <button
        type="button"
        className="ci-btn"
        aria-pressed={props.activePanel === 'sitemap'}
        onClick={() => props.onTogglePanel('sitemap')}
      >
        <Icon path={PAGES_ICON} />
        Pages
      </button>

      {props.locales.length > 1 ? (
        <select
          className="ci-select"
          style={{ width: 'auto' }}
          aria-label="Locale"
          value={props.locale}
          onChange={(event) => props.onLocaleChange(event.target.value)}
        >
          {props.locales.map((locale) => (
            <option key={locale} value={locale}>
              {locale}
            </option>
          ))}
        </select>
      ) : null}

      <span className="ci-sep" />

      <button
        type="button"
        className="ci-btn"
        aria-pressed={props.activePanel === 'changes'}
        disabled={changeCount === 0}
        onClick={() => props.onTogglePanel('changes')}
      >
        <span className="ci-badge">
          {changeCount} {changeCount === 1 ? 'change' : 'changes'}
        </span>
      </button>

      <button
        type="button"
        className="ci-btn ci-btn-primary"
        disabled={changeCount === 0 || publishing}
        onClick={props.onPublish}
      >
        {publishing ? 'Publishing…' : 'Publish'}
      </button>

      <span className="ci-sep" />

      <button type="button" className="ci-btn" title={props.user.login} onClick={props.onSignOut}>
        Sign out
      </button>
    </div>
  )
}
