import type { UploadedImage } from '../../editor/upload.js'
import type { FieldSchema } from '../../config/index.js'
import type { FieldValue } from '../../core/fields.js'

export type { UploadedImage } from '../../editor/upload.js'

/** What inputs need to know about the site; the same for a whole form. */
export interface FieldContext {
  /** Hosts an image may be linked from. The option is hidden when empty. */
  readonly allowedHosts: readonly string[]
  readonly maxUploadBytes: number
  /**
   * Where to load an image from to show it: the pending upload's `dataUrl` for
   * one not published yet, otherwise its address on the site. Null when unknown.
   */
  readonly imageUrl: (src: string) => string | null
  /**
   * Receives the bytes of a new image, right before `onChange` receives a node
   * whose `src` is the upload's `filename`. The name is unique to the content,
   * so it never overwrites an image that something else still uses.
   */
  readonly onUpload: (upload: UploadedImage) => void
}

export interface FieldInputProps {
  /** Unique within the form; hint and error ids derive from it. */
  id: string
  schema: FieldSchema
  /** Undefined and null both mean empty. */
  value: FieldValue | undefined
  onChange: (value: FieldValue) => void
  label: string
  context: FieldContext
  /** From `validateValue`. For a list, also makes each entry show its own. */
  error?: string | null
  /** Keeps the label for screen readers only, where context already names the field. */
  hideLabel?: boolean
  /** Published value, so an image can show what it replaces. */
  original?: FieldValue
  disabled?: boolean
  /** Disabled, with the reason: the developer said so. */
  locked?: boolean
  autoFocus?: boolean
  /**
   * Where a rich text puts the cursor on `autoFocus`: behind this many letters,
   * blanks not counted, as those differ between Markdown and what is rendered.
   */
  cursorAt?: number
  /** Enter in a one-line field, or Ctrl/Cmd+Enter in any text field. */
  onSubmit?: () => void
}

/** What each type's component receives, with its schema already narrowed. */
export type InputProps<S extends FieldSchema> = Omit<FieldInputProps, 'schema'> & { schema: S }
