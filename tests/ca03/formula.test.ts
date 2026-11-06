import { describe, it, expect } from 'vitest'
import { parseRule, evalNode, compileRule, ruleToFormula, RuleSyntaxError } from '../../src/utils/ca03/formula'
const eca = (c: number) => Array.from({ length: 8 }, (_, p) => (c >> p) & 1)
const ev = (s: string, env: Record<string, number> = {}) => evalNode(parseRule(s), env)
describe('caFormula', () => {
  it('arithmetic, precedence, JS-like semantics', () => {
    expect(ev('1 + 2 * 3')).toBe(7); expect(ev('(1 + 2) * 3')).toBe(9)
    expect(ev('-7 % 3')).toBe(2); expect(ev('-7 / 2')).toBe(-3); expect(ev('7 / 2')).toBe(3)
    expect(ev('1 << 3 + 1')).toBe(16); expect(ev('6 & 3 ^ 1 | 8')).toBe(((6 & 3) ^ 1) | 8)
    expect(ev('1 < 2 == 1')).toBe(1); expect(ev('!0 + ~0')).toBe(0)
    expect(ev('1 ? 2 : 0 ? 3 : 4')).toBe(2); expect(ev('0 ? 2 : 0 ? 3 : 4')).toBe(4); expect(ev('0 ? 2 : 1 ? 3 : 4')).toBe(3)
    expect(ev('2 && 3')).toBe(1); expect(ev('0 || 0')).toBe(0)
    expect(ev('min(3, 1, 2) + max(4, 9) + abs(-5) + mod(-1, 4) + if(0, 100, 7)')).toBe(1 + 9 + 5 + 3 + 7)
  })
  it('short-circuit and lazy if: no division by zero', () => {
    expect(ev('0 && 1 / 0')).toBe(0); expect(ev('1 || 1 / 0')).toBe(1); expect(ev('if(1, 5, 1 / 0)')).toBe(5); expect(ev('1 ? 5 : 1 % 0')).toBe(5)
    expect(() => ev('1 / 0')).toThrow(); expect(() => ev('mod(1, 0)')).toThrow()
  })
  it('elementary rules: 30 = l ^ (c | r), 90 = l ^ r, 204 = c', () => {
    expect(compileRule('l ^ (c | r)', 2, 3).table).toEqual(eca(30))
    expect(compileRule('l ^ r', 2, 3).table).toEqual(eca(90))
    expect(compileRule('s1', 2, 3).table).toEqual(eca(204))
    expect(compileRule('count1 == 1 || (c && !r) ? 1 : 0', 2, 3).table.length).toBe(8)
  })
  it('ruleToFormula roundtrip for all 256', () => {
    for (let w = 0; w < 256; w++) {
      const r = { k: 2, n: 3, D: 1 as const, mode: 'local' as const, table: eca(w) }
      expect(compileRule(ruleToFormula(r), 2, 3).table).toEqual(r.table)
    }
  })
  it('totalistic k = 3, n = 5; result reduced mod k', () => {
    const r = compileRule('sum', 3, 5)
    expect(r.table.length).toBe(243)
    for (let p = 0; p < 243; p++) { let s = 0, q = p; for (let i = 0; i < 5; i++) { s += q % 3; q = Math.floor(q / 3) } expect(r.table[p]).toBe(s % 3) }
    expect(compileRule('-1', 3, 1).table).toEqual([2, 2, 2])
    expect(compileRule('k - 1 - s0', 4, 1).table).toEqual([3, 2, 1, 0])
  })
  it('errors: syntax with pos, unknown names, limits, ranges', () => {
    for (const bad of ['l +', '(l', 'l c', '1 ? 2', 'min()', ')', '']) expect(() => parseRule(bad) && compileRule(bad, 2, 3)).toThrow(RuleSyntaxError)
    try { parseRule('1 + $') } catch (e) { expect(e).toBeInstanceOf(RuleSyntaxError); expect((e as RuleSyntaxError).pos).toBe(4) }
    expect(() => compileRule('x + 1', 2, 3)).toThrow(RuleSyntaxError)
    expect(() => compileRule('l', 2, 5)).toThrow(RuleSyntaxError) // l только при n = 3
    expect(() => compileRule('foo(1)', 2, 3)).toThrow(RuleSyntaxError)
    expect(() => parseRule('('.repeat(70) + '1' + ')'.repeat(70))).toThrow(RuleSyntaxError)
    expect(() => parseRule('1+'.repeat(1000) + '1')).toThrow(RuleSyntaxError)
    expect(() => compileRule('c', 2, 4)).toThrow(RangeError); expect(() => compileRule('c', 37, 1)).toThrow(RangeError); expect(() => compileRule('s0', 4, 11)).toThrow(RangeError)
    expect(() => compileRule('s0', 36, 5)).toThrow(RangeError) // 36^5 > 2^20
  })
  it('no prototype leaks, no overflow into table', () => {
    for (const nm of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) expect(() => ev(nm)).toThrow(RuleSyntaxError)
    expect(() => compileRule('constructor', 2, 3)).toThrow(RuleSyntaxError)
    expect(() => compileRule('99999999 * 99999999 * 99999999', 2, 1)).toThrow(RangeError)
  })
})
