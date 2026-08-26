# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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

[0.2.0]: https://github.com/Richard-Sen27/copy-ink/releases/tag/v0.2.0
[0.1.0]: https://github.com/Richard-Sen27/copy-ink/releases/tag/v0.1.0
