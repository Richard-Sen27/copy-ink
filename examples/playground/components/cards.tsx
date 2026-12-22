import Link from 'next/link'
import type { ReactNode } from 'react'
import { Copy, type CollectionItem, type ItemData } from 'copy-ink'
import { getOptions } from 'copy-ink/server'
import { asDate, href, words, type Lang } from '@/lib/site'

type Article = CollectionItem<ItemData<'articles'>>

/** Wraps itself in the article, so it can stand anywhere, inside a list or not. */
export async function ArticleMeta({ lang, article }: { lang: Lang; article: Article }) {
  const { date, topics } = article.data
  const { label } = await getOptions({ collection: 'articles', field: 'topics' })

  return (
    <Copy.Item collection="articles" item={article.slug}>
      <p className="meta">
        {article.draft && <strong className="draft">{words(lang).draft}</strong>}
        <time dateTime={date}><Copy field="date" format={asDate()} /></time>
        {topics.length > 0 && <span><Copy field="topics" format={label} /></span>}
      </p>
    </Copy.Item>
  )
}

/** Title and picture arrive as elements, because only the page that lists them knows the item. */
export function ArticleCard({ lang, article, title, excerpt, cover, large = false }: {
  lang: Lang
  article: Article
  title: ReactNode
  excerpt: ReactNode
  cover: ReactNode
  large?: boolean
}) {
  return (
    <article className={`article-card${large ? ' large' : ''}${article.data.cover ? '' : ' bare'}`}>
      {article.data.cover && <div className="frame">{cover}</div>}
      <div>
        <ArticleMeta lang={lang} article={article} />
        <h3><Link href={href(lang, `/journal/${article.slug}`)}>{title}</Link></h3>
        <p>{excerpt}</p>
      </div>
    </article>
  )
}

/** The projects, in the order somebody dragged them into. */
export async function ProjectGrid({ lang, limit }: { lang: Lang; limit?: number }) {
  const kinds = await getOptions({ collection: 'projects', field: 'kind' })

  return (
    <div className={`projects${limit ? ' few' : ''}`}>
      <Copy.List collection="projects" limit={limit}>
        {(project) => (
          <article className="project-card">
            <div className="frame"><Copy.Image field="cover" sizes="(max-width: 700px) 100vw, 40vw" /></div>
            <p className="meta">
              {project.draft && <strong className="draft">{words(lang).draft}</strong>}
              <span><Copy field="kind" format={kinds.label} /></span>
              <span><Copy field="year" /></span>
            </p>
            <h3><Link href={href(lang, `/work/${project.slug}`)}><Copy field="title" /></Link></h3>
            <p><Copy field="summary" /></p>
          </article>
        )}
      </Copy.List>
    </div>
  )
}
