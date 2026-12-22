# Playground

The website of a small pottery, for finding out what editing with copy-ink feels like. The
business, the people and the places are invented.

From the root of the repository:

```bash
npm run playground
```

The first start takes a minute. Then the site is at <http://localhost:4400> and the way in is
<http://localhost:4400/admin>. There is no password.

Everything you publish is written to files on your own computer, and git ignores them. Nothing
can break for good:

```bash
npm run playground:reset
```

puts every text and picture back. You can run it while the site is running; reload the page after.

## Try this

1. **Visit first.** Look at the home page, *Work* and *Journal* the way a customer would, on your
   phone width too. No editor yet, and nothing hinting at one.
2. **Go to `/admin` and sign in.** Then open the home page and change the big title. Publish.
3. **Change a list.** On *Courses*, mark a course as fully booked, add a new date and move it up.
4. **Swap a picture.** On *About*, replace the photo of the workbench with one of your own.
5. **Write something longer.** Open an article, add a heading, a list and a link.
6. **Start a new article.** Leave it as a draft, look at it, then make it public. Does it land at
   the top of the journal?
7. **Find something old.** There are 61 articles. Try to find the one about the ferry and fix its
   summary, without scrolling through all of them.
8. **Rearrange the work.** Put *Salt jars* first. *Tiles for a kitchen window* is a draft waiting to
   be finished.
9. **Switch to German.** Some texts are still in English: the timeline on *About*, the vouchers, most
   of the journal. Can you tell which ones are missing? Translate one.
10. **Try to break it.** Empty a title that is required, write a menu entry that is far too long,
    change the legal line at the very bottom. The site should stop you kindly.

While you do, note every moment you hesitated. Those are the interesting ones.

## For developers

| | |
| :--- | :--- |
| `copy-ink.config.ts` | Pages, collections and their labels, descriptions and limits |
| `app/[lang]` | The pages; `proxy.ts` serves English without a prefix |
| `seed/` | The starting content, committed |
| `content/`, `public/content/` | The working copies, ignored |
| `scripts/seed-articles.mjs` | Writes the journal into `seed/` |
| `scripts/render-images.mjs` | Renders the pictures into `seed/`; only needed after changing a scene |

Next, React and TypeScript come from the root `node_modules`. In this folder, `npm run build`,
`npm run check` and `npm run doctor` do what they say, once the package has been built.
