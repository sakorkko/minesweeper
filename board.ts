import { startingOxygen } from './progression.ts'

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

// Deduce from visible clues only. Every accepted opening has a path without powers.
export function solvable({ width, cells, cover }: Board, obscured?: Record<number,number>, oxygen = Infinity) {
  const view = [...cover]
  const board = { width, cells, cover: view }
  let changed
  do {
    changed = false
    for (let i = 0; i < cells.length; i++) {
      if (view[i] !== 'open' || cells[i] <= 0 || obscured?.[i]) continue
      const nearby = around(board, i)
      const left = cells[i] - nearby.filter(j => view[j] === 'flag').length
      const unknown = nearby.filter(j => view[j] === 'closed')
      if (!unknown.length || (left !== 0 && left !== unknown.length)) continue
      // A productive chord costs one oxygen, regardless of its cascade.
      if (left === 0 && --oxygen < 0) return false
      changed = true
      for (const j of unknown) {
        if (left) view[j] = 'flag'
        else reveal(board, j)
      }
    }
  } while (changed)
  return cleared(board)
}

// A verified fallback seed for each mine count, starting at 13 mines.
const fallbackSeeds = [
  3033245753, 201099932, 1289932891, 1602865380, 1667659771, 2456553461, 2031595257,
  3671270265, 345045360, 2993314877, 975140036, 1811689502, 3572125664,
]

export function layout(floor: number) {
  const count = floor <= 5 ? 12 + floor : Math.min(25, 18 + Math.floor((floor - 1) / 20))
  return [10, 12, count, fallbackSeeds[count - 13]]
}

export function generate(state: Seed, floor: number): Board {
  const [width, rows, count, fallback] = layout(floor)
  const openingDepth = floor <= 5
  const size = width * rows
  const indices = Array.from({ length: size }, (_, i) => i)
  for (let attempt = 0; attempt <= 256; attempt++) {
    const rng = attempt === 256 ? { seed: fallback } : state
    const board: Board = { width, cells: Array(size).fill(0), cover: Array(size).fill('closed') }
    const start = (1 + random(rng, rows - 2)) * width + 1 + random(rng, width - 2)
    const safe = [start, ...around(board, start)]
    const pool = indices.filter(i => !safe.includes(i))
    for (let k = 0; k < count; k++) {
      const [i] = pool.splice(random(rng, pool.length), 1)
      board.cells[i] = mine
      for (const j of around(board, i)) if (board.cells[j] !== mine) board.cells[j]++
    }
    const opened = reveal(board, start)
    if (opened >= (openingDepth ? 36 : 12) && opened <= size * 0.53 &&
        solvable(board, undefined, openingDepth ? startingOxygen : Infinity)) return board
  }
  throw new Error('No playable opening')
}
