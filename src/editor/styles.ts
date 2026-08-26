export const STYLE_ELEMENT_ID = 'copy-ink-styles'

/**
 * Editor chrome is scoped under `ci-` class names and `[data-copy-*]`
 * attributes, and is injected only after the editor bundle loads — a visitor's
 * page never receives any of it.
 */
export const EDITOR_CSS = `
:root {
  --ci-accent: #0070f3;
  --ci-surface: #ffffff;
  --ci-elevated: #fafafa;
  --ci-text: #171717;
  --ci-muted: #666666;
  --ci-border: #e3e3e3;
  --ci-hover: rgba(0, 0, 0, 0.05);
  --ci-added: #16794c;
  --ci-removed: #b3261e;
  --ci-shadow: 0 1px 2px rgba(0, 0, 0, 0.06), 0 12px 32px rgba(0, 0, 0, 0.12);
  --ci-radius: 12px;
  --ci-radius-sm: 8px;
}

@media (prefers-color-scheme: dark) {
  :root {
    --ci-accent: #52a8ff;
    --ci-surface: #101010;
    --ci-elevated: #1a1a1a;
    --ci-text: #ededed;
    --ci-muted: #a1a1a1;
    --ci-border: #2e2e2e;
    --ci-hover: rgba(255, 255, 255, 0.08);
    --ci-added: #4ade80;
    --ci-removed: #f87171;
    --ci-shadow: 0 1px 2px rgba(0, 0, 0, 0.4), 0 12px 32px rgba(0, 0, 0, 0.5);
  }
}

body[data-copy-ink-editing] [data-copy-field] {
  outline: 1px dashed transparent;
  outline-offset: 2px;
  border-radius: 4px;
  transition: outline-color 120ms ease, background-color 120ms ease;
  cursor: pointer;
}

body[data-copy-ink-editing] [data-copy-field]:hover,
body[data-copy-ink-editing] [data-copy-field][data-ci-active] {
  outline: 1px solid var(--ci-accent);
  background-color: color-mix(in srgb, var(--ci-accent) 8%, transparent);
}

body[data-copy-ink-editing] [data-copy-field][data-copy-locked='true'] {
  cursor: not-allowed;
}

body[data-copy-ink-editing] [data-copy-field][data-copy-locked='true']:hover {
  outline: 1px dashed var(--ci-muted);
  background-color: transparent;
}

body[data-copy-ink-editing] [data-copy-field][data-copy-empty='true'] {
  display: inline-block;
  min-width: 6ch;
  padding: 0 0.4em;
  outline: 1px dashed var(--ci-muted);
  color: var(--ci-muted);
  font-style: italic;
  opacity: 0.85;
}

body[data-copy-ink-editing] [data-copy-field][data-ci-dirty] {
  outline: 1px solid var(--ci-added);
  background-color: color-mix(in srgb, var(--ci-added) 10%, transparent);
}

/* Modifier held: the next click goes to the page, so stop advertising edits. */
body[data-copy-ink-editing][data-copy-ink-follow] [data-copy-field] {
  cursor: auto;
}

body[data-copy-ink-editing][data-copy-ink-follow] [data-copy-field]:hover {
  outline-color: transparent;
  background-color: transparent;
}

.ci-root {
  position: fixed;
  inset: 0;
  z-index: 2147483000;
  pointer-events: none;
  font: 13px/1.5 ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  letter-spacing: -0.005em;
  color: var(--ci-text);
  color-scheme: light dark;
  -webkit-font-smoothing: antialiased;
}

.ci-root * { box-sizing: border-box; }
.ci-root button { font: inherit; }
.ci-root svg { flex: none; }

.ci-panel, .ci-popover, .ci-toolbar {
  pointer-events: auto;
  background: var(--ci-surface);
  border: 1px solid var(--ci-border);
  border-radius: var(--ci-radius);
  box-shadow: var(--ci-shadow);
}

.ci-toolbar {
  position: absolute;
  left: 50%;
  bottom: 20px;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 2px;
  padding: 5px;
  border-radius: 999px;
  max-width: calc(100vw - 24px);
  background: color-mix(in srgb, var(--ci-surface) 92%, transparent);
  backdrop-filter: saturate(180%) blur(12px);
  -webkit-backdrop-filter: saturate(180%) blur(12px);
}

.ci-btn {
  appearance: none;
  border: 0;
  background: transparent;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 11px;
  border-radius: 999px;
  color: var(--ci-muted);
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease, border-color 120ms ease;
}

.ci-btn:hover:not(:disabled) { background: var(--ci-hover); color: var(--ci-text); }
.ci-btn:disabled { opacity: 0.4; cursor: default; }
.ci-btn[aria-pressed='true'] { background: var(--ci-hover); color: var(--ci-text); }
.ci-btn:focus-visible { outline: 2px solid var(--ci-accent); outline-offset: 2px; }

.ci-btn-primary {
  background: var(--ci-text);
  color: var(--ci-surface);
}

.ci-btn-primary:hover:not(:disabled) { background: var(--ci-muted); color: var(--ci-surface); }

.ci-badge {
  padding: 2px 8px;
  border: 1px solid var(--ci-border);
  border-radius: 999px;
  background: var(--ci-elevated);
  color: var(--ci-text);
  font-weight: 500;
  font-size: 12px;
}

.ci-btn:disabled .ci-badge {
  border-color: transparent;
  background: transparent;
  color: var(--ci-muted);
}

.ci-toolbar .ci-select {
  width: auto;
  padding: 6px 8px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--ci-muted);
  font-weight: 500;
}

.ci-toolbar .ci-select:hover { background: var(--ci-hover); color: var(--ci-text); }

.ci-sep {
  width: 1px;
  height: 20px;
  align-self: center;
  background: var(--ci-border);
  margin: 0 4px;
}

.ci-modes {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  padding: 2px;
  border-radius: 999px;
  background: var(--ci-elevated);
}

.ci-modes .ci-btn { padding: 4px 10px; }

.ci-modes .ci-btn[aria-pressed='true'] {
  background: var(--ci-surface);
  color: var(--ci-text);
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.08);
}

.ci-panel {
  position: absolute;
  left: 50%;
  bottom: 76px;
  transform: translateX(-50%);
  width: min(560px, calc(100vw - 24px));
  max-height: min(70vh, 620px);
  overflow: auto;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.ci-panel-wide { width: min(720px, calc(100vw - 24px)); }

.ci-panel h2 {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.01em;
}

.ci-content {
  display: grid;
  grid-template-columns: minmax(0, 190px) minmax(0, 1fr);
  gap: 12px;
  align-items: start;
}

@media (max-width: 620px) {
  .ci-content { grid-template-columns: minmax(0, 1fr); }
}

.ci-pane {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  max-height: min(44vh, 340px);
  overflow: auto;
}

.ci-pane-title {
  margin: 0;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--ci-muted);
}

.ci-link {
  appearance: none;
  flex: 1;
  min-width: 0;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--ci-text);
  font: inherit;
  text-align: left;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  cursor: pointer;
}

.ci-link:hover { color: var(--ci-accent); }
.ci-link:focus-visible { outline: 2px solid var(--ci-accent); outline-offset: 2px; }

.ci-link[aria-current='page'], .ci-link[aria-pressed='true'] {
  color: var(--ci-accent);
  font-weight: 600;
}

.ci-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  border: 1px solid var(--ci-border);
  border-radius: var(--ci-radius-sm);
  overflow: hidden;
}

.ci-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  border: 0;
  border-bottom: 1px solid var(--ci-border);
  border-radius: 0;
  transition: background-color 120ms ease;
}

.ci-row:hover { background: var(--ci-elevated); }
.ci-list .ci-row:last-child { border-bottom: 0; }
.ci-list .ci-empty { padding: 10px; }

.ci-row-main {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  color: var(--ci-text);
}

.ci-row .ci-btn {
  padding: 4px 9px;
  border: 1px solid var(--ci-border);
  border-radius: 6px;
  background: var(--ci-surface);
  color: var(--ci-text);
  font-size: 12px;
}

.ci-row .ci-btn:hover:not(:disabled) { background: var(--ci-elevated); }

.ci-tag {
  padding: 2px 6px;
  border: 1px solid var(--ci-border);
  border-radius: 5px;
  background: var(--ci-elevated);
  color: var(--ci-muted);
  font-size: 11px;
}

.ci-popover {
  position: absolute;
  width: min(420px, calc(100vw - 24px));
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.ci-popover-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
}

.ci-label { font-weight: 600; color: var(--ci-text); }
.ci-meta { color: var(--ci-muted); font-size: 12px; }

.ci-input, .ci-textarea, .ci-select {
  width: 100%;
  padding: 8px 10px;
  border: 1px solid var(--ci-border);
  border-radius: var(--ci-radius-sm);
  background: var(--ci-surface);
  color: var(--ci-text);
  font: inherit;
  transition: border-color 120ms ease, box-shadow 120ms ease;
}

.ci-textarea {
  min-height: 160px;
  resize: vertical;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12.5px;
}

.ci-input:focus, .ci-textarea:focus, .ci-select:focus {
  outline: 2px solid transparent;
  outline-offset: 2px;
  border-color: var(--ci-accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--ci-accent) 20%, transparent);
}

.ci-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

.ci-actions .ci-btn {
  padding: 6px 12px;
  border: 1px solid var(--ci-border);
  border-radius: var(--ci-radius-sm);
  background: var(--ci-surface);
  color: var(--ci-text);
}

.ci-actions .ci-btn:hover:not(:disabled) { background: var(--ci-elevated); }

.ci-actions .ci-btn-primary {
  border-color: var(--ci-text);
  background: var(--ci-text);
  color: var(--ci-surface);
}

.ci-actions .ci-btn-primary:hover:not(:disabled) {
  border-color: var(--ci-muted);
  background: var(--ci-muted);
  color: var(--ci-surface);
}

.ci-diff { display: flex; flex-direction: column; gap: 4px; margin-top: 8px; }

.ci-diff-before, .ci-diff-after {
  padding: 6px 9px;
  border-radius: 6px;
  border-left: 2px solid transparent;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  white-space: pre-wrap;
  word-break: break-word;
}

.ci-diff-before {
  border-left-color: var(--ci-removed);
  background: color-mix(in srgb, var(--ci-removed) 10%, transparent);
  text-decoration: line-through;
  color: var(--ci-muted);
}

.ci-diff-after {
  border-left-color: var(--ci-added);
  background: color-mix(in srgb, var(--ci-added) 12%, transparent);
}

.ci-empty { color: var(--ci-muted); font-style: italic; }
.ci-error { color: var(--ci-removed); }
.ci-note { color: var(--ci-muted); font-size: 12px; }
`

/** Injects the stylesheet once per document. */
export function injectStyles(doc: Document = document): void {
  if (doc.getElementById(STYLE_ELEMENT_ID)) return

  const style = doc.createElement('style')
  style.id = STYLE_ELEMENT_ID
  style.textContent = EDITOR_CSS
  doc.head.appendChild(style)
}

export function removeStyles(doc: Document = document): void {
  doc.getElementById(STYLE_ELEMENT_ID)?.remove()
}
