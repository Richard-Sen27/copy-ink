import Link from 'next/link'
import { Copy } from 'copy-ink'
import { getMetadata } from 'copy-ink/server'
import { ArticleCard, ProjectGrid } from '@/components/cards'
import { formatNumber, href, langOf, words, type PageProps } from '@/lib/site'

export async function generateMetadata({ params }: PageProps) {
  const meta = await getMetadata({ scope: '', locale: await langOf(params) })
  return { ...meta, title: { absolute: meta.title ?? 'Wattgrund' } }
}

export default async function HomePage({ params }: PageProps) {
  const lang = await langOf(params)

  return (
    <>
      <section className="hero">
        <div className="hero-text">
          <p className="eyebrow"><Copy field="hero.eyebrow" scope="" locale={lang} /></p>
          <h1><Copy field="hero.title" scope="" locale={lang} /></h1>
          <p className="lede"><Copy field="hero.text" scope="" locale={lang} /></p>
          <Link href={href(lang, '/work')} className="button"><Copy field="hero.cta" scope="" locale={lang} /></Link>
        </div>
        <div className="hero-image"><Copy.Image field="hero.image" scope="" locale={lang} priority sizes="(max-width: 900px) 100vw, 55vw" /></div>
      </section>

      <section className="intro">
        <h2><Copy field="intro.title" scope="" locale={lang} /></h2>
        <div className="prose"><Copy.Rich field="intro.text" scope="" locale={lang} /></div>
      </section>

      <figure className="wide-image"><Copy.Image field="intro.image" scope="" locale={lang} sizes="100vw" /></figure>

      <section className="facts">
        <Copy.Each field="facts" scope="" locale={lang}>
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
          <h2><Copy field="work.title" scope="" locale={lang} /></h2>
          <Link href={href(lang, '/work')} className="more">{words(lang).allWork}</Link>
        </div>
        <ProjectGrid lang={lang} limit={3} />
      </section>

      <section className="process">
        <h2><Copy field="process.title" scope="" locale={lang} /></h2>
        <ol>
          <Copy.Each field="process.steps" scope="" locale={lang}>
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
        <blockquote><Copy field="quote.text" scope="" locale={lang} /></blockquote>
        <figcaption><Copy field="quote.source" scope="" locale={lang} /></figcaption>
      </figure>

      <section className="block">
        <div className="block-head">
          <h2><Copy field="journal.title" scope="" locale={lang} /></h2>
          <Link href={href(lang, '/journal')} className="more">{words(lang).allArticles}</Link>
        </div>
        <div className="articles">
          <Copy.List collection="articles" locale={lang} limit={3} filter={(article) => article.data.cover !== undefined}>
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
          <h2><Copy field="visit.title" scope="" locale={lang} /></h2>
          <p className="lede"><Copy field="visit.text" scope="" locale={lang} /></p>
          <Link href={href(lang, '/courses')} className="button"><Copy field="visit.cta" scope="" locale={lang} /></Link>
        </div>
        <div>
          <h3>{words(lang).findUs}</h3>
          <ul><Copy.Each field="stockists" scope="" locale={lang}>{(place) => <li>{place}</li>}</Copy.Each></ul>
        </div>
      </section>
    </>
  )
}
