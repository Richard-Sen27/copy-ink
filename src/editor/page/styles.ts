/**
 * The only CSS that reaches the host page. Every rule needs both the switch on
 * `<html>` and an attribute of ours, so it cannot restyle anything else, and it
 * is adopted as a constructed sheet, which a strict `style-src` allows.
 *
 * `!important` throughout: a site's own `a span { outline: 0 }` must not make
 * its text look as if it could not be edited.
 */
export const EDITING_ATTRIBUTE = 'data-copy-ink-editing'
export const STATE_ATTRIBUTES = [
  'data-ci-dirty',
  'data-ci-active',
  'data-ci-hover',
  'data-ci-placeholder',
  'data-ci-rich',
  'data-ci-removed',
] as const

const on = `[${EDITING_ATTRIBUTE}]`

export const PAGE_CSS = `
[data-ci-rich] > :not([data-ci-preview]) { display: none !important; }
[data-ci-preview] { display: contents !important; }
img[data-ci-preview] { display: block !important; max-width: 100% !important; height: auto !important; }
[data-ci-removed] { opacity: 0.25 !important; }

[data-ci-placeholder] { display: inline-block !important; min-width: 6ch !important; }
[data-ci-placeholder]::before { content: attr(data-ci-placeholder) !important; opacity: 0.62 !important; font-style: normal !important; }
:root:not(${on}) [data-ci-placeholder] { display: none !important; }

${on} [data-copy-field]:not([data-copy-locked]) {
  cursor: pointer !important;
  outline: 1px dashed color-mix(in srgb, currentColor 30%, transparent) !important;
  outline-offset: 3px !important;
  transition: outline-color 120ms ease !important;
}

/* Pictures tend to fill a frame that crops them, and an outline outside with it. */
${on} img[data-copy-field]:not([data-copy-locked]) { outline-offset: -3px !important; }

${on} [data-copy-field][data-ci-dirty]:not([data-copy-locked]) { outline: 1.5px solid #c27a00 !important; }

@media (hover: hover) {
  ${on} [data-copy-field]:not([data-copy-locked]):hover { outline: 2px solid #2f7df6 !important; }
}

${on} [data-copy-field][data-ci-active]:not([data-copy-locked]),
${on} [data-copy-field][data-ci-hover]:not([data-copy-locked]),
${on} [data-copy-field]:not([data-copy-locked]):focus-visible { outline: 2px solid #2f7df6 !important; }
`
