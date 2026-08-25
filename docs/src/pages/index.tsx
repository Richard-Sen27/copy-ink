import type {ReactNode} from 'react';
import clsx from 'clsx';
import Link from '@docusaurus/Link';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import Layout from '@theme/Layout';
import CodeBlock from '@theme/CodeBlock';
import Heading from '@theme/Heading';
import HomepageFeatures from '@site/src/components/HomepageFeatures';

import styles from './index.module.css';

const SAMPLE = `import { Copy } from 'copy-ink'

export default function Page() {
  return (
    <main>
      <h1><Copy field="heroTitle" /></h1>
      <p><Copy field="hero.subtitle" /></p>
    </main>
  )
}`;

function HomepageHeader() {
  const {siteConfig} = useDocusaurusContext();
  return (
    <header className={clsx('hero', styles.heroBanner)}>
      <div className="container">
        <div className={styles.heroInner}>
          <div>
            <Heading as="h1" className={styles.heroTitle}>
              {siteConfig.title}
            </Heading>
            <p className={styles.heroSubtitle}>{siteConfig.tagline}</p>
            <div className={styles.buttons}>
              <Link
                className="button button--secondary button--lg"
                to="/docs/getting-started/quick-start">
                Quick start
              </Link>
              <Link
                className="button button--outline button--secondary button--lg"
                to="/docs/intro">
                Why copy-ink?
              </Link>
            </div>
          </div>
          <div className={styles.heroCode}>
            <CodeBlock language="tsx" title="app/page.tsx">
              {SAMPLE}
            </CodeBlock>
          </div>
        </div>
      </div>
    </header>
  );
}

export default function Home(): ReactNode {
  return (
    <Layout
      title="Git-backed inline CMS for Next.js"
      description="Your client signs in on the live site, clicks the text they want to change, edits it, and hits Publish. That produces one git commit and triggers your normal deployment.">
      <HomepageHeader />
      <main>
        <HomepageFeatures />
      </main>
    </Layout>
  );
}
