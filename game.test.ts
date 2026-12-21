import { blocked, buyGear, buyProtection, buyUpgrade, coreFloors, gates, hazards, progression } from './progression.ts'
import { test } from 'node:test'
import { readSaveCode, saveCode } from './transfer.ts'
import assert from 'node:assert/strict'
import { around, layout, generate, mine, random, solvable } from './board.ts'
import { advance, cards, chordTargets, damage, dig, flag, newProfile, rank, reading, restoreClue, repair, reroll, restore, sandboxProfile, scan, startRun, stops, type Profile } from './game.ts'

test('openings are deducible and each fallback seed passes on its first attempt', () => {
  const rng = { seed: 812 }
  for (const floor of [1,2,3,4,5,16,36,56,66,86,116,136,156,501]) {
    const [width, rows, count, seed] = layout(floor)
    assert.deepEqual([width,rows],[10,12])
    const start = { seed }
    for (let sample = 0; sample < 30; sample++) {
      const b = generate(sample ? rng : start, floor)
      assert.equal(b.cells.filter(n => n === mine).length, count)
      assert.equal(b.cells.length, width * rows)
      for (const [j, value] of b.cells.entries()) {
        if (value === mine) assert.equal(b.cover[j], 'closed')
        else assert.equal(value, around(b, j).filter(k => b.cells[k] === mine).length)
      }
      assert.ok(solvable(b,undefined,floor <= 5 ? 30 : Infinity))
    }
    const oneAttempt = { seed }
    for (let j = 0; j < 2 + count; j++) random(oneAttempt, 1)
    assert.equal(start.seed, oneAttempt.seed)
  }
})

test('shields trigger blast powers, only the first paid hit earns crystals and death banks once', () => {
  const p = newProfile(123)
  const r = p.run
  r.owned.push('pay','patch','sparks')
  r.floorShield = true
  const hit = () => dig(p, r.cells.findIndex((v,i) => v === mine && r.cover[i] === 'closed'))
  hit()
  assert.deepEqual([r.haul,r.hp,r.cover.filter(c => c === 'mark').length], [0,3,2])
  hit()
  assert.deepEqual([r.haul,r.hp], [4,2])
  hit()
  assert.deepEqual([r.haul,r.hp], [4,2])
  hit()
  hit()
  hit()
  assert.deepEqual([r.phase,p.bank,r.hp], ['lost',12,0])
})

test('a wrong chord stops at one mine, then spent mines count and empty chords pay nothing', () => {
  const p = newProfile(123)
  const r = p.run
  r.width = 9
  r.cells = [mine,2,mine,1,0,0,0,0,0,1,2,1,1,0,0,0,0,0]
  r.cover = r.cells.map(() => 'closed')
  r.cover[1] = 'open'
  flag(r,9)
  flag(r,10)
  dig(p,1)
  assert.deepEqual([r.hp,r.cover[0],r.cover[2],r.chords], [2,'open','closed',0])
  flag(r,9)
  flag(r,10)
  flag(r,2)
  assert.deepEqual(chordTargets(r,1),[9,10,11])
  dig(p,1)
  dig(p,1)
  assert.equal(r.chords,1)
})

test('a saved run can be resumed through three drafts and cashed out at the fifth board', () => {
  const p = newProfile(123)
  const r = p.run
  const picks = []
  for (let floor = 1; floor <= 5; floor++) {
    assert.equal(r.floor,floor)
    const resumed = JSON.parse(JSON.stringify(p))
    scan(p)
    scan(resumed)
    assert.deepEqual(p,resumed)
    for (const [i,n] of r.cells.entries()) if (n !== mine && r.cover[i] === 'closed') dig(p,i)
    if (r.phase === 'draft') {
      picks.push(floor)
      assert.equal(new Set(r.offers).size,3)
      assert.ok(r.offers.every(c => rank(r,c) < 3))
      advance(p,r.offers.find(c => cards[c][0] === 'Scout') ?? r.offers[0])
    } else if (r.phase === 'camp') advance(p,'stash')
    else if (r.phase === 'next') advance(p,'next')
  }
  assert.equal(p.cleared,5)
  assert.equal(r.phase,'checkpoint')
  assert.equal(p.bank,0)
  advance(p,'return')
  advance(p,'return')
  assert.deepEqual(picks,[1,2,3])
  assert.equal(r.phase,'won')
  assert.equal(p.best,p.bank)
  assert.equal(p.bank,r.haul * 3)
  assert.ok(p.bank >= 24)
})

