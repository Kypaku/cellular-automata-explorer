import { describe, expect, it } from 'vitest'
import type { RuleParts } from '../../src/types/ca'
import { codeToLocalRule, cycleLocalRuleDigit, cycleTotalisticDigit, localRuleToCode } from '../../src/utils/caMath'
import {
  RULE_TABLE_LIMIT, cycleKeepingRandom, cycleOutput, entryLabel, exampleCellsForSum, neighborhoodCells, ruleTableSize, ruleTableView, toTable,
  type RuleTableEntry,
} from '../../src/utils/ca03'

const local = (code: number, k = 2, n = 3): RuleParts => ({
  stateCount: k, mode: 'local', code: 0, localRule: codeToLocalRule(code, k, n), neighborhood: n, depth: 1,
})
const totalistic = (code: number, k: number, n = 3): RuleParts => ({
  stateCount: k, mode: 'totalistic', code, localRule: '', neighborhood: n, depth: 1,
})

function entries(parts: RuleParts): RuleTableEntry[] {
  const view = ruleTableView(parts)
  if (!view.shown) throw new Error(view.reason)
  return view.entries
}

describe('rule table: order', () => {
  it('rule 30 reads 111, 110, …, 000 → 0,0,0,1,1,1,1,0', () => {
    const list = entries(local(30))
    expect(list.map((entry) => entry.cells.join(''))).toEqual(['111', '110', '101', '100', '011', '010', '001', '000'])
    expect(list.map((entry) => entry.output)).toEqual([0, 0, 0, 1, 1, 1, 1, 0])
    expect(list.map((entry) => entry.index)).toEqual([7, 6, 5, 4, 3, 2, 1, 0])
  })

  it('the outputs read left to right are the binary digits of the Wolfram number', () => {
    for (const code of [0, 30, 90, 110, 184, 255]) {
      expect(parseInt(entries(local(code)).map((entry) => entry.output).join(''), 2)).toBe(code)
    }
  })

  it('agrees with the table the engine runs on, for 3 states and for 5 cells', () => {
    for (const parts of [local(123456789, 3, 3), local(2863311530, 2, 5)]) {
      const { k, n, table } = toTable(parts)
      for (const entry of entries(parts)) {
        expect(entry.cells).toHaveLength(n)
        expect(entry.cells.reduce((value, cell) => value * k + cell, 0)).toBe(entry.index)
        expect(entry.output).toBe(table[entry.index])
      }
    }
  })

  it('a short rule string reads as zeros past its end', () => {
    const list = entries({ stateCount: 2, mode: 'local', code: 0, localRule: '01', neighborhood: 3, depth: 1 })
    expect(list.map((entry) => entry.output)).toEqual([0, 0, 0, 0, 0, 0, 1, 0])
  })

  it('a totalistic rule lists the sums from the largest down, each with an example neighborhood', () => {
    // Code 1599 in base 3 is 2012020: sum 0 → 0, 1 → 2, 2 → 0, 3 → 2, 4 → 1, 5 → 0, 6 → 2.
    const list = entries(totalistic(1599, 3))
    expect(list.map((entry) => entry.sum)).toEqual([6, 5, 4, 3, 2, 1, 0])
    expect(list.map((entry) => entry.output)).toEqual([2, 0, 1, 2, 0, 2, 0])
    expect(list.map((entry) => entry.cells.join(''))).toEqual(['222', '221', '220', '210', '200', '100', '000'])
    for (const entry of list) expect(entry.cells.reduce((a, b) => a + b, 0)).toBe(entry.sum)
  })

  it('a totalistic rule kept as a digit table is read from the table', () => {
    const parts = { ...totalistic(0, 2), totalisticRule: '0110' }
    expect(entries(parts).map((entry) => entry.output)).toEqual([0, 1, 1, 0])
  })
})

describe('rule table: helpers', () => {
  it('neighborhoodCells puts the most significant cell on the left', () => {
    expect(neighborhoodCells(6, 2, 3)).toEqual([1, 1, 0])
    expect(neighborhoodCells(5, 3, 3)).toEqual([0, 1, 2])
    expect(neighborhoodCells(0, 4, 5)).toEqual([0, 0, 0, 0, 0])
  })

  it('exampleCellsForSum fills the largest states from the left', () => {
    expect(exampleCellsForSum(0, 2, 3)).toEqual([0, 0, 0])
    expect(exampleCellsForSum(2, 2, 3)).toEqual([1, 1, 0])
    expect(exampleCellsForSum(7, 4, 5)).toEqual([3, 3, 1, 0, 0])
  })

  it('cycleOutput wraps both ways', () => {
    expect([0, 1, 2].map((state) => cycleOutput(state, 3))).toEqual([1, 2, 0])
    expect([0, 1, 2].map((state) => cycleOutput(state, 3, -1))).toEqual([2, 0, 1])
    expect(cycleOutput(cycleOutput(1, 2), 2, -1)).toBe(1)
  })

  it('names an output cell for screen readers', () => {
    expect(entryLabel(entries(local(30))[1])).toBe('neighborhood 1 1 0 → 0, click to change')
    expect(entryLabel(entries(local(110))[1])).toBe('neighborhood 1 1 0 → 1, click to change')
    expect(entryLabel(entries(totalistic(1599, 3))[0])).toBe('neighbor sum 6 → 2, click to change')
    expect(entryLabel({ index: 0, cells: [10, 0, 11], output: 12 })).toBe('neighborhood a 0 b → c, click to change')
  })
})

