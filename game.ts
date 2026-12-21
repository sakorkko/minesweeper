import { attack, blocked, capacity, coreFloors, gates, hazardAt, instrumentsAt, isBoss, oxygenCost, payout, progression, wound, type Progress } from './progression.ts'
import { around, cleared, generate, mine, random, reveal, solvable, type Board } from './board.ts'

export const tools = {
  scanner: { name: 'Echo Lens', cost: 0, text: 'Scan one safe tile each floor.', icon: 'scan' },
  helmet: { name: 'Iron Helm', cost: 15, text: 'Block one blast every five floors. Refreshes at each new depth.', icon: 'shield' },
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

const depthEnds = [5,20,40,60,70,80,90,100,120,140,160]

export function depthAt(floor: number) {
  const index = depthEnds.findIndex(end => end >= floor)
  if (index >= 0) return { number: index + 1, start: depthEnds[index] - 4, previous: depthEnds[index - 1] ?? 0 }
  const start = floor - (floor - 1) % 5
  return { number: depthEnds.length + Math.ceil((floor - 160) / 5), start, previous: start - 1 }
}

// Keep the original stop IDs so existing repairs and starting picks carry over.
export const stops = Array.from({ length: 15 }, (_, i) => {
  const floor = 11 + i * 10
  const { start, previous } = depthAt(floor)
  return { floor, landing: start, guardian: previous, cost: 15 * (i + 1), picks: Math.min(10, (i + 1) * 2) }
})

export function nextFloor(r: Run) {
  return isBoss(r.floor) ? depthAt(r.floor + 1).start : r.floor + 1
}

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
  bank: number, best: number, unlocked: Tool[], tool: Tool, run: Run
  audio: { background: number, effects: number, mode: 'arcade' | 'lantern2' | 'shuffle' | 'ambience' }
}

// Preserve old boards and credit gates already passed before equipment existed.
export function restore(p: Profile & { muted?: boolean, music?: boolean }) {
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
  p.audio ??= { background: (p.music ?? !p.muted) ? 55 : 0, effects: p.muted ? 0 : 80, mode: 'arcade' }
  const mix = p.audio
  mix.mode ??= 'ambience' in mix && mix.ambience ? 'ambience' : 'arcade'
  if ('ambience' in mix) delete mix.ambience
  delete p.music
  delete p.muted
  if (Array.isArray(p.meta.gear)) {
    const owned = p.meta.gear
    p.meta.gear = progression(Math.max(p.deepest,p.cleared,...p.repaired)).gear
    for (const g of gates) if (owned.includes(g.floor)) p.meta.gear[g.floor] = g.prices.length
  }
  if ('fast' in p) delete p.fast
  if ('fast' in r) delete r.fast
  if (isBoss(r.floor) && r.phase === 'next') r.phase = 'checkpoint'
  r.partial ??= {}
  r.spent ??= {}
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
  if (!stop || blocked(p.meta, floor) || p.cleared < stop.guardian || p.bank < stop.cost || p.repaired.includes(floor)) return false
  p.bank -= stop.cost
  p.repaired.push(floor)
  return true
}

// Use a separate stream so equipment never changes board generation or drafts.
function obscure(board: Board, floor: number, seed: number) {
  const tools = instrumentsAt(floor)
  let mask: Record<number,number> = {}
  if (!tools.length) return mask
  const rng = { seed }
  const numbers = board.cells.flatMap((n,i) => n > 0 ? [i] : [])
  const opening = numbers.filter(i => board.cover[i] === 'open')
  const count = (floor > 60 ? 5 : 2) + Number(isBoss(floor))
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
    if (!solvable(board, mask)) break
  }
  return mask
}

function floorState(floor: number, meta: Progress, board: Board, seed: number) {
  const partial = obscure(board,floor,seed)
  return { floor, ...board, partial, spent: {} as Record<number,number>, air: capacity(meta), actions: 0,
    second: false, hurt: false, notice: '', chords: 0, dug: 0, hits: 0, paid: false, reward: 0 }
}

export function charges(p: Profile, tool: number) {
  return 3 * (p.meta.gear[tool] ?? 0) - (p.run.spent[tool] ?? 0)
}

export function reading(p: Profile, i: number) {
  const r = p.run
  const tool = r.partial[i]
  if (!tool || r.cover[i] !== 'open' || p.meta.gear[tool] === 3) return
  if (tool === 20) return { tool, text: '?', label: 'Hidden number' }
  if (tool === 40) {
    const high = Math.ceil(r.cells[i] / 2) * 2
    return { tool, text: `${high-1}–${high}`, label: `${high-1} or ${high} mines` }
  }
  const count = around(r,i).filter(j => r.cells[j] === mine &&
    (Math.abs(j-i) === r.width || Math.abs(j-i) === 1)).length
  return { tool, text: '✛' + count, label: `${count} mines up, down, left or right` }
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

export function newProfile(seed: number): Profile {
  const meta = progression()
  return {
    meta,
    bank: 0, best: 0, deepest: 1, cleared: 0, repaired: [],
    unlocked: ['scanner'], tool: 'scanner', audio: { background: 55, effects: 80, mode: 'arcade' }, run: newRun(meta, 'scanner', seed),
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
  floor = stop?.landing ?? 1
  p.run = newRun(p.meta, p.tool, seed, floor, (stop?.picks ?? 0) + (p.meta.levels.start ?? 0))
  p.deepest = Math.max(p.deepest, floor)
  return true
}

export const damage = (r: Run) => isBoss(r.floor) ? 2 : 1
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
  if (isBoss(r.floor)) r.phase = 'checkpoint'
  else if (isBoss(r.floor + 1)) r.phase = 'camp'
  else {
    if (r.floor <= 3 || r.floor % 5 === 3) r.offers = draft(r)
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
    if (choice !== 'next' || blocked(p.meta, nextFloor(r))) return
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
    // A saved long-route run may still have a draft after beating floor five.
    if (isBoss(r.floor)) {
      r.phase = 'checkpoint'
      return
    }
  } else if (r.phase === 'camp') {
    if (choice === 'rest' && r.hp < r.max) r.hp++
    else if (choice === 'stash') r.haul += 3
    else return
  } else if ((r.phase !== 'next' && r.phase !== 'second') || choice !== 'next') return

  const second = r.phase === 'second'
  const floor = second ? r.floor : nextFloor(r)
  const { paid, hurt, hits } = r
  const board = generate(r, floor)
  Object.assign(r, floorState(floor, p.meta, board, r.seed))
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
  if (r.hp && strike && r.actions % strike.interval === 0) {
    if (r.actions === strike.interval && r.owned.includes('pulse')) r.notice = 'Sonar blocked the strike'
    else wound(r, strike.damage, 'Guardian strike')
  }
  settle(p)
  return r.notice || hit
}
