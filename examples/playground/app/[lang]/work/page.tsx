import Link from 'next/link'
import { Copy } from 'copy-ink'
import { getCopy, getMetadata } from 'copy-ink/server'
import { ProjectGrid } from '@/components/cards'
import { formatPrice, href, langOf, words, type PageProps } from '@/lib/site'

export async function generateMetadata({ params }: PageProps) {
  return getMetadata({ scope: 'work', locale: await langOf(params) })
}

export default async function WorkPage({ params }: PageProps) {
  const lang = await langOf(params)
  const page = await getCopy({ scope: 'work', locale: lang })
  const price = page.raw('commission.priceFrom')

  return (
    <>
      <header className="page-head">
        <h1><Copy field="title" scope="work" locale={lang} /></h1>
        <p className="lede"><Copy field="lede" scope="work" locale={lang} /></p>
      </header>

      <section className="block"><ProjectGrid lang={lang} /></section>

      <section className="callout commission">
        <div>
          <h2><Copy field="commission.title" scope="work" locale={lang} /></h2>
          {typeof price === 'number' && <p className="price">{words(lang).from} {formatPrice(lang, price)}</p>}
        </div>
        <div className="prose">
          <Copy.Rich field="commission.text" scope="work" locale={lang} />
          <Link href={href(lang, '/contact')} className="button"><Copy field="commission.cta" scope="work" locale={lang} /></Link>
        </div>
      </section>
    </>
  )
}
