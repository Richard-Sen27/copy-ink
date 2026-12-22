/** On top of the kit: what only the review and the item form need. */
export const SESSION_CSS = `
.ci-review { display: flex; flex-direction: column; gap: 24px; }
.ci-review-group > header { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; padding-bottom: 8px; }
.ci-review-group > header h3 { font-size: 14px; font-weight: 600; overflow-wrap: anywhere; }
.ci-review-group > header a { margin-inline-start: auto; font-size: 13px; }
.ci-review-rows { border: 1px solid var(--ci-line); border-radius: var(--ci-radius); }
.ci-review-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 12px; padding: 12px 8px 14px 14px; }
.ci-review-row + .ci-review-row { border-top: 1px solid var(--ci-line); }
.ci-review-what { align-self: center; font-weight: 500; overflow-wrap: anywhere; }
.ci-review-actions { display: flex; gap: 2px; }
.ci-review-body { grid-column: 1 / -1; min-width: 0; padding-inline-end: 6px; }
.ci-review-body > .ci-field-error { margin-top: 8px; }

.ci-diff { white-space: pre-wrap; overflow-wrap: anywhere; }
.ci-diff ins { padding: 1px 2px; border-radius: 3px; background: var(--ci-success-soft); color: var(--ci-success); text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 3px; }
.ci-diff del { padding: 1px 2px; border-radius: 3px; background: var(--ci-danger-soft); color: var(--ci-danger); }
.ci-quiet { color: var(--ci-muted); }
.ci-changes-list { display: flex; flex-direction: column; gap: 8px; }
.ci-changes-list > li { display: flex; align-items: baseline; gap: 10px; min-width: 0; }
.ci-changes-list > li > :last-child { min-width: 0; overflow-wrap: anywhere; }
.ci-shots { display: flex; flex-wrap: wrap; gap: 12px; }
.ci-shots figure { margin: 0; }
.ci-shots figcaption { margin-bottom: 5px; color: var(--ci-muted); font-size: 12px; }
.ci-shots .ci-shot { width: 148px; height: 100px; }

.ci-versions { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 12px; }
.ci-version { display: flex; flex-direction: column; gap: 8px; min-width: 0; padding: 12px; border: 1px solid var(--ci-line); border-radius: var(--ci-radius); }
.ci-version h4 { margin: 0; color: var(--ci-muted); font-size: 12px; font-weight: 500; }
.ci-version-value { flex: 1; max-height: 180px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; }
.ci-version .ci-btn { align-self: flex-start; }
.ci-warn { display: flex; gap: 10px; padding: 12px 14px; border-radius: var(--ci-radius); background: var(--ci-warning-soft); }
.ci-warn > .ci-icon { margin-top: 2px; color: var(--ci-warning); }
.ci-warn strong { display: block; font-weight: 600; }

.ci-foot-note { flex: 1 1 200px; align-self: center; color: var(--ci-muted); font-size: 13px; }

.ci-item { display: flex; flex-direction: column; gap: 22px; }
.ci-item-settings { display: flex; flex-direction: column; gap: 18px; padding-top: 20px; border-top: 1px solid var(--ci-line); }
.ci-item-foot { position: sticky; bottom: -20px; z-index: 2; display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px; margin: 0 -20px -20px; padding: 12px 20px; border-top: 1px solid var(--ci-line); background: var(--ci-raised); }
.ci-borrowed { display: flex; align-items: center; gap: 6px; margin-top: 6px; color: var(--ci-warning); font-size: 13px; }
`
