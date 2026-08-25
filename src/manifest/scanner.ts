import { issue, type Issue } from '../core/errors.js'
import type { CopyComponentName, ManifestEntry, ScopeSource } from './types.js'

/**
 * A purpose-built TSX scanner.
 *
 * copy-ink deliberately does not depend on the TypeScript compiler for this.
 * TypeScript 7 dropped the classic `createSourceFile` API from its main entry
 * and moved parsing behind an explicitly unstable subpath, while TypeScript 5
 * has no such subpath — so any compiler-backed scanner would break on one
 * version or the other of whatever the host project happens to have installed.
 * This needs to find one narrow thing: `<Copy…>` elements and their literal
 * attributes.
 */

const COMPONENT_MEMBERS = new Set(['Item', 'List', 'Image', 'Rich'])

interface Attribute {
  readonly name: string
  /** Present only when the value is a string or `{'literal'}`. */
  readonly literal: string | null
}

interface ElementHead {
  readonly name: string
  readonly member: string | null
  readonly attributes: readonly Attribute[]
  readonly selfClosing: boolean
  readonly end: number
  readonly line: number
  readonly column: number
}

const IDENT_START = /[A-Za-z_$]/
const IDENT_PART = /[A-Za-z0-9_$]/

function isIdentStart(char: string | undefined): boolean {
  return char !== undefined && IDENT_START.test(char)
}

/** Characters after which a `<` or `/` begins an expression, not an operator. */
const EXPRESSION_ENDERS = new Set([
  '(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', '>', '+', '-', '*', '%', '~', '^',
])
const EXPRESSION_KEYWORDS = new Set([
  'return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'yield', 'await',
  'do', 'else', 'case',
])

function previousSignificant(source: string, index: number): { char: string; word: string } {
  let i = index - 1
  while (i >= 0 && /\s/.test(source[i]!)) i -= 1
  if (i < 0) return { char: '', word: '' }

  const char = source[i]!
  if (!IDENT_PART.test(char)) return { char, word: '' }

  let end = i + 1
  while (i >= 0 && IDENT_PART.test(source[i]!)) i -= 1
  return { char, word: source.slice(i + 1, end) }
}

function atExpressionPosition(source: string, index: number): boolean {
  const { char, word } = previousSignificant(source, index)
  if (char === '') return true
  if (word !== '') return EXPRESSION_KEYWORDS.has(word)
  return EXPRESSION_ENDERS.has(char)
}

function skipString(source: string, start: number): number {
  const quote = source[start]!
  let i = start + 1

  while (i < source.length) {
    const char = source[i]!
    if (char === '\\') i += 2
    else if (char === quote) return i + 1
    else i += 1
  }

  return i
}

function skipRegex(source: string, start: number): number {
  let i = start + 1
  let inClass = false

  while (i < source.length) {
    const char = source[i]!
    if (char === '\\') i += 2
    else if (char === '[') { inClass = true; i += 1 }
    else if (char === ']') { inClass = false; i += 1 }
    else if (char === '\n') return start + 1
    else if (char === '/' && !inClass) {
      i += 1
      while (i < source.length && /[a-z]/i.test(source[i]!)) i += 1
      return i
    } else i += 1
  }

  return i
}

/** Skips a balanced `{ … }` run, honouring strings and nested braces. */
function skipBraces(source: string, start: number): number {
  let depth = 0
  let i = start

  while (i < source.length) {
    const char = source[i]!

    if (char === '"' || char === "'" || char === '`') {
      i = char === '`' ? skipTemplate(source, i) : skipString(source, i)
      continue
    }

    if (char === '/' && source[i + 1] === '/') {
      while (i < source.length && source[i] !== '\n') i += 1
      continue
    }

    if (char === '/' && source[i + 1] === '*') {
      const end = source.indexOf('*/', i + 2)
      i = end === -1 ? source.length : end + 2
      continue
    }

    if (char === '{') depth += 1
    else if (char === '}') {
      depth -= 1
      if (depth === 0) return i + 1
    }

    i += 1
  }

  return i
}

function skipTemplate(source: string, start: number): number {
  let i = start + 1

  while (i < source.length) {
    const char = source[i]!
    if (char === '\\') i += 2
    else if (char === '`') return i + 1
    else if (char === '$' && source[i + 1] === '{') i = skipBraces(source, i + 1)
    else i += 1
  }

  return i
}

function positionOf(lineStarts: readonly number[], index: number): { line: number; column: number } {
  let low = 0
  let high = lineStarts.length - 1

  while (low < high) {
    const mid = Math.ceil((low + high) / 2)
    if (lineStarts[mid]! <= index) low = mid
    else high = mid - 1
  }

  return { line: low + 1, column: index - lineStarts[low]! + 1 }
}

