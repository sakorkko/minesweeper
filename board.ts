import { depthOf, startingOxygen } from './progression.ts'

export const mine = -1
export type Cover = 'closed' | 'open' | 'flag' | 'mark'
export type Board = { width: number, cells: number[], cover: Cover[] }
export type Seed = { seed: number }

export function random(state: Seed, limit: number) {
  state.seed = (Math.imul(state.seed, 1664525) + 1013904223) >>> 0
  return Math.floor(state.seed / 2 ** 32 * limit)
}

const neighbors = new Map<string, number[][]>()

export function around({ width, cells }: Board, i: number) {
  const size = cells.length
  const key = `${width}x${size}`
  let table = neighbors.get(key)
  if (!table) {
    const offsets = [-width-1, -width, -width+1, -1, 1, width-1, width, width+1]
    table = cells.map((_, index) => offsets.map(d => index + d)
      .filter(j => j >= 0 && j < size && Math.abs(index % width - j % width) <= 1))
    neighbors.set(key, table)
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
  3472172450, 4129299619, 1088897047, 3343708341, 4100408789, 1834493698,
]
const attempts = 1000

export function layout(floor: number) {
  const depth = depthOf(floor)
  const mines = depth === 1 ? 12 + floor : Math.min(25, 16 + depth)
  return {
    width: 10, rows: 12, mines,
    pairs: depth < 3 ? 0 : depth < 5 ? 1 : depth < 8 ? 2 : 3,
    opening: depth === 1 ? 36 : 12,
    fallback: fallbackSeeds[mines - 13],
  }
}

export function generate(state: Seed, floor: number): Board {
  const { width, rows, mines, pairs, opening, fallback } = layout(floor)
  const size = width * rows
  const indices = Array.from({ length: size }, (_, i) => i)
  for (let attempt = 0; attempt <= attempts; attempt++) {
    const rng = attempt === attempts ? { seed: fallback } : state
    const board: Board = { width, cells: Array(size).fill(0), cover: Array(size).fill('closed') }
    const start = (1 + random(rng, rows - 2)) * width + 1 + random(rng, width - 2)
    const safe = [start, ...around(board, start)]
    const pool = indices.filter(i => !safe.includes(i))
    for (let k = 0; k < mines; k++) {
      const [i] = pool.splice(random(rng, pool.length), 1)
      board.cells[i] = mine
      for (const j of around(board, i)) if (board.cells[j] !== mine) board.cells[j]++
    }
    const opened = reveal(board, start)
    if (opened < opening || opened > size * 0.53) continue
    const solution = solve(board)
    if (solution.cleared && solution.digs <= startingOxygen &&
        (pairs ? solution.pairs >= pairs : !solution.pairs)) return board
  }
  throw new Error('No playable opening')
}
