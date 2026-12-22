'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, type ReactNode } from 'react'

export function NavLink({ href, children }: { href: string; children: ReactNode }) {
  const pathname = usePathname()
  const here = pathname === href || pathname.startsWith(`${href}/`)
  return <Link href={href} aria-current={here ? 'page' : undefined}>{children}</Link>
}

/** A plain disclosure, so the menu opens before any script has loaded. */
export function Menu({ label, children }: { label: string; children: ReactNode }) {
  const details = useRef<HTMLDetailsElement>(null)
  const pathname = usePathname()

  useEffect(() => {
    if (details.current) details.current.open = false
  }, [pathname])

  return (
    <details ref={details} className="menu">
      <summary>{label}</summary>
      {children}
    </details>
  )
}

export function LanguageSwitch() {
  const pathname = usePathname()
  const german = pathname === '/de' || pathname.startsWith('/de/')
  const bare = german ? pathname.slice(3) || '/' : pathname

  return (
    <span className="languages">
      <Link href={bare} hrefLang="en" lang="en" aria-label="English" aria-current={german ? undefined : 'true'}>EN</Link>
      <Link href={bare === '/' ? '/de' : `/de${bare}`} hrefLang="de" lang="de" aria-label="Deutsch" aria-current={german ? 'true' : undefined}>DE</Link>
    </span>
  )
}
