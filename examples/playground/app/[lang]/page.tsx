import Link from 'next/link'
import { Copy } from 'copy-ink'
import { getMetadata } from 'copy-ink/server'
import { ArticleCard, ProjectGrid } from '@/components/cards'
import { langOf, type PageProps } from '@/lib/lang'
import { formatNumber, href, words } from '@/lib/site'

export async function generateMetadata({ params }: PageProps) {
  const meta = await getMetadata({ scope: '', locale: await langOf(params) })
  return { ...meta, title: { absolute: meta.title ?? 'Wattgrund' } }
}

export default async function HomePage({ params }: PageProps) {
  const lang = await langOf(params)

  return (
    <Copy.Page scope="">
      <section className="hero">
        <div className="hero-text">
          <p className="eyebrow"><Copy field="hero.eyebrow" /></p>
          <h1><Copy field="hero.title" /></h1>
          <p className="lede"><Copy field="hero.text" /></p>
          <Link href={href(lang, '/work')} className="button"><Copy field="hero.cta" /></Link>
        </div>
        <div className="hero-image"><Copy.Image field="hero.image" priority sizes="(max-width: 900px) 100vw, 55vw" /></div>
      </section>

      <section className="intro">
        <h2><Copy field="intro.title" /></h2>
        <div className="prose"><Copy.Rich field="intro.text" /></div>
      </section>

      <figure className="wide-image"><Copy.Image field="intro.image" sizes="100vw" /></figure>

      <section className="facts">
        <Copy.Each field="facts">
          {(fact) => (
            <p>
              <strong>{formatNumber(lang, fact.value)}{fact.unit && <small>{fact.unit}</small>}</strong>
              <span>{fact.label}</span>
            </p>
          )}
        </Copy.Each>
      </section>

      <section className="block">
        <div className="block-head">
          <h2><Copy field="work.title" /></h2>
          <Link href={href(lang, '/work')} className="more">{words(lang).allWork}</Link>
        </div>
        <ProjectGrid lang={lang} limit={3} />
      </section>

      <section className="process">
        <h2><Copy field="process.title" /></h2>
        <ol>
          <Copy.Each field="process.steps">
            {(step) => (
              <li>
                <div className="frame"><Copy.Image node={step.image} sizes="(max-width: 700px) 70vw, 24vw" /></div>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </li>
            )}
          </Copy.Each>
        </ol>
      </section>

      <figure className="big-quote">
        <blockquote><Copy field="quote.text" /></blockquote>
        <figcaption><Copy field="quote.source" /></figcaption>
      </figure>

      <section className="block">
        <div className="block-head">
          <h2><Copy field="journal.title" /></h2>
          <Link href={href(lang, '/journal')} className="more">{words(lang).allArticles}</Link>
        </div>
        <div className="articles">
          <Copy.List collection="articles" limit={3} filter={(article) => article.data.cover !== undefined}>
            {(article) => (
              <ArticleCard
                lang={lang}
                article={article}
                title={<Copy field="title" />}
                excerpt={<Copy field="excerpt" />}
                cover={<Copy.Image field="cover" sizes="(max-width: 700px) 100vw, 33vw" />}
              />
            )}
          </Copy.List>
        </div>
      </section>

      <section className="visit">
        <div>
          <h2><Copy field="visit.title" /></h2>
          <p className="lede"><Copy field="visit.text" /></p>
          <Link href={href(lang, '/courses')} className="button"><Copy field="visit.cta" /></Link>
        </div>
        <div>
          <h3>{words(lang).findUs}</h3>
          <ul><Copy.Each field="stockists">{(place) => <li>{place}</li>}</Copy.Each></ul>
        </div>
      </section>
    </Copy.Page>
  )
}
