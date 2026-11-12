import { describe, expect, it } from 'vitest'
import {
  ENSEMBLE_MAX_RUNS, LIMITS, chartGeometry, damageSpreading, ensembleCost, ensembleSeed, ensembleToCSV, mulberry32, randomRow,
  rowDamage, rowEntropy, runEnsemble, runTask, seedFromString, stepRing, stepRow, toTable,
  type EnsembleParams, type Rule, type RuleTable,
} from '../../src/utils/ca03'
import { startTask } from '../../src/utils/ca03/taskRunner'

const eca = (c: number): RuleTable => ({ k: 2, n: 3, table: Array.from({ length: 8 }, (_, p) => (c >> p) & 1) })
const full = (rule: RuleTable): Rule => ({ ...rule, D: 1, mode: 'local' })
const params = (over: Partial<EnsembleParams> = {}): EnsembleParams =>
  ({ runs: 16, width: 41, steps: 12, seed: 7, init: 'uniform', density: 0.5, ...over })

function randomRule(k: number, n: number, seed: number): RuleTable {
  const rnd = mulberry32(seed)
  return { k, n, table: Array.from({ length: k ** n }, () => Math.floor(rnd() * k)) }
}

const popcount = (t: number) => t.toString(2).replace(/0/g, '').length

describe('ensemble: the fast step', () => {
  it('gives the same row as stepRow, also on rings narrower than the neighbourhood', () => {
    for (const k of [2, 3, 4]) {
      for (const n of [3, 5, 7]) {
        const rule = randomRule(k, n, k * 100 + n)
        for (const width of [1, 2, 3, 4, 7, 20]) {
          const row = randomRow({ length: width, k, seed: width })
          const out = new Uint8Array(width)
          stepRing(rule, row, out)
          expect(Array.from(out)).toEqual(Array.from(stepRow(full(rule), [row])))
        }
      }
    }
  })
})

describe('ensemble: damage of a pair', () => {
  it('counts the differing cells and the stretch they take', () => {
    const a = Uint8Array.from([0, 0, 0, 0, 0, 0])
    expect(rowDamage(a, a)).toEqual({ count: 0, span: 0 })
    expect(rowDamage(a, Uint8Array.from([0, 1, 0, 0, 0, 0]))).toEqual({ count: 1, span: 1 })
    expect(rowDamage(a, Uint8Array.from([0, 1, 0, 0, 1, 0]))).toEqual({ count: 2, span: 4 })
    expect(rowDamage(a, Uint8Array.from([1, 1, 1, 1, 1, 1]))).toEqual({ count: 6, span: 6 })
  })
})

