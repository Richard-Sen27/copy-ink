import type { EditorMode } from './mode.js'
import type { CopyInkUser } from '../server/session.js'

export type PanelId = 'changes' | 'content' | null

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

const PAGES_ICON = 'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z M14 3v6h6'
const CHEVRON_ICON = 'M6 9l6 6 6-6'
const EDIT_ICON = 'M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17z M14 7l3 3'
const VIEW_ICON = 'M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z M12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z'

export interface ToolbarProps {
  user: CopyInkUser
  changeCount: number
  activePanel: PanelId
  mode: EditorMode
  /** Scope of the page being edited; doubles as the Content button's label. */
  scope: string
  locales: readonly string[]
  locale: string
  publishing: boolean
  onTogglePanel: (panel: Exclude<PanelId, null>) => void
  onModeChange: (mode: EditorMode) => void
  onLocaleChange: (locale: string) => void
  onPublish: () => void
  onSignOut: () => void
}

export function Toolbar(props: ToolbarProps): React.ReactNode {
  const { changeCount, publishing } = props

  return (
    <div className="ci-toolbar" role="toolbar" aria-label="copy-ink editor">
      <div className="ci-modes" role="group" aria-label="Mode">
        <button
          type="button"
          className="ci-btn"
          aria-pressed={props.mode === 'edit'}
          title="Click any text to change it — hold ⌘ or Ctrl to follow a link"
          onClick={() => props.onModeChange('edit')}
        >
          <Icon path={EDIT_ICON} />
          Edit
        </button>

        <button
          type="button"
          className="ci-btn"
          aria-pressed={props.mode === 'view'}
          title="Use the site as a visitor does; pending changes stay put"
          onClick={() => props.onModeChange('view')}
        >
          <Icon path={VIEW_ICON} />
          View
        </button>
      </div>

      <span className="ci-sep" />

      {/* The current page doubles as the button: where you are, and the way
          to everywhere else. */}
      <button
        type="button"
        className="ci-btn"
        aria-pressed={props.activePanel === 'content'}
        aria-label="Pages and collections"
        title="Pages and collections"
        onClick={() => props.onTogglePanel('content')}
      >
        <Icon path={PAGES_ICON} />
        {props.scope === '' ? '/' : `/${props.scope}`}
        <Icon path={CHEVRON_ICON} />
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
