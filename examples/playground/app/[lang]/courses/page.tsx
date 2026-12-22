import Link from 'next/link'
import { Copy } from 'copy-ink'
import { getMetadata } from 'copy-ink/server'
import { formatDate, formatPrice, href, langOf, optionName, words, type PageProps } from '@/lib/site'

export async function generateMetadata({ params }: PageProps) {
  return getMetadata({ scope: 'courses', locale: await langOf(params) })
}

export default async function CoursesPage({ params }: PageProps) {
  const lang = await langOf(params)
  const t = words(lang)

  return (
    <>
      <header className="page-head">
        <h1><Copy field="title" scope="courses" locale={lang} /></h1>
        <p className="lede"><Copy field="lede" scope="courses" locale={lang} /></p>
      </header>

      <figure className="wide-image low"><Copy.Image field="image" scope="courses" locale={lang} priority sizes="100vw" /></figure>

      <section className="dates">
        <div className="block-head">
          <h2><Copy field="datesTitle" scope="courses" locale={lang} /></h2>
          <p className="taught">
            {t.taughtIn}{' '}
            <span className="comma-list"><Copy.Each field="languages" scope="courses" locale={lang}>{(code) => <span>{optionName(lang, code)}</span>}</Copy.Each></span>
          </p>
        </div>
        <table>
          <thead>
            <tr><th scope="col">{t.date}</th><th scope="col">{t.course}</th><th scope="col">{t.level}</th><th scope="col">{t.length}</th><th scope="col">{t.price}</th><th scope="col">{t.places}</th></tr>
          </thead>
          <tbody>
            <Copy.Each field="dates" scope="courses" locale={lang}>
              {(course) => (
                <tr className={course.full ? 'full' : undefined}>
                  <td data-label={t.date}>{formatDate(lang, course.date)}</td>
                  <th scope="row">{course.name}</th>
                  <td data-label={t.level}>{optionName(lang, course.level)}</td>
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
          <h2><Copy field="includedTitle" scope="courses" locale={lang} /></h2>
          <ul className="ticks">
            <Copy.Each field="included" scope="courses" locale={lang}>{(item) => <li>{item}</li>}</Copy.Each>
          </ul>
        </div>
        <div className="questions">
          <h2><Copy field="questionsTitle" scope="courses" locale={lang} /></h2>
          <Copy.Each field="questions" scope="courses" locale={lang}>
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
        <h2><Copy field="voucherTitle" scope="courses" locale={lang} /></h2>
        <Link href={href(lang, '/courses/vouchers')} className="button"><Copy field="voucherLink" scope="courses" locale={lang} /></Link>
      </section>
    </>
  )
}
