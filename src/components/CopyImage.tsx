import NextImage from 'next/image'
import { isImageNode, resolveImage } from '../core/images.js'
import { getRuntime } from '../server/runtime.js'
import { CTX_PROP, type FieldComponentProps } from './context.js'
import { markKind } from './kinds.js'
import { editorAttributes, resolveField } from './read.js'

export interface CopyImageProps extends FieldComponentProps {
  className?: string
  sizes?: string
  priority?: boolean
  quality?: number
  loading?: 'lazy' | 'eager'
}

/**
 * Wraps `next/image`, pulling `src`, `alt`, `width` and `height` from the typed
 * node. A remote source from a host outside `images.allowedHosts` renders as a
 * plain `<img unoptimized>` rather than throwing — an undeclared host is a
 * config gap, not a reason to break the page.
 */
async function CopyImage(props: CopyImageProps): Promise<React.ReactNode> {
  const runtime = getRuntime()
  const { field, scope, locale, className, sizes, priority, quality, loading } = props

  const resolved = await resolveField(runtime, {
    field,
    ...(scope === undefined ? {} : { scope }),
    ...(locale === undefined ? {} : { locale }),
    ...(props[CTX_PROP] === undefined ? {} : { ctx: props[CTX_PROP] }),
  })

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

  const image = resolveImage({
    node: resolved.value,
    mirror: resolved.mirror,
    defaultMirror: resolved.defaultMirror,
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
