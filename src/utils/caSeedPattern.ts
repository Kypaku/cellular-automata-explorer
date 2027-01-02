// Notation of the custom initial row: state digits, with repeats in brackets.
//   (01)        the pattern 01 repeated over all the free space of the row
//   (01*10)     the pattern 01 ten times
//   (01)110(01) cells 110 on a background of 01: several fills share the free space
// The count is inside the brackets, so the digits after them are always cells.
// An unclosed bracket counts as closed at the end, so a row can be read while it is typed.
import { sanitizeStateString, stateChar, stateDigitFromCharCode } from './caMath'

/** Longest text with brackets: it describes a row, so it may be longer than a narrow row. */
const MAX_NOTATION_LENGTH = 5000

interface SeedPart {
  cells: string
  /** How many times the cells are repeated; null = fill the free space. */
  times: number | null
}

/**
 * The seed text without characters that mean nothing there (a state the
 * automaton does not have, a stray bracket). Plain digits are cut at the row
 * width, as they always were.
 */
export function normalizeSeed(text: string, width: number, states: number): string {
  if (!text.includes('(')) {
    return sanitizeStateString(text, width, states)
  }
  let clean = ''
  let place: 'row' | 'pattern' | 'count' = 'row'
  for (let i = 0; i < text.length && clean.length < MAX_NOTATION_LENGTH; i++) {
    const char = text[i]
    if (char === '(' && place === 'row') {
      place = 'pattern'
      clean += char
    } else if (char === ')' && place !== 'row') {
      place = 'row'
      clean += char
    } else if (char === '*' && place === 'pattern') {
      place = 'count'
      clean += char
    } else if (place === 'count') {
      clean += char >= '0' && char <= '9' ? char : ''
    } else {
      const digit = stateDigitFromCharCode(text.charCodeAt(i))
      clean += digit >= 0 && digit < states ? stateChar(digit) : ''
    }
  }
  return clean
}

function parseSeed(clean: string): SeedPart[] {
  const parts: SeedPart[] = []
  for (const match of clean.matchAll(/\(([^*)]*)(?:\*(\d*))?\)?|[^(]+/g)) {
    const inBrackets = match[0][0] === '('
    const cells = inBrackets ? match[1] : match[0]
    if (cells) {
      parts.push({ cells, times: inBrackets ? (match[2] ? Number(match[2]) : null) : 1 })
    }
  }
  return parts
}

/** The cells (state digits, at most `width`) that a seed text stands for. */
export function expandSeed(text: string, width: number, states: number): string {
  const clean = normalizeSeed(text, width, states)
  if (!clean.includes('(')) {
    return clean
  }
  const parts = parseSeed(clean)
  const fills = parts.filter((part) => part.times === null).length
  const fixed = parts.reduce((sum, part) => sum + part.cells.length * (part.times ?? 0), 0)
  const free = Math.max(0, width - fixed)
  let row = ''
  let fill = 0
  parts.forEach((part, index) => {
    const size = part.cells.length
    if (part.times !== null) {
      const length = Math.min(size * part.times, width - row.length)
      row += part.cells.repeat(Math.ceil(length / size)).slice(0, length)
      return
    }
    const length = Math.floor((free * (fill + 1)) / fills) - Math.floor((free * fill) / fills)
    fill++
    const cells = part.cells.repeat(Math.ceil(length / size))
    // A fill before other cells is cut at the edge of the row, so the whole pattern stands next to them.
    row += index === 0 && parts.length > 1 ? cells.slice(cells.length - length) : cells.slice(0, length)
  })
  return row
}
