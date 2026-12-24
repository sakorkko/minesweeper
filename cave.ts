import { random, type Seed } from './board.ts'

// The cave behind the game: one painting per screen shape, recoloured for the region, with light, weather and
// the boss drawn on top. Everything moves in whole pixels at a low frame rate.

type Point = [x: number, y: number]
type Weather = 'fireflies' | 'drips' | 'dust' | 'snow' | 'embers' | 'spores' | 'sparks' | 'ash'
// Hues for the painting's cyan, purple and pink. Lamps, wood and mushrooms keep their own colours.
type Look = { hues: [number, number, number], sat: number, light: number, weather: Weather }
const looks: Look[] = [
  { hues: [190, 252, 295], sat: 1, light: 1, weather: 'fireflies' },
  { hues: [135, 180, 275], sat: .8, light: .92, weather: 'drips' },
  { hues: [40, 27, 18], sat: .42, light: .8, weather: 'dust' },
  { hues: [188, 210, 200], sat: .62, light: 1.25, weather: 'snow' },
  { hues: [400, 368, 352], sat: 1, light: .8, weather: 'embers' },
  { hues: [168, 196, 220], sat: .75, light: .55, weather: 'spores' },
  { hues: [408, 344, 392], sat: 1, light: 1, weather: 'sparks' },
  { hues: [262, 258, 300], sat: .35, light: .6, weather: 'ash' },
]

const wide = {
  src: 'hollow', width: 544, height: 306, split: 306,
  lamps: [[72, 121], [474, 108]], glints: [[29, 179], [6, 188], [97, 186], [34, 235], [107, 262], [144, 268], [532, 172], [492, 252], [466, 178], [412, 273]],
  ledges: [[0, 115, 204], [48, 137, 227], [0, 80, 265], [424, 500, 228], [500, 544, 217]], drips: [[90, 227], [128, 227], [430, 228], [452, 262]],
  falls: [147, 414], eaves: [[0, 80, 101], [468, 544, 87]], eyes: [[150, 150], [122, 60], [396, 78], [466, 246], [150, 150], [492, 222]],
  orb: [138, 138, 25], limbs: [[24, 306, 150], [128, 306, 105], [424, 306, 125], [516, 306, 165]], boulders: [[104, 82, 11], [168, 70, 8], [172, 206, 13], [392, 96, 12], [426, 52, 8], [404, 214, 10]],
  props: {
    dust: [['crate', 12, 192], ['crate', 0, 216], ['crate', 25, 217], ['barrel', 49, 219], ['crate', 3, 269], ['prop', 118, 229],
      ['crate', 513, 196], ['crate', 498, 220], ['crate', 523, 221], ['barrel', 484, 229], ['prop', 424, 230]],
    drips: [['tall', 2, 217], ['small', 94, 205], ['small', 40, 268], ['tall', 497, 220], ['small', 425, 230]],
    embers: [['basalt', 0, 222], ['basalt', 504, 222], ['stump', 482, 229], ['stump', 120, 230], ['pillars', 6, 312], ['pillars', 462, 316], ['stump', 48, 306], ['stump', 510, 304]],
  },
  gaps: [[70, 212, 15, 14, 48, 212], [82, 212, 15, 14, 109, 212], [410, 213, 15, 14, 429, 213], [506, 214, 20, 13, 486, 214]],
  broken: [[118, 98, 158], [418, 382, 424]],
} satisfies Scene
const tall = {
  src: 'shaft', width: 208, height: 450, split: 250,
  lamps: [[30, 65], [169, 54]], glints: [[49, 364], [25, 381], [180, 378], [125, 411], [205, 420], [16, 424]],
  ledges: [[0, 131, 397], [132, 208, 402]], drips: [[75, 397], [132, 402], [100, 397]],
  falls: [8, 200], eaves: [[0, 38, 44], [163, 208, 33]], eyes: [[88, 40], [128, 30], [70, 385], [146, 388]],
  orb: [100, 40, 17], limbs: [[14, 450, 62], [62, 450, 40], [150, 450, 46], [196, 450, 70], [78, 0, -44], [132, 0, -30]], boulders: [[62, 30, 6], [142, 34, 7]],
  props: {
    dust: [['crate', 110, 445], ['barrel', 137, 446], ['crate', 2, 448], ['crate', 186, 449]],
    drips: [['small', 112, 449], ['small', 4, 450], ['tall', 172, 460]],
    embers: [['pillars', 104, 464], ['stump', 88, 450], ['basalt', -8, 456]],
  },
  gaps: [], broken: [],
} satisfies Scene
// Everything below `split` hangs from the bottom edge, so a shorter phone loses only the wall behind the board.
type Scene = {
  src: string, width: number, height: number, split: number,
  lamps: Point[], glints: Point[], drips: Point[], eyes: Point[], ledges: [from: number, to: number, y: number][],
  falls: number[], eaves: [from: number, to: number, y: number][], orb: [x: number, y: number, r: number], limbs: [x: number, y: number, reach: number][], boulders: [x: number, y: number, size: number][],
  props: Partial<Record<Weather, [name: keyof typeof props, x: number, floor: number][]>>,
  // In the deep regions, wall copied over the mushrooms and the stretches of bridge that have fallen.
  gaps: [sx: number, sy: number, w: number, h: number, x: number, y: number][], broken: [middle: number, from: number, to: number][],
}

const props = { crate: [0, 0, 26, 24], barrel: [28, 0, 16, 20], prop: [50, 0, 20, 46], tall: [70, 0, 48, 62], small: [120, 0, 26, 30], basalt: [150, 0, 46, 46], rock: [198, 0, 34, 28], shard: [234, 0, 20, 17], pillars: [256, 0, 46, 64], stump: [302, 0, 30, 28] } as const

// How high the bridge's planks lie at `x`.
const deck = (x: number, middle: number) => Math.round(185 - ((x - middle) / 70) ** 2 * 13)

