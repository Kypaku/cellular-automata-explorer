import type { RuleParts } from '../../types/ca'
import {
  LOCAL_MATERIALIZE_LIMIT, MAX_STATE_COUNT, getConfig, normalizeStateCount,
  sanitizeStateString, stateChar, stateDigitAt, totalisticTable,
} from '../caMath'

/** Leftmost cell is most significant: index = (...(s0*k + s1)*k + ...). */
export interface RuleTable {
  k: number
  n: number
  table: number[]
}

/** A centered, spatial rule of temporal depth 1; omitted tags mean local/D=1. */
export interface CARule extends RuleTable {
  D?: 1
  mode?: 'local'
}

/** General table used by metrics, including totalistic and temporal rules. */
export interface Rule extends RuleTable {
  D: number
  mode: 'local' | 'totalistic'
}

/** Validate a materialized centered rule, including rules compiled from formulas. */
export function validateRule(rule: CARule): void {
  const { k, n, table } = rule
  if ((rule.D !== undefined && rule.D !== 1) || (rule.mode !== undefined && rule.mode !== 'local')) {
    throw new RangeError('ca03: only local tables at depth = 1 are supported')
  }
  if (!Number.isInteger(k) || k < 2 || k > MAX_STATE_COUNT || !Number.isInteger(n) || n < 1 || n % 2 !== 1) {
    throw new RangeError('ca03: k must be 2..36 and n a positive odd integer')
  }
  if (!Number.isSafeInteger(k ** n) || table.length !== k ** n) {
    throw new RangeError('ca03: table length must be k^n')
  }
  for (const value of table) {
    if (!Number.isInteger(value) || value < 0 || value >= k) {
      throw new RangeError('ca03: table outputs must be integers in 0..k-1')
    }
  }
}

/** Expand project local/totalistic rules into a local table, matching createEvolver. */
export function toTable(parts: RuleParts): RuleTable {
  if (parts.mode !== 'local' && parts.mode !== 'totalistic') {
    throw new RangeError('ca03: descendants rules cannot be converted to a local table')
  }
  if (parts.depth !== undefined && parts.depth !== 1) {
    throw new RangeError('ca03: only depth = 1 is supported')
  }
  const k = normalizeStateCount(parts.stateCount)
  const config = getConfig(k, parts.neighborhood, 1)
  if (config.localDigits > LOCAL_MATERIALIZE_LIMIT) {
    throw new RangeError(`ca03: table exceeds materialization limit ${LOCAL_MATERIALIZE_LIMIT}`)
  }
  const n = config.neighborhood
  const table = new Array<number>(config.localDigits)
  if (parts.mode === 'local') {
    const digits = sanitizeStateString(parts.localRule, config.localDigits, k)
    for (let index = 0; index < table.length; index++) table[index] = stateDigitAt(digits, index)
  } else {
    const sums = totalisticTable(parts.code, k, n, 1, parts.totalisticRule)
    for (let index = 0; index < table.length; index++) {
      let value = index, sum = 0
      for (let cell = 0; cell < n; cell++) {
        sum += value % k
        value = Math.floor(value / k)
      }
      table[index] = sums[sum]
    }
  }
  return { k, n, table }
}

/** Preserve all digits exactly; project local rules store the table, not a numeric code. */
export function fromTable(rule: RuleTable): RuleParts {
  validateRule(rule)
  if (![3, 5, 7].includes(rule.n)) {
    throw new RangeError('ca03: project neighborhoods must be 3, 5 or 7')
  }
  if (rule.table.length > LOCAL_MATERIALIZE_LIMIT) {
    throw new RangeError(`ca03: table exceeds materialization limit ${LOCAL_MATERIALIZE_LIMIT}`)
  }
  return {
    stateCount: rule.k, neighborhood: rule.n, depth: 1, mode: 'local',
    code: 0, localRule: rule.table.map(stateChar).join(''),
  }
}
