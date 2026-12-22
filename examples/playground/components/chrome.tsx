import Link from 'next/link'
import { Copy } from 'copy-ink'
import { getCopy } from 'copy-ink/server'
import { href, words, type Lang } from '@/lib/site'
import { LanguageSwitch, Menu, NavLink } from './navigation'

export async function Header({ lang }: { lang: Lang }) {
  const site = await getCopy({ scope: '_global', locale: lang })
  const links = (
    <ul>
      <Copy.Each field="nav.links" scope="_global" locale={lang}>
        {(link) => <li><NavLink href={href(lang, link.href)}>{link.label}</NavLink></li>}
      </Copy.Each>
    </ul>
  )

  return (
    <>
      {site.raw('notice.show') === true && (
        <p className="notice"><Copy field="notice.text" scope="_global" locale={lang} /></p>
      )}
      <header className="site-header">
        <Link href={href(lang, '/')} className="wordmark">
          <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M8 5h16M10 5c0 5-6 7-6 13 0 6 5 9 12 9s12-3 12-9c0-6-6-8-6-13" /><path d="M5 19c4-3 7 3 11 0s7 3 11 0" /></svg>
          <Copy field="companyName" scope="_global" locale={lang} />
        </Link>
        <nav className="wide-nav" aria-label={words(lang).menu}>{links}</nav>
        <LanguageSwitch />
        <Menu label={words(lang).menu}><nav aria-label={words(lang).menu}>{links}</nav></Menu>
      </header>
    </>
  )
}

export function Footer({ lang }: { lang: Lang }) {
  return (
    <footer className="site-footer">
      <div className="footer-top">
        <p className="footer-note"><Copy field="footer.note" scope="_global" locale={lang} /></p>
        <Copy.Each field="footer.columns" scope="_global" locale={lang}>
          {(column) => (
            <div>
              <h2>{column.title}</h2>
              <ul>
                {column.links?.map((link) => (
                  <li key={link.href}><Link href={href(lang, link.href)}>{link.label}</Link></li>
                ))}
              </ul>
            </div>
          )}
        </Copy.Each>
      </div>
      <p className="legal"><Copy field="legalLine" scope="_global" locale={lang} /></p>
    </footer>
  )
}
