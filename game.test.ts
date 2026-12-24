import { test } from 'node:test'
import assert from 'node:assert/strict'
import { around, mine } from './board.ts'
import { advance, bounty, cards, charges, chordTargets, damage, dig, flag, newProfile, rank, reading, repair, reroll, restoreClue, reward, sandboxProfile, scan, startRun, stash, stops, type Card, type Profile } from './game.ts'
import { attack, bigChord, blocked, buyGear, buyProtection, buyUpgrade, capacity, coreFloors, depthOf, gates, hazardAt, hazards, instruments, isBoss, oxygenCost, payout, progression, startingOxygen, strikeDelay, upgrades } from './progression.ts'
import { readSaveCode, saveCode } from './transfer.ts'

const sandbox = (floor: number, owned: Card[] = []) =>
  sandboxProfile(newProfile(123), { floor, seed: 123, bank: 10000, health: 0, tool: 'scanner', owned, allStops: false })

const reload = (p: Profile): Profile => JSON.parse(JSON.stringify(p))

// Open one numbered tile, so nothing cascades.
const digSafe = (p: Profile) => dig(p, p.run.cells.findIndex((n,i) => n > 0 && p.run.cover[i] === 'closed'))
const digMine = (p: Profile) => dig(p, p.run.cells.findIndex((n,i) => n === mine && p.run.cover[i] === 'closed'))

function clearSafe(p: Profile) {
  p.run.air = 999
  for (const [i,n] of p.run.cells.entries()) if (n !== mine && p.run.cover[i] === 'closed') dig(p,i)
}

test('blast powers trigger behind a shield, only the first unblocked hit pays and death banks the haul once', () => {
  const p = newProfile(123)
  const r = p.run
  r.owned.push('pay','patch','sparks')
  r.floorShield = true
  digMine(p)
  assert.deepEqual([r.haul,r.hp,r.cover.filter(c => c === 'mark').length], [0,3,2])
  digMine(p)
  assert.deepEqual([r.haul,r.hp], [bounty(r),2])
  digMine(p)
  assert.deepEqual([r.haul,r.hp], [bounty(r),2])
  digMine(p)
  digMine(p)
  digMine(p)
  assert.deepEqual([r.phase,p.bank,r.hp], ['lost',bounty(r),0])
})

