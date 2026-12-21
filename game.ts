import { around, cleared, generate, mine, random, reveal, type Board } from './board.ts'

export const tools = {
  scanner: { name: 'Echo Lens', cost: 0, text: 'Scan one safe tile each floor.', icon: 'scan' },
  helmet: { name: 'Iron Helm', cost: 15, text: 'Block one blast per region. Refreshes on floor 6.', icon: 'shield' },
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
  pulse: ['Scout', 'Sonar', 'Uncover a bonus safe tile after digging 12 safe tiles each floor. Cascades and chords count.', 'scan'],
  clean: ['Scout', 'Clean Sweep', 'Earn 1 extra crystal for each floor cleared without losing health.', 'gem'],
  light: ['Scout', 'Headlamp', 'Start each floor with two extra safe digs.', 'pick'],
} as const
export type Card = keyof typeof cards
type Phase = 'play' | 'draft' | 'camp' | 'next' | 'won' | 'lost'
export type Run = ReturnType<typeof newRun>
export type Profile = {
  bank: number, best: number, unlocked: Tool[], tool: Tool, muted: boolean, run: Run
}

function floorState(floor: number) {
  return { floor, chords: 0, dug: 0, hits: 0, paid: false, reward: 0 }
}

export function newRun(tool: Tool, seed: number) {
  const rng = { seed }
  const board = generate(rng, 1)
  const run = {
    ...floorState(1), ...board, ...rng, tool, hp: 3, max: 3, haul: 0,
    scans: Number(tool === 'scanner'), regionShield: tool === 'helmet',
    floorShield: false, insured: false, survived: 0, phase: 'play' as Phase,
    owned: [] as Card[], offers: [] as Card[],
  }
  if (tool === 'compass') mark(run)
  return run
}

export const damage = (r: Run) => r.floor % 5 === 0 ? 2 : 1
export const bounty = (r: Run) => damage(r) * 2 + (r.owned.includes('pay') ? 2 : 0)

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

function draft(r: Run) {
  const pool = (Object.keys(cards) as Card[]).filter(key => !r.owned.includes(key))
  const offers: Card[] = []
  for (const family of ['Blast', 'Precision', 'Scout']) {
    const choices = pool.filter(key => cards[key][0] === family)
    if (choices.length) offers.push(choices[random(r, choices.length)])
  }
  while (offers.length < 3) {
    const choices = pool.filter(key => !offers.includes(key))
    offers.push(choices[random(r, choices.length)])
  }
  return offers
}

function settle(p: Profile) {
  const r = p.run
  if (r.hp <= 0) r.phase = 'lost'
  else {
    if (!cleared(r)) return
    r.reward = 1 + Number(r.owned.includes('clean') && !r.paid) + Number(r.owned.includes('combo') && r.chords >= 2)
    r.haul += r.reward
    if ([1, 2, 3, 5, 6, 8].includes(r.floor)) {
      r.phase = 'draft'
      r.offers = draft(r)
    } else if (r.floor === 10) {
      r.phase = 'won'
      p.best = Math.max(p.best, r.haul)
    } else r.phase = r.floor === 7 ? 'next' : 'camp'
  }
  if (r.phase === 'won' || r.phase === 'lost') p.bank += r.haul
}

export function advance(p: Profile, choice: Card | 'rest' | 'stash' | 'next') {
  const r = p.run
  if (r.phase === 'draft') {
    const card = r.offers.find(key => key === choice)
    if (!card) return
    r.owned.push(card)
    if (card === 'life') { r.hp++; r.max++ }
    if (card === 'insurance') r.insured = true
    r.offers = []
  } else if (r.phase === 'camp') {
    if (choice === 'rest' && r.hp < r.max) r.hp++
    else if (choice === 'stash') r.haul += 3
    else return
  } else if (r.phase !== 'next' || choice !== 'next') return

  const floor = r.floor + 1
  Object.assign(r, floorState(floor), generate(r, floor))
  r.phase = 'play'
  r.scans = Number(r.tool === 'scanner') + Number(r.owned.includes('lens'))
  r.floorShield = r.owned.includes('armor') && floor % 2 === 0
  if (floor === 6) r.regionShield = r.tool === 'helmet'
  if (r.tool === 'compass') mark(r)
  if (r.owned.includes('light')) { safe(r); safe(r) }
  settle(p)
}

function blast(r: Run, i: number, chord: boolean) {
  const blocked = r.floorShield || r.regionShield || (chord && r.insured)
  if (r.floorShield) r.floorShield = false
  else if (r.regionShield) r.regionShield = false
  else if (chord && r.insured) r.insured = false
  else {
    r.hp = Math.max(0, r.hp - damage(r))
    if (!r.hp) return 'Fatal blast'
    if (!r.paid) r.haul += bounty(r)
    r.paid = true
  }
  r.hits++
  if (r.owned.includes('wave')) {
    for (const j of around(r, i)) if (r.cells[j] !== mine) reveal(r, j)
  }
  if (r.hits === 1 && r.owned.includes('sparks')) { mark(r); mark(r) }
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
    if (r.chords === 1 && r.owned.includes('echo')) safe(r)
    if (r.chords === 3 && r.owned.includes('triple')) mark(r)
  }
  if (r.hp && before < 12 && r.dug >= 12 && r.owned.includes('pulse')) safe(r)
  settle(p)
  return hit
}
