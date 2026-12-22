import { random, SHAPES } from './render.mjs'

export const GLAZES = {
  oat: { colour: '#e4dccb', shade: '#c4b498', dip: 0.2, speckle: 0.75, gloss: 0.3 },
  chalk: { colour: '#efebe2', shade: '#d3cabb', dip: 0.26, speckle: 0.4, gloss: 0.35 },
  kelp: { colour: '#71836f', shade: '#3a4f45', dip: 0.14, gloss: 0.6 },
  tide: { colour: '#7f939c', shade: '#465b67', dip: 0.16, gloss: 0.55, speckle: 0.5 },
  ink: { colour: '#46545f', shade: '#222c36', dip: 0.1, gloss: 0.7, speckle: 0.15 },
  rust: { colour: '#a9694c', shade: '#6b3f30', dip: 0.12, gloss: 0.4 },
  bare: { colour: '#b78f6c', shade: '#96704f', dip: -1, gloss: 0.03, speckle: 0.9 },
  basalt: { colour: '#3a3836', shade: '#252423', dip: -1, gloss: 0.12, speckle: 0.1, clay: '#4b4542' },
}

const SETS = [
  { backdrop: '#d6ccbc', floor: '#cdbfa9' },
  { backdrop: '#bcc4c1', floor: '#c9c6bb' },
  { backdrop: '#c9ab93', floor: '#c4a58b' },
  { backdrop: '#a9b3a7', floor: '#b9b7a6' },
  { backdrop: '#d9d4ca', floor: '#b8a48a' },
  { backdrop: '#7d8a8e', floor: '#a59d90' },
]

const pot = (shape, x, z, glaze, more = {}) => ({ shape, x, z, glaze: { ...GLAZES[glaze], ...more.glaze }, ...more.pot })

/** A tabletop nobody arranged by hand. The name decides everything about it. */
export function stillLife(name) {
  const rand = random(name)
  const pick = (list) => list[Math.floor(rand() * list.length)]
  const count = pick([1, 2, 3, 3, 4, 5])
  const tall = ['bottle', 'moon', 'vase', 'cylinder', 'jug', 'jar']
  const low = ['bowl', 'cup', 'mug', 'plate', 'cup', 'wideBowl']
  const colours = Object.keys(GLAZES).sort(() => rand() - 0.5).slice(0, 3)
  const pots = []
  let x = 0

  for (let i = 0; i < count; i += 1) {
    const shape = i === 0 || rand() < 0.45 ? pick(tall) : pick(low)
    const scale = (0.85 + rand() * 0.3) * (count === 1 ? 1.15 : 1)
    const reach = Math.max(...SHAPES[shape].map(([r]) => r)) * scale + (shape === 'mug' || shape === 'jug' ? 0.14 : 0)
    x += reach
    pots.push(
      pot(shape, x, tall.includes(shape) ? -0.35 - rand() * 0.3 : 0.05 + rand() * 0.35, pick(colours), {
        pot: { scale, turn: -0.7 + rand() * 1.2, ...(rand() < 0.3 && ['moon', 'vase', 'bottle'].includes(shape) ? { stems: pick([1, 2, 4]) } : {}) },
      }),
    )
    x += reach * (0.78 + rand() * 0.45)
  }

  const shift = (pots[0].x + pots.at(-1).x) / 2 + (rand() - 0.5) * 0.4
  for (const entry of pots) entry.x -= shift
  const wide = Math.max(1.5, x - 0.2)

  return {
    name,
    ...pick(SETS),
    pots,
    ...(rand() < 0.65 ? { window: [-3 + rand() * 0.8, 3.1 + rand() * 0.7, 1.2 + rand() * 0.7, 1.3], shade: 0.34 } : { key: 1.7 }),
    eye: [(rand() - 0.5) * 0.9, 1.15 + rand() * 1.2, 5],
    target: [0, 0.62, 0],
    zoom: Math.min(3.1, 6.6 / wide),
  }
}

