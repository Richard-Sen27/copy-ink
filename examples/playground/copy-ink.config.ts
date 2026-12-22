import { defineConfig, type FieldSchema, type SelectOption } from 'copy-ink/config'

// Shared between pages, so an editor meets the same field everywhere.
const pageTitle = { type: 'text', label: 'Page title', required: true, maxLength: 60 } satisfies FieldSchema
const lede = {
  type: 'text',
  label: 'Introduction',
  description: 'The larger paragraph under the title. Two sentences are plenty.',
  multiline: true,
  maxLength: 260,
} satisfies FieldSchema

const link = {
  label: { type: 'text', label: 'Text', required: true, maxLength: 30 },
  href: { type: 'text', label: 'Address', required: true, description: 'A page of this site, such as /courses, or a full https:// address.' },
} satisfies Record<string, FieldSchema>

// `label` is what editors and the site show; `labels` says it in other languages.
const languages = [
  { value: 'de', label: 'German', labels: { de: 'Deutsch' } },
  { value: 'en', label: 'English', labels: { de: 'Englisch' } },
  { value: 'da', label: 'Danish', labels: { de: 'Dänisch' } },
  { value: 'es', label: 'Spanish', labels: { de: 'Spanisch' } },
] satisfies SelectOption[]

export default defineConfig({
  contentDir: 'content',
  defaultLocale: 'en',
  locales: ['en', 'de'],
  // Edits go to this folder's own content/, which git ignores.
  backend: { type: 'local' },

  pages: {
    _global: {
      label: 'Header and footer',
      fields: {
        companyName: { type: 'text', label: 'Name of the workshop', required: true, maxLength: 24 },
        'menu.links': {
          type: 'list', label: 'Main menu', itemLabel: 'Link', min: 1, max: 6, required: true,
          description: 'More than six do not fit on a small laptop.',
          of: { fields: link },
        },
        'notice.show': { type: 'boolean', label: 'Show the notice bar' },
        'notice.text': { type: 'text', label: 'Notice', description: 'A thin line above the menu, on every page.', maxLength: 110 },
        'footer.note': { type: 'text', label: 'Footer text', multiline: true, maxLength: 200 },
        'footer.columns': {
          type: 'list', label: 'Footer columns', itemLabel: 'Column', max: 3,
          of: {
            fields: {
              title: { type: 'text', label: 'Heading', required: true, maxLength: 24 },
              links: { type: 'list', label: 'Links', itemLabel: 'Link', max: 6, of: { fields: link } },
            },
          },
        },
      },
    },

    '': {
      label: 'Home',
      fields: {
        'hero.eyebrow': { type: 'text', label: 'Small line above the title', maxLength: 50 },
        'hero.title': { type: 'text', label: 'Title', required: true, maxLength: 60, description: 'The first thing anyone reads.' },
        'hero.text': { type: 'text', label: 'Introduction', multiline: true, maxLength: 240 },
        'hero.cta': { type: 'text', label: 'Button', maxLength: 28 },
        'hero.image': { type: 'image', label: 'Large picture', description: 'Portrait format, at least 1200 pixels wide.' },
        'intro.title': { type: 'text', label: 'Heading', maxLength: 90 },
        'intro.text': { type: 'richtext', label: 'Text' },
        'intro.image': { type: 'image', label: 'Wide picture' },
        facts: {
          type: 'list', label: 'Facts and figures', itemLabel: 'Fact', min: 2, max: 4,
          of: {
            fields: {
              value: { type: 'number', label: 'Number', required: true, min: 0 },
              unit: { type: 'text', label: 'Unit', maxLength: 8 },
              label: { type: 'text', label: 'What it counts', required: true, maxLength: 60 },
            },
          },
        },
        'process.steps': {
          type: 'list', label: 'Steps', itemLabel: 'Step', max: 6,
          of: {
            fields: {
              title: { type: 'text', label: 'Heading', required: true, maxLength: 30 },
              text: { type: 'text', label: 'Text', multiline: true, maxLength: 200 },
              image: { type: 'image', label: 'Picture' },
            },
          },
        },
        stockists: { type: 'list', label: 'Where to find our work', itemLabel: 'Place', of: { type: 'text' } },
      },
    },

    about: {
      label: 'About',
      fields: {
        title: pageTitle,
        lede,
        story: { type: 'richtext', label: 'Our story' },
        timeline: {
          type: 'list', label: 'Timeline', itemLabel: 'Year', description: 'Oldest first.',
          of: {
            fields: {
              year: { type: 'number', label: 'Year', required: true, min: 1900, max: 2100 },
              title: { type: 'text', label: 'What happened', required: true, maxLength: 60 },
              text: { type: 'text', label: 'More about it', multiline: true, maxLength: 220 },
            },
          },
        },
        principles: { type: 'list', label: 'What we stick to', itemLabel: 'Principle', max: 6, of: { type: 'text', multiline: true } },
      },
    },

    'about/team': {
      label: 'Team',
      fields: {
        title: pageTitle,
        lede,
        'hiring.open': { type: 'boolean', label: 'We are looking for someone', description: 'Shows the box below the team.' },
        'hiring.title': { type: 'text', label: 'Heading', maxLength: 60 },
        'hiring.text': { type: 'text', label: 'Text', multiline: true, maxLength: 320 },
      },
    },

    work: {
      label: 'Work',
      fields: {
        title: pageTitle,
        lede,
        'commission.title': { type: 'text', label: 'Heading', maxLength: 60 },
        'commission.text': { type: 'richtext', label: 'Text' },
        'commission.priceFrom': { type: 'number', label: 'Commissions start at (euros)', min: 0, step: 50 },
      },
    },

    courses: {
      label: 'Courses',
      fields: {
        title: pageTitle,
        lede,
        languages: {
          type: 'select', multiple: true, label: 'Languages we teach in',
          options: languages,
        },
        dates: {
          type: 'list', label: 'Course dates', itemLabel: 'Course', description: 'In the order they are shown.',
          of: {
            fields: {
              date: { type: 'date', label: 'First day', required: true },
              name: { type: 'text', label: 'Course', required: true, maxLength: 50 },
              level: {
                type: 'select', label: 'Level', required: true,
                options: [
                  { value: 'beginner', label: 'Beginners', labels: { de: 'Anfänger' } },
                  { value: 'intermediate', label: 'Some experience', labels: { de: 'Mit Erfahrung' } },
                  { value: 'all', label: 'Everyone', labels: { de: 'Alle' } },
                ],
              },
              days: { type: 'number', label: 'Days', min: 1, max: 14 },
              price: { type: 'number', label: 'Price (euros)', min: 0, step: 5 },
              full: { type: 'boolean', label: 'Fully booked' },
            },
          },
        },
        included: { type: 'list', label: 'Included', itemLabel: 'Item', of: { type: 'text' } },
        questions: {
          type: 'list', label: 'Questions and answers', itemLabel: 'Question',
          of: {
            fields: {
              question: { type: 'text', label: 'Question', required: true, maxLength: 100 },
              answer: { type: 'text', label: 'Answer', required: true, multiline: true, maxLength: 400 },
            },
          },
        },
      },
    },

    'courses/vouchers': {
      label: 'Gift vouchers',
      fields: {
        title: pageTitle,
        lede,
        amounts: { type: 'list', label: 'Amounts (euros)', itemLabel: 'Amount', max: 6, of: { type: 'number', min: 10, step: 5 } },
        terms: { type: 'richtext', label: 'How it works' },
      },
    },

    journal: { label: 'Journal', fields: { title: pageTitle, lede } },

    contact: {
      label: 'Contact',
      fields: {
        title: pageTitle,
        lede,
        address: { type: 'text', label: 'Postal address', multiline: true, required: true },
        phone: { type: 'text', label: 'Telephone' },
        email: { type: 'text', label: 'Email address', required: true },
        hours: {
          type: 'list', label: 'Opening hours', itemLabel: 'Line', max: 7,
          of: {
            fields: {
              days: { type: 'text', label: 'Days', required: true, maxLength: 30 },
              time: { type: 'text', label: 'Time', required: true, maxLength: 40 },
            },
          },
        },
        'closed.from': { type: 'date', label: 'Closed from' },
        'closed.until': { type: 'date', label: 'Closed until', description: 'Leave both empty when no holiday is planned.' },
        directions: { type: 'richtext', label: 'How to find us' },
      },
    },
  },

  collections: {
    articles: {
      label: 'Journal',
      path: '_collections/articles',
      slugFrom: 'title',
      orderBy: { field: 'date', direction: 'desc' },
      fields: {
        title: { type: 'text', label: 'Title', required: true, maxLength: 200 },
        date: { type: 'date', label: 'Date', required: true },
        topics: {
          type: 'select', label: 'Topics', multiple: true, required: true,
          options: [
            { value: 'firing', label: 'Firing', labels: { de: 'Brennen' } },
            { value: 'glaze', label: 'Glazes', labels: { de: 'Glasuren' } },
            { value: 'clay', label: 'Clay', labels: { de: 'Ton' } },
            { value: 'making', label: 'Making', labels: { de: 'Machen' } },
            { value: 'coast', label: 'The coast', labels: { de: 'Küste' } },
            { value: 'workshop', label: 'Workshop life', labels: { de: 'Werkstatt' } },
            { value: 'courses', label: 'Courses', labels: { de: 'Kurse' } },
            { value: 'care', label: 'Care', labels: { de: 'Pflege' } },
          ],
        },
        excerpt: { type: 'text', label: 'Summary', description: 'Shown in the overview and by search engines.', multiline: true, maxLength: 180 },
        cover: { type: 'image', label: 'Picture' },
        readingTime: { type: 'number', label: 'Reading time (minutes)', min: 1, max: 60 },
        featured: { type: 'boolean', label: 'Show large at the top', description: 'If several are ticked, the newest one wins.' },
        body: { type: 'richtext', label: 'Article' },
      },
    },

    projects: {
      label: 'Work',
      path: '_collections/projects',
      slugFrom: 'title',
      // No orderBy: the order is the one an editor drags them into.
      fields: {
        title: { type: 'text', label: 'Title', required: true, maxLength: 60 },
        summary: { type: 'text', label: 'Summary', multiline: true, maxLength: 160 },
        kind: {
          type: 'select', label: 'Kind', required: true,
          options: [
            { value: 'tableware', label: 'Tableware', labels: { de: 'Geschirr' } },
            { value: 'lighting', label: 'Lighting', labels: { de: 'Licht' } },
            { value: 'vessels', label: 'Vessels', labels: { de: 'Gefäße' } },
            { value: 'one-off', label: 'One-off', labels: { de: 'Einzelstück' } },
          ],
        },
        techniques: {
          type: 'select', label: 'Techniques', multiple: true,
          options: [
            { value: 'thrown', label: 'Wheel-thrown', labels: { de: 'Gedreht' } },
            { value: 'built', label: 'Hand-built', labels: { de: 'Aufgebaut' } },
            { value: 'cast', label: 'Slip-cast', labels: { de: 'Gegossen' } },
            { value: 'salt', label: 'Salt-fired', labels: { de: 'Salzbrand' } },
          ],
        },
        year: { type: 'number', label: 'Year', min: 2005, max: 2100 },
        pieces: { type: 'number', label: 'Number of pieces', min: 1 },
        client: { type: 'text', label: 'Made for' },
        cover: { type: 'image', label: 'Main picture' },
        gallery: { type: 'list', label: 'More pictures', itemLabel: 'Picture', max: 8, of: { type: 'image' } },
        body: { type: 'richtext', label: 'Description' },
      },
    },

    team: {
      label: 'Team',
      path: '_collections/team',
      slugFrom: 'name',
      fields: {
        name: { type: 'text', label: 'Name', required: true },
        role: { type: 'text', label: 'Role', required: true, maxLength: 60 },
        photo: { type: 'image', label: 'Portrait' },
        since: { type: 'date', label: 'Here since' },
        bio: { type: 'text', label: 'In a few sentences', multiline: true, maxLength: 320 },
        languages: {
          type: 'select', label: 'Speaks', multiple: true,
          options: languages,
        },
      },
    },
  },
})
