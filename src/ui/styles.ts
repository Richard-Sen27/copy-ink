const LIGHT = `
  --ci-bg: #ffffff;
  --ci-subtle: #fafafa;
  --ci-raised: #ffffff;
  --ci-text: #171717;
  --ci-muted: #5c5c5c;
  --ci-line: #e8e8e8;
  --ci-control: #8f8f8f;
  --ci-hover: rgba(0, 0, 0, 0.045);
  --ci-press: rgba(0, 0, 0, 0.08);
  --ci-accent: #0062d6;
  --ci-accent-soft: #eef5ff;
  --ci-danger: #b42318;
  --ci-danger-soft: #fef3f2;
  --ci-success: #14693f;
  --ci-success-soft: #edf8f1;
  --ci-warning: #855400;
  --ci-warning-soft: #fdf6e7;
  --ci-backdrop: rgba(0, 0, 0, 0.36);
  --ci-shadow: 0 0 0 1px rgba(0, 0, 0, 0.07), 0 2px 4px rgba(0, 0, 0, 0.04), 0 12px 32px rgba(0, 0, 0, 0.12);
  color-scheme: light;
`

const DARK = `
  --ci-bg: #0e0e0e;
  --ci-subtle: #161616;
  --ci-raised: #181818;
  --ci-text: #ededed;
  --ci-muted: #a6a6a6;
  --ci-line: #2a2a2a;
  --ci-control: #757575;
  --ci-hover: rgba(255, 255, 255, 0.07);
  --ci-press: rgba(255, 255, 255, 0.12);
  --ci-accent: #6cb2ff;
  --ci-accent-soft: #11243a;
  --ci-danger: #ff938a;
  --ci-danger-soft: #331512;
  --ci-success: #6fd6a0;
  --ci-success-soft: #10291c;
  --ci-warning: #eec06a;
  --ci-warning-soft: #2e220d;
  --ci-backdrop: rgba(0, 0, 0, 0.62);
  --ci-shadow: 0 0 0 1px rgba(255, 255, 255, 0.11), 0 12px 32px rgba(0, 0, 0, 0.6);
  color-scheme: dark;
`

/**
 * Lives inside a shadow root, so class names cannot collide with the host site
 * and the host's `button { … }` cannot reach in. Sizes are in px on purpose:
 * `rem` would follow the host's root font size, which many sites set to 62.5%.
 *
 * Tokens sit on `.ci-ui` rather than `:host`, because a page's own rules win
 * over `:host` for the host element.
 */