test('repair needs the boss and the full price, rides never charge and the surface stays free', () => {
  const p = newProfile(123)
  p.bank = 15
  p.deepest = 5
  p.cleared = 4
  assert.equal(repair(p,11),false)
  assert.equal(startRun(p,11,45),false)
  p.cleared = 5
  p.bank = 14
  p.run.haul = 100
  assert.equal(repair(p,11),false)
  p.bank = 15
  assert.ok(repair(p,11))
  assert.equal(repair(p,11),false)
  assert.ok(startRun(p,11,45))
  assert.equal(p.run.phase,'lift')
  assert.equal(p.run.haul,0)
  assert.equal(p.run.picks,2)
  advance(p,p.run.offers[0])
  const resumed = restore(JSON.parse(JSON.stringify(p)))
  advance(resumed,resumed.run.offers[1])
  assert.equal(resumed.run.phase,'play')
  assert.equal(resumed.run.floor,16)
  assert.equal(resumed.run.owned.length,2)
  assert.ok(startRun(resumed,1,100))
  assert.equal(resumed.run.owned.length,0)
  assert.ok(startRun(resumed,11,101))
  assert.equal(resumed.bank,0)
  assert.equal(resumed.run.picks,2)
})

test('an original save keeps its active board and credits a previous win without paying twice', () => {
  const p = newProfile(123)
  p.run.width = 9
  p.run.cells = [mine,1,0,0,0,0,0,0,0,1,1,0,0,0,0,0,0,0]
  p.run.cover = p.run.cells.map(n => n === mine ? 'flag' : 'open')
  p.run.cover[1] = 'closed'
  const { width, start, picks, ...oldRun } = p.run
  const old = { bank: 25, best: 20, unlocked: ['scanner','helmet'], tool: 'helmet', muted: true, run: oldRun }
  const upgraded = restore(JSON.parse(JSON.stringify(old)))
  assert.deepEqual(upgraded.audio,{background:0,effects:0,mode:'arcade'})
  assert.deepEqual(upgraded.run,p.run)
  assert.equal(upgraded.bank,25)
  assert.equal(upgraded.deepest,10)
  assert.ok(repair(upgraded,11))
  assert.equal(upgraded.bank,10)
  assert.deepEqual(upgraded.unlocked,old.unlocked)
})

test('audio settings preserve separate legacy mutes and a saved ambience mix', () => {
  const { audio, ...old } = newProfile(12)
  const p = restore(JSON.parse(JSON.stringify({...old, music:false, muted:false})))
  assert.deepEqual(p.audio, {...audio,background:0})
  p.audio = { background:32, effects:0, mode:'ambience' }
  assert.deepEqual(restore(structuredClone(p)).audio, p.audio)
})

test('save transfer keeps an active board, paid gear and audio without trusting pasted markup', () => {
  const p = newProfile(45)
  p.bank = 100
  assert.ok(buyGear(p,20))
  assert.ok(buyUpgrade(p,'health'))
  p.audio.mode = 'lantern2'
  flag(p.run, p.run.cells.indexOf(mine))
  p.run.notice = 'Lifeline · Health restored'
  const code = saveCode(p)
  assert.deepEqual(readSaveCode(code),p)
  assert.throws(() => readSaveCode(code.slice(0, -20)))
  p.run.notice = '<img src=x>'
  assert.throws(() => readSaveCode(saveCode(p)))
})

// Use only information on open tiles, spending charges before reading a partial clue.
function solveVisible(p: Profile) {
  const r = p.run
  while (r.phase === 'play') {
    const before = r.cover.join()
    for (let i=0; i<r.cover.length && r.phase === 'play'; i++) {
      if (r.cover[i] !== 'open') continue
      if (reading(p,i)) assert.ok(restoreClue(p,i))
      const nearby = around(r,i)
      const unknown = nearby.filter(j => r.cover[j] === 'closed')
      const left = r.cells[i] - nearby.filter(j => ['flag','mark'].includes(r.cover[j])).length
      if (left === 0) dig(p,i)
      else if (left === unknown.length) for (const j of unknown) flag(r,j)
    }
    assert.notEqual(r.cover.join(),before,`Stalled on floor ${r.floor}`)
  }
  assert.notEqual(r.phase,'lost')
}

