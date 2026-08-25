import { useEffect, useState } from 'react'
import type { EditorApi } from './api.js'

export interface SiteMapPanelProps {
  api: EditorApi
  locale: string
  defaultLocale: string
  onNavigate: (href: string) => void
  onClose: () => void
}

function hrefFor(scope: string, locale: string, defaultLocale: string): string {
  const path = scope === '' ? '/' : `/${scope}`
  return locale === defaultLocale ? path : `/${locale}${path === '/' ? '' : path}`
}

function labelFor(scope: string): string {
  if (scope === '') return '/'
  return `/${scope}`
}

/** Folder-style tree of every content file, for navigating the site. */
export function SiteMapPanel(props: SiteMapPanelProps): React.ReactNode {
  const [scopes, setScopes] = useState<string[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false

    props.api
      .siteMap(props.locale)
      .then((response) => {
        if (!cancelled) setScopes(response.scopes.map((entry) => entry.scope))
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'Could not load pages.')
      })

    return () => {
      cancelled = true
    }
  }, [props.api, props.locale])

  return (
    <div className="ci-panel" role="dialog" aria-label="Pages">
      <h2>Pages</h2>

      {error ? (
        <p className="ci-error" role="alert">
          {error}
        </p>
      ) : null}

      {scopes === null && !error ? <p className="ci-note">Loading…</p> : null}

      {scopes ? (
        <ul className="ci-list">
          {scopes
            .filter((scope) => scope !== '_global')
            .map((scope) => (
              <li key={scope} className="ci-row">
                <span className="ci-row-main" style={{ paddingLeft: scope.split('/').length * 8 - 8 }}>
                  {labelFor(scope)}
                </span>
                <button
                  type="button"
                  className="ci-btn"
                  onClick={() => props.onNavigate(hrefFor(scope, props.locale, props.defaultLocale))}
                >
                  Open
                </button>
              </li>
            ))}
        </ul>
      ) : null}

      <div className="ci-actions">
        <button type="button" className="ci-btn" onClick={props.onClose}>
          Close
        </button>
      </div>
    </div>
  )
}
