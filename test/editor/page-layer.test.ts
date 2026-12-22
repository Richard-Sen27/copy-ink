// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PageLayer, visibleRectOf, type OpenRequest, type PageField } from '../../src/editor/page/layer.js'
import type { EditorSession } from '../../src/editor/session/index.js'
import type { FieldValue } from '../../src/core/fields.js'
import { openSession } from '../helpers/session.js'

const anchor = (field: string, kind: string, extra = '') =>
  `data-copy-field="${field}" data-copy-kind="${kind}" data-copy-scope="" data-copy-locale="en" data-copy-mirror="content" ${extra}`

const PAGE = `
  <h1><span ${anchor('hero.title', 'text')}>Hello world</span></h1>
  <a href="/about"><span ${anchor('linked', 'text')}>About</span></a>
  <div id="rich" ${anchor('intro', 'rich')}><p>Some <strong>bold</strong> text</p></div>
  <img ${anchor('hero.image', 'image')} src="/content/old.png" alt="Old" srcset="/x 2x">
  <ul><span ${anchor('tags', 'list')} style="display: contents"><li>one</li><li>two</li></span></ul>
  <span ${anchor('legal', 'text', 'data-copy-locked="true"')}>Fixed</span>
  <span ${anchor('missing', 'text', 'data-copy-empty="true"')}>missing</span>`

let session: EditorSession
let layer: PageLayer
let before: string
const onOpen = vi.fn<(request: OpenRequest) => void>()

const find = (field: string): HTMLElement => document.querySelector(`[data-copy-field="${field}"]`)!
const frame = () => new Promise((resolve) => setTimeout(resolve, 40))
const set = async (field: string, original: FieldValue, after: FieldValue): Promise<void> => {
  const schema = session.fieldInfo('', 'en', field)?.schema ?? { type: 'text' as const }
  session.setValue({ scope: '', locale: 'en', field, before: original, after, schema })
  await frame()
}

beforeEach(async () => {
  document.body.innerHTML = PAGE
  before = document.documentElement.outerHTML
  const host = document.createElement('div')
  session = await openSession()
  onOpen.mockReset()
  layer = new PageLayer({ host, session, onOpen, onLocked: () => {} })
  layer.setMode('edit')
  await frame()
})

afterEach(() => {
  layer.dispose()
  session.close()
})