test('every depth has five solvable boards and a checkpoint through the final gate', () => {
  const p = newProfile(123)
  p.meta = progression(161)
  p.meta.cores = []
  p.meta.levels = { tank: 6, armour: 8 }
  for (const h of hazards) p.meta.protection[h.from] = 2
  startRun(p,1,123)
  const r = p.run
  const checkpoints = []
  let boards = 0
  while (r.floor <= 160) {
    for (const key of [20,40,60]) p.meta.gear[key] = r.floor > 60 ? 2 : 1
    assert.equal(damage(r),r.floor % 5 === 0 ? 2 : 1)
    assert.deepEqual(r.spent,{})
    solveVisible(p)
    boards++
    if (r.phase === 'checkpoint') {
      assert.equal(boards % 5,0)
      checkpoints.push(r.floor)
    }
    if (r.floor % 5 === 4) assert.equal(r.phase,'camp')
    const floor = r.floor
    if (r.phase === 'draft') {
      assert.equal(new Set(r.offers).size,3)
      advance(p,r.offers[0])
    } else advance(p,r.phase === 'camp' ? 'stash' : 'next')
    assert.ok(r.floor > floor)
  }
  assert.equal(boards,55)
  assert.deepEqual(checkpoints,[5,20,40,60,70,80,90,100,120,140,160])
  assert.deepEqual(p.meta.cores,coreFloors)
  assert.equal(p.bank,0)
  assert.deepEqual(p.repaired,[])
  assert.ok(r.owned.some(c => rank(r,c) === 3))
  assert.ok(r.owned.every(c => rank(r,c) <= 3))
  assert.equal(r.floor,161)
})

test('old long-route boards resume intact and switch to five-board depths after the next boss', () => {
  const p = sandboxProfile(newProfile(11), { floor:10, seed:11, bank:50, health:0, tool:'scanner', owned:[], allStops:false })
  const saved = restore(JSON.parse(JSON.stringify({...p,fast:false,run:{...p.run,fast:false}})))
  assert.deepEqual(saved.run,p.run)
  solveVisible(saved)
  assert.equal(saved.run.phase,'checkpoint')
  advance(saved,'next')
  assert.equal(saved.run.floor,16)
})

test('banking funds the Lantern, pays once per run and repeats on a new descent', () => {
  const p = newProfile(678)
  for (const seed of [123,456]) {
    const bank = p.bank
    startRun(p,1,seed)
    for (let floor=1; floor<=5; floor++) {
      solveVisible(p)
      if (floor < 5) advance(p,p.run.phase === 'camp' ? 'stash' : p.run.offers[0])
    }
    assert.equal(p.run.phase,'checkpoint')
    const reward = p.run.haul * 3
    assert.ok(reward >= 24)
    advance(p,'return')
    advance(p,'return')
    assert.equal(p.bank,bank+reward)
    assert.ok(buyGear(p,20))
  }
  assert.equal(p.meta.gear[20],2)
})

test('partial clues do not chord or consume oxygen and restoration survives a reload', () => {
  for (const [floor,price] of [[20,55],[40,100],[60,150]]) {
    const p = sandboxProfile(newProfile(123), {floor,seed:123,bank:500,health:0,tool:'scanner',owned:[],allStops:false})
    const r = p.run
    const i = r.cover.findIndex((_,j) => reading(p,j))
    const clue = reading(p,i)!
    assert.equal(clue.tool,floor)
    if (floor === 20) assert.equal(clue.text,'?')
    if (floor === 40) assert.ok(clue.text.split('–').map(Number).includes(r.cells[i]))
    if (floor === 60) {
      const cardinal = around(r,i).filter(j => i%r.width === j%r.width || Math.floor(i/r.width) === Math.floor(j/r.width))
      assert.equal(clue.text,'✛'+cardinal.filter(j => r.cells[j] === mine).length)
    }
    assert.equal(restoreClue(p,i),false)
    const before = structuredClone(r)
    dig(p,i)
    assert.deepEqual(r,before)
    assert.ok(buyGear(p,floor))
    assert.ok(restoreClue(p,i))
    assert.equal(restoreClue(p,i),false)
    assert.deepEqual([r.actions,r.air],[0,30])
    const saved = restore(JSON.parse(JSON.stringify(p)))
    assert.equal(reading(saved,i),undefined)
    assert.equal(saved.run.spent[floor],1)
    assert.ok(buyGear(saved,floor))
    assert.ok(buyGear(saved,floor))
    assert.equal(buyGear(saved,floor),false)
    assert.equal(saved.bank,500-price)
  }
})

