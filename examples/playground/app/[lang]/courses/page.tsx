import Link from 'next/link'
import { Copy } from 'copy-ink'
import { getMetadata, getOptions } from 'copy-ink/server'
import { langOf, type PageProps } from '@/lib/lang'
import { formatDate, formatPrice, href, words } from '@/lib/site'

export async function generateMetadata({ params }: PageProps) {
  return getMetadata({ scope: 'courses', locale: await langOf(params) })
}

export default async function CoursesPage({ params }: PageProps) {
  const lang = await langOf(params)
  const t = words(lang)
  const languages = await getOptions({ scope: 'courses', field: 'languages' })
  const levels = await getOptions({ scope: 'courses', field: 'dates.level' })

  return (
    <Copy.Page scope="courses">
      <header className="page-head">
        <h1><Copy field="title" /></h1>
        <p className="lede"><Copy field="lede" /></p>
      </header>

      <figure className="wide-image low"><Copy.Image field="image" priority sizes="100vw" /></figure>

      <section className="dates">
        <div className="block-head">
          <h2><Copy field="datesTitle" /></h2>
          <p className="taught">
            {t.taughtIn}{' '}
            <Copy field="languages" format={languages.label} />
          </p>
        </div>
        <table>
          <thead>
            <tr><th scope="col">{t.date}</th><th scope="col">{t.course}</th><th scope="col">{t.level}</th><th scope="col">{t.length}</th><th scope="col">{t.price}</th><th scope="col">{t.places}</th></tr>
          </thead>
          <tbody>
            <Copy.Each field="dates">
              {(course) => (
                <tr className={course.full ? 'full' : undefined}>
                  <td data-label={t.date}>{formatDate(lang, course.date)}</td>
                  <th scope="row">{course.name}</th>
                  <td data-label={t.level}>{levels.label(course.level)}</td>
                  <td data-label={t.length}>{course.days} {course.days === 1 ? t.day : t.days}</td>
                  <td data-label={t.price}>{course.price !== undefined && formatPrice(lang, course.price)}</td>
                  <td data-label={t.places}><span className="places">{course.full ? t.full : t.free}</span></td>
                </tr>
              )}
            </Copy.Each>
          </tbody>
        </table>
      </section>

      <section className="split even">
        <div>
          <h2><Copy field="includedTitle" /></h2>
          <ul className="ticks">
            <Copy.Each field="included">{(item) => <li>{item}</li>}</Copy.Each>
          </ul>
        </div>
        <div className="questions">
          <h2><Copy field="questionsTitle" /></h2>
          <Copy.Each field="questions">
            {(entry) => (
              <details>
                <summary>{entry.question}</summary>
                <p>{entry.answer}</p>
              </details>
            )}
          </Copy.Each>
        </div>
      </section>

      <section className="callout">
        <h2><Copy field="voucherTitle" /></h2>
        <Link href={href(lang, '/courses/vouchers')} className="button"><Copy field="voucherLink" /></Link>
      </section>
    </Copy.Page>
  )
}
