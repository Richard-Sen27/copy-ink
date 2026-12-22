import { Copy } from 'copy-ink'
import { getItem, getSlugs, setCopyLocale } from 'copy-ink/server'

// A dynamic route naming the collection, so `copy-ink types` has an item route
// to derive for the editor's Content panel.
export async function generateStaticParams() {
  return (await getSlugs('notes')).map((slug) => ({ slug }))
}

// Compiles only if the generated types were loaded: without them `title` is
// `unknown`, and the build's type check says so.
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  setCopyLocale('en')
  const note = await getItem('notes', (await params).slug)
  const title: string = note?.data.title ?? 'Unpublished'
  return { title }
}

export default async function NotePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  setCopyLocale('en')

  return (
    <article>
      <Copy.Item collection="notes" item={slug}>
        <h1><Copy field="title" /></h1>
        <Copy.Rich field="body" />
      </Copy.Item>
    </article>
  )
}
