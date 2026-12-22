import { Copy } from 'copy-ink'
import { getMetadata } from 'copy-ink/server'
import { formatPrice, langOf, type PageProps } from '@/lib/site'

export async function generateMetadata({ params }: PageProps) {
  return getMetadata({ scope: 'courses/vouchers', locale: await langOf(params) })
}

// Nobody has translated this page yet, so the German one shows the English text.
export default async function VouchersPage({ params }: PageProps) {
  const lang = await langOf(params)

  return (
    <section className="voucher">
      <div className="frame"><Copy.Image field="image" scope="courses/vouchers" locale={lang} priority sizes="(max-width: 900px) 100vw, 50vw" /></div>
      <div>
        <h1><Copy field="title" scope="courses/vouchers" locale={lang} /></h1>
        <p className="lede"><Copy field="lede" scope="courses/vouchers" locale={lang} /></p>
        <h2><Copy field="amountsTitle" scope="courses/vouchers" locale={lang} /></h2>
        <ul className="amounts">
          <Copy.Each field="amounts" scope="courses/vouchers" locale={lang}>{(amount) => <li>{formatPrice(lang, amount)}</li>}</Copy.Each>
        </ul>
        <div className="prose"><Copy.Rich field="terms" scope="courses/vouchers" locale={lang} /></div>
      </div>
    </section>
  )
}
