import { Copy } from 'copy-ink'
import { getMetadata } from 'copy-ink/server'
import { langOf, type PageProps } from '@/lib/site'

export async function generateMetadata({ params }: PageProps) {
  return getMetadata({ scope: 'about', locale: await langOf(params) })
}

export default async function AboutPage({ params }: PageProps) {
  const lang = await langOf(params)

  return (
    <>
      <header className="page-head">
        <h1><Copy field="title" scope="about" locale={lang} /></h1>
        <p className="lede"><Copy field="lede" scope="about" locale={lang} /></p>
      </header>

      <figure className="wide-image low"><Copy.Image field="flatsImage" scope="about" locale={lang} priority sizes="100vw" /></figure>

      <section className="split">
        <div className="prose"><Copy.Rich field="story" scope="about" locale={lang} /></div>
        <div className="frame tall"><Copy.Image field="benchImage" scope="about" locale={lang} sizes="(max-width: 900px) 100vw, 40vw" /></div>
      </section>

      <section className="timeline">
        <ol>
          <Copy.Each field="timeline" scope="about" locale={lang}>
            {(entry) => (
              <li>
                <strong>{entry.year}</strong>
                <div>
                  <h3>{entry.title}</h3>
                  <p>{entry.text}</p>
                </div>
              </li>
            )}
          </Copy.Each>
        </ol>
      </section>

      <section className="principles">
        <h2><Copy field="principlesTitle" scope="about" locale={lang} /></h2>
        <ul>
          <Copy.Each field="principles" scope="about" locale={lang}>{(principle) => <li>{principle}</li>}</Copy.Each>
        </ul>
      </section>
    </>
  )
}
