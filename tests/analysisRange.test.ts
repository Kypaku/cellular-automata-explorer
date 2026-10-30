// "code from" / "code to" in the analysis panels when the rule space is past
// 2^53: bounds are exact integers (never "1.57e+27") capped at the largest
// code an in-order scan can address exactly.
import { describe, expect, it } from 'vitest'
import { buildAnalysisParts } from '../src/utils/analysis/shared'
import {
  RANGE_SCAN_MAX,
  clampRangeCode,
  getConfig,
  ruleCodeExceedsSafeInteger,
  totalisticCodeStringToRule,
  totalisticTable,
} from '../src/utils/caMath'

// 3 states, 7 cells, 4 previous rows: 3^57 totalistic codes.
const BIG = { states: 3, neighborhood: 7, depth: 4 }
const bigMax = getConfig(BIG.states, BIG.neighborhood, BIG.depth).totalisticMax

describe('clampRangeCode', () => {
  it('caps a big rule space at 2^53 - 1, printed without an exponent', () => {
    expect(ruleCodeExceedsSafeInteger('totalistic', BIG.states, BIG.neighborhood, BIG.depth)).toBe(true)
    expect(bigMax).toBeGreaterThan(RANGE_SCAN_MAX)
    expect(String(bigMax)).toContain('e+')
    expect(RANGE_SCAN_MAX).toBe(2 ** 53 - 1)
    const to = clampRangeCode(bigMax, bigMax)
    expect(to).toBe(RANGE_SCAN_MAX)
    expect(String(to)).toBe('9007199254740991')
  })

  it('reads long digit text exactly (BigInt), clamping instead of rounding', () => {
    expect(clampRangeCode('1570042899082081611640534563', bigMax)).toBe(RANGE_SCAN_MAX)
    expect(clampRangeCode('9007199254740990', bigMax)).toBe(9007199254740990)
    expect(clampRangeCode(' 9007199254740991 ', bigMax)).toBe(RANGE_SCAN_MAX)
    expect(clampRangeCode('9007199254740992', bigMax)).toBe(RANGE_SCAN_MAX)
    expect(clampRangeCode('123', bigMax)).toBe(123)
  })

  it('keeps small rule spaces as before', () => {
    expect(clampRangeCode(300, 255)).toBe(255)
    expect(clampRangeCode(-4, 255)).toBe(0)
    expect(clampRangeCode(12.7, 255)).toBe(12)
    expect(clampRangeCode('1e30', 255)).toBe(255)
    expect(clampRangeCode('', 255, 7)).toBe(7)
    expect(clampRangeCode('abc', 255)).toBe(0)
    expect(clampRangeCode(Number.NaN, 255)).toBe(0)
    // Math.pow overflow of a huge local space still caps at the exact limit.
    expect(clampRangeCode('99999999999999999999', Number.POSITIVE_INFINITY)).toBe(RANGE_SCAN_MAX)
  })

  it('a scanned code at the cap gives the exact digit table', () => {
    for (const code of [RANGE_SCAN_MAX, RANGE_SCAN_MAX - 1, 2 ** 52 + 3]) {
      const parts = buildAnalysisParts({ stateCount: BIG.states, mode: 'totalistic', code, neighborhood: BIG.neighborhood, depth: BIG.depth })
      const table = totalisticTable(parts.code, BIG.states, BIG.neighborhood, BIG.depth, parts.totalisticRule)
      const exact = totalisticCodeStringToRule(String(BigInt(code)), BIG.states, BIG.neighborhood, BIG.depth)!
      expect(table.join('')).toBe(exact)
    }
  })
})
