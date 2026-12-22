import { Copy } from 'copy-ink'
import { getCopy, getMetadata } from 'copy-ink/server'
import { langOf, type PageProps } from '@/lib/lang'
import { asDate, words } from '@/lib/site'

export async function generateMetadata({ params }: PageProps) {
  return getMetadata({ scope: 'contact', locale: await langOf(params) })
}

export default async function ContactPage({ params }: PageProps) {
  const lang = await langOf(params)
  const page = await getCopy({ scope: 'contact' })
  const [from, until] = [page.get('closed.from'), page.get('closed.until')]
  const t = words(lang)

  return (
    <Copy.Page scope="contact">
      <header className="page-head">
        <h1><Copy field="title" /></h1>
        <p className="lede"><Copy field="lede" /></p>
      </header>

      <section className="contact">
        <div>
          <h2>{t.visit}</h2>
          <address><Copy field="address" /></address>
          <h2>{t.write}</h2>
          <p><a href={`mailto:${page.get('email')}`}><Copy field="email" /></a></p>
          <h2>{t.call}</h2>
          <p><a href={`tel:${page.get('phone').replace(/\s/g, '')}`}><Copy field="phone" /></a></p>
        </div>
        <div>
          <h2><Copy field="hoursTitle" /></h2>
          <dl className="hours">
            <Copy.Each field="hours">
              {(line) => <div><dt>{line.days}</dt><dd>{line.time}</dd></div>}
            </Copy.Each>
          </dl>
          {from && until && <p className="closed"><strong>{t.closed}</strong> <Copy field="closed.from" format={asDate()} /> {t.to} <Copy field="closed.until" format={asDate()} /></p>}
        </div>
      </section>

      <figure className="wide-image low"><Copy.Image field="image" sizes="100vw" /></figure>

      <section className="intro">
        <h2><Copy field="directionsTitle" /></h2>
        <div className="prose"><Copy.Rich field="directions" /></div>
      </section>
    </Copy.Page>
  )
}
