import { attack, bigChord, blocked, capacity, coreFloors, depthOf, hazardAt, instrumentsAt, isBoss, oxygenCost, payout, progression, strikeDelay, strikeInterval, wound, type Progress } from './progression.ts'
import { around, cleared, generate, mine, random, reveal, solve, type Board } from './board.ts'

export const tools = {
  scanner: { name: 'Echo Lens', cost: 0, text: 'Scan one safe tile each floor.', icon: 'scan' },
  helmet: { name: 'Iron Helm', cost: 15, text: 'Block one blast every five floors. Refreshes at each new depth.', icon: 'shield' },
  compass: { name: 'Lodestone', cost: 30, text: 'Mark three hidden mines at the start of each floor.', icon: 'mark' },
}
export type Tool = keyof typeof tools
export const cards = {
  armor: ['Blast', 'Blast Plating', 'Block the first blast on every even floor.', 'shield'],
  wave: ['Blast', 'Shockwave', 'Blasts uncover all adjacent safe, unflagged tiles.', 'mine'],
  pay: ['Blast', 'Hazard Pay', 'Earn 1 extra crystal on each blast bounty.', 'gem'],
  sparks: ['Blast', 'Twin Fuses', 'The first blast each floor marks two hidden mines.', 'mark'],
  patch: ['Blast', 'Second Wind', 'Heal 1 heart every third blast you survive, including blocked hits.', 'heart'],
  spot: ['Precision', 'Spotter', 'Your first successful chord each floor marks a mine beside an open clue, if available.', 'mark'],
  insurance: ['Precision', 'Safety Net', 'Once per run, block a chord blast if no shield remains.', 'shield'],
  combo: ['Precision', 'Double Tap', 'Earn 1 extra crystal for clearing with at least two successful chords.', 'gem'],
  echo: ['Precision', 'Aftershock', 'Your first successful chord each floor uncovers an extra safe tile.', 'pick'],
  triple: ['Precision', 'Triangulate', 'Your third successful chord each floor marks a hidden mine.', 'flag'],
  lens: ['Scout', 'Spare Lens', 'Gain one extra scan each floor, with any starting tool.', 'scan'],
  life: ['Scout', 'Big Heart', 'Gain one max heart and heal 1 heart immediately.', 'heart'],
  pulse: ['Scout', 'Sonar', 'Uncover a bonus safe tile after digging 12 safe tiles each floor. Also cancels the first guardian strike each board.', 'scan'],
  clean: ['Scout', 'Clean Sweep', 'Earn 1 extra crystal for each floor cleared without losing health.', 'gem'],
  light: ['Scout', 'Headlamp', 'Start each floor with two extra safe digs.', 'pick'],
} as const
export type Card = keyof typeof cards
const stackable: Card[] = ['pay', 'sparks', 'combo', 'echo', 'triple', 'lens', 'life', 'pulse', 'clean', 'light']
export const maxRank = (card: Card) => stackable.includes(card) ? 3 : 1
export const rank = (r: Run, card: Card) => r.owned.filter(c => c === card).length

const drafts = (floor: number) => floor <= 3 || floor % 5 === 3

// One stop at the start of each depth, with the cards a walker would have drafted on the way.
export const stops = Array.from({ length: 10 }, (_, i) => {
  const floor = 6 + i * 5
  const picks = Array.from({ length: floor - 1 }, (_, i) => i + 1).filter(drafts).length
  return { floor, cost: 20 * (i + 1), picks }
})

const regions = [
  { until: 10, name: 'Crystal Hollow' },
  { until: 15, name: 'Deep Caverns' },
  { until: 20, name: 'Abandoned Mines' },
  { until: 30, name: 'Frozen Depths' },
  { until: 40, name: 'Magma Chambers' },
  { until: 45, name: 'The Abyss' },
  { until: 55, name: 'The Core' },
  { until: Infinity, name: 'Endless Dark' },
]
export function region(floor: number) {
  const index = regions.findIndex(r => floor <= r.until)
  return { index, name: regions[index].name }
}

