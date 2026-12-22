# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.3.0] - 2026-12-22

### Breaking

Each entry says what to do. Most sites need the first three.

- **`tsconfig.json` has to include `.copy-ink/*.d.ts`.** The plain `.copy-ink` from earlier
  versions matched nothing, so the generated types were never loaded. Change the entry and run
  `npx copy-ink types`. With the types loaded, item values and select fields are typed for the first
  time: casts can go, and mistakes they hid become errors.
- **Drafts are no longer reachable by address.** `getItem` returns `null` and `<Copy.Item>`
  renders nothing for an item with `_draft: true`, unless an editor is signed in. Call
  `notFound()` when `getItem` returns `null`, or pass `includeDrafts`.
- **Untranslated content falls back field by field.** Until now one translated field switched the
  fallback off for the whole page. Lists and `getSlugs` include items that only exist in the
  default language. Set `localeFallback: 'empty'` for the opposite, or write `""` for a single field
  that is meant to be blank in one language.
- **An order arranged by hand beats `orderBy` in the config.** Pass `orderBy` to `<Copy.List>` or
  `getList` where a list should ignore it. Items without the sorted field come last in both
  directions, and `filter` runs before sorting.
- **`<Copy.Rich>` renders tables, and fenced code as `<pre><code>`.** Both were dropped or
  flattened. Add styles for `table` and `pre` where rich text appears.
- **Visitors now see a line where a rich text contains `---`.** It rendered nothing before. Search your
  content for `---` between paragraphs and remove what should not show.
- **The whole `meta` block goes to Next**, not only `title` and `description`. Remove
  keys you kept there for something else.
- **`has()` is `false` for an empty field.** Use `raw(field) !== undefined` to ask whether the key exists.
- **`copy-ink check` finds more.** It fails on a file it cannot parse, where it used to skip it, and
  follows props and `getCopy`. Expect new findings in CI. `prune` refuses to run while a
  file is unreadable.
- **The server validates every published value** against the schema: types, limits, options, locks
  and image types. SVG uploads are refused. A script that posts to `/publish` can get `INVALID_VALUE`.
- **`GET /content` returns inherited values too**, listed in `inherited`.
- **Titles in a non-Latin script get different slugs**, and accents are spelled out. Existing items
  keep theirs.
- **Conflicts are found per field.** `STALE_BASE` now carries `conflicts`. A custom `ContentBackend` has to
  handle `FileChange.from`, which marks a moved file, and should implement the optional `snapshot()`.
  Without it, publishing compares whole branches as before.
- **`CopyInkErrorCode` gained `INVALID_VALUE` and `SCOPE_NOT_PASSED`**, which an exhaustive
  `switch` will notice.
- **`/admin` opens the studio after signing in**, where it used to link back to the site. Use
  `/admin?next=/about` to land on a page instead.
- **`copy-ink/editor` changed.** This concerns you only if you import it yourself.
  - `mountEditor` returns a function with a `setPathname` method. Call it after a client-side
    navigation. It also takes `router` and `pathname` as options.
  - `EditorRoot` takes `host`, `pathname` and `router`, and has to be inside an editing session. Use
    `mountEditor` instead of rendering it.
  - `Anchor` gained `fallback` and `formatted`. Code that builds anchors has to set them.

### Added

- **A content studio at `/admin`.** Every page as a form and every collection as a table, with search
  across the site, filters, sorting, bulk actions, duplicating and arranging by hand.
- **A new on-page editor.** Text and images change on the page while typing. It works by keyboard and on
  phones.
- **Rich text is edited as formatted text**, on the page and in the studio: headings, lists, links,
  quotes and tables, with pasting from Word and Google Docs. Only what is changed gets rewritten in the
  Markdown file. The Markdown itself is one button away.
- **Unpublished changes survive.** They are kept in the browser across reloads, tabs and signing out, and
  are shared between the page and the studio.
- **A review before publishing**, with undo for each change, and a choice between both versions when
  somebody else changed the same field.
