#!/usr/bin/env node
/**
 * Builds a real Next app against the built package.
 *
 * Unit tests cannot see a whole class of failure here: whether the middleware
 * loads on the Edge runtime, whether a route handler resolves its entry point,
 * whether the editor stays out of a visitor's bundle once Next has done the
 * bundling. Each of those breaks the host's build, not copy-ink's, so this
 * runs the host's build.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const site = join(root, 'test/fixtures/site')

function run(command, args, cwd) {
  execFileSync(command, args, { cwd, stdio: 'inherit', env: process.env })
}

function fail(message) {
  console.error(`\nsmoke: ${message}`)
  process.exit(1)
}

// The fixture resolves `copy-ink` to the repo it lives in; everything else it
// needs comes from the root node_modules by ordinary upward resolution.
const modules = join(site, 'node_modules')
mkdirSync(modules, { recursive: true })
if (!existsSync(join(modules, 'copy-ink'))) symlinkSync(root, join(modules, 'copy-ink'), 'dir')

rmSync(join(site, '.next'), { recursive: true, force: true })

console.log('smoke: generating types')
run(process.execPath, [join(root, 'dist/cli/bin.js'), 'types'], site)

console.log('smoke: building')
run(process.execPath, [join(root, 'node_modules/next/dist/bin/next'), 'build'], site)

// --- what the build has to have produced ---------------------------------

const manifest = JSON.parse(readFileSync(join(site, '.copy-ink/manifest.json'), 'utf8'))
const notes = manifest.collectionRoutes?.find((entry) => entry.collection === 'notes')

if (notes?.pattern !== '/notes/[slug]') {
  fail(`expected the notes item route to be derived, got ${JSON.stringify(notes)}`)
}

const pages = join(site, '.next/server/app')
// React separates neighbouring texts with comments; what matters is what is read.
const htmlOf = (name) => readFileSync(join(pages, name), 'utf8').replaceAll('<!-- -->', '')
const home = htmlOf('index.html')

if (!home.includes('Smoke test heading')) {
  fail('the home page did not render its content as plain text')
}

// Named once, the language reaches components in other files, each page keeps
// its own while both are prerendered together, and neither turns dynamic.
const german = htmlOf('de.html')
if (!home.includes('<footer title="English footer">English footer</footer>')) {
  fail('the English page lost its language on the way to a component')
}
if (!german.includes('Deutsche Überschrift') || !german.includes('<footer title="Deutsche Fußzeile">Deutsche Fußzeile</footer>')) {
  fail('the German page lost its language on the way to a component')
}

// `<Copy>` emits the string and nothing else — no wrapper, no attribute.
if (home.includes('data-copy-field')) {
  fail('a visitor page carried an editing anchor')
}

// `<Copy.Each>` likewise: list items directly inside the list they belong to.
if (!/<ul><li>First link <img[^>]*><\/li><li>Second link <\/li><\/ul>/.test(home.replaceAll('<!-- -->', ''))) {
  fail('the list on the home page did not render as bare entries')
}

const chunks = join(site, '.next/static/chunks')
const chunksWith = (marker) =>
  readdirSync(chunks, { recursive: true })
    .filter((name) => typeof name === 'string' && name.endsWith('.js'))
    .filter((name) => readFileSync(join(chunks, name), 'utf8').includes(marker))

const editorChunks = chunksWith('data-copy-ink-editing')
const studioChunks = chunksWith('copy-ink-studio')
if (studioChunks.length === 0) fail('the studio was not built into a chunk of its own')

const visitorPages = readdirSync(pages, { recursive: true }).filter((name) => name.endsWith('.html'))
for (const page of visitorPages) {
  const html = readFileSync(join(pages, page), 'utf8')
  for (const chunk of [...editorChunks, ...studioChunks]) {
    const name = chunk.split('/').pop()
    if (html.includes(name)) fail(`${page} references ${name}, which only an editor should load`)
  }
}

// The slug is the file name, `first.yml`, not the title.
const note = readFileSync(join(pages, 'notes/first.html'), 'utf8')
if (!note.includes('<strong>markdown</strong>')) {
  fail('the note page did not render its Markdown')
}

if (!note.includes('<title>First note</title>')) {
  fail('the note page did not take its title from the item')
}

if (existsSync(join(pages, 'notes/unpublished.html'))) {
  fail('a draft was prerendered')
}

// The build fails on a type error, but only for files its tsconfig reaches.
const typeFiles = execFileSync(
  process.execPath,
  [join(root, 'node_modules/typescript/bin/tsc'), '-p', site, '--noEmit', '--listFilesOnly'],
  { encoding: 'utf8' },
)
if (!typeFiles.includes('.copy-ink/copy-ink-env.d.ts')) {
  fail('tsconfig does not load the generated types')
}

console.log(
  `\nsmoke: ok — ${editorChunks.length} editor and ${studioChunks.length} studio chunk(s) built, 0 referenced by ${visitorPages.length} visitor pages`,
)
