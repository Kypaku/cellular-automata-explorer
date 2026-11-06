// Totalistic rules whose code space exceeds 2^53 (many cells x rows, or many
// states): a numeric code loses its low-order digits (the outputs for the
// smallest neighbor sums), so such rules are kept as a digit table instead.
import { describe, expect, it } from 'vitest'
import { useCellularAutomaton } from '../src/composables/useCellularAutomaton'
import { signatureOf } from '../src/composables/useRuleTags.helpers'
import { stateColor } from '../src/constants/ca'
import { buildAnalysisParts } from '../src/utils/analysis/shared'
import { createEvolver } from '../src/utils/analysis/evolve'
import {
  getConfig,
  partsFromSnapshot,
  pickRandomCodes,
  pickRandomRuleStrings,
  ruleCodeExceedsSafeInteger,
  totalisticTable,
} from '../src/utils/caMath'

/** Sum table of one random totalistic rule drawn the way a random-sample scan draws it. */
function scannedRandomTables(states: number, neighborhood: number, depth: number, count: number): number[][] {
  const config = getConfig(states, neighborhood, depth)
  const rules = ruleCodeExceedsSafeInteger('totalistic', states, neighborhood, depth)
    ? pickRandomRuleStrings('totalistic', states, count, neighborhood, depth)
    : null
  const codes = rules ? null : pickRandomCodes(0, config.totalisticMax, count)
  const tables: number[][] = []
  for (let i = 0; i < count; i++) {
    const parts = buildAnalysisParts({
      stateCount: states,
      mode: 'totalistic',
      code: codes ? codes[i] : 0,
      localRule: rules ? rules[i] : undefined,
      neighborhood,
      depth,
    })
    tables.push(totalisticTable(parts.code, states, neighborhood, depth, parts.totalisticRule))
  }
  return tables
}

/** Explorer in totalistic mode with the given shape. */
function totalisticExplorer(states: number, neighborhood: number, depth: number) {
  const ca = useCellularAutomaton()
  ca.initialize()
  ca.setStateCount(states)
  ca.setNeighborhood(neighborhood)
  ca.setDepth(depth)
  ca.setMode('totalistic')
  return ca
}

/** What the code field shows: the exact text when there is one, else the number. */
function shownCode(ca: ReturnType<typeof useCellularAutomaton>): string {
  const exact = (ca as { codeText?: { value: string } }).codeText
  return exact ? exact.value : String(ca.codeValue.value)
}

function codeInput(value: string): Event {
  return { target: { value } } as unknown as Event
}

describe('totalistic codes past 2^53', () => {
  it('2 states, 7 cells x 8 rows: a random scan also randomizes the outputs for sums 0..3', () => {
    // 57 sums: a random double in [0, 2^57) is a multiple of 16, so sums 0..3 were always 0.
    const tables = scannedRandomTables(2, 7, 8, 40)
    expect(tables[0].length).toBe(57)
    expect(tables.some((table) => table.slice(0, 4).some((digit) => digit !== 0))).toBe(true)
  })

  it('2 states, 7 cells x 8 rows: the explorer random rule also randomizes sums 0..3', () => {
    const ca = totalisticExplorer(2, 7, 8)
    let nonZero = false
    for (let i = 0; i < 40 && !nonZero; i++) {
      ca.onRandomRule()
      nonZero = ca.legendItems.value.slice(0, 4).some((item) => item.color !== stateColor(0))
    }
    expect(nonZero).toBe(true)
  })

  it('3 states, 7 cells x 4 rows: the shown code is exact and reads back as the same rule', () => {
    const ca = totalisticExplorer(3, 7, 4)
    ca.onRandomRule()
    const shown = shownCode(ca)
    const legend = ca.legendItems.value.map((item) => item.color)
    // It showed "1.57e+27"-like floats; parseInt read that back as rule 1.
    expect(shown).toMatch(/^\d+$/)
    ca.onCodeNumberInput(codeInput(shown))
    expect(shownCode(ca)).toBe(shown)
    expect(ca.legendItems.value.map((item) => item.color)).toEqual(legend)
  })

  it('3 states, 7 cells x 4 rows: a typed exact code survives a snapshot round trip', () => {
    const code = '1234567890123456789012345678' // < 3^57 - 1, far past 2^53
    const ca = totalisticExplorer(3, 7, 4)
    ca.onCodeNumberInput(codeInput(code))
    expect(shownCode(ca)).toBe(code)
    const snapshot = JSON.parse(JSON.stringify(ca.captureRuleSnapshot()))
    const other = useCellularAutomaton()
    other.initialize()
    other.applyRuleSnapshot(snapshot)
    expect(shownCode(other)).toBe(code)
    // Tag signatures carry the exact code too.
    expect(signatureOf(partsFromSnapshot(snapshot))).toBe(`3|totalistic|${code}|7|4`)
    // Analyses evolve the stored table, not a rounded code.
    const parts = partsFromSnapshot(snapshot)
    expect(totalisticTable(parts.code, 3, 7, 4, parts.totalisticRule)).toEqual(
      totalisticTable(0, 3, 7, 4, snapshot.totalisticRule)
    )
    expect(() => createEvolver(parts, { width: 32, init: 'random' })).not.toThrow()
  })

  it('a legend click and a smaller shape keep the rule exact', () => {
    const ca = totalisticExplorer(2, 7, 8)
    ca.onCodeNumberInput(codeInput('0'))
    ca.onLegendCellClick(0)
    expect(shownCode(ca)).toBe('1')
    ca.onLegendCellClick(56)
    expect(shownCode(ca)).toBe(String(2n ** 56n + 1n))
    // Back to 1 row: 8 sums fit in a double again and the code is clamped to 255.
    ca.setDepth(1)
    expect(ca.codeValue.value).toBe(255)
    expect(shownCode(ca)).toBe('255')
  })

  it('codes that fit keep the numeric format of saved rules and tags', () => {
    const ca = totalisticExplorer(3, 3, 1)
    ca.onCodeNumberInput(codeInput('1155'))
    const snapshot = ca.captureRuleSnapshot()
    expect(snapshot.code).toBe(1155)
    expect('totalisticRule' in snapshot).toBe(false)
    expect(signatureOf(partsFromSnapshot(snapshot))).toBe('3|totalistic|1155')
    expect(ruleCodeExceedsSafeInteger('totalistic', 2, 7, 7)).toBe(false) // 2^50 codes
    expect(ruleCodeExceedsSafeInteger('totalistic', 2, 7, 8)).toBe(true) // 2^57 codes
  })
})