// What grows on top of the board's frame and hangs below it: [light, body, how high], [stem, tip, how long].
const trims: Record<Weather, [string, string, number, string, string, number]> = {
  fireflies: ['#7f8cff', '#4a3fa8', 5, '#3a3280', '#6fe3ff', 4],
  drips: ['#7be08a', '#2f8a5c', 5, '#2b6e50', '#9dffc0', 9],
  dust: ['#c9a06a', '#7d5b3b', 4, '#5d4630', '#8d6d48', 5],
  snow: ['#ffffff', '#bfe4f7', 6, '#cfeeff', '#8fc6e6', 9],
  embers: ['#6a3a34', '#3a1f20', 5, '#e8602a', '#ffd66b', 6],
  spores: ['#2f8f86', '#123a3f', 5, '#17474b', '#45c9ad', 10],
  sparks: ['#b0525a', '#5a2434', 6, '#7a2f3c', '#ffb45a', 6],
  ash: ['#8d86a6', '#575070', 4, '#3d3850', '#6d6688', 5],
}
const grain = (n: number) => Math.abs(Math.sin(n * 127.1) * 43758.55) % 1

const image = (name: string) => Object.assign(new Image(), { src: `./assets/${name}.png` })
const bat = [['#...#', '##.##', '.###.'], ['.....', '.###.', '##.##']]
const star = [['#'], ['.#.', '###', '.#.'], ['..#..', '..#..', '#####', '..#..', '..#..']]

function sprite(ctx: CanvasRenderingContext2D, rows: string[], x: number, y: number, color: string) {
  ctx.fillStyle = color
  for (const [j, row] of rows.entries()) for (const [i, c] of [...row].entries()) if (c === '#') ctx.fillRect(x + i, y + j, 1, 1)
}

function recolour({ data }: ImageData, { hues, sat, light }: Look) {
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = [data[i] / 255, data[i + 1] / 255, data[i + 2] / 255]
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2
    if (!d) continue
    const h = 60 * (max === r ? (g - b) / d + 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) % 360
    if (h < 140) continue
    const [cyan, purple, pink] = hues
    // Pink-reds belong to flames and wood.
    const flame = h > 304
    const hue = flame ? 20 : h < 252 ? cyan + (purple - cyan) * Math.max(0, (h - 190) / 62) : purple + (pink - purple) * Math.min(1, (h - 252) / 43)
    const s = Math.min(1, d / (1 - Math.abs(2 * l - 1)) * (flame ? .7 : sat)), l2 = Math.min(.97, l * light)
    const a = s * Math.min(l2, 1 - l2)
    for (const [k, n] of [0, 8, 4].entries()) {
      const p = (n + hue / 30) % 12
      data[i + k] = 255 * (l2 - a * Math.max(-1, Math.min(p - 3, 9 - p, 1)))
    }
  }
}

