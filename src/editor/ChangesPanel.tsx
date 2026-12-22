import { previewValue, type FieldValue } from '../core/fields.js'
import { markdownToPlainText } from '../rich/markdown.js'
import type { Change } from './types.js'

export interface ChangesPanelProps {
  changes: readonly Change[]
  currentScope: string
  publishing: boolean
  onDiscard: () => void
  onPublish: () => void
  onClose: () => void
}

function describe(change: Change): { title: string; where: string } {
  switch (change.kind) {
    case 'field':
    case 'image':
      return {
        title: change.field,
        where: `${change.locale} · ${change.scope === '' ? '/' : change.scope}`,
      }
    case 'item-create':
      return { title: `New item “${change.slug}”`, where: `${change.locale} · ${change.collection}` }
    case 'item-delete':
      return { title: `Delete “${change.slug}”`, where: `${change.locale} · ${change.collection}` }
    case 'item-rename':
      return {
        title: `Rename “${change.slug}” to “${change.nextSlug}”`,
        where: `${change.locale} · ${change.collection}`,
      }
    case 'item-draft':
      return {
        title: change.draft ? `Hide “${change.slug}”` : `Publish “${change.slug}”`,
        where: `${change.locale} · ${change.collection}`,
      }
    case 'item-reorder':
      return { title: 'Reorder items', where: `${change.locale} · ${change.collection}` }
  }
}

function preview(value: FieldValue): string {
  const flat = (typeof value === 'string' && markdownToPlainText(value)) || previewValue(value)
  return flat.length > 160 ? `${flat.slice(0, 157)}…` : flat
}

/**
 * A before/after preview before publishing is a large trust win for a
 * non-technical client, and nearly free once the changeset exists.
 */
export function ChangesPanel(props: ChangesPanelProps): React.ReactNode {
  const onThisPage = props.changes.filter(
    (change) =>
      (change.kind === 'field' || change.kind === 'image') && change.scope === props.currentScope,
  ).length

  return (
    <div className="ci-panel" role="dialog" aria-label="Review changes">
      <h2>
        {props.changes.length} {props.changes.length === 1 ? 'change' : 'changes'}
        {onThisPage > 0 ? ` · ${onThisPage} on this page` : ''}
      </h2>

      <ul className="ci-list">
        {props.changes.map((change, index) => {
          const { title, where } = describe(change)

          return (
            <li key={`${change.kind}-${index}`} className="ci-row" style={{ display: 'block' }}>
              <div className="ci-popover-head">
                <span className="ci-label">{title}</span>
                <span className="ci-meta">{where}</span>
              </div>

              {change.kind === 'field' ? (
                <div className="ci-diff">
                  {previewValue(change.before) !== '' ? (
                    <div className="ci-diff-before">{preview(change.before)}</div>
                  ) : (
                    <div className="ci-note">(was empty)</div>
                  )}
                  <div className="ci-diff-after">{preview(change.after)}</div>
                </div>
              ) : null}

              {change.kind === 'image' ? (
                <div className="ci-diff">
                  {change.before ? <div className="ci-diff-before">{change.before}</div> : null}
                  <div className="ci-diff-after">{change.filename}</div>
                </div>
              ) : null}
            </li>
          )
        })}
      </ul>

      <p className="ci-note">
        Publishing creates one commit and redeploys the site. Changes go live in about two minutes.
      </p>

      <div className="ci-actions">
        <button type="button" className="ci-btn" onClick={props.onClose}>
          Keep editing
        </button>
        <button type="button" className="ci-btn" onClick={props.onDiscard}>
          Discard all
        </button>
        <button
          type="button"
          className="ci-btn ci-btn-primary"
          disabled={props.publishing}
          onClick={props.onPublish}
        >
          {props.publishing ? 'Publishing…' : 'Publish'}
        </button>
      </div>
    </div>
  )
}
