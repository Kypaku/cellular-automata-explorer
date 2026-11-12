import { describe, expect, it } from 'vitest'
import {
  exportEvolutionCSV, exportEvolutionJSON, exportRowDigits, exportRowRLE, exportRuleFile, exportRuleString,
  parseExchange, ringStateToRow, stepIndex, EXPORT_MAX_CELLS, LIMITS,
  runBasins, runGardens, runMetrics, runPreimageCount, runPreimageList, runRelated, runSurjectivity, runTask,
} from '../../src/utils/ca03'
import { startTask } from '../../src/utils/ca03/taskRunner'

const eca = (c: number) => ({ k: 2, n: 3, table: Array.from({ length: 8 }, (_, p) => (c >> p) & 1) })
const context = { stateCount: 2, width: 40 }

describe('exchange: export', () => {
  it('rule string: W-number, an odd-number note, and a reason when there is none', () => {
    expect(exportRuleString(eca(110))).toEqual({ text: 'W110', note: '' })
    const odd = exportRuleString(eca(45))
    expect('text' in odd && odd.text).toBe('W45')
    expect('text' in odd && odd.note).toMatch(/even/)
    expect(exportRuleString({ k: 3, n: 3, table: new Array(27).fill(0) })).toEqual({ unavailable: expect.stringMatching(/3 states/) })
  })
  it('.rule file: named after the rule, refused above 3 cells', () => {
    const file = exportRuleFile(eca(30))
    expect('text' in file && file.filename).toBe('W30.rule')
    expect('text' in file && file.text).toContain('@RULE W30')
    const k3 = exportRuleFile({ k: 3, n: 3, table: new Array(27).fill(0) })
    expect('text' in k3 && k3.filename).toBe('CA2026_k3_n3.rule')
    expect(exportRuleFile({ k: 2, n: 5, table: new Array(32).fill(0) })).toEqual({ unavailable: expect.stringMatching(/5/) })
  })
  it('RLE explains the 25-state limit', () => {
    expect(() => exportRowRLE(new Uint8Array(3), 26)).toThrow(/25 states/)
  })
  it('evolution CSV and JSON keep all rows and refuse oversized fields', () => {
    const rows = [Uint8Array.from([0, 1]), Uint8Array.from([1, 1])]
    expect(exportEvolutionCSV(rows)).toBe('t,c0,c1\n0,0,1\n1,1,1')
    expect(JSON.parse(exportEvolutionJSON(rows, { rule: 'W110' }))).toEqual({ meta: { rule: 'W110' }, width: 2, steps: 2, rows: ['01', '11'] })
    const huge = new Array<Uint8Array>(EXPORT_MAX_CELLS / 1000 + 1).fill(new Uint8Array(1000))
    expect(() => exportEvolutionCSV(huge)).toThrow(/limited/)
  })
})