- **Page fields in the config.** `pages` gives them labels, limits and types.
- **Lists**: the field type `list`, rendered with `<Copy.Each>`. `<Copy.Image node>` shows an image
  inside an entry.
- **Several values in a `select`** with `multiple: true`.
- **`<Copy.Page scope locale>`** names both once for a page and keeps it static. `setCopyLocale` does
  the same for the language in layouts and before reading content in code.
- **`format` on `<Copy>`** turns a value into text, so dates, prices and options stay
  clickable for editors.
- **Option labels**: `getOptions` returns the label for a stored value, and `labels` holds one per
  language.
- **Renaming an item**, with its images, one language at a time.
- **`copyInkProxy` and `createCopyInkProxy`** for `proxy.ts` in Next 16. The middleware names still
  work.
- **`siteUrl` and `COPY_INK_SITE_URL`** for sites behind a proxy that hides the public address.
- **`copy-ink/rich`** exports the Markdown renderer; `isImageNode`, `isRemoteSrc` and `isAllowedHost`
  are exported too.
- **`GET /studio`** returns all pages, fields and items of a language.
- **The CLI** understands `proxy.ts` and reads `.env` files.
- **A playground**, a complete example site: `npm run playground` in the repository.

### Fixed

- A `before` function that rewrites or continues no longer loses the path, headers or cookies.
- Pointing `<Copy>` at an image or a list no longer takes a live page down. Development shows the
  error.
- Writing into an empty parent key works, as do routes with non-Latin characters.
- Publishing survives GitHub timeouts, rate limits and somebody else pushing at the same moment.
- The local backend writes files atomically.
- `migrate --locale-folders` rewrites `/content/…` image paths inside the files it moves.
- The page keeps the site's spacing while a rich text is being changed.
- A failed sign-in leads back to the sign-in page with an explanation, not to a page of JSON.

### Security

- The allowlist is checked on every request. Removing somebody takes effect with the next deployment,
  not when their session ends.
- Any verified email of a GitHub account counts for the allowlist, and an unverified one does not.
- `POST` requests from other sites are refused.
- Unexpected errors no longer reveal details to the browser.
- All dependencies are up to date, with no known vulnerabilities at the time of writing. Tested on
  Node 22, 24 and 26.

## [0.2.0] - 2026-08-26

A security release with a breaking change to one extension point. Upgrade if you deploy
anywhere a client can sign in.

### Breaking

Only the extension-point types moved; `<Copy>`, the config and the CLI are untouched.

- **`SessionStore` is asynchronous.** `create`, `get`, `destroy` and `size` return promises.
  The documented escape hatch for multi-instance hosting is "supply your own store", and a
  synchronous interface made every store worth supplying impossible to write. A custom store
  needs `async` on its four methods and nothing else.
- `ResolvedCollection` carries `route: string | null`, and `CopyInkRuntime` carries
  `fs: ContentFs` — both only matter if you construct one by hand.
- `CopyInkErrorCode` gained `INVALID_SLUG`, `INVALID_CHANGE` and `UNSAFE_PATH`, which an
  exhaustive `switch` will notice.

### Security

- **A publish request can no longer write outside the content tree.** `locale`, a collection
  `slug` and an upload's destination path all arrive from the browser and were joined straight
  into filesystem paths, so a signed-in editor could reach any file in the repository —
  `.github/workflows/` included. The whole changeset is validated before a path is built from
  it, every resulting path is re-checked, and both backends refuse an unsafe path on their own.
- **Remote image hosts and the upload size limit are enforced on the server.** Both checks
  existed only in the editor, so neither bound anything.
- **The post-sign-in redirect no longer accepts `/\evil.com`.** Browsers normalise a backslash
  to a slash, so the guard against `//` was reachable around — at the one moment a client is
  most likely to trust wherever they land. Control characters are refused too.

### Added

