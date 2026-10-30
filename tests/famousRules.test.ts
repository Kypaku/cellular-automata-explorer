// The "Famous rules" gallery: its data is valid, every rule is encoded the way
// the literature defines it (Wolfram numbers / totalistic codes), the rules
// draw their known pictures, and applying one through the explorer composable
// makes it the current rule exactly.
import { describe, expect, it } from 'vitest'
import { FAMOUS_RULES } from '../src/constants/famousRules'
import { famousRuleParts, famousRuleSnapshot, isCurrentFamousRule } from '../src/utils/famousRules'
import { codeToLocalRule, getConfig, localRuleToCode } from '../src/utils/caMath'
import { createEvolver, evolveRows } from '../src/utils/analysis/evolve'
import { useCellularAutomaton } from '../src/composables/useCellularAutomaton'
import type { FamousRule } from '../src/types/ca'

const byCode = (mode: FamousRule['mode'], stateCount: number, code: number): FamousRule => {
  const rule = FAMOUS_RULES.find((r) => r.mode === mode && r.stateCount === stateCount && r.code === code)
  if (!rule) {
    throw new Error(`no ${mode} ${stateCount}-state rule ${code} in the gallery`)
  }
  return rule
}
const elementary = (n: number): FamousRule => byCode('local', 2, n)
const elementaryRules = FAMOUS_RULES.filter((r) => r.mode === 'local' && r.stateCount === 2)

/** Deterministic pseudo-random 0/1 row (no Math.random, so failures reproduce). */
function noiseRow(width: number, seed: number): Uint8Array {
  const row = new Uint8Array(width)
  let x = seed >>> 0
  for (let i = 0; i < width; i++) {
    x = (Math.imul(x, 1103515245) + 12345) >>> 0
    row[i] = (x >>> 16) & 1
  }
  return row
}

/** One step of a gallery rule applied to `row` (periodic boundary, like the app). */
function stepFrom(rule: FamousRule, row: Uint8Array): Uint8Array {
  const evolver = createEvolver(famousRuleParts(rule), { width: row.length, init: 'single' })
  evolver.current.set(row)
  return evolver.step().slice()
}

/** Rows of (1 + x + ... ) style additive growth from one cell: next[k] = Σ taps·row[k+d] mod p. */
function additiveRows(width: number, height: number, offsets: number[], modulus: number): Uint8Array[] {
  let row = new Uint8Array(width)
  row[width >> 1] = 1
  const rows = [row]
  for (let t = 1; t < height; t++) {
    const next = new Uint8Array(width)
    for (let k = 0; k < width; k++) {
      let sum = 0
      for (const d of offsets) {
        sum += row[(k + d + width) % width]
      }
      next[k] = sum % modulus
    }
    rows.push(next)
    row = next
  }
  return rows
}

describe('famous rules: gallery data', () => {
  it('has the required elementary rules, at most 16 entries and unique ids', () => {
    expect(FAMOUS_RULES.length).toBeLessThanOrEqual(16)
    expect(new Set(FAMOUS_RULES.map((r) => r.id)).size).toBe(FAMOUS_RULES.length)
    for (const n of [30, 90, 110, 184, 150, 54, 73, 45, 22, 126, 18]) {
      expect(elementary(n).name).toBe(`Rule ${n}`)
    }
    const threeState = FAMOUS_RULES.filter((r) => r.stateCount === 3)
    expect(threeState.length).toBeGreaterThanOrEqual(2)
  })

  it('every entry is well formed: class 1-4, a one-line note, a code inside its rule space', () => {
    for (const rule of FAMOUS_RULES) {
      expect([1, 2, 3, 4]).toContain(rule.wolframClass)
      expect(['single', 'random']).toContain(rule.previewInit)
      expect(rule.note.trim().length).toBeGreaterThan(10)
      expect(rule.note).not.toMatch(/\n/)
      expect(rule.note.length).toBeLessThanOrEqual(130)
      const config = getConfig(rule.stateCount)
      const max = rule.mode === 'totalistic' ? config.totalisticMax : Math.pow(config.states, config.localDigits) - 1
      expect(Number.isInteger(rule.code)).toBe(true)
      expect(rule.code).toBeGreaterThanOrEqual(0)
      expect(rule.code).toBeLessThanOrEqual(max)
    }
  })

  it('the Wolfram number of every elementary rule equals its local rule code in the app', () => {
    for (const rule of elementaryRules) {
      const { localRule } = famousRuleParts(rule)
      expect(localRule).toHaveLength(8)
      expect(localRuleToCode(localRule, 2)).toBe(rule.code)
      // Wolfram's definition: neighbourhood v = 4l + 2c + r maps to bit v of the number.
      for (let v = 0; v < 8; v++) {
        expect(Number(localRule[v])).toBe((rule.code >> v) & 1)
      }
    }
  })
})

