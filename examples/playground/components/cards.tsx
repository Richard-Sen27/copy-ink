import Link from 'next/link'
import type { ReactNode } from 'react'
import { Copy, type CollectionItem, type ItemData } from 'copy-ink'
import { formatDate, href, optionName, words, type Lang } from '@/lib/site'

export function ArticleMeta({ lang, article }: { lang: Lang; article: CollectionItem<ItemData<'articles'>> }) {
  const { date, topics } = article.data
  return (
    <p className="meta">
      {article.draft && <strong className="draft">{words(lang).draft}</strong>}
      <time dateTime={date}>{formatDate(lang, date)}</time>
      {topics.length > 0 && <span>{topics.map((topic) => optionName(lang, topic)).join(', ')}</span>}
    </p>
  )
}

/** Title and picture arrive as elements, because only the page that lists them knows the item. */
export function ArticleCard({ lang, article, title, excerpt, cover, large = false }: {
  lang: Lang
  article: CollectionItem<ItemData<'articles'>>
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
export function ProjectGrid({ lang, limit }: { lang: Lang; limit?: number }) {
  return (
    <div className={`projects${limit ? ' few' : ''}`}>
      <Copy.List collection="projects" locale={lang} limit={limit}>
        {(project) => (
          <article className="project-card">
            <div className="frame"><Copy.Image field="cover" sizes="(max-width: 700px) 100vw, 40vw" /></div>
            <p className="meta">
              {project.draft && <strong className="draft">{words(lang).draft}</strong>}
              <span>{optionName(lang, project.data.kind)}</span>
              <span>{project.data.year}</span>
            </p>
            <h3><Link href={href(lang, `/work/${project.slug}`)}><Copy field="title" /></Link></h3>
            <p><Copy field="summary" /></p>
          </article>
        )}
      </Copy.List>
    </div>
  )
}
