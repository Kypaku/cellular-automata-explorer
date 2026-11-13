import { describe, expect, it } from 'vitest'
import { FAMOUS_RULES } from '../../src/constants/famousRules'
import { famousRuleParts } from '../../src/utils/famousRules'
import {
  compareRuleNumbers, complementRule, describePassport, equivalenceClass, galleryMatch, passportFacts, ruleNumber, runPassport, runTask, toTable,
  type PassportFacts,
} from '../../src/utils/ca03'

// Reference: the class by definition, over cell tuples, without the code under test.
// Template index = Σ x_i·k^(n−1−i), x_1 leftmost; rule number = Σ f(p)·k^p.
function tuples(k: number, n: number): number[][] {
  const out: number[][] = []
  for (let p = 0; p < k ** n; p++) {
    const x: number[] = []
    for (let i = 0, v = p; i < n; i++, v = Math.floor(v / k)) x.unshift(v % k)
    out.push(x)
  }
  return out
}
const indexOf = (x: number[], k: number) => x.reduce((acc, v) => acc * k + v, 0)

function referenceClass(table: number[], k: number, n: number): string[] {
  const xs = tuples(k, n)
  const rho = (f: number[]) => xs.map((x) => f[indexOf([...x].reverse(), k)]) // g(x1..xn) = f(xn..x1)
  const kappa = (f: number[]) => xs.map((x) => k - 1 - f[indexOf(x.map((v) => k - 1 - v), k)]) // g(x) = k−1−f(k−1−x)
  const all = [table, rho(table), kappa(table), kappa(rho(table))]
  return [...new Set(all.map((f) => f.join(',')))].sort()
}

const ecaTable = (code: number) => Array.from({ length: 8 }, (_, p) => (code >> p) & 1)
const eca = (code: number) => ({ k: 2, n: 3, table: ecaTable(code) })
const codeOf = (table: number[]) => table.reduce((acc, v, p) => acc + v * 2 ** p, 0)
const classCodes = (code: number) => equivalenceClass(eca(code)).members.map((m) => codeOf(m.table))

function seeded(seed: number): () => number {
  let s = seed >>> 0
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32)
}

describe('passport: equivalence class under mirror and complement', () => {
  it('elementary rules fall into exactly 88 classes, the same as by definition', () => {
    const canonical = new Set<number>()
    const reference = new Set<string>()
    for (let code = 0; code < 256; code++) {
      const members = equivalenceClass(eca(code)).members
      canonical.add(codeOf(members[0].table))
      const ref = referenceClass(ecaTable(code), 2, 3)
      reference.add(ref.join('|'))
      expect(members.map((m) => m.table.join(',')).sort()).toEqual(ref)
    }
    expect(canonical.size).toBe(88)
    expect(reference.size).toBe(88)
  })

  it('known classes: 30, 110 and 90, smallest number first', () => {
    expect(classCodes(30)).toEqual([30, 86, 135, 149])
    expect(classCodes(149)).toEqual([30, 86, 135, 149])
    expect(classCodes(110)).toEqual([110, 124, 137, 193])
    // 90 = l XOR r: by definition its own mirror, but its complement is 165.
    expect(referenceClass(ecaTable(90), 2, 3)).toEqual([ecaTable(90).join(','), ecaTable(165).join(',')].sort())
    expect(classCodes(90)).toEqual([90, 165])
    const c90 = equivalenceClass(eca(90))
    expect(c90.mirrorSelf).toBe(true)
    expect(c90.complementSelf).toBe(false)
    expect(c90.members[0].via).toEqual(['identity', 'mirror'])
    expect(c90.members[1].via).toEqual(['complement', 'mirror + complement'])
  })

  it('rules alone in their class: 150 (symmetric and self-complementary), 0 and 255 pair up', () => {
    const c150 = equivalenceClass(eca(150))
    expect(c150.members).toHaveLength(1)
    expect(c150.mirrorSelf && c150.complementSelf).toBe(true)
    expect(classCodes(0)).toEqual([0, 255])
  })

  it('more states and wider neighbourhoods agree with the definition (κ: i → k−1−i)', () => {
    const rnd = seeded(7)
    for (const [k, n] of [[3, 3], [4, 3], [2, 5], [3, 5], [2, 7]]) {
      for (let trial = 0; trial < 12; trial++) {
        const table = Array.from({ length: k ** n }, () => Math.floor(rnd() * k))
        const members = equivalenceClass({ k, n, table }).members
        expect(members.map((m) => m.table.join(',')).sort()).toEqual(referenceClass(table, k, n))
        for (let i = 1; i < members.length; i++) expect(compareRuleNumbers(members[i - 1].table, members[i].table)).toBeLessThan(0)
      }
    }
  })

  it('rule numbers: exact below 2^53, none above', () => {
    expect(ruleNumber(eca(110))).toBe('110')
    const k3 = { k: 3, n: 3, table: new Array(27).fill(2) }
    expect(ruleNumber(k3)).toBe(String(3n ** 27n - 1n))
    expect(ruleNumber({ k: 2, n: 7, table: new Array(128).fill(1) })).toBeNull()
    expect(compareRuleNumbers([1, 0, 0], [0, 1, 0])).toBeLessThan(0) // 1 < 3
  })
})

