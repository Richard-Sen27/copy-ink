import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Copy } from 'copy-ink'
import { getItem, getList, getSlugs } from 'copy-ink/server'
import { formatNumber, href, langOf, optionName, words, type ItemPageProps } from '@/lib/site'

export async function generateStaticParams() {
  return (await getSlugs('projects', { locale: 'en' })).map((slug) => ({ slug }))
}

export async function generateMetadata({ params }: ItemPageProps) {
  const project = await getItem('projects', (await params).slug, { locale: await langOf(params) })
  return project ? { title: project.data.title, description: project.data.summary } : {}
}

export default async function ProjectPage({ params }: ItemPageProps) {
  const { slug } = await params
  const lang = await langOf(params)
  const project = await getItem('projects', slug, { locale: lang })
  if (!project) notFound()

  const { kind, year, pieces } = project.data
  const t = words(lang)
  const all = await getList('projects', { locale: lang })
  const next = all[(all.findIndex((entry) => entry.slug === slug) + 1) % all.length]

  return (
    <Copy.Item collection="projects" item={slug} locale={lang}>
      <article className="project">
        <div className="frame"><Copy.Image field="cover" priority sizes="(max-width: 900px) 100vw, 50vw" /></div>
        <div className="project-text">
          <Link href={href(lang, '/work')} className="back">{t.allWork}</Link>
          <h1><Copy field="title" /></h1>
          <p className="lede"><Copy field="summary" /></p>
          <div className="prose"><Copy.Rich field="body" /></div>
          <dl>
            <div><dt>{t.kind}</dt><dd>{optionName(lang, kind)}</dd></div>
            <div>
              <dt>{t.techniques}</dt>
              <dd className="comma-list"><Copy.Each field="techniques">{(name) => <span>{optionName(lang, name)}</span>}</Copy.Each></dd>
            </div>
            {project.data.client && <div><dt>{t.client}</dt><dd><Copy field="client" /></dd></div>}
            {year && <div><dt>{t.year}</dt><dd>{year}</dd></div>}
            {pieces && <div><dt>{t.pieces}</dt><dd>{formatNumber(lang, pieces)}</dd></div>}
          </dl>
        </div>
      </article>

      <section className="gallery">
        <Copy.Each field="gallery">
          {(picture) => <div className="frame"><Copy.Image node={picture} sizes="(max-width: 700px) 100vw, 50vw" /></div>}
        </Copy.Each>
      </section>

      {next && next.slug !== slug && (
        <Link href={href(lang, `/work/${next.slug}`)} className="next"><span>{t.next}</span>{next.data.title}</Link>
      )}
    </Copy.Item>
  )
}
