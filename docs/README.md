# copy-ink documentation

The [copy-ink](https://github.com/Richard-Sen27/copy-ink) documentation site,
built with [Docusaurus](https://docusaurus.io/).

It lives in this repository but is its own npm project, so it keeps its own
`package.json` and never touches the library's dependency tree.

## Local development

```sh
cd docs
npm install
npm start
```

`npm start` serves the site at http://localhost:3000 with hot reload.

## Build

```sh
npm run build      # static site into docs/build
npm run serve      # serve that build locally
npm run typecheck  # type-check the site's own TypeScript
```

`onBrokenLinks` and `onBrokenAnchors` are both `throw`, so `npm run build` fails
on a dead internal link or heading anchor. That is the check worth running
before pushing.

## Deployment

Pushing to `main` deploys to GitHub Pages via
[`.github/workflows/docs.yml`](../.github/workflows/docs.yml). Pull requests
build without deploying. Nothing needs to be run by hand.

The one manual step is in the repository settings, once: **Settings → Pages →
Build and deployment → Source: GitHub Actions**. The site is then served at
https://Richard-Sen27.github.io/copy-ink/, which is what `url` and `baseUrl` in
`docusaurus.config.ts` assume.

## Styling

The theme is Docusaurus' classic preset with Infima re-tokenised in
[`src/css/custom.css`](./src/css/custom.css) — surfaces, borders and text all
derive from the `--ci-*` variables at the top of that file, so a palette change
is a handful of lines. Code block colours are the two Prism themes defined in
[`docusaurus.config.ts`](./docusaurus.config.ts); the landing page has its own
CSS modules under [`src/pages`](./src/pages) and
[`src/components`](./src/components).

## Writing docs

Pages are MDX files under [`docs/`](./docs). The sidebar is generated from the
folder structure — ordering comes from `sidebar_position` in a page's front
matter and from `_category_.json` in each directory.
