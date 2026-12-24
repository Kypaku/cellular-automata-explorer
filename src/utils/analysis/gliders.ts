// "Gliders" test: finds localized structures that move across a periodic background.
//
// Gliders of class-4 rules rarely travel on an empty background. In rule 110 they move
// through a striped "ether" of period 7, in rule 54 through a background of period 4,
// and in the long-lived 3-colour rules the most common colour fills only 40–70 % of the
// field. So the test does not look at colours but at defects: cells that differ from
// the best periodic, possibly shifting background (found as in the class test, but a
// still background is preferred when it fits almost as well, see quietBackground). On
// that background a glider is a narrow cluster of defects that keeps its identity from
// row to row and drifts sideways; chaos is a sea of defects whose clusters are wide and
// keep merging and splitting.
//
// For every start, the last `window` rows of a `height`-row run are scanned row by
// row. Defect clusters (defect cells joined across gaps of at most `gap`·radius
// background cells, on the ring) are linked to the clusters of the previous row they
// come within the radius of. A cluster with exactly one predecessor that has exactly
// one successor continues its track; a merge, split, birth or death ends tracks. A
// track counts as a glider when it lasts at least `minLength` rows, never gets wider
// than `maxWidth` cells and moves, relative to the background's own motion, at least
// `minDrift` cells and at least as far as its greatest width. Both the first and last
// row and the averages of the two halves of the track must show that much: a column that
// pulses or zigzags in place, or a patch that shrinks to one side, does not move.
//
// The answer depends on the random start: whether a glider is isolated at the right
// moment is luck. So a random start is repeated up to `starts` times and the rule has
// gliders when at least `votes` starts show one (the vote stops as soon as the answer
// is settled). From a single cell there is one start and one vote.
//
// Two kinds of real gliders lose that vote: those with an inner run of background longer than
// `gap`, which cuts them in two (3-colour 42), and those that survive in few starts (5-cell 20).
// Once everything else has died, a glider can be proved instead of followed: the row repeats
// after some steps moved sideways, for ever. So when the vote finds none, up to `proofStarts`
// starts are searched for such a row, and one is enough (see provenGlider).
import type { AnalysisInitMode, GlidersOptions, GlidersResult, RuleParts } from '../../types/ca'
import { getConfig } from '../caMath'
import { createEvolver } from './evolve'

// Longest background period tried, as in the class test (rule 110's ether has period 7).
const MAX_BACKGROUND_PERIOD = 8
// A still background is preferred to a moving one that fits at most this much better
// (share of cells): a lone glider on an empty ring is exactly a row moving sideways,
// but it is the glider that moves, not the empty background.
const STILL_PREFERENCE = 0.05

// Longest period of a glider that provenGlider looks for.
const MAX_PROOF_PERIOD = 64
// provenGlider: with more than one structure per this many cells it is a pattern that shifts as a
// whole, not gliders. Shifting patterns (elementary 2, 7, 130) have 13 or more on 201 cells.
const LONE_SPACING = 32

interface Track {
  /** Rows the cluster was followed for. */
  length: number
  /** Widest the cluster got, in cells. */
  width: number
  /** Centre of the cluster, unwrapped: it keeps counting past the edge of the ring. */
  centre: number
  /** Centre relative to the moving background, in every row of the track. */
  path: number[]
  /** First row, and the cell of the centre there. */
  row: number
  cell: number
}

interface Cluster {
  /** First cell on the ring. */
  a: number
  /** Width in cells (may wrap past the end of the row). */
  w: number
  track: Track
}

interface StartResult {
  gliders: number
  left: boolean
  right: boolean
  speed: number
  row: number
  cell: number
  period: number
  shift: number
}

/**
 * How far a track moved: the smaller of the way from the first to the last row and twice the
 * way between the averages of its halves, which are equal for a steady motion. 0 when the two
 * disagree about the direction.
 */
export function trackDrift(path: number[]): number {
  const half = path.length >> 1
  let first = 0
  let second = 0
  for (let i = 0; i < half; i++) {
    first += path[i]
    second += path[path.length - 1 - i]
  }
  const ends = path[path.length - 1] - path[0]
  const halves = half ? (2 * (second - first)) / half : 0
  if (ends * halves <= 0) return 0
  return Math.abs(ends) < Math.abs(halves) ? ends : halves
}

