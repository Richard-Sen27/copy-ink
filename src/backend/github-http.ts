import { CopyInkError } from '../core/errors.js'

/** Longer than GitHub ever healthily takes, shorter than a client will wait. */
export const GITHUB_TIMEOUT_MS = 15_000

/** A brief limit is waited out; a long one is reported instead of hung on. */
const MAX_RETRY_WAIT_MS = 5_000

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

/** `fetch` that gives up, so a stalled GitHub cannot stall the site with it. */
export async function fetchGitHub(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit = {},
  timeoutMs: number = GITHUB_TIMEOUT_MS,
): Promise<Response> {
  try {
    return await fetchImpl(url, { ...init, signal: AbortSignal.timeout(timeoutMs) })
  } catch (cause) {
    const timedOut = cause instanceof Error && cause.name === 'TimeoutError'
    throw new CopyInkError(
      'BACKEND_ERROR',
      timedOut ? 'GitHub did not answer in time. Try again in a moment.' : 'GitHub could not be reached.',
      { cause, unanswered: true },
    )
  }
}

/** Milliseconds until GitHub accepts requests again, or null when it is not limiting. */
function rateLimitWait(response: Response): number | null {
  if (response.status !== 403 && response.status !== 429) return null

  const retryAfter = response.headers.get('retry-after')
  if (retryAfter !== null) return Math.max(0, Number(retryAfter) || 0) * 1000

  if (response.headers.get('x-ratelimit-remaining') !== '0') return null
  const reset = Number(response.headers.get('x-ratelimit-reset')) * 1000
  return Math.max(0, reset - Date.now())
}

/**
 * Sends a request, once more after a short rate limit. A limited request was
 * never carried out, so repeating it is safe whatever its method.
 */
export async function sendWithinLimits(send: () => Promise<Response>): Promise<Response> {
  const first = await send()
  const wait = rateLimitWait(first)
  if (wait === null) return first

  if (wait <= MAX_RETRY_WAIT_MS) {
    await sleep(wait)
    const second = await send()
    if (rateLimitWait(second) === null) return second
  }

  const minutes = Math.max(1, Math.ceil(wait / 60_000))
  throw new CopyInkError(
    'BACKEND_ERROR',
    `GitHub is limiting how often this site may save. Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`,
    { status: first.status },
  )
}
