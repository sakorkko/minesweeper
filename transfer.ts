import * as v from 'valibot'
import { audioModes, cards, restore, tools, type Profile, type Card, type Tool } from './game.ts'
import { cleared } from './board.ts'
import { coreFloors, gates, instruments, strikeInterval, upgradeKeys, upgrades } from './progression.ts'

const count = v.pipe(v.number(), v.safeInteger(), v.minValue(0))
const positive = v.pipe(count, v.minValue(1))
const volume = v.pipe(count, v.maxValue(100))
const tool = v.picklist(Object.keys(tools) as Tool[])
const powers = v.array(v.picklist(Object.keys(cards) as Card[]))
const ranks = v.record(v.string(), count)

// Only camp and active boards can be copied. Validate pasted saves before rendering them.
const profile = v.object({
  meta: v.object({
    levels: v.record(v.picklist(upgradeKeys), count),
    gear: v.pipe(ranks, v.check(gear => gates.every(g => (gear[g.floor] ?? 0) <= g.prices.length))),
    cores: v.pipe(v.array(v.picklist(coreFloors)), v.checkItems((floor, i, all) => all.indexOf(floor) === i)),
    protection: v.record(v.string(), v.pipe(count, v.maxValue(2))),
  }),
  bank: count, best: count, deepest: positive, cleared: count, repaired: v.array(count),
  unlocked: v.array(tool), tool,
  audio: v.object({ background: volume, effects: volume, mode: v.picklist(audioModes), haptics: v.boolean() }),
  run: v.object({
    phase: v.picklist(['play','idle']), floor: positive, start: positive, seed: count,
    width: v.pipe(positive, v.maxValue(16)),
    cells: v.pipe(v.array(v.picklist([-1,0,1,2,3,4,5,6,7,8])), v.minLength(1), v.maxLength(224)),
    cover: v.array(v.picklist(['closed','flag','mark','open'])),
    shapes: v.record(v.string(), v.picklist(['plus','cross'])),
    partial: v.record(v.string(), v.picklist(instruments.map(t => t.floor))), spent: ranks,
    tool, hp: count, max: positive, air: count, actions: count, haul: count, banked: count,
    picks: count, revives: count, rerolls: count, scans: count, survived: count, hits: count,
    chords: count, dug: count, reward: count, owned: powers, offers: powers,
    notice: v.pipe(v.string(), v.regex(/^[\w ·-]*$/)),
    strikeIn: count, strikes: count, hurt: v.boolean(), paid: v.boolean(), regionShield: v.boolean(),
    floorShield: v.boolean(), insured: v.boolean(),
  }),
})

export function saveCode(p: Profile) {
  return 'MB2-' + btoa(JSON.stringify(p))
}

export function readSaveCode(code: string): Profile {
  if (!code.startsWith('MB2-') || code.length > 20000) throw Error('Invalid save code')
  const p = v.parse(profile, restore(JSON.parse(atob(code.slice(4)))))
  const { cells, cover, width, phase, hp, max, floor, strikeIn } = p.run
  const interval = strikeInterval(floor)
  if (cells.length !== cover.length || cells.length % width || hp > max ||
      (phase === 'play' && (!hp || cleared(p.run) || strikeIn > interval || (interval && !strikeIn))) ||
      upgradeKeys.some(key => (p.meta.levels[key] ?? 0) > upgrades[key].max)) {
    throw Error('Invalid save data')
  }
  return p
}
