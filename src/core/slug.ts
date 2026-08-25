/** Transliterations that a plain diacritic strip would get wrong. */
const TRANSLITERATIONS: ReadonlyArray<readonly [RegExp, string]> = [
  [/ß/g, 'ss'],
  [/ä/g, 'ae'],
  [/ö/g, 'oe'],
  [/ü/g, 'ue'],
  [/Ä/g, 'Ae'],
  [/Ö/g, 'Oe'],
  [/Ü/g, 'Ue'],
  [/æ/gi, 'ae'],
  [/œ/gi, 'oe'],
  [/ø/gi, 'o'],
  [/đ/gi, 'd'],
  [/ł/gi, 'l'],
]

const MAX_SLUG_LENGTH = 80

export function slugify(input: string): string {
  let value = String(input ?? '')

  for (const [pattern, replacement] of TRANSLITERATIONS) {
    value = value.replace(pattern, replacement)
  }

  const slug = value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/-+$/g, '')

  return slug || 'untitled'
}

/** Appends `-2`, `-3`, … until the slug is free. */
export function uniqueSlug(base: string, taken: Iterable<string>): string {
  const used = new Set(taken)
  const slug = slugify(base)
  if (!used.has(slug)) return slug

  let n = 2
  while (used.has(`${slug}-${n}`)) n += 1
  return `${slug}-${n}`
}

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function isValidSlug(slug: string): boolean {
  return SLUG_PATTERN.test(slug) && slug.length <= MAX_SLUG_LENGTH
}
