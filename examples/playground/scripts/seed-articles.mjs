#!/usr/bin/env node
/** Writes the journal into the seed: `node scripts/seed-articles.mjs`. The result is committed. */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { stringify } from 'yaml'
import { articles } from './articles.mjs'

const content = join(dirname(dirname(fileURLToPath(import.meta.url))), 'seed/content')
const all = articles()

for (const locale of ['en', 'de']) {
  const folder = join(content, locale, '_collections/articles')
  rmSync(folder, { recursive: true, force: true })
  mkdirSync(folder, { recursive: true })
  for (const article of all) {
    if (article[locale]) writeFileSync(join(folder, `${article.slug}.yml`), stringify(article[locale], { lineWidth: 0 }))
  }
}

console.log(`${all.length} articles, ${all.filter(({ de }) => de).length} of them in German`)
