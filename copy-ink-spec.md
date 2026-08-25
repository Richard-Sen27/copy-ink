# copy-ink

**Git-backed inline CMS for Next.js sites built for non-technical clients.**

Status: v1 design specification.
License intent: open source.

---

## 1. Purpose

Developers build a React/Next.js site for a client who has no technical expertise. The client needs to change copy and add blog posts without touching code, a database, or a separate admin dashboard.

`copy-ink` is dropped into an existing Next.js project. Content lives as YAML in the repo. The client signs in on the live site, clicks text directly on the page, edits it, and publishes — which produces a single git commit and triggers the normal deployment.

### Design constraints

1. **Production renders plain text.** `<Copy>` emits the string and nothing else — no wrapper styling, no injected markup that fights the site's CSS. Editor affordances (outlines, hover states, click targets) exist only in editor mode.
2. **No parallel admin site.** Editing happens on the real page. The only non-page surface is `/admin` (sign-in) and a floating toolbar for collection management and page navigation.
3. **Git is the database.** No runtime backend, no CMS server, no schema migrations. Content is diffable, reviewable, and revertable.
4. **One deployment.** v1 assumes a single environment. The editor bundle ships to production but is lazy-loaded only after authentication.

### Explicit non-goals for v1

- Clients creating new **pages** (collection items only — pages are dev-authored).
- Preview/edit branches, PR-based publishing (v2 — config flag `strategy: 'branch'`).
- Video and generic file uploads.
- Real-time collaboration, merge resolution, draft workflows beyond a `_draft` flag.
- Pages Router support.

### Target platform

Next.js App Router, Next 15+, React 19. Server Components by default. Pages Router is explicitly unsupported in v1.

---

## 2. Naming and vocabulary

| Thing | Name |
|---|---|
| npm package | `copy-ink` |
| Config file | `copy-ink.config.ts` (root) |
| Generated artifacts | `.copy-ink/` (gitignored) |
| Import namespace | `Copy` |
| Content root | `content/` (configurable) |
| Public image mirror | `public/content/` |

Components are namespaced to avoid collisions with the host codebase:

```tsx
import { Copy } from 'copy-ink'

<Copy field="heroTitle" />
<Copy.Item collection="posts" item={slug}>…</Copy.Item>
<Copy.List collection="posts">…</Copy.List>
<Copy.Image field="aboutImg" />
<Copy.Rich field="body" />
```

`Copy` is both the single-field component and the namespace object. A consumer may alias the import if `Copy` collides.

---

## 3. Configuration

`copy-ink.config.ts` at project root. Typed via an exported `defineConfig` helper so schemas produce autocomplete and generated types.

```ts
import { defineConfig } from 'copy-ink/config'

export default defineConfig({
  contentDir: 'content',
  defaultLocale: 'en',
  locales: ['en', 'de', 'fr'],

  // Auto-inject `meta:` from the page's content file into generateMetadata
  autoMetadata: false,

  // Behaviour when a field has no value
  missingField: 'empty',        // 'empty' | 'key' | 'error'
  localeFallback: 'default',    // 'default' | 'empty'

  images: {
    // Remote hosts a client is allowed to paste. Generates next.config remotePatterns.
    allowedHosts: ['cdn.example.com'],
  },

  auth: {
    provider: 'github',
    allowlist: ['client@example.com'],   // who may edit
  },

  backend: {
    type: 'github',
    repo: 'org/site',
    branch: 'main',
    strategy: 'direct',        // v1: 'direct' only; v2: 'branch'
  },

  collections: {
    posts: {
      label: 'Blog posts',
      path: '_collections/posts',
      slugFrom: 'title',
      orderBy: { field: 'date', direction: 'desc' },
      fields: {
        title:  { type: 'text', required: true },
        date:   { type: 'date', required: true },
        cover:  { type: 'image' },
        excerpt:{ type: 'text' },
        body:   { type: 'richtext' },
      },
    },
  },
})
```

### Field types (v1)

`text` · `richtext` · `image` · `date` · `number` · `boolean` · `select` (with `options`)

Any field may carry `editable: false` to lock it in the editor (legal copy, pricing) while remaining readable by code.

---

## 4. Content layout

### Route mapping

