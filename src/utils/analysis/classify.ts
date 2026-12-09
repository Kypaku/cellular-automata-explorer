// Pure, framework-agnostic classifier for one-dimensional cellular-automaton
// rules. Given a rule (totalistic code, explicit local rule or descendants
// emission rule) it evolves a
// W-wide row for up to H generations and assigns the rule one of the classes
// defined in constants/ca.ts (ANALYSIS_TAGS).
//
// The classification loosely follows Wolfram's four classes:
//   Dead     -> class 1 (homogeneous / extinction)
//   Fixed    -> class 2 (frozen still life: two equal rows in a row)
//   Periodic -> class 2 (repeating cycle of rows)
//   Stable   -> class 2 (constant live-cell count, pattern keeps drifting)
//   Chaotic  -> class 3 (sustained high-flux, space-filling activity)
//   Complex  -> class 4 (sparse localized persistent structures)
//   Undefined-> nothing conclusive within H generations
//
// A high row-to-row flux alone does not mean chaos: a background that flickers
// (period 2, e.g. 3-colour code 914) or moves sideways changes most cells every
// step. Before calling a rule Chaotic the window is compared with its best periodic,
// possibly shifting background (see backgroundResidual). Cells that differ from it
// are defects. Chaos fills space with defects; a class-4 rule (110, 54) has them
// only in and around its particles (see defectCoverage).
import { ANALYSIS_TAGS } from '../../constants/ca'
import type { AnalysisInitMode, ClassifyOptions, ClassifyResult, ClassifyStats, RuleParts } from '../../types/ca'
import { getConfig } from '../caMath'
import { createEvolver } from './evolve'

// Fraction-of-cells-changed threshold above which behaviour is deemed chaotic.
const CHAOS_FLUX = 0.12
// Fill fraction below which persistent activity is deemed localized/complex.
const SPARSE_FILL = 0.14
// Fallback-statistics window = height / WINDOW_FRACTION (min 8 rows).
const WINDOW_FRACTION = 3
// Longest background period (in rows) tried by backgroundResidual. Rule 54's
// background has period 4, rule 110's period 7.
const MAX_BACKGROUND_PERIOD = 8
// defectCoverage counts a cell as covered when a defect lies within this many cells.
const DEFECT_REACH = 4
// Coverage from which the defects fill space (chaos) rather than form localized
// structures. On elementary rules with random starts, Wolfram class 3 rules give
// 0.94–1.00 and class 4 rules 0.26–0.75.
const CHAOS_COVERAGE = 0.85

/**
 * Share of cells in rows `start..rows.length-1` that differ from the best periodic,
 * possibly shifting background: for every period p ≤ maxPeriod and shift s within the
 * light cone (|s| ≤ p·radius) it counts cells with row[y][x] ≠ row[y−p][x−s] (ring),
 * and keeps the smallest share. 0 means the window is exactly periodic up to a shift.
 */
export function backgroundResidual(
  rows: Uint8Array[],
  start: number,
  width: number,
  maxPeriod: number,
  radius: number
): { residual: number; period: number; shift: number } {
  let best = { residual: 1, period: 1, shift: 0 }
  const count = rows.length - start
  if (count <= 0) return best
  for (let p = 1; p <= maxPeriod && p <= start; p++) {
    const reach = Math.min(Math.floor(width / 2), p * radius)
    for (let s = -reach; s <= reach; s++) {
      let diff = 0
      const limit = best.residual * count * width
      for (let y = start; y < rows.length && diff < limit; y++) {
        const a = rows[y]
        const b = rows[y - p]
        for (let x = 0; x < width; x++) {
          let xs = x - s
          if (xs < 0) xs += width
          else if (xs >= width) xs -= width
          if (a[x] !== b[xs]) diff++
        }
      }
      const residual = diff / (count * width)
      if (residual < best.residual) best = { residual, period: p, shift: s }
    }
  }
  return best
}

/**
 * Smallest period p ≤ maxPeriod (and its shift |s| ≤ p·radius) with which rows
 * `start..rows.length-1` repeat exactly: row[y][x] = row[y−p][x−s] (ring). Finds
 * cycles too long for the exact-repeat check within H rows, e.g. domains with
 * periods 2 and 16 behind fixed walls. Null when there is none.
 */
