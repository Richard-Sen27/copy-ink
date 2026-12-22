import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import { CopyInkScripts } from 'copy-ink/server'
import { Footer, Header } from '@/components/chrome'
import { langOf } from '@/lib/lang'
import { LANGS, words } from '@/lib/site'
import '../../copy-ink.setup'
import '../site.css'

export const metadata: Metadata = {
  metadataBase: new URL('http://localhost:4400'),
  title: { default: 'Wattgrund', template: '%s · Wattgrund' },
  icons: '/favicon.svg',
}

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f3eee5' },
    { media: '(prefers-color-scheme: dark)', color: '#161b1c' },
  ],
}

export function generateStaticParams() {
  return LANGS.map((lang) => ({ lang }))
}

export default async function SiteLayout({ children, params }: { children: ReactNode; params: Promise<{ lang: string }> }) {
  const lang = await langOf(params)

  return (
    <html lang={lang}>
      <body>
        <a href="#content" className="skip">{words(lang).skip}</a>
        <Header lang={lang} />
        <main id="content">{children}</main>
        <Footer lang={lang} />
        <CopyInkScripts />
      </body>
    </html>
  )
}
