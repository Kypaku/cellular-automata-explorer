import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  buildLocalRuleFromTotalistic, codeToLocalRule, defaultEmissionRule, emissionTable,
  getConfig, localRuleToCode, normalizeTotalisticRule, sanitizeStateString,
  totalisticCodeStringToRule, totalisticCodeToRule, totalisticMaxString,
  totalisticRuleToCodeString, totalisticTable,
} from '../src/utils/caMath'
import { buildInitialRow, evolveStep, extendDiagram, renderDiagram } from '../src/utils/caRender'
import { evolveStepDescendantsEnergy, extendDiagramEnergy, renderDiagramEnergy } from '../src/utils/caRenderEnergy'
import { buildRuleJson, mirrorTemplateIndex, parseRuleJson } from '../src/utils/caRuleJson'
import { encodeShareLink, parseShareLink } from '../src/utils/caShareLink'
import { buildConservingRule, checkConservation } from '../src/utils/caConservation'

// The five BUG cases were run and failed with the documented actual results.
// Keep their expected behavior as skipped regressions: this task cannot edit src/.
const ctx = () => ({ fillStyle: '', fillRect() {} }) as unknown as CanvasRenderingContext2D
const cells = (width: number, ...positions: number[]) => {
  const row = new Uint8Array(width)
  for (const position of positions) row[position] = 1
  return row
}
const rows = (value: Uint8Array[]) => value.map(row => Array.from(row))
const sum = (row: Float64Array) => row.reduce((a, b) => a + b, 0)
// Independent integer oracle: no production conversion helpers.
function exactDigits(value: bigint, base: number, length: number): string {
  let text = ''
  for (let i = 0; i < length; i++) {
    text += (value % BigInt(base)).toString(36)
    value /= BigInt(base)
  }
  return text
}

afterEach(() => vi.restoreAllMocks())

