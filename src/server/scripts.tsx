import CopyInkEditorLoader from '../components/editor-loader.js'
import { localiseFields } from '../core/fields.js'
import { mirrorDir } from '../core/paths.js'
import type { EditorBootConfig } from '../editor/types.js'
import { readCollectionRoutes } from './collection-routes.js'
import { resolveRouteContext } from './route-context.js'
import { getRuntime } from './runtime.js'
import { getServices } from './services.js'

/**
 * Everything the editor bundle needs to boot, or null when there is no session
 * to boot it for. Separate from the component so the assembly — which reaches
 * for the manifest, the backend and the route — is testable on its own.
 */
export async function editorBootConfig(): Promise<EditorBootConfig | null> {
  const runtime = getRuntime()
  const session = await runtime.editorSession()
  if (!session) return null

  const route = await resolveRouteContext(runtime)
  const { config, store } = runtime

  let baseSha: string | null = null
  try {
    // A backend that takes snapshots compares each field against the branch when
    // publishing, so there is no commit to pin — and no page that has to wait
    // for a forge before it can render.
    const { backend } = getServices(runtime)
    if (!backend.snapshot) baseSha = await backend.headSha()
  } catch {
    // A missing backend must not stop the editor from loading; publishing will
    // surface the real problem with a message the client can act on.
  }

  const routes = readCollectionRoutes(store.root, runtime.fs, config)

  return {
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
      path: collection.path,
      route: routes[collection.name] ?? null,
      fields: localiseFields(collection.fields, route.locale),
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
    live: config.backend.type === 'local' ? 'now' : 'after-build',
  }
}

/**
 * Render once in the root layout, inside `<body>`.
 *
 * For a visitor this renders nothing at all — no element, no script, no
 * client component reference — so the editor never enters their bundle. Once a
 * session exists it renders a tiny loader that pulls the editor in as its own
 * lazily-imported chunk.
 */
export async function CopyInkScripts(): Promise<React.ReactNode> {
  const boot = await editorBootConfig()
  if (!boot) return null

  return <CopyInkEditorLoader boot={boot} />
}