/** Rows of pots drying on boards. */
function shelves(name, sets, colours, extra = {}) {
  const rand = random(name)
  const pots = []
  const boards = []

  sets.forEach((shapes, row) => {
    const y = row * 1.18
    boards.push({ at: [0, y - 0.05, -0.7], size: [9, 0.08, 1], colour: '#b08e68' })
    let x = -2.6 + rand() * 0.2
    while (x < 2.8) {
      const shape = shapes[Math.floor(rand() * shapes.length)]
      const scale = 0.62 + rand() * 0.1
      const reach = Math.max(...SHAPES[shape].map(([r]) => r)) * scale
      x += reach + 0.05
      pots.push({ ...pot(shape, x, -0.7 + (rand() - 0.5) * 0.12, colours[Math.floor(rand() * colours.length)]), y, scale, turn: rand() * 2 - 1 })
      x += reach + 0.05 + rand() * 0.06
    }
  })

  return {
    name, pots, boards, wall: -1.35, bend: 0.02, backdrop: '#cfc7b8', floor: '#cfc7b8',
    eye: [-0.5, 1.7, 5.2], target: [0, 1.35, -0.7], zoom: 2.7, light: [-0.8, 0.5, 0.75], shade: 0.5,
    window: [-3.4, 3.4, 1.9, 1.5], ...extra,
  }
}

const people = {
  'imke-harrsen': { ground: '#c9d1cb', skin: '#e8bd9b', hair: '#b9b2a6', top: '#3c5a55', apron: '#d9cbb3', style: 'bun', glasses: true },
  'tilo-brandt': { ground: '#d8c3ab', skin: '#d9a47e', hair: '#5b4030', top: '#e2ddd1', apron: '#4c5a66', style: 'short', beard: true },
  'nuria-velden': { ground: '#b9c3c8', skin: '#b67f5c', hair: '#2c2523', top: '#a9694c', apron: '#e0d6c3', style: 'long' },
  'fenja-lorenzen': { ground: '#dcd2bf', skin: '#f0c9ab', hair: '#a9592f', top: '#7f939c', apron: '#38454d', style: 'bob' },
}

