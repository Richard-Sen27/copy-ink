#!/usr/bin/env node
/**
 * Draws every picture in the seed. The results are committed, so this only has
 * to run when a scene changes: `node scripts/render-images.mjs [name filter]`.
 * It takes a few minutes, being a renderer written in JavaScript.
 */
import { existsSync, mkdirSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isMainThread, parentPort, Worker } from 'node:worker_threads'
import sharp from 'sharp'
import { covers } from './articles.mjs'
import { render, tideland } from './art/render.mjs'
import { PICTURES, portrait, stillLife } from './art/scenes.mjs'

const out = join(dirname(dirname(fileURLToPath(import.meta.url))), 'seed/public/content/en')

const pictures = [
  ...PICTURES,
  ...covers().map((slug) => ({
    file: `_collections/articles/${slug}/cover.webp`, size: [1080, 810], scene: stillLife(slug),
  })),
].map((picture) => ({
  ...picture,
  // One file per person, in the folder of the item it belongs to.
  file: picture.file.replace(/(_collections\/team\/)([\w-]+)\.webp/, '$1$2/portrait.webp'),
}))

async function draw({ file, size: [width, height], scene, tide, portrait: person }) {
  const path = join(out, file)
  mkdirSync(dirname(path), { recursive: true })

  const image = person
    ? sharp(Buffer.from(portrait(person)))
    : sharp(tide ? tideland(tide, width, height) : render(scene, width, height), { raw: { width, height, channels: 3 } })

  await image.webp({ quality: 74, effort: 6 }).toFile(path)
}

if (isMainThread) {
  const only = process.argv[2]
  const queue = pictures.map((_, index) => index).filter((index) =>
    only ? pictures[index].file.includes(only) : !existsSync(join(out, pictures[index].file)),
  )
  const total = queue.length
  let done = 0

  for (let i = 0; i < Math.min(availableParallelism(), total); i += 1) {
    const worker = new Worker(new URL(import.meta.url), { argv: process.argv.slice(2) })
    const next = () => (queue.length > 0 ? worker.postMessage(queue.shift()) : worker.terminate())
    worker.on('message', (index) => {
      done += 1
      console.log(`${done}/${total} ${pictures[index].file}`)
      next()
    })
    worker.on('error', (error) => {
      throw error
    })
    next()
  }
} else {
  parentPort.on('message', async (index) => {
    await draw(pictures[index])
    parentPort.postMessage(index)
  })
}
