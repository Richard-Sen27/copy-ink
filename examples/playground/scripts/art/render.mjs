/**
 * A very small ray marcher for pots.
 *
 * The playground needs pictures that look like a business paid for them, and it
 * may not download any. Pots are surfaces of revolution, which is about the
 * easiest thing there is to render well, so this renders them.
 */

export function random(seed) {
  let state = 2166136261
  for (const char of String(seed)) state = Math.imul(state ^ char.charCodeAt(0), 16777619)
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x)
const mix = (a, b, t) => a + (b - a) * t
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

export const hex = (value) => {
  const n = Number.parseInt(value.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => (c / 255) ** 2.2)
}

const hash = (x, y, z) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 - 1274126177)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

export function noise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z)
  const u = smooth(0, 1, x - xi), v = smooth(0, 1, y - yi), w = smooth(0, 1, z - zi)
  const plane = (k) =>
    mix(
      mix(hash(xi, yi, zi + k), hash(xi + 1, yi, zi + k), u),
      mix(hash(xi, yi + 1, zi + k), hash(xi + 1, yi + 1, zi + k), u),
      v,
    )
  return mix(plane(0), plane(1), w)
}

export const fbm = (x, y, z, octaves = 4) => {
  let sum = 0
  let gain = 0.5
  for (let i = 0; i < octaves; i += 1) {
    sum += gain * noise(x, y, z)
    x *= 2.03
    y *= 2.03
    z *= 2.03
    gain *= 0.5
  }
  return sum
}

/** Outlines, as [radius, height] from foot to rim. */
export const SHAPES = {
  bottle: [[0.3, 0], [0.42, 0.12], [0.46, 0.4], [0.36, 0.72], [0.13, 0.95], [0.1, 1.25], [0.15, 1.42]],
  moon: [[0.26, 0], [0.5, 0.2], [0.6, 0.5], [0.5, 0.82], [0.26, 0.99], [0.27, 1.07]],
  vase: [[0.24, 0], [0.32, 0.2], [0.42, 0.6], [0.4, 0.95], [0.26, 1.2], [0.3, 1.36]],
  cylinder: [[0.31, 0], [0.33, 0.05], [0.33, 0.6], [0.32, 1.1], [0.33, 1.15]],
  bowl: [[0.22, 0], [0.24, 0.05], [0.42, 0.16], [0.57, 0.34], [0.62, 0.46]],
  wideBowl: [[0.28, 0], [0.3, 0.05], [0.6, 0.15], [0.8, 0.3], [0.86, 0.38]],
  plate: [[0.4, 0], [0.45, 0.03], [0.7, 0.07], [0.82, 0.13]],
  cup: [[0.2, 0], [0.25, 0.05], [0.29, 0.22], [0.28, 0.42], [0.29, 0.48]],
  mug: [[0.25, 0], [0.28, 0.04], [0.29, 0.25], [0.28, 0.5], [0.29, 0.56]],
  jug: [[0.27, 0], [0.4, 0.15], [0.43, 0.45], [0.3, 0.82], [0.25, 1.0], [0.31, 1.18]],
  jar: [[0.34, 0], [0.42, 0.1], [0.44, 0.5], [0.4, 0.78], [0.33, 0.86], [0.34, 0.92]],
}
const HANDLED = { mug: [0.3, 0.29, 0.15], jug: [0.36, 0.66, 0.26] }

const STEPS = 160

function profile(points, scale) {
  const height = points.at(-1)[1] * scale
  const radius = new Float64Array(STEPS + 2)
  const slope = new Float64Array(STEPS + 2)

  for (let i = 0; i <= STEPS + 1; i += 1) {
    const y = (Math.min(i, STEPS) / STEPS) * points.at(-1)[1]
    let k = 0
    while (k < points.length - 2 && points[k + 1][1] < y) k += 1
    const [p0, p1, p2, p3] = [points[k - 1] ?? points[k], points[k], points[k + 1], points[k + 2] ?? points[k + 1]]
    const t = (y - p1[1]) / (p2[1] - p1[1])
    // A monotone-ish cubic: tangents are scaled to uneven spacing.
    const m1 = ((p2[0] - p0[0]) / (p2[1] - p0[1])) * (p2[1] - p1[1])
    const m2 = ((p3[0] - p1[0]) / (p3[1] - p1[1])) * (p2[1] - p1[1])
    const t2 = t * t
    const t3 = t2 * t
    radius[i] =
      ((2 * t3 - 3 * t2 + 1) * p1[0] + (t3 - 2 * t2 + t) * m1 + (3 * t2 - 2 * t3) * p2[0] + (t3 - t2) * m2) * scale
  }
  for (let i = 0; i <= STEPS; i += 1) {
    const d = (radius[i + 1] - radius[i]) / (height / STEPS)
    slope[i] = 1 / Math.sqrt(1 + d * d)
  }
  return { height, radius, slope, reach: Math.max(...radius) }
}