/** A portrait in flat shapes: the four of them, drawn rather than pictured. */
export function portrait(name) {
  const p = people[name]
  const shade = 'rgba(40,20,10,.14)'
  const back = {
    bun: `<circle cx="400" cy="205" r="66"/><path d="M262 400c-16-150 50-196 138-196s154 46 138 196z"/>`,
    short: '',
    long: `<path d="M250 700c-22-160-22-330 10-420 24-60 80-86 140-86s116 26 140 86c32 90 32 260 10 420z"/>`,
    bob: `<path d="M252 520c-24-90-20-210 14-266 28-44 80-62 134-62s106 18 134 62c34 56 38 176 14 266z"/>`,
  }[p.style]
  const front = {
    bun: `<path d="M276 372c-6-110 52-150 124-150s130 40 124 150c-22-70-70-100-124-100s-102 30-124 100z"/>`,
    short: `<path d="M272 380c-22-120 30-184 130-184 104 0 152 62 126 184-14-50-28-84-60-98-60 22-120 8-150-6-24 20-36 56-46 104z"/>`,
    long: `<path d="M274 420c-14-140 36-200 126-200s140 60 126 200c-18-76-66-128-140-150-44 30-88 78-112 150z"/>`,
    bob: `<path d="M270 400c-14-126 40-184 130-184s144 58 130 184c-10-34-22-56-34-70-72 8-140-12-176-38-20 26-38 62-50 108z"/>`,
  }[p.style]

  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1000" viewBox="0 0 800 1000">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff" stop-opacity=".4"/><stop offset="1" stop-color="#2a1c10" stop-opacity=".22"/></linearGradient>
    <filter id="n"><feTurbulence baseFrequency=".85" numOctaves="2"/><feColorMatrix values="0 0 0 0 .2  0 0 0 0 .15  0 0 0 0 .1  .5 .5 0 0 -.36"/></filter>
    <clipPath id="f"><path d="M282 372c0-100 48-146 118-146s118 46 118 146c0 118-54 190-118 190s-118-72-118-190z"/></clipPath>
    <clipPath id="b"><path d="M96 1000c0-200 78-300 214-326h180c136 26 214 126 214 326z"/></clipPath>
  </defs>
  <rect width="800" height="1000" fill="${p.ground}"/><circle cx="560" cy="330" r="330" fill="#fff" opacity=".16"/><rect width="800" height="1000" fill="url(#g)"/>
  <g fill="${p.hair}">${back}<g opacity=".25" fill="#000">${back}</g></g>
  <path d="M340 500h120v170c0 50-120 50-120 0z" fill="${p.skin}"/><path d="M340 548c40 40 90 34 120-6v60c-40 30-90 20-120-14z" fill="${shade}"/>
  <path d="M96 1000c0-200 78-300 214-326 30 52 150 52 180 0 136 26 214 126 214 326z" fill="${p.top}"/>
  <g clip-path="url(#b)"><path d="M286 1000V810c70 34 158 34 228 0v190z" fill="${p.apron}"/><path d="M286 812c-6-60-4-100 8-142M514 812c6-60 4-100-8-142" stroke="${p.apron}" stroke-width="22" fill="none"/><path d="M520 640c150 60 220 200 220 400H560c20-160 10-280-40-400z" fill="${shade}"/><path d="M340 900h120v100H340z" fill="${shade}"/></g>
  <ellipse cx="280" cy="400" rx="20" ry="34" fill="${p.skin}"/><ellipse cx="520" cy="400" rx="20" ry="34" fill="${p.skin}"/>
  <path d="M282 372c0-100 48-146 118-146s118 46 118 146c0 118-54 190-118 190s-118-72-118-190z" fill="${p.skin}"/>
  <g clip-path="url(#f)"><path d="M440 200h120v400H400c60-60 80-240 40-400z" fill="${shade}"/>${p.beard ? `<path d="M270 410c20 40 60 56 88 54 26-14 58-14 84 0 28 2 68-14 88-54v180H270z" fill="${p.hair}"/><path d="M366 494q34 18 68 0" stroke="#e7b79a" stroke-width="9" stroke-linecap="round" fill="none"/>` : ''}</g>
  <g fill="none" stroke="#33251d" stroke-linecap="round"><path d="M328 384q18-14 36 0M436 384q18-14 36 0" stroke-width="7"/><path d="M322 350q22-14 44-4M434 346q22-10 44 4" stroke="${p.hair}" stroke-width="9"/><path d="M402 396q-14 40-6 52 8 6 18 2" stroke="#6b3d28" stroke-opacity=".5" stroke-width="6"/>${p.beard ? '' : '<path d="M364 492q36 26 72 0" stroke="#8c4a37" stroke-width="7"/>'}${p.glasses ? '<g stroke="#2b3236" stroke-width="6"><circle cx="346" cy="386" r="36"/><circle cx="454" cy="386" r="36"/><path d="M382 382q18-10 36 0"/></g>' : ''}</g>
  <g fill="${p.hair}">${front}</g>
  <rect width="800" height="1000" filter="url(#n)" opacity=".3"/>
</svg>`
}

const studio = { backdrop: '#cfc4b3', floor: '#c6b69f' }

const project = (name, set, pots, more) => ({
  file: `_collections/projects/${name}/cover.webp`, size: [1200, 1500],
  scene: { name, ...set, pots, eye: [0, 1.6, 5.2], target: [0, 0.62, 0], zoom: 2.9, window: [-2.7, 3.4, 1.6, 1.4], shade: 0.36, ...more },
})
const step = (name, scene) => ({ file: name, size: [900, 1100], scene: { name, ...studio, eye: [0, 1.4, 5], target: [0, 0.6, 0], zoom: 3.1, ...scene } })

/** Every picture on the pages, projects and people. Articles bring their own. */
export const PICTURES = [
  {
    file: 'hero.webp', size: [1500, 1800],
    scene: {
      name: 'hero', backdrop: '#c6c3b6', floor: '#c9b79d', window: [-2.75, 3.5, 1.75, 1.6], shade: 0.32, eye: [-0.2, 1.75, 5.3], target: [0.02, 0.88, 0], zoom: 2.55,
      pots: [
        pot('moon', -0.55, -0.5, 'chalk', { pot: { scale: 1.3, stems: 5 } }),
        pot('bottle', 0.58, -0.35, 'kelp', { pot: { scale: 1.12 } }),
        pot('jug', 0.98, 0.42, 'tide', { pot: { scale: 0.74, turn: -0.5 } }),
        pot('bowl', 0.05, 0.62, 'oat', { pot: { scale: 0.72 } }),
        pot('cup', -0.85, 0.5, 'rust', { pot: { scale: 0.8 } }),
      ],
    },
  },
  { file: 'studio.webp', size: [1800, 1100], scene: shelves('studio', [['jug', 'jar', 'moon'], ['bowl', 'mug', 'cup'], ['bottle', 'vase', 'cylinder']], ['chalk', 'oat', 'tide', 'kelp']) },
  step('process-clay.webp', { pots: [pot('cylinder', 0, 0, 'bare', { pot: { scale: 1.05 } })], balls: [{ at: [0.75, 0.2, 0.35], r: 0.2, colour: '#a58466' }, { at: [-0.7, 0.16, 0.45], r: 0.16, colour: '#a58466' }] }),
  step('process-dry.webp', shelves('process-dry', [['bowl', 'mug'], ['mug', 'cup'], ['jug', 'jar']], ['bare'], { zoom: 4.6, eye: [0.2, 1.7, 5.2], target: [0.2, 1.25, -0.7] })),
  step('process-glaze.webp', { backdrop: '#a9b3a7', floor: '#b9b7a6', pots: [pot('vase', -0.22, -0.2, 'bare', { glaze: { ...GLAZES.kelp, dip: 0.55, drip: 0.05, clay: '#b08c6b' } }), pot('bowl', 0.42, 0.5, 'kelp', { pot: { scale: 0.75 } })] }),
  step('process-fire.webp', { backdrop: '#5a4436', floor: '#6d5342', sun: '#ffb27a', sky: '#8c6f64', key: 2.6, pots: [pot('jug', -0.3, -0.2, 'rust', { pot: { turn: 2.6 } }), pot('cup', 0.5, 0.4, 'basalt'), pot('bottle', 0.52, -0.6, 'ink', { pot: { scale: 0.95 } })] }),

  { file: 'about/flats.webp', size: [2000, 1000], tide: { name: 'flats', high: '#7d9bb0', low: '#ecd2b4', sand: '#a08a6e', mud: '#4f4a42', sun: '#ffb070' } },
  { file: 'about/bench.webp', size: [1200, 1400], scene: { name: 'bench', ...studio, window: [-2.6, 3.5, 1.6, 1.4], pots: [pot('jar', -0.62, -0.3, 'bare'), pot('jug', 0.45, -0.25, 'bare', { pot: { turn: -0.4 } }), pot('cup', -0.12, 0.6, 'oat', { pot: { scale: 0.8 } })], boards: [{ at: [0, -0.04, 0], size: [3.4, 0.09, 2], colour: '#9b7853' }], eye: [0.3, 2.2, 5], target: [0, 0.5, 0], zoom: 2.8 } },
  { file: 'courses/table.webp', size: [1800, 1000], scene: { name: 'table', backdrop: '#bcc4c1', floor: '#c9c6bb', window: [-2.9, 3.6, 2.2, 1.4], pots: [pot('bowl', -1.9, 0.1, 'bare'), pot('mug', -0.95, -0.1, 'bare', { pot: { turn: -0.6 } }), pot('cylinder', -0.1, -0.5, 'bare', { pot: { scale: 0.8 } }), pot('bowl', 0.7, 0.2, 'bare', { pot: { scale: 0.85 } }), pot('jug', 1.7, -0.3, 'bare', { pot: { turn: -0.4, scale: 0.9 } })], eye: [0.4, 1.7, 5.4], target: [0, 0.5, 0], zoom: 2.4 } },
  { file: 'courses/vouchers/card.webp', size: [1400, 1000], scene: { name: 'card', backdrop: '#c9ab93', floor: '#c4a58b', window: [-2.6, 3.2, 1.6, 1.3], pots: [pot('cup', -0.35, 0, 'chalk', { pot: { scale: 1.2 } }), pot('cup', 0.45, 0.3, 'tide', { pot: { scale: 1.2 } })], boards: [{ at: [0, 0.03, 0.1], size: [2.6, 0.06, 1.5], colour: '#8c6a49' }], eye: [0, 1.5, 5], target: [0, 0.35, 0], zoom: 3.6 } },
  { file: 'contact/harbour.webp', size: [2000, 1000], tide: { name: 'harbour', seed: 6, high: '#5c7486', low: '#c9cfcb', sand: '#8f8877', mud: '#3f423f', sun: '#ffe2b8', sunX: 0.3, horizon: 0.38 } },

  project('sand-bar-tableware', { backdrop: '#d6ccbc', floor: '#cdbfa9' }, [pot('plate', 0, -0.3, 'oat', { pot: { scale: 1.15 } }), pot('bowl', -0.1, -0.3, 'chalk', { pot: { scale: 0.85, y: 0.1 } }), pot('cup', 0.75, 0.55, 'oat', { pot: { scale: 0.85 } })], { eye: [0, 2.3, 5], target: [0.05, 0.35, 0] }),
  project('lighthouse-lamp-bases', { backdrop: '#7d8a8e', floor: '#a59d90' }, [pot('bottle', -0.42, -0.3, 'chalk', { pot: { scale: 1.2 } }), pot('bottle', 0.48, 0.1, 'tide')]),
  project('ferry-mugs', { backdrop: '#bcc4c1', floor: '#c9c6bb' }, [pot('mug', -0.6, 0.35, 'ink', { pot: { turn: -2.7 } }), pot('mug', 0.05, -0.2, 'tide', { pot: { turn: -0.4 } }), pot('mug', 0.62, 0.4, 'chalk', { pot: { turn: -0.3 } }), pot('mug', 0.03, -0.2, 'oat', { pot: { y: 0.565, turn: -0.9 } })], { zoom: 3.2, target: [0, 0.55, 0] }),
  project('garden-vessels', { backdrop: '#a9b3a7', floor: '#b9b7a6' }, [pot('vase', -0.42, -0.4, 'bare', { pot: { scale: 1.25, stems: 5, stemColour: '#7c8257' } }), pot('moon', 0.55, 0.15, 'basalt', { pot: { scale: 0.8 } })], { target: [0, 0.95, 0], zoom: 2.4 }),
  project('chapel-font', { backdrop: '#d9d4ca', floor: '#b8a48a' }, [pot('wideBowl', 0, 0, 'tide', { pot: { scale: 1.15, y: 0.55 }, glaze: { dip: 0.3 } })], { boards: [{ at: [0, 0.26, 0], size: [0.9, 0.52, 0.9], colour: '#8d7a63' }], eye: [0.4, 2.0, 5] }),
  project('tasting-cups', { backdrop: '#c9ab93', floor: '#c4a58b' }, [pot('cup', -0.72, 0, 'ink'), pot('cup', -0.05, -0.35, 'rust'), pot('cup', 0.62, 0, 'kelp'), pot('cup', -0.35, 0.65, 'oat'), pot('cup', 0.35, 0.65, 'tide')], { eye: [0, 2.6, 4.8], target: [0, 0.25, 0.1], zoom: 3.1 }),
  project('salt-jars', { backdrop: '#d6ccbc', floor: '#b8a48a' }, [pot('jar', -0.48, -0.25, 'basalt', { pot: { scale: 1.1 } }), pot('jar', 0.45, 0.2, 'chalk', { pot: { scale: 0.75 } })]),

  { file: '_collections/projects/ferry-mugs/stack.webp', size: [1200, 900], scene: { ...stillLife('ferry-stack'), pots: [pot('mug', -0.5, 0, 'ink'), pot('mug', -0.5, 0, 'chalk', { pot: { y: 0.565, turn: -0.4 } }), pot('mug', 0.4, 0.1, 'tide', { pot: { turn: -0.5 } })], zoom: 3 } },
  { file: '_collections/projects/ferry-mugs/shelf.webp', size: [1200, 900], scene: shelves('ferry-shelf', [['mug'], ['mug'], ['mug']], ['ink', 'chalk', 'tide'], { zoom: 3.4 }) },
  { file: '_collections/projects/sand-bar-tableware/stack.webp', size: [1200, 900], scene: { name: 'plates', backdrop: '#bcc4c1', floor: '#c9c6bb', window: [-2.7, 3.1, 1.6, 1.3], pots: [0, 1, 2, 3, 4].map((i) => pot('plate', -0.4 + (i % 2) * 0.03, 0, i % 2 ? 'chalk' : 'oat', { pot: { y: i * 0.085 } })).concat(pot('jug', 0.95, -0.3, 'kelp', { pot: { scale: 0.85, turn: -0.4 } })), eye: [0, 1.5, 5], target: [0.1, 0.45, 0], zoom: 3 } },

  ...Object.keys(people).map((name) => ({ file: `_collections/team/${name}.webp`, size: [800, 1000], portrait: name })),
]
