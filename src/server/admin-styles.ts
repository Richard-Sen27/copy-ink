/**
 * The one screen drawn outside a shadow root, since it has to work before any
 * script runs. The id outranks what a site says about links and headings, and
 * `revert` takes back what is left of it. The host's header and footer are
 * covered rather than hidden: they belong to the layout, not to this page.
 */
export const ADMIN_CSS = `
#copy-ink-admin {
  --bg: #ffffff; --text: #171717; --muted: #5c5c5c; --line: #e8e8e8; --accent: #0062d6;
  --danger: #b42318; --danger-soft: #fef3f2;
  all: initial;
  color-scheme: light;
  position: fixed;
  inset: 0;
  z-index: 2147482000;
  display: block;
  overflow: auto;
  background: var(--bg);
  color: var(--text);
  font: 15px/1.55 ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  -webkit-font-smoothing: antialiased;
}
@media (prefers-color-scheme: dark) {
  #copy-ink-admin {
    --bg: #0e0e0e; --text: #ededed; --muted: #a6a6a6; --line: #2a2a2a; --accent: #6cb2ff;
    --danger: #ff938a; --danger-soft: #331512;
    color-scheme: dark;
  }
}
#copy-ink-admin :is(main, div, h1, p, a, strong, code, span) { all: revert; box-sizing: border-box; font: inherit; color: inherit; letter-spacing: normal; text-transform: none; margin: 0; }
#copy-ink-admin style, #copy-ink-admin title { display: none; }
#copy-ink-admin main { min-height: 100%; display: grid; place-items: center; padding: 32px 24px; background: none; max-width: none; width: auto; }
#copy-ink-admin .card { width: 100%; max-width: 360px; display: flex; flex-direction: column; }
#copy-ink-admin h1 { font-size: 24px; line-height: 1.25; font-weight: 600; letter-spacing: -0.02em; text-wrap: balance; }
#copy-ink-admin p { margin-top: 8px; color: var(--muted); text-wrap: pretty; }
#copy-ink-admin code { font: 13px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; color: var(--text); }
#copy-ink-admin .problem { margin-top: 20px; padding: 12px 14px; border-radius: 8px; background: var(--danger-soft); }
#copy-ink-admin .problem strong { display: block; font-weight: 600; color: var(--danger); }
#copy-ink-admin a.button { display: flex; align-items: center; justify-content: center; gap: 9px; min-height: 44px; margin-top: 24px; padding: 0 16px; border-radius: 8px; background: var(--text); color: var(--bg); font-weight: 500; text-decoration: none; }
#copy-ink-admin a.button:hover { background: color-mix(in srgb, var(--text) 84%, var(--bg)); }
#copy-ink-admin a:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
#copy-ink-admin p.note { margin-top: 12px; font-size: 13px; text-align: center; }
#copy-ink-admin a.back { align-self: center; margin-top: 28px; padding: 6px 10px; border-radius: 6px; color: var(--muted); font-size: 14px; text-decoration: none; }
#copy-ink-admin a.back:hover { color: var(--text); text-decoration: underline; text-underline-offset: 3px; }
#copy-ink-admin .wait { display: flex; align-items: center; gap: 10px; color: var(--muted); }
#copy-ink-admin .spinner { width: 15px; height: 15px; border: 2px solid currentColor; border-right-color: transparent; border-radius: 50%; animation: copy-ink-spin 700ms linear infinite; }
@keyframes copy-ink-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { #copy-ink-admin .spinner { animation-duration: 2s; } }
`