export const reward = (floor: number) => 1 + depthOf(floor)
export const stash = (floor: number) => 2 + depthOf(floor)

type Phase = 'idle' | 'lift' | 'checkpoint' | 'play' | 'draft' | 'camp' | 'next' | 'won' | 'lost'
export const audioModes = ['arcade', 'lantern2', 'ambience'] as const
export type Run = ReturnType<typeof newRun>
export type Profile = {
  meta: Progress,
  repaired: number[], deepest: number, cleared: number,
  bank: number, best: number, unlocked: Tool[], tool: Tool, run: Run
  audio: { background: number, effects: number, mode: typeof audioModes[number], haptics: boolean }
}

export function repair(p: Profile, floor: number) {
  const stop = stops.find(s => s.floor === floor)
  if (!stop || blocked(p.meta, floor) || p.cleared < floor - 1 || p.bank < stop.cost || p.repaired.includes(floor)) return false
  p.bank -= stop.cost
  p.repaired.push(floor)
  return true
}

// Clues each instrument has to restore on a floor.
export const hiddenClues = (floor: number) => (floor > 20 ? 6 : 2) + Number(isBoss(floor))

// Use a separate stream so equipment never changes board generation or drafts.
function obscure(board: Board, floor: number, seed: number) {
  const tools = instrumentsAt(floor)
  let mask: Record<number,number> = {}
  if (!tools.length) return mask
  const rng = { seed }
  const numbers = board.cells.flatMap((n,i) => n > 0 && !board.shapes[i] ? [i] : [])
  const opening = numbers.filter(i => board.cover[i] === 'open')
  const count = hiddenClues(floor)
  // Show the rule immediately and favour clues that matter for deduction.
  for (let attempt = 0; attempt < 8; attempt++) {
    mask = {}
    const pool = [...numbers]
    const first = opening[random(rng,opening.length)]
    for (let k = 0; k < count * tools.length && pool.length; k++) {
      const index = k === 0 ? pool.indexOf(first) : random(rng,pool.length)
      const [i] = pool.splice(index,1)
      mask[i] = tools[k % tools.length].floor
    }
    if (!solve(board, mask).cleared) break
  }
  return mask
}

function floorState(floor: number, meta: Progress, board: Board, seed: number) {
  const partial = obscure(board,floor,seed)
  return { floor, ...board, partial, spent: {} as Record<number,number>, air: capacity(meta), actions: 0,
    strikeIn: strikeInterval(floor), strikes: 0, hurt: false, notice: '', chords: 0, dug: 0, hits: 0, paid: false, reward: 0 }
}

export function charges(p: Profile, tool: number) {
  return 3 * (p.meta.gear[tool] ?? 0) - (p.run.spent[tool] ?? 0)
}

export function reading(p: Profile, i: number) {
  const r = p.run
  const tool = r.partial[i]
  if (!tool || r.cover[i] !== 'open' || p.meta.gear[tool] === 3) return
  if (tool === 10) return { tool, text: '?', label: 'Hidden number' }
  const high = Math.ceil(r.cells[i] / 2) * 2
  return { tool, text: `${high-1}–${high}`, label: `${high-1} or ${high} mines` }
}

export function restoreClue(p: Profile, i: number) {
  const clue = reading(p,i)
  if (p.run.phase !== 'play' || !clue || charges(p,clue.tool) <= 0) return false
  const spent = p.run.spent
  spent[clue.tool] = (spent[clue.tool] ?? 0) + 1
  delete p.run.partial[i]
  return true
}