test('a fatal first blast pays no bounty', () => {
  const p = newProfile(123)
  p.run.hp = 1
  digMine(p)
  assert.deepEqual([p.run.phase,p.run.haul,p.bank], ['lost',0,0])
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

test('a saved run resumes through a depth and banks its rewards three times over', () => {
  const p = newProfile(123)
  const r = p.run
  let earned = 0
  for (let floor = 1; floor <= 5; floor++) {
    assert.equal(r.floor,floor)
    const resumed = reload(p)
    scan(p)
    scan(resumed)
    assert.deepEqual(p,resumed)
    clearSafe(p)
    assert.ok(r.reward >= reward(floor))
    earned += r.reward
    if (r.phase === 'draft') {
      assert.equal(new Set(r.offers).size,3)
      advance(p,r.offers.find(c => cards[c][0] === 'Scout') ?? r.offers[0])
    } else if (r.phase === 'camp') {
      earned += stash(floor)
      advance(p,'stash')
    }
  }
  assert.equal(p.cleared,5)
  assert.equal(r.phase,'checkpoint')
  assert.deepEqual([r.haul,p.bank],[earned,0])
  advance(p,'return')
  advance(p,'return')
  assert.equal(r.phase,'won')
  assert.deepEqual([p.bank,p.best,r.banked],[earned * 3,earned * 3,earned * 3])
})

test('dying pays a third of banking and Gem cutter raises both', () => {
  const p = newProfile(123)
  p.run.haul = 40
  assert.deepEqual([payout(p,'lost'),payout(p,'won')],[40,120])
  p.meta.levels.yield = 2
  assert.deepEqual([payout(p,'lost'),payout(p,'won')],[60,180])
})

test('replacing an unfinished run pays its haul once, while finished runs and refused rides pay nothing', () => {
  for (const phase of ['play','draft','lift','camp','next','checkpoint'] as const) {
    const p = newProfile(123)
    p.run.haul = 7
    p.run.phase = phase
    assert.equal(startRun(p,stops[0].floor,5),false)
    assert.deepEqual([p.bank,p.run.phase],[0,phase])
    assert.ok(startRun(p,1,5))
    assert.ok(startRun(p,1,6))
    assert.deepEqual([p.bank,p.best,p.run.haul],[7,0,0],phase)
  }
  for (const phase of ['idle','won','lost'] as const) {
    const p = newProfile(123)
    p.run.haul = 7
    p.run.phase = phase
    assert.ok(startRun(p,1,5))
    assert.equal(p.bank,0,phase)
  }
})

test('repair needs the boss and the full price, rides never charge and the surface stays free', () => {
  const p = newProfile(123)
  const { floor, cost, picks } = stops[0]
  p.bank = cost
  p.cleared = floor - 2
  assert.equal(repair(p,floor),false)
  p.cleared = floor - 1
  p.bank = cost - 1
  assert.equal(repair(p,floor),false)
  p.bank = cost
  assert.ok(repair(p,floor))
  assert.equal(repair(p,floor),false)
  assert.ok(startRun(p,floor,45))
  assert.deepEqual([p.run.phase,p.run.haul,p.run.picks],['lift',0,picks])
  advance(p,p.run.offers[0])
  const resumed = reload(p)
  while (resumed.run.phase === 'lift') advance(resumed,resumed.run.offers[1])
  assert.deepEqual([resumed.run.phase,resumed.run.floor,resumed.run.owned.length],['play',floor,picks])
  assert.ok(startRun(resumed,1,100))
  assert.equal(resumed.run.owned.length,0)
  assert.ok(startRun(resumed,floor,101))
  assert.equal(resumed.bank,0)
})

test('save transfer keeps an active guardian board, paid gear and audio without trusting pasted markup', () => {
  const p = sandbox(25)
  assert.ok(buyGear(p,instruments[0].floor))
  assert.ok(buyUpgrade(p,'health'))
  p.audio.mode = 'lantern2'
  p.audio.haptics = false
  flag(p.run, p.run.cells.indexOf(mine))
  p.run.notice = 'Lifeline · Health restored'
  const code = saveCode(p)
  assert.deepEqual(readSaveCode(code),p)
  assert.throws(() => readSaveCode(code.slice(0, -20)))
  assert.throws(() => readSaveCode(code.replace('MB2-','MB1-')))
  p.run.notice = '<img src=x>'
  assert.throws(() => readSaveCode(saveCode(p)))
})

test('a save from before haptics that used the removed Shuffle gets the defaults and keeps its volumes', () => {
  const p = sandbox(25)
  const old = { ...p, audio: { background: 30, effects: 40, mode: 'shuffle' } }
  assert.deepEqual(readSaveCode(saveCode(old as unknown as Profile)).audio, { background: 30, effects: 40, mode: 'arcade', haptics: true })
})

test('save codes that would break or cheat the game are rejected', () => {
  const broken: ((p: Profile) => void)[] = [
    p => { p.run.hp = p.run.max + 1 },
    p => { p.run.hp = 0 },
    p => { p.run.strikeIn = 0 },
    p => { p.run.strikeIn = 99 },
    p => { p.run.cover = p.run.cover.map(() => 'open') },
    p => { p.meta.gear[instruments[0].floor] = 4 },
    p => { p.meta.protection[hazards[0].from] = 3 },
    p => { p.meta.cores = [20,20,20,20,20] },
  ]
  for (const damageSave of broken) {
    const p = sandbox(25)
    assert.deepEqual(readSaveCode(saveCode(p)),p)
    damageSave(p)
    assert.throws(() => readSaveCode(saveCode(p)),damageSave.toString())
  }
})

test('a save from before shaped clues keeps its board, reads fractures exactly and is repaid for spare Surveyor ranks', () => {
  const p = sandbox(25)
  const { shapes, ...run } = p.run
  const i = run.cells.findIndex((n,i) => n > 0 && !run.partial[i])
  const old: Profile = JSON.parse(JSON.stringify({ ...p, run: { ...run, partial: { ...run.partial, [i]: 20 } } }))
  old.meta.gear[20] = 3
  const saved = readSaveCode(saveCode(old))
  assert.deepEqual(saved.run,{ ...p.run, shapes: {} })
  assert.deepEqual([saved.meta.gear[20],saved.bank],[1,p.bank + 195])
})

// Use only information on open tiles, spending charges before reading a partial clue.
function solveVisible(p: Profile) {
  const r = p.run
  function clue(i: number) {
    if (r.cover[i] !== 'open' || r.cells[i] === mine) return
    if (reading(p,i)) assert.ok(restoreClue(p,i))
    const nearby = around(r,i)
    const closed = nearby.filter(j => r.cover[j] === 'closed')
    const known = nearby.filter(j => ['flag','mark'].includes(r.cover[j]) || (r.cover[j] === 'open' && r.cells[j] === mine))
    if (closed.length) return { i, closed, left: r.cells[i] - known.length }
  }
  function pair() {
    const clues = r.cells.flatMap((_,i) => clue(i) ?? [])
    for (const a of clues) for (const b of clues) {
      const mines = a.closed.filter(j => !b.closed.includes(j))
      const safe = b.closed.filter(j => !a.closed.includes(j))
      if (a.left - b.left !== mines.length || !(mines.length + safe.length)) continue
      for (const j of mines) flag(r,j)
      for (const j of safe) dig(p,j)
      return true
    }
  }
  while (r.phase === 'play') {
    let progress = false
    for (let i = 0; i < r.cells.length && r.phase === 'play'; i++) {
      const c = clue(i)
      if (!c || (c.left && c.left !== c.closed.length)) continue
      progress = true
      if (c.left) for (const j of c.closed) flag(r,j)
      else dig(p,c.i)
    }
    assert.ok(progress || pair(),`Stalled on floor ${r.floor}`)
  }
  assert.notEqual(r.phase,'lost')
}

test('every floor through the last gate falls to visible clues, and each stop matches the cards drafted on foot', () => {
  const last = gates.at(-1)!.floor
  const p = newProfile(123)
  p.meta = progression(last + 1)
  p.meta.cores = []
  p.meta.levels = { tank: upgrades.tank.max, armour: upgrades.armour.max, health: upgrades.health.max }
  for (const h of hazards) p.meta.protection[h.from] = 2
  startRun(p,1,123)
  const r = p.run
  for (let floor = 1; floor <= last; floor++) {
    assert.equal(r.floor,floor)
    const stop = stops.find(s => s.floor === floor)
    if (stop) assert.equal(r.owned.length,stop.picks)
    for (const t of instruments) p.meta.gear[t.floor] = floor <= 20 ? 1 : isBoss(floor) ? 3 : 2
    assert.ok(!isBoss(floor) || damage(floor) === damage(floor - 1) + 1)
    assert.deepEqual(r.spent,{})
    // This walk proves the boards, not survival, so guardians may not end it.
    r.hp = r.max = 99
    solveVisible(p)
    if (floor % 5 === 0) assert.equal(r.phase,'checkpoint')
    if (floor % 5 === 4) assert.equal(r.phase,'camp')
    if (r.phase === 'draft') {
      assert.equal(new Set(r.offers).size,3)
      advance(p,r.offers[0])
    } else advance(p,r.phase === 'camp' ? r.hp < r.max ? 'rest' : 'stash' : 'next')
  }
  assert.equal(r.floor,last + 1)
  assert.deepEqual(p.meta.cores,coreFloors)
  assert.equal(p.bank,0)
  assert.ok(r.owned.every(c => rank(r,c) <= 3))
})

test('partial clues do not chord or consume oxygen and restoration survives a reload', () => {
  for (const [k,{ floor, prices }] of instruments.entries()) {
    const p = sandbox(floor)
    const r = p.run
    p.meta.gear = {}
    const i = r.cover.findIndex((_,j) => reading(p,j))
    const clue = reading(p,i)!
    assert.equal(clue.tool,floor)
    if (k === 0) assert.equal(clue.text,'?')
    if (k === 1) assert.ok(clue.text.split('–').map(Number).includes(r.cells[i]))
    assert.equal(restoreClue(p,i),false)
    const before = structuredClone(r)
    dig(p,i)
    assert.deepEqual(r,before)
    const bank = p.bank
    assert.ok(buyGear(p,floor))
    assert.ok(restoreClue(p,i))
    assert.equal(restoreClue(p,i),false)
    assert.deepEqual([r.actions,r.air],[0,startingOxygen])
    const saved = reload(p)
    assert.equal(reading(saved,i),undefined)
    assert.equal(saved.run.spent[floor],1)
    assert.ok(buyGear(saved,floor))
    assert.ok(buyGear(saved,floor))
    assert.equal(buyGear(saved,floor),false)
    assert.equal(saved.bank,bank - prices.reduce((sum,n) => sum + n))
  }
})

test('a mixed boss exhausts ranks one and two, and mid-board purchases cover the remaining clues', () => {
  const p = sandbox(25)
  const r = p.run
  for (const { floor: tool } of instruments) {
    p.meta.gear[tool] = 1
    const indices = Object.keys(r.partial).map(Number).filter(i => r.partial[i] === tool)
    for (const i of indices) {
      r.cover[i] = 'open'
      if (!charges(p,tool)) {
        assert.equal(restoreClue(p,i),false)
        assert.ok(buyGear(p,tool))
      }
      if (p.meta.gear[tool] < 3) assert.ok(restoreClue(p,i))
      assert.equal(reading(p,i),undefined)
    }
    assert.equal(p.meta.gear[tool],3)
  }
})

test('every repaired stop starts its depth with the promised cards', () => {
  const p = newProfile(123)
  p.cleared = 55
  p.meta = progression(56)
  for (const [i,stop] of stops.entries()) {
    assert.equal(depthOf(stop.floor),i + 2)
    p.bank = stop.cost
    assert.ok(repair(p,stop.floor))
    assert.ok(startRun(p,stop.floor,stop.floor * 1234))
    for (let k = 0; k < stop.picks; k++) {
      assert.equal(p.run.phase,'lift')
      advance(p,p.run.offers[k % 3])
    }
    assert.deepEqual([p.run.phase,p.run.floor,p.run.owned.length],['play',stop.floor,stop.picks])
  }
})

test('sandbox jumps apply powers before the opening and isolate unlocks and rewards', () => {
  const campaign = newProfile(555)
  campaign.run.haul = 9
  const before = structuredClone(campaign)
  const p = sandboxProfile(campaign, {
    floor: 40, seed: 33, bank: 550, health: 1, tool: 'helmet', allStops: true,
    owned: ['armor','lens','lens','life','insurance'],
  })
  const r = p.run
  assert.deepEqual([r.floor,r.hp,r.max,r.scans],[40,1,4,2])
  assert.ok(r.floorShield && r.regionShield && r.insured)
  assert.equal(p.repaired.length,stops.length)
  assert.ok(buyUpgrade(p,'health'))
  while (r.phase === 'play') digMine(p)
  assert.equal(r.phase,'lost')
  assert.ok(startRun(p,1,34))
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
  assert.equal(r.air,startingOxygen)
  dig(p,1)
  assert.equal(r.air,startingOxygen - 1)
  assert.equal(r.chords,1)
  assert.equal(r.phase,'draft')
  advance(p,r.offers[0])
  assert.equal(r.air,startingOxygen)
  assert.ok(scan(p))
  assert.equal(r.air,startingOxygen)
})

test('running out costs a heart for five oxygen, then a lifeline, then one final payout', () => {
  const p = newProfile(123)
  const r = p.run
  r.air = 0
  digSafe(p)
  assert.deepEqual([r.air,r.hp,r.hurt,r.paid],[4,2,true,false])
  r.revives = 1
  r.air = 0
  r.hp = 1
  digSafe(p)
  assert.deepEqual([r.hp,r.revives],[3,0])
  r.hp = 1
  r.air = 0
  r.haul = 12
  digSafe(p)
  digSafe(p)
  assert.deepEqual([r.phase,r.banked,p.bank],['lost',12,12])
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
    if (gate.prices.length) assert.ok(buyGear(p,gate.floor))
    else {
      assert.equal(buyGear(p,gate.floor),false)
      p.meta.cores = coreFloors.slice(1)
      advance(p,'next')
      assert.equal(p.run.floor,gate.floor)
      p.meta.cores = [...coreFloors]
    }
    assert.equal(p.bank,balance - (gate.prices[0] ?? 0))
    advance(p,'next')
    assert.equal(p.run.floor,next)
  }
})

test('upgrades spend the bank, help the current run at once, stop at their limit and persist across starts', () => {
  const p = newProfile(123)
  const r = p.run
  r.haul = 9999
  assert.equal(buyUpgrade(p,'health'),false)
  p.bank = 10000
  let spent = 0
  for (const key of ['tank','scans','start','rerolls'] as const) {
    assert.ok(buyUpgrade(p,key))
    spent += upgrades[key].price
  }
  for (let level = 1; level <= upgrades.health.max; level++) {
    assert.ok(buyUpgrade(p,'health'))
    spent += upgrades.health.price * level
  }
  assert.equal(buyUpgrade(p,'health'),false)
  assert.equal(p.bank,10000 - spent)
  const hearts = 3 + upgrades.health.max
  assert.deepEqual([r.air,r.scans,r.rerolls,r.hp,r.max],[capacity(p.meta),2,1,hearts,hearts])
  startRun(p,1,555)
  const next = p.run
  assert.equal(next.phase,'lift')
  const old = next.offers
  reroll(next)
  assert.equal(next.rerolls,0)
  assert.ok(next.offers.every(c => !old.includes(c)))
  advance(p,next.offers.find(c => c !== 'life')!)
  assert.deepEqual([next.air,next.hp,next.max],[capacity(p.meta),hearts,hearts])
})

test('in every depth of a hazard each protection rank strictly reduces the harm, down to none', () => {
  for (const hazard of hazards) for (let start = hazard.from; start <= Math.min(hazard.until, 60); start += 5) {
    const harm = [0,1,2].map(level => {
      const p = newProfile(1)
      p.meta.protection[hazard.from] = level
      let total = 0
      for (let floor = start; floor < start + 5; floor++) {
        p.run.floor = floor
        total += Number(hazardAt(p.meta,floor)?.hit ?? false)
        for (p.run.actions = 0; p.run.actions < 12; p.run.actions++) total += oxygenCost(p) - 1
      }
      return total
    })
    assert.ok(harm[0] > harm[1] && harm[1] > harm[2] && harm[2] === 0,`${hazard.name} from ${start}: ${harm}`)
  }
})

test('a hazard strikes when the floor is cleared unless protection covers it', () => {
  const [caveIn] = hazards
  const p = sandbox(1)
  const floors = Array.from({ length: caveIn.until - caveIn.from + 1 }, (_,i) => caveIn.from + i)
  const struck = () => floors.filter(floor => hazardAt(p.meta,floor)?.hit)
  function heartsAfter(floor: number) {
    const copy = sandboxProfile(p, { floor, seed: 111, bank: 0, tool: 'scanner', owned: [], health: 1, allStops: false })
    clearSafe(copy)
    return copy.run.hp
  }
  for (let level = 0; level < 2; level++) {
    const before = struck()
    assert.ok(buyProtection(p,caveIn.from))
    const spared = before.find(floor => !struck().includes(floor))!
    assert.equal(heartsAfter(spared),1)
    p.meta.protection[caveIn.from] = level
    assert.equal(heartsAfter(spared),0)
    p.meta.protection[caveIn.from] = level + 1
  }
  assert.equal(buyProtection(p,caveIn.from),false)
})

// Chord a fixed 3×5 board so that exactly `count` tiles open and the floor stays unfinished.
function chord(p: Profile, count: number, wrong = false) {
  const r = p.run
  const closed = [1,3,6,7].slice(0,count)
  r.width = 3
  r.partial = {}
  r.shapes = {}
  r.cells = [mine,1,0, 1,1,0, 1,1,1, 1,mine,1, 1,1,1]
  r.cover = r.cells.map((_,i) => i > 8 || closed.includes(i) ? 'closed' : 'open')
  r.cover[0] = wrong ? 'closed' : 'flag'
  if (wrong) r.cover[1] = 'flag'
  return dig(p,4)
}

test('big chords push a guardian back and can avert its strike', () => {
  const p = sandbox(15)
  const r = p.run
  const { damage, interval } = attack(p)!
  assert.deepEqual([r.strikeIn,r.strikes],[interval,0])
  chord(p,bigChord)
  assert.equal(r.strikeIn,interval)
  r.strikeIn = 6
  chord(p,bigChord - 1)
  assert.equal(r.strikeIn,5)
  chord(p,bigChord)
  assert.equal(r.strikeIn,4 + strikeDelay)
  r.strikeIn = 6
  chord(p,bigChord,true)
  assert.equal(r.strikeIn,5)
  const hp = r.hp = r.max = 10
  r.strikeIn = 1
  chord(p,bigChord)
  assert.deepEqual([r.strikeIn,r.strikes,r.hp],[strikeDelay,0,hp])
  r.strikeIn = 1
  assert.equal(chord(p,bigChord - 1),'Guardian strike')
  assert.deepEqual([r.strikeIn,r.strikes,r.hp],[interval,1,hp - damage])
})

test('Sonar cancels only the first strike, and armour bought mid-board softens the next without stopping it', () => {
  for (const floor of [15,25,45,55]) {
    const p = sandbox(floor,['pulse'])
    const r = p.run
    const { damage, interval } = attack(p)!
    r.hp = r.max = 20
    for (let k = 1; k < interval; k++) chord(p,1)
    assert.deepEqual([r.strikeIn,r.hp],[1,20])
    assert.equal(chord(p,1),'Sonar blocked the strike')
    assert.deepEqual([r.strikeIn,r.strikes,r.hp],[interval,1,20])
    chord(p,1)
    assert.ok(buyUpgrade(p,'armour'))
    assert.equal(r.strikeIn,interval - 1)
    r.strikeIn = 1
    assert.equal(chord(p,1),'Guardian strike')
    assert.equal(r.hp,20 - Math.max(1,damage - 1))
    while (buyUpgrade(p,'armour'));
    assert.equal(attack(p)!.damage,Math.max(1,damage - upgrades.armour.max))
  }
})

test('a mine hit is reported even when Sonar cancels a strike on the same dig', () => {
  const p = sandbox(15,['pulse'])
  p.run.strikeIn = 1
  assert.equal(digMine(p),'Mine hit')
  assert.equal(p.run.strikes,1)
})

test('mines and guardians hurt more with depth, and guardians strike faster', () => {
  for (const [floor,cost] of [[4,1],[5,2],[14,1],[15,2],[54,5],[55,6]]) {
    const p = sandbox(floor)
    const hp = p.run.hp = p.run.max = 10
    digMine(p)
    assert.equal(p.run.hp,hp - cost)
  }
  const guardians = [15,35,55,60,200].map(floor => attack(sandbox(floor))!)
  assert.deepEqual(guardians.map(g => g.damage),[2,6,10,11,39])
  assert.deepEqual(guardians.map(g => g.interval),[12,8,4,3,3])
})

test('Safety Net blocks one chord blast per run', () => {
  const p = sandbox(1,['insurance'])
  const r = p.run
  r.hp = r.max = 10
  const wrongChord = () => {
    r.cells = [mine,1,0,0,0,0,0,0,0,0,1,1,0,0,0,0,0,0,0,0]
    r.cover = r.cells.map(() => 'closed')
    r.cover[1] = 'open'
    flag(r,10)
    return dig(p,1)
  }
  assert.equal(wrongChord(),'Blast blocked')
  assert.deepEqual([r.hp,r.insured],[10,false])
  assert.equal(wrongChord(),'Mine hit')
  assert.equal(r.hp,9)
})
