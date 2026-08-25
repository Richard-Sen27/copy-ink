import type {ReactNode} from 'react';
import Heading from '@theme/Heading';
import styles from './styles.module.css';

type FeatureItem = {
  title: string;
  icon: ReactNode;
  description: ReactNode;
};

/** Stroked 24px glyphs, drawn in currentColor so they follow the theme. */
const icons = {
  zap: <path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z" />,
  branch: (
    <>
      <path d="M6 3v12" />
      <circle cx="18" cy="6" r="3" />
      <circle cx="6" cy="18" r="3" />
      <path d="M18 9a9 9 0 0 1-9 9" />
    </>
  ),
  comment: <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10Z" />,
  braces: <path d="m16 18 6-6-6-6M8 6l-6 6 6 6" />,
  shield: <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />,
  pointer: (
    <>
      <path d="M3 3l7.1 17 2.5-7.4 7.4-2.5L3 3Z" />
      <path d="m13 13 6 6" />
    </>
  ),
};

const FeatureList: FeatureItem[] = [
  {
    title: 'Zero editor JS in production',
    icon: icons.zap,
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
    icon: icons.branch,
    description: (
      <>
        Content is YAML in your repo: diffable, reviewable, revertable. A save is
        one commit that triggers your normal deployment.
      </>
    ),
  },
  {
    title: 'Comments survive',
    icon: icons.comment,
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
    icon: icons.braces,
    description: (
      <>
        <code>copy-ink types</code> scans your JSX and generates autocompleted{' '}
        <code>field</code> strings, scopes, collections and locales.
      </>
    ),
  },
  {
    title: 'No repo access for the client',
    icon: icons.shield,
    description: (
      <>
        They sign in with GitHub OAuth; commits come from a GitHub App
        installation scoped to <code>contents: write</code> on one repository.
      </>
    ),
  },
  {
    title: 'Edits on the real page',
    icon: icons.pointer,
    description: (
      <>
        Your client clicks the text they want to change, edits it in a popover,
        and hits Publish. There is no parallel admin site to keep in sync.
      </>
    ),
  },
];

function Feature({title, icon, description}: FeatureItem) {
  return (
    <div className={styles.feature}>
      <span className={styles.featureIcon}>
        <svg
          viewBox="0 0 24 24"
          width="18"
          height="18"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true">
          {icon}
        </svg>
      </span>
      <Heading as="h3" className={styles.featureTitle}>
        {title}
      </Heading>
      <p className={styles.featureDescription}>{description}</p>
    </div>
  );
}

export default function HomepageFeatures(): ReactNode {
  return (
    <section className={styles.features}>
      <div className="container">
        <div className={styles.grid}>
          {FeatureList.map((props) => (
            <Feature key={props.title} {...props} />
          ))}
        </div>
      </div>
    </section>
  );
}
