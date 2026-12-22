import { safeReturnPath } from './return-path.js'
import { getRuntime } from './runtime.js'

export interface AdminPageProps {
  searchParams?: Promise<Record<string, string | string[] | undefined>>
}

/**
 * The sign-in surface, and the only page copy-ink adds to a site.
 *
 * Mount it at `app/admin/page.tsx`:
 *
 * ```tsx
 * export { AdminPage as default } from 'copy-ink/admin'
 * ```
 */
export async function AdminPage(props: AdminPageProps): Promise<React.ReactNode> {
  const runtime = getRuntime()
  const session = await runtime.editorSession()
  const params = (await props.searchParams) ?? {}
  const next = safeReturnPath(typeof params.next === 'string' ? params.next : null)

  const signInHref = `${runtime.config.apiPath}/auth/signin?next=${encodeURIComponent(next)}`

  return (
    <main
      style={{
        minHeight: '60vh',
        display: 'grid',
        placeItems: 'center',
        padding: '2rem',
        font: '16px/1.5 ui-sans-serif, system-ui, -apple-system, sans-serif',
      }}
    >
      <div style={{ maxWidth: '28rem', textAlign: 'center' }}>
        <h1 style={{ fontSize: '1.5rem', margin: '0 0 0.5rem' }}>Edit this site</h1>

        {session ? (
          <>
            <p style={{ margin: '0 0 1.5rem', opacity: 0.75 }}>
              Signed in as {session.user.name ?? session.user.login}. Open any page and click the
              text you want to change.
            </p>
            <a href={next} style={buttonStyle}>
              Go to the site
            </a>
          </>
        ) : (
          <>
            <p style={{ margin: '0 0 1.5rem', opacity: 0.75 }}>
              Sign in to edit text and images directly on the page.
            </p>
            <a href={signInHref} style={buttonStyle}>
              Sign in with GitHub
            </a>
          </>
        )}
      </div>
    </main>
  )
}

const buttonStyle: React.CSSProperties = {
  display: 'inline-block',
  padding: '0.65rem 1.25rem',
  borderRadius: '8px',
  background: '#14161a',
  color: '#fff',
  textDecoration: 'none',
  fontWeight: 600,
}

export default AdminPage
