// Pure, framework-agnostic classifier for one-dimensional cellular-automaton
// rules. Given a rule (totalistic code, explicit local rule or descendants
// emission rule) it evolves a
// W-wide row for up to H generations and assigns the rule one of the classes
// defined in constants/ca.ts (ANALYSIS_TAGS).
//
// The classification loosely follows Wolfram's four classes:
//   Dead     -> class 1 (homogeneous / extinction)
//   Fixed    -> class 2 (frozen still life: two equal rows in a row)
//   Periodic -> class 2 (repeating cycle of rows, also one that moves sideways, or columns that each
//               repeat on their own)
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
//
// Swapping the colours of a rule gives the same rule drawn in other colours, so no
// statistic here may treat state 0 as special: a row is described by how many cells of
// each colour it has, and the background is the most common colour, not 0. Such twins
// still start from different random rows, and near a threshold one start is a coin toss
// (3-colour 1599 and its twin 1635), so classifyRule can take a vote over several starts.
//
// Whether anything survives depends on the length of the row: 3-colour 42 dies out in most
// starts on 201 cells and in few on 1601, because gliders are rare. So a rule that the vote
// finds Dead or Fixed is looked at again on a longer row (see recheck). Doing the whole test
// there would be worse: many calm rules then need longer than the run to settle.
import { ANALYSIS_TAGS } from '../../constants/ca'
import type { AnalysisInitMode, ClassifyOptions, ClassifyResult, ClassifyStats, RuleParts } from '../../types/ca'
import { getConfig } from '../caMath'
import { createEvolver } from './evolve'

// Fraction-of-cells-changed threshold above which behaviour is deemed chaotic.
const CHAOS_FLUX = 0.12
// Share of cells off the most common colour below which persistent activity is deemed
// localized/complex.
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
// A vote stops early once this many starts all gave the same class.
const UNANIMOUS_STARTS = 5
// Winner of a tied vote: the first of these. A fixed order, so that colour-swapped twins
// with the same votes get the same class.
const TIE_ORDER = [
  ANALYSIS_TAGS.COMPLEX,
  ANALYSIS_TAGS.CHAOTIC,
  ANALYSIS_TAGS.UNDEFINED,
  ANALYSIS_TAGS.PERIODIC,
  ANALYSIS_TAGS.FIXED,
  ANALYSIS_TAGS.DEAD,
]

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

/**
 * True when in rows `start..rows.length-1` every column repeats with a period of its own
 * (≤ maxPeriod): fixed walls split the row into regions that each settled into a cycle,
 * e.g. elementary rule 73. The whole row repeats only after the least common multiple of
 * those periods, which can be far longer than the run.
 */
export function locallyPeriodic(rows: Uint8Array[], start: number, width: number, maxPeriod: number): boolean {
  if (start < 1 || rows.length <= start) return false
  for (let x = 0; x < width; x++) {
    let found = false
    for (let p = 1; p <= maxPeriod && p <= start && !found; p++) {
      let y = start
      while (y < rows.length && rows[y][x] === rows[y - p][x]) y++
      found = y === rows.length
    }
    if (!found) return false
  }
  return true
}

function makeResult(tag: string, stats: ClassifyStats): ClassifyResult {
  return { tag, stats }
}

/**
 * Classifies a single rule. With `options.starts` > 1 and a random start, up to that many
 * reproducible starts are classified and the most frequent class wins; the vote ends early
 * when the first {@link UNANIMOUS_STARTS} agree or the leader cannot be overtaken. The
 * statistics are those of the first start that gave the winning class, plus `starts` (how
 * many were run) and `votes` (how many gave that class).
 */
export function classifyRule(parts: RuleParts, options: ClassifyOptions): ClassifyResult {
  const requested = Math.floor(Number(options.starts))
  if (options.init === 'single' || !(requested > 1)) return classifyStart(parts, options, 0)
  const starts = requested
  const first = new Map<string, ClassifyResult>()
  const votes = new Map<string, number>()
  let run = 0
  while (run < starts) {
    const result = classifyStart(parts, options, run++)
    if (!first.has(result.tag)) first.set(result.tag, result)
    votes.set(result.tag, (votes.get(result.tag) || 0) + 1)
    const [lead, second = 0] = [...votes.values()].sort((a, b) => b - a)
    if ((votes.size === 1 && run >= UNANIMOUS_STARTS) || lead - second > starts - run) break
  }
  const tag = winnerOf(votes)
  if (tag === ANALYSIS_TAGS.DEAD || tag === ANALYSIS_TAGS.FIXED) {
    const width = Math.floor(Number(options.recheckWidth))
    const height = Math.floor(Number(options.recheckHeight))
    if (width > 0 && height > 0) return recheck(parts, { ...options, width, height }, starts)
  }
  const winner = first.get(tag) as ClassifyResult
  return makeResult(tag, { ...winner.stats, starts: run, votes: votes.get(tag) as number })
}

/** The class with the most votes; a tie goes by {@link TIE_ORDER}. */
function winnerOf(votes: Map<string, number>): string {
  return TIE_ORDER.reduce((best, t) => ((votes.get(t) || 0) > (votes.get(best) || 0) ? t : best))
}

/**
 * Second look at a calm rule on a longer row. All `starts` are run. The rule is Dead only if every
 * one dies; otherwise the starts that did not die vote, so `votes` can be a small part of `starts`.
 */
