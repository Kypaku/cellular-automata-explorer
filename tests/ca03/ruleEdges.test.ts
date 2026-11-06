// Each condition of validateRule on its own, with the message it must give. Found by a mutation run:
// the older cases broke several conditions at once, so one condition could cover for another.
import { describe, expect, it } from 'vitest'
import { validateRule, type CARule } from '../../src/utils/ca03/rule'

const check = (rule: object) => () => validateRule(rule as unknown as CARule)
const zeros = (length: number) => new Array<number>(length).fill(0)

describe('validateRule', () => {
  it.each([
    ['the smallest rule', { k: 2, n: 1, table: [0, 1] }],
    ['the largest state count', { k: 36, n: 1, table: new Array<number>(36).fill(35) }],
    ['explicit tags', { k: 2, n: 1, D: 1, mode: 'local', table: [0, 0] }],
  ])('accepts %s', (_, rule) => {
    expect(check(rule)).not.toThrow()
  })

  it.each([
    ['a deeper rule', { k: 2, n: 1, D: 2, table: zeros(2) }],
    ['a totalistic rule', { k: 2, n: 1, mode: 'totalistic', table: zeros(2) }],
  ])('refuses %s', (_, rule) => {
    expect(check(rule)).toThrow(/only local tables/)
  })

  it.each([
    ['one state', { k: 1, n: 1, table: zeros(1) }],
    ['37 states', { k: 37, n: 1, table: zeros(37) }],
    ['a fractional state count', { k: 2.5, n: 1, table: zeros(2) }],
    ['an even neighborhood', { k: 2, n: 2, table: zeros(4) }],
    ['no cells', { k: 2, n: 0, table: zeros(1) }],
    ['a fractional neighborhood', { k: 4, n: 1.5, table: zeros(8) }],
  ])('refuses %s', (_, rule) => {
    expect(check(rule)).toThrow(/k must be 2\.\.36/)
  })

  it.each([
    ['a fraction', [0.5, 0]],
    ['a negative', [-1, 0]],
    ['the state count itself', [2, 0]],
  ])('refuses an output that is %s', (_, table) => {
    expect(check({ k: 2, n: 1, table })).toThrow(/table outputs/)
  })

  it('refuses a table of the wrong length', () => {
    expect(check({ k: 2, n: 1, table: zeros(3) })).toThrow(/table length/)
  })
})
