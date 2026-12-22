/**
 * Only what the studio adds to the shared kit: the frame, the table and the
 * forms' layout. Colours, sizes and controls come from `src/ui`.
 */
export const STUDIO_CSS = `
.st-app { position: fixed; inset: 0; display: grid; grid-template-columns: 264px minmax(0, 1fr); background: var(--ci-bg); }
.st-skip { position: absolute; z-index: 5; top: 8px; left: 8px; padding: 8px 14px; border-radius: var(--ci-radius); background: var(--ci-text); translate: 0 -80px; }
.ci-ui .st-skip { color: var(--ci-bg); }
.st-skip:focus { translate: 0 0; }

/* ------------------------------------------------------------- navigation -- */

.st-side { min-height: 0; border-inline-end: 1px solid var(--ci-line); background: var(--ci-subtle); }
.st-side-wait { padding: 28px 20px; }
.st-nav { display: flex; flex-direction: column; height: 100%; }
.st-site { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; padding: 17px 18px 13px; text-decoration: none; }
.ci-ui .st-site { color: var(--ci-text); }
.st-site > span { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.st-site small { display: flex; flex: none; align-items: center; gap: 4px; color: var(--ci-muted); font-size: 12.5px; }
.st-site:hover small { color: var(--ci-text); text-decoration: underline; text-underline-offset: 3px; }
.st-nav-scroll { flex: 1; min-height: 0; overflow: auto; overscroll-behavior: contain; padding: 4px 10px 24px; }
.st-nav-scroll h2 { padding: 22px 8px 6px; color: var(--ci-muted); font-size: 12px; font-weight: 500; }
.st-nav-scroll .ci-search { margin: 2px 0 8px; }
.st-nav footer { display: flex; flex-direction: column; align-items: stretch; padding: 8px 10px calc(8px + env(safe-area-inset-bottom)); border-top: 1px solid var(--ci-line); }
.st-nav footer .ci-btn { justify-content: flex-start; padding: 0 8px; font-weight: 400; overflow: hidden; }
.st-nav footer .ci-btn > .ci-icon:last-child { margin-inline-start: auto; color: var(--ci-muted); }

.st-link { display: flex; flex: 1; align-items: center; gap: 9px; min-width: 0; min-height: 32px; padding: 4px 8px; border-radius: 6px; text-decoration: none; }
.ci-ui .st-link { color: var(--ci-text); }
.st-link > .ci-icon { color: var(--ci-muted); }
.st-link:hover { background: var(--ci-hover); }
.st-link[aria-current] { background: var(--ci-press); font-weight: 500; }
.ci-ui .st-link:focus-visible { outline-offset: -2px; }
.st-link-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.st-link-count { color: var(--ci-muted); font-size: 12px; font-weight: 400; font-variant-numeric: tabular-nums; }
.st-dot { flex: none; width: 7px; height: 7px; border-radius: 50%; background: var(--ci-accent); }
.st-node { display: flex; align-items: center; }
.st-twist { appearance: none; display: grid; place-items: center; flex: none; width: 25px; height: 32px; padding: 0; border: 0; border-radius: 5px; background: none; color: var(--ci-muted); }
button.st-twist { cursor: pointer; }
button.st-twist:hover { color: var(--ci-text); }
.st-twist .ci-icon { transition: rotate 120ms ease; }
.st-twist[aria-expanded='true'] .ci-icon { rotate: 90deg; }
.st-folder { padding: 4px 8px; color: var(--ci-muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.st-none { padding: 4px 8px; color: var(--ci-muted); font-size: 13px; }
@media (pointer: coarse) { .st-link, .st-twist { min-height: 44px; } .st-twist { width: 32px; } }

[data-placement='left'] > .ci-dialog:has(.st-nav) { max-width: min(320px, 88vw); }
[data-placement='left'] > .ci-dialog:has(.st-nav) .ci-dialog-body { padding: 0; overflow: hidden; }

/* ------------------------------------------------------------------ frame -- */

.st-main { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
.st-top { display: flex; flex: none; align-items: center; gap: 12px; height: 56px; padding: 0 20px; border-bottom: 1px solid var(--ci-line); }
.ci-ui .st-burger { display: none; }
.st-where { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; opacity: 0; transition: opacity 120ms ease; }
.st-where[data-shown] { opacity: 1; }
.st-saved { display: flex; align-items: center; justify-content: flex-end; gap: 6px; flex: 1; min-width: 0; color: var(--ci-muted); font-size: 13px; }
.st-saved[data-status='unsaved'] { color: var(--ci-danger); }
.st-saved span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.st-count { display: inline-grid; place-items: center; min-width: 20px; height: 20px; margin-inline-end: -5px; padding: 0 6px; border-radius: 10px; background: color-mix(in srgb, var(--ci-bg) 22%, transparent); font-size: 12px; font-variant-numeric: tabular-nums; }
.st-scroll { flex: 1; min-height: 0; overflow: auto; overscroll-behavior: contain; scroll-padding: 84px 0 40px; }
.st-scroll:has(.st-item .ci-item-foot) { scroll-padding-bottom: 100px; }
.ci-ui .st-scroll:focus-visible { outline: none; }
.st-banner { max-width: 1160px; margin: 20px auto 0; padding: 0 40px; }

.st-page { max-width: 800px; margin: 0 auto; padding: 36px 40px 120px; }
.st-page.st-wide { max-width: 1240px; }
.st-page[data-outline] { max-width: 1080px; }
.st-page h1 { font-size: 24px; font-weight: 600; line-height: 1.25; letter-spacing: -0.02em; text-wrap: balance; overflow-wrap: anywhere; }
.ci-ui .st-page h1:focus-visible { outline: none; }
.st-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 20px; margin-bottom: 24px; }
.st-head > div { min-width: 0; }
.st-head p { margin-top: 3px; color: var(--ci-muted); overflow-wrap: anywhere; }
.st-head > .ci-btn { flex: none; margin-top: -2px; color: var(--ci-text); }
.st-tags { display: flex; flex-wrap: wrap; gap: 6px; }
.st-head .st-tags { margin-top: 8px; }
.st-tags:empty { display: none; }

.st-tools { position: sticky; top: 0; z-index: 3; display: flex; flex-wrap: wrap; align-items: center; gap: 10px 16px; min-height: 56px; margin: 0 -8px; padding: 10px 8px; background: var(--ci-bg); }
.st-columns { padding-top: 12px; }
.st-tools > .ci-search { flex: 0 1 280px; min-width: 180px; }
.st-order, .st-jump { margin-inline-start: auto; }
.st-hint { padding: 2px 0 10px; color: var(--ci-muted); font-size: 13px; }
.st-textlink { appearance: none; padding: 0; border: 0; background: none; text-decoration: underline; text-underline-offset: 3px; cursor: pointer; }
.ci-ui .st-textlink { color: var(--ci-text); }

.st-filter { display: flex; gap: 2px; overflow-x: auto; scrollbar-width: none; }
.st-filter button { appearance: none; flex: none; min-height: var(--ci-size-sm); padding: 0 10px; border: 0; border-radius: 6px; background: none; cursor: pointer; }
.ci-ui .st-filter button { color: var(--ci-muted); font-size: 13px; font-weight: 500; }
.st-filter button span { margin-inline-start: 3px; font-weight: 400; font-variant-numeric: tabular-nums; }
.st-filter button:hover { background: var(--ci-hover); }
.ci-ui .st-filter button[aria-pressed='true'] { background: var(--ci-press); color: var(--ci-text); }
.ci-ui .st-filter button:focus-visible { outline-offset: -2px; }

/* --------------------------------------------------------------- overview -- */

.st-find .ci-search > .ci-icon { left: 15px; }
.ci-ui .st-find .ci-input { min-height: 48px; padding-inline: 42px; border-radius: 10px; font-size: 16px; }
.st-find .ci-btn { right: 7px; }
.st-block { margin-top: 36px; }
.st-block h2 { margin-bottom: 6px; font-size: 14px; font-weight: 600; }
.st-lines { border-top: 1px solid var(--ci-line); }
.st-line { display: flex; align-items: center; gap: 10px; border-bottom: 1px solid var(--ci-line); }
.st-line:hover { background: var(--ci-subtle); }
.st-line > a { display: flex; flex: 1; align-items: center; gap: 11px; min-width: 0; min-height: 46px; padding: 6px 4px; text-decoration: none; }
.ci-ui .st-line > a { color: var(--ci-text); }
.st-line > a > .ci-icon { color: var(--ci-muted); }
.st-line-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.st-line-detail { flex: none; margin-inline-start: auto; padding-inline-start: 12px; color: var(--ci-muted); font-size: 13px; font-variant-numeric: tabular-nums; }
.st-more { margin-top: 10px; color: var(--ci-muted); font-size: 13px; }

.st-found { margin: 22px 0 10px; color: var(--ci-muted); font-size: 13px; }
.st-results { margin-bottom: 24px; }
.st-results > li { padding: 10px 0 12px; border-top: 1px solid var(--ci-line); }
.st-results a { display: flex; gap: 10px; margin: 0 -10px; padding: 6px 10px; border-radius: 7px; text-decoration: none; }
.ci-ui .st-results a { color: var(--ci-text); }
.st-results a:hover { background: var(--ci-hover); }
.st-result-place { align-items: baseline; }
.st-result-place strong { font-weight: 600; min-width: 0; overflow-wrap: anywhere; }
.st-result-place > span { color: var(--ci-muted); font-size: 13px; }
.st-result-label { flex: 0 0 150px; color: var(--ci-muted); overflow-wrap: anywhere; }
.st-result-text { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.st-result-text em { color: var(--ci-muted); font-style: normal; }
.ci-ui mark { border-radius: 3px; background: rgba(255, 196, 0, 0.36); color: inherit; padding: 1px 0; }

/* ------------------------------------------------------------------- form -- */

.st-columns { display: flex; align-items: flex-start; gap: 56px; }
.st-form { flex: 1; min-width: 0; max-width: 720px; }
.st-form > section + section { margin-top: 44px; padding-top: 32px; border-top: 1px solid var(--ci-line); }
.st-form h2 { margin-bottom: 18px; font-size: 17px; font-weight: 600; letter-spacing: -0.01em; }
.st-group + .st-group { margin-top: 30px; }
.st-form h3 { margin-bottom: 12px; color: var(--ci-muted); font-size: 13px; font-weight: 500; }
.st-field { position: relative; border-radius: var(--ci-radius); }
.st-field[data-changed]::before { content: ''; position: absolute; inset: 0 auto 0 -16px; width: 3px; border-radius: 2px; background: var(--ci-accent); }
.st-field[data-found] { animation: st-found 1.8s ease; }
@keyframes st-found { 0%, 60% { box-shadow: 0 0 0 8px var(--ci-accent-soft); background: var(--ci-accent-soft); } 100% { box-shadow: 0 0 0 8px transparent; } }
.st-field-state { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-height: var(--ci-size-sm); margin-top: 6px; color: var(--ci-muted); font-size: 13px; }

.st-outline { position: sticky; top: 76px; flex: 0 0 200px; max-height: calc(100dvh - 160px); overflow: auto; padding: 2px; }
.st-outline ul { border-inline-start: 1px solid var(--ci-line); }
.st-outline button { appearance: none; display: flex; align-items: center; gap: 8px; width: 100%; margin-inline-start: -1px; padding: 5px 12px; border: 0; border-inline-start: 1px solid transparent; background: none; text-align: start; cursor: pointer; }
.ci-ui .st-outline button { color: var(--ci-muted); font-size: 13px; }
.ci-ui .st-outline button:hover { color: var(--ci-text); }
.ci-ui .st-outline button[aria-current] { border-color: var(--ci-text); color: var(--ci-text); }
.st-jump { display: none; }

.st-crumb { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 30px; margin: -12px 0 12px; }
.st-crumb a { display: inline-flex; align-items: center; gap: 6px; padding: 4px 0; text-decoration: none; }
.ci-ui .st-crumb a { color: var(--ci-muted); }
.ci-ui .st-crumb a:hover { color: var(--ci-text); }
.st-pager { display: flex; align-items: center; color: var(--ci-muted); font-size: 13px; font-variant-numeric: tabular-nums; }
.st-pager > span { margin-inline-end: 6px; }
.st-flip .ci-icon { rotate: 180deg; }

/* The shared form was made for a drawer, whose padding its footer reaches into. */
.st-page.st-item { padding-bottom: 0; }
.st-item .ci-item-foot { bottom: 0; margin-bottom: 0; background: var(--ci-bg); }
/* Messages stay above the buttons of the form. */
.ci-ui:has(.st-item) { --ci-toast-offset: 80px; }
.st-item .ci-item > [data-found] { border-radius: var(--ci-radius); animation: st-found 1.8s ease; }

/* ------------------------------------------------------------------ table -- */

.st-bulk { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.st-bulk strong { margin-inline-end: 8px; font-weight: 500; font-variant-numeric: tabular-nums; }

.st-table th { position: sticky; top: 56px; z-index: 2; background: var(--ci-bg); }
.st-table th, .st-table td { padding-inline: 10px; }
.st-table tbody tr { cursor: pointer; background: var(--ci-bg); }
.st-table tbody tr[data-chosen] { background: var(--ci-accent-soft); }
.st-table tbody tr[data-deleted] { cursor: default; color: var(--ci-muted); }
.st-table td { height: 56px; }
.st-table .st-check { width: 36px; padding: 0; }
.st-check label { display: grid; place-items: center; width: 36px; min-height: 40px; cursor: pointer; }
.ci-check { margin: 0; }
.st-title > div { display: flex; align-items: center; gap: 12px; min-width: 0; }
.st-name { min-width: 0; font-weight: 500; overflow-wrap: anywhere; }
.st-name > a, .st-name > s { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; text-decoration: none; }
.st-name > s { text-decoration: line-through; }
.ci-ui .st-name > a { color: var(--ci-text); }
tr:hover .st-name > a { text-decoration: underline; text-decoration-color: var(--ci-control); }
.st-under { display: none; margin-top: 1px; color: var(--ci-muted); font-size: 13px; font-weight: 400; }
.st-table td.st-status { white-space: nowrap; }
.st-status .ci-tag + .ci-tag { margin-inline-start: 6px; }
.st-table .st-detail { max-width: 200px; color: var(--ci-muted); }
td.st-detail > span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
td.st-detail[data-number] { font-variant-numeric: tabular-nums; }
.st-table .st-actions { width: 48px; padding-inline: 0; text-align: end; }
.st-thumb { display: grid; place-items: center; flex: none; width: 52px; height: 38px; overflow: hidden; border-radius: 5px; background: var(--ci-hover); color: var(--ci-muted); }
.st-thumb img { width: 100%; height: 100%; object-fit: cover; }

.st-sort { appearance: none; display: inline-flex; align-items: center; gap: 4px; min-height: 26px; margin: 0 -6px; padding: 0 6px; border: 0; border-radius: 5px; background: none; cursor: pointer; }
.ci-ui .st-sort { color: inherit; }
.ci-ui .st-sort:hover, .ci-ui [aria-sort] .st-sort { color: var(--ci-text); }
.st-sort .ci-icon { opacity: 0; }
.st-sort:hover .ci-icon, .st-sort:focus-visible .ci-icon { opacity: 0.5; }
[aria-sort] .st-sort .ci-icon { opacity: 1; }

.st-title .ci-grip { appearance: none; width: 24px; height: 36px; margin-inline: -4px -6px; padding: 0; border: 0; border-radius: 5px; background: none; }
tr[data-drag='aside'] { transition: transform 140ms ease; }
.st-table tbody tr[data-drag='self'] { position: relative; z-index: 1; background: var(--ci-raised); box-shadow: var(--ci-shadow); cursor: grabbing; }
.st-more-rows { display: grid; place-items: center; padding: 20px; }

/* ---------------------------------------------------------------- narrower -- */

@media (max-width: 1180px) {
  .st-outline { display: none; }
  .st-jump { display: block; }
  .st-page[data-outline] { max-width: 800px; }
  .st-table .st-detail-2 { display: none; }
}

@media (max-width: 960px) {
  .st-app { grid-template-columns: minmax(0, 1fr); }
  .st-side { display: none; }
  .ci-ui .st-burger { display: inline-flex; }
  .st-top { padding: 0 12px; }
  .st-page { padding: 28px 24px 100px; }
  .st-banner { padding: 0 24px; }
}

@media (max-width: 720px) {
  .st-table .st-detail { display: none; }
  .st-under { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
}

@media (max-width: 560px) {
  .st-page { padding: 22px 16px 96px; }
  .st-banner { padding: 0 16px; }
  .st-page h1 { font-size: 21px; }
  .st-tools { gap: 8px; margin: 0 -16px; padding: 8px 16px; }
  .st-tools:not(:has(.st-bulk)) { position: static; }
  .st-tools > .ci-search { flex: 1 1 140px; min-width: 0; }
  .st-tools > .st-filter { order: 1; flex: 1 1 100%; max-width: 100%; }
  .st-bulk { gap: 6px; }
  .st-bulk strong { flex: 1 1 100%; }
  .st-bulk .ci-btn { padding: 0 9px; }
  .st-extra { display: none; }
  .st-table thead { display: none; }
  .st-table, .st-table tbody { display: block; }
  .st-table tr { display: grid; grid-template-columns: 34px minmax(0, 1fr) auto 44px; align-items: center; padding: 8px 0; border-bottom: 1px solid var(--ci-line); }
  .st-table td { height: auto; padding: 0; border: 0; }
  .st-table .st-status { padding-inline: 8px 2px; }
  .st-table .st-status .ci-tag[data-tone='warning'] { display: none; }
  .st-table .st-check { width: auto; }
  .st-thumb { width: 44px; height: 44px; }
  .st-title > div { flex-wrap: wrap; gap: 6px 10px; }
  .st-title .st-name { flex: 1 1 100px; }
  .st-title .ci-tag { order: 3; }
  .st-field[data-changed]::before { inset-inline-start: -10px; }
  .st-results .st-result-field { flex-direction: column; gap: 0; }
  .st-result-label { flex: none; font-size: 13px; }
  .st-line-detail { max-width: 45%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .st-where { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; opacity: 0; transition: opacity 120ms ease; }
  .st-where[data-shown] { opacity: 1; }
  .st-item .ci-item-foot { margin-inline: -16px; padding-inline: 16px; }
  .st-saved:not([data-status='unsaved']) span { display: none; }
}
`
