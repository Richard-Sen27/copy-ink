import { cache } from 'react'
import { CopyInkError } from '../core/errors.js'
import { getRuntime } from './runtime.js'

interface RequestDefaults {
  locale: string | null
  /** Scope of the first `<Copy.Page>` rendered. */
  page: string | null
  /** A field that was read from the route, because nothing named its scope. */
  routeField: string | null
}

/**
 * One record per render. React keeps it with the request, so two pages being
 * prerendered side by side never see each other's. Outside a render (a route
 * handler, `generateStaticParams`) every call gets an empty one.
 */
const requestDefaults = cache(
  (): RequestDefaults => ({ locale: null, page: null, routeField: null }),
)

export function requestLocale(): string | null {
  return requestDefaults().locale
}

/**
 * Names the language of the page being rendered, for everything that is not
 * told otherwise: components in other files, `getCopy()`, `getList()`. Without
 * it a multilingual site has to read the language from the request, and a page
 * that reads the request cannot be prerendered.
 *
 * Call it first thing in every page *and* every layout. Next renders them side
 * by side, and leaves the layout out when a visitor moves between its pages.
 */
export function setCopyLocale(locale: string): void {
  const { locales } = getRuntime().config
  if (!locales.includes(locale)) {
    throw new CopyInkError('UNKNOWN_LOCALE', `"${locale}" is not one of the locales in copy-ink.config.`, {
      locale,
      locales,
    })
  }

  // A page has one language. Two would make the result depend on which part of
  // the page happens to render first, so the second is refused outright.
  const defaults = requestDefaults()
  if (defaults.locale !== null && defaults.locale !== locale) {
    throw new CopyInkError(
      'UNKNOWN_LOCALE',
      `This page is already being rendered in "${defaults.locale}". To show some "${locale}" on it, give those components a \`locale\` prop.`,
      { locale, current: defaults.locale },
    )
  }
  defaults.locale = locale
}

function refuse(field: string, page: string): never {
  throw new CopyInkError(
    'SCOPE_NOT_PASSED',
    [
      `Nothing says which scope "${field}" belongs to.`,
      `<Copy.Page scope="${page}"> reaches the elements written inside it, not what other components render.`,
      'Give the field a `scope`, or pass it to the component as an element.',
    ].join(' '),
    { field, page },
  )
}

/*
 * A scope cannot be a request-wide default the way a locale is: a page may
 * hold several, and a component has no way to tell which of them it is in.
 * Guessing would show the wrong title rather than none, so a field that falls
 * through to the route on a page using `<Copy.Page>` is an error — in whichever
 * order the two happen to render.
 */

export function notePage(scope: string): void {
  const defaults = requestDefaults()
  defaults.page ??= scope
  if (defaults.routeField !== null) refuse(defaults.routeField, scope)
}

export function noteRouteField(field: string): void {
  const defaults = requestDefaults()
  defaults.routeField ??= field
  if (defaults.page !== null) refuse(field, defaults.page)
}
