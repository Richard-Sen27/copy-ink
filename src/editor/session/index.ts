/**
 * One editing session, shared by the on-page editor and the studio: what is
 * pending, what is published, and the way from one to the other.
 */
export {
  EditorSessionProvider,
  useEditorSession,
  useStudioIndex,
  type EditorSessionProviderProps,
  type IndexState,
} from './context.js'
export { languageName, pageName, type ChangeDescription } from './describe.js'
export { displayValue } from './diff.js'
export { ItemEditor, type ItemEditorProps } from './ItemEditor.js'
export { ReviewDialog, type ReviewDialogProps } from './ReviewDialog.js'
export {
  createEditorSession,
  type EditorSession,
  type EditorSessionOptions,
  type FieldInfo,
  type ItemState,
  type NewItem,
  type PublishOutcome,
  type SessionItem,
  type SessionState,
  type Undo,
  type ValueEdit,
} from './session.js'
