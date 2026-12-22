import { notFound } from 'next/navigation'
import { setCopyLocale } from 'copy-ink/server'
import type { Lang } from './site'

export interface PageProps {
  params: Promise<{ lang: string }>
}

export interface ItemPageProps {
  params: Promise<{ lang: string; slug: string }>
}

/**
 * The language of a page, from its address. Every page and layout calls this
 * first, so nothing below them has to be told which language it is in.
 */
export async function langOf(params: Promise<{ lang: string }>): Promise<Lang> {
  const { lang } = await params
  if (lang !== 'en' && lang !== 'de') notFound()

  setCopyLocale(lang)
  return lang
}
