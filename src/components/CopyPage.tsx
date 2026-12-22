import { normaliseScope } from '../core/paths.js'
import { notePage, setCopyLocale } from '../server/request-defaults.js'
import { resolveLocale } from '../server/route-context.js'
import { getRuntime } from '../server/runtime.js'
import type { KnownLocale, KnownScope } from '../types/registry.js'
import { CTX_PROP, type CopyContext } from './context.js'
import { injectContext } from './inject.js'
import { markKind } from './kinds.js'

export interface CopyPageProps {
  /** Always absolute, as everywhere else. `""` is the home page. */
  scope: KnownScope
  /** Also becomes the language of the rest of the page; see `setCopyLocale`. */
  locale?: KnownLocale
  children: React.ReactNode
  /** @internal */
  [CTX_PROP]?: CopyContext
}

/**
 * Names the scope once for all the copy-ink components written inside it, so a
 * page that wants to be prerendered need not repeat it on every field.
 *
 * It renders nothing of its own. Like `<Copy.Item>` it reaches elements, not
 * the insides of other components; those say so with an error.
 */
async function CopyPage(props: CopyPageProps): Promise<React.ReactNode> {
  const runtime = getRuntime()
  const scope = normaliseScope(props.scope)

  if (props.locale !== undefined) setCopyLocale(props.locale)
  notePage(scope)

  const locale = await resolveLocale(runtime, props.locale, props[CTX_PROP]?.locale)
  return injectContext(props.children, { scope, locale })
}

export default markKind(CopyPage, 'page')
