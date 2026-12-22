/**
 * Every shared sentence a client reads. Kept in one place so the on-page editor
 * and the studio name the same thing the same way, and so nothing here slips
 * back into the vocabulary of the people who built it: no commits, no scopes,
 * no slugs.
 */
export const copy = {
  close: 'Close',
  cancel: 'Cancel',
  done: 'Done',
  undo: 'Undo',
  loading: 'Loading…',
  notifications: 'Notifications',
  clearSearch: 'Clear search',

  saved: 'Saved in this browser',
  saving: 'Saving…',
  unsaved: 'Not saved yet. Keep this page open.',

  required: 'Required',
  locked: 'Your developer has locked this, so it cannot be changed here.',
  choose: 'Choose…',
  unavailableOption: (value: string) => `${value} (no longer available)`,
  characters: (used: number, max: number) => `${used} of ${max} characters`,

  image: {
    choose: 'Choose image',
    replace: 'Replace image',
    remove: 'Remove image',
    keepCurrent: 'Keep the current image',
    dropHint: 'or drop one here, or paste it',
    current: 'Current image',
    next: 'New image',
    unavailable: 'No preview available',
    reading: 'Reading image…',
    description: 'Image description',
    descriptionHint:
      'Say what the image shows, for people who cannot see it. Leave it empty if the image is only decoration.',
    address: 'Image address',
    useAddress: 'Use an image from the web',
    applyAddress: 'Use image',
    wrongType: 'That file is not an image we can use. Choose a JPG, PNG, WebP, AVIF or GIF.',
    tooLarge: (limit: string) => `That image is too large. Choose one smaller than ${limit}.`,
    unreadable: 'That image could not be opened. It may be damaged. Try another one.',
    badAddress: 'Enter the full address of an image, starting with https://',
    blockedAddress: (hosts: string) => `Images can only come from ${hosts}. You can upload the image instead.`,
    addressFailed: 'There is no image at that address. Check it, or upload the image instead.',
  },

  rich: {
    toolbar: 'Formatting',
    bold: 'Bold',
    italic: 'Italic',
    heading: 'Heading',
    subheading: 'Subheading',
    bullets: 'Bulleted list',
    numbers: 'Numbered list',
    quote: 'Quote',
    link: 'Link',
    code: 'Code',
    table: 'Table',
    undo: 'Undo',
    redo: 'Redo',
    indent: 'Move in',
    outdent: 'Move out',
    rowBelow: 'Add row',
    columnAfter: 'Add column',
    removeRow: 'Remove row',
    removeColumn: 'Remove column',
    removeTable: 'Remove table',
    listTools: 'List',
    tableTools: 'Table',
    placeholder: 'Write something',
    source: 'Markdown',
    sourceHint: 'Show the text the way it is stored',
    formatted: 'Formatted',
    protected: 'Can only be changed in Markdown',
    editSource: 'Open Markdown',
    removeBlock: 'Remove',
    invisible: 'Something visitors do not see',
    image: 'Picture',
    imageHint: 'Visitors see this description, not the picture',
    previewLabel: (label: string) => `${label}, preview`,
    previewEmpty: 'What you write appears here.',
    linkText: 'Text to show',
    linkAddress: 'Web address or email',
    applyLink: 'Apply',
    removeLink: 'Remove link',
    changeLink: 'Change link',
    badLink: 'Enter a web address such as example.com, a page such as /contact, or an email address.',
  },

  list: {
    entry: 'Entry',
    add: (item: string) => `Add ${item}`,
    empty: 'Nothing here yet.',
    moveUp: 'Move up',
    moveDown: 'Move down',
    duplicate: 'Duplicate',
    remove: 'Remove',
    named: (action: string, name: string) => `${action}: ${name}`,
    more: (name: string) => `More actions for ${name}`,
    moved: (name: string, position: number, total: number) => `${name} moved to ${position} of ${total}.`,
    removed: (name: string) => `Removed “${name}”`,
    atMost: (max: number) => `You can have up to ${max}.`,
    atLeast: (min: number) => (min === 1 ? 'At least one is needed.' : `At least ${min} are needed.`),
    needsAttention: 'Needs attention',
  },
} as const

