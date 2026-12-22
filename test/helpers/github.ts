import { createHash } from 'node:crypto'

const blobId = (bytes: Buffer): string =>
  createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex')

/**
 * Enough of GitHub's Git Data API to publish against: real blob ids, trees that
 * build on a base, and a ref that only moves forward.
 */
export function fakeGitHub(initial: Record<string, string>) {
  const blobs = new Map<string, Buffer>()
  const commits = new Map<string, { files: Map<string, string>; parent: string | null; message: string }>()
  const trees = new Map<string, Map<string, string>>()
  const requests: string[] = []
  let counter = 0
  let head = ''

  const store = (bytes: Buffer): string => {
    const id = blobId(bytes)
    blobs.set(id, bytes)
    return id
  }
  const next = (kind: string): string => `${kind}-${(counter += 1)}`

  /** A commit from outside copy-ink: a developer's push. */
  const push = (changes: Record<string, string | null>): string => {
    const files = new Map(commits.get(head)?.files)
    for (const [path, content] of Object.entries(changes)) {
      if (content === null) files.delete(path)
      else files.set(path, store(Buffer.from(content)))
    }
    const sha = next('commit')
    commits.set(sha, { files, parent: head || null, message: 'push' })
    head = sha
    return sha
  }

  push(initial)

  const hooks: { beforePatch?: () => void; refusal?: string; respond?: (method: string, path: string) => Response | null } = {}
  const reply = (body: unknown, status = 200): Response => Response.json(body, { status })

  const fetchImpl = (async (input: string, init: RequestInit = {}) => {
    const url = new URL(input)
    const method = init.method ?? 'GET'
    const path = url.pathname.replace('/repos/o/r', '')
    const body = init.body ? JSON.parse(String(init.body)) : null
    requests.push(`${method} ${path}`)

    const forced = hooks.respond?.(method, path)
    if (forced) return forced

    const [, , kind, id] = path.split('/')

    if (method === 'GET') {
      if (kind === 'ref') return reply({ object: { sha: head } })
      if (kind === 'commits') return reply({ tree: { sha: id } })
      if (kind === 'blobs') return reply({ content: blobs.get(id!)!.toString('base64') })
      if (kind === 'trees') {
        return reply({
          tree: [...commits.get(id!)!.files].map(([file, sha]) => ({ path: file, type: 'blob', sha })),
        })
      }
    }

    if (kind === 'blobs') return reply({ sha: store(Buffer.from(body.content, body.encoding)) })

    if (kind === 'trees') {
      const files = new Map(commits.get(body.base_tree)!.files)
      for (const entry of body.tree as Array<{ path: string; sha: string | null }>) {
        if (entry.sha === null) {
          // GitHub refuses to delete what is not there.
          if (!files.delete(entry.path)) return reply({ message: 'GitRPC::BadObjectState' }, 422)
        } else files.set(entry.path, entry.sha)
      }
      const sha = next('tree')
      trees.set(sha, files)
      return reply({ sha })
    }

    if (kind === 'commits') {
      const sha = next('commit')
      commits.set(sha, { files: trees.get(body.tree)!, parent: body.parents[0], message: body.message })
      return reply({ sha })
    }

    if (method === 'PATCH') {
      hooks.beforePatch?.()
      if (commits.get(body.sha)!.parent !== head) {
        return reply({ message: hooks.refusal ?? 'Update is not a fast forward' }, 422)
      }
      head = body.sha
      return reply({})
    }

    return reply({ message: 'Not Found' }, 404)
  }) as unknown as typeof fetch

  return {
    fetchImpl,
    push,
    hooks,
    requests,
    head: () => head,
    message: () => commits.get(head)!.message,
    paths: () => [...commits.get(head)!.files.keys()].sort(),
    file: (path: string) => {
      const id = commits.get(head)!.files.get(path)
      return id === undefined ? null : blobs.get(id)!.toString('utf8')
    },
  }
}
