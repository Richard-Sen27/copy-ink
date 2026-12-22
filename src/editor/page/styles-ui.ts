/** Inside our own shadow root: the toolbar, the list frames and the panel. */
export const EDITOR_CSS = `
.ci-ui { --ci-toast-offset: 84px; }
.ci-popover-foot { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; margin-top: 14px; }
.ci-foot-link { align-self: center; margin-inline-end: auto; font-size: 13px; }
.ci-list-note { margin-top: 14px; }
.ci-choice { display: flex; gap: 2px; }

.ci-frame { position: fixed; top: 0; left: 0; z-index: 1; pointer-events: none; border-radius: 6px; outline: 1px dashed color-mix(in srgb, #808080 45%, transparent); }
.ci-frame[data-changed] { outline: 1.5px solid #c27a00; }
.ci-frame[data-lit] { outline: 2px solid #2f7df6; }
.ci-frame .ci-btn { position: absolute; bottom: calc(100% + 4px); left: 0; min-height: 28px; opacity: 0; pointer-events: none; box-shadow: var(--ci-shadow); }
.ci-frame[data-lit] .ci-btn { opacity: 1; }
.ci-frame[data-quiet] .ci-btn { opacity: 0; }
.ci-frame[data-away] { opacity: 0; }

.ci-bar-dock { position: fixed; z-index: 5; inset-inline: 0; bottom: calc(14px + env(safe-area-inset-bottom)); display: flex; justify-content: center; padding: 0 8px; pointer-events: none; }
.ci-bar { display: flex; align-items: center; gap: 4px; min-width: 0; max-width: 100%; padding: 5px; border-radius: 14px; background: var(--ci-raised); box-shadow: var(--ci-shadow); pointer-events: auto; }
.ci-bar > .ci-btn { border-radius: 10px; }
.ci-bar-place { appearance: none; display: flex; align-items: center; gap: 10px; min-width: 0; min-height: 44px; padding: 2px 12px; border: 0; border-radius: 10px; background: transparent; text-align: start; cursor: pointer; }
.ci-bar-place:hover { background: var(--ci-hover); }
.ci-bar-place > .ci-icon { color: var(--ci-muted); }
.ci-bar-place > span { min-width: 0; }
.ci-bar-place strong, .ci-bar-place small { display: block; max-width: 240px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; line-height: 1.35; }
.ci-bar-place strong { font-weight: 600; }
.ci-bar-place small { color: var(--ci-muted); font-size: 12px; font-variant-numeric: tabular-nums; }
.ci-bar-place small[data-tone='warning'] { color: var(--ci-warning); }
.ci-bar-count { min-width: 20px; padding: 0 6px; border-radius: 10px; background: color-mix(in srgb, currentColor 22%, transparent); font-size: 12px; line-height: 20px; text-align: center; font-variant-numeric: tabular-nums; }
.ci-bar-short { display: none; }

@media (max-width: 640px) {
  .ci-bar { width: 100%; }
  .ci-bar-place { flex: 1; padding-inline: 8px; }
  .ci-bar-place > .ci-icon { display: none; }
  .ci-ui .ci-bar-long { display: none; }
  .ci-bar-short { display: inline; }
  .ci-bar > .ci-btn { padding-inline: 12px; }
}

.ci-panel { display: flex; flex-direction: column; gap: 24px; }
.ci-panel-search { position: sticky; top: -4px; z-index: 1; margin: -4px 0 0; padding: 4px 0; background: var(--ci-raised); }
.ci-panel section > header { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: var(--ci-size-sm); margin-bottom: 6px; }
.ci-panel h3 { font-size: 13px; font-weight: 600; color: var(--ci-muted); }
.ci-panel-list > li { display: flex; align-items: center; gap: 4px; border-radius: 8px; }
.ci-panel-list > li:hover { background: var(--ci-hover); }
.ci-panel-row { appearance: none; display: flex; flex: 1; align-items: center; gap: 8px; min-width: 0; min-height: var(--ci-size); padding: 4px 10px; border: 0; border-radius: 8px; background: transparent; color: var(--ci-text); text-align: start; text-decoration: none; cursor: pointer; }
.ci-ui a.ci-panel-row { color: var(--ci-text); }
.ci-panel-row > span:first-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ci-panel-row[data-gone] > span:first-child { color: var(--ci-muted); text-decoration: line-through; }
.ci-panel-row[aria-current] { font-weight: 600; }
.ci-panel-order { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 8px; margin: 2px 0 6px; color: var(--ci-muted); font-size: 13px; }
.ci-panel-order .ci-btn { margin-inline-start: -10px; }
.ci-panel-back { margin: 0 0 12px -10px; }
`
