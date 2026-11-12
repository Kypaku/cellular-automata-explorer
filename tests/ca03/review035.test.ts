import { describe, expect, it } from 'vitest'
import { parseExchange } from '../../src/utils/ca03/exchange'
import { runGardens } from '../../src/utils/ca03/tasks'
import { decodeRLE, parseRuleTable } from '../../src/utils/ca03/golly'

const context = { stateCount: 2, width: 40 }

describe('review 035: RLE height is limited on its own', () => {
  // x = 0 makes x * y = 0, so the cell limit alone lets any y through; the body "N$" then
  // allocates N rows (30 million of them exhaust a 4 GB heap).
  it.each([
    'x = 0, y = 5000000\n!',
    'x = 0, y = 9007199254740991\n!',
    'x = 1, y = 4000000\n!',
  ])('rejects %s before reading the body', (text) => {
    expect(() => decodeRLE(text)).toThrow(/too large/i)
    expect(() => parseExchange(text, context)).toThrow(/too large/i)
  })

  it('still reads tall patterns within the limit', () => {
    const decoded = decodeRLE('x = 2, y = 100000\n2o99998$2o!')
    expect(decoded.rows.length).toBe(99999)
    expect(Array.from(decoded.rows[99998])).toEqual([1, 1])
    expect(decodeRLE('x = 0, y = 1\n!').rows).toEqual([])
  })
})

describe('review 035: n_states cannot shrink under checked variables', () => {
  const head = 'neighborhood:oneDimensional\nsymmetries:none\n'

  it('rejects a table whose variable holds a state the final n_states lacks', () => {
    // Before: returned k = 2 with table[4] = 2, an output outside 0..k-1.
    const text = `n_states:3\n${head}var a={2}\nn_states:2\na,0,0,a\n`
    expect(() => parseRuleTable(text)).toThrow(/n_states cannot change.*line 5/)
    expect(() => parseExchange(text, context)).toThrow(/n_states cannot change/)
  })

  it('rejects a change after a transition as well', () => {
    expect(() => parseRuleTable(`n_states:3\n${head}2,0,0,1\nn_states:2\n`)).toThrow(/n_states cannot change/)
  })

  it('keeps a repeated identical n_states and a change before any variable', () => {
    expect(parseRuleTable(`n_states:3\n${head}var a={2}\nn_states:3\na,0,0,1\n`).rule.k).toBe(3)
    const { rule } = parseRuleTable(`n_states:3\nn_states:2\n${head}0,1,1,1\n`)
    expect(rule.k).toBe(2)
    expect(rule.table.every((v) => v === 0 || v === 1)).toBe(true)
  })
})

describe('review 035: format detection is linear in blank lines', () => {
  it('recognises a row of digits around 300000 blank lines quickly', () => {
    // Before: about 50 s here (3.5 s at 80000 lines, growing as the square).
    const started = Date.now()
    const result = parseExchange(`01${'\n'.repeat(300000)}10`, context)
    expect(result).toMatchObject({ kind: 'digits', seed: '0110' })
    expect(Date.now() - started).toBeLessThan(3000)
  }, 20000)

  it('still finds an indented @TABLE or n_states line after blank lines', () => {
    const text = '# note\n\n\n  \t n_states: 2\nneighborhood: oneDimensional\n0,1,1,1\n'
    expect(parseExchange(text, context).kind).toBe('rule-file')
    expect(parseExchange('\n\n  @RULE X\n@TABLE\nn_states:2\nneighborhood:oneDimensional\n', context).kind).toBe('rule-file')
  })
})

describe('review 035: a garden search that cannot start says so', () => {
  const unbuilt = (k: number, n: number) => ({ k, n, table: [] as number[] })

  it('k = 36, n = 3: no garden word fits the budget', () => {
    // V = 36^2: one one-cell garden word costs 36 * V^2 * 36 = 2.2e9, over the 2e8 budget.
    // Surjective = true skips the orphan search, which would read the table.
    expect(runGardens(unbuilt(36, 3), true)).toEqual({
      garden: { word: null, searchedTo: 0, tooSmall: 'search budget too small for k=36, n=3' },
      orphan: null,
    })
  })

  it('a search that ran has no such note', () => {
    const eca0 = { k: 2, n: 3, table: new Array<number>(8).fill(0) }
    const result = runGardens(eca0, null)
    expect('garden' in result && result.garden.tooSmall).toBeUndefined()
  })
})

describe('review 035: a row of digits starting with w is not taken for a W-number at 33+ states', () => {
  const wide = { stateCount: 36, width: 40 }

  it('w12 with 36 states is the row 32, 1, 2', () => {
    const got = parseExchange('w12', wide)
    expect(got.kind).toBe('digits')
    expect(got.rule).toBeUndefined()
    expect(got.seed).toBe('w12')
    expect(got.notes.join(' ')).toMatch(/capital W/)
  })

  it('a capital W stays the W-number, with a note how to type the row', () => {
    const got = parseExchange('W110', wide)
    expect(got.kind).toBe('rule-string')
    expect(got.ruleLabel).toBe('W110')
    expect(got.notes.join(' ')).toMatch(/small w/)
  })

  it('at 33 states w is already a state, at 32 it is not', () => {
    expect(parseExchange('w12', { stateCount: 33, width: 40 }).kind).toBe('digits')
    const two = parseExchange('w12', { stateCount: 32, width: 40 })
    expect(two.kind).toBe('rule-string')
    expect(two.notes).toEqual([])
    expect(parseExchange('w110', context).kind).toBe('rule-string')
  })
})
