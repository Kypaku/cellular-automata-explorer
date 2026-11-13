// Exact random rows and the limits of the seed and file formats, found by a mutation run.
import { describe, expect, it } from 'vitest'
import { batchToCSV, fromJSON, mulberry32, randomRow } from '../../src/utils/ca03/seedExport'

// Computed separately from the published C source of mulberry32. Saved seeds rely on these staying the same.
const OUTPUTS: Array<[number, number[]]> = [
  [0, [1144304738, 1416247, 958946056, 627933444]],
  [1, [2693262067, 11749833, 2265367787, 4213581821]],
  [123456789, [1107202814, 4169434471, 3372958138, 885470128]],
]

const row = (spec: Parameters<typeof randomRow>[0]) => Array.from(randomRow(spec))

describe('mulberry32', () => {
  it.each(OUTPUTS)('seed %i gives the published sequence', (seed, outputs) => {
    const rnd = mulberry32(seed)
    expect(outputs.map(() => rnd() * 2 ** 32)).toEqual(outputs)
  })
})

describe('randomRow', () => {
  // The sequence of seed 123456789 is 0.2578, 0.9708, 0.7853, 0.2062.
  const seed = 123456789

  it('uniform mode: floor(rnd * k)', () => {
    expect(row({ length: 4, k: 5, seed })).toEqual([1, 4, 3, 1])
    expect(row({ length: 1, k: 256, seed: 0 })).toEqual([68])
  })

  it('block mode: centred, each cell 1 + floor(rnd * (k - 1))', () => {
    expect(row({ length: 6, k: 5, seed, mode: 'block', blockLen: 4 })).toEqual([0, 2, 4, 4, 1, 0])
  })

  it('density mode: one number decides the cell, the next one picks its state', () => {
    expect(row({ length: 2, k: 5, seed, mode: 'density', density: 0.9 })).toEqual([4, 1])
    expect(row({ length: 2, k: 5, seed, mode: 'density', density: 0.5 })).toEqual([4, 0])
  })

  it('accepts the ends of the ranges', () => {
    expect(row({ length: 1, k: 2, seed: 0, mode: 'single' })).toEqual([1])
    expect(row({ length: 8, k: 2, seed, mode: 'density', density: 1 })).toEqual(new Array(8).fill(1))
    expect(row({ length: 8, k: 2, seed, mode: 'density', density: 0 })).toEqual(new Array(8).fill(0))
    expect(row({ length: 3, k: 2, seed, mode: 'block', blockLen: 1 })).toEqual([0, 1, 0])
    expect(row({ length: 3, k: 2, seed, mode: 'block', blockLen: 3 })).toEqual([1, 1, 1])
  })

  it('refuses what is just outside them', () => {
    expect(() => randomRow({ length: 0, k: 2, seed })).toThrow(/length/)
    expect(() => randomRow({ length: 1, k: 257, seed })).toThrow(/k must/)
    expect(() => randomRow({ length: 1, k: 2, seed, density: 1.01 })).toThrow(/density/)
    expect(() => randomRow({ length: 1, k: 2, seed, density: -0.01 })).toThrow(/density/)
  })

  it.each([0, 4, 1.5, undefined])('refuses blockLen %s for a row of 3', (blockLen) => {
    expect(() => randomRow({ length: 3, k: 2, seed, mode: 'block', blockLen })).toThrow(/blockLen/)
  })
})

describe('fromJSON', () => {
  const file = (fields: object) => JSON.stringify({ meta: {}, width: 1, steps: 1, rows: [[0]], ...fields })

  it.each([
    ['null', /expected an object/],
    ['5', /expected an object/],
    [file({ meta: null }), /meta must/],
    [file({ meta: 5 }), /meta must/],
    [file({ width: -1, steps: 0, rows: [] }), /bad width/],
    [file({ width: 'x', steps: 0, rows: [] }), /bad width/],
    [file({ width: 1.5, steps: 0, rows: [] }), /bad width/],
    [file({ rows: [[256]] }), /bad cell/],
    [file({ rows: [[-1]] }), /bad cell/],
    [file({ rows: [[1.5]] }), /bad cell/],
    [file({ rows: [['1']] }), /bad cell/],
    [file({ rows: ['?'] }), /bad cell/],
  ])('rejects %s', (text, message) => {
    expect(() => fromJSON(text)).toThrow(SyntaxError)
    expect(() => fromJSON(text)).toThrow(message)
  })

  it('accepts an empty field and the largest cell', () => {
    expect(fromJSON(file({ width: 0, steps: 0, rows: [] })).rows).toEqual([])
    expect(Array.from(fromJSON(file({ rows: [[255]] })).rows[0])).toEqual([255])
  })
})

describe('batchToCSV', () => {
  it.each([
    ['plain', 'plain'],
    ['a"b', '"a""b"'],
    ['a,b', '"a,b"'],
    ['a\nb', '"a\nb"'],
    ['a\rb', '"a\rb"'],
  ])('writes %j as %j', (cell, expected) => {
    expect(batchToCSV([{ v: cell }])).toBe(`v\n${expected}`)
  })

  it('escapes the separator in use, not the comma', () => {
    expect(batchToCSV([{ v: 'a,b', w: 'a;b' }], ';')).toBe('v;w\na,b;"a;b"')
  })
})
