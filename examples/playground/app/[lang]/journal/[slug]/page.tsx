import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Copy } from 'copy-ink'
import { getItem, getList, getSlugs } from 'copy-ink/server'
import { ArticleMeta } from '@/components/cards'
import { formatDate, href, langOf, words, type ItemPageProps } from '@/lib/site'

export async function generateStaticParams() {
  return (await getSlugs('articles', { locale: 'en' })).map((slug) => ({ slug }))
}

export async function generateMetadata({ params }: ItemPageProps) {
  const article = await getItem('articles', (await params).slug, { locale: await langOf(params) })
  return article ? { title: article.data.title, description: article.data.excerpt } : {}
}

export default async function ArticlePage({ params }: ItemPageProps) {
  const { slug } = await params
  const lang = await langOf(params)
  const article = await getItem('articles', slug, { locale: lang })
  if (!article) notFound()

  const t = words(lang)
  const all = await getList('articles', { locale: lang })
  const next = all[all.findIndex((entry) => entry.slug === slug) + 1]
  const long = article.data.title.length > 80

  return (
    <article className="article">
      <Copy.Item collection="articles" item={slug} locale={lang}>
        <header>
          <Link href={href(lang, '/journal')} className="back">{t.allArticles}</Link>
          <h1 className={long ? 'long' : undefined}><Copy field="title" /></h1>
          <p className="lede"><Copy field="excerpt" /></p>
          <ArticleMeta lang={lang} article={article} />
          {article.data.readingTime && <p className="meta"><span>{article.data.readingTime} {t.readTime}</span></p>}
        </header>
        {article.data.cover && <div className="frame"><Copy.Image field="cover" priority sizes="(max-width: 1100px) 100vw, 1080px" /></div>}
        <div className="prose"><Copy.Rich field="body" /></div>
      </Copy.Item>

      {next && (
        <Link href={href(lang, `/journal/${next.slug}`)} className="next">
          <span>{formatDate(lang, next.data.date)}</span>{next.data.title}
        </Link>
      )}
    </article>
  )
}
