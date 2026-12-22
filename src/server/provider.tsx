import { CopyInkProvider, type CopySnapshot } from '../components/provider.js'
import { CTX_PROP, type CopyContext } from '../components/context.js'
import { markKind } from '../components/kinds.js'
import { normaliseScope } from '../core/paths.js'
import { resolveLocale, resolveRouteContext } from './route-context.js'
import { getRuntime } from './runtime.js'

export interface CopyProviderProps {
  /** Defaults to the enclosing `<Copy.Page>`, then the current route. Always absolute. */
  scope?: string
  locale?: string
  children: React.ReactNode
  /** @internal */
  [CTX_PROP]?: CopyContext
}

/**
 * Publishes one scope's content to client components so `useCopy()` works.
 *
 * Put it in the page rather than the root layout when you need it to follow
 * navigation — App Router does not re-render a layout that did not change.
 */
async function CopyProviderComponent(props: CopyProviderProps): Promise<React.ReactNode> {
  const runtime = getRuntime()
  const ctx = props[CTX_PROP]

  // Reading the route makes a page dynamic, so only when nothing else answers.
  // An item is no page: `useCopy()` keeps reading the copy around it.
  const given = props.scope ?? (ctx && ctx.collection === undefined ? ctx.scope : undefined)
  const scope = given === undefined ? (await resolveRouteContext(runtime, props.locale)).scope : normaliseScope(given)
  const locale = await resolveLocale(runtime, props.locale, ctx?.locale)
  const content = runtime.store.readWithFallback(scope, locale)

  const value: CopySnapshot = {
    scope,
    locale,
    data: content?.data ?? {},
  }

  return <CopyInkProvider value={value}>{props.children}</CopyInkProvider>
}

export const CopyProvider = markKind(CopyProviderComponent, 'provider')