/** Pots, stems and boards, ready to be measured. */
export function build(scene) {
  const parts = []

  for (const pot of scene.pots) {
    const scale = pot.scale ?? 1
    const handle = HANDLED[pot.shape]?.map((n) => n * scale)
    const shape = profile(SHAPES[pot.shape], scale)
    const wide = shape.reach + (handle ? handle[2] : 0)

    parts.push({
      kind: 'pot', pot, handle, ...shape,
      x: pot.x, y: pot.y ?? 0, z: pot.z,
      cos: Math.cos(pot.turn ?? 0.5), sin: Math.sin(pot.turn ?? 0.5),
      bound: Math.hypot(wide, shape.height / 2) + 0.02,
      cy: (pot.y ?? 0) + shape.height / 2,
      wall: 0.045 * scale,
    })

    for (let i = 0; i < (pot.stems ?? 0); i += 1) {
      const rand = random(`${scene.name}${pot.x}${i}`)
      const points = []
      let [x, y, z] = [pot.x, (pot.y ?? 0) + shape.height * 0.6, pot.z]
      let [dx, dz] = [(rand() - 0.5) * 0.34, (rand() - 0.5) * 0.2]
      for (let k = 0; k < 6; k += 1) {
        points.push([x, y, z])
        x += dx * (0.25 + k * 0.13)
        z += dz * (0.25 + k * 0.13)
        y += 0.26 * scale * (0.85 + rand() * 0.3)
        dx += (rand() - 0.5) * 0.12
      }
      const [first, last] = [points[0], points.at(-1)]
      parts.push({
        kind: 'stem', points, colour: hex(pot.stemColour ?? '#8f7a52'), head: 0.024 + rand() * 0.012,
        x: (first[0] + last[0]) / 2, cy: (first[1] + last[1]) / 2, z: (first[2] + last[2]) / 2,
        bound: Math.hypot(first[0] - last[0], first[1] - last[1], first[2] - last[2]) / 2 + 0.2,
      })
    }
  }

  for (const board of scene.boards ?? []) {
    const [w, h, d] = board.size
    parts.push({
      kind: 'board', colour: hex(board.colour), w: w / 2, h: h / 2, d: d / 2,
      x: board.at[0], cy: board.at[1], z: board.at[2], bound: Math.hypot(w, h, d) / 2,
    })
  }

  for (const ball of scene.balls ?? []) {
    parts.push({ kind: 'ball', colour: hex(ball.colour), r: ball.r, x: ball.at[0], cy: ball.at[1], z: ball.at[2], bound: ball.r })
  }

  return parts
}

function potDistance(part, px, py, pz) {
  const lx = px - part.x
  const y = py - part.y
  const lz = pz - part.z
  const r = Math.sqrt(lx * lx + lz * lz)

  const at = clamp(y / part.height) * STEPS
  const i = at | 0
  const edge = mix(part.radius[i], part.radius[i + 1], at - i)
  const side = (r - edge) * part.slope[i]
  const cap = Math.max(-y, y - part.height)

  let d = side > 0 && cap > 0 ? Math.sqrt(side * side + cap * cap) : Math.max(side, cap)

  // Hollowed from just above the foot, and open at the rim.
  const hollow = Math.max((r - edge + part.wall / part.slope[i]) * part.slope[i], part.wall * 1.2 - y)
  d = Math.max(d, -hollow)

  if (part.handle) {
    const [hx, hy, hr] = part.handle
    const ax = lx * part.cos + lz * part.sin - hx
    const az = -lx * part.sin + lz * part.cos
    const ay = (y - hy) * 0.86
    const ring = Math.sqrt(ax * ax + ay * ay) - hr
    const handle = Math.sqrt(ring * ring + az * az * 0.45) - 0.032 * (part.pot.scale ?? 1)
    if (r > edge - part.wall * 0.6) {
      const k = clamp(0.5 + (0.5 * (handle - d)) / 0.05)
      d = mix(handle, d, k) - 0.05 * k * (1 - k)
    }
  }
  return d - 0.006
}

