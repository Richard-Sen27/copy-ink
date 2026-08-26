import { Copy } from 'copy-ink'
import { getSlugs } from 'copy-ink/server'

// A dynamic route naming the collection, so `copy-ink types` has an item route
// to derive for the editor's Content panel.
export async function generateStaticParams() {
  return (await getSlugs('notes')).map((slug) => ({ slug }))
}

export default async function NotePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params

  return (
    <article>
      <Copy.Item collection="notes" item={slug}>
        <h1><Copy field="title" /></h1>
        <Copy.Rich field="body" />
      </Copy.Item>
    </article>
  )
}
