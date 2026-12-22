import { issue, type Issue } from '../core/errors.js'
import type { CopyComponentName, ManifestEntry, ManifestRead, ScopeSource } from './types.js'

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

const COMPONENT_MEMBERS = new Set(['Page', 'Item', 'List', 'Each', 'Image', 'Rich'])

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
  readonly start: number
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

export interface ScanOptions {
  /**
   * Local name `Copy` goes by in this file, or null when the file has no
   * `Copy` of ours — it may well have somebody else's. Worked out from the
   * imports when omitted.
   */
  readonly alias?: string | null
  /** Scope inferred from the file's route, when the file is a page. */
  readonly routeScope?: string | null
}

export interface ScanResult {
  readonly entries: ManifestEntry[]
  readonly reads: ManifestRead[]
  readonly issues: Issue[]
}

/** Where a file gets `Copy` from, and what it calls it. */
export interface CopyImport {
  readonly local: string
  readonly from: string
}

/** Every named import of `Copy`, whoever it belongs to. */
function copyImports(source: string): CopyImport[] {
  const pattern = /import\s+(?:[\w$]+\s*,\s*)?\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/g
  const out: CopyImport[] = []

  for (const match of source.matchAll(pattern)) {
    for (const clause of match[1]!.split(',')) {
      const parts = clause.trim().split(/\s+as\s+/)
      if (parts[0]?.trim() === 'Copy') {
        out.push({ local: (parts[1] ?? parts[0]).trim(), from: match[2]! })
      }
    }
  }

  return out
}

/** Finds the local name `Copy` was imported as, or null if it was not. */
export function findCopyAlias(source: string): string | null {
  return copyImports(source).find((entry) => entry.from === 'copy-ink')?.local ?? null
}