function newRun(meta: Progress, tool: Tool, seed: number, start = 1, picks = 0, owned: Card[] = []) {
  const rng = { seed }
  const board = generate(rng, start)
  const max = 3 + (meta.levels.health ?? 0) + owned.filter(card => card === 'life').length
  const run = {
    ...floorState(start, meta, board, rng.seed), start, picks, ...rng, tool, hp: max, max, haul: 0,
    banked: 0, revives: meta.levels.revives ?? 0, rerolls: meta.levels.rerolls ?? 0,
    scans: Number(tool === 'scanner'), regionShield: tool === 'helmet',
    floorShield: false, insured: owned.includes('insurance'), survived: 0, phase: 'play' as Phase,
    owned, offers: [] as Card[],
  }
  if (picks) {
    run.phase = 'lift'
    run.offers = draft(run)
  } else prepare(run, meta)
  return run
}

// Saves from before Shuffle was removed go back to the default track.
// Saves from before haptics turn them on.
// Saves from before shaped clues: fractured clues turn exact, and the Surveyor becomes the rope with its extra ranks repaid.
export function restore(p: Profile) {
  const { run, meta, audio } = p
  if (!audioModes.includes(audio.mode)) audio.mode = 'arcade'
  audio.haptics ??= true
  if (run.shapes) return p
  run.shapes = {}
  for (const [i, tool] of Object.entries(run.partial)) if (tool === 20) delete run.partial[Number(i)]
  p.bank += [0, 0, 75, 195][meta.gear[20] ?? 0]
  if (meta.gear[20]) meta.gear[20] = 1
  return p
}

export function newProfile(seed: number): Profile {
  const meta = progression()
  return {
    meta,
    bank: 0, best: 0, deepest: 1, cleared: 0, repaired: [],
    unlocked: ['scanner'], tool: 'scanner', audio: { background: 55, effects: 80, mode: 'arcade', haptics: true }, run: newRun(meta, 'scanner', seed),
  }
}

type SandboxSettings = {
  floor: number, seed: number, tool: Tool, owned: Card[], health: number,
  bank: number, allStops: boolean, meta?: Progress, air?: number
}

export function sandboxProfile(base: Profile, settings: SandboxSettings) {
  const { floor, seed, tool, owned, health, bank, allStops } = settings
  const meta = structuredClone(settings.meta ?? base.meta)
  const run = newRun(meta, tool, seed, floor, 0, owned)
  if (settings.air !== undefined) run.air = Math.min(capacity(meta), settings.air)
  if (health) run.hp = Math.min(health, run.max)
  const profile: Profile = {
    ...base, audio: { ...base.audio }, meta, run, tool, bank, unlocked: Object.keys(tools) as Tool[],
    deepest: Math.max(floor, base.deepest),
    repaired: allStops ? stops.map(s => s.floor) : [...base.repaired],
  }
  settle(profile)
  return profile
}

export function startRun(p: Profile, floor: number, seed: number) {
  const stop = stops.find(s => s.floor === floor)
  if (floor !== 1 && (!stop || blocked(p.meta, floor) || !p.repaired.includes(floor))) return false
  // Abandoning a run pays what dying would.
  if (!['idle','won','lost'].includes(p.run.phase)) finish(p, 'lost')
  p.run = newRun(p.meta, p.tool, seed, floor, (stop?.picks ?? 0) + (p.meta.levels.start ?? 0))
  p.deepest = Math.max(p.deepest, floor)
  return true
}

export const damage = (floor: number) => Math.max(1, Math.floor(depthOf(floor) / 2)) + Number(isBoss(floor))
export const bounty = (r: Run) => 1 + rank(r, 'pay')

function target(r: Run, eligible: (i: number) => boolean) {
  const pool = r.cells.flatMap((_, i) => r.cover[i] === 'closed' && eligible(i) ? [i] : [])
  if (pool.length) return pool[random(r, pool.length)]
}

function mark(r: Run, frontier = false) {
  const i = target(r, i => r.cells[i] === mine && (!frontier ||
    around(r, i).some(j => r.cover[j] === 'open' && r.cells[j] > 0)))
  if (i !== undefined) r.cover[i] = 'mark'
}

function safe(r: Run) {
  const i = target(r, i => r.cells[i] !== mine)
  if (i === undefined) return false
  reveal(r, i)
  return true
}

