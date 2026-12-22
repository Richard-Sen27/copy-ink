/** Keeps a post-sign-in redirect on this site — never an attacker's. */
export function safeReturnPath(candidate: string | null | undefined): string {
  if (!candidate) return '/'
  if (!candidate.startsWith('/')) return '/'

  // `//evil.com` is protocol-relative, and browsers normalise a backslash to a
  // slash before resolving — so `/\evil.com` reaches the same host. Sign-in is
  // exactly the moment a client would trust wherever they land.
  const second = candidate[1]
  if (second === '/' || second === '\\') return '/'

  // A control character could split the Location header.
  if (/[\u0000-\u001f\u007f]/.test(candidate)) return '/'

  return candidate
}
