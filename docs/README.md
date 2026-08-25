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

`onBrokenLinks` is set to `throw`, so `npm run build` fails on a dead internal
link. That is the check worth running before pushing.

## Deployment

Pushing to `main` deploys to GitHub Pages via
[`.github/workflows/docs.yml`](../.github/workflows/docs.yml). Nothing needs to
be run by hand.

## Writing docs

Pages are MDX files under [`docs/`](./docs). The sidebar is generated from the
folder structure — ordering comes from `sidebar_position` in a page's front
matter and from `_category_.json` in each directory.