function stemDistance(part, x, y, z) {
  let best = 1e9
  for (let k = 0; k < part.points.length - 1; k += 1) {
    const a = part.points[k]
    const b = part.points[k + 1]
    const [bx, by, bz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]
    const [qx, qy, qz] = [x - a[0], y - a[1], z - a[2]]
    const t = clamp((qx * bx + qy * by + qz * bz) / (bx * bx + by * by + bz * bz))
    const d = Math.hypot(qx - bx * t, qy - by * t, qz - bz * t) - 0.008
    if (d < best) best = d
    if (k >= 2) {
      // Seed heads, on alternating sides and growing towards the tip.
      const side = k % 2 ? 0.05 : -0.05
      const head = Math.hypot(x - b[0] - side * 0.6, (y - b[1]) * 0.36, z - b[2]) - part.head * (0.7 + k * 0.14)
      if (head * 0.45 < best) best = head * 0.45
    }
  }
  return best
}

export function render(scene, width, height) {
  const parts = build(scene)
  const wallZ = scene.wall ?? -1.7
  const bend = scene.bend ?? 0.7
  const backdrop = hex(scene.backdrop ?? '#d9d0c1')
  const floorTint = hex(scene.floor ?? scene.backdrop ?? '#d9d0c1')
  const light = norm(scene.light ?? [-0.75, 0.72, 0.55])
  const warm = hex(scene.sun ?? '#fff0d8')
  const cool = hex(scene.sky ?? '#c4d2de')
  let hit = null

  const map = (x, y, z, want) => {
    // Floor sweeping up into the wall, as in a photographer's studio.
    const floor = y
    const back = z - wallZ
    const k = clamp(0.5 + (0.5 * (back - floor)) / bend)
    let d = mix(back, floor, k) - bend * k * (1 - k)
    if (want) hit = null

    for (const part of parts) {
      const near = Math.hypot(x - part.x, y - part.cy, z - part.z) - part.bound
      if (near > d) continue
      if (near > 0.3) {
        d = near
        continue
      }
      let own
      if (part.kind === 'pot') own = potDistance(part, x, y, z)
      else if (part.kind === 'stem') own = stemDistance(part, x, y, z)
      else if (part.kind === 'ball') own = near
      else {
        const [bx, by, bz] = [Math.abs(x - part.x) - part.w, Math.abs(y - part.cy) - part.h, Math.abs(z - part.z) - part.d]
        own = Math.hypot(Math.max(bx, 0), Math.max(by, 0), Math.max(bz, 0)) + Math.min(Math.max(bx, by, bz), 0) - 0.006
      }
      if (own < d) {
        d = own
        if (want) hit = part
      }
    }
    return d
  }

  /** Light falling through a window with four panes, soft at the edges. */
  const windowLight = (x, y, z) => {
    if (!scene.window) return 1
    const t = (3 - z) / light[2]
    const u = x + light[0] * t - scene.window[0]
    const v = y + light[1] * t - scene.window[1]
    const [w, h] = [scene.window[2], scene.window[3]]
    const s = 0.09
    const pane = (a, half) => smooth(-half - s, -half + s, a) * (1 - smooth(half - s, half + s, a)) * mix(1, smooth(0.02, 0.12, Math.abs(a)), 0.85)
    return mix(scene.shade ?? 0.3, 1.15, pane(u, w) * pane(v, h))
  }

  const eye = scene.eye ?? [0, 1.5, 5]
  const target = scene.target ?? [0, 0.6, 0]
  const forward = norm([target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]])
  const right = norm([-forward[2], 0, forward[0]])
  const up = [right[1] * forward[2] - right[2] * forward[1], right[2] * forward[0] - right[0] * forward[2], right[0] * forward[1] - right[1] * forward[0]]
  const zoom = scene.zoom ?? 2.4
  const grain = random(scene.name)
  const out = Buffer.alloc(width * height * 3)

  for (let py = 0; py < height; py += 1) {
    for (let px = 0; px < width; px += 1) {
      const u = (px + 0.5 - width / 2) / height * 2
      const v = (height / 2 - py - 0.5) / height * 2
      const ray = norm([0, 1, 2].map((i) => forward[i] * zoom + right[i] * u + up[i] * v))

      let t = 1.5
      for (let step = 0; step < 130 && t < 14; step += 1) {
        const d = map(eye[0] + ray[0] * t, eye[1] + ray[1] * t, eye[2] + ray[2] * t, false)
        if (d < 0.0009 * t * 0.5) break
        t += d * 0.8
      }

      const x = eye[0] + ray[0] * t
      const y = eye[1] + ray[1] * t
      const z = eye[2] + ray[2] * t
      const e = 0.0016
      const n = norm([
        map(x + e, y, z) - map(x - e, y, z),
        map(x, y + e, z) - map(x, y - e, z),
        map(x, y, z + e) - map(x, y, z - e),
      ])
      map(x, y, z, true)
      const part = hit

      let gloss = 0
      let colour
      if (!part) {
        const cloth = 1 + (fbm(x * 1.4, y * 1.4, z * 1.4 + 9) - 0.47) * 0.16
        const k = smooth(0, 1.1, y)
        colour = [0, 1, 2].map((i) => mix(floorTint[i], backdrop[i], k) * cloth)
      } else if (part.kind === 'pot') {
        const { glaze } = part.pot
        const h = (y - part.y) / part.height
        const angle = Math.atan2(z - part.z, x - part.x)
        const drip = (fbm(Math.cos(angle) * 2 + 7, Math.sin(angle) * 2, part.x * 3) - 0.45) * (glaze.drip ?? 0.16)
        const glazed = smooth(-0.008, 0.008, h - (glaze.dip ?? 0.16) - drip)
        const cloud = fbm(x * 4 + 3, y * 5, z * 4, 4)
        const speck = noise(x * 62, y * 62, z * 62) * noise(x * 23 + 5, y * 23, z * 23)
        const inner = Math.hypot(x - part.x, z - part.z) < part.radius[(clamp(h) * STEPS) | 0] - part.wall * 0.5 && h > 0.05
        const cover = inner ? 1 : glazed
        const spot = smooth(0.5, 0.6, speck) * (glaze.speckle ?? 0.7)
        const [a, b, clay] = [hex(glaze.colour), hex(glaze.shade), hex(glaze.clay ?? '#a9825f')]
        // Glaze thins at the rim, and the clay shows through.
        const rim = smooth(0.94, 1, h) * 0.55
        colour = [0, 1, 2].map((i) => {
          const pool = mix(b[i], a[i], clamp(0.15 + h * 0.75 + (cloud - 0.47) * 1.5))
          const skin = mix(pool, clay[i], rim)
          const body = clay[i] * (0.86 + cloud * 0.3)
          return mix(body, skin, cover) * (1 - spot * 0.62)
        })
        gloss = mix(0.04, glaze.gloss ?? 0.5, cover)
        // The faint spiral that a hand leaves on the wheel.
        n[1] += Math.sin((y - part.y) * 95 + angle) * 0.028
      } else if (part.kind === 'board') {
        const line = fbm(x * 1.3, y * 26, z * 13, 3)
        colour = part.colour.map((c) => c * (0.72 + line * 0.6))
        gloss = 0.05
      } else colour = part.colour

      const facing = Math.max(0, n[0] * light[0] + n[1] * light[1] + n[2] * light[2])
      let shadow = 1
      if (facing > 0) {
        for (let s = 0.02, i = 0; i < 34 && s < 5; i += 1) {
          const d = map(x + n[0] * 0.01 + light[0] * s, y + n[1] * 0.01 + light[1] * s, z + n[2] * 0.01 + light[2] * s, false)
          shadow = Math.min(shadow, (d * 7) / s)
          if (shadow < 0.004) break
          s += clamp(d * 0.9, 0.012, 0.35)
        }
        shadow = smooth(0, 1, clamp(shadow))
      }

      let open = 0
      for (let i = 1; i <= 4; i += 1) {
        const s = i * i * 0.028
        open += (s - map(x + n[0] * s, y + n[1] * s, z + n[2] * s, false)) * (0.8 / i)
      }
      const ao = clamp(1 - open * 1.25, 0.12)

      const key = facing * shadow * windowLight(x, y, z) * (scene.key ?? 2.1)
      const dome = (0.36 + 0.34 * n[1] + 0.12 * n[2]) * ao * (scene.fill ?? 1)
      const bounce = Math.max(0, -n[1]) * 0.22 * ao

      const dot = ray[0] * n[0] + ray[1] * n[1] + ray[2] * n[2]
      const rx = ray[0] - 2 * dot * n[0]
      const ry = ray[1] - 2 * dot * n[1]
      const rz = ray[2] - 2 * dot * n[2]
      const fresnel = 0.05 + 0.6 * (1 - Math.min(1, Math.abs(dot))) ** 4
      // A tall window to the left and a paler one far right, seen in the glaze.
      const box = (cx, cy, w, h) =>
        rz > 0.02 ? (1 - smooth(w, w + 0.14, Math.abs(rx / rz - cx))) * (1 - smooth(h, h + 0.2, Math.abs(ry / rz - cy))) : 0
      const shine = (box(-1.15, 0.95, 0.4, 0.75) * 1.5 + box(2.1, 0.7, 0.3, 0.6) * 0.35) * mix(0.35, 1, shadow)
      const sheen = Math.max(0, rx * light[0] + ry * light[1] + rz * light[2]) ** 26 * 0.55 * shadow

      const vignette = 1 - 0.16 * (u * u * 0.4 + v * v)
      const at = (py * width + px) * 3
      const dust = (grain() - 0.5) * 0.012
      for (let i = 0; i < 3; i += 1) {
        const lit =
          colour[i] * (key * warm[i] + dome * cool[i] + bounce * floorTint[i]) +
          gloss * (shine * (0.13 + fresnel) + sheen * 0.3) + gloss * fresnel * 0.22 * ao
        const film = (lit * vignette * (2.51 * lit * vignette + 0.03)) / (lit * vignette * (2.43 * lit * vignette + 0.59) + 0.14)
        out[at + i] = clamp(clamp(film) ** (1 / 2.2) + dust) * 255
      }
    }
  }
  return out
}

