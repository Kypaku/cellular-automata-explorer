import { describe, it, expect } from 'vitest'
import { encodeRLE, decodeRLE, ruleToGolly, gollyToRule, parseRuleTable, toRuleTable } from '../../src/utils/ca03/golly'
const row = (a: number[]) => Uint8Array.from(a)
describe('caGolly', () => {
  it('encode binary with runs and trimmed tail', () => {
    expect(encodeRLE(row([1, 1, 1, 0, 0, 1, 0, 0]), 2, 'W110')).toBe('x = 6, y = 1, rule = W110\n3o2bo!')
    expect(encodeRLE(row([0, 0, 0]), 2)).toBe('x = 0, y = 1\n!')
  })
  it('encode multistate and wrap at 70', () => {
    expect(encodeRLE(row([0, 2, 2, 1, 0, 3]), 4)).toBe('x = 6, y = 1\n.2BA.C!')
    const alt = row(Array.from({ length: 200 }, (_, i) => i % 2))
    const body = encodeRLE(alt, 2).split('\n').slice(1)
    for (const l of body) expect(l.length).toBeLessThanOrEqual(70)
  })
  it('roundtrip random rows (k = 2 and 5)', () => {
    let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648
    for (const k of [2, 5]) for (let t = 0; t < 50; t++) {
      const r = row(Array.from({ length: 1 + Math.floor(rnd() * 150) }, () => Math.floor(rnd() * k)))
      r[r.length - 1] = k - 1 // без хвостовых нулей, k определяется по максимуму
      const d = decodeRLE(encodeRLE(r, k, 'W30'))
      expect(d.rows.length).toBe(1); expect(Array.from(d.rows[0])).toEqual(Array.from(r)); expect(d.k).toBe(k); expect(d.rule).toBe('W30')
    }
  })
  it('decode: comments, header order, $ with repeats, padding', () => {
    const d = decodeRLE('#N test\n#C c\ny=4 , rule = W90, x= 5\n2o$2$bobo!')
    expect(d.width).toBe(5); expect(d.rule).toBe('W90'); expect(d.k).toBe(2)
    expect(d.rows.map((r) => Array.from(r).join(''))).toEqual(['11000', '00000', '00000', '01010'])
    expect(decodeRLE('x = 2, y = 3 o2$o!').rows.map((r) => Array.from(r).join(''))).toEqual(['10', '00', '10'])
  })
  it('decode errors are SyntaxError with position', () => {
    expect(() => decodeRLE('x = 3\n3o')).toThrow(SyntaxError)
    expect(() => decodeRLE('x = 2\n3o!')).toThrow(/char \d+/)
    expect(() => decodeRLE('x = 3\n2z!')).toThrow(SyntaxError)
    expect(() => decodeRLE('y = 1\no!')).toThrow(SyntaxError)
  })
  it('Wolfram numbers roundtrip for all 256', () => {
    for (let w = 0; w < 256; w++) expect(ruleToGolly(gollyToRule('W' + w)!)).toBe('W' + w)
    expect(gollyToRule('w110')!.table[4 * 0 + 2 * 1 + 1]).toBe(1) // f(0,1,1) = бит 3 числа 110 = 1
    expect(gollyToRule('W110')!.table[4 * 1 + 2 * 1 + 1]).toBe(0) // f(1,1,1) = 0
    expect(gollyToRule('W256')).toBeNull(); expect(gollyToRule('B3/S23')).toBeNull()
    expect(ruleToGolly({ k: 3, n: 3, D: 1, mode: 'local', table: [] })).toBeNull()
  })
  it('.rule table: W110 lists exactly changing transitions; k = 3 indexing', () => {
    const t = toRuleTable(gollyToRule('W110')!, 'W110x')
    expect(t).toContain('@RULE W110x'); expect(t).toContain('neighborhood: oneDimensional')
    const lines = t.split('\n').filter((l) => /^\d,\d,\d,\d$/.test(l))
    // 110: c=0 → 1 при (w,e) = (0,1),(1,1)? f(l,m,r): 001→1, 101→1 (m=0); m=1: 111→0
    expect(lines.sort()).toEqual(['0,0,1,1', '0,1,1,1', '1,1,1,0'])
    const tab3 = Array.from({ length: 27 }, (_, p) => (p % 3 + Math.floor(p / 3) % 3 + Math.floor(p / 9)) % 3) // сумма по модулю 3
    const l3 = toRuleTable({ k: 3, n: 3, D: 1, mode: 'local', table: tab3 }, 's3').split('\n').filter((l) => /^\d,\d,\d,\d$/.test(l))
    for (const l of l3) { const [c, w, e, ns] = l.split(',').map(Number); expect(ns).toBe((c + w + e) % 3); expect(ns).not.toBe(c) }
    expect(l3.length).toBe(27 - 9) // ns = c ⇔ w + e ≡ 0
    expect(() => toRuleTable({ k: 2, n: 5, D: 1, mode: 'local', table: [] }, 'x')).toThrow(RangeError)
  })
})