function draft(r: Run): Card[] {
  const pool = (Object.keys(cards) as Card[]).filter(key =>
    rank(r, key) < maxRank(key))
  if (pool.length < 3) return []
  const offers: Card[] = []
  for (const family of ['Blast', 'Precision', 'Scout']) {
    const familyCards = pool.filter(key => cards[key][0] === family)
    const fresh = familyCards.filter(key => !r.owned.includes(key))
    const choices = fresh.length ? fresh : familyCards
    if (choices.length) offers.push(choices[random(r, choices.length)])
  }
  while (offers.length < 3) {
    const choices = pool.filter(key => !offers.includes(key))
    offers.push(choices[random(r, choices.length)])
  }
  return offers
}

export function reroll(r: Run) {
  if (!r.rerolls || (r.phase !== 'draft' && r.phase !== 'lift')) return
  const previous = r.offers
  const pool = (Object.keys(cards) as Card[]).filter(key => rank(r,key) < maxRank(key) && !previous.includes(key))
  if (!pool.length) return
  const offers: Card[] = []
  while (pool.length && offers.length < 3) offers.push(...pool.splice(random(r,pool.length),1))
  r.offers = [...offers,...previous].slice(0,3)
  r.rerolls--
}

function finish(p: Profile, outcome: 'won' | 'lost') {
  p.run.phase = outcome
  p.run.banked = payout(p, outcome)
  p.bank += p.run.banked
  if (outcome === 'won') p.best = Math.max(p.best, p.run.banked)
}

function settle(p: Profile) {
  const r = p.run
  if (r.hp <= 0) return finish(p, 'lost')
  if (!cleared(r)) return
  const hazard = hazardAt(p.meta, r.floor)
  if (hazard?.hit) {
    wound(r, 1, hazard.name)
    if (!r.hp) return finish(p, 'lost')
  }
  if (coreFloors.includes(r.floor) && !p.meta.cores.includes(r.floor)) p.meta.cores.push(r.floor)
  p.cleared = Math.max(p.cleared, r.floor)
  r.reward = reward(r.floor) + (r.hurt ? 0 : rank(r, 'clean')) + (r.chords >= 2 ? rank(r, 'combo') : 0)
  r.haul += r.reward
  if (isBoss(r.floor)) r.phase = 'checkpoint'
  else if (isBoss(r.floor + 1)) r.phase = 'camp'
  else {
    if (drafts(r.floor)) r.offers = draft(r)
    r.phase = r.offers.length ? 'draft' : 'next'
  }
}

function prepare(r: Run, meta: Progress) {
  r.phase = 'play'
  r.scans = Number(r.tool === 'scanner') + rank(r, 'lens') + (meta.levels.scans ?? 0)
  r.floorShield = r.owned.includes('armor') && r.floor % 2 === 0
  if (r.floor % 5 === 1) r.regionShield = r.tool === 'helmet'
  if (r.tool === 'compass') for (let i = 0; i < 3; i++) mark(r)
  for (let i = 0; i < rank(r, 'light') * 2; i++) safe(r)
}

export function advance(p: Profile, choice: Card | 'rest' | 'stash' | 'next' | 'return') {
  const r = p.run
  if (r.phase === 'checkpoint') {
    if (choice === 'return') return finish(p, 'won')
    if (choice !== 'next' || blocked(p.meta, r.floor + 1)) return
  } else if (r.phase === 'draft' || r.phase === 'lift') {
    const card = r.offers.find(key => key === choice)
    if (!card) return
    r.owned.push(card)
    if (card === 'life') { r.hp++; r.max++ }
    if (card === 'insurance') r.insured = true
    r.offers = []
    if (r.phase === 'lift') {
      if (--r.picks > 0) r.offers = draft(r)
      else {
        prepare(r, p.meta)
        settle(p)
      }
      return
    }
  } else if (r.phase === 'camp') {
    if (choice === 'rest' && r.hp < r.max) r.hp++
    else if (choice === 'stash') r.haul += stash(r.floor)
    else return
  } else if (r.phase !== 'next' || choice !== 'next') return

  const floor = r.floor + 1
  const board = generate(r, floor)
  Object.assign(r, floorState(floor, p.meta, board, r.seed))
  p.deepest = Math.max(p.deepest, floor)
  prepare(r, p.meta)
  settle(p)
}