Folder structure mirrors App Router segments. Both flat and nested forms are supported so the dev can pick what suits the project:

```
content/
  _index.yml              → /
  contact.yml             → /contact          (flat form)
  about/
    _index.yml            → /about            (nested form)
    team.yml              → /about/team
  _global.yml             → scope="_global"
  _collections/
    posts/
      hello-world.yml
      second-post.yml
```

**`_index.yml`** is the folder's own content. The `_` prefix is deliberate: it can never collide with a route segment named `index`, it sorts first in listings, and it establishes the reserved namespace (`_index`, `_global`, `_collections`).

If both `about.yml` and `about/_index.yml` exist, that is a **build-time error**, not a silent preference.

### File extension

Read both `.yml` and `.yaml`. Write `.yml`. Error if both exist for the same route.

### Localisation

A locale is a top-level folder with an identical subtree. **Two layouts are supported; the project picks one.**

**Root mode** — default locale sits at the content root. A single-language site pays no nesting cost:

```
content/
  _index.yml          ← default locale
  contact.yml
  de/
    _index.yml
    contact.yml
```

**Foldered mode** — every locale, including the default, gets its own folder:

```
content/
  en/
    _index.yml
    contact.yml
  de/
    _index.yml
    contact.yml
```

**Detection is automatic, not configured.** If a folder named `defaultLocale` exists at the content root, the project is in foldered mode; otherwise root mode. Content files at the root *and* a default-locale folder both existing is a build-time error — that ambiguity must not resolve silently.

**Foldered mode is recommended for any multi-locale site**, because root mode has a collision root mode cannot avoid: a route segment whose name matches a declared locale. A site with a `/de` page that is not the German translation is unresolvable in root mode. `copy-ink check` flags this and tells the user to migrate.

`copy-ink migrate --locale-folders` moves root-level content into `content/<defaultLocale>/`, updates the public image mirror, and is a pure file move — no content rewriting.

Both `_global.yml` and `_collections/` live **inside** each locale folder in foldered mode. Collection slugs should match across locales, since the slug is the route; `copy-ink i18n` warns when they diverge.

### YAML shape

```yaml
meta:
  title: "About us"
  description: "Who we are and what we build."

heroTitle: "Hello!"

hero:
  subtitle: "We make things."
  cta: "Get in touch"

aboutImg:
  _type: image
  src: "about.png"          # relative → public/content/about/about.png
  alt: "The team at work"
  width: 1200               # captured on upload
  height: 800
```

### Reserved names

- `meta` — reserved even when `autoMetadata` is off, so enabling the flag later can't silently break a dev's own `meta` field. Enabling it with a conflicting field is a startup error.
- Any key beginning with `_` — reserved for `_type`, `_draft`, `_order`, `_locked`, and future use.

### Typed nodes

**Any mapping containing a `_type` key is a typed node**, at any depth. This is structural rather than positional, so it composes with dot paths and needs no special-casing.

Without `_type`, a nested mapping is a plain namespace (`hero.subtitle`).

### Key naming

camelCase. Enforced by the linter. `.` is forbidden in key names, since it is the path separator.

---

## 5. Component API

### Resolution chain

Every component resolves its data source in this fixed order:

```
scope (explicit, absolute)  >  enclosing Copy.Item / Copy.List context  >  current route
```

`scope` is **always absolute** and always escapes any enclosing collection context. One rule, no exceptions.

```tsx
// Reads content/contact.yml (current route)
<Copy field="heroTitle" />

// Dot path into a namespace
<Copy field="hero.subtitle" />

// Reads content/about.yml while rendering /contact
<Copy field="heroTitle" scope="about" />

// Site-wide content
<Copy field="companyName" scope="_global" />
```

`global="true"` from the original sketch is dropped — it is `scope="_global"`.

### `<Copy>`

Renders a plain string. No element, no class, no style in production. In editor mode it is wrapped in an editable target.

### `<Copy.Item>` / `<Copy.List>`

Split deliberately: reading one item and iterating are different enough that a single component with a mode flag gets awkward.

