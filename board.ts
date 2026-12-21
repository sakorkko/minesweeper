import { depthOf, startingOxygen } from './progression.ts'

export const mine = -1
export type Cover = 'closed' | 'open' | 'flag' | 'mark'
// Every number sees up to eight tiles. Most see the ring around them, a shaped one reaches two tiles out in four directions.
export type Shape = 'plus' | 'cross'
export type Board = { width: number, cells: number[], cover: Cover[], shapes: Record<number, Shape> }
export type Seed = { seed: number }

export function random(state: Seed, limit: number) {
  state.seed = (Math.imul(state.seed, 1664525) + 1013904223) >>> 0
  return Math.floor(state.seed / 2 ** 32 * limit)
}

const straight = [[0,-1], [-1,0], [1,0], [0,1]]
const diagonal = [[-1,-1], [1,-1], [-1,1], [1,1]]
const twice = (steps: number[][]) => steps.flatMap(([x, y]) => [[x, y], [2 * x, 2 * y]])
const sight = { ring: [...diagonal, ...straight], plus: twice(straight), cross: twice(diagonal) }
const seen = new Map<string, number[][]>()

// The tiles a number counts.
export function around({ width, cells, shapes }: Board, i: number) {
  const shape = shapes[i] ?? 'ring'
  const key = `${shape}${width}x${cells.length}`
  let table = seen.get(key)
  if (!table) {
    table = cells.map((_, index) => sight[shape].flatMap(([dx, dy]) => {
      const x = index % width + dx
      const j = index + dx + dy * width
      return x >= 0 && x < width && j >= 0 && j < cells.length ? [j] : []
    }).sort((a, b) => a - b))
    seen.set(key, table)
  }
  return table[i]
}

export function reveal(board: Board, i: number): number {
  if (board.cover[i] !== 'closed') return 0
  board.cover[i] = 'open'
  let opened = 1
  if (board.cells[i] === 0) {
    for (const j of around(board, i)) opened += reveal(board, j)
  }
  return opened
}

export function cleared(board: Board) {
  return board.cells.every((v, i) => v === mine || board.cover[i] === 'open')
}

// Play out a copy of the board from its visible clues, never guessing. `digs` is the oxygen spent: one per chord or lone
// tile, whatever it cascades to. Two clues are combined only when single clues stall. Each stall applies every pair that
// works and counts once, so no order of play needs fewer than `pairs` combined deductions.
export function solve(board: Board, obscured?: Record<number, number>) {
  const { cells } = board
  const view = { ...board, cover: [...board.cover] }
  const { cover } = view
  let digs = 0
  let pairs = 0

  function clue(i: number) {
    if (cover[i] !== 'open' || cells[i] <= 0 || obscured?.[i]) return
    let left = cells[i]
    const closed: number[] = []
    for (const j of around(view, i)) {
      if (cover[j] === 'closed') closed.push(j)
      else if (cells[j] === mine) left--
    }
    if (closed.length) return { closed, left }
  }

  function single() {
    let progress = false
    for (let i = 0; i < cells.length; i++) {
      const c = clue(i)
      if (!c || (c.left && c.left !== c.closed.length)) continue
      progress = true
      if (!c.left) digs++
      for (const j of c.closed) {
        if (c.left) cover[j] = 'flag'
        else reveal(view, j)
      }
    }
    return progress
  }

  function pair() {
    const clues = cells.flatMap((_, i) => clue(i) ?? [])
    let progress = false
    for (const a of clues) for (const b of clues) {
      if (a.left < b.left) continue
      const mines = a.closed.filter(j => !b.closed.includes(j))
      if (a.left - b.left !== mines.length) continue
      const safe = b.closed.filter(j => !a.closed.includes(j))
      if (mines.length + safe.length) progress = true
      for (const j of mines) cover[j] = 'flag'
      for (const j of safe) if (reveal(view, j)) digs++
    }
    if (progress) pairs++
    return progress
  }

  while (single() || pair());
  return { cleared: cleared(view), digs, pairs }
}

// A seed for each mine count from 13 whose first attempt is playable.
const fallbackSeeds = [
  3033245753, 201099932, 1289932891, 1602865380, 1667659771, 2456553461, 704178471,
  3255892110, 114436102, 2542671889, 1397505285, 1883695549, 3846585292,
]
const attempts = 1000

export function layout(floor: number) {
  const depth = depthOf(floor)
  const mines = depth === 1 ? 12 + floor : Math.min(25, 16 + depth)
  return {
    width: 10, rows: 12, mines,
    pairs: depth < 3 ? 0 : depth < 5 ? 1 : 2,
    opening: depth === 1 ? 36 : 12,
    shapes: depth < 4 ? 0 : depth < 5 ? 8 : 12,
    fallback: fallbackSeeds[mines - 13],
  }
}

// Reshape some numbers, starting with one in view. Shaped numbers always see a mine, so openings stay as they were.
function reshape(board: Board, count: number, rng: Seed) {
  const { cells, cover, shapes } = board
  const numbers = cells.flatMap((n, i) => n > 0 ? [i] : [])
  const visible = numbers.filter(i => cover[i] === 'open')
  for (let k = 0; k < count; k++) {
    const pool = (k ? numbers : visible).filter(i => !shapes[i])
    const i = pool[random(rng, pool.length)]
    shapes[i] = k % 2 ? 'cross' : 'plus'
    const mines = around(board, i).filter(j => cells[j] === mine).length
    if (mines) cells[i] = mines
    else delete shapes[i]
  }
}

// One try at a board for this floor, if it turns out playable.
export function deal(rng: Seed, floor: number): Board | undefined {
  const { width, rows, mines, pairs, opening, shapes } = layout(floor)
  const size = width * rows
  const board: Board = { width, cells: Array(size).fill(0), cover: Array(size).fill('closed'), shapes: {} }
  const start = (1 + random(rng, rows - 2)) * width + 1 + random(rng, width - 2)
  const safe = [start, ...around(board, start)]
  const pool = Array.from({ length: size }, (_, i) => i).filter(i => !safe.includes(i))
  for (let k = 0; k < mines; k++) {
    const [i] = pool.splice(random(rng, pool.length), 1)
    board.cells[i] = mine
    for (const j of around(board, i)) if (board.cells[j] !== mine) board.cells[j]++
  }
  const opened = reveal(board, start)
  if (opened < opening || opened > size * 0.53) return
  if (shapes) reshape(board, shapes, rng)
  const solution = solve(board)
  if (solution.cleared && solution.digs <= startingOxygen &&
      (pairs ? solution.pairs >= pairs : !solution.pairs)) return board
}

export function generate(state: Seed, floor: number): Board {
  for (let attempt = 0; attempt < attempts; attempt++) {
    const board = deal(state, floor)
    if (board) return board
  }
  const board = deal({ seed: layout(floor).fallback }, floor)
  if (!board) throw new Error('No playable opening')
  return board
}
