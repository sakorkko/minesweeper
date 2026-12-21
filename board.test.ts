import { test } from 'node:test'
import assert from 'node:assert/strict'
import { around, generate, layout, mine, random, solve, type Board } from './board.ts'
import { startingOxygen } from './progression.ts'

const floors = [1, 2, 3, 4, 5, 6, 11, 16, 21, 26, 31, 36, 41, 46, 51, 56, 500]

function check(board: Board, floor: number) {
  const { width, rows, mines, pairs, opening } = layout(floor)
  assert.equal(board.width, width)
  assert.equal(board.cells.length, width * rows)
  assert.equal(board.cells.filter(n => n === mine).length, mines)
  for (const [i, value] of board.cells.entries()) {
    if (value === mine) assert.equal(board.cover[i], 'closed')
    else assert.equal(value, around(board, i).filter(j => board.cells[j] === mine).length)
  }
  assert.ok(board.cover.filter(c => c === 'open').length >= opening)
  const solution = solve(board)
  assert.ok(solution.cleared)
  assert.ok(solution.digs <= startingOxygen)
  if (pairs) assert.ok(solution.pairs >= pairs)
  else assert.equal(solution.pairs, 0)
}

test('every depth deals correct boards that need its deductions, fit the oxygen and never need a guess', () => {
  const rng = { seed: 812 }
  for (const floor of floors) for (let n = 0; n < 40; n++) check(generate(rng, floor), floor)
})

test('each fallback seed is playable on its first attempt', () => {
  for (const floor of floors) {
    const { mines, fallback } = layout(floor)
    const state = { seed: fallback }
    check(generate(state, floor), floor)
    // One attempt draws two numbers for the start and one per mine.
    const once = { seed: fallback }
    for (let n = 0; n < 2 + mines; n++) random(once, 1)
    assert.equal(state.seed, once.seed)
  }
})

test('two clues are combined only when single clues stall', () => {
  // 1-2-1 under a closed row: the outer tiles are mines, the middle one is safe.
  const board: Board = {
    width: 3,
    cells: [mine, 2, mine, 1, 2, 1],
    cover: ['closed', 'closed', 'closed', 'open', 'open', 'open'],
  }
  const before = structuredClone(board)
  assert.deepEqual(solve(board), { cleared: true, digs: 1, pairs: 1 })
  assert.deepEqual(solve(board, { 4: 10 }), { cleared: false, digs: 0, pairs: 0 })
  assert.deepEqual(board, before)
})

test('a board that needs a guess is not cleared', () => {
  const board: Board = { width: 2, cells: [mine, 1, 1, 1], cover: ['closed', 'closed', 'open', 'open'] }
  assert.deepEqual(solve(board), { cleared: false, digs: 0, pairs: 0 })
})