test('a mixed boss exhausts rank one and a mid-board purchase covers the remaining clues', () => {
  const p = sandboxProfile(newProfile(123), {floor:70,seed:55,bank:100,health:0,tool:'scanner',owned:[],allStops:false})
  const r = p.run
  for (const tool of [20,40,60]) {
    const indices = Object.keys(r.partial).map(Number).filter(i => r.partial[i] === tool)
    assert.equal(indices.length,6)
    p.meta.gear[tool] = 1
    for (const [k,i] of indices.entries()) {
      r.cover[i] = 'open'
      if (k === 3) {
        assert.equal(restoreClue(p,i),false)
        assert.ok(buyGear(p,tool))
      }
      assert.ok(restoreClue(p,i))
    }
  }
  assert.equal(p.bank,7)
})

test('pre-instrument gear preserves paid items and an active full-route board', () => {
  const p = newProfile(123)
  const {partial, spent, ...run} = p.run
  const old = {...p,deepest:21,meta:{...p.meta,gear:[40,80]},run}
  const saved = restore(JSON.parse(JSON.stringify(old)))
  assert.deepEqual(saved.meta.gear,{20:3,40:3,80:1})
  assert.deepEqual(saved.run,p.run)
})

test('each repaired stop grants two picks per ten floors up to ten with no skipped rewards', () => {
  const p = newProfile(123)
  p.cleared = 150
  p.meta = progression(151)
  for (const stop of stops) {
    p.bank = stop.cost
    assert.ok(repair(p,stop.floor))
    assert.ok(startRun(p,stop.floor,stop.floor * 1234))
    for (let i = 0; i < stop.picks; i++) {
      assert.equal(p.run.phase,'lift')
      advance(p,p.run.offers[i % 3])
    }
    assert.equal(p.run.phase,'play')
    assert.equal(p.run.floor,stop.landing)
    assert.equal(p.run.floor % 5,1)
    assert.equal(p.run.owned.length,Math.min(10, (stop.floor - 1) / 5))
    assert.equal(p.run.haul,0)
  }
})

test('sandbox jumps apply powers before the opening and isolate unlocks and rewards', () => {
  const campaign = newProfile(555)
  const before = structuredClone(campaign)
  const sandbox = sandboxProfile(campaign, {
    floor: 100, seed: 33, bank: 550, health: 1, tool: 'helmet', allStops: true,
    owned: ['armor','lens','lens','life','insurance'],
  })
  const r = sandbox.run
  assert.equal(r.floor,100)
  assert.equal(r.hp,1)
  assert.equal(r.max,4)
  assert.equal(r.scans,2)
  assert.ok(r.floorShield && r.regionShield && r.insured)
  assert.equal(sandbox.repaired.length,stops.length)
  for (const [i,n] of r.cells.entries()) if (n === mine) dig(sandbox,i)
  assert.equal(r.phase,'lost')
  assert.deepEqual(campaign,before)
})

test('only productive digs and chords use air, including a whole cascade for one action', () => {
  const p = newProfile(33)
  const r = p.run
  r.width = 9
  r.cells = [mine,1,0,0,0,0,0,0,0,1,1,0,0,0,0,0,0,0]
  r.cover = r.cells.map(() => 'closed')
  r.cover[1] = 'open'
  dig(p,1)
  flag(r,0)
  dig(p,0)
  assert.equal(r.air,30)
  dig(p,1)
  assert.equal(r.air,29)
  assert.equal(r.chords,1)
  assert.equal(r.phase,'draft')
  advance(p,r.offers[0])
  assert.equal(r.air,30)
  assert.ok(scan(p))
  assert.equal(r.air,30)
})

test('running out costs a heart for five oxygen, then a lifeline, then one final payout', () => {
  const p = newProfile(123)
  const r = p.run
  const digSafe = () => dig(p,r.cells.findIndex((v,i) => v > 0 && r.cover[i] === 'closed'))
  r.air = 0
  digSafe()
  assert.deepEqual([r.air,r.hp,r.hurt,r.paid],[4,2,true,false])
  r.revives = 1
  r.air = 0
  r.hp = 1
  digSafe()
  assert.deepEqual([r.hp,r.revives],[3,0])
  r.hp = 1
  r.air = 0
  r.haul = 12
  p.meta.levels.yield = 2
  digSafe()
  digSafe()
  assert.deepEqual([r.phase,r.banked,p.bank],['lost',54,54])
})

