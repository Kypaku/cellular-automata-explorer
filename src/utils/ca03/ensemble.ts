// Ensemble statistics of one rule: many random rows instead of one run.
// Each run is a pair: a row and the same row with one cell changed (as in damageSpreading).

import { rowEntropy } from './metrics'
import type { RuleTable } from './rule'
import { batchToCSV, mulberry32, seedFromString } from './seedExport'

export const ENSEMBLE_MAX_RUNS = 1024
export const ENSEMBLE_MAX_WIDTH = 4096
export const ENSEMBLE_MAX_STEPS = 2000
export const ENSEMBLE_DEFAULT_RUNS = 64

export interface EnsembleParams {
  /** Number of random rows. */
  runs: number
  /** Cells on the ring. */
  width: number
  /** Steps after the starting row; the series have steps + 1 points. */
  steps: number
  /** A number, or a word hashed as in seedExport. */
  seed: number | string
  /** uniform: every state equally likely; density: a cell is non-zero with probability `density`. */
  init: 'uniform' | 'density'
  density: number
}

/** A curve over t = 0..steps: the mean over the runs and the sample standard deviation (0 for one run). */
export interface Series {
  mean: number[]
  sd: number[]
}

export interface EnsembleResult {
  k: number
  n: number
  runs: number
  width: number
  steps: number
  /** The seed as the 32-bit number that was used. */
  seed: number
  init: 'uniform' | 'density'
  density: number
  /** fractions[s] — the share of cells in state s. */
  fractions: Series[]
  /** Shannon entropy of the row, bits. */
  entropy: Series
  /** Cells that differ between a row and its copy with one cell changed. */
  hamming: Series
  /** Cells from the leftmost to the rightmost differing one; the ring is cut opposite the changed cell. */
  span: Series
  /** Last step of the fits: later the damage can pass the cut and meet itself around the ring. */
  fitTo: number
  /** Least-squares slope of log2(mean hamming) over t = 0..fitTo, bits per step; NaN if the damage dies at once. */
  log2Slope: number
  /** Least-squares slope of the mean span over t = 0..fitTo, cells per step; at most n - 1. */
  frontSpeed: number
}

function checkInt(name: string, value: number, min: number, max: number): void {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(`${name} must be a whole number from ${min} to ${max}`)
  }
}

export function ensembleSeed(seed: number | string): number {
  if (typeof seed === 'number') {
    if (!Number.isFinite(seed)) throw new RangeError('seed must be a number or a word')
    return Math.trunc(seed) >>> 0
  }
  return seedFromString(seed)
}

/** One step of a local depth-1 rule on a ring, into `out`; the same result as stepRow. */
export function stepRing(rule: RuleTable, row: Uint8Array, out: Uint8Array): void {
  const { k, n, table } = rule
  const N = row.length
  const r = (n - 1) >> 1
  const high = k ** (n - 1)
  let p = 0
  for (let c = 0; c < n; c++) p = p * k + row[(((c - r) % N) + N) % N]
  let next = (r + 1) % N // the cell that enters the window on the right
  for (let i = 0; i < N; i++) {
    out[i] = table[p]
    p = (p % high) * k + row[next]
    if (++next === N) next = 0
  }
}

/** Differing cells, and the stretch from the leftmost to the rightmost of them (the ring is not closed here). */
export function rowDamage(a: Uint8Array, b: Uint8Array): { count: number; span: number } {
  let count = 0
  let first = -1
  let last = -1
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) continue
    count++
    if (first < 0) first = i
    last = i
  }
  return { count, span: count ? last - first + 1 : 0 }
}

function slope(values: number[], to: number): number {
  let T = 0
  while (T <= to && T < values.length && Number.isFinite(values[T])) T++
  if (T < 2) return NaN
  let sx = 0
  let sxx = 0
  let sy = 0
  let sxy = 0
  for (let t = 0; t < T; t++) {
    sx += t
    sxx += t * t
    sy += values[t]
    sxy += t * values[t]
  }
  return (T * sxy - sx * sy) / (T * sxx - sx * sx)
}

class Acc {
  private sum: Float64Array
  private sq: Float64Array
  constructor(length: number) {
    this.sum = new Float64Array(length)
    this.sq = new Float64Array(length)
  }
  add(t: number, value: number): void {
    this.sum[t] += value
    this.sq[t] += value * value
  }
  series(runs: number): Series {
    const mean = Array.from(this.sum, (s) => s / runs)
    const sd = Array.from(this.sq, (q, t) =>
      runs > 1 ? Math.sqrt(Math.max(0, q - (this.sum[t] * this.sum[t]) / runs) / (runs - 1)) : 0)
    return { mean, sd }
  }
}

/** Cell reads of an ensemble, for the limit check before the work starts. */
export function ensembleCost(n: number, params: Pick<EnsembleParams, 'runs' | 'width' | 'steps'>): number {
  return 2 * params.runs * params.steps * params.width * n
}