```tsx
// One item — e.g. app/blog/[slug]/page.tsx
<Copy.Item collection="posts" item={params.slug}>
  <h1><Copy field="title" /></h1>
  <Copy.Rich field="body" />
</Copy.Item>

// List — e.g. app/blog/page.tsx
<Copy.List collection="posts" limit={10} orderBy="date" direction="desc">
  {(item) => (
    <article key={item.slug}>
      <Copy field="title" />
      <Copy.Image field="cover" />
    </article>
  )}
</Copy.List>
```

`<Copy.List>` supports `limit`, `orderBy`, `direction`, and `filter`.

### `<Copy.Image>`

Wraps `next/image`, pulling `src`, `alt`, `width`, `height` from the typed node. Remote sources from a host not in `allowedHosts` render as a plain `<img>` with `unoptimized`, rather than throwing.

### `<Copy.Rich>`

The one exception to plain-text output. Stores Markdown, renders through a sanitizing pipeline with a strict allowlist (paragraph, bold, italic, link, list, heading levels). Needed because the primary use case — a client writing a blog post — cannot work with plain text.

`<Copy>` stays plain-text-only, permanently. Rich text must not creep into it.

### Attributes and non-JSX contexts

Components can't fill `alt`, `title`, or metadata strings. A companion API covers this:

```tsx
// Server components, generateMetadata, route handlers
import { getCopy, getItem, getList } from 'copy-ink/server'

const copy = await getCopy({ scope: 'about', locale: 'de' })
copy.get('hero.subtitle')

// Client components
import { useCopy } from 'copy-ink'
const copy = useCopy()
<img alt={copy.get('aboutImg.alt')} />
```

`getList` / `getItem` give devs direct programmatic access to collection data — everything is static on the filesystem, so server-side reads need no network call.

### Route resolution

The current route is **resolved server-side and provided via context**, never inferred from `usePathname()` — which breaks with route groups `(marketing)`, rewrites, and locale prefixes. Components accept an explicit `scope` as the escape hatch.

---

## 6. Images

### Storage

Images live **only** in `public/content/…`, mirroring the content tree, and only for paths where images actually exist:

```
content/about/_index.yml          →  public/content/about/hero.png
content/contact.yml               →  public/content/contact/map.png
```

Next only serves static files from `public/`, so this avoids a route handler or a copy step. The YAML `src: "hero.png"` resolves against the mirrored directory for that route. One write location, no sync, no duplicated bytes.

**Document this clearly** — the natural assumption is that images sit next to the `.yml`.

### Locale and the mirror

The mirror follows whichever locale layout the project uses, so `content/de/about.yml` maps to `public/content/de/about/`.

Duplicating identical images across every locale is wasteful and makes replacing one a multi-file chore. So relative `src` resolution **falls back to the default locale's mirror** when the file is absent in the current locale's:

```
public/content/de/about/hero.png     ← used if present
public/content/en/about/hero.png     ← otherwise
```

This means a translator can override an image only where it actually differs (text baked into a screenshot, a region-specific photo) and inherit it everywhere else. `alt` text still comes from the locale's own YAML, so it translates independently of the file.

An image uploaded while editing a non-default locale is written to that locale's mirror — an override, by definition. The editor should say so.

### Upload

- Dimensions are captured on upload and written into the typed node (required by `next/image`).
- An upload is **two blobs in one commit** (the image and the updated YAML), which is why the Git Data API path is unavoidable even in v1.

### Remote sources

The dev declares `images.allowedHosts` in config. A generated JSON manifest at `.copy-ink/image-hosts.json` is imported by `next.config.mjs`:

```js
import hosts from './.copy-ink/image-hosts.json' with { type: 'json' }

export default {
  images: { remotePatterns: hosts.map(h => ({ protocol: 'https', hostname: h })) },
}
```

The editor rejects a pasted URL from an undeclared host at paste time, with a clear message. **Do not auto-append arbitrary hostnames** — that turns the image optimizer into an open proxy that anyone can use to fetch and cache remote images on the site's bandwidth.

Note: `next.config` is read at process start, so `next dev` needs a restart when `allowedHosts` changes.

### Orphans

Deleting a field or collection item offers to delete its images. A `copy-ink prune` script cleans up the rest.

---

## 7. Editor

### Mode activation

1. Visitor loads a page → server-rendered plain text, **zero editor JS**.
2. Client visits `/admin`, signs in.
3. Session cookie present → the editor bundle is lazy-loaded on subsequent page loads.