// Found in the browser: the code field could show a number the rule does not have.
describe('code field after the typed value is committed', () => {
  const typed = (value: string) => {
    const target = { value }
    return { event: { target } as unknown as Event, target }
  }
  const commit = (ca: ReturnType<typeof useCellularAutomaton>, value: string) => {
    const { event, target } = typed(value)
    ca.onCodeNumberInput(event)
    ca.onCodeNumberChange(event)
    return target.value
  }

  it('a number field reads exponent notation as the number, not its first digit', () => {
    const ca = totalisticExplorer(2, 7, 7)
    const max = getConfig(2, 7, 7).totalisticMax
    ca.onCodeNumberInput(typed('42').event)
    ca.onCodeNumberInput(typed('1e20').event)
    expect(ca.codeValue.value).toBe(max)
    ca.onCodeNumberInput(typed('2e3').event)
    expect(ca.codeValue.value).toBe(2000)
    ca.onCodeNumberInput(typed('12.5').event)
    expect(ca.codeValue.value).toBe(12)
    ca.onCodeNumberInput(typed('-1').event)
    expect(ca.codeValue.value).toBe(0)
  })

  it('a number field past the maximum shows the code the rule got, also when the rule is already there', () => {
    const ca = totalisticExplorer(2, 7, 7)
    const max = getConfig(2, 7, 7).totalisticMax
    expect(commit(ca, String(max))).toBe(String(max))
    expect(commit(ca, '9007199254740993')).toBe(String(max))
    expect(ca.codeValue.value).toBe(max)
  })

  it('a number field left empty goes back to the current code', () => {
    const ca = totalisticExplorer(2, 7, 7)
    commit(ca, '42')
    expect(commit(ca, '')).toBe('42')
  })

  it('the exact text field never keeps text the rule did not take', () => {
    const ca = totalisticExplorer(2, 7, 8)
    const max = '144115188075855871'
    expect(commit(ca, '9007199254740993')).toBe('9007199254740993')
    expect(ca.codeText.value).toBe('9007199254740993')
    expect(commit(ca, max)).toBe(max)
    expect(commit(ca, '144115188075855872')).toBe(max)
    for (const junk of ['abc', '1e20', '-5', '12.5', '']) {
      expect(commit(ca, junk), junk).toBe(max)
      expect(ca.codeText.value, junk).toBe(max)
    }
  })

  it('works without an event, as the old change handler did', () => {
    const ca = totalisticExplorer(2, 7, 7)
    expect(() => ca.onCodeNumberChange()).not.toThrow()
  })
})