describe('exchange: import', () => {
  it('recognises a W-number in any case and rejects numbers above 255', () => {
    const got = parseExchange(' w110\n', context)
    expect(got.kind).toBe('rule-string')
    expect(got.rule!.table).toEqual(eca(110).table)
    expect(got.ruleLabel).toBe('W110')
    expect(() => parseExchange('W256', context)).toThrow(/W255/)
  })
  it('recognises a .rule file', () => {
    const file = exportRuleFile(eca(30))
    const got = parseExchange('text' in file ? file.text : '', context)
    expect(got.kind).toBe('rule-file')
    expect(got.rule!.table).toEqual(eca(30).table)
    expect(got.ruleLabel).toBe('W30')
  })
  it('RLE round trip is exact, including the trailing and all-zero rows', () => {
    for (const cells of [[0, 1, 1, 0, 1, 0, 0, 0], [0, 0, 0, 0], [1, 0, 0, 1]]) {
      const row = Uint8Array.from(cells)
      const got = parseExchange(exportRowRLE(row, 2, 'W110'), context)
      expect(got.kind).toBe('rle')
      expect(got.seed).toBe(exportRowDigits(row))
      expect(got.rule!.table).toEqual(eca(110).table)
    }
  })
  it('foreign RLE: a rule that is not a W-number stays out, extra rows are reported', () => {
    const got = parseExchange('x = 3, y = 2, rule = B3/S23\nbo$3o!', context)
    expect(got.rule).toBeUndefined()
    expect(got.seed).toBe('010')
    expect(got.notes.join(' ')).toMatch(/B3\/S23/)
    expect(got.notes.join(' ')).toMatch(/2 rows/)
  })
  it('refuses a row with more states than the rule, and cuts one wider than the field', () => {
    expect(() => parseExchange('x = 2, y = 1\nAB!', context)).toThrow(/state 2/)
    const wide = parseExchange('1'.repeat(50), context)
    expect(wide.seed).toHaveLength(40)
    expect(wide.notes.join(' ')).toMatch(/cut/)
  })
  it('JSON takes the first row; plain digits become the seed; nonsense gets a sentence', () => {
    const json = parseExchange(exportEvolutionJSON([Uint8Array.from([1, 0]), Uint8Array.from([0, 0])], {}), context)
    expect(json.kind).toBe('json')
    expect(json.seed).toBe('10')
    expect(parseExchange('0110', context).kind).toBe('digits')
    expect(() => parseExchange('', context)).toThrow(/first/)
    expect(() => parseExchange('B3/S23', context)).toThrow(/Not recognised/)
  })
})

