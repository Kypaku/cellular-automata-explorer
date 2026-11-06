// Operator values and limits of rule formulas that the older tests never fixed, found by a mutation run.
import { describe, expect, it } from 'vitest'
import { RuleSyntaxError, compileRule, evalNode, parseRule, ruleToFormula } from '../../src/utils/ca03/formula'

const value = (src: string) => evalNode(parseRule(src), {})
const eca = (code: number) => ({ k: 2, n: 3, table: Array.from({ length: 8 }, (_, p) => (code >> p) & 1) })

describe('operator values', () => {
  it.each([
    ['1<2', 1], ['2<2', 0], ['3<2', 0],
    ['1<=2', 1], ['2<=2', 1], ['3<=2', 0],
    ['1>2', 0], ['2>2', 0], ['3>2', 1],
    ['1>=2', 0], ['2>=2', 1], ['3>=2', 1],
    ['1==2', 0], ['2==2', 1],
    ['1!=2', 1], ['2!=2', 0],
    ['!0', 1], ['!3', 0], ['!-1', 0],
  ])('%s is %i', (src, expected) => {
    expect(value(src)).toBe(expected)
  })

  it.each([
    ['5 % 3', 2], ['-5 % 3', 1], ['5 % -3', 2], ['-5 % -3', 1], ['mod(5, -3)', 2], ['mod(-5, 3)', 1],
  ])('%s has the sign of neither operand: %i', (src, expected) => {
    expect(value(src)).toBe(expected)
  })

  it('tells logical not beside an equals sign from the != operator', () => {
    expect(value('!0==1')).toBe(1)
    expect(value('1==!0')).toBe(1)
    expect(value('0!=!0')).toBe(1)
    expect(() => parseRule('!=1')).toThrow(RuleSyntaxError)
  })
})

describe('parser limits', () => {
  it('allows 64 levels of nesting and refuses the next', () => {
    expect(value('-'.repeat(64) + '1')).toBe(1)
    expect(() => parseRule('-'.repeat(65) + '1')).toThrow(/too deep/)
  })

  it('does not count siblings as nesting', () => {
    expect(value(new Array(100).fill('1').join('+'))).toBe(100)
  })

  it('reads exactly 2000 characters and refuses one more', () => {
    expect(value('1' + ' '.repeat(1999))).toBe(1)
    expect(() => parseRule('1' + ' '.repeat(2000))).toThrow(/longer than 2000/)
  })
})

describe('compileRule', () => {
  it('knows the cells of the neighborhood and no others', () => {
    expect(compileRule('s2', 2, 3).table).toEqual([0, 1, 0, 1, 0, 1, 0, 1])
    expect(() => compileRule('s3', 2, 3)).toThrow(/Unknown variable "s3"/)
    expect(compileRule('s0', 2, 1).table).toEqual([0, 1])
    expect(() => compileRule('s1', 2, 1)).toThrow(/Unknown variable "s1"/)
  })

  it('accepts both ends of the size ranges', () => {
    expect(compileRule('0', 2, 9).table).toHaveLength(512)
    expect(() => compileRule('0', 2, 11)).toThrow(/odd integer/)
    expect(compileRule('0', 36, 1).table).toHaveLength(36)
    expect(() => compileRule('0', 37, 1)).toThrow(/2\.\.36/)
    expect(compileRule('0', 16, 5).table).toHaveLength(2 ** 20)
    expect(() => compileRule('0', 17, 5)).toThrow(/2\^20/)
  })

  it('counts the cells in state 1', () => {
    const expected = Array.from({ length: 64 }, (_, p) => [p >> 4, (p >> 2) & 3, p & 3].filter((d) => d === 1).length)
    expect(compileRule('count1', 4, 3).table).toEqual(expected)
  })
})

describe('ruleToFormula', () => {
  it('lists the terms in ascending order of the neighborhood', () => {
    expect(ruleToFormula(eca(6))).toBe('!l&!c&r|!l&c&!r')
    expect(ruleToFormula(eca(0))).toBe('0')
    expect(ruleToFormula(eca(255))).toBe('1')
  })

  it('compiles back to the same table for every elementary rule', () => {
    for (let code = 0; code < 256; code++) {
      expect(compileRule(ruleToFormula(eca(code)), 2, 3).table, `W${code}`).toEqual(eca(code).table)
    }
  })

  it.each([
    ['three states', { k: 3, n: 3, table: new Array<number>(27).fill(0) }],
    ['five cells', { k: 2, n: 5, table: new Array<number>(32).fill(0) }],
  ])('refuses %s', (_, rule) => {
    expect(() => ruleToFormula(rule)).toThrow(RangeError)
  })
})