describe('cx027: exact arithmetic and alphabet boundaries', () => {
  it.each([2, 3, 5, 11, 36])('exact decimal tables, including maximum shape, for %i states', states => {
    for (const neighborhood of [3, 7]) for (const depth of [1, 8]) {
      const length = neighborhood * depth * (states - 1) + 1
      const maximum = BigInt(states) ** BigInt(length) - 1n
      expect(totalisticMaxString(states, neighborhood, depth)).toBe(String(maximum))
      for (const value of [0n, 1n, maximum / 2n, maximum - 1n, maximum]) {
        const expected = exactDigits(value, states, length)
        expect(totalisticCodeStringToRule(String(value), states, neighborhood, depth)).toBe(expected)
        expect(totalisticRuleToCodeString(expected, states, neighborhood, depth)).toBe(String(value))
        expect(totalisticTable(0, states, neighborhood, depth, expected)).toEqual(
          [...expected].map(digit => parseInt(digit, 36)),
        )
      }
      expect(totalisticCodeStringToRule(String(maximum + 1n), states, neighborhood, depth))
        .toBe((states - 1).toString(36).repeat(length))
    }
  })

  it('safe ternary local codes round-trip at the maximum', () => {
    for (const value of [0, 1, 3 ** 27 - 2, 3 ** 27 - 1]) {
      const expected = exactDigits(BigInt(value), 3, 27)
      expect(codeToLocalRule(value, 3)).toBe(expected)
      expect(localRuleToCode(expected, 3)).toBe(value)
    }
  })

  it.each([11, 36])('totalistic -> local, JSON and mirror retain letter states (%i)', states => {
    const table = Array.from({ length: 3 * (states - 1) + 1 }, (_, i) => (i % states).toString(36)).join('')
    const local = buildLocalRuleFromTotalistic(0, states, 3, 1, table)
    for (let i = 0; i < local.length; i++) {
      const right = i % states
      const center = Math.floor(i / states) % states
      const left = Math.floor(i / states ** 2)
      expect(local[i]).toBe(((left + center + right) % states).toString(36))
    }
    const digit = (states - 1).toString(36)
    const parsed = parseRuleJson(`{"${digit.toUpperCase()}00": [${digit.toUpperCase()}, 0, ${digit}]}`, states)
    expect(parsed.error).toBeNull()
    const index = (states - 1) * states ** 2
    expect(parsed.rule![index]).toBe(digit)
    expect(parsed.options[String(index)]).toBe(`${digit}0${digit}`)
    const rebuilt = buildRuleJson(parsed.rule!, states, 3, 1, parsed.options)
    expect(parseRuleJson(rebuilt.text, states)).toMatchObject({ rule: parsed.rule, options: parsed.options, error: null })
    const config = getConfig(states)
    expect(mirrorTemplateIndex(index, config)).toBe(states - 1)
    expect(mirrorTemplateIndex(mirrorTemplateIndex(index, config), config)).toBe(index)
    expect(sanitizeStateString('09AZaz!', undefined, states)).toBe(states === 36 ? '09azaz' : '09aa')
  })

  it.skip('BUG numeric conversion: exactly representable 2^54 in base 5 changes sum 1 from 1 to 2', () => {
    // caMath.ts:179: division rounds (2^54 / 5) up before Math.floor.
    const value = 2 ** 54
    const expected = exactDigits(BigInt(value), 5, 25)
    expect(expected[1]).toBe('1')
    expect(totalisticCodeToRule(value, 5, 3, 2)).toBe(expected)
  })

  it.skip('BUG share link: exponent and decimal spellings of the same exact 2^54 produce different rules', () => {
    // caShareLink.ts:382 routes exponent notation through the faulty numeric table.
    const prefix = 'v=1&s=5&m=totalistic&n=3&d=2&r='
    const exact = parseShareLink(prefix + '18014398509481984')
    expect(exact.kind).toBe('ok')
    expect(parseShareLink(prefix + '1.8014398509481984e16')).toEqual(exact)
  })

  it.skip('BUG local numeric conversion: exactly representable 2^54 fails code -> local -> code', () => {
    // caMath.ts:518 rounds the quotient in the same way as totalisticTable.
    const value = 2 ** 54
    const expected = exactDigits(BigInt(value), 5, 125)
    expect(localRuleToCode(expected, 5)).toBe(value)
    expect(codeToLocalRule(value, 5)).toBe(expected)
  })

  it.skip('BUG share-link upper bound: exponent 2^57 is accepted as zero instead of rejected above 2^57-1', () => {
    // caMath.ts:128 rounds 2^57 - 1 up to 2^57; caShareLink.ts:382 uses that bound.
    const prefix = 'v=1&s=2&m=totalistic&n=7&d=8&r='
    expect(parseShareLink(prefix + '144115188075855872').kind).toBe('invalid')
    expect(parseShareLink(prefix + '1.44115188075855872e17').kind).toBe('invalid')
  })
})

describe('cx027: torus edges, depth and continuation', () => {
  it.each([11, 5000])('width %i: seven-cell, eight-row totalistic step matches explicit sums', width => {
    const config = getConfig(36, 7, 8)
    const history = Array.from({ length: 8 }, (_, t) => Uint8Array.from(
      { length: width }, (_, x) => (x * 13 + t * 7) % 36,
    ))
    const table = Array.from({ length: config.totalisticDigits }, (_, i) => (i * 17 + 3) % 36)
    const expected = Array.from({ length: width }, (_, x) => {
      let total = 0
      for (const row of history) for (let dx = -3; dx <= 3; dx++) total += row[(x + dx + width) % width]
      return table[total]
    })
    expect(Array.from(evolveStep(history, width, config, 'totalistic', table, '', 0))).toEqual(expected)
    expect(Array.from(buildInitialRow(width, config, 36, 'custom', 'AZ'))).toEqual(
      Array.from({ length: width }, (_, x) => x === Math.floor((width - 2) / 2) ? 10 : x === Math.floor((width - 2) / 2) + 1 ? 35 : 0),
    )
  })

  it('depth 8 > height 2: full prehistory and default zero prehistory continue correctly', () => {
    for (const priorRows of [undefined, Array.from({ length: 7 }, (_, t) => cells(11, t))]) {
      const params = {
        ctx: ctx(), width: 11, config: getConfig(3, 7, 8), mode: 'totalistic' as const,
        sums: Array.from({ length: 113 }, (_, i) => i % 3), explicitRule: '', noiseP: 0,
        initialRow: cells(11, 0, 10), priorRows,
      }
      const complete = renderDiagram({ ...params, height: 9 })
      const prefix = renderDiagram({ ...params, height: 2 })
      expect(rows(extendDiagram({ ...params, previousRows: prefix, extraRows: 7 }))).toEqual(rows(complete))
    }
  })

  it.skip('BUG partial prehistory: depth 3, height 1 loses the oldest supplied row on continuation', () => {
    // caRender.ts:243 pads priors on the right; :308 aligns them on the right.
    // Rule copies the centre of the oldest row: continuous row 1 has cell 0 = 1.
    const params = {
      ctx: ctx(), width: 11, config: getConfig(2, 3, 3), mode: 'local' as const,
      sums: null, explicitRule: Array.from({ length: 512 }, (_, i) => String((i >> 7) & 1)).join(''),
      noiseP: 0, initialRow: cells(11), priorRows: [cells(11, 0)],
    }
    const complete = renderDiagram({ ...params, height: 2 })
    expect(complete[1][0]).toBe(1)
    const prefix = renderDiagram({ ...params, height: 1 })
    expect(rows(extendDiagram({ ...params, previousRows: prefix, extraRows: 1 }))).toEqual(rows(complete))
  })

})