- **`copy-ink init`.** Scaffolds the config, setup module, middleware, route handler, sign-in
  page and a first content file into an existing App Router project, then wires the root layout,
  `tsconfig.json`, `package.json` and `.gitignore`. Detects `src/app` and JavaScript projects,
  keeps anything already there without `--force`, and previews with `--dry-run`.
- **`SignedSessionStore`, used automatically when `COPY_INK_SESSION_SECRET` is set.** Sign-in
  becomes a signed cookie any instance can verify, so serverless and multi-instance hosting no
  longer sign a client out mid-edit. This is safe because the forge access token is never read
  after sign-in — commits are made with the App installation's own credentials — so a session
  only has to carry identity. `copy-ink doctor` warns when the secret is missing.
- **One Content panel** in place of the separate Collections and Pages panels. Pages are a real
  tree with the current one marked, collection items sit beside them, and a filter narrows both.
  The toolbar trigger is the current page's path, so the editor also says where you are.
- **Collection items can be opened from the editor.** `copy-ink types` derives the route that
  renders one item — `app/blog/[slug]/page.tsx` gives `/blog/[slug]` — and writes it into the
  manifest. A collection's new `route` key overrides it where the scan cannot tell.
- **Edit and view modes in the editor toolbar.** View mode hands the page back to the site —
  links, menus and forms behave as a visitor's — while keeping the toolbar and the pending
  changeset. The mode is remembered for the browser session.
- **⌘/Ctrl-click follows a link while editing**, without leaving edit mode. The editing outlines
  drop away while the modifier is held, so the behaviour is visible before the click lands.

### Fixed

- **`copy-ink/middleware` no longer breaks an Edge build.** It took `PATH_HEADER` from the server
  runtime, which pulled the content store — and `process.cwd()` — into a bundle that has neither.
- **`getServices` is memoised per runtime**, not once per process, so a second `setupCopyInk`
  is no longer handed a backend pointing at the previous project root.
- **The CLI no longer prints `MODULE_TYPELESS_PACKAGE_JSON`** on every run in a project without
  `"type": "module"` — which is every `create-next-app` project. Only that warning is hidden.

## [0.1.0] - 2026-08-26

First public release.

### Added

- **`<Copy>` and the component family.** `<Copy>` renders the resolved string and nothing
  else — no wrapper element, no class, no attribute. `<Copy.Image>` wraps `next/image`,
  `<Copy.Rich>` renders Markdown. Content is also readable outside JSX for metadata and
  non-rendering call sites.
- **Git-backed content.** Content lives as YAML in the repository, edited through the YAML
  Document API so hand-written comments survive a client's save. Collections, scoped
  resolution and per-locale content trees are supported.
- **A strictly separate editor mode.** The editor bundle loads only after an authenticated
  sign-in; a visitor's page contains no editor JavaScript.
- **Split auth and backend interfaces.** `AuthProvider` answers who may edit, `ContentBackend`
  answers how files are written. Ships with GitHub OAuth plus a GitHub App backend scoped to
  `contents: write` on one repository, and a local backend that writes to the working tree for
  development.
- **Typed field strings.** `copy-ink types` scans JSX and generates a manifest and TypeScript
  types, so `field` strings autocomplete and typo-check.
- **CLI.** `check`, `i18n`, `types`, `prune`, `migrate` and `doctor`. `check` and `i18n` exit
  non-zero on error for use in CI.
- **Middleware and route handler** for the editor session, sign-in page and commit endpoint.

### Requirements

Next.js 15 or later with the App Router, React 19, and Node.js 20.9 or later. The Pages Router
is not supported. Runtime dependencies are limited to `yaml` and `marked`.

[0.3.0]: https://github.com/Richard-Sen27/copy-ink/releases/tag/v0.3.0
[0.2.0]: https://github.com/Richard-Sen27/copy-ink/releases/tag/v0.2.0
[0.1.0]: https://github.com/Richard-Sen27/copy-ink/releases/tag/v0.1.0
