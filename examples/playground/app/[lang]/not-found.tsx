'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { href, words } from '@/lib/site'

export default function NotFound() {
  const lang = usePathname().startsWith('/de') ? 'de' : 'en'
  const t = words(lang)

  return (
    <header className="page-head">
      <h1>{t.lost}</h1>
      <p className="lede">{t.lostText}</p>
      <Link href={href(lang, '/')} className="button">{t.home}</Link>
    </header>
  )
}
