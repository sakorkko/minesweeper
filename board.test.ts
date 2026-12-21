import { test } from 'node:test'
import assert from 'node:assert/strict'
import { around, deal, generate, layout, mine, solve, type Board } from './board.ts'
import { startingOxygen } from './progression.ts'

const floors = [1, 2, 3, 4, 5, 6, 11, 16, 21, 26, 31, 36, 41, 46, 51, 56, 500]

function check(board: Board, floor: number) {
  const { width, rows, mines, pairs, opening, shapes } = layout(floor)
  assert.equal(board.width, width)
  assert.equal(board.cells.length, width * rows)
  assert.equal(board.cells.filter(n => n === mine).length, mines)
  for (const [i, value] of board.cells.entries()) {
    if (value === mine) assert.equal(board.cover[i], 'closed')
    else assert.equal(value, around(board, i).filter(j => board.cells[j] === mine).length)
  }
  assert.ok(board.cover.filter(c => c === 'open').length >= opening)
  const shaped = Object.keys(board.shapes).map(Number)
  assert.ok(shaped.length <= shapes && shaped.every(i => board.cells[i] > 0))
  if (shapes) assert.ok(shaped.length)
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
    const board = deal({ seed: layout(floor).fallback }, floor)
    assert.ok(board, `floor ${floor}`)
    check(board, floor)
  }
})

test('two clues are combined only when single clues stall', () => {
  // 1-2-1 under a closed row: the outer tiles are mines, the middle one is safe.
  const board: Board = {
    width: 3,
    cells: [mine, 2, mine, 1, 2, 1],
    cover: ['closed', 'closed', 'closed', 'open', 'open', 'open'],
    shapes: {},
  }
  const before = structuredClone(board)
  assert.deepEqual(solve(board), { cleared: true, digs: 1, pairs: 1 })
  assert.deepEqual(solve(board, { 4: 10 }), { cleared: false, digs: 0, pairs: 0 })
  assert.deepEqual(board, before)
})

test('a board that needs a guess is not cleared', () => {
  const board: Board = { width: 2, cells: [mine, 1, 1, 1], cover: ['closed', 'closed', 'open', 'open'], shapes: {} }
  assert.deepEqual(solve(board), { cleared: false, digs: 0, pairs: 0 })
})

test('shaped numbers see eight tiles two steps out, cut off at the walls', () => {
  const board: Board = { width: 5, cells: Array(25).fill(0), cover: Array(25).fill('closed'), shapes: { 12: 'plus', 5: 'plus', 24: 'cross' } }
  const sees = (i: number) => around(board, i).toSorted((a, b) => a - b)
  assert.deepEqual(sees(12), [2, 7, 10, 11, 13, 14, 17, 22])
  assert.deepEqual(sees(5), [0, 6, 7, 10, 15])
  assert.deepEqual(sees(24), [12, 18])
  board.shapes[12] = 'cross'
  assert.deepEqual(sees(12), [0, 4, 6, 8, 16, 18, 20, 24])
  assert.deepEqual(sees(11), [5, 6, 7, 10, 12, 15, 16, 17])
})