### Overlay approach

Server components render editing anchors that cost nothing to a visitor:

```html
<span data-copy-field="heroTitle" data-copy-scope="about">Hello!</span>
```

The editor bundle scans for `[data-copy-field]` after auth and attaches editing UI. This keeps the visitor bundle at zero and avoids forcing every `<Copy>` to be a client component.

### Editing interaction

**v1 uses a click-to-open inline popover with a plain input**, not `contenteditable`. `contenteditable` fights paste-with-styles, IME input, mobile keyboards, and React's controlled-component model. The popover gives ~90% of the perceived magic for ~5% of the bugs. True in-place editing is a v2 upgrade once everything else is stable.

`<Copy.Rich>` fields open a small Markdown editor instead.

### Empty fields

A field referenced in JSX but absent from the YAML renders as nothing in production, but shows a **labelled placeholder box** in editor mode — otherwise the client has nothing to click and no way to discover the field exists. This depends on the build-time manifest (§9).

### Floating toolbar

Bottom-anchored, editor mode only:

- Collections — list, create, delete, reorder items
- Site map — folder-style tree of all content files for navigation
- Locale switcher
- Changeset badge — "3 changes"
- **Publish**

### Publishing

- All edits in a session accumulate client-side as a changeset. One commit on Publish.
- A **diff preview before publish** ("3 changes on this page", before/after per field) is a large trust win for non-technical users and nearly free once the changeset exists.
- Optimistic local state survives navigation within the session; a full page reload loses it (warn on `beforeunload`).
- After publish, the UI must say **"Published — live in about 2 minutes."** Commit → rebuild → deploy takes 1–3 minutes and, unexplained, reads as broken.

### Collections in the editor

The client can create, edit, delete, and reorder items — but **not create pages**. Item creation is driven entirely by the collection schema. Slugs are generated from `slugFrom`, checked for uniqueness, and editable before first save. A `_draft: true` flag prevents accidental publishing.

---

## 8. Auth, backends, commits

### Two interfaces, not one

The most important architectural split. Auth answers *who is this and may they edit*; the backend answers *how do files get written*.

```ts
interface AuthProvider {
  signIn(): Promise<Session>
  getUser(): Promise<User | null>
}

interface ContentBackend {
  read(path: string): Promise<Buffer>
  list(prefix: string): Promise<string[]>
  commit(changes: FileChange[], baseSha: string, message: string): Promise<Result>
}
```

Splitting them buys three things:

1. **Local dev backend.** In `next dev`, writes go straight to the filesystem — no GitHub round trip, no auth.
2. **Other forges.** GitLab, Gitea, and Forgejo all have OAuth2 apps and multi-file commit endpoints that are *simpler* than GitHub's blob/tree dance. Forgejo is a Gitea fork, so one adapter likely covers both.
3. **Decoupled onboarding.** Any auth (email allowlist, OIDC, shared password) can pair with a GitHub App writing on the client's behalf.

### The GitHub onboarding wall

Making a non-technical client create a GitHub account, enable 2FA, and accept a collaborator invite is a real obstacle — and `repo` scope on their personal account is a large blast radius.

**Recommended v1 flow:** identify the user via GitHub OAuth, check them against `auth.allowlist`, but **write using the GitHub App installation token**, scoped to `contents: write` on one repo. The client never needs repo write access. Attribution moves into the commit message body:

```
content: update About page

Edited by Jane Client <jane@example.com> via copy-ink
Co-authored-by: Jane Client <jane@example.com>
```

A PAT in an env var works as a `ContentBackend` but never as auth — a shared token can't identify who made a change.

### Token handling

- OAuth code→token exchange **requires a server**. A GitHub App's client secret cannot live in the browser. `output: 'export'` has no route handlers, so statically exported sites cannot use the GitHub backend — say so in the README.
- The access token stays **in memory server-side**. The browser gets an httpOnly session cookie holding only a session ID. The token never touches `localStorage`.

### Commit mechanics

The GitHub Contents API writes one file per call, so a changeset with text plus two images needs the Git Data API:

```
create blobs → build tree (base = current commit) → create commit → update ref
```

