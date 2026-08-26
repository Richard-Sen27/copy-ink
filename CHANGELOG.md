# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **`copy-ink init`.** Scaffolds the config, setup module, middleware, route handler, sign-in
  page and a first content file into an existing App Router project, then wires the root layout,
  `tsconfig.json`, `package.json` and `.gitignore`. Detects `src/app` and JavaScript projects,
  keeps anything already there without `--force`, and previews with `--dry-run`.

- **Edit and view modes in the editor toolbar.** View mode hands the page back to the site —
  links, menus and forms behave as a visitor's — while keeping the toolbar and the pending
  changeset. The mode is remembered for the browser session.
- **⌘/Ctrl-click follows a link while editing**, without leaving edit mode. The editing outlines
  drop away while the modifier is held, so the behaviour is visible before the click lands.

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

[0.1.0]: https://github.com/Richard-Sen27/copy-ink/releases/tag/v0.1.0
