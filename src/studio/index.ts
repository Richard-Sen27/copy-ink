/**
 * The content studio. Reached only through `components/studio-loader.tsx`,
 * which imports it lazily on the admin page of a signed-in editor.
 */
export { mountStudio, STUDIO_ID, type StudioOptions } from './mount.js'
