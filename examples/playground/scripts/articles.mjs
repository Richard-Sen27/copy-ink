import { random } from './art/render.mjs'

/**
 * Five years of a workshop journal: date | title | topics | excerpt | flags.
 * Flags: `!` draft, `-` no picture, `*` featured.
 */
const ENTRIES = `
2026-12-14 | What we learned from firing slower | firing | Four extra hours on the way down changed the surface of every pot in the kiln. | *
2026-12-02 | The winter opening hours | workshop | Shorter days, a warmer stove. Here is when you will find someone at the wheel until March. | -
2026-11-19 | A glaze made from the ditch behind the workshop | glaze,coast | Marsh clay melts earlier than ours does. Mixed half and half with ash, it turns the colour of wet slate. |
2026-11-05 | Twelve plates that have to be the same | making | Nobody throws twelve identical plates. You throw sixteen, and choose. |
2026-10-22 | Why the bowls are heavier this year | making,clay | We left three millimetres more in the foot, and we would like to explain ourselves. |
2026-10-08 | Course dates for spring are up | courses | Two beginners' weekends, one week for people who already know what they are doing wrong. | -
2026-09-24 | The storm took the drying rack | workshop,coast | It was not a large storm. It was an open window. |
2026-09-10 | How to wash a cup you like | care | Mostly the way you would wash any other cup, with two exceptions. |
2026-08-27 | Notes on a very ordinary mug | making | It holds 280 millilitres, it stacks, and it took nineteen tries. |
2026-08-13 | A month of low tides | coast | In August the flats are walkable by six in the morning, and that is when the best clay is found. |
2026-07-30 | Closed for two weeks, except for the kiln | workshop | We are away. The kiln has a job to finish, and Tilo has volunteered to sit with it. | -
2026-07-16 | What sixteen beginners made in one weekend | courses | Forty-one bowls, nine mugs, one very good accident. |
2026-07-02 | The blue that only works on Thursdays | glaze,firing | It is not magic. It is the damp in the workshop after the Wednesday course. |
2026-06-18 | Mending the wheel instead of replacing it | workshop | The bearing is from 1974. The rest of the wheel is older than that. |
2026-06-04 | Salt, and what it does to a surface | firing,glaze | A handful of salt at 1,240 degrees, and the kiln decides the rest. |
2026-05-21 | A table for thirty at the Sand Bar | making | Ninety plates, thirty bowls, and the week we ran out of shelves. |
2026-05-07 | Reclaiming three hundred kilos of clay | clay,workshop | Every failed pot goes back into a bucket. This is what happens when the buckets are full. |
2026-04-23 | Notes on everything that has to go right, and in which order, between the lump of clay that arrives on a pallet on Monday morning and the bowl you take home from the shop six weeks later | making,clay | A long title for a long process. We counted twenty-three steps, and you can skip none of them. |
2026-04-09 | Easter at the workshop | workshop | Open doors on Saturday, coffee from ten, and seconds at half price. | -
2026-03-26 | The first warm firing of the year | firing | You notice it in the hands. The bricks give back what the winter took. |
2026-03-12 | Handles are the hard part | making | A mug is a cylinder with an argument attached to it. |
2026-02-26 | Drying takes as long as it takes | making,clay | We tried to hurry eleven jugs. We now have eleven examples. |
2026-02-12 | On not signing every pot | workshop | There is a mark under the foot. That is enough. |
2026-01-29 | Repairs: what we can and cannot fix | care | Chips, yes. Hairline cracks, sometimes. Hearts, only with cake. |
2026-01-15 | A slow start, on purpose | workshop | January is for test tiles. We made two hundred and twelve. |
2025-12-11 | The last kiln before the holidays | firing | It came out on a Tuesday evening, and we stood around it like children. |
2025-11-27 | Three glazes we are retiring | glaze | Goodbye to a green nobody ordered, a white everybody did, and one that dripped. |
2025-11-13 | Clay from the dyke works | clay,coast | They were moving eight thousand tonnes of it. We asked for two buckets. |
2025-10-30 | What the kiln log says | firing | Twenty-one years of handwriting, and one coffee ring per winter. |
2025-10-16 | Teaching children to throw | courses | Shorter stools, softer clay, and no use of the word careful. |
2025-10-02 | The shape of a jug that pours | making | A jug that drips is a vase. We spent September finding out why. |
2025-09-18 | A new floor for the glaze room | workshop | Eleven square metres, four people, and one opinion about grout. | -
2025-09-04 | Oatmeal, explained | glaze | Our most ordered glaze is the one with the fewest ingredients. |
2025-08-21 | Walking the flats with the glaze book | coast,glaze | Ten samples of mud, labelled in pencil, and one lost boot. |
2025-07-24 | Summer guests at the wheel | courses,workshop | Two potters, three weeks, and a shelf that is not in our style at all. |
2025-07-10 | Can it go in the oven? | care | Yes, if you both start cold. |
2025-06-26 | Measuring shrinkage with a ruler and some patience | clay | Twelve per cent, give or take a rainy week. |
2025-06-12 | The day the power went out at 900 degrees | firing | Nothing exploded. Nothing was usable either. |
2025-05-29 | How the ferry got its mugs | making | They wanted something that would not slide. We gave it a wider foot and tested it on a door. |
2025-05-15 | Ash from the pear tree | glaze | One tree, two buckets of ash, enough for forty bowls and a story. |
2025-04-24 | Small tools, long names | making | The rib, the wire, the needle, and the thing we only call the thing. |
2025-04-03 | Packing a kiln like a suitcase | firing | Everything that touches will stay together for ever. |
2025-03-20 | Bookings, and why we keep courses small | courses | Eight wheels, two teachers, and a tea break nobody skips. | -
2025-02-20 | The white that is never white | glaze | Put it next to paper and you will see what we mean. |
2025-01-23 | Two hundred test tiles later | glaze,workshop | Nine were interesting. Three were worth repeating. One is now on your table. |
2024-12-05 | Gifts that survive the post | care,workshop | How we pack, what we have broken, and the drop test from the first floor. |
2024-10-17 | A chapel asks for a font | making | Sixty centimetres across, forty kilos wet, and only one chance to lift it. |
2024-08-29 | The colour of the flats in August | coast,glaze | We tried to name it and gave up at seven. |
2024-06-20 | Moving the kiln four metres to the left | workshop,firing | It took six people, two days and every plank in the harbour. |
2024-04-11 | Stoneware or porcelain? | clay | A question about taste that is really a question about temperature. |
2024-02-08 | What a potter does with a rainy month | workshop | Wedges clay, mostly. Listens to the radio. Sweeps. | -
2023-11-16 | The jars with the salt line | glaze,making | We dipped them by eye and were wrong in the best way. |
2023-09-07 | Learning to throw off the hump | making | One lump of clay, eleven cups, no getting up. |
2023-06-15 | Reading the cones | firing | Three little pyramids that know more than the thermometer. |
2023-03-02 | A shelf for the seconds | workshop | Good pots with a small biography. |
2022-10-13 | Wood from the old jetty | firing,coast | Larch, sixty years in salt water. It burns green. |
2022-05-19 | Why the foot of a pot matters | making | Turn one over. It is the only part that cannot pretend. |
2021-11-04 | We have moved into the net loft | workshop | It smells of tar, the light is from the north, and it is ours. |
2026-12-18 | Raku in the snow | firing | Notes for January. Photographs still to come. | !-
2026-12-20 | Price list 2027 | workshop | Draft. Imke still has to check the figures for large bowls. | !-
2026-11-26 | Interview with the harbour master about tides, clay and patience | coast | Waiting for his corrections. | !
`

