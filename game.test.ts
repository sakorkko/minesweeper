import { test } from 'node:test'
import assert from 'node:assert/strict'
import { around, fallback, generate, mine, random, solvable } from './board.ts'
import { advance, cards, chordTargets, dig, flag, newRun, scan, type Profile } from './game.ts'

function profile(): Profile {
  return { bank: 0, best: 0, unlocked: ['scanner'], tool: 'scanner', muted: true, run: newRun('scanner', 123) }
}

test('openings are deducible and each fallback seed passes on its first attempt', () => {
  const rng = { seed: 812 }
  for (let floor = 1; floor <= 10; floor++) {
    const start = { seed: fallback[floor - 1] }
    for (let i = 0; i < 30; i++) {
      const b = generate(i ? rng : start, floor)
      assert.equal(b.cells.filter(n => n === mine).length, floor + 8)
      for (const [j, value] of b.cells.entries()) {
        if (value === mine) assert.equal(b.cover[j], 'closed')
        else assert.equal(value, around(b, j).filter(k => b.cells[k] === mine).length)
      }
      assert.ok(solvable(b))
    }
    const oneAttempt = { seed: fallback[floor - 1] }
    for (let j = 0; j < 10 + floor; j++) random(oneAttempt, 1)
    assert.equal(start.seed, oneAttempt.seed)
  }
})

test('shields trigger blast powers, only the first paid hit earns crystals and death banks once', () => {
  const p = profile()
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
  const p = profile()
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

test('a saved run can be resumed through all six drafts, including an exhausted family', () => {
  const p = profile()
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
      assert.ok(r.offers.every(c => !r.owned.includes(c)))
      advance(p,r.offers.find(c => cards[c][0] === 'Scout') ?? r.offers[0])
    } else if (r.phase === 'camp') advance(p,'stash')
    else if (r.phase === 'next') advance(p,'next')
  }
  assert.deepEqual(picks,[1,2,3,5,6,8])
  assert.equal(r.phase,'won')
  assert.equal(p.best,p.bank)
  assert.equal(p.bank,r.haul)
  assert.ok(p.bank >= 16)
})