describe('famous rules: the rules behave as their notes say', () => {
  const row = noiseRow(96, 7)
  const at = (r: Uint8Array, k: number) => r[(k + r.length) % r.length]
  const checkFormula = (n: number, f: (l: number, c: number, r: number) => number) => {
    const next = stepFrom(elementary(n), row)
    for (let k = 0; k < row.length; k++) {
      expect(next[k], `rule ${n}, cell ${k}`).toBe(f(at(row, k - 1), at(row, k), at(row, k + 1)))
    }
  }

  it('one step matches the Boolean formula of each rule', () => {
    checkFormula(30, (l, c, r) => l ^ (c | r))
    checkFormula(90, (l, _c, r) => l ^ r)
    checkFormula(150, (l, c, r) => l ^ c ^ r)
    checkFormula(184, (l, c, r) => (l & (1 - c)) | (c & r))
    checkFormula(232, (l, c, r) => (l + c + r >= 2 ? 1 : 0))
    checkFormula(254, (l, c, r) => l | c | r)
    checkFormula(126, (l, c, r) => (l === c && c === r ? 0 : 1))
    // Rule 110: 111→0 110→1 101→1 100→0 011→1 010→1 001→1 000→0
    checkFormula(110, (l, c, r) => [0, 1, 1, 1, 0, 1, 1, 0][4 * l + 2 * c + r])
  })

  it('rule 90 draws Pascal\'s triangle mod 2 (Sierpinski) from a single cell', () => {
    const width = 129
    const { rows } = evolveRows(famousRuleParts(elementary(90)), { width, height: 64, init: 'single' })
    const centre = width >> 1
    rows.forEach((r, t) => {
      for (let k = 0; k < width; k++) {
        const x = k - centre
        const onCone = Math.abs(x) <= t && (t + x) % 2 === 0
        const j = (t + x) / 2
        expect(r[k], `t=${t} x=${x}`).toBe(onCone && (j & t) === j ? 1 : 0) // Lucas: C(t, j) odd
      }
    })
  })

  it('rule 150 and 3-colour code 588 add the three cells mod 2 and mod 3', () => {
    const width = 129
    const height = 64
    const cases: [FamousRule, number][] = [
      [elementary(150), 2],
      [byCode('totalistic', 3, 588), 3],
    ]
    for (const [rule, modulus] of cases) {
      const { rows } = evolveRows(famousRuleParts(rule), { width, height, init: 'single' })
      const expected = additiveRows(width, height, [-1, 0, 1], modulus)
      rows.forEach((r, t) => expect(Array.from(r), `${rule.name}, row ${t}`).toEqual(Array.from(expected[t])))
    }
  })

  it('rule 184 conserves the number of 1s (cars)', () => {
    let r = noiseRow(200, 11)
    const cars = r.reduce((n, v) => n + v, 0)
    for (let t = 0; t < 50; t++) {
      r = stepFrom(elementary(184), r)
      expect(r.reduce((n, v) => n + v, 0)).toBe(cars)
    }
  })

  it('rule 254 (class 1) fills the row with 1s', () => {
    const { rows } = evolveRows(famousRuleParts(elementary(254)), { width: 64, height: 40, init: 'single' })
    expect(rows[rows.length - 1].every((v) => v === 1)).toBe(true)
  })

  it('3-colour code 1599 stays irregular for over 8,000 steps from one cell, then repeats', () => {
    const evolver = createEvolver(famousRuleParts(byCode('totalistic', 3, 1599)), { width: 2000, init: 'single' })
    const keys = [evolver.current.join('')]
    for (let t = 1; t <= 8400; t++) {
      keys.push(evolver.step().join(''))
    }
    const last = keys.length - 1
    let period = 0
    for (let p = 1; p < 100 && !period; p++) {
      if (keys[last] === keys[last - p]) {
        period = p
      }
    }
    expect(period).toBeGreaterThan(0)
    let start = last - period
    while (start > 0 && keys[start - 1] === keys[start - 1 + period]) {
      start--
    }
    // NKS: "after 8282 steps"; here row 0 is the single cell.
    expect(start).toBeGreaterThan(8000)
    expect(start).toBeLessThan(8300)
  })
})

