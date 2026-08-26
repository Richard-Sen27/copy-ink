// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from 'vitest'
import { EDITOR_CONTAINER_ID, mountEditor } from '../../src/editor/mount.js'
import { STYLE_ELEMENT_ID, injectStyles, removeStyles } from '../../src/editor/styles.js'
import type { EditorBootConfig } from '../../src/editor/types.js'

const boot: EditorBootConfig = {
  apiPath: '/api/copy-ink',
  adminPath: '/admin',
  locales: ['en'],
  defaultLocale: 'en',
  locale: 'en',
  scope: '',
  user: { login: 'jane', name: 'Jane', email: 'jane@example.com', avatarUrl: null },
  collections: [],
  mirrorBases: { en: 'content' },
  allowedHosts: [],
  maxUploadBytes: 1024,
  baseSha: null,
}

afterEach(() => {
  document.body.innerHTML = ''
  removeStyles()
})

describe('injectStyles', () => {
  it('injects the stylesheet exactly once', () => {
    injectStyles()
    injectStyles()

    expect(document.querySelectorAll(`#${STYLE_ELEMENT_ID}`)).toHaveLength(1)
    expect(document.getElementById(STYLE_ELEMENT_ID)?.textContent).toContain('.ci-toolbar')
  })

  it('scopes every rule to editor chrome or a copy-ink anchor', () => {
    injectStyles()
    const css = document.getElementById(STYLE_ELEMENT_ID)!.textContent!.replace(/\/\*[\s\S]*?\*\//g, '')

    for (const rule of css.split('}')) {
      const selector = rule.split('{')[0]?.trim()
      if (!selector || selector.startsWith('@') || selector === '') continue

      // Nothing may restyle the host site's own elements.
      expect(
        selector
          .split(',')
          .every(
            (part) =>
              part.includes('.ci-') || part.includes('data-copy') || part.trim().startsWith(':root'),
          ),
      ).toBe(true)
    }
  })
})

describe('mountEditor', () => {
  it('creates its own container and stylesheet', () => {
    const unmount = mountEditor(boot)

    expect(document.getElementById(EDITOR_CONTAINER_ID)).not.toBeNull()
    expect(document.getElementById(STYLE_ELEMENT_ID)).not.toBeNull()

    unmount()
  })

  it('tears everything down on unmount', () => {
    mountEditor(boot)()

    expect(document.getElementById(EDITOR_CONTAINER_ID)).toBeNull()
    expect(document.getElementById(STYLE_ELEMENT_ID)).toBeNull()
    expect(document.body.getAttribute('data-copy-ink-editing')).toBeNull()
  })

  it('is idempotent, so a second load cannot mount two editors', () => {
    const unmount = mountEditor(boot)
    mountEditor(boot)

    expect(document.querySelectorAll(`#${EDITOR_CONTAINER_ID}`)).toHaveLength(1)
    unmount()
  })
})
