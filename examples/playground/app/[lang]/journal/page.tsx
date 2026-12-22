import Link from 'next/link'
import { Copy } from 'copy-ink'
import { getList, getMetadata } from 'copy-ink/server'
import { ArticleCard } from '@/components/cards'
import { formatDate, href, langOf, words, type PageProps } from '@/lib/site'

const RECENT = 6

export async function generateMetadata({ params }: PageProps) {
  return getMetadata({ scope: 'journal', locale: await langOf(params) })
}

export default async function JournalPage({ params }: PageProps) {
  const lang = await langOf(params)
  const all = await getList('articles', { locale: lang })
  const lead = all.find((article) => article.data.featured) ?? all[0]
  const recent = new Set(all.filter((article) => article !== lead).slice(0, RECENT).map((article) => article.slug))
  const years = [...new Set(all.map((article) => article.data.date.slice(0, 4)))]

  return (
    <>
      <header className="page-head">
        <h1><Copy field="title" scope="journal" locale={lang} /></h1>
        <p className="lede"><Copy field="lede" scope="journal" locale={lang} /></p>
      </header>

      <section className="block">
        {[lead?.slug, null].map((slug) => (
          <div key={slug ?? 'recent'} className={slug ? 'lead' : 'articles'}>
            <Copy.List
              collection="articles"
              locale={lang}
              filter={(article) => (slug ? article.slug === slug : recent.has(article.slug) || (article.draft && article.slug !== lead?.slug))}
            >
              {(article) => (
                <ArticleCard
                  lang={lang}
                  article={article}
                  large={slug !== null}
                  title={<Copy field="title" />}
                  excerpt={<Copy field="excerpt" />}
                  cover={<Copy.Image field="cover" priority={slug !== null} sizes={slug ? '(max-width: 900px) 100vw, 60vw' : '(max-width: 700px) 100vw, 33vw'} />}
                />
              )}
            </Copy.List>
          </div>
        ))}
      </section>

      <section className="archive">
        <h2><Copy field="archiveTitle" scope="journal" locale={lang} /></h2>
        {years.map((year) => (
          <div key={year} className="archive-year">
            <h3>{year}</h3>
            <ul>
              <Copy.List collection="articles" locale={lang} filter={(article) => !article.draft && article.data.date.startsWith(year)}>
                {(article) => (
                  <li>
                    <Link href={href(lang, `/journal/${article.slug}`)} title={words(lang).more}><Copy field="title" /></Link>
                    <time dateTime={article.data.date}>{formatDate(lang, article.data.date, 'short')}</time>
                  </li>
                )}
              </Copy.List>
            </ul>
          </div>
        ))}
      </section>
    </>
  )
}
