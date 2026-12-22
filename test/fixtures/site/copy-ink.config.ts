import { defineConfig } from 'copy-ink/config'

export default defineConfig({
  contentDir: 'content',
  defaultLocale: 'en',
  locales: ['en', 'de'],
  backend: { type: 'local' },

  pages: {
    '': {
      fields: {
        links: {
          type: 'list',
          itemLabel: 'Link',
          of: { fields: { label: { type: 'text', required: true }, icon: { type: 'image' } } },
        },
      },
    },
  },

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
