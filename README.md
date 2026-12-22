# copy-ink

**Git-backed inline CMS for Next.js sites built for non-technical clients.**

Your client signs in on the live site, clicks the text they want to change, edits it, and hits
Publish. That produces one git commit and triggers your normal deployment. No database, no CMS
server.

Everything can also be found and edited in one place, the content studio at `/admin`.

**[Documentation →](https://Richard-Sen27.github.io/copy-ink/)**

```tsx
import { Copy } from 'copy-ink'

export default function Page() {
  return (
    <main>
      <h1><Copy field="heroTitle" /></h1>
      <p><Copy field="hero.subtitle" /></p>
    </main>
  )
}
```

```yaml
# content/_index.yml
heroTitle: "Hello!"
hero:
  subtitle: "We make things."
```

## What makes it different

**Production renders plain text with zero editor JS.** `<Copy>` emits the string and nothing
else — no wrapper element, no class, no style, nothing to fight your CSS. The editor is
strictly separate: its bundle only loads after a client has signed in, and a visitor's page
contains no trace of it. Other git-backed CMSes get close; none of them enforce that boundary as
hard.

The rest:

- **Git is the database.** Content is YAML in your repo — diffable, reviewable, revertable.
- **Comments survive.** Edits round-trip through the YAML Document API, so the explanatory
  comments you wrote in a content file are still there after your client's first save.
- **Typed fields.** `copy-ink types` scans your JSX and generates autocompleted `field` strings.
- **The client never needs repo access.** They sign in with GitHub OAuth; commits are made by a
  GitHub App installation scoped to `contents: write` on one repository.

## Requirements

Next.js 15 or later, App Router, React 19. Pages Router is not supported.

A statically exported site (`output: 'export'`) can render content but cannot use the GitHub
backend — the OAuth code-for-token exchange needs a route handler.

## Install

```sh
npm install copy-ink
```

`react`, `react-dom` and `next` are peer dependencies. copy-ink itself adds only
[`yaml`](https://github.com/eemeli/yaml) and [`marked`](https://github.com/markedjs/marked).

```sh
npx copy-ink init
```

Scaffolds the config, the setup module, `proxy.ts`, the route handler and the admin page
into an existing App Router project, and wires your root layout, `tsconfig` and `package.json`.
There is no separate starter template — run `create-next-app` for a new site, then `init` inside
it. `--dry-run` prints the plan first; nothing is overwritten without `--force`.

The quick start below is what it writes, and what to change afterwards.

## Quick start

### 1. Configure

```ts
// copy-ink.config.ts
import { defineConfig } from 'copy-ink/config'

export default defineConfig({
  contentDir: 'content',
  defaultLocale: 'en',
  locales: ['en'],

  images: {
    allowedHosts: ['cdn.example.com'],
  },

  auth: {
    provider: 'github',
    allowlist: ['client@example.com'],
  },

  backend: {
    type: 'github',
    repo: 'you/your-site',
    branch: 'main',
  },

  collections: {
    posts: {
      label: 'Blog posts',
      path: '_collections/posts',
      slugFrom: 'title',
      orderBy: { field: 'date', direction: 'desc' },
      fields: {
        title: { type: 'text', required: true },
        date: { type: 'date', required: true },
        cover: { type: 'image' },
        excerpt: { type: 'text' },
        body: { type: 'richtext' },
      },
    },
  },
})
```

### 2. Register it once per process

```ts
// copy-ink.setup.ts
import { setupCopyInk } from 'copy-ink/server'
import config from './copy-ink.config'

export default setupCopyInk(config)
```

This must run at module scope, from a module your root layout imports — not during render.

### 3. Wire the root layout

```tsx
// app/layout.tsx
import { CopyInkScripts } from 'copy-ink/server'
import '../copy-ink.setup'

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <CopyInkScripts />
      </body>
    </html>
  )
}
```

`<CopyInkScripts />` renders **nothing at all** for a visitor. Only once a session exists does it
render a small loader that pulls the editor in as its own lazily-imported chunk.

### 4. Add the proxy

```ts
// proxy.ts
export { copyInkProxy as proxy } from 'copy-ink/middleware'

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
}
```

On Next 15 the file is `middleware.ts` and exports `copyInkMiddleware as middleware`.

It stamps the request pathname onto a header so Server Components can resolve the current
route. `usePathname()` is deliberately not used: it is unavailable on the server and breaks with
route groups, rewrites and locale prefixes.

Already have one? Compose it. What `before` returns is kept, rewrites and headers included:

```ts
import { createCopyInkProxy } from 'copy-ink/middleware'

export const proxy = createCopyInkProxy({
  before: (request) => yourOwnLogic(request),
})
```

### 5. Mount the route handler and the admin page

```ts
// app/api/copy-ink/[...copyInk]/route.ts
import { createCopyInkHandler } from 'copy-ink/server'
import copyInk from '@/copy-ink.setup'

export const { GET, POST } = createCopyInkHandler(copyInk)
export const runtime = 'nodejs'
```

Pass the runtime. A route handler is its own entry point with its own module
graph, so the root layout importing the setup module registers nothing here —
and that failure surfaces at request time, not at build time. `copy-ink doctor`
catches it.

```tsx
// app/admin/page.tsx
export { AdminPage as default } from 'copy-ink/admin'
```

Signed out this is the sign-in page, signed in it is the studio. Give it [a root layout of its
own](https://Richard-Sen27.github.io/copy-ink/docs/guides/admin) if your site's header and footer
should stay out of it.

### 6. Wire remote image hosts

```js
// next.config.mjs
import hosts from './.copy-ink/image-hosts.json' with { type: 'json' }

export default {
  images: {
    remotePatterns: hosts.map((hostname) => ({ protocol: 'https', hostname })),
  },
}
```

Generate that file with `npx copy-ink types`. `next.config` is read at process start, so
`next dev` needs a restart when `allowedHosts` changes.

### 7. Check your wiring

```sh
npx copy-ink doctor
```

## Components

```tsx
import { Copy } from 'copy-ink'

<Copy field="heroTitle" />                       {/* current route */}
<Copy field="hero.subtitle" />                   {/* dot path into a namespace */}
<Copy field="heroTitle" scope="about" />         {/* another page */}
<Copy field="companyName" scope="_global" />     {/* site-wide */}
<Copy.Image field="aboutImg" />
<Copy.Rich field="body" />
<Copy field="price" format={(price) => `€${price}`} />
```

`Copy` is both the single-field component and the namespace. Alias the import if the name
collides with something in your codebase.

### Resolution order

```
scope (explicit, absolute)  >  enclosing Copy.Item, Copy.List or Copy.Page  >  current route
```

`scope` is **always absolute** and always escapes an enclosing collection context. One rule, no
exceptions.

### Scope and rendering

Falling back to the current route means reading the request headers, which opts the page out of
static prerendering. Naming a `scope` skips that lookup, and on a multi-locale site `locale`
pins the other half:

| Locales | `scope` | `locale` | Rendering |
| --- | --- | --- | --- |
| One | explicit | — | prerendered |
| Several | explicit | explicit | prerendered |
| Several | explicit | — | dynamic |
| Any | from route | — | dynamic |

`<Copy.Page>` names both once for everything inside it, also in components you call from there:

```tsx
<Copy.Page scope="about" locale={lang}>
  <h1><Copy field="heroTitle" /></h1>
  <Team />
</Copy.Page>
```

The language reaches `<Copy>` inside `<Team />` by itself. The scope does not, because Server
Components have no context: a field in there needs its own `scope`, and says so with an error
rather than showing another page's text. A layout renders beside its page, so call
`setCopyLocale(lang)` from `copy-ink/server` in it too.

This applies to the whole tree, **including the root layout** — one route-resolving `<Copy>`
there makes every page dynamic.

`<Copy.Item>` and `<Copy.List>` scope their children to the collection rather than the route, so
a single-locale collection page prerenders with no extra props; pair it with
`generateStaticParams` and the whole `/blog/[slug]` tree is built ahead of time.

### Lists

A page's fields can be declared in the config, which gives them labels, limits and more types,
among them lists:

```ts
pages: {
  courses: {
    fields: {
      dates: {
        type: 'list',
        of: { fields: { day: { type: 'date' }, price: { type: 'number' } } },
      },
    },
  },
}
```

```tsx
<Copy.Each field="dates" scope="courses">
  {(date) => <li>{date.day}: €{date.price}</li>}
</Copy.Each>
```

A `select` can hold several values with `multiple: true`, and its options can have a label per
language, which `getOptions` reads. See [Lists and page
fields](https://Richard-Sen27.github.io/copy-ink/docs/guides/lists-and-page-fields).

### Collections

```tsx
// app/blog/[slug]/page.tsx
<Copy.Item collection="posts" item={slug}>
  <h1><Copy field="title" /></h1>
  <Copy.Rich field="body" />
</Copy.Item>

// app/blog/page.tsx
<Copy.List collection="posts" limit={10} orderBy="date" direction="desc">
  {(item) => (
    <article key={item.slug}>
      <Copy field="title" />
      <Copy.Image field="cover" />
    </article>
  )}
</Copy.List>
```

`<Copy.List>` also takes `filter` and an `empty` fallback. An item with `_draft: true` is in no
list and its page renders nothing; `getItem` returns `null`, so answer with `notFound()`.

> **One boundary worth knowing.** Server Components have no React context, so `<Copy.Item>`
> hands its context to descendants by walking the element tree it receives. That reaches through
> host elements and through children you pass to your own components — but not into a `<Copy>`
> that another component returns from its own body. Give that one an explicit `scope`.

### `<Copy.Image>`

Wraps `next/image`, pulling `src`, `alt`, `width` and `height` from the typed node. A remote
source from a host outside `images.allowedHosts` renders as a plain `<img unoptimized>` rather
than throwing — an undeclared host is a config gap, not a reason to break the page.

### `<Copy.Rich>`

The one exception to plain-text output. Content is stored as Markdown and rendered straight to
React elements against a strict allowlist: paragraphs, bold, italic, links, lists, headings,
blockquotes, tables, horizontal rules and code. No HTML string is ever produced, so there is no
`dangerouslySetInnerHTML` and nothing for a sanitizer to miss. Disallowed tags are dropped and
their text kept.

Clients edit it as formatted text. Only what they change is rewritten in the file; everything else
keeps its exact Markdown.

`<Copy>` stays plain-text-only, permanently.

### Outside JSX

Components cannot fill `alt`, `title` or metadata strings.

```ts
// Server Components, generateMetadata, route handlers
import { getCopy, getItem, getList, getSlugs, getMetadata } from 'copy-ink/server'

const copy = await getCopy({ scope: 'about', locale: 'de' })
copy.get('hero.subtitle')

export async function generateMetadata() {
  return getMetadata()
}

// Or, for a page whose meta: block is all you need:
// export { generateMetadata } from 'copy-ink/server'

export async function generateStaticParams() {
  return (await getSlugs('posts')).map((slug) => ({ slug }))
}
```

```tsx
// Client Components
'use client'
import { useCopy } from 'copy-ink/client'

const copy = useCopy()
<img alt={copy.get('aboutImg.alt')} />
```

`useCopy` needs a provider in scope. Put it in the page rather than the root layout when it
should follow navigation — App Router does not re-render a layout that did not change:

```tsx
import { CopyProvider } from 'copy-ink/server'

<CopyProvider>{children}</CopyProvider>
```

`useCopy` is also exported from `copy-ink`; importing it from `copy-ink/client` guarantees a
client component pulls in nothing but the hook.

## Content layout

Folder structure mirrors App Router segments. Both flat and nested forms work — pick what suits
the project:

```
content/
  _index.yml              → /
  contact.yml             → /contact          (flat)
  about/
    _index.yml            → /about            (nested)
    team.yml              → /about/team
  _global.yml             → scope="_global"
  _collections/
    posts/
      hello-world.yml
```

`about.yml` **and** `about/_index.yml` both existing is a build-time error, not a silent
preference. Both `.yml` and `.yaml` are read; only `.yml` is written.

### YAML shape

```yaml
meta:
  title: "About us"
  description: "Who we are and what we build."

heroTitle: "Hello!"

hero:
  subtitle: "We make things."

aboutImg:
  _type: image
  src: "about.png"          # relative → public/content/about/about.png
  alt: "The team at work"
  width: 1200
  height: 800
```

Any mapping carrying a `_type` key is a **typed node**, at any depth. Without it, a nested
mapping is just a namespace.

**Reserved names.** `meta` is reserved whether or not `autoMetadata` is on, so turning the flag
on later cannot silently break a field you wrote. Keys beginning with `_` are reserved:
`_type`, `_draft`, `_order`, `_locked`.

Keys are camelCase, enforced by `copy-ink check`. `.` is forbidden in key names — it is the path
separator.

**Locking a field.** A collection field takes `editable: false`. A page locks individual paths
with a root-level list:

```yaml
_locked:
  - legalNotice
legalNotice: "All rights reserved."
```

Locked fields stay fully readable by code and are uneditable in the editor.

### Localisation

Two layouts, **auto-detected, never configured**. If a folder named `defaultLocale` exists at the
content root the project is foldered; otherwise it is root mode.

```
# Root mode — a single-language site pays no nesting cost
content/
  _index.yml          ← default locale
  de/_index.yml

# Foldered mode — recommended for any multi-locale site
content/
  en/_index.yml
  de/_index.yml
```

Content at the root *and* a default-locale folder both existing is a build-time error.

Root mode has one collision it cannot avoid: a route segment whose name matches a declared
locale. A `/de` page that is not the German translation is unresolvable. `copy-ink check` flags
it and tells you to migrate:

```sh
npx copy-ink migrate --locale-folders    # add --dry-run to preview
```

That moves the files and the public image mirror, and rewrites `/content/…` image paths inside them.

## Images

Images live **only** in `public/content/…`, mirroring the content tree:

```
content/about/_index.yml     →  public/content/about/hero.png
content/contact.yml          →  public/content/contact/map.png
```

The natural assumption is that images sit next to the `.yml`. They do not: Next only serves
static files from `public/`, and this avoids a route handler or a copy step.

**Locale fallback.** A relative `src` resolves against the current locale's mirror and falls back
to the default locale's when the file is absent there:

```
public/content/de/about/hero.png     ← used if present
public/content/en/about/hero.png     ← otherwise
```

So a translator overrides an image only where it actually differs. `alt` still comes from that
locale's own YAML, so it translates independently of the file. An image uploaded while editing a
non-default locale is an override by definition, and the editor says so.

**Remote sources** must come from a host in `images.allowedHosts`. The editor rejects an
undeclared host at paste time. Hosts are never auto-appended: that would turn the image
optimizer into an open proxy anyone could use to fetch and cache images on your bandwidth.

`copy-ink prune` finds images no content file references; `--delete` removes them.

## The editor

Two places to edit, sharing the same unpublished changes. There is [a guide for the people who
use them](https://Richard-Sen27.github.io/copy-ink/docs/guides/editor).

**On the page.** Outlined text and images open a small window next to them, and the page follows
while typing. A field that is empty shows its name, so there is something to click. Preview hides the
outlines and hands the page back to the site; ⌘-click (Ctrl elsewhere) follows a single link.

**The studio at `/admin`.** Every page as a form, every collection as a table that can be
searched, filtered, sorted and arranged by hand, and a search across the whole site.

**Unpublished changes** stay in the browser, across reloads and tabs. They do not move to
another device.

**Publishing** sends everything as one commit, after a review of each change before and after.
The server checks types, limits, locks and image hosts again.

**Conflicts** are found per field. Two people can publish changes to different fields of the same
page. If they changed the same one, the second chooses which version to keep.

Both load only with a session. Server Components mark fields for them in editor mode, and only
then:

```html
<span data-copy-field="heroTitle" data-copy-scope="about" …>Hello!</span>
```

Linking an item to its page needs the route that renders one. `copy-ink types` derives it from
your JSX, and a collection's `route` key overrides it.

## Auth and backends

Two interfaces, deliberately separate. Auth answers *who is this and may they edit*; the backend
answers *how do files get written*.

```ts
interface AuthProvider {
  authorizeUrl(input: { redirectUri: string; state: string }): string
  exchange(input: { code: string; redirectUri: string }): Promise<{ token: string; user: CopyInkUser }>
  getUser(token: string): Promise<CopyInkUser | null>
}

interface ContentBackend {
  read(path: string): Promise<Uint8Array>
  list(prefix: string): Promise<string[]>
  headSha(): Promise<string | null>
  commit(changes: FileChange[], baseSha: string | null, message: string, author?: CommitAuthor): Promise<CommitResult>
  snapshot?(): Promise<ContentSnapshot | null>   // needed for conflicts per field
}
```

Splitting them buys three things: a local dev backend that writes straight to your working tree;
room for other forges; and onboarding where any sign-in method can pair with a GitHub App
committing on the client's behalf.

### The recommended flow

Making a non-technical client create a GitHub account, enable 2FA and accept a collaborator
invite is a real obstacle — and `repo` scope on their personal account is a large blast radius.

So: identify the client via GitHub OAuth, check them against `auth.allowlist`, but **commit using
a GitHub App installation token** scoped to `contents: write` on one repository. The client never
needs repo write access. Attribution moves into the commit message:

```
content: update about

Edited by Jane Client <jane@example.com> via copy-ink
Co-authored-by: Jane Client <jane@example.com>
```

### Environment

```sh
# Identifies the client (OAuth App or GitHub App client credentials)
COPY_INK_GITHUB_CLIENT_ID=
COPY_INK_GITHUB_CLIENT_SECRET=

# Commits on their behalf (recommended)
COPY_INK_GITHUB_APP_ID=
COPY_INK_GITHUB_PRIVATE_KEY=
COPY_INK_GITHUB_INSTALLATION_ID=

# Or a personal access token, for the backend only
COPY_INK_GITHUB_TOKEN=
```

A PAT works as a `ContentBackend` but never as auth — a shared token cannot identify who made a
change, and `copy-ink doctor` warns when one is in use.

**Token handling.** The forge access token stays in memory server-side. The browser gets an
httpOnly session cookie holding only a session id. The token never reaches `localStorage` and is
never serialised into a response.

Set `COPY_INK_SESSION_SECRET` in production. Sessions are then signed cookies any instance can verify.
Without it they live in one server process, and serverless hosting signs clients out mid-edit. A
custom store is possible too:

```ts
setupCopyInk(config, { sessions: yourRedisBackedStore })
```

Behind a proxy that hides the public address, set `siteUrl` in the config or
`COPY_INK_SITE_URL`.

### Local development

```ts
backend: { type: 'local' }
```

Edits are written straight to your working tree and show up in `git diff` for you to commit
yourself. Outside production the local backend also installs a local auth provider, so `next dev`
needs no GitHub App and no OAuth credentials — visit `/admin`, click sign in, and you are in. It
is never wired up when `NODE_ENV` is `production`.

## CLI

```sh
copy-ink check      # naming, reserved words, both-file-forms, missing and dead keys
copy-ink i18n       # locale parity, key by key
copy-ink types      # regenerate the manifest and TypeScript types
copy-ink prune      # find (--delete removes) orphaned images
copy-ink migrate    # --locale-folders: move root content into content/<defaultLocale>/
copy-ink doctor     # config, credentials and Next wiring
```

`check` and `i18n` exit non-zero when they find errors, so they drop straight into CI. These are
developer-facing only and are never exposed in the editor UI.

## Generated types

`copy-ink types` performs an AST scan of your JSX and writes `.copy-ink/`:

- `manifest.json` — every `<Copy>` usage, its resolved scope, field path and source location
- `copy-ink-env.d.ts` — field, scope, collection and locale unions
- `image-hosts.json` — for `next.config`

Add `.copy-ink/*.d.ts` to your tsconfig `include` (a plain `.copy-ink` matches nothing), and re-run after changing content or `<Copy>` usage.

A static scan is what makes `check` trustworthy: a field inside a branch that never renders
would never register at runtime, so runtime registration alone could not tell you it exists.
The generated unions are **suggestions, not constraints** — `string` stays assignable, so a
stale manifest can never turn a working project red.

## Limits, honestly

- **Publishing takes minutes.** The site has to be rebuilt first, and the editor says so.
- **Clients cannot create pages.** Collection items only; pages are dev-authored.
- **`next.config` needs a dev-server restart** when `allowedHosts` changes.
- **Repo growth from images.** Point heavy users at remote URLs.
- **No merging within a field.** If two people change the same one, somebody has to choose.
- **Lists and formatted values change on the page only after publishing.** The editor cannot run
  your rendering code.
- **Pictures in rich text show only their description.** Use an image field instead. Raw HTML and
  code blocks can only be changed in the Markdown view.
- **A translated list stands on its own** and takes nothing from the default language.

Not in v1: branch/PR publishing, preview deployments, `contenteditable` in-place editing,
GitLab/Gitea/Forgejo adapters, video and file uploads, client-created pages, scheduled
publishing, field-level history from git log.

## Contributing

```sh
npm install
npm run typecheck
npm test
npm run build
npm run playground   # a complete site to try the editor on, http://localhost:4400
```

The test suite covers the YAML round-trip, the scope resolution chain, the Markdown allowlist
(including XSS bypass attempts), the publish pipeline, the CLI, and — importantly — an
import-graph assertion that the editor never enters the visitor bundle. That last one guards the
whole premise of the library, so please keep it passing.

The documentation site lives in [`docs/`](./docs) as its own npm project, and deploys to GitHub
Pages on push to `main`.

## Licence

MIT © Richard Senger
