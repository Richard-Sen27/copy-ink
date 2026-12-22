/** Transliterations that a plain diacritic strip would get wrong or miss. */
const TRANSLITERATIONS: Readonly<Record<string, string>> = {
  // Latin
  ß: 'ss', ä: 'ae', ö: 'oe', ü: 'ue', æ: 'ae', œ: 'oe', ø: 'o', å: 'a',
  đ: 'd', ð: 'd', þ: 'th', ł: 'l', ħ: 'h', ı: 'i', ŋ: 'n',
  // Cyrillic
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'zh', з: 'z',
  и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r',
  с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh',
  щ: 'shch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
  є: 'ye', і: 'i', ї: 'yi', ґ: 'g', ў: 'u',
  ђ: 'dj', ј: 'j', љ: 'lj', њ: 'nj', ћ: 'c', џ: 'dz', ѓ: 'gj', ќ: 'kj', ѕ: 'dz',
}

const MAX_SLUG_LENGTH = 80

/** FNV-1a: short and stable, which is all an address for an unspellable title needs. */
function fingerprint(value: string): string {
  let hash = 0x811c9dc5
  for (const char of value) {
    hash = Math.imul(hash ^ char.codePointAt(0)!, 0x01000193)
  }
  return (hash >>> 0).toString(36)
}

function trimTo(slug: string, length: number): string {
  return slug.slice(0, length).replace(/-+$/g, '')
}

/**
 * Turns a title into a URL segment.
 *
 * A title in a script this cannot spell, Japanese say, gets a fingerprint of
 * itself: an opaque address, but its own, where one shared placeholder would
 * make every such title collide. `untitled` is only for text with nothing in it.
 */
export function slugify(input: string): string {
  const source = String(input ?? '').normalize('NFC').trim().toLowerCase()

  const spelled = [...source]
    .map((char) => TRANSLITERATIONS[char] ?? char)
    .join('')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

  const slug = trimTo(spelled.replace(/[^a-z0-9]+/g, '-').replace(/^-+/g, ''), MAX_SLUG_LENGTH)

  const lostLetters = /[^a-z0-9\P{L}]/u.test(spelled)
  if (lostLetters && !/[a-z]/.test(slug)) {
    const mark = `item-${fingerprint(source)}`
    return slug === '' ? mark : `${trimTo(slug, MAX_SLUG_LENGTH - mark.length - 1)}-${mark}`
  }

  return slug || 'untitled'
}

/** Appends `-2`, `-3`, … until the slug is free, making room at the length limit. */
export function uniqueSlug(base: string, taken: Iterable<string>): string {
  const used = new Set(taken)
  const slug = slugify(base)
  if (!used.has(slug)) return slug

  for (let n = 2; ; n += 1) {
    const suffix = `-${n}`
    const candidate = `${trimTo(slug, MAX_SLUG_LENGTH - suffix.length)}${suffix}`
    if (!used.has(candidate)) return candidate
  }
}

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function isValidSlug(slug: string): boolean {
  return SLUG_PATTERN.test(slug) && slug.length <= MAX_SLUG_LENGTH
}
