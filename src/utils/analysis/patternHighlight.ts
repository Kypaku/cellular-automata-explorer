// "Highlight patterns" helpers: which W×H patterns a diagram holds, and which of
// its cells belong to the patterns chosen for highlighting. Unlike the "convert
// to patterns" map (patternMap.ts), a pattern counts wherever it occurs, not only
// where it lines up with a grid of blocks.
import type { HighlightPattern, PatternCount, PatternMatches } from '../../types/ca'
import { patternMatchesAt } from './customSearch'

/** The `limit` most frequent width×height patterns of the diagram, and how many distinct ones (`total`) it holds. */
export function countPatterns(
  rows: Uint8Array[],
  width: number,
  height: number,
  limit = Infinity
): { total: number; patterns: PatternCount[] } {
  const fieldWidth = rows.length > 0 ? rows[0].length : 0
  const lines = rows.map((row) => {
    let line = ''
    for (let x = 0; x < row.length; x++) {
      line += String.fromCharCode(row[x])
    }
    return line
  })
  const found = new Map<string, number>()
  for (let y0 = 0; y0 + height <= rows.length; y0++) {
    for (let x0 = 0; x0 + width <= fieldWidth; x0++) {
      let key = ''
      for (let y = 0; y < height; y++) {
        key += lines[y0 + y].slice(x0, x0 + width)
      }
      found.set(key, (found.get(key) ?? 0) + 1)
    }
  }
  const patterns = [...found]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([key, count]) => ({ cells: Array.from(key, (char) => char.charCodeAt(0)), count }))
  return { total: found.size, patterns }
}

/**
 * Finds every place of every pattern (they may overlap). `owner` holds, for each
 * cell of the diagram (row-major), 1 + the index of the first pattern in the list
 * that covers it, or 0. A pattern made only of "any" cells matches nothing.
 */
export function matchPatterns(rows: Uint8Array[], patterns: readonly HighlightPattern[]): PatternMatches {
  const fieldHeight = rows.length
  const fieldWidth = fieldHeight > 0 ? rows[0].length : 0
  const owner = new Uint16Array(fieldWidth * fieldHeight)
  const noVariables = new Int32Array(1)
  const counts = patterns.map(({ width, height, cells }, index) => {
    if (cells.every((cell) => cell < 0)) {
      return 0
    }
    let count = 0
    for (let y0 = 0; y0 + height <= fieldHeight; y0++) {
      for (let x0 = 0; x0 + width <= fieldWidth; x0++) {
        if (!patternMatchesAt(rows, x0, y0, width, height, cells, noVariables)) {
          continue
        }
        count += 1
        for (let y = y0; y < y0 + height; y++) {
          for (let i = y * fieldWidth + x0; i < y * fieldWidth + x0 + width; i++) {
            if (owner[i] === 0) {
              owner[i] = index + 1
            }
          }
        }
      }
    }
    return count
  })
  return { owner, counts }
}
