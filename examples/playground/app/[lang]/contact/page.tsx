import { Copy } from 'copy-ink'
import { getCopy, getMetadata } from 'copy-ink/server'
import { formatDate, langOf, words, type PageProps } from '@/lib/site'

export async function generateMetadata({ params }: PageProps) {
  return getMetadata({ scope: 'contact', locale: await langOf(params) })
}

export default async function ContactPage({ params }: PageProps) {
  const lang = await langOf(params)
  const page = await getCopy({ scope: 'contact', locale: lang })
  const [from, until] = [page.get('closed.from'), page.get('closed.until')]
  const t = words(lang)

  return (
    <>
      <header className="page-head">
        <h1><Copy field="title" scope="contact" locale={lang} /></h1>
        <p className="lede"><Copy field="lede" scope="contact" locale={lang} /></p>
      </header>

      <section className="contact">
        <div>
          <h2>{t.visit}</h2>
          <address><Copy field="address" scope="contact" locale={lang} /></address>
          <h2>{t.write}</h2>
          <p><a href={`mailto:${page.get('email')}`}><Copy field="email" scope="contact" locale={lang} /></a></p>
          <h2>{t.call}</h2>
          <p><a href={`tel:${page.get('phone').replace(/\s/g, '')}`}><Copy field="phone" scope="contact" locale={lang} /></a></p>
        </div>
        <div>
          <h2><Copy field="hoursTitle" scope="contact" locale={lang} /></h2>
          <dl className="hours">
            <Copy.Each field="hours" scope="contact" locale={lang}>
              {(line) => <div><dt>{line.days}</dt><dd>{line.time}</dd></div>}
            </Copy.Each>
          </dl>
          {from && until && <p className="closed"><strong>{t.closed}</strong> {formatDate(lang, from)} {t.to} {formatDate(lang, until)}</p>}
        </div>
      </section>

      <figure className="wide-image low"><Copy.Image field="image" scope="contact" locale={lang} sizes="100vw" /></figure>

      <section className="intro">
        <h2><Copy field="directionsTitle" scope="contact" locale={lang} /></h2>
        <div className="prose"><Copy.Rich field="directions" scope="contact" locale={lang} /></div>
      </section>
    </>
  )
}
