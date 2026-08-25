import CopyInkEditorLoader from '../components/editor-loader.js'
import { mirrorDir } from '../core/paths.js'
import type { EditorBootConfig } from '../editor/types.js'
import { resolveRouteContext } from './route-context.js'
import { getRuntime } from './runtime.js'
import { getServices } from './services.js'

/**
 * Render once in the root layout, inside `<body>`.
 *
 * For a visitor this renders nothing at all — no element, no script, no
 * client component reference — so the editor never enters their bundle. Once a
 * session exists it renders a tiny loader that pulls the editor in as its own
 * lazily-imported chunk.
 */
export async function CopyInkScripts(): Promise<React.ReactNode> {
  const runtime = getRuntime()
  const session = await runtime.editorSession()
  if (!session) return null

  const route = await resolveRouteContext(runtime)
  const { config, store } = runtime

  let baseSha: string | null = null
  try {
    baseSha = await getServices(runtime).backend.headSha()
  } catch {
    // A missing backend must not stop the editor from loading; publishing will
    // surface the real problem with a message the client can act on.
  }

  const boot: EditorBootConfig = {
    apiPath: config.apiPath,
    adminPath: config.adminPath,
    locales: config.locales,
    defaultLocale: config.defaultLocale,
    locale: route.locale,
    scope: route.scope,
    user: session.user,
    collections: Object.values(config.collections).map((collection) => ({
      name: collection.name,
      label: collection.label,
      slugFrom: collection.slugFrom,
      fields: collection.fields,
    })),
    mirrorBases: Object.fromEntries(
      config.locales.map((locale) => [
        locale,
        mirrorDir('', locale, {
          imageMirror: config.imageMirror,
          layout: store.layout,
          defaultLocale: config.defaultLocale,
        }),
      ]),
    ),
    allowedHosts: config.images.allowedHosts,
    maxUploadBytes: config.images.maxUploadBytes,
    baseSha,
  }

  return <CopyInkEditorLoader boot={boot} />
}