export function shiftedPeriod(
  rows: Uint8Array[],
  start: number,
  width: number,
  maxPeriod: number,
  radius: number
): { period: number; shift: number } | null {
  for (let p = 1; p <= maxPeriod && p <= start; p++) {
    const reach = Math.min(Math.floor(width / 2), p * radius)
    for (let s = -reach; s <= reach; s++) {
      let equal = true
      for (let y = start; y < rows.length && equal; y++) {
        const a = rows[y]
        const b = rows[y - p]
        for (let x = 0; x < width; x++) {
          let xs = x - s
          if (xs < 0) xs += width
          else if (xs >= width) xs -= width
          if (a[x] !== b[xs]) {
            equal = false
            break
          }
        }
      }
      if (equal) return { period: p, shift: s }
    }
  }
  return null
}

/**
 * Share of cells in rows `start..rows.length-1` that lie within `reach` cells (same
 * row, ring) of a defect: a cell that differs from the background row[y−period]
 * shifted by `shift`. Near 1 when defects are everywhere (chaos), well below 1 when
 * they are localized structures on the background.
 */
export function defectCoverage(
  rows: Uint8Array[],
  start: number,
  width: number,
  period: number,
  shift: number,
  reach: number
): number {
  const count = rows.length - start
  if (count <= 0 || period > start) return 0
  const defect = new Uint8Array(width)
  let covered = 0
  for (let y = start; y < rows.length; y++) {
    const a = rows[y]
    const b = rows[y - period]
    let any = false
    for (let x = 0; x < width; x++) {
      let xs = x - shift
      if (xs < 0) xs += width
      else if (xs >= width) xs -= width
      defect[x] = a[x] !== b[xs] ? 1 : 0
      if (defect[x]) any = true
    }
    if (!any) continue
    // Distance to the nearest defect on the ring, in two passes.
    let last = -Infinity
    const near = new Uint8Array(width)
    for (let x = -width; x < width; x++) {
      const i = x < 0 ? x + width : x
      if (defect[i]) last = x
      if (x >= 0 && x - last <= reach) near[i] = 1
    }
    last = Infinity
    for (let x = 2 * width - 1; x >= 0; x--) {
      const i = x >= width ? x - width : x
      if (defect[i]) last = x
      if (x < width && last - x <= reach) near[i] = 1
    }
    for (let x = 0; x < width; x++) covered += near[x]
  }
  return covered / (count * width)
}

function makeResult(tag: string, stats: ClassifyStats): ClassifyResult {
  return { tag, stats }
}

/**
 * Classifies a single rule.
 */
