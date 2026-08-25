export const STYLE_ELEMENT_ID = 'copy-ink-styles'

/**
 * Editor chrome is scoped under `ci-` class names and `[data-copy-*]`
 * attributes, and is injected only after the editor bundle loads — a visitor's
 * page never receives any of it.
 */
export const EDITOR_CSS = `
:root {
  --ci-accent: #2f6feb;
  --ci-surface: #ffffff;
  --ci-text: #14161a;
  --ci-muted: #5b6472;
  --ci-border: #d7dce4;
  --ci-shadow: 0 12px 32px rgba(16, 22, 34, 0.18);
  --ci-radius: 10px;
}

@media (prefers-color-scheme: dark) {
  :root {
    --ci-surface: #171a1f;
    --ci-text: #f2f4f8;
    --ci-muted: #9aa4b2;
    --ci-border: #2c313a;
    --ci-shadow: 0 12px 32px rgba(0, 0, 0, 0.5);
  }
}

body[data-copy-ink-editing] [data-copy-field] {
  outline: 1px dashed transparent;
  outline-offset: 2px;
  border-radius: 3px;
  transition: outline-color 120ms ease, background-color 120ms ease;
  cursor: pointer;
}

body[data-copy-ink-editing] [data-copy-field]:hover,
body[data-copy-ink-editing] [data-copy-field][data-ci-active] {
  outline-color: var(--ci-accent);
  background-color: color-mix(in srgb, var(--ci-accent) 10%, transparent);
}

body[data-copy-ink-editing] [data-copy-field][data-copy-locked='true'] {
  cursor: not-allowed;
}

body[data-copy-ink-editing] [data-copy-field][data-copy-locked='true']:hover {
  outline-color: var(--ci-muted);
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
  outline-color: #1a7f4b;
  background-color: color-mix(in srgb, #1a7f4b 12%, transparent);
}

.ci-root {
  position: fixed;
  inset: 0;
  z-index: 2147483000;
  pointer-events: none;
  font: 14px/1.45 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  color: var(--ci-text);
}

.ci-root * { box-sizing: border-box; }
.ci-root button { font: inherit; }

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
  bottom: 16px;
  transform: translateX(-50%);
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px;
  border-radius: 999px;
  max-width: calc(100vw - 24px);
}

.ci-btn {
  appearance: none;
  border: 0;
  background: transparent;
  color: var(--ci-text);
  padding: 7px 12px;
  border-radius: 999px;
  cursor: pointer;
  white-space: nowrap;
}

.ci-btn:hover:not(:disabled) { background: color-mix(in srgb, var(--ci-text) 8%, transparent); }
.ci-btn:disabled { opacity: 0.45; cursor: default; }
.ci-btn[aria-pressed='true'] { background: color-mix(in srgb, var(--ci-accent) 16%, transparent); }

.ci-btn-primary {
  background: var(--ci-accent);
  color: #fff;
  font-weight: 600;
}

.ci-btn-primary:hover:not(:disabled) { background: color-mix(in srgb, var(--ci-accent) 85%, #000); }

.ci-badge {
  padding: 3px 9px;
  border-radius: 999px;
  background: color-mix(in srgb, var(--ci-accent) 16%, transparent);
  color: var(--ci-accent);
  font-weight: 600;
  font-size: 12px;
}

.ci-sep { width: 1px; align-self: stretch; background: var(--ci-border); margin: 2px 2px; }

.ci-popover {
  position: absolute;
  width: min(420px, calc(100vw - 24px));
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.ci-popover-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 8px;
}

.ci-label { font-weight: 600; }
.ci-meta { color: var(--ci-muted); font-size: 12px; }

.ci-input, .ci-textarea, .ci-select {
  width: 100%;
  padding: 8px 10px;
  border: 1px solid var(--ci-border);
  border-radius: 8px;
  background: var(--ci-surface);
  color: var(--ci-text);
  font: inherit;
}

.ci-textarea { min-height: 160px; resize: vertical; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.ci-input:focus, .ci-textarea:focus, .ci-select:focus { outline: 2px solid var(--ci-accent); outline-offset: -1px; }

.ci-actions { display: flex; justify-content: flex-end; gap: 6px; }

.ci-panel {
  position: absolute;
  left: 50%;
  bottom: 72px;
  transform: translateX(-50%);
  width: min(560px, calc(100vw - 24px));
  max-height: min(70vh, 620px);
  overflow: auto;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.ci-panel h2 { margin: 0; font-size: 15px; }
.ci-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }

.ci-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 7px 9px;
  border: 1px solid var(--ci-border);
  border-radius: 8px;
}

.ci-row-main { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ci-tag { font-size: 11px; padding: 2px 6px; border-radius: 4px; background: var(--ci-border); color: var(--ci-muted); }

.ci-diff { display: flex; flex-direction: column; gap: 3px; }
.ci-diff-before, .ci-diff-after {
  padding: 5px 8px;
  border-radius: 6px;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  white-space: pre-wrap;
  word-break: break-word;
}
.ci-diff-before { background: color-mix(in srgb, #c0392b 14%, transparent); text-decoration: line-through; }
.ci-diff-after { background: color-mix(in srgb, #1a7f4b 16%, transparent); }

.ci-empty { color: var(--ci-muted); font-style: italic; }
.ci-error { color: #c0392b; }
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