describe('ensemble: rules with a known answer', () => {
  it('rule 0: only zeros after the first step, the damage dies at once', () => {
    const r = runEnsemble(eca(0), params())
    for (let t = 1; t <= 12; t++) {
      expect(r.fractions[0].mean[t]).toBe(1)
      expect(r.fractions[0].sd[t]).toBe(0)
      expect(r.fractions[1].mean[t]).toBe(0)
      expect(r.entropy.mean[t]).toBe(0)
      expect(r.hamming.mean[t]).toBe(0)
      expect(r.span.mean[t]).toBe(0)
    }
    expect(r.hamming.mean[0]).toBe(1)
    expect(r.log2Slope).toBeNaN()
  })

  it('rule 255: only ones after the first step', () => {
    const r = runEnsemble(eca(255), params())
    expect(r.fractions[1].mean.slice(1).every((v) => v === 1)).toBe(true)
    expect(r.entropy.mean[12]).toBe(0)
  })

  it('rule 204 (identity): nothing changes, the damage stays one cell', () => {
    const r = runEnsemble(eca(204), params())
    for (const series of [...r.fractions, r.entropy]) {
      for (let t = 1; t <= 12; t++) {
        expect(series.mean[t]).toBe(series.mean[0])
        expect(series.sd[t]).toBe(series.sd[0])
      }
    }
    expect(r.fractions[1].sd[0]).toBeGreaterThan(0)
    expect(r.hamming.mean).toEqual(new Array(13).fill(1))
    expect(r.hamming.sd).toEqual(new Array(13).fill(0))
    expect(r.span.mean).toEqual(new Array(13).fill(1))
    expect(r.log2Slope).toBe(0)
    expect(r.frontSpeed).toBe(0)
  })

  it('rule 170 (shift): the shares stay, the damage moves but does not grow', () => {
    const r = runEnsemble(eca(170), params())
    for (let t = 1; t <= 12; t++) expect(r.fractions[1].mean[t]).toBeCloseTo(r.fractions[1].mean[0], 12)
    expect(r.hamming.mean).toEqual(new Array(13).fill(1))
    expect(r.frontSpeed).toBe(0)
  })

  it('rule 90: the damage is a Sierpinski triangle, 2 cells wider every step', () => {
    const r = runEnsemble(eca(90), params({ width: 101, steps: 40, runs: 8 }))
    expect(r.fitTo).toBe(40)
    for (let t = 0; t <= 40; t++) {
      expect(r.span.mean[t]).toBe(2 * t + 1)
      expect(r.span.sd[t]).toBe(0)
      expect(r.hamming.mean[t]).toBe(2 ** popcount(t))
      expect(r.hamming.sd[t]).toBe(0)
    }
    expect(r.frontSpeed).toBeCloseTo(2, 10)
    expect(r.log2Slope).toBeGreaterThan(0)
  })

  it('rule 90: the fit stops where the damage reaches the ends of the row', () => {
    const r = runEnsemble(eca(90), params({ width: 41, steps: 60, runs: 4 }))
    expect(r.fitTo).toBe(20)
    expect(r.span.mean[20]).toBe(41)
    expect(r.frontSpeed).toBeCloseTo(2, 10)
  })

  it('rule 150: additive too, the front also runs at 2 cells a step', () => {
    const r = runEnsemble(eca(150), params({ width: 101, steps: 40, runs: 4 }))
    expect(r.frontSpeed).toBeCloseTo(2, 10)
  })

  it('a 5-cell additive rule spreads 4 cells a step', () => {
    // output = leftmost xor rightmost cell of the five
    const table = Array.from({ length: 32 }, (_, p) => ((p >> 4) ^ p) & 1)
    const r = runEnsemble({ k: 2, n: 5, table }, params({ width: 201, steps: 30, runs: 4 }))
    expect(r.fitTo).toBe(30)
    expect(r.frontSpeed).toBeCloseTo(4, 10)
  })

  it('rule 30: the front speed is close to the known 1.24', () => {
    const r = runEnsemble(eca(30), params({ width: 401, steps: 200, runs: 32 }))
    expect(r.frontSpeed).toBeGreaterThan(1.2)
    expect(r.frontSpeed).toBeLessThan(1.3)
  })

  it('a totalistic rule goes through its table', () => {
    const rule = toTable({ stateCount: 3, neighborhood: 3, depth: 1, mode: 'totalistic', code: 0, localRule: '' })
    const r = runEnsemble(rule, params())
    expect(r.fractions).toHaveLength(3)
    expect(r.fractions[0].mean[1]).toBe(1)
  })
})

describe('ensemble: against an independent calculation', () => {
  it('one run is randomRow, stepRow, rowEntropy and damageSpreading', () => {
    for (const init of ['uniform', 'density'] as const) {
      const rule = randomRule(3, 3, 5)
      const p = params({ runs: 1, width: 30, steps: 10, seed: 'word', init, density: 0.3 })
      const r = runEnsemble(rule, p)
      expect(r.seed).toBe(seedFromString('word'))
      let row = randomRow({ length: 30, k: 3, seed: 'word', mode: init, density: 0.3 })
      const damage = damageSpreading(full(rule), row, 10, (rows) => stepRow(full(rule), rows))
      expect(r.hamming.mean).toEqual(damage.dist)
      for (let t = 0; t <= 10; t++) {
        for (let s = 0; s < 3; s++) {
          expect(r.fractions[s].mean[t]).toBeCloseTo(row.filter((v) => v === s).length / 30, 12)
          expect(r.fractions[s].sd[t]).toBe(0)
        }
        expect(r.entropy.mean[t]).toBeCloseTo(rowEntropy(row, 3), 12)
        row = stepRow(full(rule), [row])
      }
    }
  })

  it('mean and sample standard deviation over the runs, computed the slow way', () => {
    const rule = randomRule(3, 5, 11)
    const p = params({ runs: 9, width: 23, steps: 6, seed: 2026, init: 'density', density: 0.4 })
    const r = runEnsemble(rule, p)
    const rnd = mulberry32(2026)
    const share: number[][] = [] // share[t][run] of state 1
    const entropy: number[][] = []
    const dist: number[][] = []
    for (let t = 0; t <= 6; t++) { share.push([]); entropy.push([]); dist.push([]) }
    for (let run = 0; run < 9; run++) {
      let row: Uint8Array = new Uint8Array(23)
      for (let i = 0; i < 23; i++) if (rnd() < 0.4) row[i] = 1 + Math.floor(rnd() * 2)
      const damage = damageSpreading(full(rule), row, 6, (rows) => stepRow(full(rule), rows))
      for (let t = 0; t <= 6; t++) {
        share[t].push(row.filter((v) => v === 1).length / 23)
        entropy[t].push(rowEntropy(row, 3))
        dist[t].push(damage.dist[t])
        row = stepRow(full(rule), [row])
      }
    }
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
    const sd = (xs: number[]) => Math.sqrt(xs.reduce((a, b) => a + (b - mean(xs)) ** 2, 0) / (xs.length - 1))
    for (let t = 0; t <= 6; t++) {
      expect(r.fractions[1].mean[t]).toBeCloseTo(mean(share[t]), 10)
      expect(r.fractions[1].sd[t]).toBeCloseTo(sd(share[t]), 10)
      expect(r.entropy.mean[t]).toBeCloseTo(mean(entropy[t]), 10)
      expect(r.entropy.sd[t]).toBeCloseTo(sd(entropy[t]), 10)
      expect(r.hamming.mean[t]).toBeCloseTo(mean(dist[t]), 10)
      expect(r.hamming.sd[t]).toBeCloseTo(sd(dist[t]), 10)
    }
  })

  it('the shares of the states add up to 1 at every step', () => {
    const r = runEnsemble(randomRule(4, 3, 3), params())
    for (let t = 0; t <= 12; t++) {
      expect(r.fractions.reduce((sum, s) => sum + s.mean[t], 0)).toBeCloseTo(1, 12)
    }
  })
})