describe('cx027: energy and static conservation', () => {
  it.each([11, 5000])('width %i: edge emissions collide without losing integer energy', width => {
    const config = getConfig(36)
    const emission = emissionTable(defaultEmissionRule(36), 36)
    const stateRow = new Uint8Array(width)
    stateRow[0] = stateRow[width - 1] = 35
    const energyRow = new Float64Array(width)
    energyRow[0] = energyRow[width - 1] = 999999
    const next = evolveStepDescendantsEnergy(stateRow, energyRow, width, config, emission, 'sum', 0)
    expect(sum(next.energy)).toBe(1999998)
    expect(next.energy[0]).toBe(666666)
    expect(next.energy[width - 1]).toBe(666666)
    expect(next.energy[1]).toBe(333333)
    expect(next.energy[width - 2]).toBe(333333)
    expect(next.states[0]).toBe(34)
    expect(next.states[width - 1]).toBe(34)
  })

  it('energy continuation matches an uninterrupted run with integer remainders', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.75)
    const params = {
      ctx: ctx(), width: 11, config: getConfig(36), emission: emissionTable(defaultEmissionRule(36), 36),
      collisionMode: 'sum' as const, collisionFixed: 0, initialRow: cells(11, 0, 10), initialEnergy: 1000000,
    }
    const complete = renderDiagramEnergy({ ...params, height: 12 })
    const prefix = renderDiagramEnergy({ ...params, height: 2 })
    const continued = extendDiagramEnergy({ ...params, previousStates: prefix.states, previousEnergy: prefix.energy, extraRows: 10 })
    expect(continued).toEqual(complete)
    for (const row of continued.energy) expect(sum(row)).toBe(2000000)
  })

  it('36-state identity and generated rules conserve state z across the seam', () => {
    const config = getConfig(36)
    const identity = Array.from({ length: config.localDigits }, (_, i) => (Math.floor(i / 36) % 36).toString(36)).join('')
    expect(checkConservation(identity, config, 35)).toMatchObject({ supported: true, conserves: true })
    const rule = buildConservingRule('0'.repeat(config.localDigits), config, 35, () => 0.35)!
    expect(checkConservation(rule, config, 35).conserves).toBe(true)
    const row = Uint8Array.from([35, 0, 10, 1, 35, 0, 1, 0, 10, 0, 35])
    const next = evolveStep([row], 11, config, 'local', null, rule, 0)
    expect(Array.from(next).filter(s => s === 35)).toHaveLength(3)
  })

  it('maximal totalistic shape survives share serialization exactly', () => {
    const rule = normalizeTotalisticRule('Z0A', 36, 7, 8)
    const parsed = parseShareLink('v=1&s=36&m=totalistic&n=7&d=8&rule=' + rule + '&w=5000&h=400')
    expect(parsed.kind).toBe('ok')
    if (parsed.kind !== 'ok') throw new Error('Expected valid maximal rule')
    expect(parseShareLink(encodeShareLink(parsed.state))).toEqual(parsed)
  })
})
