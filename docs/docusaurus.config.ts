import type {PrismTheme} from 'prism-react-renderer';
import type {Config} from '@docusaurus/types';
import type * as Preset from '@docusaurus/preset-classic';

// This runs in Node.js - Don't use client-side code here (browser APIs, JSX...)

const organizationName = 'Richard-Sen27';
const projectName = 'copy-ink';
const repoUrl = `https://github.com/${organizationName}/${projectName}`;

// Syntax colours tuned to the site palette: neutral surfaces, no italics, and
// the same hues in both modes so a snippet reads the same either way.
const codeThemeLight: PrismTheme = {
  plain: {color: '#171717', backgroundColor: '#fafafa'},
  styles: [
    {types: ['comment', 'prolog', 'doctype', 'cdata'], style: {color: '#8f8f8f'}},
    {types: ['punctuation', 'operator'], style: {color: '#666666'}},
    {types: ['keyword', 'selector', 'important', 'atrule'], style: {color: '#cf222e'}},
    {types: ['string', 'char', 'attr-value', 'regex'], style: {color: '#0a3069'}},
    {types: ['function', 'class-name', 'maybe-class-name'], style: {color: '#8250df'}},
    {types: ['number', 'boolean', 'constant', 'symbol'], style: {color: '#0550ae'}},
    {types: ['tag', 'builtin'], style: {color: '#116329'}},
    {types: ['attr-name', 'property', 'variable'], style: {color: '#0550ae'}},
    {types: ['deleted'], style: {color: '#82071e'}},
    {types: ['inserted'], style: {color: '#116329'}},
  ],
};

const codeThemeDark: PrismTheme = {
  plain: {color: '#e6e6e6', backgroundColor: '#111111'},
  styles: [
    {types: ['comment', 'prolog', 'doctype', 'cdata'], style: {color: '#7d7d7d'}},
    {types: ['punctuation', 'operator'], style: {color: '#a1a1a1'}},
    {types: ['keyword', 'selector', 'important', 'atrule'], style: {color: '#ff7b72'}},
    {types: ['string', 'char', 'attr-value', 'regex'], style: {color: '#a5d6ff'}},
    {types: ['function', 'class-name', 'maybe-class-name'], style: {color: '#d2a8ff'}},
    {types: ['number', 'boolean', 'constant', 'symbol'], style: {color: '#79c0ff'}},
    {types: ['tag', 'builtin'], style: {color: '#7ee787'}},
    {types: ['attr-name', 'property', 'variable'], style: {color: '#79c0ff'}},
    {types: ['deleted'], style: {color: '#ffa198'}},
    {types: ['inserted'], style: {color: '#7ee787'}},
  ],
};

const config: Config = {
  title: 'copy-ink',
  tagline: 'Git-backed inline CMS for Next.js sites built for non-technical clients',
  favicon: 'img/logo.svg',

  // Future flags, see https://docusaurus.io/docs/api/docusaurus-config#future
  future: {
    v4: true, // Improve compatibility with the upcoming Docusaurus v4
  },

  // GitHub Pages serves this project site from https://<user>.github.io/<repo>/
  url: `https://${organizationName}.github.io`,
  baseUrl: `/${projectName}/`,
  organizationName,
  projectName,
  deploymentBranch: 'gh-pages',

  onBrokenLinks: 'throw',
  onBrokenAnchors: 'throw',

  i18n: {
    defaultLocale: 'en',
    locales: ['en'],
  },

  headTags: [
    // Search Console ownership proof for the https://richard-sen27.github.io/copy-ink/
    // URL-prefix property. A Domain property would need DNS records on github.io.
    {
      tagName: 'meta',
      attributes: {
        name: 'google-site-verification',
        content: 'v6a5MLwOEo615mqUSXb3seXqnCg8iz_3zcVTCgRNN38',
      },
    },
    {
      tagName: 'link',
      attributes: {rel: 'preconnect', href: 'https://fonts.googleapis.com'},
    },
    {
      tagName: 'link',
      attributes: {
        rel: 'preconnect',
        href: 'https://fonts.gstatic.com',
        crossorigin: 'anonymous',
      },
    },
  ],

  stylesheets: [
    'https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=Geist+Mono:wght@400;500&display=swap',
  ],

  presets: [
    [
      'classic',
      {
        docs: {
          sidebarPath: './sidebars.ts',
          editUrl: `${repoUrl}/tree/main/docs/`,
          showLastUpdateTime: true,
        },
        blog: false,
        theme: {
          customCss: './src/css/custom.css',
        },
      } satisfies Preset.Options,
    ],
  ],

  // Offline search. Algolia DocSearch needs an application and an external
  // service; this builds the index at compile time and ships it with the site.
  themes: [
    [
      '@easyops-cn/docusaurus-search-local',
      {
        hashed: true,
        indexBlog: false,
        docsRouteBasePath: '/docs',
        highlightSearchTermsOnTargetPage: true,
      },
    ],
  ],

  themeConfig: {
    colorMode: {
      respectPrefersColorScheme: true,
    },
    docs: {
      sidebar: {
        hideable: true,
      },
    },
    navbar: {
      title: 'copy-ink',
      logo: {
        alt: 'copy-ink logo',
        src: 'img/logo.svg',
      },
      items: [
        {
          type: 'docSidebar',
          sidebarId: 'docsSidebar',
          position: 'left',
          label: 'Docs',
        },
        {
          to: '/docs/reference/configuration',
          label: 'Reference',
          position: 'left',
        },
        {
          href: 'https://www.npmjs.com/package/copy-ink',
          label: 'npm',
          position: 'right',
        },
        {
          href: repoUrl,
          position: 'right',
          className: 'header-github-link',
          'aria-label': 'GitHub repository',
        },
      ],
    },
    footer: {
      style: 'light',
      links: [
        {
          title: 'Learn',
          items: [
            {label: 'Introduction', to: '/docs/intro'},
            {label: 'Quick start', to: '/docs/getting-started/quick-start'},
            {label: 'Guides', to: '/docs/guides/content-files'},
          ],
        },
        {
          title: 'Reference',
          items: [
            {label: 'Configuration', to: '/docs/reference/configuration'},
            {label: 'Server API', to: '/docs/reference/server-api'},
            {label: 'CLI', to: '/docs/reference/cli'},
          ],
        },
        {
          title: 'Project',
          items: [
            {label: 'GitHub', href: repoUrl},
            {label: 'Issues', href: `${repoUrl}/issues`},
            {label: 'npm', href: 'https://www.npmjs.com/package/copy-ink'},
          ],
        },
      ],
      copyright: `Copyright © ${new Date().getFullYear()} Richard Senger. MIT licensed.`,
    },
    prism: {
      theme: codeThemeLight,
      darkTheme: codeThemeDark,
      additionalLanguages: ['bash', 'diff', 'json', 'yaml'],
    },
  } satisfies Preset.ThemeConfig,
};

export default config;