describe('ensemble: starting rows and seeds', () => {
  it('uniform gives 1/k of each state, density gives its share of non-zero cells', () => {
    // 40000 cells: the share of a state is within 0.01 of its expectation (over 4 standard deviations)
    const near = (value: number, target: number) => expect(Math.abs(value - target)).toBeLessThan(0.01)
    const uniform = runEnsemble(randomRule(4, 3, 1), params({ runs: 200, width: 200, steps: 0 }))
    for (const s of uniform.fractions) near(s.mean[0], 0.25)
    const dense = runEnsemble(randomRule(3, 3, 1), params({ runs: 200, width: 200, steps: 0, init: 'density', density: 0.2 }))
    near(dense.fractions[0].mean[0], 0.8)
    near(dense.fractions[1].mean[0], 0.1)
    near(dense.fractions[2].mean[0], 0.1)
    // sd of a share over runs of independent cells: sqrt(p(1-p)/width)
    expect(dense.fractions[0].sd[0]).toBeCloseTo(Math.sqrt(0.2 * 0.8 / 200), 2)
  })

  it('density 0 and 1 are exact', () => {
    const empty = runEnsemble(eca(204), params({ init: 'density', density: 0 }))
    expect(empty.fractions[0].mean[0]).toBe(1)
    const fullRow = runEnsemble(eca(204), params({ init: 'density', density: 1 }))
    expect(fullRow.fractions[1].mean[0]).toBe(1)
  })

  it('the same seed repeats the result, another seed does not', () => {
    const a = runEnsemble(eca(30), params())
    expect(runEnsemble(eca(30), params())).toEqual(a)
    expect(runEnsemble(eca(30), params({ seed: 8 })).fractions[1].mean).not.toEqual(a.fractions[1].mean)
  })

  it('seeds: numbers are taken as 32 bits, words are hashed', () => {
    expect(ensembleSeed(7)).toBe(7)
    expect(ensembleSeed(-1)).toBe(4294967295)
    expect(ensembleSeed(7.9)).toBe(7)
    expect(ensembleSeed('abc')).toBe(seedFromString('abc'))
    expect(() => ensembleSeed(NaN)).toThrow(/seed/)
  })

  it('one run has no spread', () => {
    const r = runEnsemble(eca(30), params({ runs: 1 }))
    expect(r.fractions[1].sd.every((v) => v === 0)).toBe(true)
    expect(r.entropy.sd.every((v) => v === 0)).toBe(true)
  })

  it('refuses parameters out of range', () => {
    expect(() => runEnsemble(eca(30), params({ runs: 0 }))).toThrow(/runs/)
    expect(() => runEnsemble(eca(30), params({ runs: ENSEMBLE_MAX_RUNS + 1 }))).toThrow(/runs/)
    expect(() => runEnsemble(eca(30), params({ runs: 1.5 }))).toThrow(/runs/)
    expect(() => runEnsemble(eca(30), params({ width: 0 }))).toThrow(/width/)
    expect(() => runEnsemble(eca(30), params({ steps: -1 }))).toThrow(/steps/)
    expect(() => runEnsemble(eca(30), params({ density: 1.1 }))).toThrow(/density/)
    expect(() => runEnsemble(eca(30), params({ density: NaN }))).toThrow(/density/)
    expect(() => runEnsemble(eca(30), params({ init: 'single' as 'uniform' }))).toThrow(/init/)
  })

  it('works on the smallest sizes', () => {
    const r = runEnsemble(eca(30), params({ runs: 1, width: 1, steps: 0 }))
    expect(r.hamming.mean).toEqual([1])
    expect(r.frontSpeed).toBeNaN()
    expect(runEnsemble(eca(90), params({ width: 2, steps: 3 })).span.mean).toHaveLength(4)
  })
})