**Concurrency:** the changeset carries the base commit SHA. If the ref has moved, the write is rejected with "someone else changed this page — reload." No merging in v1.

### YAML round-tripping

Use `yaml` (eemeli) with the Document API, **not `js-yaml`**. `js-yaml` discards comments, so every explanatory comment a dev wrote in a content file vanishes on the client's first save.

---

## 9. Build-time manifest

An AST scan of JSX at build time produces `.copy-ink/manifest.json`: every `<Copy>` / `<Copy.Item>` / `<Copy.List>` usage, its resolved scope, field path, and source location.

Runtime registration alone is insufficient — a field inside a conditional branch never registers, so the editor can't show it.

The manifest gives four things:

1. **Placeholders** for fields that exist in code but not yet in YAML.
2. **Generated TypeScript types** — autocompleted, checked `field` strings. A genuine differentiator; no other git-backed CMS does this well.
3. **Dead-key detection** — YAML keys nothing references.
4. **Missing-key detection** — JSX referencing keys absent from every locale.

---

## 10. CLI

```
copy-ink check      # lint: naming, reserved words, both-file-forms, missing/dead keys
copy-ink i18n       # locale parity: keys missing in a locale, keys present only in a locale
copy-ink types      # regenerate TS types from manifest + collection schemas
copy-ink prune      # delete orphaned images
copy-ink migrate    # --locale-folders: move root content into content/<defaultLocale>/
copy-ink doctor     # config sanity, GitHub App perms, remotePatterns wiring
```

`check` and `i18n` exit nonzero for CI. **Developer-facing only** — never exposed in the editor UI.

---

## 11. Decisions taken

| Question | Decision |
|---|---|
| `key` prop | Renamed `field` — React reserves `key` and strips it before the component ever sees it |
| Folder content file | `_index.yml`; flat `contact.yml` also allowed; both = error |
| `global` prop | Dropped; `scope="_global"` |
| `scope` semantics | Always absolute, always escapes collection context |
| Typed nodes | Any mapping with `_type`, at any depth |
| `meta` | Reserved unconditionally |
| `_` prefix | Reserved namespace |
| Collection schema | In `copy-ink.config.ts`, not per-collection YAML |
| Collection storage | `content/_collections/<name>/<slug>.yml` — not route-scoped, since list and detail pages both need it |
| Locale layout | Root or foldered default locale, auto-detected; both = error |
| Images | `public/content/…` mirror, locale-aware, falls back to default locale |
| Remote image hosts | Dev-declared allowlist → generated manifest → `next.config` |
| Rich text | Separate `<Copy.Rich>`, Markdown, sanitized |
| Editor interaction | Inline popover in v1, not `contenteditable` |
| Field discovery | Build-time AST manifest |
| Token storage | Server memory + httpOnly session cookie |
| Concurrency | Base-SHA rejection, no merge |
| Client creates pages | No — collection items only |
| Router | App Router, Next 15+, React 19 |

---

## 12. Known risks

- **Deploy latency** is the biggest UX risk. Publishing feels broken without explicit "live in ~2 minutes" messaging.
- **Editor bundle in production.** Must be genuinely lazy — a leaked import that pulls the editor into the visitor bundle silently undermines the core promise. Add a bundle-size test in CI.
- **`next.config` restart** on `allowedHosts` change is a papercut with no clean fix in v1.
- **Scope creep toward an admin panel.** "No admin pages" already has exceptions (`/admin`, the toolbar, collection management). Be honest about the line in the README rather than defending an absolute.
- **Repo growth** from images. Document a size ceiling and point heavy users at remote URLs.

## 13. Prior art

TinaCMS is closest (git-backed, inline editing). Keystatic, Decap, Sveltia, and Pages CMS occupy nearby ground. Read their issue trackers — the real pitfalls are documented there.

**The differentiator to lead with:** production renders plain text with zero editor JS, and the editor is a strictly separate mode. None of the alternatives enforce that boundary as hard.

## 14. v2 backlog

Branch/PR publishing strategy · preview deployments · true `contenteditable` in-place editing · GitLab / Gitea / Forgejo adapters · video and file uploads · client-created pages from dev-defined templates · draft workflow · scheduled publishing · field-level revision history from git log
