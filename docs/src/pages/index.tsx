import type {ReactNode} from 'react';
import Link from '@docusaurus/Link';
import Layout from '@theme/Layout';
import CodeBlock from '@theme/CodeBlock';
import Heading from '@theme/Heading';
import HomepageFeatures from '@site/src/components/HomepageFeatures';

import styles from './index.module.css';

const PAGE_SAMPLE = `import { Copy } from 'copy-ink'

export default function Page() {
  return (
    <main>
      <h1><Copy field="heroTitle" /></h1>
      <p><Copy field="hero.subtitle" /></p>
    </main>
  )
}`;

const CONTENT_SAMPLE = `# Edited in the browser, committed to git.
heroTitle: "Hello!"
hero:
  # The comment you wrote survives your client's first save.
  subtitle: "We make things."`;

const NEXT_STEPS = [
  {
    title: 'Quick start',
    description: 'Install, wire up the provider, and make your first edit.',
    to: '/docs/getting-started/quick-start',
  },
  {
    title: 'How it works',
    description: 'The visitor path, the editor path, and the boundary between them.',
    to: '/docs/getting-started/how-it-works',
  },
  {
    title: 'Reference',
    description: 'Configuration, components, server API, CLI, and HTTP routes.',
    to: '/docs/reference/configuration',
  },
];

function Hero() {
  return (
    <header className={styles.hero}>
      <div className={styles.heroPattern} aria-hidden="true" />
      <div className={styles.heroGlow} aria-hidden="true" />
      <div className="container">
        <div className={styles.heroInner}>
          <span className={styles.badge}>For the Next.js App Router</span>
          <Heading as="h1" className={styles.title}>
            Your client edits the live site.
            <span className={styles.titleMuted}> You get a git commit.</span>
          </Heading>
          <p className={styles.subtitle}>
            copy-ink is a git-backed inline CMS for the sites you build and hand
            over. No database, no CMS server, no parallel admin site — and
            production renders plain text with zero editor JS.
          </p>
          <div className={styles.actions}>
            <Link
              className="button button--primary button--lg"
              to="/docs/getting-started/quick-start">
              Quick start
            </Link>
            <Link
              className="button button--secondary button--lg"
              to="/docs/intro">
              Why copy-ink?
            </Link>
          </div>
          <div className={styles.install}>
            <CodeBlock language="bash">npm install copy-ink</CodeBlock>
          </div>
        </div>
      </div>
    </header>
  );
}

function Showcase() {
  return (
    <section className={styles.showcase}>
      <div className="container">
        <div className={styles.showcaseGrid}>
          <div className={styles.showcasePane}>
            <p className={styles.showcaseLabel}>Mark the copy in your JSX</p>
            <CodeBlock language="tsx" title="app/page.tsx">
              {PAGE_SAMPLE}
            </CodeBlock>
          </div>
          <div className={styles.showcasePane}>
            <p className={styles.showcaseLabel}>It reads YAML from your repo</p>
            <CodeBlock language="yaml" title="content/_index.yml">
              {CONTENT_SAMPLE}
            </CodeBlock>
          </div>
        </div>
      </div>
    </section>
  );
}

function NextSteps() {
  return (
    <section className={styles.nextSteps}>
      <div className="container">
        <Heading as="h2" className={styles.sectionTitle}>
          Start here
        </Heading>
        <div className={styles.nextStepsGrid}>
          {NEXT_STEPS.map((step) => (
            <Link key={step.to} className={styles.stepCard} to={step.to}>
              <span className={styles.stepTitle}>
                {step.title}
                <span className={styles.stepArrow} aria-hidden="true">
                  →
                </span>
              </span>
              <span className={styles.stepDescription}>{step.description}</span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}

export default function Home(): ReactNode {
  return (
    <Layout
      title="Git-backed inline CMS for Next.js"
      description="Your client signs in on the live site, clicks the text they want to change, edits it, and hits Publish. That produces one git commit and triggers your normal deployment.">
      <Hero />
      <main>
        <Showcase />
        <HomepageFeatures />
        <NextSteps />
      </main>
    </Layout>
  );
}
