import { describe, it, expect } from 'vitest'
import { mulberry32, seedFromString, randomRow, toCSV, toJSON, fromJSON, batchToCSV } from '../../src/utils/ca03/seedExport'
describe('caSeed', () => {
  it('FNV-1a 32 known vectors', () => {
    expect(seedFromString('')).toBe(0x811c9dc5)
    expect(seedFromString('a')).toBe(0xe40c292c)
    expect(seedFromString('foobar')).toBe(0xbf9cf968)
  })
  it('mulberry32: deterministic, in [0,1), roughly uniform', () => {
    const a = mulberry32(42), b = mulberry32(42), c = mulberry32(43)
    const xs = Array.from({ length: 20000 }, () => a())
    expect(xs.slice(0, 5)).toEqual(Array.from({ length: 5 }, () => b()))
    expect(c()).not.toBe(xs[0])
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0); expect(Math.max(...xs)).toBeLessThan(1)
    const mean = xs.reduce((s, x) => s + x, 0) / xs.length; expect(Math.abs(mean - 0.5)).toBeLessThan(0.01)
  })
  it('randomRow modes', () => {
    const u = randomRow({ length: 3000, k: 3, seed: 'rule30' })
    expect(Array.from(u)).toEqual(Array.from(randomRow({ length: 3000, k: 3, seed: seedFromString('rule30') })))
    for (const s of [0, 1, 2]) expect(u.filter((v) => v === s).length).toBeGreaterThan(900)
    const d = randomRow({ length: 10000, k: 2, seed: 1, mode: 'density', density: 0.1 })
    expect(Math.abs(d.reduce((s, v) => s + v, 0) / 10000 - 0.1)).toBeLessThan(0.015)
    expect(randomRow({ length: 50, k: 4, seed: 1, mode: 'density', density: 0 }).every((v) => v === 0)).toBe(true)
    expect(Array.from(randomRow({ length: 5, k: 2, seed: 9, mode: 'single' }))).toEqual([0, 0, 1, 0, 0])
    const b = randomRow({ length: 10, k: 5, seed: 3, mode: 'block', blockLen: 4 })
    expect(Array.from(b.slice(0, 3)).concat(Array.from(b.slice(7)))).toEqual([0, 0, 0, 0, 0, 0])
    expect(Array.from(b.slice(3, 7)).every((v) => v >= 1 && v <= 4)).toBe(true)
  })
  it('randomRow argument checks', () => {
    expect(() => randomRow({ length: 0, k: 2, seed: 1 })).toThrow(RangeError)
    expect(() => randomRow({ length: 5, k: 1, seed: 1 })).toThrow(RangeError)
    expect(() => randomRow({ length: 5, k: 257, seed: 1 })).toThrow(RangeError)
    expect(() => randomRow({ length: 5, k: 2, seed: 1, mode: 'density', density: 1.5 })).toThrow(RangeError)
    expect(() => randomRow({ length: 5, k: 2, seed: 1, mode: 'block', blockLen: 6 })).toThrow(RangeError)
  })
  it('toCSV', () => {
    const rows = [Uint8Array.from([0, 1, 2]), Uint8Array.from([1, 1, 0])]
    expect(toCSV(rows, { header: true })).toBe('t,c0,c1,c2\n0,0,1,2\n1,1,1,0')
    expect(toCSV(rows, { sep: ';' })).toBe('0;0;1;2\n1;1;1;0')
  })
  it('JSON roundtrip (base36 and k > 36) and width check', () => {
    const rows = [Uint8Array.from([0, 35, 7, 10]), Uint8Array.from([1, 2, 3, 4])]
    const j = toJSON(rows, { rule: 110, seed: 'x' })
    expect(JSON.parse(j).rows).toEqual(['0z7a', '1234'])
    const back = fromJSON(j); expect(back.meta).toEqual({ rule: 110, seed: 'x' }); expect(back.rows.map((r) => Array.from(r))).toEqual(rows.map((r) => Array.from(r)))
    const big = [Uint8Array.from([0, 200]), Uint8Array.from([36, 1])]
    expect(fromJSON(toJSON(big, {})).rows.map((r) => Array.from(r))).toEqual([[0, 200], [36, 1]])
    expect(() => fromJSON('{"meta":{},"width":3,"steps":1,"rows":["01"]}')).toThrow(SyntaxError)
    expect(() => fromJSON('{"meta":{},"width":2,"steps":1,"rows":["0!"]}')).toThrow(SyntaxError)
    expect(() => fromJSON('not json')).toThrow(SyntaxError)
  })
  it('batchToCSV: union of keys, RFC 4180 escaping', () => {
    const csv = batchToCSV([{ rule: 30, note: 'a,b' }, { rule: 110, cls: 'IV', note: 'say "hi"\nok' }, { rule: 90, ok: true, cls: null }])
    expect(csv).toBe('rule,note,cls,ok\n30,"a,b",,\n110,"say ""hi""\nok",IV,\n90,,,true')
    expect(batchToCSV([{ a: 'x;y' }], ';')).toBe('a\n"x;y"')
  })
})