const DE = {
  'What we learned from firing slower': ['Was wir beim langsameren Brennen gelernt haben', 'Vier Stunden mehr beim Abkühlen haben die Oberfläche jedes Stücks im Ofen verändert.'],
  'The winter opening hours': ['Öffnungszeiten im Winter', 'Kürzere Tage, wärmerer Ofen. Bis März ist zu diesen Zeiten jemand an der Scheibe.'],
  'A glaze made from the ditch behind the workshop': ['Eine Glasur aus dem Graben hinter der Werkstatt', 'Marschenton schmilzt früher als unserer. Halb und halb mit Asche gemischt, wird er schieferfarben.'],
  'Twelve plates that have to be the same': ['Zwölf Teller, die gleich sein müssen', 'Niemand dreht zwölf gleiche Teller. Man dreht sechzehn und sucht aus.'],
  'Why the bowls are heavier this year': ['Warum die Schalen dieses Jahr schwerer sind', 'Wir haben drei Millimeter mehr im Fuß gelassen und möchten uns erklären.'],
  'The storm took the drying rack': ['Der Sturm hat das Trockenregal geholt', 'Es war kein großer Sturm. Es war ein offenes Fenster.'],
  'How to wash a cup you like': ['Wie man eine Lieblingstasse spült', 'Meistens so wie jede andere Tasse, mit zwei Ausnahmen.'],
  'A month of low tides': ['Ein Monat Niedrigwasser', 'Im August ist das Watt morgens um sechs begehbar, und dann findet man den besten Ton.'],
  'Can it go in the oven?': ['Darf das in den Ofen?', 'Ja, wenn beide kalt anfangen.'],
  'The shape of a jug that pours': ['Die Form eines Krugs, der gießt', 'Ein Krug, der tropft, ist eine Vase. Den September lang haben wir gesucht, woran es liegt.'],
}