test('every gate blocks walking, elevator repairs and rides until the permanent requirement is met', () => {
  const p = newProfile(111)
  p.bank = 5000
  const landings = [36,56,66,86,116,136,156,161]
  for (const [index,gate] of gates.entries()) {
    const next = gate.floor + 1
    p.cleared = gate.floor
    p.run.floor = gate.floor
    p.run.phase = 'checkpoint'
    assert.equal(blocked(p.meta,next),gate)
    advance(p,'next')
    assert.equal(p.run.floor,gate.floor)
    assert.equal(repair(p,next),false)
    p.repaired.push(next)
    assert.equal(startRun(p,next,111),false)
    const balance = p.bank
    if (gate.prices.length) {
      assert.ok(buyGear(p,gate.floor))
      assert.equal(p.meta.gear[gate.floor],1)
    } else {
      assert.equal(buyGear(p,100),false)
      p.meta.cores = coreFloors.slice(0,4)
      advance(p,'next')
      assert.equal(p.run.floor,100)
      p.meta.cores.push(100)
    }
    assert.equal(p.bank,balance-(gate.prices[0] ?? 0))
    advance(p,'next')
    assert.equal(p.run.floor,landings[index])
  }
})

test('upgrade purchases use the bank, stack up to their limits and persist across starts', () => {
  const p = newProfile(123)
  p.run.haul = 9999
  assert.equal(buyUpgrade(p,'health'),false)
  p.bank = 3000
  assert.ok(buyUpgrade(p,'tank'))
  assert.ok(buyUpgrade(p,'start'))
  assert.ok(buyUpgrade(p,'rerolls'))
  for (let i=0; i<12; i++) assert.ok(buyUpgrade(p,'health'))
  assert.equal(buyUpgrade(p,'health'),false)
  assert.equal(p.bank,3000-6-20-10-8*78)
  const next = restore(structuredClone(p))
  startRun(next,1,555)
  const r = next.run
  assert.equal(r.phase,'lift')
  const old = r.offers
  reroll(r)
  assert.equal(r.rerolls,0)
  assert.ok(r.offers.every(c => !old.includes(c)))
  advance(next,r.offers.find(c => c !== 'life')!)
  assert.deepEqual([r.air,r.hp,r.max],[40,15,15])
})

test('hazards strike on clear, protection reduces frequency then grants immunity', () => {
  const p = newProfile(888)
  p.bank = 100
  function finishFloor(floor: number) {
    const copy = sandboxProfile(p,{floor, seed:111, bank:0, tool:'scanner', owned:[], health:1, allStops:false, meta:{...p.meta,levels:{tank:17}}})
    for (const [i,v] of copy.run.cells.entries()) if (v !== mine && copy.run.cover[i] === 'closed') dig(copy,i)
    return copy.run.hp
  }
  assert.equal(finishFloor(15),0)
  assert.ok(buyProtection(p,11))
  assert.equal(finishFloor(15),1)
  assert.equal(finishFloor(20),0)
  assert.ok(buyProtection(p,11))
  assert.equal(finishFloor(20),1)
  assert.equal(buyProtection(p,11),false)
})

test('thin air drains extra oxygen and the first guardian strike can be reduced or interrupted', () => {
  for (const [armour,sonar,expected] of [[0,0,1],[1,0,2],[0,1,3],[2,0,3]]) {
    const p = newProfile(33)
    const r = p.run
    p.meta.levels.armour = armour
    if (sonar) r.owned.push('pulse')
    r.floor = 30
    r.actions = 11
    dig(p,r.cells.findIndex((n,i) => n > 0 && r.cover[i] === 'closed'))
    assert.equal(r.air,28)
    assert.equal(r.hp,expected)
  }
})

test('deeper guardians strike more often and Sonar still cancels only the first hit', () => {
  for (const [floor,interval,damage] of [[60,12,4],[70,10,4],[120,8,7]]) {
    const p = newProfile(45)
    const r = p.run
    r.floor = floor
    r.max = r.hp = 10
    r.owned.push('pulse')
    const digSafe = () => dig(p,r.cells.findIndex((n,i) => n > 0 && r.cover[i] === 'closed'))
    r.actions = interval - 1
    assert.equal(digSafe(),'Sonar blocked the strike')
    r.actions = 2 * interval - 2
    digSafe()
    assert.equal(r.hp,10)
    assert.equal(digSafe(),'Guardian strike')
    assert.equal(r.hp,10-damage)
  }
})
