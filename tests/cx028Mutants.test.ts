import { describe, expect, it, vi } from 'vitest'
import {
  canMaterializeLocal,
  cycleLocalRuleDigit,
  cycleTotalisticRuleDigit,
  getConfig,
  LOCAL_MATERIALIZE_LIMIT,
  normalizeTotalisticRule,
} from '../src/utils/caMath'
import { buildInitialRow, evolveStep } from '../src/utils/caRender'
import { evolveStepDescendantsEnergy } from '../src/utils/caRenderEnergy'
import { parseRuleJson } from '../src/utils/caRuleJson'
import { parseShareLink } from '../src/utils/caShareLink'
import { buildAnalysisParts, hashString } from '../src/utils/analysis/shared'
import { evolveRows } from '../src/utils/analysis/evolve'

describe('cx028: regressions for surviving manual mutants', () => {
  it('M03: includes the materialization cap and excludes the next digit', () => {
    // Probe the helper directly: the currently supported rule shapes skip
    // exactly 200000 digits, but the cap itself is inclusive.
    const config = getConfig(2)
    expect(canMaterializeLocal({ ...config, localDigits: LOCAL_MATERIALIZE_LIMIT - 1 })).toBe(true)
    expect(canMaterializeLocal({ ...config, localDigits: LOCAL_MATERIALIZE_LIMIT })).toBe(true)
    expect(canMaterializeLocal({ ...config, localDigits: LOCAL_MATERIALIZE_LIMIT + 1 })).toBe(false)
  })

  it('M06: ignores a totalistic digit index equal to the table length', () => {
    expect(cycleTotalisticRuleDigit('0101', 2, 3)).toBe('0100')
    for (const index of [-1, 4, 5]) {
      expect(cycleTotalisticRuleDigit('0101', 2, index)).toBe('0101')
    }
  })

  it('M08: pads a huge local rule through the newly edited digit', () => {
    expect(canMaterializeLocal(getConfig(2, 7, 3))).toBe(false)
    expect(cycleLocalRuleDigit('1', 2, 3, 7, 3)).toBe('1001')
    expect(cycleLocalRuleDigit('', 2, 0, 7, 3)).toBe('1')
  })

  it('M07: clamps a nonzero digit immediately beyond the totalistic table', () => {
    expect(normalizeTotalisticRule('0001', 2)).toBe('0001')
    expect(normalizeTotalisticRule('10000', 2)).toBe('1000')
    expect(normalizeTotalisticRule('00001', 2)).toBe('1111')
    // The same overflow rule applies when the numeric code exceeds 2^53.
    expect(normalizeTotalisticRule('0'.repeat(57) + '1', 2, 7, 8)).toBe('1'.repeat(57))
  })

  it('M09: puts the extra empty cell to the right of a centered custom seed', () => {
    expect(Array.from(buildInitialRow(7, getConfig(3), 3, 'custom', '12')))
      .toEqual([0, 0, 1, 2, 0, 0, 0])
  })

  it('M10: noise triggers strictly below its probability, never at equality', () => {
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.5)
    try {
      const step = () => evolveStep([new Uint8Array(3)], 3, getConfig(2), 'totalistic', [0, 0, 0, 0], '', 0.5)
      expect(Array.from(step())).toEqual([0, 0, 0])
      random.mockReturnValue(0.499)
      expect(Array.from(step())).toEqual([1, 1, 1])
    } finally {
      random.mockRestore()
    }
  })

  it('M12: reuses the current row when totalistic history is shorter than depth', () => {
    // On a three-cell ring each neighborhood contains the lone 1. Missing
    // history repeats that row, so depth two gives sum 2 in every cell.
    const sums = Array.from({ length: 13 }, (_, sum) => sum % 3)
    const next = evolveStep([new Uint8Array([0, 1, 0])], 3, getConfig(3, 3, 2), 'totalistic', sums, '', 0)
    expect(Array.from(next)).toEqual([2, 2, 2])
  })

  it('M13: equal-energy fallback keeps the left contribution ahead of the center', () => {
    // State 1 emits right, state 2 emits center: both land on cell 1.
    // Their sum is 0 modulo 3, so the equal-energy tie decides the hue.
    const next = evolveStepDescendantsEnergy(
      new Uint8Array([1, 2, 0]), new Float64Array([4, 4, 0]),
      3, getConfig(3), [0, 0, 1, 0, 2, 0], 'sum', 0,
    )
    expect(Array.from(next.states)).toEqual([0, 1, 0])
    expect(Array.from(next.energy)).toEqual([0, 8, 0])
  })

  it('M22: preserves an explicitly zero fixed collision state in analysis', () => {
    const descriptor = { stateCount: 3, mode: 'descendants' as const, code: 0, localRule: '111222', collisionMode: 'fixed' as const }
    expect(buildAnalysisParts(descriptor).collisionFixed).toBe(1)
    const parts = buildAnalysisParts({ ...descriptor, collisionFixed: 0 })
    expect(parts.collisionFixed).toBe(0)
    const result = evolveRows(parts, { width: 3, height: 3, keep: 1, init: 'single' })
    expect(Array.from(result.rows[0])).toEqual([0, 0, 0])
  })

  it('M17: rejects an output digit equal to the JSON rule state count', () => {
    expect(parseRuleJson('{"000": 1}', 2).rule).toBe('10000000')
    for (const text of ['{"000": 2}', '{"000": [1, 2]}']) {
      const parsed = parseRuleJson(text, 2)
      expect(parsed.rule).toBeNull()
      expect(parsed.error).toContain('not a state')
    }
  })

  it('M18: rejects a pattern digit equal to the JSON rule state count', () => {
    expect(parseRuleJson('{"001": 1}', 2).rule).toBe('01000000')
    // 002 must not alias the valid binary neighborhood 010.
    const parsed = parseRuleJson('{"002": 1}', 2)
    expect(parsed.rule).toBeNull()
    expect(parsed.error).toContain('contains "2"')
  })

  it('M20: accepts noise probability one and rejects values above it', () => {
    const link = '#v=1&s=2&m=totalistic&r=0'
    expect(parseShareLink(link)).toMatchObject({ kind: 'ok', state: { noise: 0 } })
    for (const noise of [0, 0.999, 1]) {
      expect(parseShareLink(`${link}&noise=${noise}`)).toMatchObject({ kind: 'ok', state: { noise } })
    }
    expect(parseShareLink(`${link}&noise=1.001`).kind).toBe('invalid')
  })

  it('M23: an explicitly empty local table overrides the candidate numeric code', () => {
    const descriptor = { stateCount: 2, mode: 'local' as const, code: 255 }
    expect(buildAnalysisParts(descriptor).localRule).toBe('11111111')
    const parts = buildAnalysisParts({ ...descriptor, localRule: '' })
    expect(parts.localRule).toBe('')
    const result = evolveRows(parts, { width: 3, height: 2, keep: 1, init: 'single' })
    expect(Array.from(result.rows[0])).toEqual([0, 0, 0])
  })

  it('M25: keep zero defaults to the full evolution, including its initial row', () => {
    const parts = buildAnalysisParts({ stateCount: 2, mode: 'local', code: 0 })
    const result = evolveRows(parts, { width: 3, height: 3, keep: 0, init: 'single' })
    expect(result.rows.map((row) => Array.from(row))).toEqual([
      [0, 1, 0],
      [0, 0, 0],
      [0, 0, 0],
    ])
  })

  it('M35: returns unsigned FNV-1a values even when the high bit is set', () => {
    // Fixed FNV-1a vectors exercise both halves of the unsigned 32-bit range.
    expect(hashString('')).toBe(0x811c9dc5)
    expect(hashString('a')).toBe(0xe40c292c)
    expect(hashString('hello')).toBe(0x4f9f2cab)
  })
})