export function runEnsemble(rule: RuleTable, params: EnsembleParams): EnsembleResult {
  const { k, n } = rule
  const { runs, width: N, steps, init, density } = params
  checkInt('runs', runs, 1, ENSEMBLE_MAX_RUNS)
  checkInt('width', N, 1, ENSEMBLE_MAX_WIDTH)
  checkInt('steps', steps, 0, ENSEMBLE_MAX_STEPS)
  if (init !== 'uniform' && init !== 'density') throw new RangeError('init must be uniform or density')
  if (!(density >= 0 && density <= 1)) throw new RangeError('density must be from 0 to 1')
  const seed = ensembleSeed(params.seed)
  const rnd = mulberry32(seed) // one stream for all runs: run i continues where run i - 1 stopped

  const points = steps + 1
  const fractionAcc = Array.from({ length: k }, () => new Acc(points))
  const entropyAcc = new Acc(points)
  const hammingAcc = new Acc(points)
  const spanAcc = new Acc(points)
  const counts = new Int32Array(k)
  let a = new Uint8Array(N)
  let b = new Uint8Array(N)
  let a2 = new Uint8Array(N)
  let b2 = new Uint8Array(N)
  const site = N >> 1

  for (let run = 0; run < runs; run++) {
    // The same draws as randomRow, so the first run is randomRow with this seed.
    if (init === 'density') {
      for (let i = 0; i < N; i++) a[i] = rnd() < density ? 1 + Math.floor(rnd() * (k - 1)) : 0
    } else {
      for (let i = 0; i < N; i++) a[i] = Math.floor(rnd() * k)
    }
    b.set(a)
    b[site] = (b[site] + 1) % k
    let alive = true // once the copies agree they agree for good
    for (let t = 0; ; t++) {
      counts.fill(0)
      for (let i = 0; i < N; i++) counts[a[i]]++
      for (let s = 0; s < k; s++) fractionAcc[s].add(t, counts[s] / N)
      entropyAcc.add(t, rowEntropy(a, k))
      if (alive) {
        const damage = rowDamage(a, b)
        hammingAcc.add(t, damage.count)
        spanAcc.add(t, damage.span)
        alive = damage.count > 0
      }
      if (t === steps) break
      stepRing(rule, a, a2)
      ;[a, a2] = [a2, a]
      if (alive) {
        stepRing(rule, b, b2)
        ;[b, b2] = [b2, b]
      }
    }
  }

  const hamming = hammingAcc.series(runs)
  const span = spanAcc.series(runs)
  // The damage moves at most (n - 1) / 2 cells a step each way; the changed cell sits in the middle of the row,
  // so until it can reach an end of the row the stretch is the real width of the damage.
  const reach = Math.min(site, N - 1 - site)
  const fitTo = n > 1 ? Math.min(steps, Math.floor(reach / ((n - 1) >> 1))) : steps
  return {
    k, n, runs, width: N, steps, seed, init, density,
    fractions: fractionAcc.map((acc) => acc.series(runs)),
    entropy: entropyAcc.series(runs),
    hamming,
    span,
    fitTo,
    log2Slope: slope(hamming.mean.map((v) => (v > 0 ? Math.log2(v) : NaN)), fitTo),
    frontSpeed: slope(span.mean, fitTo),
  }
}

/** One line per step: t, then mean and sd of every curve. */
export function ensembleToCSV(result: EnsembleResult): string {
  const items: Array<Record<string, number>> = []
  for (let t = 0; t <= result.steps; t++) {
    const item: Record<string, number> = { t }
    result.fractions.forEach((series, s) => {
      item[`state${s}_mean`] = series.mean[t]
      item[`state${s}_sd`] = series.sd[t]
    })
    item.entropy_mean = result.entropy.mean[t]
    item.entropy_sd = result.entropy.sd[t]
    item.hamming_mean = result.hamming.mean[t]
    item.hamming_sd = result.hamming.sd[t]
    item.span_mean = result.span.mean[t]
    item.span_sd = result.span.sd[t]
    items.push(item)
  }
  return batchToCSV(items)
}

// --- the chart: plain numbers for an SVG, no DOM ---

export interface ChartCurve {
  /** Polyline of the mean. */
  line: string
  /** Closed polygon of mean ± sd, clipped to the plot. */
  band: string
}

export interface ChartGeometry {
  width: number
  height: number
  /** Plot area inside the margins. */
  left: number
  right: number
  top: number
  bottom: number
  yMax: number
  curves: ChartCurve[]
}

/** Lays curves over t out in a width × height box; y runs from 0 to yMax (default: the highest mean + sd). */
export function chartGeometry(
  series: Series[],
  options: { width?: number; height?: number; yMax?: number; maxPoints?: number } = {},
): ChartGeometry {
  const width = options.width ?? 320
  const height = options.height ?? 120
  const left = 34
  const right = width - 6
  const top = 6
  const bottom = height - 16
  const length = series[0]?.mean.length ?? 0
  let yMax = options.yMax ?? 0
  if (options.yMax === undefined) {
    for (const s of series) for (let t = 0; t < s.mean.length; t++) yMax = Math.max(yMax, s.mean[t] + s.sd[t])
  }
  if (!(yMax > 0)) yMax = 1
  // Long runs are thinned: a point per pixel is all the picture can show.
  const stride = Math.max(1, Math.ceil(length / (options.maxPoints ?? 400)))
  const ts: number[] = []
  for (let t = 0; t < length; t += stride) ts.push(t)
  if (length > 0 && ts[ts.length - 1] !== length - 1) ts.push(length - 1)
  const x = (t: number) => (length > 1 ? left + ((right - left) * t) / (length - 1) : (left + right) / 2)
  const y = (v: number) => bottom - (bottom - top) * Math.min(1, Math.max(0, v / yMax))
  const point = (t: number, v: number) => `${+x(t).toFixed(1)},${+y(v).toFixed(1)}`
  const curves = series.map((s) => ({
    line: ts.map((t) => point(t, s.mean[t])).join(' '),
    band: [
      ...ts.map((t) => point(t, s.mean[t] + s.sd[t])),
      ...ts.slice().reverse().map((t) => point(t, s.mean[t] - s.sd[t])),
    ].join(' '),
  }))
  return { width, height, left, right, top, bottom, yMax, curves }
}
