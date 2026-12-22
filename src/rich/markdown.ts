import { Marked, type Token, type Tokens } from 'marked'
import { Fragment, createElement, type ReactNode } from 'react'

/**
 * `<Copy.Rich>` is the single exception to plain-text output, so its pipeline
 * is deliberately narrow: Markdown is lexed to tokens and rendered straight to
 * React elements against a fixed allowlist. No HTML string is ever produced,
 * so there is no `dangerouslySetInnerHTML` and nothing for a sanitizer to miss.
 */

/**
 * A parser of our own. The `marked` singleton belongs to the whole process, so
 * a host calling `marked.use()` for its docs would be rewriting ours as well —
 * and could make it emit tokens this allowlist never considered.
 */
const parser = new Marked({ gfm: true, breaks: false })

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:', 'mailto:', 'tel:'])
const DANGEROUS_SCHEMES = ['javascript:', 'data:', 'vbscript:', 'file:']

const CONTROL_CHARS = /[\u0000-\u001f\u007f-\u009f]/g
const HTML_TAG = /<[^>]*>/g

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  hellip: '…',
  mdash: '—',
  ndash: '–',
  copy: '©',
  reg: '®',
  trade: '™',
}

/** Decodes the entity forms Markdown authors actually produce. */
export function decodeEntities(input: string): string {
  return input.replace(/&(#x?[0-9a-f]+|[a-z][a-z0-9]*);/gi, (match, body: string) => {
    if (body.startsWith('#')) {
      const isHex = body[1] === 'x' || body[1] === 'X'
      const code = Number.parseInt(isHex ? body.slice(2) : body.slice(1), isHex ? 16 : 10)
      if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return match
      try {
        return String.fromCodePoint(code)
      } catch {
        return match
      }
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? match
  })
}

/**
 * Returns a safe href or `null`. Control characters are stripped first because
 * browsers ignore them inside URLs, which is how an encoded tab or newline
 * smuggles a `javascript:` scheme past a naive check.
 */
export function sanitiseHref(href: string): string | null {
  const cleaned = decodeEntities(String(href ?? '')).replace(CONTROL_CHARS, '').trim()

  if (cleaned === '') return null

  const lower = cleaned.toLowerCase()
  if (DANGEROUS_SCHEMES.some((scheme) => lower.startsWith(scheme))) return null

  const schemeMatch = /^([a-z][a-z0-9+.-]*):/i.exec(cleaned)
  if (schemeMatch) {
    return ALLOWED_PROTOCOLS.has(`${schemeMatch[1]!.toLowerCase()}:`) ? cleaned : null
  }

  // No scheme: a relative path, a root-relative path, an anchor, or a
  // protocol-relative URL — none of which can carry an executable scheme.
  return cleaned
}

/** Removes markup from a raw HTML token, keeping its text like a sanitizer does. */
function stripTags(raw: string): string {
  return decodeEntities(raw.replace(HTML_TAG, ''))
}

function isExternal(href: string): boolean {
  return /^https?:\/\//i.test(href) || href.startsWith('//')
}

interface RenderState {
  key: number
}

function nextKey(state: RenderState): string {
  state.key += 1
  return `ci-${state.key}`
}

function renderInline(tokens: readonly Token[] | undefined, state: RenderState): ReactNode[] {
  if (!tokens) return []
  return tokens.flatMap((token) => renderToken(token, state) ?? [])
}

function renderTable(table: Tokens.Table, key: string, state: RenderState): ReactNode {
  const row = (cells: readonly Tokens.TableCell[], tag: 'th' | 'td'): ReactNode =>
    createElement(
      'tr',
      { key: nextKey(state) },
      ...cells.map((cell) =>
        createElement(
          tag,
          {
            key: nextKey(state),
            ...(tag === 'th' ? { scope: 'col' } : {}),
            // An attribute, not a style: a strict CSP refuses inline styles.
            ...(cell.align ? { align: cell.align } : {}),
          },
          ...renderInline(cell.tokens, state),
        ),
      ),
    )

  return createElement(
    'table',
    { key },
    createElement('thead', null, row(table.header, 'th')),
    table.rows.length > 0
      ? createElement('tbody', null, ...table.rows.map((cells) => row(cells, 'td')))
      : null,
  )
}

function renderToken(token: Token, state: RenderState): ReactNode {
  const key = nextKey(state)

  switch (token.type) {
    case 'space':
      return null

    case 'paragraph':
      return createElement('p', { key }, ...renderInline(token.tokens, state))

    case 'heading': {
      const depth = Math.min(Math.max((token as Tokens.Heading).depth, 1), 6)
      return createElement(`h${depth}`, { key }, ...renderInline(token.tokens, state))
    }

    case 'strong':
      return createElement('strong', { key }, ...renderInline(token.tokens, state))

    case 'em':
      return createElement('em', { key }, ...renderInline(token.tokens, state))

    case 'codespan':
      return createElement('code', { key }, (token as Tokens.Codespan).text)

    case 'br':
      return createElement('br', { key })

    case 'hr':
      return createElement('hr', { key })

    case 'link': {
      const link = token as Tokens.Link
      const href = sanitiseHref(link.href)
      const children = renderInline(link.tokens, state)

      // A rejected href degrades to plain text rather than dropping the copy.
      if (!href) return createElement(Fragment, { key }, ...children)

      return createElement(
        'a',
        {
          key,
          href,
          ...(link.title ? { title: decodeEntities(link.title) } : {}),
          ...(isExternal(href) ? { rel: 'noreferrer' } : {}),
        },
        ...children,
      )
    }

    case 'list': {
      const list = token as Tokens.List
      const start =
        list.ordered && typeof list.start === 'number' && list.start !== 1
          ? { start: list.start }
          : {}

      return createElement(
        list.ordered ? 'ol' : 'ul',
        { key, ...start },
        ...list.items.map((item) =>
          createElement('li', { key: nextKey(state) }, ...renderInline(item.tokens, state)),
        ),
      )
    }

    case 'blockquote':
      return createElement(
        'blockquote',
        { key },
        ...renderInline((token as Tokens.Blockquote).tokens, state),
      )

    case 'text': {
      const text = token as Tokens.Text
      if (text.tokens && text.tokens.length > 0) {
        return createElement(Fragment, { key }, ...renderInline(text.tokens, state))
      }
      return decodeEntities(text.text)
    }

    case 'escape':
      return (token as Tokens.Escape).text

    case 'html':
      // Tags dropped, text kept: sanitizer semantics, with no markup path.
      return stripTags((token as Tokens.HTML).raw)

    case 'code': {
      const { lang, text } = token as Tokens.Code
      const language = /^[\w+#.-]+/.exec(lang ?? '')?.[0]

      return createElement(
        'pre',
        { key },
        createElement('code', language ? { className: `language-${language}` } : null, text),
      )
    }

    case 'table':
      return renderTable(token as Tokens.Table, key, state)

    default: {
      const fallback = token as { tokens?: Token[]; text?: string }
      if (fallback.tokens && fallback.tokens.length > 0) {
        return createElement(Fragment, { key }, ...renderInline(fallback.tokens, state))
      }
      if (typeof fallback.text === 'string') return decodeEntities(fallback.text)
      return null
    }
  }
}

/** The tokens `renderMarkdown` works from, for the editor to agree with it. */
export function lexMarkdown(source: string): Token[] {
  return parser.lexer(source)
}

/** Lexes Markdown and renders it to React elements. Safe in Server Components. */
export function renderMarkdown(source: string): ReactNode {
  if (typeof source !== 'string' || source.trim() === '') return null

  const tokens = parser.lexer(source)
  const state: RenderState = { key: 0 }
  const nodes = tokens.flatMap((token) => renderToken(token, state) ?? [])

  return nodes.length > 0 ? createElement(Fragment, null, ...nodes) : null
}

/**
 * Text inside a sentence. Joined with nothing between, because the spaces are
 * already in it — adding one would put a gap before every comma after a link.
 */
function inlineText(tokens: readonly Token[]): string {
  return tokens
    .map((token) => {
      const node = token as { type: string; tokens?: Token[]; text?: string; raw?: string }
      if (node.type === 'br') return ' '
      if (node.type === 'html') return stripTags(node.raw ?? '')
      if (node.tokens && node.tokens.length > 0) return inlineText(node.tokens)
      if (node.type === 'codespan' || node.type === 'escape') return node.text ?? ''
      return decodeEntities(node.text ?? '')
    })
    .join('')
}

/** Block after block, which do need a space between them. */
function blockText(tokens: readonly Token[]): string {
  return tokens
    .map((token) => {
      switch (token.type) {
        case 'list':
          return (token as Tokens.List).items.map((item) => blockText(item.tokens)).join(' ')
        case 'blockquote':
          return blockText((token as Tokens.Blockquote).tokens)
        case 'table': {
          const table = token as Tokens.Table
          return [table.header, ...table.rows]
            .flatMap((cells) => cells.map((cell) => inlineText(cell.tokens)))
            .join(' ')
        }
        case 'code':
          return (token as Tokens.Code).text
        default:
          return inlineText([token])
      }
    })
    .join(' ')
}

/** Flattens Markdown to a single line, for diff previews and excerpts. */
export function markdownToPlainText(source: string): string {
  if (typeof source !== 'string' || source.trim() === '') return ''
  return blockText(parser.lexer(source)).replace(/\s+/g, ' ').trim()
}