export const UI_CSS = `
.ci-ui {
  ${LIGHT}
  --ci-size: 36px;
  --ci-size-sm: 30px;
  --ci-field-font: 14px;
  --ci-radius: 8px;
  --ci-mono: ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, monospace;
  color: var(--ci-text);
  font: 14px/1.5 ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  -webkit-font-smoothing: antialiased;
  text-align: start;
}

@media (prefers-color-scheme: dark) {
  .ci-ui:not([data-theme='light']) { ${DARK} }
}

.ci-ui[data-theme='dark'] { ${DARK} }

@media (pointer: coarse) {
  /* 16px is the threshold below which iOS zooms the page on focus. */
  .ci-ui { --ci-size: 44px; --ci-size-sm: 44px; --ci-field-font: 16px; }
}

.ci-ui *, .ci-ui *::before, .ci-ui *::after { box-sizing: border-box; }
/* :where, so that any class below outranks these resets. */
:where(.ci-ui) :is(h1, h2, h3, p, ul, ol) { margin: 0; padding: 0; }
:where(.ci-ui) :is(ul, ol) { list-style: none; }
:where(.ci-ui) :is(button, input, select, textarea) { font: inherit; color: inherit; margin: 0; }
:where(.ci-ui) a { color: var(--ci-accent); text-underline-offset: 2px; }
.ci-ui [hidden] { display: none !important; }

.ci-ui :focus-visible { outline: 2px solid var(--ci-accent); outline-offset: 2px; }
.ci-ui [tabindex='-1']:focus-visible { outline: none; }

.ci-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}

.ci-icon { flex: none; display: block; }

/* ---------------------------------------------------------------- buttons -- */

.ci-btn {
  appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  color: inherit;
  min-height: var(--ci-size);
  padding: 0 14px;
  border: 1px solid transparent;
  border-radius: var(--ci-radius);
  background: transparent;
  font-weight: 500;
  line-height: 1.25;
  text-decoration: none;
  white-space: nowrap;
  cursor: pointer;
  user-select: none;
  transition: background-color 100ms ease, border-color 100ms ease;
}

.ci-btn[data-size='sm'] { min-height: var(--ci-size-sm); padding: 0 10px; font-size: 13px; }
.ci-btn[data-variant='secondary'] { border-color: var(--ci-control); background: var(--ci-raised); }
.ci-btn[data-variant='primary'] { background: var(--ci-text); color: var(--ci-bg); }
.ci-btn[data-variant='danger'] { background: var(--ci-danger); color: var(--ci-bg); }

.ci-btn:not([data-variant='primary'], [data-variant='danger'], :disabled, [aria-disabled='true']):hover { background-color: var(--ci-hover); }
.ci-btn:not([data-variant='primary'], [data-variant='danger'], :disabled, [aria-disabled='true']):active,
.ci-btn[data-variant='ghost'][aria-pressed='true'],
.ci-btn[data-variant='ghost'][aria-expanded='true'] { background-color: var(--ci-press); }
.ci-btn[data-variant='primary']:not(:disabled, [aria-disabled='true']):hover { background: color-mix(in srgb, var(--ci-text) 84%, var(--ci-bg)); }
.ci-btn[data-variant='danger']:not(:disabled, [aria-disabled='true']):hover { background: color-mix(in srgb, var(--ci-danger) 88%, #000); }
.ci-btn:disabled, .ci-btn[aria-disabled='true'] { cursor: default; opacity: 0.42; }
.ci-btn[aria-busy='true'] { opacity: 1; cursor: progress; }

.ci-btn[data-icon-only] { width: var(--ci-size); padding: 0; flex: none; }
.ci-btn[data-icon-only][data-size='sm'] { width: var(--ci-size-sm); }
.ci-btn[data-icon-only][data-variant='ghost'] { color: var(--ci-muted); }
.ci-btn[data-icon-only][data-variant='ghost']:hover, .ci-btn[data-icon-only][aria-pressed='true'] { color: var(--ci-text); }

.ci-spinner {
  width: 14px;
  height: 14px;
  flex: none;
  border: 2px solid currentColor;
  border-right-color: transparent;
  border-radius: 50%;
  animation: ci-spin 700ms linear infinite;
}

/* --------------------------------------------------------------- overlays -- */

.ci-overlay {
  position: fixed;
  inset: 0;
  z-index: 10;
  display: flex;
  padding: 24px;
  background: var(--ci-backdrop);
  animation: ci-fade 120ms ease;
}

.ci-overlay[data-placement='center'] { align-items: center; justify-content: center; }
.ci-overlay[data-placement='right'] { justify-content: flex-end; padding: 0; }
.ci-overlay[data-placement='left'] { justify-content: flex-start; padding: 0; }
.ci-overlay[data-placement='bottom'] { align-items: flex-end; justify-content: center; padding: 0; }

.ci-overlay[data-see-through] { background: transparent; }

.ci-dialog {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 560px;
  max-height: 100%;
  border-radius: 12px;
  background: var(--ci-raised);
  box-shadow: var(--ci-shadow);
  animation: ci-rise 160ms cubic-bezier(0.2, 0.8, 0.2, 1);
}

.ci-dialog[data-size='sm'] { max-width: 420px; }
.ci-dialog[data-size='lg'] { max-width: 820px; }
[data-placement='right'] > .ci-dialog, [data-placement='left'] > .ci-dialog { height: 100%; border-radius: 0; animation-name: ci-slide-end; }
[data-placement='left'] > .ci-dialog { animation-name: ci-slide-start; }
[data-placement='bottom'] > .ci-dialog { max-height: min(88dvh, 100% - 8px); border-radius: 14px 14px 0 0; animation-name: ci-slide-up; padding-bottom: env(safe-area-inset-bottom); }

.ci-dialog-head { display: flex; align-items: flex-start; gap: 12px; padding: 18px 14px 14px 20px; }
.ci-dialog-title { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.ci-dialog-title h2 { font-size: 16px; font-weight: 600; line-height: 1.35; letter-spacing: -0.01em; }
.ci-dialog-title p { margin-top: 4px; color: var(--ci-muted); }
.ci-dialog-head .ci-btn { margin: -5px 0; }
.ci-dialog-body { flex: 1; min-height: 0; overflow: auto; overscroll-behavior: contain; padding: 4px 20px 20px; }
.ci-dialog-foot { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; padding: 12px 20px; border-top: 1px solid var(--ci-line); }
[data-role='alertdialog'] .ci-dialog-foot { border-top: 0; padding: 6px 20px 20px; }

@media (max-width: 560px) {
  .ci-overlay[data-placement='center'] { align-items: flex-end; padding: 0; }
  .ci-overlay[data-placement='center'] > .ci-dialog { max-width: none; max-height: min(92dvh, 100% - 8px); border-radius: 14px 14px 0 0; animation-name: ci-slide-up; padding-bottom: env(safe-area-inset-bottom); }
  [data-role='alertdialog'] .ci-dialog-foot .ci-btn { flex: 1; }
}

[data-see-through][data-placement='bottom'] > .ci-dialog { max-height: min(72dvh, 100% - 8px); }

.ci-popover {
  position: fixed;
  z-index: 10;
  width: min(380px, calc(100vw - 16px));
  max-height: calc(100dvh - 16px);
  overflow: auto;
  padding: 14px;
  border-radius: 12px;
  background: var(--ci-raised);
  box-shadow: var(--ci-shadow);
  animation: ci-fade 90ms ease;
}

.ci-popover[data-size='sm'] { width: auto; padding: 4px; border-radius: 10px; }

.ci-menu {
  position: fixed;
  z-index: 20;
  min-width: 184px;
  max-width: min(320px, calc(100vw - 16px));
  max-height: calc(100dvh - 16px);
  overflow: auto;
  padding: 4px;
  border-radius: 10px;
  background: var(--ci-raised);
  box-shadow: var(--ci-shadow);
  animation: ci-fade 90ms ease;
}

.ci-menu-item {
  appearance: none;
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 34px;
  padding: 5px 10px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: inherit;
  text-align: start;
  text-decoration: none;
  cursor: pointer;
}

.ci-menu-item > .ci-icon { color: var(--ci-muted); }
.ci-ui .ci-menu-item:focus { background: var(--ci-hover); outline: 2px solid var(--ci-accent); outline-offset: -2px; }
.ci-ui .ci-menu-item:focus:not(:focus-visible) { outline: none; }
.ci-menu-item[aria-disabled='true'] { opacity: 0.42; cursor: default; }
.ci-ui .ci-menu-item[data-danger], .ci-menu-item[data-danger] > .ci-icon { color: var(--ci-danger); }
.ci-menu-sep { height: 1px; margin: 4px; background: var(--ci-line); }

@media (pointer: coarse) { .ci-menu-item { min-height: 44px; } }

/* ----------------------------------------------------------------- toasts -- */

.ci-toasts {
  position: fixed;
  z-index: 30;
  inset-inline: 0;
  bottom: calc(var(--ci-toast-offset, 20px) + env(safe-area-inset-bottom));
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 0 12px;
  pointer-events: none;
}

/* A dialog on a phone has its buttons at the bottom, and a message on top of
   them would hide the way on. */
@media (max-width: 560px) {
  .ci-ui:has(.ci-overlay) .ci-toasts { top: calc(12px + env(safe-area-inset-top)); bottom: auto; }
}

.ci-toast {
  display: flex;
  align-items: center;
  gap: 10px;
  max-width: 480px;
  min-height: 44px;
  padding: 5px 6px 5px 14px;
  border-radius: 10px;
  background: var(--ci-raised);
  box-shadow: var(--ci-shadow);
  pointer-events: auto;
  animation: ci-rise 160ms cubic-bezier(0.2, 0.8, 0.2, 1);
}

.ci-toast p { flex: 1; padding: 4px 0; overflow-wrap: anywhere; }
.ci-toast[data-tone='success'] > .ci-icon { color: var(--ci-success); }
.ci-toast[data-tone='error'] > .ci-icon { color: var(--ci-danger); }

/* ----------------------------------------------------------------- basics -- */

.ci-tag {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 1px 7px;
  border: 1px solid var(--ci-line);
  border-radius: 6px;
  background: var(--ci-subtle);
  color: var(--ci-muted);
  font-size: 12px;
  font-weight: 500;
  line-height: 18px;
  white-space: nowrap;
}

.ci-tag[data-tone='info'] { border-color: transparent; background: var(--ci-accent-soft); color: var(--ci-accent); }
.ci-tag[data-tone='success'] { border-color: transparent; background: var(--ci-success-soft); color: var(--ci-success); }
.ci-tag[data-tone='warning'] { border-color: transparent; background: var(--ci-warning-soft); color: var(--ci-warning); }
.ci-tag[data-tone='danger'] { border-color: transparent; background: var(--ci-danger-soft); color: var(--ci-danger); }

.ci-tabs { display: flex; gap: 20px; overflow-x: auto; border-bottom: 1px solid var(--ci-line); scrollbar-width: none; }

.ci-tab {
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: calc(var(--ci-size) + 4px);
  padding: 0;
  border: 0;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--ci-muted);
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
}

.ci-ui .ci-tab:hover, .ci-ui .ci-tab[aria-selected='true'] { color: var(--ci-text); }
.ci-tab[aria-selected='true'] { border-bottom-color: var(--ci-text); }
.ci-ui .ci-tab:focus-visible { outline-offset: -2px; border-radius: 4px; }
.ci-tab-count { color: var(--ci-muted); font-size: 12px; font-variant-numeric: tabular-nums; }
.ci-tabpanel { padding-top: 16px; }

.ci-search { position: relative; }
.ci-search > .ci-icon { position: absolute; left: 11px; top: 50%; translate: 0 -50%; color: var(--ci-muted); pointer-events: none; }
.ci-search .ci-input { padding-inline: 34px; }
.ci-search input::-webkit-search-cancel-button { display: none; }
.ci-search .ci-btn { position: absolute; right: 0; top: 50%; translate: 0 -50%; }

.ci-empty { display: flex; flex-direction: column; align-items: center; gap: 4px; padding: 40px 20px; text-align: center; }
.ci-empty > .ci-icon { margin-bottom: 8px; color: var(--ci-muted); }
.ci-empty h3 { font-size: 14px; font-weight: 600; }
.ci-empty p { max-width: 44ch; color: var(--ci-muted); }
.ci-empty .ci-btn { margin-top: 14px; }

.ci-skeleton { display: flex; flex-direction: column; gap: 12px; }
.ci-skeleton i { height: 12px; border-radius: 4px; background: var(--ci-press); animation: ci-pulse 1.4s ease-in-out infinite; }

.ci-notice { display: flex; gap: 10px; align-items: flex-start; padding: 10px 12px; border-radius: var(--ci-radius); background: var(--ci-danger-soft); overflow-wrap: anywhere; }
.ci-notice > .ci-icon { margin-top: 2px; color: var(--ci-danger); }
.ci-notice > div { flex: 1; min-width: 0; }
.ci-notice strong { display: block; font-weight: 600; }
.ci-notice .ci-btn { margin: 8px 0 2px; }

.ci-table { width: 100%; border-collapse: collapse; }
.ci-table th { padding: 8px 12px; border-bottom: 1px solid var(--ci-line); color: var(--ci-muted); font-size: 12px; font-weight: 500; text-align: start; white-space: nowrap; }
.ci-table td { height: 48px; padding: 6px 12px; border-bottom: 1px solid var(--ci-line); }
.ci-table tbody tr:hover { background: var(--ci-subtle); }

/* ----------------------------------------------------------------- fields -- */

.ci-form { display: flex; flex-direction: column; gap: 22px; }
.ci-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.ci-field-head { display: flex; align-items: baseline; gap: 8px; }
.ci-field-label { font-weight: 500; overflow-wrap: anywhere; }
.ci-field-note { margin-inline-start: auto; color: var(--ci-muted); font-size: 12px; white-space: nowrap; }
.ci-field-hint { color: var(--ci-muted); font-size: 13px; line-height: 1.45; }
.ci-field-error { display: flex; gap: 6px; color: var(--ci-danger); font-size: 13px; line-height: 1.45; }
.ci-field-error .ci-icon { margin-top: 2px; }

.ci-input {
  appearance: none;
  display: block;
  width: 100%;
  min-height: var(--ci-size);
  padding: calc((var(--ci-size) - 22px) / 2) 11px;
  border: 1px solid var(--ci-control);
  border-radius: var(--ci-radius);
  background: var(--ci-bg);
  transition: border-color 100ms ease;
}

.ci-ui .ci-input { font-size: var(--ci-field-font); line-height: 20px; }
.ci-ui .ci-input::placeholder { color: var(--ci-muted); opacity: 1; }
.ci-input:hover:not(:disabled) { border-color: var(--ci-text); }
.ci-ui .ci-input:focus { outline: 2px solid var(--ci-accent); outline-offset: -1px; border-color: var(--ci-accent); }
.ci-input[aria-invalid='true'] { border-color: var(--ci-danger); }
.ci-input:disabled { background: var(--ci-subtle); border-color: var(--ci-line); color: var(--ci-muted); -webkit-text-fill-color: var(--ci-muted); opacity: 1; cursor: not-allowed; }
textarea.ci-input { resize: none; overflow: hidden; field-sizing: content; }
textarea.ci-input[data-multiline] { min-height: 78px; }
input[type='date'].ci-input { max-width: 200px; }
.ci-input[data-number] { max-width: 200px; font-variant-numeric: tabular-nums; }

.ci-select { position: relative; }
.ci-select .ci-input { padding-inline-end: 34px; text-overflow: ellipsis; }
.ci-select > .ci-icon { position: absolute; right: 11px; top: 50%; translate: 0 -50%; color: var(--ci-muted); pointer-events: none; }

.ci-options { display: flex; flex-wrap: wrap; gap: 2px 20px; }
.ci-option { display: flex; align-items: center; gap: 9px; min-height: var(--ci-size-sm); cursor: pointer; }
.ci-option input, .ci-check { width: 16px; height: 16px; accent-color: var(--ci-text); }
.ci-option:has(input:disabled) { color: var(--ci-muted); cursor: not-allowed; }

.ci-switch {
  appearance: none;
  position: relative;
  flex: none;
  width: 36px;
  height: 22px;
  padding: 0;
  border: 0;
  border-radius: 11px;
  background: var(--ci-control);
  cursor: pointer;
  transition: background-color 120ms ease;
}

/* The track stays small; what a finger hits does not have to. */
.ci-switch::after { content: ''; position: absolute; inset: -11px -6px; }
.ci-switch::before { content: ''; position: absolute; top: 3px; left: 3px; width: 16px; height: 16px; border-radius: 50%; background: #fff; transition: translate 120ms ease; }
.ci-switch[aria-checked='true'] { background: var(--ci-accent); }
.ci-switch[aria-checked='true']::before { translate: 14px 0; }
.ci-ui[data-theme='dark'] .ci-switch[aria-checked='true']::before { background: #0e0e0e; }
.ci-switch:disabled { opacity: 0.42; cursor: not-allowed; }
.ci-switch-row { display: flex; align-items: center; gap: 12px; min-height: var(--ci-size-sm); }
.ci-switch-row label { cursor: pointer; }

@media (prefers-color-scheme: dark) {
  .ci-ui:not([data-theme='light']) .ci-switch[aria-checked='true']::before { background: #0e0e0e; }
}

/* -------------------------------------------------------------- rich text -- */

.ci-rich { container-type: inline-size; border: 1px solid var(--ci-control); border-radius: var(--ci-radius); background: var(--ci-bg); }
.ci-rich:hover:not([data-disabled]) { border-color: var(--ci-text); }
.ci-rich:has(textarea:focus, .ci-rich-text:focus) { outline: 2px solid var(--ci-accent); outline-offset: -1px; border-color: var(--ci-accent); }
.ci-rich[data-invalid] { border-color: var(--ci-danger); }
.ci-rich[data-disabled] { border-color: var(--ci-line); background: var(--ci-subtle); }

.ci-rich-head { position: sticky; top: 0; z-index: 1; border-radius: var(--ci-radius) var(--ci-radius) 0 0; background: var(--ci-bg); }
.ci-dialog-body .ci-rich-head { top: -4px; }
.ci-rich[data-disabled] .ci-rich-head { background: var(--ci-subtle); }
.ci-rich-bar { display: flex; align-items: flex-start; padding: 3px; border-bottom: 1px solid var(--ci-line); }
.ci-rich-tools [data-words] { padding-inline: 8px; }
.ci-rich-tools { display: flex; flex: 1; flex-wrap: wrap; min-width: 0; }
.ci-rich-tools .ci-btn:focus-visible { outline-offset: -2px; }
.ci-rich-sep { flex: none; width: 1px; margin: 7px 4px; background: var(--ci-line); }
.ci-rich-panes { display: grid; }
.ci-ui .ci-rich textarea { display: block; width: 100%; min-height: 180px; max-height: 60vh; padding: 12px 14px; border: 0; outline: 0; background: transparent; resize: none; overflow: auto; font-size: var(--ci-field-font); line-height: 1.65; field-sizing: content; }
.ci-rich textarea:disabled { color: var(--ci-muted); -webkit-text-fill-color: var(--ci-muted); }
.ci-rich-panes .ci-prose { display: none; }

/* Room for both: the client sees the result while typing, no switching. */
@container (min-width: 680px) {
  .ci-rich-panes { grid-template-columns: 1fr 1fr; }
  .ci-ui .ci-rich-panes .ci-prose { display: block; }
  .ci-rich-panes .ci-prose { border-inline-start: 1px solid var(--ci-line); }
}

.ci-link-form { display: grid; grid-template-columns: 1fr 1fr auto; gap: 10px; align-items: end; padding: 12px; border-bottom: 1px solid var(--ci-line); background: var(--ci-subtle); }
.ci-link-form .ci-field { gap: 4px; }
.ci-link-form .ci-field-label { font-size: 13px; }
.ci-link-actions { display: flex; flex-wrap: wrap; gap: 6px; }
.ci-image .ci-link-actions { gap: 0 2px; margin: -4px 0 0 -10px; }
.ci-link-form .ci-field-error { grid-column: 1 / -1; }
@container (max-width: 560px) {
  .ci-ui .ci-rich-sep { display: none; }
  .ci-ui .ci-rich-tools [data-words] { padding-inline: 4px; }
  .ci-ui .ci-rich-tools .ci-btn[data-icon-only] { width: 28px; }
  .ci-ui .ci-rich-toggle { padding-inline: 6px; }
}
@container (max-width: 480px) {
  /* Two rows of buttons instead of three, with the switch at the end. */
  .ci-ui .ci-rich-tools { display: contents; }
  .ci-ui .ci-rich-bar { flex-wrap: wrap; }
  .ci-ui [data-tool='code'] > .ci-btn { display: none; }
  .ci-ui .ci-rich-tools .ci-btn[data-icon-only] { width: 41px; }
  .ci-ui .ci-rich-toggle { margin-inline-start: auto; }
  .ci-ui .ci-rich-context { flex-wrap: nowrap; overflow-x: auto; }
  .ci-ui .ci-rich-context > .ci-btn { flex: none; }
  /* The page scrolls already. A second scroller inside it traps the finger. */
  .ci-ui .ci-rich-text, .ci-ui .ci-rich textarea { max-height: none; }
}
@container (max-width: 560px) { .ci-link-form { grid-template-columns: 1fr; } }

.ci-prose { min-height: 180px; max-height: 60vh; overflow: auto; padding: 12px 14px; font-size: 14px; line-height: 1.65; overflow-wrap: anywhere; }
.ci-prose > * + * { margin-top: 0.8em !important; }
.ci-prose h1, .ci-prose h2 { font-size: 19px; line-height: 1.3; letter-spacing: -0.01em; }
.ci-prose h3, .ci-prose h4, .ci-prose h5, .ci-prose h6 { font-size: 15.5px; line-height: 1.35; }
.ci-prose ul { list-style: disc; padding-inline-start: 1.4em; }
.ci-prose ol { list-style: decimal; padding-inline-start: 1.5em; }
.ci-prose blockquote { margin: 0; padding-inline-start: 14px; border-inline-start: 2px solid var(--ci-control); color: var(--ci-muted); }
.ci-prose strong { font-weight: 650; }
.ci-prose em { font-style: italic; }
.ci-prose a { color: var(--ci-accent); text-decoration: underline; text-underline-offset: 2px; }
.ci-prose code { padding: 1px 4px; border-radius: 4px; background: var(--ci-subtle); font: 0.92em/1.5 ui-monospace, SFMono-Regular, Menlo, monospace; }
.ci-prose pre { overflow-x: auto; padding: 10px 12px; border-radius: 6px; background: var(--ci-subtle); }
.ci-prose pre code { padding: 0; background: none; }
.ci-prose hr { height: 1px; border: 0; background: var(--ci-line); }
.ci-prose table { width: 100%; border-collapse: collapse; }
.ci-prose th, .ci-prose td { padding: 6px 10px; border: 1px solid var(--ci-line); text-align: start; vertical-align: top; }
.ci-prose th { background: var(--ci-subtle); font-weight: 600; }
.ci-prose [align='center'] { text-align: center; }
.ci-prose [align='right'] { text-align: end; }
.ci-prose-empty { color: var(--ci-muted); }

.ci-rich-context { display: flex; flex-wrap: wrap; align-items: center; gap: 2px; padding: 2px 4px; border-bottom: 1px solid var(--ci-line); background: var(--ci-subtle); }
.ci-rich-address { flex: 0 1 auto; min-width: 0; overflow: hidden; padding-inline-start: 10px; color: var(--ci-muted); font-size: 13px; text-overflow: ellipsis; white-space: nowrap; }
.ci-ui .ci-rich-text { position: relative; outline: 0; font-size: var(--ci-field-font); white-space: pre-wrap; cursor: text; user-select: text; -webkit-user-select: text; }
.ci-rich-text[aria-disabled] { color: var(--ci-muted); cursor: default; }
.ci-rich-text a { cursor: text; }
.ci-rich-text li > * + * { margin-top: 0.3em !important; }
.ci-rich-text td, .ci-rich-text th { min-width: 3em; }
.ci-rich-text[data-empty]::before { content: attr(data-placeholder); position: absolute; color: var(--ci-muted); pointer-events: none; }
.ci-object { padding: 1px 6px; border-radius: 4px; background: var(--ci-subtle); color: var(--ci-muted); font-size: 0.86em; }
.ci-rule { padding: 8px 0; cursor: default; }
.ci-protected { position: relative; padding: 10px 12px; border: 1px dashed var(--ci-control); border-radius: 6px; cursor: default; white-space: normal; }
.ci-protected-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 10px; margin-top: 8px; color: var(--ci-muted); font-size: 12.5px; }
.ci-protected-action { min-height: 28px; padding: 0 4px; border: 0; background: none; color: var(--ci-text); font: inherit; text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }
[aria-disabled] .ci-protected-action { display: none; }
.ci-rich-text [data-selected] { outline: 2px solid var(--ci-accent); outline-offset: 2px; border-radius: 6px; }
@media (pointer: coarse) { .ci-protected-action { min-height: 44px; } }

/* ------------------------------------------------------------------ image -- */

.ci-image { display: flex; flex-direction: column; gap: 12px; }
.ci-image-shots { display: flex; flex-wrap: wrap; gap: 12px; }
.ci-image-shots figure { margin: 0; min-width: 0; }
.ci-image-shots figcaption { margin-top: 5px; color: var(--ci-muted); font-size: 12px; }
.ci-shot { display: grid; place-items: center; width: 176px; height: 120px; overflow: hidden; border: 1px solid var(--ci-line); border-radius: var(--ci-radius); background: var(--ci-subtle); color: var(--ci-muted); font-size: 12px; }
.ci-shot img { display: block; width: 100%; height: 100%; object-fit: contain; }
[data-old] .ci-shot { opacity: 0.55; }

.ci-drop { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; padding: 10px 12px; border: 1px dashed var(--ci-control); border-radius: var(--ci-radius); }
.ci-drop[data-empty] { flex-direction: column; justify-content: center; min-height: 132px; text-align: center; }
.ci-drop[data-over] { border: 1px solid var(--ci-accent); background: var(--ci-accent-soft); }
.ci-drop p { color: var(--ci-muted); font-size: 13px; }
.ci-drop[data-invalid] { border-color: var(--ci-danger); }
@media (pointer: coarse) { .ci-drop-hint { display: none; } }

.ci-inline { display: flex; gap: 8px; align-items: end; }
.ci-inline > .ci-field { flex: 1; }

/* ------------------------------------------------------------------- list -- */

.ci-list { container-type: inline-size; }
.ci-rows { border: 1px solid var(--ci-line); border-radius: var(--ci-radius); background: var(--ci-bg); }
.ci-rows:empty { display: none; }
.ci-row { position: relative; background: var(--ci-bg); }
.ci-row:first-child { border-top-left-radius: 7px; border-top-right-radius: 7px; }
.ci-row:last-child { border-bottom-left-radius: 7px; border-bottom-right-radius: 7px; }
.ci-row + .ci-row { border-top: 1px solid var(--ci-line); }
.ci-row[data-shifting] { transition: transform 140ms ease; }
.ci-row[data-dragging] { z-index: 1; border-radius: var(--ci-radius); box-shadow: var(--ci-shadow); }
.ci-row-head { display: flex; align-items: center; gap: 2px; padding: 5px 5px 5px 2px; min-height: 46px; }
.ci-row[data-value-row] > .ci-row-head { align-items: flex-start; }
.ci-row-main { flex: 1; min-width: 0; }
.ci-row-main > .ci-field { padding-inline-end: 6px; }

.ci-grip { display: grid; place-items: center; flex: none; width: 26px; height: var(--ci-size); color: var(--ci-muted); cursor: grab; touch-action: none; }
[data-dragging] .ci-grip { cursor: grabbing; }
.ci-grip[data-off] { visibility: hidden; width: 10px; }

.ci-row-toggle { appearance: none; display: flex; align-items: center; gap: 8px; width: 100%; min-height: var(--ci-size); padding: 0 6px 0 2px; border: 0; border-radius: 6px; background: transparent; text-align: start; cursor: pointer; }
.ci-row-toggle > .ci-icon { color: var(--ci-muted); transition: rotate 120ms ease; }
.ci-row-toggle[aria-expanded='true'] > .ci-icon { rotate: 90deg; }
.ci-row-title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
.ci-row-title[data-blank] { color: var(--ci-muted); font-weight: 400; }
.ci-row-body { display: flex; flex-direction: column; gap: 18px; padding: 6px 16px 20px 34px; }
.ci-list-foot { display: flex; align-items: center; gap: 12px; margin-top: 8px; }
.ci-list-foot .ci-field-hint { margin: 0; }

@container (max-width: 480px) {
  .ci-ui .ci-row-move { display: none; }
  .ci-row-body { padding-inline: 14px; }
}

@keyframes ci-spin { to { rotate: 360deg; } }
@keyframes ci-fade { from { opacity: 0; } }
@keyframes ci-pulse { 50% { opacity: 0.45; } }
@keyframes ci-rise { from { opacity: 0; translate: 0 8px; } }
@keyframes ci-slide-up { from { translate: 0 32px; opacity: 0; } }
@keyframes ci-slide-end { from { translate: 32px 0; opacity: 0; } }
@keyframes ci-slide-start { from { translate: -32px 0; opacity: 0; } }

@media (prefers-reduced-motion: reduce) {
  .ci-ui *, .ci-ui *::before, .ci-ui *::after { animation-duration: 1ms !important; transition-duration: 1ms !important; }
  .ci-ui .ci-spinner { animation-duration: 2s !important; }
}

@media (forced-colors: active) {
  .ci-switch, .ci-toast, .ci-menu, .ci-dialog, .ci-popover { border: 1px solid CanvasText; }
  .ci-switch::before { background: CanvasText; }
}
`

/**
 * Constructed stylesheets are exempt from a host's `style-src` policy, where an
 * injected `<style>` without its nonce would be dropped. The element remains
 * for browsers that lack them.
 */
export function adoptStyles(root: ShadowRoot, css: string = UI_CSS): void {
  try {
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(css)
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, sheet]
  } catch {
    const style = root.ownerDocument.createElement('style')
    style.textContent = css
    root.appendChild(style)
  }
}
