#!/usr/bin/env node
/** `npm run playground`: from a fresh clone to a running site in one command. */
import { execFileSync, spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { connect } from 'node:net'
import { join } from 'node:path'
import { link, root, seed, site } from './prepare.mjs'

const PORT = 4400
const url = `http://localhost:${PORT}`
const say = (text) => console.log(`playground: ${text}`)
const npm = (...args) =>
  execFileSync('npm', args, { cwd: root, stdio: ['ignore', 'ignore', 'inherit'], shell: process.platform === 'win32' })

const taken = await new Promise((resolve) => {
  const socket = connect(PORT, 'localhost')
  socket.once('error', () => resolve(false))
  socket.once('connect', () => {
    socket.destroy()
    resolve(true)
  })
})

if (taken) {
  say(`port ${PORT} is already in use. If the playground is running in another window, open ${url}.`)
  process.exit(1)
}

if (!existsSync(join(root, 'node_modules/next'))) {
  say('installing dependencies, once')
  npm('ci')
}

say('building copy-ink')
npm('run', 'build')

link()
if (seed()) say('copied the starting content')
execFileSync(process.execPath, [join(root, 'dist/cli/bin.js'), 'types'], { cwd: site, stdio: ['ignore', 'ignore', 'inherit'] })

say('starting the site')
const server = spawn(process.execPath, [join(root, 'node_modules/next/dist/bin/next'), 'dev', '-p', String(PORT)], { cwd: site, stdio: 'inherit' })

server.on('exit', (code) => process.exit(code ?? 0))
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.kill(signal))

// The first request compiles the page, so ask for it before anybody waits for it.
for (;;) {
  try {
    await fetch(url)
    break
  } catch {
    await new Promise((resolve) => setTimeout(resolve, 300))
  }
}

console.log(`
  The site     ${url}
  In German    ${url}/de
  Edit it      ${url}/admin   (press the button; there is no password)

  Start again  npm run playground:reset
  Stop         Ctrl+C
`)
