import { attack, blocked, capacity, coreFloors, hazardAt, oxygenCost, payout, progression, wound, type Progress } from './progression.ts'
import { around, cleared, generate, mine, random, reveal, type Board } from './board.ts'

export const tools = {
  scanner: { name: 'Echo Lens', cost: 0, text: 'Scan one safe tile each floor.', icon: 'scan' },
  helmet: { name: 'Iron Helm', cost: 15, text: 'Block one blast every five floors. Refreshes on floors 6, 11, 16 and so on.', icon: 'shield' },
  compass: { name: 'Lodestone', cost: 30, text: 'Mark one hidden mine at the start of each floor.', icon: 'mark' },
}
export type Tool = keyof typeof tools
export const cards = {
  armor: ['Blast', 'Blast Plating', 'Block the first blast on every even floor.', 'shield'],
  wave: ['Blast', 'Shockwave', 'Blasts uncover all adjacent safe, unflagged tiles.', 'mine'],
  pay: ['Blast', 'Hazard Pay', 'Earn 2 extra crystals on each blast bounty.', 'gem'],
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

export const stops = Array.from({ length: 15 }, (_, i) => ({
  floor: 11 + i * 10, cost: 15 * (i + 1), picks: Math.min(10, (i + 1) * 2),
}))
export function region(floor: number) {
  if (floor <= 20) return 'Crystal Hollow'
  if (floor <= 40) return 'Deep Caverns'
  if (floor <= 60) return 'Abandoned Mines'
  if (floor <= 80) return 'Frozen Depths'
  if (floor <= 100) return 'Magma Chambers'
  if (floor <= 125) return 'The Abyss'
  if (floor <= 150) return 'The Core'
  return 'Endless Dark'
}

type Phase = 'idle' | 'second' | 'lift' | 'checkpoint' | 'play' | 'draft' | 'camp' | 'next' | 'won' | 'lost'
export type Run = ReturnType<typeof newRun>
export type Profile = {
  meta: Progress,
  repaired: number[], deepest: number, cleared: number,
  bank: number, best: number, unlocked: Tool[], tool: Tool, muted: boolean, run: Run
}

// Preserve old boards and credit gates already passed before equipment existed.
export function restore(p: Profile) {
  const r = p.run
  r.width ??= 9
  r.start ??= 1
  r.picks ??= 0
  p.repaired ??= []
  const won = p.best > 0 || r.phase === 'won'
  p.deepest ??= Math.max(r.floor, won ? 10 : 1)
  p.cleared ??= Math.max(won ? 10 : 0, r.floor - Number(['play','lost'].includes(r.phase)))
  const reached = Math.max(p.deepest, p.cleared + 1, ...p.repaired)
  p.meta ??= progression(reached)
  r.air ??= capacity(p.meta)
  r.actions ??= 0
  r.revives ??= 0
  r.rerolls ??= 0
  r.second ??= false
  r.hurt ??= r.paid
  r.notice ??= ''
  r.banked ??= r.haul
  return p
}

export function repair(p: Profile, floor: number) {
  const stop = stops.find(s => s.floor === floor)
  if (!stop || blocked(p.meta, floor) || p.cleared < floor - 1 || p.bank < stop.cost || p.repaired.includes(floor)) return false
  p.bank -= stop.cost
  p.repaired.push(floor)
  return true
}

function floorState(floor: number, meta: Progress) {
  return { floor, air: capacity(meta), actions: 0, second: false, hurt: false, notice: '', chords: 0, dug: 0, hits: 0, paid: false, reward: 0 }
}

function newRun(meta: Progress, tool: Tool, seed: number, start = 1, picks = 0, owned: Card[] = []) {
  const rng = { seed }
  const board = generate(rng, start)
  const max = 3 + (meta.levels.health ?? 0) + owned.filter(card => card === 'life').length
  const run = {
    ...floorState(start, meta), start, picks, ...board, ...rng, tool, hp: max, max, haul: 0,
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

export function newProfile(seed: number): Profile {
  const meta = progression()
  return {
    meta,
    bank: 0, best: 0, deepest: 1, cleared: 0, repaired: [],
    unlocked: ['scanner'], tool: 'scanner', muted: false, run: newRun(meta, 'scanner', seed),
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
    ...base, meta, run, tool, bank, unlocked: Object.keys(tools) as Tool[],
    deepest: Math.max(floor, base.deepest),
    repaired: allStops ? stops.map(s => s.floor) : [...base.repaired],
  }
  settle(profile)
  return profile
}

export function startRun(p: Profile, floor: number, seed: number) {
  const stop = stops.find(s => s.floor === floor)
  if (floor !== 1 && (!stop || blocked(p.meta, floor) || !p.repaired.includes(floor))) return false
  p.run = newRun(p.meta, p.tool, seed, floor, (stop?.picks ?? 0) + (p.meta.levels.start ?? 0))
  p.deepest = Math.max(p.deepest, floor)
  return true
}

export const damage = (r: Run) => r.floor === 5 || r.floor % 10 === 0 ? 2 : 1
export const bounty = (r: Run) => damage(r) * 2 + 2 * rank(r, 'pay')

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
  p.run.banked = payout(p)
  p.bank += p.run.banked
  if (outcome === 'won') p.best = Math.max(p.best, p.run.banked)
}

function settle(p: Profile) {
  const r = p.run
  if (r.hp <= 0) return finish(p, 'lost')
  if (!cleared(r)) return
  if (r.floor === 30 && !r.second) {
    r.phase = 'second'
    return
  }
  const hazard = hazardAt(p.meta, r.floor)
  if (hazard?.hit) {
    wound(r, 1, hazard.name)
    if (!r.hp) return finish(p, 'lost')
  }
  if (coreFloors.includes(r.floor) && !p.meta.cores.includes(r.floor)) p.meta.cores.push(r.floor)
  p.cleared = Math.max(p.cleared, r.floor)
  r.reward = 1 + (r.hurt ? 0 : rank(r, 'clean')) + (r.chords >= 2 ? rank(r, 'combo') : 0)
  r.haul += r.reward
  const depth = r.floor % 10
  if (depth === 0) r.phase = 'checkpoint'
  else if (depth === 9 || r.floor === 4) r.phase = 'camp'
  else {
    const pick = r.floor < 10 ? [1,2,3,5,6,8].includes(r.floor) : depth === 3 || depth === 8
    if (pick) r.offers = draft(r)
    r.phase = r.offers.length ? 'draft' : 'next'
  }
}

function prepare(r: Run, meta: Progress) {
  r.phase = 'play'
  r.scans = Number(r.tool === 'scanner') + rank(r, 'lens') + (meta.levels.scans ?? 0)
  if (!r.second) r.floorShield = r.owned.includes('armor') && r.floor % 2 === 0
  if (r.floor % 5 === 1) r.regionShield = r.tool === 'helmet'
  if (r.tool === 'compass') mark(r)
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
    else if (choice === 'stash') r.haul += 3
    else return
  } else if ((r.phase !== 'next' && r.phase !== 'second') || choice !== 'next') return

  const second = r.phase === 'second'
  const floor = second ? r.floor : r.floor + 1
  const paid = r.paid
  const hurt = r.hurt
  const hits = r.hits
  Object.assign(r, floorState(floor, p.meta), generate(r, floor))
  if (second) Object.assign(r, { second, paid, hurt, hits })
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
    wound(r, damage(r), 'Mine hit')
    if (!r.hp) return 'Fatal blast'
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
  if (chord && !hit && r.dug > before) {
    r.chords++
    if (r.chords === 1 && r.owned.includes('spot')) mark(r, true)
    if (r.chords === 1) for (let n = 0; n < rank(r, 'echo'); n++) safe(r)
    if (r.chords === 3) for (let n = 0; n < rank(r, 'triple'); n++) mark(r)
  }
  if (r.hp && before < 12 && r.dug >= 12) {
    for (let n = 0; n < rank(r, 'pulse'); n++) safe(r)
  }
  const strike = attack(p)
  if (r.hp && strike && r.actions % 12 === 0) {
    if (r.actions === 12 && r.owned.includes('pulse')) r.notice = 'Sonar blocked the strike'
    else wound(r, strike, 'Guardian strike')
  }
  settle(p)
  return r.notice || hit
}