const slowEn = `We fired the big kiln on the second of December and opened it four days later instead of two. Nothing else was different: the same clay, the same glazes, the same shelf plan taped to the door.

The pots are different.

## What changed

Most of the work in a firing happens on the way up, so that is where we have always paid attention. On the way down we used to close the damper, go home and hope. This time Tilo held the kiln at 1,060 degrees for two hours, and let it fall slowly to 900.

| Stage | Before | Now |
| :--- | ---: | ---: |
| Up to 1,250 °C | 11 h | 11 h |
| Hold at the top | 20 min | 20 min |
| 1,060 to 900 °C | 1 h | 5 h |
| Door open | after 2 days | after 4 days |

In those extra hours small crystals grow in the glaze. You cannot see one of them, but you can see all of them: the surface stops shining and starts to *glow*, a little like a stone that has just dried.

> Slower is not better. It is only slower. But this time it was also better.

## What we will do with it

- The oatmeal bowls stay as they are. They were never shiny.
- The slate blue changes for good, starting with the January kiln.
- The mugs need another test, because the inside should be easy to wash.

If you have ordered something in slate blue and would rather have the old, glossier version, [write to us](/contact) before the tenth of January. We have kept a shelf of it.`

const slowDe = `Wir haben den großen Ofen am zweiten Dezember gebrannt und ihn erst nach vier statt nach zwei Tagen geöffnet. Sonst war nichts anders: derselbe Ton, dieselben Glasuren, derselbe Plan an der Tür.

Die Stücke sind anders.

## Was sich geändert hat

Die meiste Arbeit passiert auf dem Weg nach oben, also haben wir immer dort aufgepasst. Diesmal hat Tilo den Ofen zwei Stunden bei 1.060 Grad gehalten und dann langsam auf 900 fallen lassen.

| Phase | Früher | Jetzt |
| :--- | ---: | ---: |
| Bis 1.250 °C | 11 Std. | 11 Std. |
| Halten | 20 Min. | 20 Min. |
| 1.060 bis 900 °C | 1 Std. | 5 Std. |
| Tür auf | nach 2 Tagen | nach 4 Tagen |

In diesen Stunden wachsen in der Glasur kleine Kristalle. Einen davon sieht man nicht, alle zusammen schon: Die Oberfläche glänzt nicht mehr, sie *leuchtet*.

> Langsamer ist nicht besser. Es ist nur langsamer. Diesmal war es auch besser.

Wer etwas in Schieferblau bestellt hat und lieber die alte, glänzende Fassung möchte, [schreibt uns](/de/contact) bitte bis zum zehnten Januar.`

const BODIES = {
  'What we learned from firing slower': slowEn,
  'The winter opening hours': `From the first of December until the end of February we keep shorter days.

| Day | Shop | Workshop |
| :--- | :--- | :--- |
| Thursday | 12 to 17 | by appointment |
| Friday | 12 to 17 | open |
| Saturday | 10 to 15 | open |

On all other days somebody is usually here, just not always somebody with clean hands. Ring the bell twice.

Between the twenty-third of December and the sixth of January the shop is closed. Orders placed before the fifteenth will leave in time.`,
  'How to wash a cup you like': `Stoneware is fired at 1,250 degrees. Your dishwasher runs at 65. The cup will be fine.

## The two exceptions

1. **Pieces with bare clay on the outside.** The unglazed foot can take on colour from tea and red wine. It is harmless, and some people like it. If you do not, wash these by hand.
2. **Anything with a gold line.** We only made those for one winter. You know who you are.

## If it goes grey inside

Metal spoons leave fine lines on a matt glaze. They are on the surface, not in it. A little baking soda on a damp cloth takes them off in a minute.

> Use it every day. A cup in a cupboard gets no better.`,
  'Can it go in the oven?': `Yes. The short version is: *start cold*.

Put the dish in, then turn the oven on. What breaks a pot is not heat but the difference between two places on the same pot, and a cold dish on a hot shelf has plenty of that.

- Up to 220 °C is no problem for anything we sell.
- Do not put it under the grill, and never on a hob.
- Take it out onto wood or a cloth, not onto a wet stone worktop.

If you have forgotten and the oven is already hot, use the other dish. There is always another dish.`,
}