describe('rule table: a click changes the same digit the explorer edits', () => {
  it('local: entry.index is the digit of the rule string', () => {
    const parts = local(30)
    const entry = entries(parts)[0] // 111 → 0
    const next = cycleLocalRuleDigit(parts.localRule, 2, entry.index, 3, 1, 1)
    expect(localRuleToCode(next, 2)).toBe(30 + 128)
    expect(entries({ ...parts, localRule: next })[0].output).toBe(cycleOutput(entry.output, 2))
  })

  it('totalistic: entry.index is the neighbor sum', () => {
    const parts = totalistic(1599, 3)
    const entry = entries(parts)[6] // sum 0 → 0
    const code = cycleTotalisticDigit(parts.code, 3, entry.index, 3, 1, -1)
    expect(code).toBe(1601)
    expect(entries({ ...parts, code })[6].output).toBe(cycleOutput(entry.output, 3, -1))
  })
})

describe('rule table: limit', () => {
  it('counts neighborhoods and sums', () => {
    expect(ruleTableSize('local', 2, 3)).toBe(8)
    expect(ruleTableSize('local', 4, 5)).toBe(1024)
    expect(ruleTableSize('totalistic', 3, 3)).toBe(7)
    expect(ruleTableSize('totalistic', 36, 7)).toBe(246)
  })

  it('shows up to 256 entries and hides more', () => {
    expect(RULE_TABLE_LIMIT).toBe(256)
    expect(entries(local(1, 4, 3))).toHaveLength(64)
    expect(entries({ stateCount: 2, mode: 'local', code: 0, localRule: '1', neighborhood: 7, depth: 1 })).toHaveLength(128)
    expect(entries({ stateCount: 16, mode: 'totalistic', code: 5, localRule: '', neighborhood: 7, depth: 1 })).toHaveLength(106)
    const hidden = ruleTableView({ stateCount: 3, mode: 'local', code: 0, localRule: '', neighborhood: 7, depth: 1 })
    expect(hidden).toEqual({ shown: false, reason: expect.stringContaining('3 states and 7 cells give 2187 neighborhoods') })
    const five = ruleTableView({ stateCount: 4, mode: 'local', code: 0, localRule: '', neighborhood: 5, depth: 1 })
    expect(five.shown).toBe(false)
  })

  it('a totalistic rule with many states still fits', () => {
    const view = ruleTableView({ stateCount: 36, mode: 'totalistic', code: 0, localRule: '', neighborhood: 7, depth: 1 })
    expect(view.shown && view.entries.length).toBe(246)
  })

  it('explains depth and descendants instead of drawing', () => {
    const deep = ruleTableView({ ...local(30), depth: 2 })
    expect(deep).toEqual({ shown: false, reason: expect.stringContaining('blocks of 2 rows') })
    const descendants = ruleTableView({ stateCount: 2, mode: 'descendants', code: 0, localRule: '' })
    expect(descendants).toEqual({ shown: false, reason: expect.stringContaining('Descendants rules') })
  })
})

describe('rule table: templates with a random output', () => {
  it('the clicked template becomes fixed, the others stay random', () => {
    const rule = codeToLocalRule(30, 2)
    expect(cycleKeepingRandom(rule, { 0: '01', 5: '01' }, 2, 3, 0, 1)).toEqual({ rule: codeToLocalRule(31, 2), options: { 5: '01' } })
    expect(cycleKeepingRandom(rule, { 5: '01' }, 2, 3, 7, -1)).toEqual({ rule: codeToLocalRule(158, 2), options: { 5: '01' } })
  })

  it('does not change its arguments and ignores an index outside the table', () => {
    const options = { 0: '01' }
    expect(cycleKeepingRandom('0111', options, 2, 3, 8, 1)).toEqual({ rule: '01110000', options: { 0: '01' } })
    expect(cycleKeepingRandom('0111', options, 2, 3, -1, 1).rule).toBe('01110000')
    cycleKeepingRandom('0111', options, 2, 3, 0, 1)
    expect(options).toEqual({ 0: '01' })
  })
})