describe('famous rules: applying a gallery rule in the explorer', () => {
  it('makes it the current rule and keeps the initial conditions', () => {
    const ca = useCellularAutomaton()
    ca.initialize()
    ca.setInit('random')
    for (const rule of FAMOUS_RULES) {
      ca.applyRuleSnapshot(famousRuleSnapshot(rule, ca.captureRuleSnapshot()))
      expect(ca.mode.value).toBe(rule.mode)
      expect(ca.stateCount.value).toBe(rule.stateCount)
      expect(ca.codeValue.value).toBe(rule.code)
      expect(ca.init.value).toBe('random')
      if (rule.mode === 'local') {
        expect(ca.ruleInputValue.value).toBe(codeToLocalRule(rule.code, rule.stateCount))
      }
      const current = {
        mode: ca.mode.value,
        stateCount: ca.stateCount.value,
        neighborhood: ca.neighborhood.value,
        depth: ca.depth.value,
        codeValue: ca.codeValue.value,
      }
      expect(isCurrentFamousRule(rule, current)).toBe(true)
      expect(FAMOUS_RULES.filter((other) => isCurrentFamousRule(other, current))).toEqual([rule])
    }
  })

  it('applies like a manual code entry, also from another neighborhood and depth', () => {
    const ca = useCellularAutomaton()
    ca.initialize()
    ca.setMode('local')
    ca.setNeighborhood(5)
    ca.setDepth(2)
    ca.applyRuleSnapshot(famousRuleSnapshot(elementary(110), ca.captureRuleSnapshot()))

    const manual = useCellularAutomaton()
    manual.initialize()
    manual.setStateCount(2)
    manual.setMode('local')
    manual.onCodeNumberInput({ target: { value: '110' } } as unknown as Event)

    for (const key of ['mode', 'stateCount', 'neighborhood', 'depth', 'codeValue', 'ruleInputValue'] as const) {
      expect(ca[key].value, key).toBe(manual[key].value)
    }
  })

  it('replaces a totalistic rule past 2^53 (digit table) with the gallery code', () => {
    const ca = useCellularAutomaton()
    ca.initialize()
    ca.setStateCount(3)
    ca.setNeighborhood(7)
    ca.setDepth(4)
    ca.setMode('totalistic')
    ca.onCodeNumberInput({ target: { value: '1234567890123456789012345678' } } as unknown as Event)
    const base = ca.captureRuleSnapshot()
    expect(base.totalisticRule).toBeTruthy()
    for (const rule of FAMOUS_RULES.filter((entry) => entry.stateCount === 3)) {
      ca.applyRuleSnapshot(famousRuleSnapshot(rule, base))
      expect(ca.mode.value).toBe(rule.mode)
      expect(ca.codeValue.value).toBe(rule.code)
      expect(ca.captureRuleSnapshot().totalisticRule).toBeUndefined()
    }
  })
})