export function classifyRule(parts: RuleParts, options: ClassifyOptions): ClassifyResult {
  const width = Math.max(8, Math.floor(options.width))
  const height = Math.max(8, Math.floor(options.height))
  const init: AnalysisInitMode = options.init === 'single' ? 'single' : 'random'
  // The evolver owns the rule table and the rolling `depth`-row window for every
  // rule mode (totalistic, local and descendants), so the classifier sees the
  // exact same space-time diagram as evolveRows and the interactive renderer.
  const evolver = createEvolver(parts, { width, init })
  let row = evolver.current
  let prevRow: Uint8Array | null = null
  const seen = new Map<string, { y: number; draws: number }>()
  // The next row depends on the last `depth` rows, so a cycle is a repeat of
  // that whole window, not just of the newest row.
  const depth = evolver.depth
  const rowKeys: string[] = []
  // Consecutive empty / uniform rows ending at the current one. With depth > 1
  // an empty or uniform row is final only when the whole window is (an older
  // row can still bring the field back), so Dead needs `depth` such rows.
  let emptyRun = 0
  let uniformRun = 0
  const densities = new Array<number>(height)
  const fluxes = new Array<number>(height)
  // Rows kept for the background tests: the statistics window plus the longest
  // period tried (shiftedPeriod tries periods up to the window size).
  const windowFraction = Number(options.windowFraction) > 0 ? Number(options.windowFraction) : WINDOW_FRACTION
  const windowSize = Math.min(height, Math.max(8, Math.floor(height / windowFraction)))
  const keepFrom = Math.max(0, height - 2 * windowSize)
  const kept: Uint8Array[] = []

  for (let y = 0; y < height; y++) {
    if (y >= keepFrom) kept.push(row)
    let live = 0
    const first = row[0]
    let uniform = true
    for (let x = 0; x < width; x++) {
      if (row[x] !== 0) live++
      if (row[x] !== first) uniform = false
    }
    densities[y] = live

    if (prevRow) {
      let diff = 0
      for (let x = 0; x < width; x++) {
        if (row[x] !== prevRow[x]) diff++
      }
      fluxes[y] = diff / width
    } else {
      fluxes[y] = 1
    }

    emptyRun = live === 0 ? emptyRun + 1 : 0
    uniformRun = uniform ? uniformRun + 1 : 0
    // `generation` is the first row of the run: when the field became dead.
    if (emptyRun >= depth) {
      return makeResult(ANALYSIS_TAGS.DEAD, { reason: 'extinct', generation: y - depth + 1, period: 0, density: 0, flux: 0 })
    }
    if (uniformRun >= depth) {
      return makeResult(ANALYSIS_TAGS.DEAD, { reason: 'uniform', generation: y - depth + 1, period: 0, density: live, flux: 0 })
    }

    rowKeys.push(String.fromCharCode.apply(null, Array.from(row)))
    if (rowKeys.length > depth) rowKeys.shift()
    // The first depth-1 windows include hidden pre-history rows: skip them.
    // With random collisions the hidden PRNG state also drives the step, so a
    // repeated window is a cycle only if no random number was drawn since its
    // first occurrence (then the collisions in it are all deterministic).
    const key = rowKeys.length === depth ? (depth === 1 ? rowKeys[0] : rowKeys.join('|')) : ''
    if (key !== '') {
      const first = seen.get(key)
      if (first && (!evolver.stochastic || first.draws === evolver.draws)) {
        const period = y - first.y
        const tag = period === 1 ? ANALYSIS_TAGS.FIXED : ANALYSIS_TAGS.PERIODIC
        return makeResult(tag, { reason: 'cycle', generation: y, period, density: live, flux: fluxes[y] })
      }
      seen.set(key, { y, draws: evolver.draws })
    }

    prevRow = row
    row = evolver.step()
  }

  // No exact repeat within H: fall back to statistics over the last window.
  const chaosFlux = Number.isFinite(options.chaosFlux) ? (options.chaosFlux as number) : CHAOS_FLUX
  const sparseFill = Number.isFinite(options.sparseFill) ? (options.sparseFill as number) : SPARSE_FILL
  const start = height - windowSize
  let minD = Infinity
  let maxD = -Infinity
  let sumD = 0
  let sumFlux = 0
  for (let y = start; y < height; y++) {
    const d = densities[y]
    if (d < minD) minD = d
    if (d > maxD) maxD = d
    sumD += d
    sumFlux += fluxes[y]
  }
  const meanDensity = sumD / windowSize
  const fill = meanDensity / width
  const densityRange = (maxD - minD) / width
  const avgFlux = sumFlux / windowSize

  let tag: string
  let background: { residual: number; period: number; shift: number } | null = null
  let period = 0
  let coverage: number | undefined
  if (densityRange === 0) {
    tag = ANALYSIS_TAGS.STABLE
  } else if (avgFlux >= chaosFlux && kept.length - windowSize < 1) {
    // No row before the window to compare it with (tiny H or windowFraction ≤ 1):
    // the background tests cannot run, the flux alone decides.
    tag = ANALYSIS_TAGS.CHAOTIC
  } else if (avgFlux >= chaosFlux) {
    // Many cells change every step. Chaos only if they also differ from the best
    // periodic (possibly shifting) background; otherwise the change is the background
    // itself flickering or moving, with at most sparse structures on top of it.
    const radius = parts.mode === 'descendants' ? 1 : (getConfig(evolver.states, parts.neighborhood, parts.depth).neighborhood - 1) / 2
    const windowStart = kept.length - windowSize
    const cycle = shiftedPeriod(kept, windowStart, width, windowSize, radius)
    background = cycle ? { residual: 0, ...cycle } : backgroundResidual(kept, windowStart, width, MAX_BACKGROUND_PERIOD, radius)
    if (cycle) {
      // The whole window repeats with a shift: a cycle that the exact-repeat check
      // above could not see within H rows.
      tag = ANALYSIS_TAGS.PERIODIC
      period = cycle.period
    } else {
      coverage = defectCoverage(kept, windowStart, width, background.period, background.shift, DEFECT_REACH)
      // From a single cell even class-3 rules (90, 150) draw a nested triangle on an
      // empty background, which looks localized; the classes are defined for random
      // starts, so there the old verdict stays.
      tag = coverage >= CHAOS_COVERAGE || init === 'single' ? ANALYSIS_TAGS.CHAOTIC : ANALYSIS_TAGS.COMPLEX
    }
  } else if (fill <= sparseFill && avgFlux > 0) {
    tag = ANALYSIS_TAGS.COMPLEX
  } else {
    tag = ANALYSIS_TAGS.UNDEFINED
  }

  const stats: ClassifyStats = {
    reason: background && background.residual === 0 ? 'shifted-cycle' : 'window',
    generation: height,
    period,
    density: Math.round(meanDensity),
    flux: avgFlux,
    fill,
  }
  if (background) {
    stats.residual = background.residual
    stats.backgroundPeriod = background.period
    stats.backgroundShift = background.shift
    if (coverage !== undefined) stats.defectCoverage = coverage
  }
  return makeResult(tag, stats)
}