/**
 * The periodic background of rows `start..`: the period p ≤ maxPeriod and shift
 * |s| ≤ p·radius with which row[y][x] = row[y−p][x−s] holds for the most cells.
 * Among backgrounds within {@link STILL_PREFERENCE} of the best, the one that moves
 * least (then the shortest period) wins. `residual` is the share of cells off it.
 */
export function quietBackground(
  rows: Uint8Array[],
  start: number,
  width: number,
  maxPeriod: number,
  radius: number
): { residual: number; period: number; shift: number } {
  const count = rows.length - start
  const fits: { residual: number; period: number; shift: number }[] = []
  let best = 1
  for (let p = 1; p <= maxPeriod && p <= start; p++) {
    const reach = Math.min(Math.floor(width / 2), p * radius)
    for (let s = -reach; s <= reach; s++) {
      const limit = Math.min(1, best + STILL_PREFERENCE) * count * width
      let diff = 0
      for (let y = start; y < rows.length && diff <= limit; y++) {
        const a = rows[y]
        const b = rows[y - p]
        for (let x = 0; x < width; x++) {
          let xs = x - s
          if (xs < 0) xs += width
          else if (xs >= width) xs -= width
          if (a[x] !== b[xs]) diff++
        }
      }
      if (diff > limit) continue
      const residual = diff / (count * width)
      fits.push({ residual, period: p, shift: s })
      if (residual < best) best = residual
    }
  }
  const close = fits.filter((f) => f.residual <= best + STILL_PREFERENCE)
  close.sort((a, b) => Math.abs(a.shift) / a.period - Math.abs(b.shift) / b.period || a.period - b.period || a.residual - b.residual)
  return close[0] ?? { residual: 1, period: 1, shift: 0 }
}

/** Radius of the rule's neighbourhood: how far one step can carry information. */
function ruleRadius(parts: RuleParts): number {
  if (parts.mode === 'descendants') return 1
  const neighborhood = getConfig(parts.stateCount, parts.neighborhood, parts.depth).neighborhood
  return Math.max(1, Math.floor((neighborhood - 1) / 2))
}

/**
 * Splits one row of defects into clusters on the ring: runs of defect cells, where up to
 * `gap` background cells between two defects still join them. A row whose defects leave
 * no such gap anywhere is one cluster as wide as the ring.
 */
export function rowClusters(defect: Uint8Array, gap: number): { a: number; w: number }[] {
  const width = defect.length
  // Start scanning just after a run of more than `gap` background cells, so that no
  // cluster is cut in two by the edge of the row.
  let origin = -1
  let run = 0
  for (let i = 0; i < 2 * width && origin < 0; i++) {
    if (defect[i % width]) run = 0
    else if (++run > gap) origin = (i + 1) % width
  }
  if (origin < 0) {
    return defect.some((d) => d !== 0) ? [{ a: 0, w: width }] : []
  }
  const clusters: { a: number; w: number }[] = []
  let i = 0
  while (i < width) {
    if (!defect[(origin + i) % width]) {
      i++
      continue
    }
    const first = i
    let last = i
    let background = 0
    for (i = i + 1; i < width; i++) {
      if (defect[(origin + i) % width]) {
        last = i
        background = 0
      } else if (++background > gap) {
        break
      }
    }
    clusters.push({ a: (origin + first) % width, w: last - first + 1 })
    i = last + 1
  }
  return clusters
}

/** True when the ring intervals [a, a+w) and [b, b+v) come within `reach` cells. */
function near(a: number, w: number, b: number, v: number, reach: number, width: number): boolean {
  if (w + v + 2 * reach >= width) return true
  const from = (((b - (a - reach)) % width) + width) % width
  const back = (((a - reach - b) % width) + width) % width
  return from < w + 2 * reach || back < v
}

/** Signed shortest step from centre x to centre y on a ring of `width` cells. */
function ringStep(x: number, y: number, width: number): number {
  let d = (y - x) % width
  if (d > width / 2) d -= width
  else if (d < -width / 2) d += width
  return d
}

/** The rows of one start, and whether chance takes part in the steps. */
function runStart(parts: RuleParts, options: GlidersOptions, startIndex: number): { rows: Uint8Array[]; width: number; stochastic: boolean; depth: number } {
  const width = Math.max(2, Math.floor(options.width))
  const height = Math.max(2, Math.floor(options.height))
  const init: AnalysisInitMode = options.init === 'single' ? 'single' : 'random'
  const evolver = createEvolver(parts, { width, init, start: startIndex })
  const rows: Uint8Array[] = []
  for (let y = 0; y < height; y++) {
    rows.push(evolver.current.slice())
    if (y < height - 1) evolver.step()
  }
  return { rows, width, stochastic: evolver.stochastic, depth: evolver.depth }
}

