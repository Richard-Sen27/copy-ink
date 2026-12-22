import NextImage from 'next/image'
import { isImageNode, isRemoteSrc, resolveImage, type ImageNode } from '../core/images.js'
import { getRuntime, type CopyInkRuntime } from '../server/runtime.js'
import { CTX_PROP, type CopyContext, type FieldComponentProps } from './context.js'
import { markKind } from './kinds.js'
import { editorAttributes, resolveField, type ResolvedField } from './read.js'

interface ImageOptions {
  className?: string
  sizes?: string
  priority?: boolean
  quality?: number
  loading?: 'lazy' | 'eager'
}

export interface CopyImageProps extends FieldComponentProps, ImageOptions {
  node?: never
}

/**
 * For an image that is already in hand, such as one inside a `<Copy.Each>`
 * entry. It carries no anchor: it is edited as part of what it came from.
 */
export interface CopyImageNodeProps extends ImageOptions {
  node: ImageNode | null | undefined
  field?: never
  /** Whose files a relative `src` is looked up in. Not needed inside `<Copy.Each>`. */
  scope?: FieldComponentProps['scope']
  locale?: FieldComponentProps['locale']
  /** @internal injected by `<Copy.Item>` / `<Copy.List>` */
  [CTX_PROP]?: CopyContext
}

/**
 * Wraps `next/image`, pulling `src`, `alt`, `width` and `height` from the typed
 * node. A remote source from a host outside `images.allowedHosts` renders as a
 * plain `<img unoptimized>` rather than throwing — an undeclared host is a
 * config gap, not a reason to break the page.
 */
async function CopyImage(props: CopyImageProps | CopyImageNodeProps): Promise<React.ReactNode> {
  const runtime = getRuntime()
  const { field, node, scope, locale } = props

  const resolve = (name: string): Promise<ResolvedField> =>
    resolveField(runtime, {
      field: name,
      ...(scope === undefined ? {} : { scope }),
      ...(locale === undefined ? {} : { locale }),
      ...(props[CTX_PROP] === undefined ? {} : { ctx: props[CTX_PROP] }),
    })

  if (field === undefined) {
    if (!isImageNode(node)) return null

    // A relative `src` still needs a mirror, which comes from the same scope,
    // context or route that a field would be read from.
    const absolute = node.src.startsWith('/') || isRemoteSrc(node.src)
    return imageElement(runtime, node, absolute ? { mirror: '', defaultMirror: '' } : await resolve('image'), props)
  }

  const resolved = await resolve(field)
  const session = await runtime.editorSession()
  const editorProps = session ? editorAttributes(resolved, field, 'image') : {}

  if (!isImageNode(resolved.value)) {
    if (!session) return null
    return (
      <span {...editorProps} data-copy-empty="true">
        {field}
      </span>
    )
  }

  return imageElement(runtime, resolved.value, resolved, props, editorProps)
}

function imageElement(
  runtime: CopyInkRuntime,
  node: ImageNode,
  { mirror, defaultMirror }: Pick<ResolvedField, 'mirror' | 'defaultMirror'>,
  { className, sizes, priority, quality, loading }: ImageOptions,
  editorProps: Record<string, string> = {},
): React.ReactNode {
  const image = resolveImage({
    node,
    mirror,
    defaultMirror,
    allowedHosts: runtime.config.images.allowedHosts,
    exists: (path) => runtime.store.imageExists(path),
  })

  const shared = {
    src: image.src,
    alt: image.alt,
    ...(className ? { className } : {}),
    ...(loading ? { loading } : {}),
    ...editorProps,
  }

  // `next/image` needs intrinsic dimensions; without them the only honest
  // option is an unoptimised tag rather than a layout-shifting guess.
  if (image.width === null || image.height === null) {
    return <img {...shared} />
  }

  const sized = { ...shared, width: image.width, height: image.height }

  if (!image.optimised) return <img {...sized} />

  return (
    <NextImage
      {...sized}
      {...(sizes ? { sizes } : {})}
      {...(priority ? { priority } : {})}
      {...(quality ? { quality } : {})}
    />
  )
}

export default markKind(CopyImage, 'image')