function norm(v) {
  const l = Math.hypot(...v)
  return v.map((c) => c / l)
}

/** Low tide: wet sand, channels holding the sky, a line of marsh. */
export function tideland(scene, width, height) {
  const rand = random(scene.name)
  const [high, low, sand, mud, sun] = [scene.high, scene.low, scene.sand, scene.mud, scene.sun].map(hex)
  const horizon = scene.horizon ?? 0.42
  const sunX = scene.sunX ?? 0.68
  const out = Buffer.alloc(width * height * 3)
  const ratio = width / height

  const sky = (x, v) => {
    const k = clamp(v / horizon) ** 1.4
    const streak = fbm(x * 1.6 + 4, v * 13 + x * 0.4, scene.seed ?? 1, 5)
    const cloud = smooth(0.46, 0.72, streak) * 0.55
    const glow = Math.exp(-(((x - sunX) * ratio) ** 2 * 5 + (v - horizon + 0.06) ** 2 * 26))
    return [0, 1, 2].map((i) => mix(mix(high[i], low[i], k), mix(low[i], 1, 0.35), cloud) + sun[i] * glow * 0.75)
  }

  for (let py = 0; py < height; py += 1) {
    const v = py / height
    for (let px = 0; px < width; px += 1) {
      const x = px / width
      let colour
      const marsh = horizon - 0.006 - fbm(x * 7, 2, 3, 4) * 0.02
      if (v < marsh) colour = sky(x, v)
      else if (v < horizon + 0.004) colour = mud.map((c, i) => mix(c * 0.55, low[i], 0.3))
      else {
        const depth = 0.055 / (v - horizon + 0.012)
        const wx = (x - 0.5) * ratio * depth * 5
        const wz = depth * 7
        const bend = fbm(wx * 0.22 + 11, wz * 0.3, 5, 4)
        const ripple = noise(wx * 3 + fbm(wx, wz, 2) * 5, wz * 15 + bend * 9, 1)
        const channel = Math.abs(noise(wx * 0.3 + bend * 1.8, wz * 0.24 + 3, 8) - 0.5)
        const pool = fbm(wx * 0.9 + 2, wz * 2.1, 4, 4)
        const water = Math.max(1 - smooth(0.03, 0.075, channel), smooth(0.53, 0.6, pool) * 0.85)
        const mirror = sky(x + (ripple - 0.5) * 0.012, clamp(2 * horizon - v, 0, horizon) * 0.9 + 0.03)
        const ground = sand.map((c, i) => mix(mud[i], c, clamp(0.25 + ripple * 0.7 + (pool - 0.45))))
        const wet = 0.2 + 0.3 * smooth(0.9, horizon, v)
        colour = ground.map((c, i) => mix(mix(c, mirror[i], wet * 0.6), mirror[i] * 0.93, water))
      }
      const at = (py * width + px) * 3
      const dust = (rand() - 0.5) * 0.02
      for (let i = 0; i < 3; i += 1) out[at + i] = clamp(clamp(colour[i]) ** (1 / 2.2) + dust) * 255
    }
  }
  return out
}