/** True when row b is row a moved `shift` cells to the right on the ring. */
function movedBy(a: Uint8Array, b: Uint8Array, shift: number, width: number): boolean {
  for (let x = 0; x < width; x++) {
    if (b[(((x + shift) % width) + width) % width] !== a[x]) return false
  }
  return true
}

/**
 * A glider that is proved by the end of a run: the last rows repeat after `period` steps moved by
 * `shift` ≠ 0 cells, and in every one of them long stretches of one colour are parted by
 * structures no wider than `maxWidth`, at most one per {@link LONE_SPACING} cells. A structure is a group of places where the
 * colour changes from cell to cell, so stretches that blink, or blink in turn on the two sides of
 * a glider (3-colour 331), are plain, and stripes (elementary 142) are not. Null when there is none.
 */
export function provenGlider(
  rows: Uint8Array[],
  width: number,
  radius: number,
  gap: number,
  maxWidth: number,
  depth = 1
): { period: number; shift: number; row: number; cell: number } | null {
  const end = rows.length - 1
  const structures = (row: Uint8Array) => rowClusters(row.map((v, x) => (v === row[(x + width - 1) % width] ? 0 : 1)), gap)
  const lone = (row: Uint8Array) => {
    const found = structures(row)
    return found.length <= Math.max(1, width / LONE_SPACING) && found.every((c) => c.w <= maxWidth) && 2 * found.reduce((sum, c) => sum + c.w, 0) < width
  }
  if (!lone(rows[end])) return null
  // With memory the next row depends on `depth` rows, so all of them have to repeat.
  const repeats = (y: number, p: number, s: number) => {
    for (let d = 0; d < depth; d++) if (!movedBy(rows[y - d - p], rows[y - d], s, width)) return false
    return true
  }
  for (let p = 1; p <= MAX_PROOF_PERIOD && end - p - depth + 1 >= 0; p++) {
    // A row that repeats in place holds nothing that moves.
    if (repeats(end, p, 0)) return null
    for (let i = 2; i <= 2 * p * radius + 1; i++) {
      const s = i % 2 ? -(i >> 1) : i >> 1
      if (Math.abs(s) > width / 2 || !repeats(end, p, s)) continue
      for (let y = end - p; y < end; y++) if (!lone(rows[y])) return null
      let row = end - p
      while (row > 0 && movedBy(rows[row - 1], rows[row - 1 + p], s, width)) row--
      // In a row that blinks the structure can be invisible for a step.
      let found = structures(rows[row])
      while (!found.length && row < end) found = structures(rows[++row])
      if (!found.length) return null
      const widest = found.reduce((a, b) => (b.w > a.w ? b : a))
      return { period: p, shift: s, row, cell: Math.floor(widest.a + (widest.w - 1) / 2) % width }
    }
  }
  return null
}

