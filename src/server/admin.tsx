import CopyInkStudioLoader from '../components/studio-loader.js'
import { ADMIN_ATTRIBUTE } from '../components/admin-marker.js'
import { LOCAL_AUTH_ID } from '../auth/local.js'
import { ADMIN_CSS } from './admin-styles.js'
import { safeReturnPath } from './return-path.js'
import { getRuntime } from './runtime.js'
import { editorBootConfig } from './scripts.js'
import { getServices } from './services.js'

export interface AdminPageProps {
  searchParams?: Promise<Record<string, string | string[] | undefined>>
}

/** Why someone is looking at the sign-in screen again, from `?error=`. */
const SIGN_IN_ERRORS: Readonly<Record<string, { title: string; message: string }>> = {
  cancelled: {
    title: 'Sign-in was cancelled',
    message: 'Nothing has changed. You can try again whenever you like.',
  },
  expired: {
    title: 'That took a little too long',
    message: 'Sign-in could not be completed. Please try again.',
  },
  'not-allowed': {
    title: 'This account cannot edit this site',
    message: 'Ask your developer to give your account access, or sign in with a different one.',
  },
  unavailable: {
    title: 'Sign-in is not working right now',
    message: 'Wait a moment and try again. If it keeps happening, tell your developer.',
  },
}

type Provider = 'github' | 'local' | 'none'

function currentProvider(): Provider {
  try {
    const { auth } = getServices(getRuntime())
    if (!auth) return 'none'
    return auth.id === LOCAL_AUTH_ID ? 'local' : 'github'
  } catch {
    // Missing credentials: signing in would fail, so do not offer it.
    return 'none'
  }
}

const first = (value: string | string[] | undefined): string | null =>
  (Array.isArray(value) ? value[0] : value) ?? null

/**
 * The studio for a signed-in editor, a way to sign in for everyone else, and
 * the only page copy-ink adds to a site.
 *
 * Mount it at `app/admin/page.tsx`:
 *
 * ```tsx
 * export { AdminPage as default } from 'copy-ink/admin'
 * ```
 *
 * It covers the whole window, whatever the root layout puts around it.
 */
export async function AdminPage(props: AdminPageProps): Promise<React.ReactNode> {
  const params = (await props.searchParams) ?? {}
  const requested = first(params.next)
  const returnTo = requested ? safeReturnPath(requested) : '/'
  const boot = await editorBootConfig()

  return (
    <Screen title={boot ? 'Content studio' : 'Sign in to edit this site'}>
      {boot ? (
        <>
          <div className="wait" role="status">
            <span className="spinner" />
            Opening the studio…
          </div>
          <noscript>
            <p>The studio needs JavaScript. Turn it on in your browser, then reload this page.</p>
            <a className="back" href={returnTo}>
              Back to the site
            </a>
          </noscript>
          <CopyInkStudioLoader boot={boot} returnTo={returnTo} />
        </>
      ) : (
        <SignIn requested={requested} error={first(params.error)} />
      )}
    </Screen>
  )
}

function Screen({ title, children }: { title: string; children: React.ReactNode }): React.ReactNode {
  return (
    <div id="copy-ink-admin" {...{ [ADMIN_ATTRIBUTE]: '' }}>
      <title>{title}</title>
      <meta name="robots" content="noindex" />
      <style dangerouslySetInnerHTML={{ __html: ADMIN_CSS }} />
      <main>{children}</main>
    </div>
  )
}

function SignIn({ requested, error }: { requested: string | null; error: string | null }): React.ReactNode {
  const { config } = getRuntime()
  const provider = currentProvider()
  const problem = error && Object.hasOwn(SIGN_IN_ERRORS, error) ? SIGN_IN_ERRORS[error]! : null

  // Straight back to where they were, or here: the studio is what this page is.
  const next = requested ? safeReturnPath(requested) : config.adminPath
  const signInHref = `${config.apiPath}/auth/signin?next=${encodeURIComponent(next)}`

  return (
    <div className="card">
      <h1>{provider === 'none' ? 'Sign-in is not set up yet' : 'Edit this site'}</h1>

      {provider === 'none' ? (
        <p>
          Your developer still has to connect an account to this site. They can run{' '}
          <code>npx copy-ink doctor</code> to see what is missing.
        </p>
      ) : (
        <p>Change the words and pictures on your site, and publish when you are happy with them.</p>
      )}

      {problem ? (
        <div className="problem" role="alert">
          <strong>{problem.title}</strong>
          {problem.message}
        </div>
      ) : null}

      {provider === 'none' ? null : (
        <a className="button" href={signInHref}>
          {provider === 'github' ? <GitHubMark /> : null}
          {provider === 'github' ? 'Sign in with GitHub' : 'Start editing'}
        </a>
      )}

      {provider === 'local' ? (
        <p className="note">You are working on this computer, so no account is needed.</p>
      ) : null}
      {provider === 'github' ? (
        <p className="note">Use the account your developer gave access to.</p>
      ) : null}

      <a className="back" href="/">
        Back to the site
      </a>
    </div>
  )
}

function GitHubMark(): React.ReactNode {
  return (
    <svg width="18" height="18" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z" />
    </svg>
  )
}

export default AdminPage
