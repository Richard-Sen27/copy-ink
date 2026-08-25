import { CopyInkProvider, type CopySnapshot } from '../components/provider.js'
import { resolveRouteContext } from './route-context.js'
import { getRuntime } from './runtime.js'

export interface CopyProviderProps {
  /** Defaults to the current route. Always absolute when given. */
  scope?: string
  locale?: string
  children: React.ReactNode
}

/**
 * Publishes one scope's content to client components so `useCopy()` works.
 *
 * Put it in the page rather than the root layout when you need it to follow
 * navigation — App Router does not re-render a layout that did not change.
 */
export async function CopyProvider(props: CopyProviderProps): Promise<React.ReactNode> {
  const runtime = getRuntime()
  const route = await resolveRouteContext(runtime, props.locale)

  const scope = props.scope ?? route.scope
  const content = runtime.store.readWithFallback(scope, route.locale)

  const value: CopySnapshot = {
    scope,
    locale: route.locale,
    data: content?.data ?? {},
  }

  return <CopyInkProvider value={value}>{props.children}</CopyInkProvider>
}