/** Runs one start and counts the tracks that qualify as gliders. */
function scanStart(parts: RuleParts, options: GlidersOptions, startIndex: number, radius: number): StartResult {
  const { rows, width } = runStart(parts, options, startIndex)
  const height = rows.length

  const none: StartResult = { gliders: 0, left: false, right: false, speed: 0, row: 0, cell: 0, period: 0, shift: 0 }
  const window = Math.max(1, Math.min(height - 1, Math.floor(options.window)))
  const y0 = height - window
  const maxPeriod = Math.min(MAX_BACKGROUND_PERIOD, y0)
  const background = quietBackground(rows, y0, width, maxPeriod, radius)
  const { period, shift } = background
  const result: StartResult = { ...none, period, shift }
  if (background.residual === 0) return result

  const gap = Math.max(0, Math.floor(options.gap)) * radius
  const minLength = Math.max(2, Math.floor(options.minLength))
  const maxWidth = Math.max(1, Math.floor(options.maxWidth))
  const moving = options.condition !== 'all'
  const minDrift = Math.max(1, Number(options.minDrift) || 1)
  let farthest = -1
  const finish = (track: Track) => {
    if (track.length < minLength || track.width > maxWidth) return
    const drift = trackDrift(track.path)
    if (moving && Math.abs(drift) < Math.max(minDrift, track.width)) return
    result.gliders++
    if (drift > 0) result.right = true
    if (drift < 0) result.left = true
    if (Math.abs(drift) > farthest) {
      farthest = Math.abs(drift)
      result.speed = drift / (track.length - 1)
      result.row = track.row
      result.cell = track.cell
    }
  }

  const defect = new Uint8Array(width)
  let open: Cluster[] = []
  for (let y = y0; y < height; y++) {
    const row = rows[y]
    const before = rows[y - period]
    for (let x = 0; x < width; x++) {
      let xs = x - shift
      if (xs < 0) xs += width
      else if (xs >= width) xs -= width
      defect[x] = row[x] !== before[xs] ? 1 : 0
    }
    const found = rowClusters(defect, gap)
    const successors = open.map(() => [] as number[])
    const predecessors = found.map(() => [] as number[])
    for (let i = 0; i < open.length; i++) {
      for (let j = 0; j < found.length; j++) {
        if (near(open[i].a, open[i].w, found[j].a, found[j].w, radius, width)) {
          successors[i].push(j)
          predecessors[j].push(i)
        }
      }
    }
    for (let i = 0; i < open.length; i++) {
      const next = successors[i]
      if (!(next.length === 1 && predecessors[next[0]].length === 1)) finish(open[i].track)
    }
    open = found.map((c, j) => {
      const mid = c.a + (c.w - 1) / 2
      const prev = predecessors[j]
      if (prev.length === 1 && successors[prev[0]].length === 1) {
        const from = open[prev[0]]
        const track = from.track
        track.centre += ringStep(from.a + (from.w - 1) / 2, mid, width)
        // The background itself moves `shift` cells per `period` rows.
        track.path.push(track.centre - (shift / period) * track.length)
        track.length++
        track.width = Math.max(track.width, c.w)
        return { ...c, track }
      }
      return { ...c, track: { length: 1, width: c.w, centre: mid, path: [mid], row: y, cell: Math.floor(mid) % width } }
    })
  }
  for (const c of open) finish(c.track)
  return result
}

/**
 * "Gliders" test (see the top of this file). `condition` decides what counts:
 * `'moving'` needs a structure that drifts relative to the background, `'all'` also
 * accepts structures that stay in place (oscillators), `'bidirectional'` needs
 * gliders moving left and right in the same start. The search of {@link provenGlider} finds
 * one direction only, so it is left out there.
 */
export function detectGliders(parts: RuleParts, options: GlidersOptions): GlidersResult {
  const radius = ruleRadius(parts)
  const single = options.init === 'single'
  const starts = single ? 1 : Math.max(1, Math.floor(options.starts))
  const needed = single ? 1 : Math.max(1, Math.min(starts, Math.floor(options.votes)))
  let votes = 0
  let run = 0
  let shown: StartResult | null = null
  let shownStart = 0
  let last: StartResult | null = null
  while (run < starts) {
    last = scanStart(parts, options, run++, radius)
    const ok = options.condition === 'bidirectional' ? last.left && last.right : last.gliders > 0
    if (ok) {
      votes++
      if (!shown) {
        shown = last
        shownStart = run - 1
      }
    }
    if (votes >= needed || votes + (starts - run) < needed) break
  }
  const proofStarts = single || options.condition === 'bidirectional' ? 0 : Math.floor(Number(options.proofStarts) || 0)
  for (let i = 0; i < proofStarts && votes < needed; i++) {
    const { rows, width, stochastic, depth } = runStart(parts, options, i)
    if (stochastic) break
    const gap = Math.max(0, Math.floor(options.gap)) * radius
    const glider = provenGlider(rows, width, radius, gap, Math.max(1, Math.floor(options.maxWidth)), depth)
    if (!glider) continue
    return {
      hasGliders: true,
      proof: true,
      votes: 1,
      starts: i + 1,
      gliders: 1,
      speed: Math.round((glider.shift / glider.period) * 1000) / 1000,
      foundAt: { start: i, row: glider.row, cell: glider.cell },
      backgroundPeriod: 1,
      backgroundShift: 0,
    }
  }
  const stats = (shown ?? last) as StartResult
  return {
    hasGliders: votes >= needed,
    votes,
    starts: run,
    gliders: shown ? shown.gliders : 0,
    speed: shown ? Math.round(shown.speed * 1000) / 1000 : 0,
    foundAt: shown ? { start: shownStart, row: shown.row, cell: shown.cell } : null,
    backgroundPeriod: stats.period,
    backgroundShift: stats.shift,
  }
}
