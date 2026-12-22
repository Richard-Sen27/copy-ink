import { notFound } from 'next/navigation'

export type Lang = 'en' | 'de'
export const LANGS: readonly Lang[] = ['en', 'de']

export interface PageProps {
  params: Promise<{ lang: string }>
}

export interface ItemPageProps {
  params: Promise<{ lang: string; slug: string }>
}

export async function langOf(params: Promise<{ lang: string }>): Promise<Lang> {
  const { lang } = await params
  return lang === 'en' || lang === 'de' ? lang : notFound()
}

/** An address as content has it, `/work`, in the language of the page it is on. */
export function href(lang: Lang, path: string): string {
  if (lang === 'en' || !path.startsWith('/')) return path
  return path === '/' ? '/de' : `/de${path}`
}

const tag = { en: 'en-GB', de: 'de-DE' } as const

export function formatDate(lang: Lang, value: string | undefined, style: 'long' | 'short' | 'month' = 'long'): string {
  if (!value) return ''
  const options: Intl.DateTimeFormatOptions = {
    long: { day: 'numeric', month: 'long', year: 'numeric' } as const,
    short: { day: 'numeric', month: 'short' } as const,
    month: { month: 'long', year: 'numeric' } as const,
  }[style]
  return new Intl.DateTimeFormat(tag[lang], { ...options, timeZone: 'UTC' }).format(new Date(value))
}

export function formatPrice(lang: Lang, value: number): string {
  return new Intl.NumberFormat(tag[lang], { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(value)
}

export function formatNumber(lang: Lang, value: number): string {
  return new Intl.NumberFormat(tag[lang]).format(value)
}

/** Interface words: part of the design rather than of the content. */
const WORDS = {
  en: {
    menu: 'Menu', skip: 'Skip to content', allWork: 'All work', allArticles: 'All articles', readTime: 'min read',
    year: 'Year', pieces: 'Pieces', kind: 'Kind', techniques: 'Techniques', client: 'Made for', from: 'from',
    since: 'Here since', speaks: 'Speaks', taughtIn: 'Taught in', date: 'Date', course: 'Course', level: 'Level',
    length: 'Length', price: 'Price', places: 'Places', full: 'Fully booked', free: 'Places left', day: 'day', days: 'days',
    findUs: 'Find our work at', write: 'Write', call: 'Call', visit: 'Visit', closed: 'Closed', to: 'to', more: 'Read on',
    lost: 'This page is out with the tide', lostText: 'It may come back in six hours. Until then, the front page is a good place to wait.', home: 'To the front page',
    next: 'Next', draft: 'Draft',
  },
  de: {
    menu: 'Menü', skip: 'Zum Inhalt', allWork: 'Alle Arbeiten', allArticles: 'Alle Beiträge', readTime: 'Min. Lesezeit',
    year: 'Jahr', pieces: 'Stück', kind: 'Art', techniques: 'Technik', client: 'Für', from: 'ab',
    since: 'Dabei seit', speaks: 'Spricht', taughtIn: 'Kurssprachen', date: 'Datum', course: 'Kurs', level: 'Niveau',
    length: 'Dauer', price: 'Preis', places: 'Plätze', full: 'Ausgebucht', free: 'Plätze frei', day: 'Tag', days: 'Tage',
    findUs: 'Hier gibt es unsere Sachen', write: 'Schreiben', call: 'Anrufen', visit: 'Vorbeikommen', closed: 'Geschlossen', to: 'bis', more: 'Weiterlesen',
    lost: 'Diese Seite ist mit der Ebbe hinaus', lostText: 'Vielleicht kommt sie in sechs Stunden zurück. Bis dahin wartet es sich gut auf der Startseite.', home: 'Zur Startseite',
    next: 'Weiter', draft: 'Entwurf',
  },
} as const

export const words = (lang: Lang) => WORDS[lang]

/** What a stored option is called on the page. */
const OPTIONS: Record<Lang, Record<string, string>> = {
  en: {
    firing: 'Firing', glaze: 'Glazes', clay: 'Clay', making: 'Making', coast: 'The coast', workshop: 'Workshop life', courses: 'Courses', care: 'Care',
    tableware: 'Tableware', lighting: 'Lighting', vessels: 'Vessels', 'one-off': 'One-off',
    thrown: 'Wheel-thrown', built: 'Hand-built', cast: 'Slip-cast', salt: 'Salt-fired',
    beginner: 'Beginners', intermediate: 'Some experience', all: 'Everyone',
    de: 'German', en: 'English', da: 'Danish', es: 'Spanish',
  },
  de: {
    firing: 'Brennen', glaze: 'Glasuren', clay: 'Ton', making: 'Machen', coast: 'Küste', workshop: 'Werkstatt', courses: 'Kurse', care: 'Pflege',
    tableware: 'Geschirr', lighting: 'Licht', vessels: 'Gefäße', 'one-off': 'Einzelstück',
    thrown: 'Gedreht', built: 'Aufgebaut', cast: 'Gegossen', salt: 'Salzbrand',
    beginner: 'Anfänger', intermediate: 'Mit Erfahrung', all: 'Alle',
    de: 'Deutsch', en: 'Englisch', da: 'Dänisch', es: 'Spanisch',
  },
}

export const optionName = (lang: Lang, value: string): string => OPTIONS[lang][value] ?? value