describe('passport: task and description', () => {
  it('rule 30: class, λ, Z and surjectivity in one result', () => {
    const r = runPassport(eca(30))
    if ('tooLarge' in r) throw new Error(r.tooLarge)
    expect(r.members.map((m) => m.label)).toEqual(['rule 30', 'rule 86', 'rule 135', 'rule 149'])
    expect(r.members[0].via).toEqual(['identity'])
    expect(r.lambda).toBe(0.5)
    expect(r.z).toEqual({ left: 0.5, right: 1 }) // Wuensche: building left to right fixes the right cell
    expect(r.edges).toEqual({ left: 1, right: 0.5 })
    expect(r.surjectivity).toEqual({ surjective: true, injective: false })
    expect(runTask({ kind: 'passport', rule: eca(30) })).toEqual(r)
  })

  it('a table past the limit is refused in words', () => {
    expect(runPassport({ k: 2, n: 3, table: new Array(200001).fill(0) })).toEqual({ tooLarge: expect.stringMatching(/200000/) })
  })

  it('a rule without a number is labelled by its digits', () => {
    const r = runPassport({ k: 2, n: 7, table: Array.from({ length: 128 }, (_, p) => p & 1) })
    if ('tooLarge' in r) throw new Error(r.tooLarge)
    expect(r.members.every((m) => m.number === null)).toBe(true)
    expect(r.members[0].label).toMatch(/^[01]{24}…$/)
  })

  it('describes rule 30 and its gallery class from the numbers', () => {
    const r = runPassport(eca(30))
    if ('tooLarge' in r) throw new Error(r.tooLarge)
    const members = equivalenceClass(eca(30)).members
    const facts = passportFacts(r, galleryMatch(members, 2, 3, FAMOUS_RULES))
    expect(describePassport(facts)).toBe(
      'Surjective, not reversible; left-permutive; equivalent to rules 86, 135, 149. Wolfram class 3 in the famous-rules gallery.',
    )
  })

  it('rule 86 names its canonical form and the gallery rule it is equivalent to', () => {
    const r = runPassport(eca(86))
    if ('tooLarge' in r) throw new Error(r.tooLarge)
    const gallery = galleryMatch(equivalenceClass(eca(86)).members, 2, 3, FAMOUS_RULES)
    expect(gallery && gallery.rule.name).toBe('Rule 30')
    expect(describePassport(passportFacts(r, gallery))).toBe(
      'Surjective, not reversible; right-permutive; equivalent to rules 30, 135, 149; canonical form rule 30. '
      + 'Wolfram class 3, as its equivalent Rule 30 in the famous-rules gallery.',
    )
  })

  it('rule 110 is not surjective; rule 90 permutes on both sides; rule 150 stands alone', () => {
    const text = (code: number) => {
      const r = runPassport(eca(code))
      if ('tooLarge' in r) throw new Error(r.tooLarge)
      return describePassport(passportFacts(r, galleryMatch(equivalenceClass(eca(code)).members, 2, 3, FAMOUS_RULES)))
    }
    expect(text(110)).toBe('Not surjective; equivalent to rules 124, 137, 193. Wolfram class 4 in the famous-rules gallery.')
    expect(text(90)).toMatch(/^Surjective, not reversible; permutive on both sides; left-right symmetric; equivalent to rule 165\./)
    expect(text(150)).toMatch(/left-right symmetric and self-complementary; alone in its class\./)
    expect(text(204)).toMatch(/^Reversible; ignores both outer cells;/)
  })

  it('leaves out what was not computed, and counts the class without numbers', () => {
    const facts: PassportFacts = {
      memberLabels: ['0101…', '1010…'], current: 1, numbered: false, mirrorSelf: true, complementSelf: false,
      edges: { left: 0.5, right: 0 }, surjectivity: null, gallery: null,
    }
    expect(describePassport(facts)).toBe('Ignores its rightmost cell; left-right symmetric; equivalent to 1 other rule.')
  })

  it('a totalistic gallery rule is found through its table, also from its complement', () => {
    const totalistic = FAMOUS_RULES.find((rule) => rule.mode === 'totalistic')!
    const table = toTable(famousRuleParts(totalistic))
    const own = equivalenceClass(table).members
    expect(galleryMatch(own, 3, 3, FAMOUS_RULES)).toEqual({ rule: totalistic, same: true })
    const complement = complementRule({ ...table, D: 1, mode: 'local' })
    const other = equivalenceClass(complement).members
    if (other.length > 1) expect(galleryMatch(other, 3, 3, FAMOUS_RULES)).toEqual({ rule: totalistic, same: false })
    expect(galleryMatch(own, 3, 5, FAMOUS_RULES)).toBeNull()
  })
})