/** What the rest are made of: [heading, paragraph], by topic. */
const PARTS = {
  firing: [
    ['Up', 'The first six hundred degrees belong to the water. There is more of it in a dry pot than you would think, and if it leaves in a hurry it takes part of the pot along. So we go slowly, leave the spyholes open and do something else.'],
    ['The night shift', 'Somebody has to be there for the last three hours. We take turns, and whoever has the night shift may choose the music and the biscuits. The log only asks for the temperature, but most entries mention the biscuits.'],
    ['Cones', 'A thermometer tells you how hot the air is. A cone tells you what the heat has done, which is the thing you wanted to know. When the second one bows its head, the firing is over, whatever the display says.'],
    ['Opening', 'You can open the door at two hundred degrees if you must, and we no longer must. A pot that cools in a draught will tell you about it with a small, clear ring, usually after you have carried it to the shelf.'],
    ['What came out', 'Of sixty-four pieces, fifty-eight were what we had hoped for, four were better, and two have become plant pots. That is a good kiln. We wrote the shelf plan down, in case it had something to do with it.'],
  ],
  glaze: [
    ['The recipe', 'There are four things in it: feldspar, chalk, quartz and a clay that has more iron than it should. The fifth is water, and most of our mistakes were water. We now weigh a full cup of the bucket before every session.'],
    ['Thick and thin', 'Dipped for two seconds it is a pale skin and you see the marks of the hand. Dipped for five it runs, gathers above the foot and goes dark. Everything we like about it happens somewhere around three.'],
    ['On the tiles', 'We always test on tiles that stand upright, because a glaze that behaves on a flat tile may still leave the building on a tall one. The tiles hang by the window with their numbers on the back. Visitors tend to pick the ones that failed.'],
    ['The colour', 'In the morning it is grey. In the afternoon, when the sun gets round to the harbour side, there is green in it. We have stopped trying to photograph that and suggest you come by after three.'],
    ['Keeping it', 'A glaze settles in its bucket like silt in a harbour. Stir from the bottom, sieve it twice and be patient. If it has gone hard, that is what the long winter evenings are for.'],
  ],
  clay: [
    ['What it is', 'Ours comes from a pit two hours inland. It is a grey, slightly sandy stoneware clay that forgives a lot, which matters if you teach. Fired, it turns the brown of a wet beach.'],
    ['Wedging', 'You fold it over itself about fifty times until there is no air left and it has the same firmness all the way through. It looks like kneading bread. The difference is that bread wants the air.'],
    ['Going back', 'Until it has been in the kiln, clay can always go back. Dry pots are broken up, soaked for a week, spread on plaster and used again. We have pots on the shelf that have been three other pots before.'],
    ['Local mud', 'The marsh has clay too, a dark, fine one full of shell and salt. You cannot build with it, because it slumps long before ours is done. As a glaze, though, it is a gift.'],
  ],
  making: [
    ['At the wheel', 'Centring takes ten seconds when it works. After that you open the clay, pull the wall up three times, and stop. Most pots are ruined by the fourth pull, the one that was only meant to make it a little better.'],
    ['Again', 'The first five are for finding out. The next ten look alike, but not to the person who made them. Somewhere after twenty your hands know the size, and you may think about something else, which is when they get good.'],
    ['The next morning', 'Overnight the pot becomes firm enough to turn upside down. Now the foot is cut, and the weight goes where it should be. You can hear when the wall is thin enough: the sound of the tool goes up.'],
    ['In the hand', 'We carry prototypes around for a week. They get coffee, soup, paintbrushes. If somebody in the workshop starts hiding one so that nobody else uses it, that is the one we make.'],
    ['Measured', 'We work with a stick that has two notches, one for the height and one for the width. It is the oldest measuring tool in the workshop and the only one that has never needed a battery.'],
  ],
  coast: [
    ['Out there', 'At low tide you can walk for an hour and still have the sea in front of you. The ground is ribbed like the inside of a badly thrown bowl, and it changes twice a day. It is a good place to have no ideas.'],
    ['Samples', 'We take a spoonful, note the place and the date, and dry it on the window sill. Most of it turns into a brown that we already have. Every now and then one of them turns blue, and nobody can say why.'],
    ['Weather', 'The wind comes from the west and brings salt, which gets into the hinges, the bread and, we are convinced, the glaze. Pots drying by the west door need a day less and a cloth more.'],
    ['Going back in', 'You turn round when the water in the channels starts to move the wrong way. There is always more time than you think, and you should never act on that.'],
  ],
  workshop: [
    ['The room', 'It was built for drying nets, so it is long, high and draughty. The wheels stand along the north side, the kiln at the far end, and between them there is a table that seats eight and has never once been empty.'],
    ['Who does what', 'Imke throws the large pieces, Tilo looks after the kiln, Nuria mixes the glazes and Fenja runs the courses. Sweeping belongs to whoever says that somebody ought to sweep.'],
    ['Come by', 'The shop is the first door on the left, and the bell works if you mean it. You are welcome to watch. If somebody is centring a big lump, wait with the question until they breathe out.'],
    ['The seconds shelf', 'Pots with a small flaw stand by the door at half the price. A dent, a glaze run, a foot that is slightly too honest. They hold soup as well as the others do.'],
  ],
  courses: [
    ['A day here', 'We start at ten with coffee and a ball of clay each. By noon everybody has made something, and by one most of it has been squashed again, which is the point. In the afternoon you keep the ones you like.'],
    ['What to bring', 'Short fingernails, an apron if you have a favourite, and shoes that have seen things. We provide the rest, soup included. Rings go on the hook by the door, and nobody has ever forgotten one twice.'],
    ['Afterwards', 'Your pieces need two firings and about five weeks. We glaze them the way you asked and send a message when they are ready. Collecting them is a good reason for a day by the sea; posting them works as well.'],
    ['Small groups', 'There are eight wheels and we never put more than eight people in the room. Two of us teach. That means somebody is next to you by the time it starts to wobble.'],
  ],
  care: [
    ['Every day', 'Everything we make is meant to be used. It may go in the dishwasher, the microwave and the hands of children. If it breaks, it had a job, and we can talk about the next one.'],
    ['Marks', 'A matt surface picks up fine grey lines from cutlery. They sit on top of the glaze and come off with baking soda and a soft cloth. If you leave them, they become part of the cup, which is also fine.'],
    ['Chips', 'Small ones can be smoothed with fine sandpaper, wet, in circles. Bring us the larger ones. We fill them, we do not hide them, and the coffee is on us while you wait.'],
  ],
}

