// Pixel effects over the board, kept for rare moments. Each one is drawn from its age alone, so none keeps state.

type Draw = (age: number) => void
type Spot = { x: number, y: number }
const rocks = ['#a4acd7', '#696fa0', '#535784', '#42456e']
const hide = ['#8682b2', '#443e68', '#2f2a4e', '#1a1730']
const flap = [
  ['#.........#', '##..#.#..##', '###.###.###', '.#########.', '...#####...'],
  ['....#.#....', '.##.###.##.', '###########', '##..###..##', '#....#....#'],
]
const image = (name: string) => Object.assign(new Image(), { src: `./assets/${name}.png` })
const ease = (t: number) => 1 - (1 - Math.min(1, t)) ** 3
// A fixed scatter: the same `n` always lands in the same place between `low` and `high`.
const spread = (n: number, low: number, high: number) => low + Math.abs(Math.sin(n * 127.1 + low * 3.7) * 43758.55 % 1) * (high - low)

export function createEffects(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')!
  const gem = image('gem')
  const stone = image('guardian')
  const shield = image('shield')
  const calm = matchMedia('(prefers-reduced-motion: reduce)')
  let running: { from: number, until: number, draw: Draw }[] = []
  let size = 3

  function frame(now: number) {
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    running = running.filter(e => now < e.until)
    for (const e of running) if (now >= e.from) e.draw(now - e.from)
    if (running.length) requestAnimationFrame(frame)
  }
  function play(length: number, draw: Draw, delay = 0) {
    if (calm.matches) return
    const now = performance.now()
    if (!running.length) {
      canvas.width = Math.ceil(innerWidth / size)
      canvas.height = Math.ceil(innerHeight / size)
      ctx.imageSmoothingEnabled = false
      requestAnimationFrame(frame)
    }
    running.push({ from: now + delay, until: now + delay + length, draw })
  }

  const box = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color
    ctx.fillRect(Math.round(x), Math.round(y), w, h)
  }
  function disc({ x, y }: Spot, r: number, color: string, hole = 0) {
    ctx.fillStyle = color
    for (let j = -Math.floor(r); j <= r; j++) {
      const w = Math.round(Math.sqrt(r * r - j * j))
      const gap = Math.abs(j) < hole ? Math.round(Math.sqrt(hole * hole - j * j)) : 0
      ctx.fillRect(Math.round(x) - w, Math.round(y) + j, w - gap, 1)
      ctx.fillRect(Math.round(x) + gap, Math.round(y) + j, w - gap, 1)
    }
  }
  const middle = (element: Element): Spot & { width: number } => {
    const r = element.getBoundingClientRect()
    return { x: (r.left + r.width / 2) / size, y: (r.top + r.height / 2) / size, width: r.width / size }
  }
  // A lump with its corners knocked off, lit from above.
  function boulder(x: number, y: number, w: number, n: number, colors = rocks) {
    const [lit, face, , dark] = n % 2 ? colors : [colors[1], colors[2], '', colors[3]]
    box(x + 1, y, w - 2, w, dark)
    box(x, y + 1, w, w - 2, dark)
    box(x + 1, y + 1, w - 2, w - 3, face)
    box(x + 1, y, w - 3, 1, lit)
    box(x, y + 1, 1, w >> 1, lit)
    if (w > 6) box(x + (n % 3) + 2, y + (w >> 1), w >> 2, 1, dark)
  }
  function chips(from: Spot, count: number, colors: string[], force = 1, delay = 0) {
    play(800, age => {
      const t = age / 1000
      for (let n = 0; n < count; n++) {
        const angle = spread(n + 1, -Math.PI, 0)
        const speed = spread(n + 5, 35, 95) * force
        if (age < spread(n + 9, 450, 800)) box(from.x + Math.cos(angle) * speed * t, from.y + Math.sin(angle) * speed * t + 190 * t * t, 1 + n % 3, 1 + n % 3, colors[n % colors.length])
      }
    }, delay)
  }
  function flash(element: Element, frames: Keyframe[], duration: number, delay = 0, fill: FillMode = 'none') {
    if (!calm.matches) element.animate(frames, { duration, delay, fill })
  }
  const jolt = (element: Element, y: number) => flash(element, [{ translate: `0 ${y}px` }, { translate: `0 ${-y / 2}px` }, { translate: '0 0' }], 180)

  return {
    // How long a fist takes to land. Its damage shows only then.
    impact: calm.matches ? 0 : 260,
    blast(tile: Element, frame: Element) {
      const c = middle(tile)
      play(620, age => {
        const w = c.width
        for (let n = 0; n < 9; n++) {
          const out = ease(age / 420) * w * spread(n + 2, .5, 1.5)
          const r = w * .55 * (1 - age / 620)
          if (age > 60 && r > .5) disc({ x: c.x + Math.cos(n * .9) * out, y: c.y + Math.sin(n * .9) * out - age / 90 }, r, n % 2 ? '#3a3352' : '#575070')
        }
        if (age < 320) disc(c, ease(age / 280) * w * 2.2, '#ff8f3c', ease(age / 280) * w * 2.2 - Math.max(1, 7 - age / 45))
        if (age < 260) for (let n = 0; n < 6; n++) disc({ x: c.x + Math.cos(n) * w * .5, y: c.y + Math.sin(n * 2.4) * w * .5 }, w * (.75 - age / 380), n % 2 ? '#ff9a3c' : '#e8542a')
        if (age < 200) disc(c, w * (1.1 - age / 260), age < 80 ? '#fffbe6' : '#ffd35a')
      })
      chips(c, 26, [...rocks, '#ffb347'], 1.2)
      jolt(frame, 5)
      // Scorched edges on the tiles around, fading out.
      play(1300, age => {
        const half = Math.round(c.width / 2)
        for (let n = 0; n < half * 24; n++) {
          const [side, out, along] = [n % 4, n % 3, spread(n, -half - 1, half + 1)]
          if (spread(n + 5, .2, 1) * 1300 < age) continue
          const [dx, dy] = side < 2 ? [along, (side ? 1 : -1) * (half + out)] : [(side > 2 ? 1 : -1) * (half + out), along]
          box(c.x + dx, c.y + dy, 1, 1, '#1a1024')
        }
      })
    },
    // What a hit cost rises from where it happened.
    cost(tile: Element, text: string) {
      const r = tile.getBoundingClientRect()
      const label = document.createElement('span')
      label.className = 'cost'
      label.innerHTML = text
      // It is up to 80px wide and rises by about 60px. All of that must stay on screen.
      label.style.left = Math.min(innerWidth - 44, Math.max(44, r.left + r.width / 2)) + 'px'
      label.style.top = Math.max(r.top, 64) + 'px'
      document.body.append(label)
      label.animate([{ translate: '-50% -20%', scale: .5 }, { translate: '-50% -110%', scale: 1.2, offset: .15 }, { translate: '-50% -125%', scale: 1, opacity: 1, offset: .8 }, { translate: '-50% -150%', opacity: 0 }], { duration: calm.matches ? 1 : 1000, delay: calm.matches ? 0 : 130, fill: 'backwards' }).onfinish = () => label.remove()
    },
    // The blast flattens against the shield, which then falls apart.
    shield(tile: Element) {
      const c = middle(tile)
      const w = c.width
      play(520, age => {
        const r = w * (age < 70 ? 1.35 : 1.1)
        // Fire flattened along the inside of the dome.
        if (age < 300) for (let n = 0; n < 9; n++) {
          const out = Math.min(r - w * .3, age / 7)
          disc({ x: c.x + Math.cos(n * .7) * out, y: c.y + Math.sin(n * .7) * out }, w * (.34 - age / 1300), n % 3 ? age < 150 ? '#ffd35a' : '#ff9a3c' : '#e8542a')
        }
        if (age > 380) return
        disc(c, r, '#2f8fc4', r - 3)
        disc(c, r - 1, age < 140 ? '#eaffff' : '#59dff2', r - 2)
        // Facets, then cracks where the dome gives way.
        for (let n = 0; n < 6; n++) {
          const angle = n * Math.PI / 3 + .3
          for (let k = r * .55; k < r; k++) box(c.x + Math.cos(angle) * k, c.y + Math.sin(angle) * k, 1, 1, '#8fefff')
          if (age > 240) for (let k = 0; k < r * Math.min(1, (age - 240) / 90); k++) box(c.x + Math.cos(angle + .5) * k + Math.sin(k) * 1.4, c.y + Math.sin(angle + .5) * k, 1, 1, '#ffffff')
        }
        ctx.drawImage(shield, Math.round(c.x - 7), Math.round(c.y - r - 18 - Math.min(4, age / 30)), 14, 15)
      })
      chips(c, 16, ['#59dff2', '#b8fbff', '#2f8fc4'], .8, 340)
    },
    // Sparks run from the chord to the countdown it pushed back. `landed` runs as each arrives.
    pushBack(tile: Element, pips: Element[], landed: (count: number) => void) {
      const from = middle(tile)
      for (const [k, pip] of pips.entries()) {
        const to = middle(pip)
        for (let n = 0; n < 9; n++) play(330, age => {
          const t = age / 330
          const bow = Math.sin(t * Math.PI) * (k % 2 ? 14 : -14)
          box(from.x + (to.x - from.x) * t + bow, from.y + (to.y - from.y) * t * t, n < 2 ? 3 : n < 5 ? 2 : 1, n < 2 ? 3 : n < 5 ? 2 : 1, n < 2 ? '#ffffff' : '#59f0e6')
        }, k * 130 + n * 16)
        flash(pip, [{ background: '#131427', scale: 1 }, { background: '#fff', scale: 1.9, offset: .01 }, { background: '#59f0e6', scale: 1.3, offset: .4 }, { scale: 1 }], 480, 320 + k * 130, 'backwards')
        chips(to, 6, ['#59f0e6', '#ffffff'], .5, 330 + k * 130)
        setTimeout(landed, calm.matches ? 0 : 330 + k * 130, k + 1)
      }
    },
    // The guardian's fist comes down on the board.
    strike(board: Element, frame: Element, blocked: boolean, arm?: { shoulder: Spot, fist: Spot, rim: string }) {
      const c = middle(board)
      const rest = c.y - 6
      // It swings in from the guardian beside the board, or around the edge of a phone.
      const edge = { x: frame.getBoundingClientRect().right + 30, y: c.y * size - 114 }
      const [from, start] = [arm?.shoulder ?? edge, arm?.fist ?? edge].map(({ x, y }) => ({ x: x / size, y: y / size }))
      play(890, time => {
        const t = Math.min(1, time / 260)
        const back = Math.max(0, time - 560) / 330
        // It drops below the chin first, then drives across.
        const out = t * t - back * back
        const x = start.x + (c.x - start.x) * out
        const y = start.y + (rest - start.y) * (arm ? Math.min(1, out * 4) : out)
        const age = time - 130
        if (age > 130 && age < 640) for (let n = 0; n < 9; n++) {
          const angle = n * .7 + .2
          const reach = Math.min(1, (age - 130) / 110) * spread(n + 3, 16, 34)
          for (let k = 12; k < reach; k++) box(c.x + Math.cos(angle) * k + Math.round(Math.sin(k / 3 + n) * 2), c.y + 14 + Math.sin(angle) * k * .8, 1, 1, blocked ? '#59dff2' : age < 330 ? '#fff0c0' : '#ff7a4a')
        }
        if (age > 130 && age < 380) {
          const r = ease((age - 130) / 250) * 40
          disc({ x: c.x, y: c.y + 14 }, r, blocked ? '#59dff2' : '#ffae6a', r - Math.max(1, 4 - age / 95))
        }
        // The arm, cut from the same rock as the body, thicker toward the shoulder.
        const [dx, dy] = [from.x - x, from.y - y + 8]
        const flat = Math.abs(dx) > Math.abs(dy)
        const long = Math.round(Math.max(Math.abs(dx), Math.abs(dy)))
        for (let k = 0; k < long; k++) {
          const w = Math.round(Math.min(30, 20 + k / 8) * Math.hypot(dx, dy) / long)
          const [ax, ay] = [Math.round(x + dx * k / long - (flat ? 0 : w / 2)), Math.round(y - 8 + dy * k / long - (flat ? w / 2 : 0))]
          box(ax - (flat ? 0 : 1), ay - (flat ? 1 : 0), flat ? 1 : w + 2, flat ? w + 2 : 1, '#120f24')
          ctx.drawImage(stone, 24 + (flat ? k % 76 : 0), 112 + (flat ? 0 : k % 40), flat ? 1 : w, flat ? w : 1, ax, ay, flat ? 1 : w, flat ? w : 1)
          box(ax, ay, 1, 1, arm?.rim ?? hide[0])
        }
        // The shoulder stone caps the joint.
        if (arm) for (let j = -15; j <= 15; j++) {
          const w = Math.round(Math.sqrt(230 - j * j))
          ctx.drawImage(stone, 60 - w, 130 + j, w * 2, 1, Math.round(from.x) - w - 4, Math.round(from.y) + j, w * 2, 1)
          box(from.x + w - 5, from.y + j, 1, 1, arm.rim)
        }
        ctx.drawImage(stone, 120, 0, 40, 46, Math.round(x - 20), Math.round(y - 22), 40, 46)
      })
      chips({ x: c.x, y: c.y + 16 }, 26, blocked ? ['#59dff2', '#b8fbff'] : rocks, 1.2, 260)
      if (!calm.matches) setTimeout(() => jolt(frame, blocked ? 4 : 11), 260)
    },
    // Opening a big cavern wakes whatever slept there.
    bats(tile: Element) {
      const c = middle(tile)
      const way = c.x * 2 > canvas.width ? 1 : -1
      play(1200, age => {
        for (let n = 0; n < 7; n++) {
          const t = (age - 60 - n * 35) / 1000
          if (t < 0) continue
          const x = c.x + (n - 3) * t * 70 + way * t * t * 160
          const y = c.y - t * spread(n + 4, 260, 360) - t * t * 160 + Math.cos(t * 13 + n) * 4
          const rows = flap[Math.floor(age / 85 + n) % 2]
          for (const [color, dy] of [['#b3a2ea', -1], ['#1a1336', 0]] as const) for (const [j, row] of rows.entries())
            for (const [i, ch] of [...row].entries()) if (ch === '#') box(x + i - 5, y + j + dy, 1, 1, color)
          box(x - 1, y + 2, 1, 1, '#ff6d6d')
          box(x + 1, y + 2, 1, 1, '#ff6d6d')
        }
      })
    },
    // Glints run over the mines left behind, and crystals fly to the vault. `landed` runs as each arrives, with the share paid so far.
    clear(tiles: Element[], vault: Element, crystals: number, landed: (share: number) => void, delay = 0) {
      const to = middle(vault)
      const from = tiles.map(middle)
      for (const [k, c] of from.entries()) play(260, age => {
        const r = age < 130 ? age / 26 : (260 - age) / 26
        box(c.x - r, c.y, r * 2 + 1, 1, '#fff6c0')
        box(c.x, c.y - r, 1, r * 2 + 1, '#fff6c0')
      }, delay + k * 18)
      const count = calm.matches ? 0 : Math.min(crystals, 16)
      if (count) landed(0)
      for (let n = 0; n < count; n++) {
        const start = delay + 60 + n * 16
        const c = from[n * 5 % from.length]
        play(480, age => {
          const t = age / 480
          const x = c.x + (to.x - c.x) * t * t
          const y = c.y + (to.y - c.y) * t * t - Math.sin(t * Math.PI) * 22
          ctx.drawImage(gem, Math.round(x - 5), Math.round(y - 5), 10, 10)
        }, start)
        setTimeout(landed, start + 480, (n + 1) / count)
        flash(vault, [{ filter: 'brightness(1.6)', scale: 1.07 }, { filter: 'none', scale: 1 }], 110, start + 480)
      }
    },
    // On a phone, what is left of the guardian tumbles past the frame.
    rubble(frame: Element) {
      if (innerWidth > innerHeight * .8) return
      const r = frame.getBoundingClientRect()
      play(1300, age => {
        for (let n = 0; n < 18; n++) {
          const t = (age - spread(n + 1, 0, 350)) / 1000
          if (t < 0) continue
          const w = 4 + n % 4 * 2
          const side = n % 2 ? 1 : -1
          const x = (r.left + r.width / 2 + side * r.width * Math.min(.5, spread(n + 3, .1, .3) + t * .5)) / size
          boulder(x, r.top / size - 14 - Math.sin(Math.min(1, t * 3) * Math.PI) * 9 + (x * size < r.left + 14 || x * size > r.right - 14 ? 420 * (t - .3) ** 2 : 0), w, n, hide)
        }
      }, 720)
    },
    // Rocks come down over everything.
    collapse(length: number) {
      play(length, age => {
        for (let n = 0; n < 46; n++) {
          const t = (age - spread(n + 1, 0, length * .6)) / 1000
          if (t < 0) continue
          const w = 3 + n % 5 * 2
          const x = spread(n + 60, 0, canvas.width)
          const y = -12 + 330 * t * t + 40 * t
          boulder(x, y, w, n)
        }
      })
    },
    lose(hearts: Element) {
      flash(hearts, [{ filter: 'brightness(3)', translate: '-4px 0' }, { translate: '4px 0' }, { filter: 'brightness(1.6)', translate: '-2px 0' }, { filter: 'none', translate: '0 0' }], 420)
    },
  }
}
