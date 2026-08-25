/**
 * `next/image` only resolves inside Next's bundler, so tests alias it to this
 * stub. It marks its output so a test can tell the optimised path from the
 * plain `<img>` fallback.
 */
export default function NextImage(props: Record<string, unknown>): React.ReactNode {
  return <img data-next-image="true" {...props} />
}
