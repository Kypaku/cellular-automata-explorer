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
import { ANALYSIS_TAGS } from '../../constants/ca'
import type { AnalysisInitMode, ClassifyOptions, ClassifyResult, ClassifyStats, RuleParts } from '../../types/ca'
import { createEvolver } from './evolve'

// Fraction-of-cells-changed threshold above which behaviour is deemed chaotic.
const CHAOS_FLUX = 0.12
// Fill fraction below which persistent activity is deemed localized/complex.
const SPARSE_FILL = 0.14
// Fallback-statistics window = height / WINDOW_FRACTION (min 8 rows).
const WINDOW_FRACTION = 3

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

  for (let y = 0; y < height; y++) {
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
  const windowFraction = Number(options.windowFraction) > 0 ? Number(options.windowFraction) : WINDOW_FRACTION
  const chaosFlux = Number.isFinite(options.chaosFlux) ? (options.chaosFlux as number) : CHAOS_FLUX
  const sparseFill = Number.isFinite(options.sparseFill) ? (options.sparseFill as number) : SPARSE_FILL
  const windowSize = Math.min(height, Math.max(8, Math.floor(height / windowFraction)))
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
  if (densityRange === 0) {
    tag = ANALYSIS_TAGS.STABLE
  } else if (avgFlux >= chaosFlux) {
    tag = ANALYSIS_TAGS.CHAOTIC
  } else if (fill <= sparseFill && avgFlux > 0) {
    tag = ANALYSIS_TAGS.COMPLEX
  } else {
    tag = ANALYSIS_TAGS.UNDEFINED
  }

  return makeResult(tag, {
    reason: 'window',
    generation: height,
    period: 0,
    density: Math.round(meanDensity),
    flux: avgFlux,
    fill,
  })
}
