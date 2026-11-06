import { describe, expect, it } from 'vitest'
import type { RuleParts } from '../../src/types/ca'
import { createEvolver } from '../../src/utils/analysis/evolve'
import { codeToLocalRule, localRuleToCode, stateChar } from '../../src/utils/caMath'
import {
  toTable, fromTable, stepIndex, countPreimages, listPreimages,
  compileRule, gollyToRule, ruleToGolly, toRuleTable, mulberry32, stepRow,
} from '../../src/utils/ca03'

// Basin ring indices retain the draft convention (cell zero is least significant).
const ringIndex = (row: Uint8Array, k: number) => row.reduce((sum, x, j) => sum + x * k ** j, 0)
const ringRow = (index: number, k: number, length: number) =>
  Uint8Array.from({ length }, (_, j) => Math.floor(index / k ** j) % k)

function projectStep(parts: RuleParts, row: Uint8Array): Uint8Array {
  const evolver = createEvolver(parts, { width: row.length, init: 'single' })
  // Mutate the existing buffer: it is also the depth-1 history row inside the evolver.
  evolver.current.set(row)
  return evolver.step()
}

const local = (code: number): RuleParts => ({
  stateCount: 2, mode: 'local', code: 0, localRule: codeToLocalRule(code, 2),
})

describe('project rule adapter', () => {
  it('ECA 110 uses index 4*l+2*c+r and least-significant code digit first', () => {
    const rule = toTable(local(110))
    expect(rule).toEqual({ k: 2, n: 3, table: [0, 1, 1, 1, 0, 1, 1, 0] })
    expect(rule.table[4 * 1 + 2 * 0 + 0]).toBe(0)
    const parts = fromTable(rule)
    expect(parts.localRule).toBe('01110110')
    expect(localRuleToCode(parts.localRule, 2)).toBe(110)
    expect(toTable(parts)).toEqual(rule)
  })

  it('matches project sanitization, padding and totalistic digit-table precedence', () => {
    expect(toTable({ ...local(0), localRule: '0?1x1' }).table).toEqual([0, 1, 1, 0, 0, 0, 0, 0])
    const totalistic: RuleParts = { ...local(0), mode: 'totalistic', code: 6 }
    expect(toTable(totalistic).table).toEqual([0, 1, 1, 1, 1, 1, 1, 0])
    expect(toTable({ ...totalistic, totalisticRule: '1000' }).table).toEqual([1, 0, 0, 0, 0, 0, 0, 0])
  })

  it('roundtrips base36 state digits without a lossy numeric rule code', () => {
    const rule = { k: 12, n: 3, table: Array.from({ length: 12 ** 3 }, (_, p) => p % 12) }
    const parts = fromTable(rule)
    expect(parts.localRule).toContain('ab')
    expect(parts.code).toBe(0)
    expect(toTable(parts)).toEqual(rule)
  })

  it('rejects unsupported modes, depth, shapes, outputs and oversized materialization', () => {
    expect(() => toTable({ ...local(0), mode: 'descendants' })).toThrow(/descendants/)
    expect(() => toTable({ ...local(0), depth: 2 })).toThrow(/depth = 1/)
    expect(() => toTable({ ...local(0), stateCount: 36, neighborhood: 7 })).toThrow(/limit/)
    expect(() => fromTable({ k: 2, n: 3, table: [0] })).toThrow(/length/)
    expect(() => fromTable({ k: 2, n: 3, table: Array(8).fill(2) })).toThrow(/outputs/)
    expect(() => fromTable({ k: 2, n: 1, table: [0, 1] })).toThrow(/3, 5 or 7/)
  })

  it('all 256 ECA tables agree across project, Golly and formula modules', () => {
    for (let code = 0; code < 256; code++) {
      const rule = toTable(local(code))
      expect(gollyToRule(`W${code}`)!.table).toEqual(rule.table)
      expect(ruleToGolly(rule)).toBe(`W${code}`)
    }
    expect(compileRule('l', 2, 3).table).toEqual(toTable(local(240)).table)
    expect(compileRule('r', 2, 3).table).toEqual(toTable(local(170)).table)
    expect(compileRule('l ^ (c | r)', 2, 3).table).toEqual(toTable(local(30)).table)
    // An asymmetric ternary rule detects a swapped W/E index in .rule exports.
    const rule = compileRule('l', 3, 3)
    const transitions = toRuleTable(rule, 'left').split('\n').filter(line => /^\d,/.test(line))
    expect(transitions).toHaveLength(18)
    for (const line of transitions) {
      const [c, w, , next] = line.split(',').map(Number)
      expect(next).toBe(w)
      expect(next).not.toBe(c)
    }
  })

  it('204 is identity, 170 shifts left and 240 shifts right on the ring', () => {
    const row = Uint8Array.from([0, 1, 1, 0, 1, 0, 0])
    for (const [code, expected] of [
      [204, [0, 1, 1, 0, 1, 0, 0]],
      [170, [1, 1, 0, 1, 0, 0, 0]],
      [240, [0, 0, 1, 1, 0, 1, 0]],
    ] as const) {
      const rule = toTable(local(code))
      const image = projectStep(local(code), row)
      expect([...image]).toEqual(expected)
      expect(stepIndex(rule, row.length, ringIndex(row, 2))).toBe(ringIndex(image, 2))
      expect(listPreimages(rule, image, 2)).toEqual([row])
    }
  })
})

describe('centered ring evolution matches the project', () => {
  // Fixed PRNG seeds make failures reproducible. Each case checks both rule modes,
  // short rings (including windows longer than the ring) and a full-size ring.
  it.each(Array.from({ length: 20 }, (_, i) => ({ i, k: 2 + i % 3, n: i % 2 ? 5 : 3 })))
    ('random rule $i, k=$k, n=$n: basins and inverse match createEvolver', ({ i, k, n }) => {
      const random = mulberry32(32000 + i)
      for (const mode of ['local', 'totalistic'] as const) {
        const digits = Array.from({ length: mode === 'local' ? k ** n : n * (k - 1) + 1 },
          () => stateChar(Math.floor(random() * k))).join('')
        const parts: RuleParts = {
          stateCount: k, neighborhood: n, depth: 1, mode, code: 0,
          localRule: mode === 'local' ? digits : '',
          totalisticRule: mode === 'totalistic' ? digits : undefined,
        }
        const rule = toTable(parts)
        for (const length of new Set([2, n - 1, n + 1])) {
          const row = Uint8Array.from({ length }, () => Math.floor(random() * k))
          const expected = projectStep(parts, row)
          expect(stepIndex(rule, length, ringIndex(row, k))).toBe(ringIndex(expected, k))
          expect(stepRow({ ...rule, D: 1, mode: 'local' }, [row])).toEqual(expected)
          expect(projectStep(fromTable(rule), row)).toEqual(expected)
          const predecessors = listPreimages(rule, expected, k ** length)
          expect(predecessors).toContainEqual(row)
          expect(countPreimages(rule, expected)).toBe(predecessors.length)
          expect(new Set(predecessors.map(p => p.join(','))).size).toBe(predecessors.length)
          for (const predecessor of predecessors) expect(projectStep(parts, predecessor)).toEqual(expected)

          if (length === n - 1) {
            const brute: string[] = []
            for (let index = 0; index < k ** length; index++) {
              const candidate = ringRow(index, k, length)
              if (projectStep(parts, candidate).every((x, j) => x === expected[j])) brute.push(candidate.join(','))
            }
            expect(predecessors.map(p => p.join(',')).sort()).toEqual(brute.sort())
          }
        }
      }
    })
})
