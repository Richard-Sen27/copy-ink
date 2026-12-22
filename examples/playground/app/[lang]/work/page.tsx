import Link from 'next/link'
import { Copy } from 'copy-ink'
import { getCopy, getMetadata } from 'copy-ink/server'
import { ProjectGrid } from '@/components/cards'
import { langOf, type PageProps } from '@/lib/lang'
import { asPrice, href, words } from '@/lib/site'

export async function generateMetadata({ params }: PageProps) {
  return getMetadata({ scope: 'work', locale: await langOf(params) })
}

export default async function WorkPage({ params }: PageProps) {
  const lang = await langOf(params)
  const page = await getCopy({ scope: 'work' })

  return (
    <Copy.Page scope="work">
      <header className="page-head">
        <h1><Copy field="title" /></h1>
        <p className="lede"><Copy field="lede" /></p>
      </header>

      <section className="block"><ProjectGrid lang={lang} /></section>

      <section className="callout commission">
        <div>
          <h2><Copy field="commission.title" /></h2>
          {page.has('commission.priceFrom') && <p className="price">{words(lang).from} <Copy field="commission.priceFrom" format={asPrice} /></p>}
        </div>
        <div className="prose">
          <Copy.Rich field="commission.text" />
          <Link href={href(lang, '/contact')} className="button"><Copy field="commission.cta" /></Link>
        </div>
      </section>
    </Copy.Page>
  )
}