function recheck(parts: RuleParts, options: ClassifyOptions, starts: number): ClassifyResult {
  const first = new Map<string, ClassifyResult>()
  const votes = new Map<string, number>()
  for (let i = 0; i < starts; i++) {
    const result = classifyStart(parts, options, i, true)
    if (!first.has(result.tag)) first.set(result.tag, result)
    votes.set(result.tag, (votes.get(result.tag) || 0) + 1)
  }
  if (votes.size > 1) votes.delete(ANALYSIS_TAGS.DEAD)
  const tag = winnerOf(votes)
  const winner = first.get(tag) as ClassifyResult
  return makeResult(tag, { ...winner.stats, starts, votes: votes.get(tag) as number, recheckedOn: options.width })
}

/**
 * Classifies a rule from one of its reproducible starts (see {@link createEvolver}). With `settled`
 * a sparse row that repeats moved sideways is Periodic: a glider alone on the ring, whose round
 * trip takes longer than the run. Without it such a row is Complex.
 */
function classifyStart(parts: RuleParts, options: ClassifyOptions, startIndex: number, settled = false): ClassifyResult {
  const width = Math.max(8, Math.floor(options.width))
  const height = Math.max(8, Math.floor(options.height))
  const init: AnalysisInitMode = options.init === 'single' ? 'single' : 'random'
  // The evolver owns the rule table and the rolling `depth`-row window for every
  // rule mode (totalistic, local and descendants), so the classifier sees the
  // exact same space-time diagram as evolveRows and the interactive renderer.
  const evolver = createEvolver(parts, { width, init, start: startIndex })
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
  // Cells of each colour in every row: colourCounts[y][state].
  const colourCounts: number[][] = []
  const fluxes = new Array<number>(height)
  // Rows kept for the background tests: the statistics window plus the longest
  // period tried (shiftedPeriod tries periods up to the window size).
  const windowFraction = Number(options.windowFraction) > 0 ? Number(options.windowFraction) : WINDOW_FRACTION
  const windowSize = Math.min(height, Math.max(8, Math.floor(height / windowFraction)))
  const keepFrom = Math.max(0, height - 2 * windowSize)
  const kept: Uint8Array[] = []

  for (let y = 0; y < height; y++) {
    if (y >= keepFrom) kept.push(row)
    const colours = new Array<number>(evolver.states).fill(0)
    for (let x = 0; x < width; x++) colours[row[x]]++
    colourCounts.push(colours)
    const live = width - colours[0]
    const uniform = colours[row[0]] === width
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
  let sumD = 0
  let sumFlux = 0
  const colourTotals = new Array<number>(evolver.states).fill(0)
  let sameCounts = true
  for (let y = start; y < height; y++) {
    sumD += densities[y]
    sumFlux += fluxes[y]
    for (let s = 0; s < evolver.states; s++) {
      colourTotals[s] += colourCounts[y][s]
      if (colourCounts[y][s] !== colourCounts[start][s]) sameCounts = false
    }
  }
  const meanDensity = sumD / windowSize
  const fill = 1 - Math.max(...colourTotals) / (windowSize * width)
  const avgFlux = sumFlux / windowSize

  let tag: string
  let background: { residual: number; period: number; shift: number } | null = null
  let period = 0
  let coverage: number | undefined
  let localCycles = false
  const radius = parts.mode === 'descendants' ? 1 : (getConfig(evolver.states, parts.neighborhood, parts.depth).neighborhood - 1) / 2
  // A row that only moves sideways (elementary 170) keeps its number of cells of every colour. It is
  // back in place after a trip round the ring, which takes longer than the run. A run too short to
  // have rows before the window is compared with its own first half.
  const windowFrom = kept.length - windowSize
  const drift = sameCounts ? shiftedPeriod(kept, windowFrom >= 1 ? windowFrom : kept.length >> 1, width, windowSize, radius) : null
  if (drift) {
    tag = ANALYSIS_TAGS.PERIODIC
    period = drift.period
    background = { residual: 0, ...drift }
  } else if (avgFlux > 0 && locallyPeriodic(kept, kept.length - windowSize, width, windowSize)) {
    tag = ANALYSIS_TAGS.PERIODIC
    localCycles = true
  } else if (avgFlux >= chaosFlux && kept.length - windowSize < 1) {
    // No row before the window to compare it with (tiny H or windowFraction ≤ 1):
    // the background tests cannot run, the flux alone decides.
    tag = ANALYSIS_TAGS.CHAOTIC
  } else if (avgFlux >= chaosFlux) {
    // Many cells change every step. Chaos only if they also differ from the best
    // periodic (possibly shifting) background; otherwise the change is the background
    // itself flickering or moving, with at most sparse structures on top of it.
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
    const cycle = settled ? shiftedPeriod(kept, kept.length - windowSize, width, windowSize, radius) : null
    if (cycle) {
      tag = ANALYSIS_TAGS.PERIODIC
      period = cycle.period
      background = { residual: 0, ...cycle }
    } else {
      tag = ANALYSIS_TAGS.COMPLEX
    }
  } else {
    tag = ANALYSIS_TAGS.UNDEFINED
  }

  const stats: ClassifyStats = {
    reason: localCycles ? 'local-cycles' : background && background.residual === 0 ? 'shifted-cycle' : 'window',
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
