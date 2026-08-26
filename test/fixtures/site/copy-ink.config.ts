import { defineConfig } from 'copy-ink/config'

export default defineConfig({
  contentDir: 'content',
  defaultLocale: 'en',
  locales: ['en'],
  backend: { type: 'local' },

  collections: {
    notes: {
      label: 'Notes',
      path: '_collections/notes',
      slugFrom: 'title',
      fields: {
        title: { type: 'text', required: true },
        body: { type: 'richtext' },
      },
    },
  },
})
