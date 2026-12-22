import { Copy } from 'copy-ink'
import { getMetadata } from 'copy-ink/server'
import { langOf, type PageProps } from '@/lib/lang'
import { formatPrice } from '@/lib/site'

export async function generateMetadata({ params }: PageProps) {
  return getMetadata({ scope: 'courses/vouchers', locale: await langOf(params) })
}

// Nobody has translated this page yet, so the German one shows the English text.
export default async function VouchersPage({ params }: PageProps) {
  const lang = await langOf(params)

  return (
    <Copy.Page scope="courses/vouchers">
      <section className="voucher">
        <div className="frame"><Copy.Image field="image" priority sizes="(max-width: 900px) 100vw, 50vw" /></div>
        <div>
          <h1><Copy field="title" /></h1>
          <p className="lede"><Copy field="lede" /></p>
          <h2><Copy field="amountsTitle" /></h2>
          <ul className="amounts">
            <Copy.Each field="amounts">{(amount) => <li>{formatPrice(lang, amount)}</li>}</Copy.Each>
          </ul>
          <div className="prose"><Copy.Rich field="terms" /></div>
        </div>
      </section>
    </Copy.Page>
  )
}
