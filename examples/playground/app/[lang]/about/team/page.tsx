import { Copy } from 'copy-ink'
import { getCopy, getMetadata } from 'copy-ink/server'
import { formatDate, langOf, optionName, words, type PageProps } from '@/lib/site'

export async function generateMetadata({ params }: PageProps) {
  return getMetadata({ scope: 'about/team', locale: await langOf(params) })
}

export default async function TeamPage({ params }: PageProps) {
  const lang = await langOf(params)
  const page = await getCopy({ scope: 'about/team', locale: lang })
  const t = words(lang)

  return (
    <>
      <header className="page-head">
        <h1><Copy field="title" scope="about/team" locale={lang} /></h1>
        <p className="lede"><Copy field="lede" scope="about/team" locale={lang} /></p>
      </header>

      <section className="team">
        <Copy.List collection="team" locale={lang}>
          {(person) => (
            <article>
              <div className="frame"><Copy.Image field="photo" sizes="(max-width: 700px) 100vw, 25vw" /></div>
              <h2><Copy field="name" /></h2>
              <p className="role"><Copy field="role" /></p>
              <p><Copy field="bio" /></p>
              <dl>
                {person.data.since && <div><dt>{t.since}</dt><dd>{formatDate(lang, person.data.since, 'month')}</dd></div>}
                <div>
                  <dt>{t.speaks}</dt>
                  <dd className="comma-list"><Copy.Each field="languages">{(code) => <span>{optionName(lang, code)}</span>}</Copy.Each></dd>
                </div>
              </dl>
            </article>
          )}
        </Copy.List>
      </section>

      {page.raw('hiring.open') === true && (
        <section className="callout">
          <h2><Copy field="hiring.title" scope="about/team" locale={lang} /></h2>
          <p><Copy field="hiring.text" scope="about/team" locale={lang} /></p>
        </section>
      )}
    </>
  )
}
