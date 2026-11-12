import type { RuleParts } from '../../types/ca'
import {
  getConfig, normalizeStateCount, padRight, sanitizeStateString, stateChar, stateDigitAt, totalisticTable,
} from '../caMath'

/** The grid is drawn only up to this many entries; past it the picture stops being readable. */
export const RULE_TABLE_LIMIT = 256

/** One input of the rule and the state it gives. */
export interface RuleTableEntry {
  /** Position in the rule: the neighborhood value (leftmost cell most significant) or the neighbor sum. */
  index: number
  /** Cells of the neighborhood, left to right; for a sum, one example neighborhood with that sum. */
  cells: number[]
  /** Totalistic rules only: the neighbor sum this entry stands for. */
  sum?: number
  output: number
}

export type RuleTableView =
  | { shown: true; kind: 'local' | 'totalistic'; k: number; n: number; entries: RuleTableEntry[] }
  | { shown: false; reason: string }

/** Cells of the neighborhood with value `index`, left to right (leftmost is most significant). */
export function neighborhoodCells(index: number, k: number, n: number): number[] {
  const cells = new Array<number>(n)
  let rest = index
  for (let at = n - 1; at >= 0; at--) {
    cells[at] = rest % k
    rest = Math.floor(rest / k)
  }
  return cells
}

/** One neighborhood whose cells add up to `sum`: the largest states first, from the left. */
export function exampleCellsForSum(sum: number, k: number, n: number): number[] {
  const cells = new Array<number>(n)
  let rest = sum
  for (let at = 0; at < n; at++) {
    cells[at] = Math.min(k - 1, rest)
    rest -= cells[at]
  }
  return cells
}

/** How many entries the table of a rule has: k^n neighborhoods or (k-1)*n+1 sums. */
export function ruleTableSize(kind: 'local' | 'totalistic', k: number, n: number): number {
  return kind === 'local' ? k ** n : (k - 1) * n + 1
}

/** The next state on a click (wrapping k-1 → 0), the previous one when `direction` is -1. */
export function cycleOutput(output: number, k: number, direction: 1 | -1 = 1): number {
  return (((output + direction) % k) + k) % k
}

/**
 * The rule as a list of entries in Wolfram's order: the largest input first,
 * so an elementary rule reads 111, 110, …, 000 like the classic pictures.
 */
export function ruleTableView(parts: RuleParts): RuleTableView {
  if (parts.mode !== 'local' && parts.mode !== 'totalistic') {
    return { shown: false, reason: 'Descendants rules have no table of neighborhoods, so there is nothing to show here.' }
  }
  const depth = parts.depth ?? 1
  if (depth !== 1) {
    return {
      shown: false,
      reason: `The table is drawn only for rules that read one previous row. This rule reads ${depth}, so its inputs are blocks of ${depth} rows.`,
    }
  }
  const k = normalizeStateCount(parts.stateCount)
  const n = getConfig(k, parts.neighborhood, 1).neighborhood
  const kind = parts.mode
  const size = ruleTableSize(kind, k, n)
  if (size > RULE_TABLE_LIMIT) {
    const what = kind === 'local' ? `${k} states and ${n} cells give ${size} neighborhoods` : `${k} states and ${n} cells give ${size} sums`
    return {
      shown: false,
      reason: `The table is hidden: ${what}, more than the ${RULE_TABLE_LIMIT} that fit in a readable grid. Edit the rule in Rule Controls or in the legend instead.`,
    }
  }
  const entries: RuleTableEntry[] = []
  if (kind === 'local') {
    const digits = padRight(sanitizeStateString(parts.localRule, size, k), size)
    for (let index = size - 1; index >= 0; index--) {
      entries.push({ index, cells: neighborhoodCells(index, k, n), output: stateDigitAt(digits, index) })
    }
  } else {
    const sums = totalisticTable(parts.code, k, n, 1, parts.totalisticRule)
    for (let sum = size - 1; sum >= 0; sum--) {
      entries.push({ index: sum, cells: exampleCellsForSum(sum, k, n), sum, output: sums[sum] })
    }
  }
  return { shown: true, kind, k, n, entries }
}

/** Screen-reader name of an output cell, e.g. "neighborhood 1 1 0 → 1, click to change". */
export function entryLabel(entry: RuleTableEntry): string {
  const input = entry.sum === undefined ? `neighborhood ${entry.cells.map(stateChar).join(' ')}` : `neighbor sum ${entry.sum}`
  return `${input} → ${stateChar(entry.output)}, click to change`
}

/**
 * A click on a template rule that has templates with a random output: the
 * clicked template gets the next fixed state, the other random templates stay.
 */
export function cycleKeepingRandom(
  rule: string,
  options: Record<string, string>,
  k: number,
  n: number,
  index: number,
  direction: 1 | -1 = 1,
): { rule: string; options: Record<string, string> } {
  const size = ruleTableSize('local', k, n)
  const digits = padRight(sanitizeStateString(rule, size, k), size)
  if (!Number.isInteger(index) || index < 0 || index >= size) return { rule: digits, options: { ...options } }
  const rest = { ...options }
  delete rest[String(index)]
  const next = stateChar(cycleOutput(stateDigitAt(digits, index), k, direction))
  return { rule: digits.slice(0, index) + next + digits.slice(index + 1), options: rest }
}
