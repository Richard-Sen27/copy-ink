import type {ReactNode} from 'react';
import clsx from 'clsx';
import Heading from '@theme/Heading';
import styles from './styles.module.css';

type FeatureItem = {
  title: string;
  description: ReactNode;
};

const FeatureList: FeatureItem[] = [
  {
    title: 'Zero editor JS in production',
    description: (
      <>
        <code>&lt;Copy&gt;</code> emits the string and nothing else — no wrapper
        element, no class, no style. The editor bundle only loads after a client
        has signed in.
      </>
    ),
  },
  {
    title: 'Git is the database',
    description: (
      <>
        Content is YAML in your repo: diffable, reviewable, revertable. A save is
        one commit that triggers your normal deployment.
      </>
    ),
  },
  {
    title: 'Comments survive',
    description: (
      <>
        Edits round-trip through the YAML Document API, so the explanatory
        comments you wrote in a content file are still there after your client's
        first save.
      </>
    ),
  },
  {
    title: 'Typed fields',
    description: (
      <>
        <code>copy-ink types</code> scans your JSX and generates autocompleted{' '}
        <code>field</code> strings, scopes, collections and locales.
      </>
    ),
  },
  {
    title: 'No repo access for the client',
    description: (
      <>
        They sign in with GitHub OAuth; commits come from a GitHub App
        installation scoped to <code>contents: write</code> on one repository.
      </>
    ),
  },
  {
    title: 'Edits on the real page',
    description: (
      <>
        Your client clicks the text they want to change, edits it in a popover,
        and hits Publish. There is no parallel admin site to keep in sync.
      </>
    ),
  },
];

function Feature({title, description}: FeatureItem) {
  return (
    <div className="col col--4">
      <div className={styles.feature}>
        <Heading as="h3" className={styles.featureTitle}>
          {title}
        </Heading>
        <p>{description}</p>
      </div>
    </div>
  );
}

export default function HomepageFeatures(): ReactNode {
  return (
    <section className={styles.features}>
      <div className="container">
        <div className={clsx('row', styles.row)}>
          {FeatureList.map((props, idx) => (
            <Feature key={idx} {...props} />
          ))}
        </div>
      </div>
    </section>
  );
}