describe('ensemble: CSV', () => {
  it('has a line per step with mean and sd of every curve', () => {
    const r = runEnsemble(eca(204), params({ steps: 2, init: 'density', density: 1 }))
    const lines = ensembleToCSV(r).split('\n')
    expect(lines[0]).toBe('t,state0_mean,state0_sd,state1_mean,state1_sd,entropy_mean,entropy_sd,hamming_mean,hamming_sd,span_mean,span_sd')
    // all ones; the changed cell of the copy is the only difference
    expect(lines.slice(1)).toEqual(['0,0,0,1,0,0,0,1,0,1,0', '1,0,0,1,0,0,0,1,0,1,0', '2,0,0,1,0,0,0,1,0,1,0'])
  })

  it('has two columns per state', () => {
    const r = runEnsemble(randomRule(4, 3, 9), params({ steps: 1 }))
    expect(ensembleToCSV(r).split('\n')[0].split(',')).toHaveLength(1 + 2 * 4 + 6)
  })
})

describe('ensemble: chart geometry', () => {
  const series = { mean: [0, 0.5, 1], sd: [0, 0.25, 0] }

  it('puts t across the plot and the value up from the bottom', () => {
    const g = chartGeometry([series], { width: 200, height: 100, yMax: 1 })
    expect(g.curves[0].line).toBe(`${g.left},${g.bottom} ${(g.left + g.right) / 2},${(g.top + g.bottom) / 2} ${g.right},${g.top}`)
    const band = g.curves[0].band.split(' ')
    expect(band).toHaveLength(6)
    expect(band[0]).toBe(band[5])
    expect(band[1]).toBe(`${(g.left + g.right) / 2},${g.bottom - 0.75 * (g.bottom - g.top)}`)
    expect(band[4]).toBe(`${(g.left + g.right) / 2},${g.bottom - 0.25 * (g.bottom - g.top)}`)
  })

  it('takes the highest mean + sd as the top when none is given, and 1 for flat zero', () => {
    expect(chartGeometry([series]).yMax).toBe(1)
    expect(chartGeometry([{ mean: [2, 4], sd: [0, 3] }]).yMax).toBe(7)
    expect(chartGeometry([{ mean: [0, 0], sd: [0, 0] }]).yMax).toBe(1)
  })

  it('keeps the band inside the plot', () => {
    const g = chartGeometry([{ mean: [0.1, 0.9], sd: [0.5, 0.5] }], { yMax: 1 })
    for (const point of g.curves[0].band.split(' ')) {
      const y = Number(point.split(',')[1])
      expect(y).toBeGreaterThanOrEqual(g.top)
      expect(y).toBeLessThanOrEqual(g.bottom)
    }
  })

  it('thins long runs but keeps the first and the last step', () => {
    const long = { mean: Array.from({ length: 2001 }, (_, t) => t), sd: new Array(2001).fill(0) }
    const g = chartGeometry([long], { maxPoints: 100 })
    const points = g.curves[0].line.split(' ')
    expect(points.length).toBeLessThanOrEqual(102)
    expect(points[0]).toBe(`${g.left},${g.bottom}`)
    expect(points[points.length - 1]).toBe(`${g.right},${g.top}`)
  })

  it('draws a single point and nothing at all without failing', () => {
    expect(chartGeometry([{ mean: [1], sd: [0] }]).curves[0].line.split(' ')).toHaveLength(1)
    expect(chartGeometry([]).curves).toEqual([])
  })
})

describe('ensemble: as a task', () => {
  it('runs through runTask and refuses work over the limit', () => {
    const done = runTask({ kind: 'ensemble', rule: eca(90), params: params() })
    expect('span' in done && done.span.mean[3]).toBe(7)
    const big = params({ runs: 1024, width: 4096, steps: 2000 })
    expect(ensembleCost(3, big)).toBeGreaterThan(LIMITS.ensemble)
    expect(runTask({ kind: 'ensemble', rule: eca(90), params: big })).toEqual({ tooLarge: expect.stringMatching(/1024 runs of 2000 steps on 4096 cells/) })
  })

  it('the default size of the app fits the limit', () => {
    expect(ensembleCost(7, { runs: 64, width: 401, steps: 220 })).toBeLessThan(LIMITS.ensemble)
  })

  it('goes through startTask, and a bad parameter comes back as an error', async () => {
    const result = await startTask<'ensemble'>({ kind: 'ensemble', rule: eca(204), params: params() }).promise
    expect('hamming' in result && result.hamming.mean[12]).toBe(1)
    await expect(startTask<'ensemble'>({ kind: 'ensemble', rule: eca(204), params: params({ runs: 0 }) }).promise).rejects.toThrow(/runs/)
  })
})