describe('PageLayer', () => {
  it('shows pending values and leaves no trace once it is gone', async () => {
    await set('hero.title', 'Hello world', 'Hi')
    await set('intro', 'Some **bold** text', '- item')
    await set('hero.image', { _type: 'image', src: 'old.png', alt: 'Old' }, { _type: 'image', src: '/new.png', alt: 'New' })

    expect(find('hero.title').textContent).toBe('Hi')
    expect(document.querySelector('#rich > ul[data-ci-preview]:first-child li')?.textContent).toBe('item')
    // React's own nodes are still there for it to update.
    expect(document.querySelector('#rich > p')).toBeTruthy()
    expect(find('hero.image').getAttribute('src')).toBe('/new.png')
    expect(find('hero.image').hasAttribute('srcset')).toBe(false)

    layer.dispose()
    expect(document.documentElement.outerHTML).toBe(before)
  })

  it('yields to the site rendering the text again, then reverts to that', async () => {
    await set('hero.title', 'Hello world', 'Hi')
    find('hero.title').firstChild!.nodeValue = 'Rendered again'
    await frame()
    expect(find('hero.title').textContent).toBe('Hi')

    session.revertAll()
    // The index still says what it always did; without it the page decides.
    vi.spyOn(session, 'fieldInfo').mockReturnValue(null)
    await frame()
    expect(find('hero.title').textContent).toBe('Rendered again')
  })

  it('applies to fields that appear later', async () => {
    await set('hero.title', 'Hello world', 'Hi')
    document.querySelector('h1')!.innerHTML = `<span ${anchor('hero.title', 'text')}>Hello world</span>`
    await frame()
    expect(find('hero.title').textContent).toBe('Hi')
  })

  it('keeps an emptied field in sight, and names an empty one for a client', async () => {
    await set('hero.title', 'Hello world', '')
    expect(find('hero.title').getAttribute('data-ci-placeholder')).toBe('Add headline')
    expect(find('missing').getAttribute('data-ci-placeholder')).toBe('Add missing')
    expect(find('missing').textContent).toBe('')
  })

  it('asks before taking a click away from a link, and leaves locked text alone', () => {
    find('linked').click()
    expect(onOpen.mock.lastCall?.[0].control?.tagName).toBe('A')
    find('hero.title').click()
    expect(onOpen.mock.lastCall?.[0].control).toBeNull()
    document.querySelector('li')!.click()
    expect(onOpen.mock.lastCall?.[0].field).toMatchObject({ id: 'en::tags', boxless: true })

    onOpen.mockReset()
    find('legal').click()
    layer.setMode('view')
    find('hero.title').click()
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('reaches a field below a stretched link, but not one behind anything else', async () => {
    const card = document.createElement('article')
    card.innerHTML = `<a href="/post"><b>Read</b></a><time><span ${anchor('day', 'text')}>1 May</span></time><div id="cover"></div>`
    document.body.append(card)
    await frame()
    const [link, date, cover] = [card.querySelector('a')!, card.querySelector<HTMLElement>('time span')!, card.querySelector('#cover')!]
    document.elementsFromPoint = () => [link, date, card, document.body]

    link.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }))
    expect(date.hasAttribute('data-ci-hover')).toBe(true)

    const click = new MouseEvent('click', { bubbles: true, cancelable: true })
    link.dispatchEvent(click)
    expect(click.defaultPrevented).toBe(true)
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ control: link, field: expect.objectContaining({ elements: [date] }) }))

    // The rest of the card is still the link, and a backdrop is no link.
    onOpen.mockReset()
    document.elementsFromPoint = () => [link, card, document.body]
    link.dispatchEvent(new PointerEvent('pointermove', { bubbles: true }))
    expect(date.hasAttribute('data-ci-hover')).toBe(false)
    link.addEventListener('click', (event) => event.preventDefault())
    link.click()
    document.elementsFromPoint = () => [cover, date, card, document.body]
    cover.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    expect(onOpen).not.toHaveBeenCalled()

    // Not something other tests should find.
    delete (document as { elementsFromPoint?: unknown }).elementsFromPoint
  })

  it('tells the places apart that show the same field', async () => {
    document.body.insertAdjacentHTML('beforeend', `<footer><span ${anchor('hero.title', 'text')}>Hello world</span></footer>`)
    await frame()
    const copy = document.querySelector<HTMLElement>('footer span')!
    expect(copy.tabIndex).toBe(0)
    copy.click()
    expect(onOpen.mock.lastCall?.[0].field.elements).toEqual([copy])

    // Rows of one table are one list, and one stop.
    document.body.insertAdjacentHTML('beforeend', `<table><tbody>
      <tr ${anchor('steps', 'list')}><td>1</td></tr><tr ${anchor('steps', 'list')}><td>2</td></tr></tbody></table>`)
    await frame()
    const rows = [...document.querySelectorAll('tr')]
    expect(rows.map((row) => row.hasAttribute('tabindex'))).toEqual([true, false])
    rows[1]!.click()
    expect(onOpen.mock.lastCall?.[0].field.elements).toEqual(rows)
  })

  it('makes fields reachable and openable by keyboard while editing', async () => {
    expect(find('hero.title')).toMatchObject({ tabIndex: 0 })
    expect(find('hero.title').getAttribute('aria-label')).toBe('Edit Headline: Hello world')
    find('hero.title').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(onOpen).toHaveBeenCalledOnce()

    layer.setMode('view')
    await frame()
    expect(find('hero.title').hasAttribute('tabindex')).toBe(false)
  })

  it('shows what is published although the site was built before that', async () => {
    layer.dispose()
    document.body.innerHTML = PAGE.replace('Hello world', 'Outdated').replace('<strong>bold</strong>', 'plain')
    layer = new PageLayer({ host: document.createElement('div'), session, onOpen, onLocked: () => {} })
    await frame()

    expect(find('hero.title').textContent).toBe('Hello world')
    // The renderer is only fetched once there is something to render.
    await vi.waitFor(() =>
      expect(document.querySelector('#rich [data-ci-preview]')?.innerHTML).toContain('<strong>bold</strong>'),
    )
    expect(layer.getState().behind).toBe(2)
  })
})

