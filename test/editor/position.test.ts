import { describe, expect, it } from 'vitest'
import { popoverPosition } from '../../src/editor/position.js'

const viewport = { width: 1000, height: 800 }
const size = { width: 400, height: 200 }

describe('popoverPosition', () => {
  it('sits below the anchor and centres on it', () => {
    const position = popoverPosition({ top: 100, left: 300, width: 200, height: 40 }, viewport, size)

    expect(position.top).toBe(148)
    expect(position.left).toBe(200)
  })

  it('flips above when there is no room below', () => {
    const position = popoverPosition({ top: 700, left: 300, width: 200, height: 40 }, viewport, size)
    expect(position.top).toBeLessThan(700)
  })

  it('clamps to the left margin', () => {
    const position = popoverPosition({ top: 100, left: 0, width: 20, height: 20 }, viewport, size)
    expect(position.left).toBe(12)
  })

  it('clamps to the right margin', () => {
    const position = popoverPosition({ top: 100, left: 980, width: 20, height: 20 }, viewport, size)
    expect(position.left).toBe(588)
  })

  it('never positions above the top margin', () => {
    const position = popoverPosition({ top: 0, left: 300, width: 200, height: 10 }, { width: 1000, height: 150 }, size)
    expect(position.top).toBeGreaterThanOrEqual(12)
  })
})
