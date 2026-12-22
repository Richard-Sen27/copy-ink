import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CopyInkConfig } from '../../src/config/index.js'
import { resolveConfig } from '../../src/config/resolve.js'
import { localiseSchema, optionsOf } from '../../src/core/fields.js'
import { Copy } from '../../src/index.js'
import { getOptions } from '../../src/server/options.js'
import { resetRuntime } from '../../src/server/runtime.js'
import { baseConfig, createTestRuntime, render } from '../helpers/runtime.js'

afterEach(() => {
  resetRuntime()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

const level = {
  type: 'select',
  options: [{ value: 'easy', label: 'Easy', labels: { de: 'Leicht' } }, { value: 'hard', label: 'Hard' }, 'odd'],
} as const

const config: CopyInkConfig = {
  ...baseConfig,
  pages: {
    '': {
      fields: {
        level,
        levels: { ...level, multiple: true },
        dates: { type: 'list', of: { fields: { level } } },
        tags: { type: 'list', of: level },
      },
    },
  },
}

const files = {
  'site/content/_index.yml':
    'price: 1250\nday: "2026-12-24"\nlevel: easy\nlevels: [easy, hard]\ndates:\n  - level: hard\n',
}
const setup = (options = {}) => createTestRuntime({ files, config, ...options })

describe('<Copy format>', () => {
  it('shows a visitor the text and nothing around it', async () => {
    setup()
    expect(await render(<Copy field="price" format={(price: number) => `€${price.toFixed(2)}`} />)).toBe('€1250.00')
  })

  it('knows the language that was asked for', async () => {
    setup()
    expect(
      await render(<Copy field="price" locale="de" format={(price, { locale }) => price.toLocaleString(locale)} />),
    ).toBe('1.250')
  })

  it('marks the anchor, so the editor leaves the text alone', async () => {
    setup({ editing: true })
    expect(await render(<Copy field="price" format={(price) => `€${price}`} />)).toMatch(
      /data-copy-kind="text"[^>]*data-copy-formatted="true"[^>]*>€1250</,
    )
    expect(await render(<Copy field="price" />)).not.toContain('data-copy-formatted')
  })

  it('turns a list into text and keeps it editable as a list', async () => {
    const format = (values: readonly string[]) => values.join(' + ')
    setup()
    expect(await render(<Copy field="levels" format={format} />)).toBe('easy + hard')

    setup({ editing: true })
    expect(await render(<Copy field="levels" format={format} />)).toContain('data-copy-kind="list"')
  })

  it('is not asked about a field without a value', async () => {
    const format = vi.fn(() => 'never')
    setup()
    expect(await render(<Copy field="absent" format={format} />)).toBe('')
    setup({ editing: true })
    expect(await render(<Copy field="absent" format={format} />)).toContain('data-copy-empty="true"')
    expect(format).not.toHaveBeenCalled()
  })

  it('shows the value itself when it fails on a live page or in the editor', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    const format = (): string => { throw new RangeError('Invalid time value') }

    setup()
    await expect(Copy({ field: 'day', format })).rejects.toThrow('Invalid time value')

    setup({ editing: true })
    expect(await render(<Copy field="day" format={format} />)).toContain('>2026-12-24<')

    vi.stubEnv('NODE_ENV', 'production')
    setup()
    expect(await render(<Copy field="day" format={format} />)).toBe('2026-12-24')
    expect(log).toHaveBeenCalledTimes(2)
  })
})

describe('getOptions', () => {
  it('labels stored values in the language asked for', async () => {
    setup()
    const de = await getOptions({ scope: '', field: 'level', locale: 'de' })

    expect(de.options).toEqual([
      { value: 'easy', label: 'Leicht' }, { value: 'hard', label: 'Hard' }, { value: 'odd', label: 'odd' },
    ])
    expect(de.label(['easy', 'hard', 'gone'])).toBe('Leicht, Hard, gone')
    expect(de.label(undefined)).toBe('')
    expect(await render(<Copy field="level" format={de.label} />)).toBe('Leicht')
  })

  it('finds a field inside a list, and one in a collection', async () => {
    setup()
    for (const field of ['dates.level', 'tags', 'levels']) {
      expect((await getOptions({ scope: '', field, locale: 'de' })).label('easy')).toBe('Leicht')
    }
    expect((await getOptions({ collection: 'posts', field: 'status', locale: 'en' })).label('live')).toBe('live')
  })

  it('says so when there is no such select', async () => {
    setup()
    await expect(getOptions({ scope: '', field: 'price', locale: 'en' })).rejects.toThrow(/not declared as a select/)
    await expect(getOptions({ collection: 'posts', field: 'title', locale: 'en' })).rejects.toThrow(/collection "posts"/)
  })
})

describe('labels in other languages', () => {
  it('reach the editor as plain labels, however deep the field is', () => {
    const schema = localiseSchema({ type: 'list', of: { fields: { inner: { type: 'list', of: level } } } }, 'de')
    expect(JSON.stringify(schema)).toContain('Leicht')
    expect(JSON.stringify(schema)).not.toContain('labels')
    expect(optionsOf(level)[0]).toHaveProperty('labels')
  })

  it('must be for a language the site has', () => {
    const wrong = { type: 'select', options: [{ value: 'a', label: 'A', labels: { dk: 'A' } }] } as const
    expect(() => resolveConfig({ ...config, pages: { about: { fields: { list: { type: 'list', of: { fields: { wrong } } } } } } }))
      .toThrow(/"about.list.wrong" has labels for "dk"/)
  })
})