describe('a formatted field', () => {
  const rebuild = async (html: string) => {
    layer.dispose()
    document.body.innerHTML = html
    layer = new PageLayer({ host: document.createElement('div'), session, onOpen, onLocked: () => {} })
    layer.setMode('edit')
    await frame()
  }
  const formatted = 'data-copy-formatted="true"'

  it('is never taken for outdated, nor given the raw value', async () => {
    await rebuild(`<p><span ${anchor('hero.title', 'text', formatted)}>HELLO WORLD!</span></p>`)
    expect(find('hero.title').textContent).toBe('HELLO WORLD!')
    expect(layer.getState().behind).toBe(0)

    await set('hero.title', 'Hello world', 'Hi')
    expect(find('hero.title').textContent).toBe('HELLO WORLD!')
    expect(find('hero.title').hasAttribute('data-ci-dirty')).toBe(true)
  })

  it('still says when there is nothing left to show, and comes back', async () => {
    await rebuild(`<p><span ${anchor('hero.title', 'text', formatted)}>HELLO!</span><b ${anchor('tags', 'list', formatted)}>one + two</b></p>`)
    await set('hero.title', 'Hello world', '')
    await set('tags', ['one', 'two'], [])
    for (const field of ['hero.title', 'tags']) {
      expect(find(field).textContent).toBe('')
      expect(find(field).hasAttribute('data-ci-placeholder')).toBe(true)
    }

    session.revertAll()
    await frame()
    expect(find('hero.title').textContent).toBe('HELLO!')
    expect(find('tags').textContent).toBe('one + two')
    expect(find('tags').getAttribute('role')).toBe('button')
  })

  it('counts as outdated once it has been emptied or filled since the build', async () => {
    await rebuild(`<p><span ${anchor('hero.title', 'text', `${formatted} data-copy-empty="true"`)}>hero.title</span></p>`)
    expect(layer.getState().behind).toBe(1)
    expect(find('hero.title').getAttribute('data-ci-placeholder')).toBe('Add headline')
  })
})

describe('visibleRectOf', () => {
  const box = (selector: string, left: number, top: number, width: number, height: number): void => {
    document.querySelector(selector)!.getBoundingClientRect = () => new DOMRect(left, top, width, height)
  }
  const look = (style: string) => {
    document.body.innerHTML = `<nav><a>Home</a></nav>`
    document.querySelector('nav')!.style.overflowX = style
    box('a', 20, 20, 100, 30)
    return () => visibleRectOf({ elements: [document.querySelector('a')!], boxless: false } as unknown as PageField)
  }

  it('is null for what a closed menu hides, but not for what a visitor can scroll to', () => {
    const plain = look('')
    expect(plain().rect).toMatchObject({ left: 20, width: 100 })

    const collapsed = look('hidden')
    box('nav', 0, 0, 400, 0)
    expect(collapsed()).toEqual({ rect: null, scrolledAway: false })
    box('nav', 0, 0, 60, 400)
    expect(collapsed().rect).toMatchObject({ left: 20, width: 40 })

    const scroller = look('auto')
    box('nav', 0, 100, 400, 100)
    expect(scroller()).toMatchObject({ rect: { top: 20 }, scrolledAway: true })

    const aside = look('')
    box('a', 5000, 20, 100, 30)
    expect(aside().rect).toBeNull()
  })
})
