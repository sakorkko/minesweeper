export const width = 9
export const mine = -1
export type Cover = 'closed' | 'open' | 'flag' | 'mark'
export type Board = { cells: number[], cover: Cover[] }
export type Seed = { seed: number }

export function random(state: Seed, limit: number) {
  state.seed = (Math.imul(state.seed, 1664525) + 1013904223) >>> 0
  return Math.floor(state.seed / 2 ** 32 * limit)
}

const neighbors = Array.from({ length: 90 }, (_, i) =>
  [-10, -9, -8, -1, 1, 8, 9, 10].map(d => i + d)
    .filter(j => j >= 0 && Math.abs(i % width - j % width) <= 1))

export function around(board: Board, i: number) {
  return neighbors[i].filter(j => j < board.cells.length)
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
export function solvable({ cells, cover }: Board) {
  const view = [...cover]
  const board = { cells, cover: view }
  let changed
  do {
    changed = false
    for (let i = 0; i < cells.length; i++) {
      if (view[i] !== 'open' || cells[i] <= 0) continue
      const nearby = around(board, i)
      const left = cells[i] - nearby.filter(j => view[j] === 'flag').length
      const unknown = nearby.filter(j => view[j] === 'closed')
      if (!unknown.length || (left !== 0 && left !== unknown.length)) continue
      changed = true
      for (const j of unknown) {
        if (left) view[j] = 'flag'
        else reveal(board, j)
      }
    }
  } while (changed)
  return cleared(board)
}

// One tested opening per floor if the random candidate budget is exhausted.
export const fallback = [2370102688, 1496556984, 3544009607, 812, 812, 812, 4136495455, 2317057454, 1354031644, 768565188]

export function generate(state: Seed, floor: number): Board {
  const rows = 7 + Math.floor((floor - 1) / 3)
  const size = width * rows
  const indices = Array.from({ length: size }, (_, i) => i)
  const count = 8 + floor
  for (let attempt = 0; attempt <= 256; attempt++) {
    const rng = attempt === 256 ? { seed: fallback[floor - 1] } : state
    const board: Board = { cells: Array(size).fill(0), cover: Array(size).fill('closed') }
    const start = (1 + random(rng, rows - 2)) * width + 1 + random(rng, width - 2)
    const safe = [start, ...around(board, start)]
    const pool = indices.filter(i => !safe.includes(i))
    for (let k = 0; k < count; k++) {
      const [i] = pool.splice(random(rng, pool.length), 1)
      board.cells[i] = mine
      for (const j of around(board, i)) if (board.cells[j] !== mine) board.cells[j]++
    }
    const opened = reveal(board, start)
    if (opened >= 12 && opened <= size * 0.53 && solvable(board)) return board
  }
  throw new Error('No playable opening')
}