function blast(r: Run, i: number, chord: boolean) {
  const blocked = r.floorShield || r.regionShield || (chord && r.insured)
  if (r.floorShield) r.floorShield = false
  else if (r.regionShield) r.regionShield = false
  else if (chord && r.insured) r.insured = false
  else {
    wound(r, damage(r.floor), 'Mine hit')
    if (!r.hp) return 'Mine hit'
    if (!r.paid) r.haul += bounty(r)
    r.paid = true
  }
  r.hits++
  if (r.owned.includes('wave')) {
    for (const j of around(r, i)) if (r.cells[j] !== mine) reveal(r, j)
  }
  if (r.hits === 1) for (let n = 0; n < rank(r, 'sparks') * 2; n++) mark(r)
  if (r.owned.includes('patch') && ++r.survived % 3 === 0) r.hp = Math.min(r.max, r.hp + 1)
  return blocked ? 'Blast blocked' : 'Mine hit'
}

export function flag(r: Run, i: number) {
  if (r.phase === 'play' && r.cover[i] !== 'open') r.cover[i] = r.cover[i] === 'closed' ? 'flag' : 'closed'
}

export function scan(p: Profile) {
  const r = p.run
  if (r.phase !== 'play' || !r.scans || !safe(r)) return false
  r.scans--
  settle(p)
  return true
}

export function chordTargets(board: Board, i: number) {
  const adjacent = around(board, i)
  const known = adjacent.filter(j => board.cover[j] !== 'closed' &&
    (board.cover[j] !== 'open' || board.cells[j] === mine))
  return board.cells[i] === known.length ? adjacent.filter(j => board.cover[j] === 'closed') : []
}

export function dig(p: Profile, i: number) {
  const r = p.run
  if (r.phase !== 'play' || ['mark', 'flag'].includes(r.cover[i])) return ''
  if (reading(p,i)) return ''
  const chord = r.cover[i] === 'open'
  const targets = chord ? chordTargets(r, i) : [i]
  if (!targets.length) return ''
  r.notice = ''
  const cost = oxygenCost(p)
  if (r.air < cost) {
    wound(r, 1, 'Out of oxygen')
    if (!r.hp) {
      finish(p, 'lost')
      return r.notice
    }
    r.air += 5
  }
  r.air -= cost
  r.actions++
  const before = r.dug
  let hit = ''
  for (const j of targets) {
    if (r.cells[j] === mine) {
      reveal(r, j)
      hit = blast(r, j, chord)
      break
    }
    r.dug += reveal(r, j)
  }
  const opened = r.dug - before
  if (chord && !hit && opened) {
    r.chords++
    if (r.chords === 1 && r.owned.includes('spot')) mark(r, true)
    if (r.chords === 1) for (let n = 0; n < rank(r, 'echo'); n++) safe(r)
    if (r.chords === 3) for (let n = 0; n < rank(r, 'triple'); n++) mark(r)
  }
  if (r.hp && before < 12 && r.dug >= 12) {
    for (let n = 0; n < rank(r, 'pulse'); n++) safe(r)
  }
  const strike = attack(p)
  if (r.hp && strike) {
    r.strikeIn--
    if (chord && !hit && opened >= bigChord) r.strikeIn = Math.min(strike.interval, r.strikeIn + strikeDelay)
    if (!r.strikeIn) {
      if (!r.strikes && r.owned.includes('pulse')) r.notice ||= 'Sonar blocked the strike'
      else wound(r, strike.damage, 'Guardian strike')
      r.strikes++
      r.strikeIn = strike.interval
    }
  }
  settle(p)
  return r.notice || hit
}