/** `../ui/copy`, `@/components`, `~/x`, `#x` — the project's own modules. */
const PROJECT_MODULE = /^(?:\.{1,2}(?:\/|$)|@\/|~|#)/

/** A module that passes copy-ink's `Copy` on, so others need not import the package. */
export function reexportsCopy(source: string): boolean {
  if (/export\s*(?:\{[^}]*\bCopy\b[^}]*\}|\*)\s*from\s*['"]copy-ink['"]/.test(source)) return true

  const local = findCopyAlias(source)
  return local !== null && new RegExp(`export\\s*\\{[^}]*(?<![\\w$])${local.replace(/\$/g, '\\$')}(?![\\w$])[^}]*\\}`).test(source)
}

/**
 * The name `Copy` goes by in one file of a project, or null when it is not
 * ours. Icon sets export a `Copy` too, and `lucide-react`'s has no `field` to
 * complain about — so a file has to say where it got the component.
 */
export function resolveCopyAlias(source: string, projectReexports: boolean): string | null {
  const direct = findCopyAlias(source)
  if (direct || !projectReexports) return direct
  return copyImports(source).find((entry) => PROJECT_MODULE.test(entry.from))?.local ?? null
}

/** `{ scope: 'about' }` → `about`; undefined when it cannot be known. */
function scopeFromArguments(args: string, routeScope: string | null): string | null {
  if (!/\bscope\b/.test(args)) return /\.\.\.|^\s*[\w$]/.test(args) ? null : routeScope
  const literal = /\bscope\s*:\s*(['"`])([^'"`$]*)\1/.exec(args)?.[2]
  return literal === undefined ? null : literal.replace(/^\/+|\/+$/g, '')
}

/** `${key}.heading` → `*.heading`: enough to tell which keys it could mean. */
function fieldPattern(quote: string, text: string): string | null {
  if (quote !== '`') return text
  const pattern = text.replace(/\$\{[^}]*\}/g, '*')
  return /^[*.]*$/.test(pattern) ? null : pattern
}

/**
 * Finds what a file reads through `getCopy()` and `useCopy()`.
 *
 * This only ever answers "is this key used?", so it leans towards yes: a reader
 * it cannot place — destructured, passed in, returned by a helper — counts for
 * every scope, a key computed in part counts for all it could spell, and one
 * computed outright counts for every field.
 */
export function scanReads(source: string, file: string, routeScope: string | null = null): ManifestRead[] {
  const lineStarts = computeLineStarts(source)
  const readers = new Map<string, Set<string | null>>()

  const bindings = /(?:const|let|var)\s+([\w$]+)\s*(?::[^=]+)?=\s*await\s+getCopy\s*\(([^)]*)\)/g
  for (const match of source.matchAll(bindings)) {
    const scopes = readers.get(match[1]!) ?? new Set<string | null>()
    scopes.add(scopeFromArguments(match[2]!, routeScope))
    readers.set(match[1]!, scopes)
  }

  const out: ManifestRead[] = []
  const add = (scopes: Iterable<string | null>, field: string | null, index: number): void => {
    const { line, column } = positionOf(lineStarts, index)
    for (const scope of scopes) out.push({ field, scope, file, line, column })
  }

  const calls =
    /(?:([\w$]+)|\(\s*await\s+getCopy\s*\(([^)]*)\)\s*\))\s*\??\.\s*(get|raw|has|all)\s*(?:<[^>()]*>)?\s*\(\s*(?:(['"`])([^'"`\n]*)\4\s*[,)])?/g

  for (const match of source.matchAll(calls)) {
    const [, name, inlineArguments, method, quote, text] = match
    const field = quote === undefined ? null : fieldPattern(quote, text!)
    const known =
      inlineArguments !== undefined
        ? new Set([scopeFromArguments(inlineArguments, routeScope)])
        : readers.get(name!)

    if (method === 'all' || field === null) {
      // `headers.get(name)` looks the same, so only a reader that is certainly
      // ours may vouch for a whole file at once.
      if (known) add(known, null, match.index)
    } else {
      add(known ?? [null], field, match.index)
    }
  }

  // `list(copy, 'nav')` — a reader handed to a helper along with the key.
  for (const match of source.matchAll(/[\w$>]\s*\(\s*([\w$]+)\s*,\s*(['"`])([^'"`\n]*)\2/g)) {
    const field = fieldPattern(match[2]!, match[3]!)
    if (field) add(readers.get(match[1]!) ?? [null], field, match.index)
  }

  return out
}

interface OpenElement {
  /** Set by `<Copy.Page>`; null when its `scope` is not a literal. */
  readonly page?: { readonly scope: string | null }
  readonly collection: string | null
  readonly item: string | null
  readonly locale: string | null
}

/**
 * Finds every `<Copy…>` in one file.
 *
 * TSX is two languages that contain each other, and an apostrophe means a
 * string in one and an apostrophe in the other. So this follows the nesting:
 * `expression` reads code and hands over at a tag, `element` reads a tag — its
 * attributes, then its children — and hands back at a brace. Neither has to
 * guess which language it is in.
 */
export function scanSource(source: string, file: string, options: ScanOptions = {}): ScanResult {
  const alias =
    options.alias === undefined
      ? (findCopyAlias(source) ?? (copyImports(source).length === 0 ? 'Copy' : null))
      : options.alias
  const routeScope = options.routeScope ?? null
  const reads = scanReads(source, file, routeScope)

  if (alias === null) return { entries: [], reads, issues: [] }

  const lineStarts = computeLineStarts(source)
  const entries: ManifestEntry[] = []
  const issues: Issue[] = []

  // A `<` that turned out to be a type parameter. Remembered so that a file
  // full of generics is not re-read to the end from each of them.
  const notElements = new Set<number>()

  const attributeOf = (head: ElementHead, name: string): Attribute | undefined =>
    head.attributes.find((attribute) => attribute.name === name)

  const scopeOf = (attribute: Attribute | undefined): string | null =>
    attribute?.literal?.replace(/^\/+|\/+$/g, '') ?? null

  const pages: ElementHead[] = []
  /** Fields that will be looked up by route, which a file with a `<Copy.Page>` must not have. */
  const adrift: ManifestEntry[] = []

  const record = (head: ElementHead, context: OpenElement | null): void => {
    const member = head.member
    const component = (member ? `Copy.${member}` : 'Copy') as CopyComponentName

    const scopeAttribute = attributeOf(head, 'scope')
    const localeAttribute = attributeOf(head, 'locale')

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

    // `<Copy.Image node={entry.photo} />` renders a value, not a field.
    if (!field && member === 'Image' && attributeOf(head, 'node')) return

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

    if (scopeAttribute) {
      // A scope from a variable still escapes the route and the collection; it
      // just cannot be followed from here.
      scope = scopeOf(scopeAttribute)
      scopeSource = scope === null ? 'unknown' : 'prop'
    } else if (context?.collection) {
      scope = null
      scopeSource = 'collection'
    } else if (context?.page) {
      scope = context.page.scope
      scopeSource = scope === null ? 'unknown' : 'prop'
    } else if (routeScope !== null) {
      scope = routeScope
      scopeSource = 'route'
    } else {
      scope = null
      scopeSource = 'unknown'
    }

    const entry: ManifestEntry = {
      component,
      field: field.literal,
      scope,
      scopeSource,
      collection: scopeAttribute ? null : (context?.collection ?? null),
      item: scopeAttribute ? null : (context?.item ?? null),
      locale: localeAttribute?.literal ?? context?.locale ?? null,
      file,
      line: head.line,
      column: head.column,
    }

    entries.push(entry)
    if (!scopeAttribute && !context?.collection && !context?.page) adrift.push(entry)
  }

  const skipComment = (start: number): number => {
    const block = source[start + 1] === '*'
    const end = source.indexOf(block ? '*/' : '\n', start + 2)
    return end === -1 ? source.length : end + (block ? 2 : 0)
  }

  const isComment = (index: number): boolean =>
    source[index] === '/' && (source[index + 1] === '/' || source[index + 1] === '*')

  const template = (start: number, context: OpenElement | null): number => {
    let i = start + 1

    while (i < source.length) {
      const char = source[i]!
      if (char === '\\') i += 2
      else if (char === '`') return i + 1
      else if (char === '$' && source[i + 1] === '{') i = expression(i + 2, context)
      else i += 1
    }

    return i
  }

  /** Reads code up to the brace that closes it, or to the end of the file. */
  const expression = (start: number, context: OpenElement | null): number => {
    let depth = 0
    let i = start

    while (i < source.length) {
      const char = source[i]!

      if (isComment(i)) i = skipComment(i)
      else if (char === '"' || char === "'") i = skipString(source, i)
      else if (char === '`') i = template(i, context)
      else if (char === '/' && atExpressionPosition(source, i)) i = skipRegex(source, i)
      else if (char === '{') {
        depth += 1
        i += 1
      } else if (char === '}') {
        // At the top level a stray brace is the file's own business.
        if (depth === 0 && start > 0) return i + 1
        depth -= 1
        i += 1
      } else if (char === '<' && atExpressionPosition(source, i)) {
        i = element(i, context) ?? i + 1
      } else i += 1
    }

    return i
  }

  /**
   * Reads one element from its `<` to the end of its closing tag, or returns
   * null and forgets everything it found when this was not an element at all.
   */
  const element = (start: number, context: OpenElement | null): number | null => {
    if (notElements.has(start)) return null

    const found = entries.length
    const raised = issues.length

    const end = readElement(start, context)
    if (end === null) {
      notElements.add(start)
      entries.length = found
      issues.length = raised
    }

    return end
  }

  const readElement = (start: number, context: OpenElement | null): number | null => {
    const head = openingTag(start, context)
    if (!head) return null

    let inner = context

    if (head.name === alias && (head.member === null || COMPONENT_MEMBERS.has(head.member))) {
      if (head.member === 'Page') {
        pages.push(head)
        inner = {
          page: { scope: scopeOf(attributeOf(head, 'scope')) },
          collection: null,
          item: null,
          locale: attributeOf(head, 'locale')?.literal ?? context?.locale ?? null,
        }
      } else record(head, context)

      if (head.member === 'Item' || head.member === 'List') {
        inner = {
          collection: attributeOf(head, 'collection')?.literal ?? null,
          item: attributeOf(head, 'item')?.literal ?? null,
          locale: attributeOf(head, 'locale')?.literal ?? null,
        }
      }
    }

    if (head.selfClosing) return head.end
    return children(head.end, head.member ? `${head.name}.${head.member}` : head.name, inner)
  }

  /** Reads children up to and including `</name>`; null if it never comes. */
  const children = (start: number, name: string, context: OpenElement | null): number | null => {
    let i = start

    while (i < source.length) {
      const char = source[i]!

      if (char === '{') i = expression(i + 1, context)
      else if (char === '<' && source[i + 1] === '/') {
        const end = source.indexOf('>', i)
        if (end === -1 || source.slice(i + 2, end).trim() !== name) return null
        return end + 1
      } else if (char === '<') {
        const end = element(i, context)
        if (end === null) return null
        i = end
      } else i += 1
    }

    return null
  }

  /** Reads `<Name.Member attr="x" …>`. */
  const openingTag = (start: number, context: OpenElement | null): ElementHead | null => {
    let i = start + 1
    const attributes: Attribute[] = []

    const nameEnd = /^[A-Za-z_$][\w$:-]*/.exec(source.slice(i, i + 200))?.[0].length ?? 0
    const name = source.slice(i, i + nameEnd)
    i += nameEnd

    let member: string | null = null
    if (name !== '' && source[i] === '.') {
      const path = /^(?:\.[\w$]+)+/.exec(source.slice(i, i + 200))?.[0] ?? '.'
      member = path.slice(1)
      i += path.length
    }

    const head = (selfClosing: boolean, end: number): ElementHead => ({
      name, member, attributes, selfClosing, start, end, ...positionOf(lineStarts, start),
    })

    // `<>` is a fragment; anything else needs a name.
    if (name === '') return source[i] === '>' ? head(false, i + 1) : null

    while (i < source.length) {
      const char = source[i]!

      if (/\s/.test(char)) i += 1
      else if (isComment(i)) i = skipComment(i)
      else if (char === '/' && source[i + 1] === '>') return head(true, i + 2)
      else if (char === '>') return head(false, i + 1)
      else if (char === '{') i = expression(i + 1, context)
      else {
        const attribute = /^[A-Za-z_$][\w$:.-]*/.exec(source.slice(i, i + 200))?.[0]
        // `<T extends Shape>(…) =>` is a generic function, not a tag.
        if (!attribute || attribute === 'extends') return null
        i += attribute.length

        const equals = /^\s*=\s*/.exec(source.slice(i, i + 200))?.[0]
        if (equals === undefined) {
          attributes.push({ name: attribute, literal: 'true' })
          continue
        }
        i += equals.length

        const value = source[i]
        let end: number | null
        let literal: string | null = null

        if (value === '"' || value === "'") {
          // JSX strings have no escapes: a backslash is a backslash.
          const close = source.indexOf(value, i + 1)
          if (close === -1) return null
          literal = source.slice(i + 1, close)
          end = close + 1
        } else if (value === '{') {
          end = expression(i + 1, context)
          literal = /^(['"`])([^'"`$\\]*)\1$/.exec(source.slice(i + 1, end - 1).trim())?.[2] ?? null
        } else {
          end = value === '<' ? element(i, context) : null
        }

        if (end === null) return null
        attributes.push({ name: attribute, literal })
        i = end
      }
    }

    return null
  }

  // `.ts` has no JSX, but it does have `<T>value` casts that look like it.
  if (!/\.m?ts$/.test(file)) expression(0, null)

  if (pages.length > 0) {
    for (const entry of adrift) {
      if (!entries.includes(entry)) continue
      issues.push(
        issue('error', 'scope-not-passed', `"${entry.field}" is outside <Copy.Page> and names no scope.`, {
          file,
          line: entry.line,
          column: entry.column,
          hint: 'On a page that uses <Copy.Page> this throws when it renders. Move it inside, or add a `scope`.',
        }),
      )
    }
  }

  // An element in an attribute is met before the tag it belongs to.
  entries.sort((a, b) => a.line - b.line || a.column - b.column)

  return { entries, reads, issues }
}