export function createCave(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!
  const still = document.createElement('canvas')
  const art = { hollow: image('hollow'), shaft: image('shaft'), miner: image('miner'), guardian: image('guardian'), props: image('props'), crag: image('crag') }
  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  const rng: Seed = { seed: 7 }
  const roll = (n: number) => random(rng, n)
  let scene: Scene = wide
  let depth = 0
  let boss = false
  let miner = false
  let threat = 0
  let tick = 0
  // How far the scene is shifted to fit a screen of another shape.
  let left = 0
  let drop = 0
  // The miner's pose and the boss's blow, each counting its frames.
  let pose: { name: 'flinch' | 'cheer' | 'fall', age: number } | undefined
  let blow: number | undefined
  let recoil = 0
  let flare = 0
  // Bridges, beams and other dark shapes that distant things pass behind.
  let front = new Uint8Array()
  // The guardian in this region's light.
  const golem = document.createElement('canvas')
  let falls: { x: number, source: number, cut: HTMLCanvasElement }[] = []
  // The guardian broken along its seams, and the frames since it was beaten.
  let pieces: { cut: HTMLCanvasElement, x: number, y: number }[] = []
  let fallen: number | undefined
  let motes: { x: number, y: number, speed: number, phase: number }[] = []
  let bats: { x: number, y: number, way: number }[] = []

  const at = ([x, y]: Point): Point => [x + left, y > scene.split ? y + canvas.height - scene.height : y + drop]

  function paint() {
    const aspect = innerWidth / innerHeight
    scene = aspect < .8 ? tall : wide
    canvas.width = still.width = scene === tall ? scene.width : Math.min(scene.width, Math.round(scene.height * aspect))
    canvas.height = still.height = scene === tall ? Math.round(scene.width / aspect) : Math.min(scene.height, Math.round(scene.width / aspect))
    left = Math.round((canvas.width - scene.width) / 2)
    drop = scene === tall ? 0 : canvas.height - scene.height
    const look = looks[depth]
    const pen = still.getContext('2d', { willReadFrequently: true })!
    const source = scene === tall ? art.shaft : art.hollow
    pen.drawImage(source, left, drop)
    const rest = scene.height - scene.split
    if (rest) pen.drawImage(source, 0, scene.split, scene.width, rest, 0, canvas.height - rest, scene.width, rest)
    if (depth || boss) {
      const pixels = pen.getImageData(0, 0, still.width, still.height)
      recolour(pixels, boss ? { ...look, light: look.light * .7 } : look)
      pen.putImageData(pixels, 0, 0)
    }
    if (depth > 3) {
      for (const [sx, sy, w, h, x, y] of scene.gaps) pen.drawImage(still, sx + left, sy + drop, w, h, x + left, y + drop, w, h)
      for (const [middle, from, to] of scene.broken) {
        for (let x = from; x < to; x++) {
          // The wall is all upright streaks, so each column closes over the gap from above and below. Past the ledge the gap reaches down over the
          // doorways.
          const top = deck(x, middle) + drop - 14, bottom = top + (x < 116 ? 21 : 46)
          pen.drawImage(still, x + left, top - 1, 1, 1, x + left, top, 1, bottom - top)
          for (let k = 1; k < 5; k++) {
            pen.globalAlpha = 1 / (6 - k)
            pen.drawImage(still, x + left, bottom, 1, 1, x + left, top + k * (bottom - top) / 5 + x % 3, 1, (5 - k) * (bottom - top) / 5 - x % 3)
          }
          pen.globalAlpha = 1
        }
        pen.fillStyle = '#1c1220'
        for (const [x, way] of [[from, 1], [to - 1, -1]]) for (let k = 0; k < 13; k++) {
          // Torn ropes and the last planks hang from both ends.
          pen.fillRect(x + left + way * Math.round(4 - (k - 13) ** 2 / 42), deck(x, middle) + drop + k, k % 4 ? 1 : 3, 1)
          if (k < 7) pen.fillRect(x + left + way * (k >> 2), deck(x, middle) + drop - 10 + k, 1, 1)
        }
      }
    }
    const flat = pen.getImageData(0, 0, still.width, still.height).data
    front = new Uint8Array(still.width * still.height).map((_, i) => Number(flat[i * 4] + flat[i * 4 + 1] + flat[i * 4 + 2] < 110))
    for (const [name, x, floor] of (scene.props[look.weather] ?? [])) {
      const [sx, sy, w, h] = props[name]
      const [px, py] = at([x, floor])
      pen.drawImage(art.props, sx, sy, w, h, px, py - h, w, h)
    }
    if (look.weather === 'spores' && scene === wide) paintPit(pen)
    if (look.weather === 'sparks') for (const [from, to, y] of scene.eaves) {
      // Cracked, glowing rock has grown over the timber.
      const right = from > scene.width / 2
      const [px, py] = at([right ? from : to, y])
      pen.save()
      pen.translate(px, py - 21)
      if (!right) pen.scale(-1, 1)
      pen.drawImage(art.crag, 0, 0)
      pen.restore()
    }
    falls = look.weather === 'embers' ? (boss && scene === wide ? scene.falls.slice(0, 1) : scene.falls).map(x => paintFall(pen, x)) : []
    if (look.weather === 'sparks') {
      paintOrb(pen)
      for (let x = 0; x < still.width; x++) {
        // Glowing teeth of rock instead of moss.
        let y = still.height - 1
        while (front[y * still.width + x]) y--
        pen.fillStyle = x % 5 < 2 ? '#ffb45a' : '#c8452f'
        pen.fillRect(x, y + 1, 1, 1)
      }
    }
    if (look.weather === 'snow') for (const [from, to, y] of scene.eaves) for (let x = from; x < to; x++) {
      const [px, py] = at([x, y])
      const drop = Math.max(0, 11 - Math.abs(x * 7 % 13 - 6) * 3) + (x * 5 % 3)
      pen.fillStyle = '#d8f3ff'
      pen.fillRect(px, py, 1, drop)
      pen.fillStyle = '#8fc6e6'
      pen.fillRect(px, py + drop, 1, 1)
    }
    if (look.weather === 'snow') for (const [from, to, y] of scene.ledges) for (let x = from; x < to; x++) {
      // The ledge is the brightest row nearby. Crystals in front of it stay bare.
      const [px, near] = at([x, y - 6])
      const column = pen.getImageData(px, near, 1, 13).data
      const bright = Array.from({ length: 13 }, (_, j) => column[j * 4] + column[j * 4 + 1] + column[j * 4 + 2])
      const top = Math.max(...bright)
      if (top > 690) continue
      const py = near + bright.indexOf(top)
      pen.fillStyle = '#f4fcff'
      pen.fillRect(px, py - 2 + (x >> 3) % 2, 1, 2 + roll(2))
      pen.fillStyle = '#a9d9f2'
      pen.fillRect(px, py + 2, 1, x % 9 < 2 ? 2 + roll(7) : 1)
    }
    if (boss) {
      paintGolem(look.hues)
      if (!pieces.length) breakGolem()
    }
    motes = Array.from({ length: Math.round(canvas.width * canvas.height / 3400) }, () =>
      ({ x: roll(canvas.width), y: roll(canvas.height), speed: 1 + roll(3), phase: roll(64) }))
  }

  // In the Abyss the far ledge has broken off. A black crag stands in its place.
  function paintPit(pen: CanvasRenderingContext2D) {
    for (let x = 408; x < scene.width; x++) {
      const face = x / 9 | 0
      const rise = Math.min(1, (x - 408) / 46)
      const y = Math.round(scene.height - rise * 118 + Math.abs(x % 26 - 13) * (.6 + grain(x / 26 | 0)) + grain(face) * 7)
      const [px, py] = at([x, y])
      pen.fillStyle = '#061014'
      pen.fillRect(px, py, 1, canvas.height)
      pen.fillStyle = grain(face + 9) < .5 ? '#0b1c21' : '#081519'
      pen.fillRect(px, py, 1, 12 + grain(face) * 34)
      pen.fillStyle = x % 26 < 13 ? '#2f8f86' : '#1b5a5c'
      pen.fillRect(px, py, 1, 1)
    }
  }

  function paintGolem([rim, glow]: Look['hues']) {
    const pen = golem.getContext('2d', { willReadFrequently: true })!
    golem.width = art.guardian.width
    golem.height = art.guardian.height
    pen.drawImage(art.guardian, 0, 0)
    const { data, width, height } = pen.getImageData(0, 0, golem.width, golem.height)
    const solid = (x: number, y: number) => x < width && data[(y * width + x) * 4 + 3] > 0
    pen.fillStyle = `hsl(${rim} 85% 58%)`
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++)
      if (solid(x, y) && (!solid(x + 1, y) || !solid(x + 2, y) && y % 3)) pen.fillRect(x, y, 1, 1)
    pen.globalCompositeOperation = 'source-atop'
    for (let k = 0; k < 5; k++) {
      pen.fillStyle = `hsl(${glow} 80% 45% / .09)`
      pen.fillRect(0, 184 + k * 9, 120, 90)
    }
  }

  function breakGolem() {
    const flat = document.createElement('canvas')
    const [w, h] = [flat.width, flat.height] = [120, 244]
    const pen = flat.getContext('2d', { willReadFrequently: true })!
    pen.drawImage(art.guardian, 0, 0, w, h, 0, 0, w, h)
    const { data } = pen.getImageData(0, 0, w, h)
    const seam = (i: number) => data[i * 4] + data[i * 4 + 1] + data[i * 4 + 2] < 95
    const owner = new Int8Array(w * h).fill(-1)
    const seeds = Array.from({ length: 24 }, (_, k) => [15 + k % 4 * 30 + grain(k) * 14 - 7, 20 + (k >> 2) * 41 + grain(k + 40) * 20 - 10])
    for (let start = 0; start < owner.length; start++) {
      if (owner[start] >= 0 || !data[start * 4 + 3] || seam(start)) continue
      // Each stone goes whole to the nearest chunk.
      const stone = [start], seen = new Set(stone)
      for (const i of stone) for (const j of [i - 1, i + 1, i - w, i + w])
        if (data[j * 4 + 3] && !seam(j) && !seen.has(j)) { seen.add(j); stone.push(j) }
      const [mx, my] = [stone.reduce((sum, i) => sum + i % w, 0) / stone.length, stone.reduce((sum, i) => sum + (i / w | 0), 0) / stone.length]
      const far = seeds.map(([x, y]) => Math.hypot(x - mx, y - my))
      const nearest = far.indexOf(Math.min(...far))
      for (const i of stone) owner[i] = nearest
    }
    for (let i = 1; i < owner.length; i++) if (owner[i] < 0 && data[i * 4 + 3]) owner[i] = Math.max(owner[i - 1], owner[i - w] ?? -1)
    pieces = seeds.map(([x, y], k) => {
      const cut = document.createElement('canvas')
      cut.width = w
      cut.height = h
      const shape = cut.getContext('2d')!
      for (const [i, o] of owner.entries()) if (o === k) shape.fillRect(i % w, i / w | 0, 1, 1)
      shape.globalCompositeOperation = 'source-in'
      shape.drawImage(flat, 0, 0)
      return { cut, x, y }
    })
  }

  // The Core's heart: a cracked sun hanging behind the bridge.
  function paintOrb(pen: CanvasRenderingContext2D) {
    const [cx, cy, r] = scene.orb
    const bands = ['#fffbe0', '#ffe88c', '#ffc24a', '#ff8f3a', '#cf3f35', '#7a1f30']
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
      const [px, py] = at([cx + x, cy + y])
      const far = Math.hypot(x, y) / r
      if (far > 1 || front[py * canvas.width + px]) continue
      const vein = Math.abs(Math.sin(Math.atan2(y, x) * 4 + far * 5)) < .16 && far > .35
      const edge = far * 5
      pen.fillStyle = bands[Math.max(0, Math.min(5, Math.round(vein ? edge - 2 : edge)))]
      pen.fillRect(px, py, 1, 1)
    }
    if (scene === tall) return
    // Spires stand before it with its light on their edges.
    for (const [from, half, high] of [[-.75, .3, .9], [-.1, .36, .55], [.6, .34, 1.05]]) for (let k = 0; k < r * 2.6; k++) {
      const [px, py] = at([Math.round(cx + from * r), Math.round(cy + r * (1 - high)) + k])
      const w = Math.min(Math.round(half * r), (k >> 2) + (k * 5 % 7 ? 0 : 1))
      // The foot fades into the wall in a few steps.
      pen.globalAlpha = Math.max(0, Math.min(1, 1.6 - Math.floor((k / r - high) * 8) / 5))
      pen.fillStyle = '#4a1f31'
      pen.fillRect(px - w, py, w * 2 + 1, 1)
      pen.fillStyle = '#33141f'
      pen.fillRect(px + (w >> 1), py, w - (w >> 1) + 1, 1)
      pen.fillStyle = k < r ? '#ffb45a' : '#b0525a'
      pen.fillRect(from > 0 ? px - w : px + w, py, 1, 1)
    }
    pen.globalAlpha = 1
  }

  // Lava runs behind the scenery: a glowing bed painted once, with a tile of streaks scrolling through a cut-out.
  function paintFall(pen: CanvasRenderingContext2D, x: number) {
    const cut = document.createElement('canvas')
    cut.width = 24
    cut.height = canvas.height
    const cutter = cut.getContext('2d')!
    // It starts where the rock in front of the wall ends.
    let source = scene === tall ? 34 : 6
    while (front[source * canvas.width + x + left] || front[(source + 6) * canvas.width + x + left]) source++
    for (let y = source; y < canvas.height; y++) {
      const wide = Math.min(2 + (y - source >> 1), 3 + Math.round(Math.sin(y / 23 + x) + Math.sin(y / 9) * .6 + y / canvas.height * 2))
      const middle = 12 + Math.round(Math.sin(y / 37 + x) * 2)
      for (let k = -wide - 9; k <= wide + 9; k++) {
        if (front[y * canvas.width + x + left - 12 + middle + k]) continue
        const off = Math.abs(k) - wide
        pen.fillStyle = off > 1 ? `rgba(255,96,30,${.3 - off * .03})` : '#7c2414'
        if (off < 4 || (k + y & 1)) pen.fillRect(x + left - 12 + middle + k, y, 1, 1)
        if (off <= 0) cutter.fillRect(middle + k, y, 1, 1)
      }
    }
    return { x: x + left - 12, source, cut }
  }
  const streaks = document.createElement('canvas')
  streaks.width = 24
  streaks.height = 80
  const flow = document.createElement('canvas')
  for (let y = 0, pen = streaks.getContext('2d')!; y < 80; y++) for (let x = 0; x < 24; x++) {
    const turn = y / 80 * Math.PI * 2
    const heat = Math.sin(turn + x * 2.1) + Math.sin(turn * 2 + x * 4.7) * .6 - Math.abs(x - 12) * .13
    pen.fillStyle = heat > .95 ? '#ffd873' : heat > .3 ? '#ff9632' : heat > -.7 ? '#e05a20' : '#b53c1a'
    pen.fillRect(x, y, 1, 1)
  }
  function drawLavaFalls() {
    const pen = flow.getContext('2d')!
    flow.width = 24
    flow.height = canvas.height
    for (const [n, { x, source, cut }] of falls.entries()) {
      pen.globalCompositeOperation = 'copy'
      pen.drawImage(cut, 0, 0)
      pen.globalCompositeOperation = 'source-in'
      pen.fillStyle = pen.createPattern(streaks, 'repeat')!
      pen.translate(0, tick * 3 % 80)
      pen.fillRect(0, -80, 24, canvas.height + 80)
      pen.resetTransform()
      ctx.drawImage(flow, x, 0)
      // It wells out of a glowing crack and throws up a spray where it lands.
      for (let k = -13; k <= 13; k++) {
        const off = Math.abs(k)
        const y = source - (off > 4 ? off - 4 >> 1 : 0) + Math.round(grain(k + x) * 2)
        dot(x + 12 + k, y - 1, '#1c0c10', 1, 4)
        if (off < 12) dot(x + 12 + k, y, off > 8 ? '#a8381c' : (tick >> 2) + k & 3 ? '#ff9632' : '#ffe08a', 1, off > 5 ? 1 : 3)
      }
      for (const [w, color] of [[17, '#ff8f2e'], [11, '#ffc04e'], [6, '#fff0a8']] as const) {
        const r = w + (tick >> 1) % 3
        dot(x + 12 - r, canvas.height - 8 + (w >> 3), color, r * 2, 2)
      }
      for (let k = 0; k < 13; k++) {
        const age = (tick + k * 5 + n) % 9
        dot(x + 12 + (k - 6) * (1 + age * .35), canvas.height - 10 - age * (7 - Math.abs(k - 6)) * .7 + age * age * .45, age < 4 ? '#ffe08a' : '#ff9632', age < 5 ? 2 : 1)
      }
    }
  }

  // The Abyss reaches up out of its own dark.
  function drawLimbs() {
    for (const [n, [x, y, reach]] of scene.limbs.entries()) {
      const [px, py] = at([x, y])
      const length = Math.abs(reach)
      for (let s = 0; s < length; s++) {
        const taper = 1 - s / length
        const w = Math.round(taper * length / 14) + 1
        const bend = Math.sin(s / 19 + tick / 17 + n * 2) * s / 8 + Math.sin(s / 7 - tick / 23) * (1 - taper) * 3
        const [tx, ty] = [Math.round(px + bend), reach > 0 ? py - s : s]
        dot(tx - w, ty, '#04090f', w * 2 + 1, 1)
        dot(tx - w, ty, '#1d5a5c')
        dot(tx - w + 1, ty, '#0f2f38', Math.max(1, w >> 1), 1)
        if (s % 7 < 2 && w > 1) dot(tx + (w >> 1), ty, '#45c9ad', w > 4 ? 2 : 1, 1)
      }
    }
  }

  // Once in a while someone else crosses the bridge with a lamp, and a spider lets itself down for a look.
  function drawVisitors() {
    const walk = tick % 900
    if (scene === wide && depth < 4 && walk < 480) {
      const x = 40 + walk
      const y = deck(x, x < 272 ? 118 : 418) + drop
      const step = tick >> 1 & 1
      if (x < 176 || x > 356) {
        dot(x + left, y - 7, '#120d24', 3, 5)
        dot(x + left, y - 9, '#c9973f', 3, 2)
        dot(x + left + step, y - 2, '#120d24', 1, 2)
        dot(x + left + 2 - step, y - 2, '#120d24', 1, 2)
        dot(x + left + 3, y - 7 + step, 'rgba(255,190,90,.22)', 6, 6)
        dot(x + left + 4, y - 8 + step, 'rgba(255,190,90,.22)', 4, 8)
        dot(x + left + 5, y - 5 + step, '#fff0a8', 2)
      }
    }
    const hang = tick % 520
    if (depth < 3 && hang < 170) {
      const [x, top] = scene === tall ? [92, 24] : [176 + left, 34]
      const drop = Math.round(Math.sin(hang / 170 * Math.PI) * (scene === tall ? 24 : 62))
      dot(x, top - 24, '#b9aede55', 1, drop + 24)
      const kick = hang >> 2 & 1
      dot(x - 1, top + drop, '#0d0a20', 3, 3)
      for (const way of [-1, 1]) {
        dot(x + way * 2, top + drop - kick, '#0d0a20', 1, 2)
        dot(x + way * 3, top + drop + 2 - kick, '#0d0a20', 1, 2)
      }
      dot(x - 1, top + drop + 1, '#ff6d6d')
      dot(x + 1, top + drop + 1, '#ff6d6d')
    }
  }

  const dot = (x: number, y: number, color: string, w = 1, h = w) => {
    ctx.fillStyle = color
    ctx.fillRect(Math.round(x), Math.round(y), w, h)
  }

  function drawLamps() {
    if (flare) flare--
    ctx.globalCompositeOperation = 'lighter'
    for (const [k, lamp] of scene.lamps.entries()) {
      const [x, y] = at(lamp)
      const flicker = Math.sin(tick * .9 + k * 2) + Math.sin(tick * .37 + k)
      for (const [size, alpha] of [[31, .045], [24, .06], [17, .08], [11, .1], [6, .14]]) {
        ctx.fillStyle = `rgba(255,140,52,${(alpha + flicker * .008) * (1 + flare / 11)})`
        const r = size + Math.round(flicker)
        for (let j = -r; j <= r; j++) {
          const w = Math.round(Math.sqrt(r * r - j * j))
          ctx.fillRect(x - w, y + j, w * 2, 1)
        }
      }
    }
    ctx.globalCompositeOperation = 'source-over'
    for (const [k, lamp] of scene.lamps.entries()) {
      const [x, y] = at(lamp)
      const high = (tick + k * 3) % 5 < 2 ? 1 : 0
      dot(x - 1, y - 1 - high, '#fff6c0', 2, 3 + high)
    }
  }

  function drawWeather() {
    const { weather } = looks[depth]
    const { width: w, height: h } = canvas
    for (const m of motes) {
      const sway = Math.round(Math.sin((tick + m.phase) / 9) * 2)
      if (weather === 'snow' || weather === 'ash') {
        m.y = (m.y + m.speed * .5) % h
        dot(m.x + sway, m.y, weather === 'snow' ? m.speed > 2 ? '#ffffff' : '#bfe6ff' : '#77708f', m.speed > 2 ? 2 : 1)
      } else if (weather === 'embers' || weather === 'sparks') {
        m.y = (m.y - m.speed * .7 + h) % h
        const heat = m.y / h
        if (heat > .25 || m.phase % 2) dot(m.x + sway, m.y, weather === 'sparks' ? m.phase % 3 ? '#ffe27a' : '#ff7fa8' : heat > .7 ? '#ffe08a' : heat > .4 ? '#ff9a3c' : '#c9402c', heat > .75 ? 2 : 1)
      } else if (weather === 'dust') {
        m.y = (m.y + .3) % h
        if (m.phase % 2) dot(m.x + sway, m.y, '#c9a878')
      } else if (m.phase % 3 === 0) {
        // Fireflies and spores wander and fade in and out.
        const glow = Math.sin((tick + m.phase * 5) / 11)
        if (glow > 0) dot(m.x + Math.sin((tick + m.phase * 9) / 23) * 9, m.y + Math.cos((tick + m.phase * 7) / 19) * 6,
          weather === 'spores' ? '#3fd6b8' : weather === 'drips' ? '#8dffb0' : m.phase % 2 ? '#ffe28a' : '#8ff4ff', glow > .8 ? 2 : 1)
      }
    }
    if (weather === 'drips') for (const [k, spot] of scene.drips.entries()) {
      const [x, floor] = at(spot)
      const fall = (tick + k * 17) % 46
      const y = floor - 90 + fall * fall * .4
      if (fall < 15) dot(x, y, '#b6fff0', 1, 3)
      else if (fall < 19) for (const way of [-1, 1]) dot(x + way * (fall - 13), floor - (fall < 17 ? 3 : 1), '#b6fff0')
    }
    if (weather === 'dust') for (const [k, x] of scene.falls.entries()) {
      // A pinch of the ceiling lets go now and then.
      const fall = (tick + k * 50) % 110
      if (fall < 40) for (let n = 0; n < 9; n++) dot(x + left + (n * 7) % 5 - 2, fall * 3 - n * 5, n % 2 ? '#d8b67c' : '#8a6a48')
    }
    if (weather === 'embers') for (let x = 0; x < w; x++) {
      const top = Math.round(h - 7 + Math.sin(x / 11 + tick / 9) * 1.4 + Math.sin(x / 29 - tick / 14) * 1.6)
      dot(x, top, '#ffd66b')
      dot(x, top + 1, '#ff8f2e')
      dot(x, top + 2, '#d8431c', 1, h)
      if (Math.sin(x / 6 - tick / 12) + Math.sin(x / 17 + tick / 21) > 1.1) dot(x, top + 4, '#ff8f2e')
    }
    if (weather === 'sparks') {
      // The Core beats, and its heart with it.
      const beat = Math.max(0, Math.sin(tick / 7)) ** 3
      const [ox, , r] = scene.orb
      const oy = scene.orb[1] + drop
      ctx.globalCompositeOperation = 'lighter'
      for (const size of [r + 3, r + 8, r + 15]) for (let j = -size; j <= size; j++) {
        const span = Math.round(Math.sqrt(size * size - j * j))
        ctx.fillStyle = `rgba(255,150,70,${.04 + beat * .1})`
        ctx.fillRect(ox + left - span, oy + j, span * 2, 1)
      }
      ctx.globalCompositeOperation = 'source-over'
      // Broken rock floats around it, lit from below.
      for (const [k, [bx, by, size]] of scene.boulders.entries()) {
        const y = by + drop + Math.round(Math.sin(tick / 13 + k * 2) * 3)
        const [sx, sy, w, h] = props[size > 9 ? 'rock' : 'shard']
        ctx.drawImage(art.props, sx, sy, w, h, bx + left - (w >> 1), y, w, h)
        for (let n = 0; n < 3; n++) dot(bx + left - 5 + n * 5, y + h + (tick + n * 5 + k * 3) % 13, beat > .3 ? '#ffb45a' : '#c8452f')
      }
    }
    if (weather === 'spores' || weather === 'ash') for (const [k, spot] of scene.eyes.entries()) {
      // Something watches from the dark and blinks.
      const phase = (tick + k * 41) % 170
      if (phase > 70) continue
      const [x, y] = at(spot)
      const open = phase < 2 || phase > 67 || phase === 30 ? 1 : 3
      for (const eye of [0, 7]) {
        dot(x + eye, y + 1 - (open >> 1), weather === 'ash' ? '#ff6d6d' : '#c8ffd8', 3, open)
        if (open > 1) dot(x + eye + (phase > 45 ? 2 : phase > 20 ? 0 : 1), y, '#06110f', 1, 2)
      }
    }
  }

  function drawBats() {
    if (depth < 3 && !bats.length && !roll(260)) {
      const way = roll(2) ? 1 : -1
      const y = 20 + roll(Math.round(canvas.height * .3))
      bats = Array.from({ length: 1 + roll(3) }, (_, k) => ({ x: (way > 0 ? -8 : canvas.width + 4) - way * k * 13, y: y + roll(12), way }))
    }
    for (const b of bats) {
      b.x += b.way * 4
      sprite(ctx, bat[tick >> 1 & 1], Math.round(b.x), b.y + Math.round(Math.sin(b.x / 14) * 4), '#0b0820')
    }
    bats = bats.filter(b => b.x > -60 && b.x < canvas.width + 60)
  }

  function drawMiner() {
    if (scene === tall || !miner) return
    const [x, floor] = [66 + left, 197 + drop]
    const age = pose ? pose.age++ : 0
    if (pose?.name === 'fall') {
      // Knocked flat, helmet toward the pit.
      const down = Math.min(1, age / 4)
      ctx.save()
      ctx.translate(x + 16, floor + 30 - Math.round(Math.sin(down * Math.PI) * 8))
      ctx.rotate(Math.round(down * 2) * Math.PI / 4)
      ctx.drawImage(art.miner, -16, down < 1 ? -28 : -16, 33, 30)
      ctx.restore()
      return
    }
    // A blast shoves it back a few steps.
    const shoved = pose?.name === 'flinch' ? [3, 7, 9, 10, 10, 9, 7, 5, 3, 1][age] ?? 0 : 0
    const jump = !pose ? 0 : pose.name === 'cheer' ? Math.round(Math.abs(Math.sin(age / 2.2)) * 7) : Math.max(0, 6 - Math.abs(age - 2) * 2)
    if (pose && age > (pose.name === 'cheer' ? 13 : 10)) pose = undefined
    const y = floor - jump
    const nod = tick % 26 < 13 ? 0 : 1
    ctx.drawImage(art.miner, 0, 20, 33, 10, x - shoved, y + 20, 33, 10)
    ctx.drawImage(art.miner, 0, 0, 33, 21, x - shoved - (shoved >> 2), y + nod, 33, 21)
    if (tick % 57 < 2 || shoved) dot(x - shoved - (shoved >> 2) + 12, y + 12 + nod, '#1b1430', 12, 4)
    if (shoved > 4) for (let k = 0; k < 4; k++) dot(x + 22 - k * 5, floor + 28 - age % 4 - (k & 1), '#b9aede', 2)
  }

  const golemX = () => Math.round(scene === tall ? canvas.width / 2 - 60
    : Math.min(document.querySelector('.frame')!.getBoundingClientRect().right * canvas.width / innerWidth - 6, canvas.width - 116))

  // The head waits beside the frame, or above it on a phone. Its eyes heat up as the strike comes closer.
  function drawBoss() {
    if (!boss || fallen !== undefined && fallen > 28) return
    const frame = document.querySelector('.frame')!.getBoundingClientRect()
    const x = golemX()
    const y = scene === tall ? Math.round(frame.top * canvas.height / innerHeight) - 62 : 84 + drop
    // It rears back, then throws its weight behind the fist.
    const lunge = blow === undefined ? tick % 40 < 20 ? 0 : 1 : [-3, -6, -7, 6, 8, 7, 5, 3, 1][blow] ?? 0
    if (blow !== undefined && ++blow > 9) blow = undefined
    // Pushed back, it reels away with its eyes shut for a moment.
    const shake = Math.min(recoil, 6)
    const heat = blow === undefined ? threat : 3
    if (recoil) recoil--
    if (fallen !== undefined) {
      fallen++
      const floor = canvas.height - 10
      for (const [k, { cut, x: px, y: py }] of pieces.entries()) {
        // The legs give way first, and the head comes down after them.
        const wait = 5 + (244 - py) / 48 + grain(k) * 2
        const t = Math.max(0, fallen - wait)
        const sink = Math.round(t * t * .95)
        const drift = Math.round((px - 60) * t * .05)
        ctx.drawImage(cut, x + drift + (fallen < 9 ? tick % 2 * 2 : 0), y - (py > 72 ? 11 : 0) + sink)
        const landed = t - Math.sqrt(Math.max(0, floor - y - py) / .95)
        if (scene === wide && landed > 0 && landed < 8) for (let n = 0; n < 9; n++)
          dot(x + px + drift + (n - 4) * (2 + landed), floor - landed * (6 - Math.abs(n - 4)) + landed * landed * .7,
            looks[depth].weather === 'embers' ? n % 2 ? '#ffe08a' : '#ff9632' : n % 2 ? '#a7a0c4' : '#605a8a', landed < 4 ? 3 : 2)
      }
      if (scene === wide) drawArm(x, y + fallen ** 2 * .5, false)
      // Light breaks out through the head first.
      if (fallen < 11) for (let n = 0; n < 7; n++) for (let k = 0; k < fallen * 7; k++) {
        const angle = n * .9 + .3
        const [px, py] = [60 + Math.cos(angle) * k + Math.sin(k / 3 + n * 2) * 3, 42 + Math.sin(angle) * k * .6 + Math.cos(k / 4 + n) * 2]
        if (px > 18 && px < 102 && py > 18 && py < (scene === tall ? 62 : 120)) dot(x + px + tick % 2 * 2, y + py, k > fallen * 7 - 9 ? '#fff3b0' : '#ff9a4a', k % 5 ? 1 : 2, 1)
      }
      return
    }
    ctx.drawImage(golem, 0, 73, 120, 171, x + (shake >> 1), y + 62 + (lunge >> 1), 120, 171)
    if (scene === wide && blow === undefined) drawArm(x + (shake >> 1), y + (lunge >> 1), threat > 2)
    // On a phone the tips of the horns would poke through the header.
    const cut = scene === tall ? 9 : 0
    ctx.drawImage(golem, 0, cut, 120, 72 - cut, x + shake, y + cut + lunge - (shake >> 1), 120, 72 - cut)
    if (recoil) for (let k = 0; k < 6; k++) dot(x + 20 + k * 16 + shake, y + 60 + (9 - recoil) ** 2 * .7 + k * 5 % 9, '#605a8a', 2 + k % 2)
    if (recoil > 5 || tick % 73 < 2 && heat < 3) return
    const [glow, hot] = [['#7a2c22', '#c4532f'], ['#f0652c', '#ffb04a'], ['#ff7a35', '#ffd070'], ['#ffb04a', '#fffbe0']][heat]
    const throb = heat > 1 && tick % 8 < 4 ? 1 : 0
    for (const [from, way] of [[30, 1], [89, -1]]) for (let k = 0; k < 19; k++) {
      const high = Math.min(heat ? 4 + heat : 3, 2 + (k >> 2) + (heat && 1)) + throb
      dot(x + shake + from + k * way, y + lunge + 52 - high, glow, 1, high + 1)
      if (k > 5 && k < 15) dot(x + shake + from + k * way, y + lunge + 53 - high, hot, 1, Math.max(1, high - 1))
    }
  }

  // Its near arm hangs until a strike is one dig away, then waits over the shoulder.
  function drawArm(x: number, y: number, raised: boolean) {
    ctx.drawImage(golem, 162, 0, 38, raised ? 74 : 98, x + 100, y + (raised ? 46 : 92), 38, raised ? 74 : 98)
    ctx.drawImage(golem, 120, 0, 40, 46, x + 98, y + (raised ? 14 : 176) - (raised ? tick >> 1 & 1 : 0), 40, 46)
  }

  // The region creeps over the board's frame.
  function drawTrim() {
    const frame = [...document.querySelectorAll('.frame')].map(f => f.getBoundingClientRect()).find(r => r.width)
    if (!frame) return
    const scale = canvas.height / innerHeight
    const [from, to] = [Math.round(frame.left * scale) + 1, Math.round(frame.right * scale) - 1]
    const [top, bottom] = [Math.round((frame.top - 4) * scale), Math.round((frame.bottom + 11) * scale) - 1]
    const { weather } = looks[depth]
    const [light, body, high, stem, tip, long] = trims[weather]
    for (let x = from; x < to; x++) {
      // Thick at the corners, thin along the middle.
      const corner = Math.max(0, 1 - Math.min(x - from, to - x) / 26)
      const round = Math.max(0, 2 - Math.min(x - from, to - x))
      const h = Math.round(high * (corner * .9 + .25) * (.35 + grain(weather === 'snow' ? x >> 2 : x) * .75))
      if (h) {
        dot(x, top - h + round, body, 1, h + 1)
        dot(x, top - h + round, light)
      }
      if (scene === tall || grain(x + 300) < .62 - corner * .3) continue
      const l = Math.round(long * (.3 + corner * .7) * grain(x + 70))
      const sway = weather === 'spores' || weather === 'drips' ? Math.round(Math.sin(tick / 9 + x)) : 0
      dot(x, bottom - round, stem, 1, l)
      if (l > 2) dot(x + sway, bottom - round + l, (tick + x * 7) % 40 < 34 ? tip : '#ffffff', 1, 2)
    }
  }

  function draw() {
    ctx.drawImage(still, 0, 0)
    const { weather } = looks[depth]
    if (weather === 'embers') drawLavaFalls()
    if (weather === 'spores') drawLimbs()
    drawVisitors()
    drawBoss()
    drawTrim()
    drawLamps()
    const shine = tick % 34
    const [gx, gy] = at(scene.glints[Math.floor(tick / 34) * 7 % scene.glints.length])
    if (shine < 8) {
      const size = shine < 2 || shine > 5 ? 0 : shine < 3 || shine > 4 ? 1 : 2
      sprite(ctx, star[size], gx - size, gy - size, '#ffffff')
    }
    drawMiner()
    drawWeather()
    drawBats()
  }

  let ready = false
  function refresh() {
    if (!ready) return
    paint()
    draw()
  }
  addEventListener('resize', refresh)
  // On a phone the frame grows with the zoomed board. Without animation nothing else redraws what stands on it.
  new ResizeObserver(() => {
    if (ready && calm.matches) draw()
  }).observe(document.querySelector('main .frame')!)
  void Promise.all(Object.values(art).map(img => img.decode())).then(() => {
    ready = true
    refresh()
    setInterval(() => {
      if (document.hidden || calm.matches) return
      tick++
      draw()
    }, 80)
  })

  return {
    // `stage` counts how close a boss is to striking, from 0 to 3, or is undefined without a boss.
    show(region: number, working: boolean, stage?: number) {
      const changed = depth !== region || miner !== working || boss !== (stage !== undefined) || fallen !== undefined
      depth = region
      miner = working
      boss = stage !== undefined
      threat = stage ?? 0
      fallen = undefined
      if (changed) pose = undefined
      if (changed || calm.matches) refresh()
    },
    miner(name: 'flinch' | 'cheer' | 'fall') { pose = { name, age: 0 } },
    // Returns where its shoulder and raised fist are on screen, if they are.
    strike() {
      blow = 0
      if (scene === tall) return
      const scale = innerHeight / canvas.height
      const x = golemX()
      return { shoulder: { x: (x + 114) * scale, y: (194 + drop) * scale }, fist: { x: (x + 118) * scale, y: (121 + drop) * scale }, rim: `hsl(${looks[depth].hues[0]} 85% 58%)` }
    },
    flare() { flare = 14 },
    recoil() { recoil = 9 },
    descend() {
      if (!calm.matches) canvas.animate([{ transform: 'scale(1.16) translateY(7%)' }, { transform: 'none' }], { duration: 640, easing: 'steps(10)' })
    },
    crumble() { fallen = 0 },
  }
}
