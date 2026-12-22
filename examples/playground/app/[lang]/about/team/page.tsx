import { Copy } from 'copy-ink'
import { getCopy, getMetadata, getOptions } from 'copy-ink/server'
import { langOf, type PageProps } from '@/lib/lang'
import { asDate, words } from '@/lib/site'

export async function generateMetadata({ params }: PageProps) {
  return getMetadata({ scope: 'about/team', locale: await langOf(params) })
}

export default async function TeamPage({ params }: PageProps) {
  const lang = await langOf(params)
  const page = await getCopy({ scope: 'about/team' })
  const t = words(lang)
  const languages = await getOptions({ collection: 'team', field: 'languages' })

  return (
    <Copy.Page scope="about/team">
      <header className="page-head">
        <h1><Copy field="title" /></h1>
        <p className="lede"><Copy field="lede" /></p>
      </header>

      <section className="team">
        <Copy.List collection="team">
          {(person) => (
            <article>
              <div className="frame"><Copy.Image field="photo" sizes="(max-width: 700px) 100vw, 25vw" /></div>
              <h2><Copy field="name" /></h2>
              <p className="role"><Copy field="role" /></p>
              <p><Copy field="bio" /></p>
              <dl>
                {person.data.since && <div><dt>{t.since}</dt><dd><Copy field="since" format={asDate('month')} /></dd></div>}
                <div>
                  <dt>{t.speaks}</dt>
                  <dd><Copy field="languages" format={languages.label} /></dd>
                </div>
              </dl>
            </article>
          )}
        </Copy.List>
      </section>

      {page.raw('hiring.open') === true && (
        <section className="callout">
          <h2><Copy field="hiring.title" /></h2>
          <p><Copy field="hiring.text" /></p>
        </section>
      )}
    </Copy.Page>
  )
}