/** What the interface can offer to do about a problem. */
export type ProblemAction = 'sign-in' | 'retry' | 'review' | 'reload'

export interface Problem {
  readonly title: string
  /** What it means and what to do next, including that nothing was lost. */
  readonly message: string
  readonly action: ProblemAction | null
  readonly actionLabel: string | null
}

const problem = (
  title: string,
  message: string,
  action: ProblemAction | null = null,
  actionLabel: string | null = null,
): Problem => ({ title, message, action, actionLabel })

const SIGNED_OUT = problem(
  'You have been signed out',
  'Your changes are still here. Sign in again to carry on.',
  'sign-in',
  'Sign in',
)

const OFFLINE = problem(
  'No connection',
  'Your changes are still here. Check your internet connection, then try again.',
  'retry',
  'Try again',
)

const SERVER = problem(
  'Something went wrong',
  'Your changes are still here. Try again in a moment. If it keeps happening, tell your developer.',
  'retry',
  'Try again',
)

const NOT_ALLOWED = problem(
  'You do not have permission',
  'Your account cannot change this site. Ask your developer for access.',
)

const BY_CODE: Readonly<Record<string, Problem>> = {
  NOT_AUTHENTICATED: SIGNED_OUT,
  NOT_AUTHORISED: NOT_ALLOWED,
  STALE_BASE: problem(
    'Someone else changed the same text',
    'Nothing has been overwritten. Compare the two versions and choose which one to keep.',
    'review',
    'Compare versions',
  ),
  UPLOAD_REJECTED: problem(
    'The image could not be uploaded',
    'Choose a JPG, PNG, WebP, AVIF or GIF with a smaller file size, then try again.',
    'review',
    'Review changes',
  ),
  FIELD_LOCKED: problem(
    'One of your changes is locked',
    'Your developer has locked this text. Undo that change, then publish the rest.',
    'review',
    'Review changes',
  ),
  INVALID_VALUE: problem(
    'One of your changes needs attention',
    'Something is missing or not in the right form. Check your changes, then try again.',
    'review',
    'Review changes',
  ),
  DUPLICATE_SLUG: problem(
    'That web address is already in use',
    'Choose a different web address, then try again.',
    'review',
    'Review changes',
  ),
  INVALID_SLUG: problem(
    'That web address will not work',
    'Use only lowercase letters, numbers and dashes.',
    'review',
    'Review changes',
  ),
  UNKNOWN_ITEM: problem(
    'This no longer exists',
    'Someone may have deleted it or changed its web address. Undo your change to it, then try again.',
    'review',
    'Review changes',
  ),
  EMPTY: problem('Nothing to publish', 'You have no changes at the moment.'),
}

function readField(error: unknown, key: 'code' | 'status'): unknown {
  return typeof error === 'object' && error !== null ? (error as Record<string, unknown>)[key] : undefined
}

/**
 * Turns anything a request can fail with into something a client can act on.
 * Accepts an `ApiError`, a `{ ok: false, code }` publish result, or whatever
 * `fetch` threw; the server's own message is for logs, not for clients.
 */
export function describeProblem(error: unknown): Problem {
  const code = readField(error, 'code')
  if (typeof code === 'string' && Object.hasOwn(BY_CODE, code)) return BY_CODE[code]!

  const status = readField(error, 'status')
  if (status === 401) return SIGNED_OUT
  if (status === 403) return NOT_ALLOWED
  if (status === 409) return BY_CODE['STALE_BASE']!
  if (status === 413) return BY_CODE['UPLOAD_REJECTED']!

  // `fetch` reports every network failure as a bare TypeError.
  if (error instanceof TypeError || globalThis.navigator?.onLine === false) return OFFLINE

  return SERVER
}
