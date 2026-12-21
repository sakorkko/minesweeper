import type { Profile, Run } from './game.ts'

export const depthOf = (floor: number) => Math.ceil(floor / 5)
export const isBoss = (floor: number) => floor % 5 === 0

const tankOxygen = 5
export const upgrades = {
  health: { name: 'Vitality', max: 12, price: 12, effect: '+1 starting heart', icon: 'heart' },
  tank: { name: 'Oxygen tank', max: 5, price: 10, effect: `+${tankOxygen} oxygen per board`, icon: 'scan' },
  armour: { name: 'Guardian armour', max: 5, price: 20, effect: 'Guardian strikes hurt 1 less, down to 1 heart at least', icon: 'shield' },
  scans: { name: 'Echo charges', max: 2, price: 10, effect: '+1 scan per board with any tool', icon: 'scan' },
  start: { name: 'Supply pack', max: 5, price: 20, effect: '+1 starting card choice', icon: 'cards' },
  rerolls: { name: 'Second choice', max: 5, price: 10, effect: '+1 draft reroll per run', icon: 'cards' },
  yield: { name: 'Gem cutter', max: 8, price: 30, effect: '+25% crystals from every run, banked or lost', icon: 'gem' },
  revives: { name: 'Lifeline', max: 3, price: 100, effect: '+1 full-health revive per run', icon: 'heart' },
} as const
export type Upgrade = keyof typeof upgrades
export const upgradeKeys = Object.keys(upgrades) as Upgrade[]

export const instruments = [
  { floor: 10, name: 'Darkness', gear: 'Lantern', prices: [20,30,45], symbol: '?', hint: 'Hidden number' },
  { floor: 15, name: 'Static', gear: 'Decoder', prices: [30,50,80], symbol: '1–2', hint: 'Either number is possible' },
  { floor: 20, name: 'Fractures', gear: 'Surveyor', prices: [45,75,120], symbol: '✛', hint: 'Counts only up, down, left and right' },
]

export const instrumentsAt = (floor: number) =>
  instruments.filter(tool => floor > 20 || depthOf(floor) === depthOf(tool.floor))

export const gates = [
  ...instruments,
  { floor: 30, name: 'Magma river', gear: 'Heatproof boots', prices: [200] },
  { floor: 40, name: 'Ancient gate', gear: 'Five guardian cores', prices: [] },
  { floor: 45, name: 'Crushing depths', gear: 'Pressure lock', prices: [400] },
  { floor: 50, name: 'Core vault', gear: 'Lead-lined drill', prices: [600] },
  { floor: 55, name: 'Bottomless pit', gear: 'Endless cable', prices: [800] },
]
export const coreFloors = [20,25,30,35,40]

// Rank 1 doubles the interval, so a range must fit it at least once. Interval 0 drains oxygen instead of hearts.
export const hazards = [
  { from: 6, until: 10, name: 'Cave-in', gear: 'Reinforced helmet', cost: 15, interval: 2 },
  { from: 11, until: 15, name: 'Thin air', gear: 'Regulator', cost: 25, interval: 0 },
  { from: 16, until: 20, name: 'Toxic gas', gear: 'Gas mask', cost: 40, interval: 2 },
  { from: 21, until: 30, name: 'Freezing cold', gear: 'Thermal suit', cost: 60, interval: 2 },
  { from: 31, until: 40, name: 'Extreme heat', gear: 'Heat shield', cost: 80, interval: 2 },
  { from: 41, until: 45, name: 'Pressure', gear: 'Pressure suit', cost: 100, interval: 1 },
  { from: 46, until: Infinity, name: 'Radiation', gear: 'Radiation shielding', cost: 120, interval: 1 },
]

export function progression(reached = 1) {
  return {
    levels: {} as Partial<Record<Upgrade, number>>,
    gear: Object.fromEntries(gates.filter(g => g.prices.length && reached > g.floor)
      .map(g => [g.floor, g.prices.length])) as Record<number,number>,
    cores: coreFloors.filter(f => reached > f),
    protection: {} as Partial<Record<number, number>>,
  }
}
export type Progress = ReturnType<typeof progression>
export const startingOxygen = 35
export const capacity = (meta: Progress) => startingOxygen + tankOxygen * (meta.levels.tank ?? 0)
export const payout = (p: Profile, outcome: 'won' | 'lost') =>
  Math.floor(p.run.haul * (outcome === 'won' ? 3 : 1) * (1 + (p.meta.levels.yield ?? 0) / 4))
export const blocked = (meta: Progress, destination: number) => gates.find(g =>
  destination > g.floor && (g.prices.length ? !meta.gear[g.floor] : meta.cores.length < coreFloors.length))

export function buyUpgrade(p: Profile, key: Upgrade) {
  const level = p.meta.levels[key] ?? 0
  const cost = upgrades[key].price * (level + 1)
  if (level >= upgrades[key].max || cost > p.bank) return false
  p.bank -= cost
  p.meta.levels[key] = level + 1
  const r = p.run
  if (r.phase !== 'lost' && r.phase !== 'won') {
    if (key === 'health') { r.max++; r.hp++ }
    if (key === 'tank') r.air += tankOxygen
    if (key === 'scans') r.scans++
    if (key === 'revives') r.revives++
    if (key === 'rerolls') r.rerolls++
  }
  return true
}

export function buyGear(p: Profile, floor: number) {
  const gate = gates.find(g => g.floor === floor)
  const level = p.meta.gear[floor] ?? 0
  const cost = gate?.prices[level]
  if (!cost || p.bank < cost) return false
  p.bank -= cost
  p.meta.gear[floor] = level + 1
  return true
}

export function buyProtection(p: Profile, from: number) {
  const hazard = hazards.find(h => h.from === from)
  const rank = p.meta.protection[from] ?? 0
  if (!hazard || rank >= 2 || p.bank < hazard.cost * (rank + 1)) return false
  p.bank -= hazard.cost * (rank + 1)
  p.meta.protection[from] = rank + 1
  return true
}

export function hazardAt(meta: Progress, floor: number) {
  const h = hazards.find(h => floor >= h.from && floor <= h.until)
  if (!h) return
  const rank = meta.protection[h.from] ?? 0
  if (rank === 2) return
  if (!h.interval) return { ...h, extraAirEvery: rank ? 4 : 2, hit: false }
  const interval = h.interval * (rank ? 2 : 1)
  return { ...h, extraAirEvery: 0, hit: (floor - h.from + 1) % interval === 0 }
}

// A chord this large pushes the next guardian strike back.
export const bigChord = 3
export const strikeDelay = 2

// Digs between guardian strikes, or 0 on floors where nothing strikes. It keeps shrinking past the last gate, so endless
// runs end.
export function strikeInterval(floor: number) {
  const depth = depthOf(floor)
  if (depth < 3 || !isBoss(floor)) return 0
  return Math.max(3, 15 - depth)
}

export function attack(p: Profile, floor = p.run.floor) {
  const interval = strikeInterval(floor)
  if (!interval) return
  const strength = depthOf(floor) - 1
  return { damage: Math.max(1, strength - (p.meta.levels.armour ?? 0)), interval }
}

export function oxygenCost(p: Profile) {
  const r = p.run
  const extra = hazardAt(p.meta, r.floor)?.extraAirEvery
  return extra && (r.actions + 1) % extra === 0 ? 2 : 1
}

export function wound(r: Run, amount: number, cause: string) {
  r.hurt = true
  r.hp = Math.max(0, r.hp - amount)
  if (!r.hp && r.revives) {
    r.revives--
    r.hp = r.max
    r.notice = 'Lifeline · Health restored'
  } else r.notice = cause
}