describe('parseRuleTable', () => {
  const eca = (w: number) => gollyToRule(`W${w}`)!
  it('reads back what toRuleTable writes: all W-numbers and random k = 3..5 tables', () => {
    for (let w = 0; w < 256; w++) {
      const { rule, name } = parseRuleTable(toRuleTable(eca(w), `W${w}`))
      expect(rule.table).toEqual(eca(w).table)
      expect(name).toBe(`W${w}`)
    }
    let seed = 11; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648)
    for (const k of [3, 4, 5]) {
      const table = Array.from({ length: k ** 3 }, () => (rnd() >> 8) % k)
      expect(parseRuleTable(toRuleTable({ k, n: 3, table }, 'x')).rule.table).toEqual(table)
    }
  })
  it('variables are bound within a line, the first match wins, and the rest keep C', () => {
    const text = [
      '@RULE sample', '@TABLE', '# comment', 'n_states:3', 'neighborhood:oneDimensional', 'symmetries:none',
      'var a={0,1}', 'var b={a,2}',
      '0,a,a,2 # same value on both sides',
      '0,1,0,1',
      '0,1,0,0',
      '1,b,2,b',
      '@COLORS', '0 0 0 0',
    ].join('\n')
    const { rule, name } = parseRuleTable(text)
    expect(name).toBe('sample')
    const f = (c: number, w: number, e: number) => rule.table[9 * w + 3 * c + e]
    expect(f(0, 0, 0)).toBe(2); expect(f(0, 1, 1)).toBe(2)
    expect(f(0, 1, 0)).toBe(1) // first of the two matching lines
    expect(f(0, 0, 1)).toBe(0) // a differs: not matched, keeps C
    expect(f(1, 2, 2)).toBe(2); expect(f(1, 0, 2)).toBe(0)
    expect(f(2, 1, 1)).toBe(2)
  })
  it('compact digits, bare table and reflect', () => {
    const { rule } = parseRuleTable('n_states:2\nneighborhood:oneDimensional\nsymmetries:reflect\n0011')
    expect(rule.table[4 * 0 + 2 * 0 + 1]).toBe(1) // C=0, W=0, E=1
    expect(rule.table[4 * 1 + 2 * 0 + 0]).toBe(1) // reflected
    expect(rule.table[0]).toBe(0)
  })
  it('explains what it cannot read', () => {
    expect(() => parseRuleTable('@RULE x\n@TREE\nnum_states=2')).toThrow(/@TABLE/)
    expect(() => parseRuleTable('n_states:2\nneighborhood:Moore\n0,0,0,0,0,0,0,0,0,1')).toThrow(/oneDimensional/)
    expect(() => parseRuleTable('n_states:2\nneighborhood:oneDimensional\n0,0,0,5')).toThrow(/line 3/)
    expect(() => parseRuleTable('n_states:2\nneighborhood:oneDimensional\nvar a={0,1}\n0,0,0,a')).toThrow(/bind/)
    expect(() => parseRuleTable('n_states:2\nneighborhood:oneDimensional\nsymmetries:rotate4\n')).toThrow(/rotate4/)
    expect(() => parseRuleTable('n_states:99\nneighborhood:oneDimensional\n')).toThrow(/n_states/)
    expect(() => parseRuleTable('neighborhood:oneDimensional\n0,0,0,1')).toThrow(/n_states/)
  })
})