describe('tasks', () => {
  const row = Uint8Array.from({ length: 101 }, (_, i) => (i * i % 7 < 3 ? 1 : 0))

  it('metrics of rules 110 and 30', () => {
    const a = runMetrics(eca(110), row)
    expect(a.lambda).toBeCloseTo(5 / 8, 9)
    expect(a.quiescent).toBeCloseTo(3 / 8, 9)
    expect(a.z).toEqual({ left: 0.75, right: 0.625 }) // DDLab: zl=0.75 zr=0.625
    const b = runMetrics(eca(30), row)
    expect(b.lambda).toBeCloseTo(0.5, 9)
    expect(b.z).toEqual({ left: 0.5, right: 1 })
    expect(b.entropyMax).toBe(1)
    expect(b.block).toEqual({ L: expect.any(Number), value: expect.any(Number) })
    expect(b.block!.L).toBe(3) // 10·2^3 ≤ 101 < 10·2^4
    expect('status' in b.damage && b.damage.status).toBe('spreading')
    expect('status' in b.damage && b.damage.steps).toBe(51)
  })

  it('related rules of 110 and 30', () => {
    const r = runRelated(eca(110))
    if ('tooLarge' in r) throw new Error(r.tooLarge)
    expect(r.entries.map((e) => e.label)).toEqual(['rule 124', 'rule 137', 'rule 193', 'rule 110'])
    expect(r.entries[3].same).toBe(true)
    const r30 = runRelated(eca(30))
    if ('tooLarge' in r30) throw new Error(r30.tooLarge)
    expect(r30.entries.slice(0, 3).map((e) => e.label)).toEqual(['rule 86', 'rule 135', 'rule 149'])
  })

  it('related rules skip the canonical form when it would cost too much', () => {
    const r = runRelated({ k: 8, n: 3, table: new Array(512).fill(0) })
    if ('tooLarge' in r) throw new Error(r.tooLarge)
    expect(r.entries).toHaveLength(3)
    expect(r.canonicalNote).toMatch(/not computed/)
  })

  it('surjectivity and the cost guard', () => {
    expect(runSurjectivity(eca(30))).toEqual({ surjective: true, injective: false })
    expect(runSurjectivity(eca(110))).toEqual({ surjective: false, injective: false })
    expect(runSurjectivity(eca(204))).toEqual({ surjective: true, injective: true })
    expect(runSurjectivity({ k: 36, n: 3, table: new Array(36 ** 3).fill(0) })).toEqual({ tooLarge: expect.stringMatching(/pair graph/) })
  })

  it('gardens: orphan of 110 exists, a known surjective rule skips the orphan search', () => {
    const r = runGardens(eca(110), false)
    if ('tooLarge' in r) throw new Error(r.tooLarge)
    expect(r.orphan!.word).toMatch(/^[01]+$/)
    expect(r.garden.word).toMatch(/^[01]+$/)
    const s = runGardens(eca(204), true)
    if ('tooLarge' in s) throw new Error(s.tooLarge)
    expect(s.orphan).toBeNull()
    expect(s.garden.word).toBeNull()
    expect(s.garden.searchedTo).toBeGreaterThan(5)
  }, 20000)

  it('preimages: the previous row is among them, and the guard answers in words', () => {
    const L = 21
    const x = Uint8Array.from({ length: L }, (_, i) => (i * 5 % 3 === 1 ? 1 : 0))
    const rule = eca(110)
    const y = Uint8Array.from(x, (_, j) => rule.table[4 * x[(j + L - 1) % L] + 2 * x[j] + x[(j + 1) % L]])
    const count = runPreimageCount(rule, y)
    if ('tooLarge' in count) throw new Error(count.tooLarge)
    const list = runPreimageList(rule, y, 1 << 20)
    if ('tooLarge' in list) throw new Error(list.tooLarge)
    expect(list.rows).toHaveLength(count.count)
    expect(list.rows.some((r) => r.every((v, i) => v === x[i]))).toBe(true)
    const big = { k: 36, n: 5, table: [] as number[] }
    expect(runPreimageCount(big, y)).toEqual({ tooLarge: expect.stringMatching(/limit/) })
    expect(runPreimageList(big, y, 8)).toEqual({ tooLarge: expect.stringMatching(/limit/) })
  })

  it('basins: table and graph agree; the graph is dropped above its limit, the table above its own', () => {
    const r = runBasins(eca(110), 8, 16)
    if ('tooLarge' in r) throw new Error(r.tooLarge)
    expect(r.states).toBe(256)
    expect(r.rows.reduce((s, b) => s + b.size, 0)).toBe(256)
    expect(r.layouts!.map((l) => l.nodes.length)).toEqual(r.rows.map((b) => b.size))
    const next = stepIndex(eca(110), 8, r.rows[0].cycleHead)
    expect(r.layouts![0].cycle[1 % r.layouts![0].cycle.length]).toBe(next)
    expect(Array.from(ringStateToRow(r.rows[0].cycleHead, 2, 8))).toHaveLength(8)
    const wide = runBasins(eca(110), 14, 16)
    if ('tooLarge' in wide) throw new Error(wide.tooLarge)
    expect(wide.states).toBeGreaterThan(LIMITS.basinGraph)
    expect(wide.layouts).toBeNull()
    expect(runBasins(eca(110), 23, 16)).toEqual({ tooLarge: expect.stringMatching(/4 million/) })
  })

  it('startTask runs the same code without a Worker and can be cancelled', async () => {
    const done = await startTask({ kind: 'surjectivity', rule: eca(30) }).promise
    expect(done).toEqual(runTask({ kind: 'surjectivity', rule: eca(30) }))
    const handle = startTask({ kind: 'surjectivity', rule: eca(30) })
    handle.cancel()
    await expect(handle.promise).rejects.toThrow(/Cancelled/)
  })
})

describe('formula task', () => {
  it('returns the plain table and keeps the parse error message', async () => {
    expect(runTask({ kind: 'formula', source: 'l ^ (c | r)', k: 2, n: 3 })).toEqual(eca(30))
    expect(() => runTask({ kind: 'formula', source: 'l ^^ (c', k: 2, n: 3 })).toThrow(/Unexpected character .*at position 3/)
    await expect(startTask({ kind: 'formula', source: 'x + 1', k: 2, n: 3 }).promise).rejects.toThrow(/x/)
  })
})
