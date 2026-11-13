// Parser limits and exact output that the older Golly tests never fixed, found by a mutation run.
import { describe, expect, it } from 'vitest'
import { decodeRLE, encodeRLE, gollyToRule, parseRuleTable, ruleToGolly, toRuleTable } from '../../src/utils/ca03/golly'

const header = 'neighborhood: oneDimensional'
const rows = (text: string) => decodeRLE(text).rows.map((row) => Array.from(row))

describe('encodeRLE', () => {
  it.each([
    [[1, 1, 0, 1, 0, 0], 2, undefined, 'x = 4, y = 1\n2obo!'],
    [[1, 1, 1, 0, 2, 2], 3, undefined, 'x = 6, y = 1\n3A.2B!'],
    [[0, 0, 0], 2, undefined, 'x = 0, y = 1\n!'],
    [[1], 2, 'W110', 'x = 1, y = 1, rule = W110\no!'],
    [[24], 25, undefined, 'x = 1, y = 1\nX!'],
  ] as const)('%j with k=%i', (row, k, rule, expected) => {
    expect(encodeRLE(Uint8Array.from(row), k, rule)).toBe(expected)
  })

  it('has no symbol above state 24', () => {
    expect(() => encodeRLE(Uint8Array.of(25), 26)).toThrow(RangeError)
  })

  it('fills a body line to exactly 70 characters before wrapping', () => {
    const row = Uint8Array.from({ length: 72 }, (_, i) => i % 2)
    const [, first, second] = encodeRLE(row, 2).split('\n')
    expect(first).toHaveLength(70)
    expect(second).toBe('bo!')
  })

  it.each([[2, 500], [5, 400], [25, 300]])('round-trips a long row, k=%i', (k, length) => {
    let state = k * 7919
    const row = Uint8Array.from({ length }, () => {
      state = (state * 1103515245 + 12345) % 2147483648
      return (state >> 12) % k
    })
    row[length - 1] = 1
    expect(decodeRLE(encodeRLE(row, k)).rows[0]).toEqual(row)
  })
})

describe('decodeRLE', () => {
  it.each([
    ['x=2,y=1\nbo!', 2],
    ['x=3,y=1\n.AB!', 3],
    ['x=2,y=1\n..!', 1],
    ['x=1,y=1\nX!', 25],
    ['x=2,y=1\nbA!', 2],
  ])('%j has k=%i', (text, k) => {
    expect(decodeRLE(text).k).toBe(k)
  })

  it('reads the last state letter and rejects the next one', () => {
    expect(rows('x=1,y=1\nX!')).toEqual([[24]])
    expect(() => decodeRLE('x=1,y=1\nY!')).toThrow(/invalid symbol/)
  })

  it('skips comments before the header and inside the body', () => {
    expect(rows('#C one\n  #C two\nx=3,y=1\no#mid! not the end\nbo!')).toEqual([[1, 0, 1]])
    expect(rows('x=1,y=1\no!#after')).toEqual([[1]])
    expect(() => decodeRLE('x=1,y=1\no#no end')).toThrow(/closing/)
  })

  it('reads repeats, pads short rows and does not invent a final empty row', () => {
    expect(rows('x=2,y=3\no2$bo!')).toEqual([[1, 0], [0, 0], [0, 1]])
    expect(rows('x=1,y=2\no$!')).toEqual([[1]])
    expect(rows('x=3,y=1\n3o!')).toEqual([[1, 1, 1]])
    expect(() => decodeRLE('x=1,y=3\no3$o!')).toThrow(/declared y/)
    expect(() => decodeRLE('x=2,y=1\n3o!')).toThrow(/declared x/)
  })

  it('counts rows at $ against the declared y', () => {
    expect(rows('x=1,y=2\no$o$!')).toEqual([[1], [1]])
    expect(rows('x=1,y=2\n2$!')).toEqual([[0], [0]])
    expect(() => decodeRLE('x=1,y=2\n4$!')).toThrow(/declared y/)
  })

  it('gives two states to a binary pattern, even with no live cell', () => {
    expect(decodeRLE('x=2,y=1\n2b!').k).toBe(2)
    expect(decodeRLE('x=1,y=1\n!').k).toBe(2)
  })

  it('reports the missing end when the text stops after a count', () => {
    expect(() => decodeRLE('x=1,y=1\n3')).toThrow(/closing/)
  })

  it('refuses a size beyond exact integers as a bad dimension', () => {
    expect(() => decodeRLE('x=9007199254740992,y=1\n!')).toThrow(/invalid x or y/)
    expect(() => decodeRLE('x=1,y=9007199254740992\n!')).toThrow(/invalid x or y/)
  })

  it('reads header fields in any order and case', () => {
    expect(decodeRLE('Y = 1 , rule = W30 , X = 2\no!')).toMatchObject({ width: 2, rule: 'W30' })
    expect(decodeRLE('x=1,y=1,rule=W30\r\no!').rule).toBe('W30')
    expect(decodeRLE('rule=,x=1,y=1\no!').rule).toBeUndefined()
  })

  it.each([
    ['y=1\no!', /no x field/],
    ['x=1\no!', /invalid x or y/],
    ['x=1,y=0\n!', /invalid x or y/],
    ['x=a,y=1\no!', /needs a number/],
    ['x=1,z=1\no!', /unknown header field/],
    ['=1\no!', /field name/],
    ['x 1\no!', /expected '='/],
  ])('rejects %j', (text, message) => {
    expect(() => decodeRLE(text)).toThrow(message)
  })
})

