import { blocked, buyGear, buyProtection, buyUpgrade, coreFloors, gates, hazards, progression } from './progression.ts'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { around, layout, generate, mine, random, solvable } from './board.ts'
import { advance, cards, chordTargets, dig, flag, newProfile, rank, repair, reroll, restore, sandboxProfile, scan, startRun, stops } from './game.ts'

test('openings are deducible and each fallback seed passes on its first attempt', () => {
  const rng = { seed: 812 }
  for (let i = 0; i < 20; i++) {
    const floor = i < 10 ? i + 1 : 11 + (i - 10) * 15
    const [width, rows, count, seed] = layout(floor)
    const start = { seed }
    for (let sample = 0; sample < 30; sample++) {
      const b = generate(sample ? rng : start, floor)
      assert.equal(b.cells.filter(n => n === mine).length, count)
      assert.equal(b.cells.length, width * rows)
      for (const [j, value] of b.cells.entries()) {
        if (value === mine) assert.equal(b.cover[j], 'closed')
        else assert.equal(value, around(b, j).filter(k => b.cells[k] === mine).length)
      }
      assert.ok(solvable(b))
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
  assert.deepEqual([r.phase,p.bank,r.hp], ['lost',4,0])
})

test('a wrong chord stops at one mine, then spent mines count and empty chords pay nothing', () => {
  const p = newProfile(123)
  const r = p.run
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

test('a saved run can be resumed through the original six drafts and cashed out after the boss', () => {
  const p = newProfile(123)
  const r = p.run
  const picks = []
  for (let floor = 1; floor <= 10; floor++) {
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
  assert.equal(p.cleared,10)
  assert.equal(r.phase,'checkpoint')
  assert.equal(p.bank,0)
  advance(p,'return')
  advance(p,'return')
  assert.deepEqual(picks,[1,2,3,5,6,8])
  assert.equal(r.phase,'won')
  assert.equal(p.best,p.bank)
  assert.equal(p.bank,r.haul)
  assert.ok(p.bank >= 16)
})

test('repair needs the boss and the full price, rides never charge and the surface stays free', () => {
  const p = newProfile(123)
  p.bank = 15
  p.deepest = 10
  p.cleared = 9
  assert.equal(repair(p,11),false)
  assert.equal(startRun(p,11,45),false)
  p.cleared = 10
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
  assert.equal(resumed.run.floor,11)
  assert.equal(resumed.run.owned.length,2)
  assert.ok(startRun(resumed,1,100))
  assert.equal(resumed.run.owned.length,0)
  assert.ok(startRun(resumed,11,101))
  assert.equal(resumed.bank,0)
  assert.equal(resumed.run.picks,2)
})

test('an original save keeps its active board and credits a previous win without paying twice', () => {
  const p = newProfile(123)
  const { width, start, picks, ...oldRun } = p.run
  const old = { bank: 25, best: 20, unlocked: ['scanner','helmet'], tool: 'helmet', muted: true, run: oldRun }
  const upgraded = restore(JSON.parse(JSON.stringify(old)))
  assert.deepEqual(upgraded.run,p.run)
  assert.equal(upgraded.bank,25)
  assert.equal(upgraded.deepest,10)
  assert.ok(repair(upgraded,11))
  assert.equal(upgraded.bank,10)
  assert.deepEqual(upgraded.unlocked,old.unlocked)
})

test('equipped surface runs can pass every stop without repairs and earn all five distinct cores', () => {
  const p = newProfile(123)
  p.meta = progression(161)
  p.meta.cores = []
  p.meta.levels = { tank: 17, armour: 8 }
  for (const h of hazards) p.meta.protection[h.from] = 2
  startRun(p,1,123)
  const r = p.run
  for (let floor = 1; floor <= 155; floor++) {
    assert.equal(r.floor,floor)
    for (const [i,n] of r.cells.entries()) if (n !== mine && r.cover[i] === 'closed') dig(p,i)
    if (floor === 30) {
      assert.equal(r.phase,'second')
      assert.equal(p.cleared,29)
      advance(p,'next')
      assert.equal(r.floor,30)
      assert.equal(r.air,200)
      for (const [i,n] of r.cells.entries()) if (n !== mine && r.cover[i] === 'closed') dig(p,i)
    }
    if (floor % 10 === 0) assert.equal(r.phase,'checkpoint')
    if (r.phase === 'draft') {
      assert.equal(new Set(r.offers).size,3)
      advance(p,r.offers[0])
    } else advance(p,r.phase === 'camp' ? 'stash' : 'next')
  }
  assert.equal(p.deepest,156)
  assert.deepEqual(p.meta.cores,coreFloors)
  assert.equal(p.bank,0)
  assert.deepEqual(p.repaired,[])
  assert.ok(r.owned.some(c => rank(r,c) === 3))
  assert.ok(r.owned.every(c => rank(r,c) <= 3))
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
    assert.equal(p.run.floor,stop.floor)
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
  assert.deepEqual([r.phase,r.banked,p.bank],['lost',18,18])
})

test('every gate blocks walking, elevator repairs and rides until the permanent requirement is met', () => {
  const p = newProfile(111)
  p.bank = 5000
  for (const gate of gates) {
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
    if (gate.cost) {
      assert.ok(buyGear(p,gate.floor))
      assert.equal(buyGear(p,gate.floor),false)
    } else {
      assert.equal(buyGear(p,100),false)
      p.meta.cores = coreFloors.slice(0,4)
      advance(p,'next')
      assert.equal(p.run.floor,100)
      p.meta.cores.push(100)
    }
    assert.equal(p.bank,balance-gate.cost)
    advance(p,'next')
    assert.equal(p.run.floor,next)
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
