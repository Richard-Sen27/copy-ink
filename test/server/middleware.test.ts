import { NextRequest, NextResponse } from 'next/server.js'
import { describe, expect, it } from 'vitest'
import { createCopyInkProxy, PATH_HEADER } from '../../src/middleware.js'

const request = () => new NextRequest('http://localhost/about?x=1', { headers: { cookie: 'a=1' } })

/** The request headers Next hands to the page, by its own convention. */
function passedOn(response: NextResponse): Record<string, string | null> {
  const names = response.headers.get('x-middleware-override-headers')?.split(',') ?? []
  return Object.fromEntries(names.map((name) => [name, response.headers.get(`x-middleware-request-${name}`)]))
}

describe('createCopyInkProxy({ before })', () => {
  it('adds the path to a rewrite, and leaves the other headers in place', () => {
    const response = createCopyInkProxy({
      before: (req) => NextResponse.rewrite(new URL('/en/about', req.url)),
    })(request())

    expect(response.headers.get('x-middleware-rewrite')).toBe('http://localhost/en/about')
    expect(passedOn(response)).toEqual({ [PATH_HEADER]: '/about', cookie: 'a=1' })
  })

  it('keeps headers and cookies that a next() response set', () => {
    const response = createCopyInkProxy({
      before: () => {
        const next = NextResponse.next({ request: { headers: new Headers({ 'x-mine': 'yes' }) } })
        next.cookies.set('seen', '1')
        return next
      },
    })(request())

    expect(passedOn(response)).toEqual({ 'x-mine': 'yes', [PATH_HEADER]: '/about' })
    expect(response.cookies.get('seen')?.value).toBe('1')
  })

  it('leaves a path set by hand alone', () => {
    const response = createCopyInkProxy({
      before: () => NextResponse.next({ request: { headers: new Headers({ [PATH_HEADER]: '/other' }) } }),
    })(request())
    expect(passedOn(response)).toEqual({ [PATH_HEADER]: '/other' })
  })

  it('sends a redirect or an answer as it is', () => {
    for (const answer of [NextResponse.redirect('http://localhost/login'), NextResponse.json({}, { status: 401 })]) {
      const before = [...answer.headers]
      expect([...createCopyInkProxy({ before: () => answer })(request()).headers]).toEqual(before)
    }
  })
})
