import type { Profile, Run } from './game.ts'

export const upgrades = {
  health: { name: 'Vitality', max: 12, price: 8, effect: '+1 starting heart', icon: 'heart' },
  tank: { name: 'Oxygen tank', max: 17, price: 6, effect: '+10 oxygen per board', icon: 'scan' },
  armour: { name: 'Guardian armour', max: 8, price: 12, effect: 'Block 1 damage from each guardian attack', icon: 'shield' },
  scans: { name: 'Echo charges', max: 5, price: 18, effect: '+1 scan per board with any tool', icon: 'scan' },
  start: { name: 'Supply pack', max: 5, price: 20, effect: '+1 starting card choice', icon: 'cards' },
  rerolls: { name: 'Second choice', max: 5, price: 10, effect: '+1 draft reroll per run', icon: 'cards' },
  yield: { name: 'Gem cutter', max: 8, price: 20, effect: '+25% crystals when banking', icon: 'gem' },
  revives: { name: 'Lifeline', max: 3, price: 50, effect: '+1 full-health revive per run', icon: 'heart' },
} as const
export type Upgrade = keyof typeof upgrades
export const upgradeKeys = Object.keys(upgrades) as Upgrade[]

export const gates = [
  { floor: 20, name: 'Granite wall', gear: 'Steel pickaxe', cost: 55 },
  { floor: 40, name: 'Underground lake', gear: 'Diving gear', cost: 100 },
  { floor: 60, name: 'Frozen passage', gear: 'Thermal drill', cost: 150 },
  { floor: 80, name: 'Magma river', gear: 'Heatproof boots', cost: 210 },
  { floor: 100, name: 'Ancient gate', gear: 'Five guardian cores', cost: 0 },
  { floor: 120, name: 'Crushing depths', gear: 'Pressure lock', cost: 290 },
  { floor: 140, name: 'Core vault', gear: 'Lead-lined drill', cost: 360 },
  { floor: 160, name: 'Bottomless pit', gear: 'Endless cable', cost: 450 },
]
export const coreFloors = [60,70,80,90,100]

export const hazards = [
  { from: 11, until: 20, name: 'Cave-in', gear: 'Reinforced helmet', cost: 12, interval: 5 },
  { from: 21, until: 40, name: 'Thin air', gear: 'Regulator', cost: 20, interval: 0 },
  { from: 41, until: 60, name: 'Toxic gas', gear: 'Gas mask', cost: 30, interval: 3 },
  { from: 61, until: 80, name: 'Freezing cold', gear: 'Thermal suit', cost: 40, interval: 2 },
  { from: 81, until: 100, name: 'Extreme heat', gear: 'Heat shield', cost: 50, interval: 2 },
  { from: 101, until: 125, name: 'Pressure', gear: 'Pressure suit', cost: 60, interval: 1 },
  { from: 126, until: Infinity, name: 'Radiation', gear: 'Radiation shielding', cost: 70, interval: 1 },
]

export function progression(reached = 1) {
  return {
    levels: {} as Partial<Record<Upgrade, number>>,
    gear: gates.filter(g => g.cost && reached > g.floor).map(g => g.floor),
    cores: coreFloors.filter(f => reached > f),
    protection: {} as Partial<Record<number, number>>,
  }
}
export type Progress = ReturnType<typeof progression>
export const capacity = (meta: Progress) => 30 + 10 * (meta.levels.tank ?? 0)
export const payout = (p: Profile) => Math.floor(p.run.haul * (1 + (p.meta.levels.yield ?? 0) / 4))
export const blocked = (meta: Progress, destination: number) => gates.find(g =>
  destination > g.floor && (g.cost ? !meta.gear.includes(g.floor) : meta.cores.length < coreFloors.length))

export function buyUpgrade(p: Profile, key: Upgrade) {
  const level = p.meta.levels[key] ?? 0
  const cost = upgrades[key].price * (level + 1)
  if (level >= upgrades[key].max || cost > p.bank) return false
  p.bank -= cost
  p.meta.levels[key] = level + 1
  const r = p.run
  if (r.phase !== 'lost' && r.phase !== 'won') {
    if (key === 'health') { r.max++; r.hp++ }
    if (key === 'tank') r.air += 10
    if (key === 'scans') r.scans++
    if (key === 'revives') r.revives++
    if (key === 'rerolls') r.rerolls++
  }
  return true
}

export function buyGear(p: Profile, floor: number) {
  const gate = gates.find(g => g.floor === floor)
  if (!gate?.cost || p.meta.gear.includes(floor) || p.bank < gate.cost) return false
  p.bank -= gate.cost
  p.meta.gear.push(floor)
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

export function attack(p: Profile, floor = p.run.floor) {
  if (floor < 30 || floor % 10 !== 0) return 0
  const strength = Math.min(8, 1 + Math.floor(floor / 20))
  return Math.max(0, strength - (p.meta.levels.armour ?? 0))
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