describe('Wolfram numbers', () => {
  it('round-trips every elementary rule, setting bit 4l+2c+r', () => {
    for (let code = 0; code < 256; code++) {
      const rule = gollyToRule(`W${code}`)!
      rule.table.forEach((value, p) => expect(value).toBe((code >> p) & 1))
      expect(ruleToGolly(rule)).toBe(`W${code}`)
    }
  })

  it.each(['W256', 'W1000', 'W', '110', 'W-1', 'W1.5'])('rejects %s', (text) => {
    expect(gollyToRule(text)).toBeNull()
  })

  it('reads the number in either case, ignoring spaces around it', () => {
    expect(ruleToGolly(gollyToRule(' w110 ')!)).toBe('W110')
  })

  it.each([
    ['three states', { k: 3, n: 3, table: new Array(27).fill(0) }],
    ['five cells', { k: 2, n: 5, table: new Array(32).fill(0) }],
    ['a short table', { k: 2, n: 3, table: [0, 1] }],
  ])('has no number for %s', (_, rule) => {
    expect(ruleToGolly(rule)).toBeNull()
  })
})

describe('.rule tables', () => {
  const body = (k: number | string, ...lines: string[]) => [`n_states: ${k}`, header, ...lines].join('\n')

  it('round-trips a three-state rule, and needs three cells', () => {
    let state = 77
    const table = Array.from({ length: 27 }, () => {
      state = (state * 1103515245 + 12345) % 2147483648
      return (state >> 12) % 3
    })
    const rule = { k: 3, n: 3, table }
    expect(parseRuleTable(toRuleTable(rule, 'demo'))).toMatchObject({ name: 'demo', rule: { table } })
    expect(() => toRuleTable({ k: 2, n: 5, table: new Array(32).fill(0) }, 'demo')).toThrow(RangeError)
  })

  it('accepts @TABLE on the very first line and ends at the next section', () => {
    const { name, rule } = parseRuleTable(`@TABLE\n${body(2, '0,0,1,1')}\n@COLORS\n1 255 0 0`)
    expect(name).toBe('imported')
    expect(rule.table[1]).toBe(1)
  })

  it('treats a section right after @TABLE as an empty table', () => {
    expect(() => parseRuleTable(`@RULE x\n@TABLE\n@COLORS\n${body(2)}`)).toThrow(/no valid n_states/)
  })

  it('ignores a bare table of a section-less text and names it imported', () => {
    expect(parseRuleTable(body(2, '0,0,1,1')).name).toBe('imported')
  })

  it.each([1, 37, '2.5', 'x'])('rejects n_states %s, with and without transitions', (k) => {
    expect(() => parseRuleTable(body(k))).toThrow(/n_states/)
    expect(() => parseRuleTable(body(k, '0,0,0,1'))).toThrow(/n_states/)
  })

  it.each([2, 36])('accepts n_states %i at both ends of the range', (k) => {
    expect(parseRuleTable(body(k, '0,0,1,1')).rule.k).toBe(k)
    expect(parseRuleTable(body(k)).rule.table).toHaveLength(k ** 3)
  })

  it('requires n_states before transitions, and the 1D neighborhood', () => {
    expect(() => parseRuleTable(`0,0,1,1\n${body(2)}`)).toThrow(/come first/)
    expect(() => parseRuleTable('n_states: 2\n0,0,1,1')).toThrow(/oneDimensional/)
    expect(() => parseRuleTable('n_states: 2\nneighborhood: Moore')).toThrow(/oneDimensional/)
  })

  it.each([
    ['a state at the limit', 'var a={0,2}'],
    ['an unknown name', 'var a={b}'],
    ['a word', 'var a={0,one}'],
  ])('rejects a var with %s', (_, line) => {
    expect(() => parseRuleTable(body(2, line))).toThrow(/neither a state/)
  })

  it('expands variables built from variables, with repeats bound together', () => {
    const { rule } = parseRuleTable(body(3, 'var a={1}', 'var b={a,2}', 'b,b,0,0'))
    // Only C=W pairs match, so the mixed case keeps its own state.
    expect(rule.table[3 * 3 * 1 + 3 * 1]).toBe(0)
    expect(rule.table[3 * 3 * 2 + 3 * 2]).toBe(0)
    expect(rule.table[3 * 3 * 2 + 3 * 1]).toBe(1)
  })

  it('reads the compact form up to ten states only', () => {
    expect(parseRuleTable(body(10, '0101')).rule.table[100]).toBe(1)
    expect(() => parseRuleTable(body(11, '0101'))).toThrow(/Expected a transition/)
    expect(() => parseRuleTable(body(2, 'abcd'))).toThrow(/Expected a transition/)
  })

  it('keeps the first match, applies reflect, and rejects other symmetries', () => {
    expect(parseRuleTable(body(2, '0,0,1,1', '0,0,1,0')).rule.table[1]).toBe(1)
    const reflected = parseRuleTable(body(2, 'symmetries: reflect', '0,0,1,1')).rule
    expect([reflected.table[1], reflected.table[4]]).toEqual([1, 1])
    expect(() => parseRuleTable(body(2, 'symmetries: rotate4'))).toThrow(/does not apply/)
  })

  it.each(['2,0,0,1', '0,0,0,2'])('rejects a state equal to n_states in %s', (line) => {
    expect(() => parseRuleTable(body(2, line))).toThrow(/neither a state below 2/)
  })

  it('walks a variable in the order it was written, which decides the first match under reflect', () => {
    // a=0, b=1 writes W=0,E=1 and, reflected, W=1,E=0 with output 0, before a=1 can claim either.
    const ascending = parseRuleTable(body(2, 'symmetries: reflect', 'var a={0,1}', 'var b={0,1}', '0,a,b,a')).rule
    expect([ascending.table[1], ascending.table[4]]).toEqual([0, 0])
    // Here y=1 comes first, including through the variable x.
    const written = parseRuleTable(body(2, 'symmetries: reflect', 'var x={0}', 'var y={1,x}', 'var b={0,1}', '0,y,b,y')).rule
    expect([written.table[1], written.table[4]]).toEqual([1, 1])
  })

  describe('expansion limit', () => {
    const list = (count: number) => Array.from({ length: count }, (_, i) => i).join(',')
    const vars = [`var a={${list(36)}}`, `var b={${list(36)}}`, `var c={${list(36)}}`, `var s={${list(16)}}`, `var t={${list(20)}}`]
    // 38580 lines of 36^2 and one of 16 * 20 make exactly 5e7 expansions; e = 0 keeps the table from filling up.
    const exact = [...vars, ...new Array<string>(38580).fill('a,b,0,0'), 's,t,0,0']

    it('expands exactly the limit and refuses one more', { timeout: 120_000 }, () => {
      expect(parseRuleTable(body(36, ...exact)).rule.k).toBe(36)
      expect(() => parseRuleTable(body(36, ...exact, '0,0,0,0'))).toThrow(/too large to expand/)
    })

    it('stops counting once the table is full', () => {
      expect(parseRuleTable(body(36, ...vars, ...new Array<string>(1100).fill('a,b,c,0'))).rule.table[1]).toBe(0)
    })
  })

  it('reads text of exactly the size limit and refuses one character more', () => {
    const base = body(2, '#')
    const filled = base + 'x'.repeat(2_000_000 - base.length)
    expect(parseRuleTable(filled).rule.k).toBe(2)
    expect(() => parseRuleTable(filled + 'x')).toThrow(/too long/)
  })
})
