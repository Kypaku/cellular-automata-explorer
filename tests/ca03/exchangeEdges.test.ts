// Limits and exact notes of the text exchange that the older tests never fixed, found by a mutation run.
import { describe, expect, it } from 'vitest'
import { EXPORT_MAX_CELLS, RLE_MAX_STATES, exportEvolutionJSON, exportRowRLE, parseExchange } from '../../src/utils/ca03/exchange'

const json = (rows: string[], meta: object = {}) =>
  JSON.stringify({ meta, width: rows[0].length, steps: rows.length, rows })

describe('export limits', () => {
  it('writes RLE up to the last state with a symbol', () => {
    expect(RLE_MAX_STATES).toBe(25)
    expect(exportRowRLE(Uint8Array.of(24), 25)).toBe('#C ca2026 width=1\nx = 1, y = 1\nX!\n')
    expect(() => exportRowRLE(Uint8Array.of(0), 26)).toThrow(/25 states/)
  })

  it('exports exactly the cell limit and refuses more', () => {
    expect(EXPORT_MAX_CELLS).toBe(4_000_000)
    const row = new Uint8Array(2000)
    expect(() => exportEvolutionJSON(new Array(2000).fill(row), {})).not.toThrow()
    expect(() => exportEvolutionJSON(new Array(2000).fill(new Uint8Array(2001)), {})).toThrow(/limited to/)
  })
})

describe('import notes', () => {
  const context = { stateCount: 2, width: 2 }

  it.each([
    ['digits', '01'],
    ['RLE', 'x = 2, y = 1\nbo!'],
    ['JSON', json(['01'])],
    ['JSON whose rule is not text', json(['01'], { rule: 5 })],
  ])('%s that fits the field exactly: no notes', (_, text) => {
    const result = parseExchange(text, context)
    expect(result.seed).toBe('01')
    expect(result.notes).toEqual([])
  })

  it('lists what happened to an RLE pattern in order', () => {
    const result = parseExchange('x = 3, y = 2, rule = foo\no2b$3o!', context)
    expect(result.seed).toBe('10')
    expect(result.notes).toEqual([
      'The rule "foo" in the header is not a W-number, so the current rule stays.',
      'The pattern has 2 rows; the first one became the seed.',
      'The row has 3 cells and the field 2: the row was cut on the right.',
    ])
  })

  it('lists what happened to a JSON file in order', () => {
    const result = parseExchange(json(['101', '000'], { rule: 'W30' }), context)
    expect(result.seed).toBe('10')
    expect(result.notes).toEqual([
      'The file has 2 rows; the first one became the seed.',
      'The file was saved with rule "W30"; the current rule stays.',
      'The row has 3 cells and the field 2: the row was cut on the right.',
    ])
  })
})