function computeLineStarts(source: string): number[] {
  const starts = [0]
  for (let i = 0; i < source.length; i += 1) {
    if (source[i] === '\n') starts.push(i + 1)
  }
  return starts
}

/** Parses `<Name.Member attr="x" …>` starting at `<`. */
function parseElementHead(
  source: string,
  start: number,
  lineStarts: readonly number[],
): ElementHead | null {
  let i = start + 1
  if (!isIdentStart(source[i])) return null

  let nameEnd = i
  while (nameEnd < source.length && IDENT_PART.test(source[nameEnd]!)) nameEnd += 1
  const name = source.slice(i, nameEnd)
  i = nameEnd

  let member: string | null = null
  if (source[i] === '.') {
    let memberEnd = i + 1
    while (memberEnd < source.length && IDENT_PART.test(source[memberEnd]!)) memberEnd += 1
    member = source.slice(i + 1, memberEnd)
    i = memberEnd
  }

  const attributes: Attribute[] = []

  while (i < source.length) {
    while (i < source.length && /\s/.test(source[i]!)) i += 1

    const char = source[i]
    if (char === undefined) return null

    if (char === '/' && source[i + 1] === '>') {
      const { line, column } = positionOf(lineStarts, start)
      return { name, member, attributes, selfClosing: true, end: i + 2, line, column }
    }

    if (char === '>') {
      const { line, column } = positionOf(lineStarts, start)
      return { name, member, attributes, selfClosing: false, end: i + 1, line, column }
    }

    if (char === '{') {
      i = skipBraces(source, i)
      continue
    }

    if (!isIdentStart(char)) return null

    let attributeEnd = i
    while (attributeEnd < source.length && /[A-Za-z0-9_$:.-]/.test(source[attributeEnd]!)) {
      attributeEnd += 1
    }
    const attributeName = source.slice(i, attributeEnd)
    i = attributeEnd

    while (i < source.length && /\s/.test(source[i]!)) i += 1

    if (source[i] !== '=') {
      attributes.push({ name: attributeName, literal: 'true' })
      continue
    }

    i += 1
    while (i < source.length && /\s/.test(source[i]!)) i += 1

    const valueChar = source[i]
    if (valueChar === '"' || valueChar === "'") {
      const end = skipString(source, i)
      attributes.push({ name: attributeName, literal: source.slice(i + 1, end - 1) })
      i = end
      continue
    }

    if (valueChar === '{') {
      const end = skipBraces(source, i)
      const inner = source.slice(i + 1, end - 1).trim()
      const quoted = /^(['"])(.*)\1$/s.exec(inner)
      attributes.push({ name: attributeName, literal: quoted ? quoted[2]! : null })
      i = end
      continue
    }

    return null
  }

  return null
}

export interface ScanOptions {
  /** Local name `Copy` was imported under. Defaults to `Copy`. */
  readonly alias?: string
  /** Scope inferred from the file's route, when the file is a page. */
  readonly routeScope?: string | null
}

export interface ScanResult {
  readonly entries: ManifestEntry[]
  readonly issues: Issue[]
}

/** Finds the local name `Copy` was imported as, or null if it was not. */
export function findCopyAlias(source: string): string | null {
  const pattern = /import\s*\{([^}]*)\}\s*from\s*['"]copy-ink['"]/g

  for (const match of source.matchAll(pattern)) {
    for (const clause of match[1]!.split(',')) {
      const parts = clause.trim().split(/\s+as\s+/)
      if (parts[0]?.trim() === 'Copy') return (parts[1] ?? parts[0]).trim()
    }
  }

  return null
}

interface OpenElement {
  readonly name: string
  readonly member: string | null
  readonly collection: string | null
  readonly item: string | null
  readonly locale: string | null
}

export function scanSource(source: string, file: string, options: ScanOptions = {}): ScanResult {
  const alias = options.alias ?? findCopyAlias(source) ?? 'Copy'
  const routeScope = options.routeScope ?? null

  const lineStarts = computeLineStarts(source)
  const entries: ManifestEntry[] = []
  const issues: Issue[] = []

  // Stack of enclosing Copy.Item / Copy.List elements.
  const contexts: OpenElement[] = []
  // Stack of every open JSX element, so children mode nests correctly.
  const jsxStack: string[] = []

  const attributeOf = (head: ElementHead, name: string): Attribute | undefined =>
    head.attributes.find((attribute) => attribute.name === name)

  const record = (head: ElementHead): void => {
    const member = head.member
    const component = (member ? `Copy.${member}` : 'Copy') as CopyComponentName

    const scopeAttribute = attributeOf(head, 'scope')
    const localeAttribute = attributeOf(head, 'locale')
    const context = contexts[contexts.length - 1]

    if (member === 'Item' || member === 'List') {
      const collection = attributeOf(head, 'collection')
      const item = attributeOf(head, 'item')

      if (!collection?.literal) {
        issues.push(
          issue('warning', 'dynamic-collection', `${component} has a non-literal \`collection\`.`, {
            file,
            line: head.line,
            column: head.column,
            hint: 'copy-ink cannot check fields inside it. Use a string literal where you can.',
          }),
        )
      }

      entries.push({
        component,
        field: null,
        scope: null,
        scopeSource: 'collection',
        collection: collection?.literal ?? null,
        item: item?.literal ?? null,
        locale: localeAttribute?.literal ?? null,
        file,
        line: head.line,
        column: head.column,
      })
      return
    }

    const field = attributeOf(head, 'field')

    if (!field?.literal) {
      issues.push(
        issue('warning', 'dynamic-field', `${component} has a non-literal \`field\`.`, {
          file,
          line: head.line,
          column: head.column,
          hint: 'The editor cannot offer a placeholder for a field it cannot see.',
        }),
      )
      return
    }

    let scope: string | null
    let scopeSource: ScopeSource

    if (scopeAttribute?.literal !== undefined && scopeAttribute.literal !== null) {
      scope = scopeAttribute.literal.replace(/^\/+|\/+$/g, '')
      scopeSource = 'prop'
    } else if (context?.collection) {
      scope = null
      scopeSource = 'collection'
    } else if (routeScope !== null) {
      scope = routeScope
      scopeSource = 'route'
    } else {
      scope = null
      scopeSource = 'unknown'
    }

    entries.push({
      component,
      field: field.literal,
      scope,
      scopeSource,
      collection: context?.collection ?? null,
      item: context?.item ?? null,
      locale: localeAttribute?.literal ?? context?.locale ?? null,
      file,
      line: head.line,
      column: head.column,
    })
  }

  let i = 0
  let inJsxChildren = false
  const expressionDepth: number[] = []

  while (i < source.length) {
    const char = source[i]!

    if (!inJsxChildren) {
      if (char === '/' && source[i + 1] === '/') {
        while (i < source.length && source[i] !== '\n') i += 1
        continue
      }

      if (char === '/' && source[i + 1] === '*') {
        const end = source.indexOf('*/', i + 2)
        i = end === -1 ? source.length : end + 2
        continue
      }

      if (char === '"' || char === "'") {
        i = skipString(source, i)
        continue
      }

      if (char === '`') {
        i = skipTemplate(source, i)
        continue
      }

      if (char === '/' && atExpressionPosition(source, i)) {
        i = skipRegex(source, i)
        continue
      }

      if (char === '}' && expressionDepth.length > 0) {
        const depth = expressionDepth[expressionDepth.length - 1]!
        if (depth === 0) {
          expressionDepth.pop()
          inJsxChildren = true
          i += 1
          continue
        }
        expressionDepth[expressionDepth.length - 1] = depth - 1
        i += 1
        continue
      }

      if (char === '{' && expressionDepth.length > 0) {
        expressionDepth[expressionDepth.length - 1] = expressionDepth[expressionDepth.length - 1]! + 1
        i += 1
        continue
      }
    }

    if (char === '{' && inJsxChildren) {
      inJsxChildren = false
      expressionDepth.push(0)
      i += 1
      continue
    }

    if (char === '<') {
      if (source[i + 1] === '/') {
        let end = i + 2
        while (end < source.length && source[end] !== '>') end += 1

        const closing = source.slice(i + 2, end).trim()
        const opened = jsxStack.pop()

        if (opened !== undefined && closing === opened) {
          const [closingName, closingMember] = closing.split('.')
          if (closingName === alias && (closingMember === 'Item' || closingMember === 'List')) {
            contexts.pop()
          }
        }

        inJsxChildren = jsxStack.length > 0
        i = end + 1
        continue
      }

      if (source[i + 1] === '>') {
        jsxStack.push('')
        inJsxChildren = true
        i += 2
        continue
      }

      if (isIdentStart(source[i + 1]) && (inJsxChildren || atExpressionPosition(source, i))) {
        const head = parseElementHead(source, i, lineStarts)

        if (head) {
          const isCopy = head.name === alias
          const isKnownMember = head.member === null || COMPONENT_MEMBERS.has(head.member)

          if (isCopy && isKnownMember) {
            record(head)

            if (!head.selfClosing && (head.member === 'Item' || head.member === 'List')) {
              const collection = attributeOf(head, 'collection')
              const item = attributeOf(head, 'item')
              const locale = attributeOf(head, 'locale')
              contexts.push({
                name: head.name,
                member: head.member,
                collection: collection?.literal ?? null,
                item: item?.literal ?? null,
                locale: locale?.literal ?? null,
              })
            }
          }

          if (!head.selfClosing) {
            jsxStack.push(head.member ? `${head.name}.${head.member}` : head.name)
            inJsxChildren = true
          }

          i = head.end
          continue
        }
      }
    }

    i += 1
  }

  return { entries, issues }
}