const QUOTES = [
  'If it wobbles, it is still deciding.',
  'You can hurry a potter. You cannot hurry a pot.',
  'The kiln has the last word, and it does not explain itself.',
  'Make it again, and this time leave it alone sooner.',
  'Good enough for soup is good enough.',
]

function slugOf(title) {
  const slug = title.toLowerCase().normalize('NFKD').replace(/['’\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return slug.length <= 64 ? slug : slug.slice(0, 64).replace(/-[^-]*$/, '')
}

function bodyFor(title, topics) {
  if (BODIES[title]) return BODIES[title]

  const rand = random(title)
  const shuffled = (list) => list.map((entry) => [rand(), entry]).sort((a, b) => a[0] - b[0]).map(([, entry]) => entry)
  const parts = topics.flatMap((topic) => shuffled(PARTS[topic]).slice(0, topics.length > 1 ? 2 : 3))
  const [first, ...rest] = shuffled(parts)
  const out = [first[1]]

  rest.forEach(([heading, text], index) => {
    out.push(`## ${heading}`, text)
    if (index === 0 && rand() < 0.4) out.push(`> ${QUOTES[Math.floor(rand() * QUOTES.length)]}`)
  })
  return out.join('\n\n')
}

const image = (alt) => ({ _type: 'image', src: 'cover.webp', alt, width: 1080, height: 810 })

export function articles() {
  return ENTRIES.trim().split('\n').map((line) => {
    const [date, title, topicList, excerpt, flags = ''] = line.split('|').map((part) => part.trim())
    const topics = topicList.split(',')
    const body = bodyFor(title, topics)
    const de = DE[title]

    return {
      slug: slugOf(title),
      en: {
        ...(flags.includes('!') ? { _draft: true } : {}),
        title, date, topics, excerpt,
        ...(flags.includes('-') ? {} : { cover: image(`Stoneware from the workshop, for “${title.length > 60 ? 'Everything that has to go right' : title}”`) }),
        readingTime: Math.max(1, Math.round(body.split(/\s+/).length / 90)),
        ...(flags.includes('*') ? { featured: true } : {}),
        body: `${body}\n`,
      },
      de: de && {
        title: de[0], excerpt: de[1],
        ...(title === 'What we learned from firing slower' ? { body: `${slowDe}\n` } : {}),
      },
    }
  })
}

export const covers = () => articles().filter(({ en }) => en.cover).map(({ slug }) => slug)
