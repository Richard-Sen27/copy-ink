#!/usr/bin/env node
import { run } from './index.js'

/**
 * Node warns whenever it imports a `.ts` file from a package with no `"type"`
 * — which is every `create-next-app` project, on every `predev` and `prebuild`.
 * The config loads correctly and there is nothing for the developer to do, so
 * this one warning is dropped. Every other warning goes through untouched.
 */
const emitWarning = process.emitWarning.bind(process)

process.emitWarning = ((warning: string | Error, ...rest: unknown[]) => {
  const options = rest[0]
  const code = typeof options === 'object' && options !== null
    ? (options as { code?: string }).code
    : rest[1]

  if (code === 'MODULE_TYPELESS_PACKAGE_JSON') return

  return (emitWarning as (...args: unknown[]) => void)(warning, ...rest)
}) as typeof process.emitWarning

process.exitCode = await run(process.argv.slice(2))
