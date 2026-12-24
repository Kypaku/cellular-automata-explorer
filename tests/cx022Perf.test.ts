// cx022: diagnostic timings only; no speed assertions or wall-clock timeouts.
// Run alone for useful timings (parallel suites compete for CPU). All copies
// below are experiments, never production replacements. Units are ms/call.
import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import {
  AGENT_DEFAULTS, ALL_STATES_DEFAULTS, ANALYSIS_DEFAULTS, CA_PIXEL_SIZE, CA_WIDTH,
  CHAOS_DEFAULTS, CHAOS2_DEFAULTS, CUSTOM_SEARCH_DEFAULTS, FIELDS_DEFAULTS,
  GLIDERS_DEFAULTS, LINES_DEFAULTS, SUBANALYSIS_DEFAULTS, statePalette,
} from '../src/constants/ca'
import type { CaConfig, EvolveOptions, FieldsOptions, RuleParts, SubAnalyzeOptions } from '../src/types/ca'
import { getConfig, totalisticTable } from '../src/utils/caMath'
import { evolveStep, renderDiagram } from '../src/utils/caRender'
import { createEvolver, evolveRows } from '../src/utils/analysis/evolve'
import { buildAnalysisParts, mulberry32 } from '../src/utils/analysis/shared'
import { classifyRule } from '../src/utils/analysis/classify'
import { detectFields } from '../src/utils/analysis/fields'
import { isUniformPatch } from '../src/utils/analysis/patches'
import { detectGliders } from '../src/utils/analysis/gliders'
import { detectLines } from '../src/utils/analysis/lines'
import { buildPatternMap } from '../src/utils/analysis/patternMap'
import { detectChaos } from '../src/utils/analysis/chaos'
import { detectChaos2 } from '../src/utils/analysis/chaos2'
import { detectAllStates } from '../src/utils/analysis/allStates'
import { detectAgentSurvival } from '../src/utils/analysis/agentSurvival'
import { detectCustomSearch } from '../src/utils/analysis/customSearch'
import { subAnalyzeRule } from '../src/utils/analysis/subAnalysis'
import { useRuleAnalysis } from '../src/composables/useRuleAnalysis'

function measure(label: string, fn: () => unknown, repetitions = 3): number {
  fn() // untimed warm-up; fixtures and assertions also stay outside the timer
  const samples: number[] = []
  for (let sample = 0; sample < 3; sample++) {
    const start = performance.now()
    for (let i = 0; i < repetitions; i++) fn()
    samples.push((performance.now() - start) / repetitions)
  }
  samples.sort((a, b) => a - b)
  console.log(`[cx022] ${label}: median=${samples[1].toFixed(3)} ms/call; range=${samples[0].toFixed(3)}..${samples[2].toFixed(3)}; n=${3 * repetitions}`)
  return samples[1]
}

function compare(label: string, original: () => unknown, candidate: () => unknown, repetitions = 3): void {
  const before = measure(`${label} original`, original, repetitions)
  const after = measure(`${label} candidate`, candidate, repetitions)
  console.log(`[cx022] ${label}: ${(before / after).toFixed(2)}x (observed, not a guarantee)`)
}

function sameBytes(actual: Uint8Array, expected: Uint8Array): void {
  expect(actual.length).toBe(expected.length)
  // One assertion instead of tens of thousands of assertion objects.
  expect(Buffer.compare(Buffer.from(actual), Buffer.from(expected))).toBe(0)
}

function sameRows(actual: Uint8Array[], expected: Uint8Array[]): void {
  expect(actual.length).toBe(expected.length)
  actual.forEach((row, i) => sameBytes(row, expected[i]))
}

const local = (code: number) => buildAnalysisParts({ stateCount: 2, mode: 'local', code })
const fixtures = [0, 30, 90, 110, 204].map(local) // dead, chaos, additive, complex, fixed

// Totalistic, noise-free fast path: slide the sum instead of summing every
// neighborhood again. Width >= radius is required; narrower inputs must fall
// back to evolveStep (its negative-remainder behavior must not change silently).
function slidingStep(history: Uint8Array[], width: number, config: CaConfig, sums: number[]): Uint8Array {
  const out = new Uint8Array(width)
  const base = history.length - config.depth
  const cur = history[history.length - 1]
  let sum = 0
  for (let t = 0; t < config.depth; t++) {
    const row = history[base + t] || cur
    for (let d = -config.radius; d <= config.radius; d++) sum += row[(d + width) % width]
  }
  for (let x = 0; x < width; x++) {
    out[x] = sums[sum]
    const remove = (x - config.radius + width) % width
    const add = (x + config.radius + 1) % width
    for (let t = 0; t < config.depth; t++) {
      const row = history[base + t] || cur
      sum += row[add] - row[remove]
    }
  }
  return out
}

// Binary local N=3, depth=1, no stochastic/noise only. Compile the eight rule
// digits once per rule, then use direct reads and explicit ring boundaries.
function binaryStep(row: Uint8Array, table: Uint8Array): Uint8Array {
  const n = row.length
  const next = new Uint8Array(n)
  next[0] = table[(row[n - 1] << 2) | (row[0] << 1) | row[1]]
  for (let x = 1; x < n - 1; x++) next[x] = table[(row[x - 1] << 2) | (row[x] << 1) | row[x + 1]]
  next[n - 1] = table[(row[n - 2] << 2) | (row[n - 1] << 1) | row[0]]
  return next
}

// Same initializer and row ownership as evolveRows, with just its binary
// stepping kernel replaced. Table compilation and initialization ARE timed.
function binaryRows(parts: RuleParts, options: EvolveOptions = ANALYSIS_DEFAULTS): Uint8Array[] {
  let row = createEvolver(parts, options).current
  const table = Uint8Array.from(parts.localRule, ch => Number(ch))
  const rows: Uint8Array[] = []
  const height = Math.max(1, Math.floor(options.height))
  const keep = Math.max(1, Math.min(height, Math.floor(options.keep || height)))
  for (let y = 0; y < height; y++) {
    if (y >= height - keep) rows.push(row.slice())
    if (y + 1 < height) row = binaryStep(row, table)
  }
  return rows
}

// Copy of the raw-cell branch of subAnalyzeRule, changing only evolution.
// Requires binary local N=3 D=1 and usePatterns=false; preserve summation order,
// width-dependent seeds, first successful width and every numeric result.
function binarySubAnalysis(parts: RuleParts, options: SubAnalyzeOptions) {
  const keep = Math.max(1, Math.floor(options.keep))
  const chunkPercent = Math.max(0.1, Number(options.chunkPercent))
  const tolerance = Math.max(0, Number(options.tolerance)) / 100
  const height = Math.max(keep, Math.floor(options.height))
  const init = options.init === 'single' ? 'single' : 'random'
  const minWidth = Math.max(4, Math.floor(options.minWidth))
  const maxWidth = Math.max(minWidth, Math.floor(options.maxWidth))
  const step = Math.max(1, Math.floor(options.step))
  let bestWidth: number | null = null
  let bestDev: number | null = null
  let tested = 0
  for (let width = minWidth; width <= maxWidth; width += step) {
    const chunkWidth = Math.max(1, Math.round((chunkPercent / 100) * width))
    const numChunks = Math.floor(width / chunkWidth)
    if (numChunks < 2) continue
    const rows = binaryRows(parts, { width, height, keep, init })
    const sums = new Array<number>(numChunks)
    for (let ci = 0; ci < numChunks; ci++) {
      let sum = 0
      for (const row of rows) {
        for (let x = ci * chunkWidth; x < (ci + 1) * chunkWidth; x++) sum += row[x]
      }
      sums[ci] = sum
    }
    tested++
    let grandTotal = 0
    for (const sum of sums) grandTotal += sum
    const mean = grandTotal / numChunks
    let maxDev = 0
    if (mean > 0) {
      for (const sum of sums) maxDev = Math.max(maxDev, Math.abs(sum - mean) / mean)
    }
    if (bestDev === null || maxDev < bestDev) {
      bestDev = maxDev
      bestWidth = width
    }
    if (maxDev <= tolerance) {
      return { foundWidth: width, foundDev: maxDev, bestWidth: width, bestDev: maxDev, tested }
    }
  }
  return { foundWidth: null, foundDev: null, bestWidth, bestDev, tested }
}

// Exact lexicographic rotation selection: abandon a losing candidate at its
// first unequal cell and materialize ONLY the winning string. No hash/collisions.
function bestPatchKey(rows: Uint8Array[], x0: number, y0: number, bw: number, bh: number): string {
  let best = 0
  for (let rotation = 1; rotation < bw; rotation++) {
    compareRotation: for (let y = 0; y < bh; y++) {
      const row = rows[y0 + y]
      for (let x = 0; x < bw; x++) {
        const a = row[x0 + (x + rotation) % bw]
        const b = row[x0 + (x + best) % bw]
        if (a !== b) {
          if (a < b) best = rotation
          break compareRotation
        }
      }
    }
  }
  const chars: number[] = []
  for (let y = 0; y < bh; y++) {
    for (let x = 0; x < bw; x++) chars.push(rows[y0 + y][x0 + (x + best) % bw])
  }
  return String.fromCharCode(...chars)
}

function fieldsCandidate(parts: RuleParts, options: FieldsOptions) {
  const width = Math.max(2, Math.floor(options.width))
  const height = Math.max(1, Math.floor(options.height))
  const bw = Math.max(1, Math.min(width, Math.floor(options.blockWidth)))
  const bh = Math.max(1, Math.min(height, Math.floor(options.blockHeight)))
  const minPercent = Math.max(0, Math.min(100, Number(options.minPercent)))
  const init = options.init === 'single' ? 'single' : 'random'
  const { rows } = evolveRows(parts, { width, height, keep: height, init })
  const counts = new Map<string, number>()
  let dominantCount = 0
  let totalBlocks = 0
  for (let by = 0; by < Math.floor(height / bh); by++) {
    for (let bx = 0; bx < Math.floor(width / bw); bx++) {
      if (isUniformPatch(rows, bx * bw, by * bh, bw, bh)) continue
      totalBlocks++
      const key = bestPatchKey(rows, bx * bw, by * bh, bw, bh)
      const count = (counts.get(key) || 0) + 1
      counts.set(key, count)
      dominantCount = Math.max(dominantCount, count)
    }
  }
  const dominantFraction = totalBlocks > 0 ? dominantCount / totalBlocks : 0
  return {
    hasFields: totalBlocks >= 2 && dominantCount >= 2 && dominantFraction * 100 >= minPercent,
    dominantCount, dominantFraction, distinctBlocks: counts.size, totalBlocks,
  }
}

// Copy the current Lines module into memory, replacing exactly one loop bound.
// Every component spanning the full height touches the top row. Starting DFS
// only there skips disconnected interior components without changing counts or
// tie-breaking. Keep the rest of the real detector, including all phase slices.
function makeLinesCandidate(): typeof detectLines {
  const source = readFileSync(new URL('../src/utils/analysis/lines.ts', import.meta.url), 'utf8')
  const before = 'for (let start = 0; start < total; start++)'
  expect(source.split(before)).toHaveLength(2)
  const copy = source.replace(before, 'for (let start = 0; start < cols; start++)')
  const compiled = ts.transpileModule(copy, { compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS,
  } }).outputText
  const exports: Record<string, unknown> = {}
  const dependencies: Record<string, unknown> = { './evolve': { evolveRows }, './patternMap': { buildPatternMap } }
  new Function('require', 'exports', compiled)((id: string) => {
    if (!(id in dependencies)) throw new Error(`Unexpected Lines dependency: ${id}`)
    return dependencies[id]
  }, exports)
  return exports.detectLines as typeof detectLines
}

// A real RGBA memory sink for the production renderDiagram. No fake no-op
// canvas timings: every fillRect writes pixels. This models CPU buffer work,
// not browser Canvas/GPU throughput. Palette conversion is outside timing.
function renderPair(width: number, height: number, parts: RuleParts) {
  const scale = CA_PIXEL_SIZE
  const stride = width * scale
  const colors = statePalette(parts.stateCount)
  const rgba = colors.map(color => {
    const rgb = parseInt(color.slice(1), 16)
    return new Uint8Array([rgb >>> 16, (rgb >>> 8) & 255, rgb & 255, 255])
  })
  const packed = rgba.map(bytes => new Uint32Array(bytes.buffer)[0]) // native endian
  const byColor = new Map(colors.map((color, i) => [color, rgba[i]]))
  const originalBytes = new Uint8Array(stride * height * scale * 4)
  const fastBytes = new Uint8Array(originalBytes.length)
  const words = new Uint32Array(fastBytes.buffer)
  const initialRow = createEvolver(parts, { width, init: 'random' }).current
  const config = getConfig(parts.stateCount)
  const ctx = {
    fillStyle: colors[0],
    fillRect(x: number, y: number, w: number, h: number) {
      const color = byColor.get(this.fillStyle)!
      for (let py = y; py < y + h; py++) {
        let offset = (py * stride + x) * 4
        for (let px = 0; px < w; px++) {
          originalBytes[offset++] = color[0]
          originalBytes[offset++] = color[1]
          originalBytes[offset++] = color[2]
          originalBytes[offset++] = color[3]
        }
      }
    },
  }
  const original = () => renderDiagram({
    ctx: ctx as unknown as CanvasRenderingContext2D, width, height, config,
    mode: 'local', sums: null, explicitRule: parts.localRule, noiseP: 0, initialRow,
  })
  const candidate = () => {
    let row = initialRow
    const rows: Uint8Array[] = []
    for (let y = 0; y < height; y++) {
      rows.push(row.slice())
      const start = y * scale * stride
      for (let x = 0; x < width; x++) words.fill(packed[row[x]], start + x * scale, start + (x + 1) * scale)
      for (let sy = 1; sy < scale; sy++) words.copyWithin(start + sy * stride, start, start + stride)
      // Preserve even the original's unused final step for a fair comparison.
      row = evolveStep([row], width, config, 'local', null, parts.localRule, 0)
    }
    return rows
  }
  return { original, candidate, originalBytes, fastBytes }
}

describe('cx022 short hot-loop experiments', () => {
  it('checks every binary rule at narrow ring boundaries and retained-row limits', () => {
    for (let code = 0; code < 256; code++) {
      const parts = local(code)
      for (const width of [2, 3, 7]) {
        for (const keep of [1, 4, 8]) {
          const options = { width, height: 8, keep, init: 'random' as const }
          sameRows(binaryRows(parts, options), evolveRows(parts, options).rows)
        }
      }
    }
  })

  it('compares binary steps and the full default-sized evolution byte for byte', () => {
    for (const parts of fixtures) {
      for (const init of ['single', 'random'] as const) {
        const options = { ...ANALYSIS_DEFAULTS, init }
        sameRows(binaryRows(parts, options), evolveRows(parts, options).rows)
      }
    }
    const parts = local(30)
    const row = createEvolver(parts, { width: CA_WIDTH, init: 'random' }).current
    const table = Uint8Array.from(parts.localRule, Number)
    compare(`local step W=${CA_WIDTH}`, () => evolveStep([row], CA_WIDTH, getConfig(2), 'local', null, parts.localRule, 0), () => binaryStep(row, table), 100)
    compare('evolveRows 201x160', () => evolveRows(parts, ANALYSIS_DEFAULTS), () => binaryRows(parts))
  })

  it('checks sliding totalistic sums across states, depths, ring edges and successive steps', () => {
    const rand = mulberry32(22022)
    for (const states of [2, 3, 5]) for (const neighborhood of [3, 5, 7]) for (const depth of [1, 4]) {
      const config = getConfig(states, neighborhood, depth)
      const sums = Array.from({ length: config.totalisticDigits }, () => Math.floor(rand() * states))
      for (const width of [Math.max(2, config.radius), ANALYSIS_DEFAULTS.width, CA_WIDTH]) {
        const history: Uint8Array[] = Array.from({ length: depth }, () => Uint8Array.from({ length: width }, () => Math.floor(rand() * states)))
        for (let y = 0; y < 8; y++) {
          const expected = evolveStep(history, width, config, 'totalistic', sums, '', 0)
          sameBytes(slidingStep(history, width, config, sums), expected)
          history.push(expected)
          history.shift()
        }
      }
    }
    for (const [neighborhood, depth] of [[3, 1], [7, 4]]) {
      const config = getConfig(3, neighborhood, depth)
      const history = Array.from({ length: depth }, () => Uint8Array.from({ length: CA_WIDTH }, () => Math.floor(rand() * 3)))
      const sums = totalisticTable(12345, 3, neighborhood, depth)
      compare(`totalistic step W=${CA_WIDTH} N=${neighborhood} D=${depth}`, () => evolveStep(history, CA_WIDTH, config, 'totalistic', sums, '', 0), () => slidingStep(history, CA_WIDTH, config, sums), 100)
    }
  })

  it('renders identical rows and RGBA bytes into a 401x200 buffer at scale 3', () => {
    for (const parts of [local(0), local(30), local(110)]) {
      const pair = renderPair(CA_WIDTH, CHAOS_DEFAULTS.height, parts)
      sameRows(pair.candidate(), pair.original())
      sameBytes(pair.fastBytes, pair.originalBytes)
    }
    const pair = renderPair(CA_WIDTH, CHAOS_DEFAULTS.height, local(30))
    compare('RGBA buffer 401x200 scale=3', pair.original, pair.candidate)
  })

  it('checks Fields candidate on default diagrams and irregular blocks', () => {
    const cases = [...fixtures, buildAnalysisParts({ stateCount: 3, mode: 'totalistic', code: 1234 })]
    for (const parts of cases) for (const init of ['random', 'single'] as const) {
      for (const [blockWidth, blockHeight] of [[8, 8], [3, 5], [1, 1]]) {
        const options = { ...FIELDS_DEFAULTS, init, blockWidth, blockHeight }
        expect(fieldsCandidate(parts, options)).toStrictEqual(detectFields(parts, options))
      }
    }
    compare('Fields 201x160 block=8x8 rule30', () => detectFields(local(30), FIELDS_DEFAULTS), () => fieldsCandidate(local(30), FIELDS_DEFAULTS))
  })

  it('checks exact Fields keys, including tied rotations and byte-valued cells', () => {
    const rand = mulberry32(22023)
    for (const states of [2, 3, 36, 256]) for (const bw of [1, 3, 8]) {
      for (let trial = 0; trial < 20; trial++) {
        const bh = 5
        const rows = Array.from({ length: bh }, () => Uint8Array.from({ length: bw }, () => Math.floor(rand() * states)))
        if (trial === 0) rows.forEach(row => row.fill(1))
        const rotations = Array.from({ length: bw }, (_, rotation) => {
          const chars = rows.flatMap(row => Array.from({ length: bw }, (_, x) => row[(x + rotation) % bw]))
          return String.fromCharCode(...chars)
        })
        const expected = rotations.sort()[0]
        sameBytes(Buffer.from(bestPatchKey(rows, 0, 0, bw, bh), 'utf16le'), Buffer.from(expected, 'utf16le'))
      }
    }
  })

  it('checks Lines with DFS starting only at the top edge', () => {
    const candidate = makeLinesCandidate() // compilation is outside timing
    const cases = [...fixtures, buildAnalysisParts({ stateCount: 3, mode: 'totalistic', code: 1234 })]
    for (const parts of cases) for (const init of ['random', 'single'] as const) {
      for (const maxDrift of [1, 3]) {
        const options = { ...LINES_DEFAULTS, init, maxDrift }
        expect(candidate(parts, options)).toStrictEqual(detectLines(parts, options))
      }
    }
    const parts = local(30)
    compare('Lines 201x200 rule30 top-edge DFS', () => detectLines(parts, LINES_DEFAULTS), () => candidate(parts, LINES_DEFAULTS))
  })

  // Defaults include early exits. Multiple rule classes prevent a dead rule
  // from masquerading as a representative cost for the entire detector.
  const detectors: [string, (parts: RuleParts) => unknown][] = [
    ['classify 201x160', p => classifyRule(p, ANALYSIS_DEFAULTS)],
    ['Fields 201x160', p => detectFields(p, FIELDS_DEFAULTS)],
    ['Gliders 201x600, up to 5 starts', p => detectGliders(p, GLIDERS_DEFAULTS)],
    ['Gliders all 201x600, up to 5 starts', p => detectGliders(p, { ...GLIDERS_DEFAULTS, condition: 'all' })],
    ['Lines 201x200', p => detectLines(p, LINES_DEFAULTS)],
    ['Chaos 201x200', p => detectChaos(p, CHAOS_DEFAULTS)],
    ['Chaos2 201x200', p => detectChaos2(p, CHAOS2_DEFAULTS)],
    ['AllStates 201x200', p => detectAllStates(p, ALL_STATES_DEFAULTS)],
    ['Agent 201x500', p => detectAgentSurvival(p, AGENT_DEFAULTS)],
    ['CustomSearch 201x200', p => detectCustomSearch(p, { ...CUSTOM_SEARCH_DEFAULTS, negativePatterns: [{ id: 'cx022', width: 6, height: 6, cells: Array(36).fill(1) }] })],
    ['SubAnalysis W=40..400 H=200', p => subAnalyzeRule(p, SUBANALYSIS_DEFAULTS)],
  ]
  for (const [label, detector] of detectors) {
    it(`profiles ${label}`, () => {
      for (const code of [0, 30, 110, 204]) {
        const parts = local(code)
        const expected = detector(parts)
        expect(detector(parts)).toStrictEqual(expected)
        measure(`${label} rule=${code}`, () => detector(parts), 1)
      }
    }, 30_000) // the glider proof alone takes seconds on a slow CI runner
  }

  it('profiles a real range runner (25 rules/frame) without RAF waiting', () => {
    const frames: FrameRequestCallback[] = []
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => frames.push(callback))
    vi.stubGlobal('cancelAnimationFrame', () => {})
    const run = () => {
      const runner = useRuleAnalysis()
      const tags: string[] = []
      runner.start({ ...ANALYSIS_DEFAULTS, stateCount: 2, mode: 'local', from: 16, to: 40, apply: tag => tags.push(tag) })
      while (frames.length) frames.shift()!(0)
      return { tags, done: runner.done.value, running: runner.running.value }
    }
    try {
      const result = run()
      expect(result.done).toBe(25)
      expect(result.running).toBe(false)
      expect(result.tags).toEqual(Array.from({ length: 25 }, (_, i) => classifyRule(local(i + 16), ANALYSIS_DEFAULTS).tag))
      measure('useRuleAnalysis range 16..40 201x160 incl. snapshots/reactivity', run, 1)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('compares range evolution byte for byte including per-rule initialization', () => {
    const run = (fast: boolean) => Array.from({ length: 25 }, (_, i) => {
      const parts = local(i + 16)
      return fast ? binaryRows(parts) : evolveRows(parts, ANALYSIS_DEFAULTS).rows
    })
    const expected = run(false)
    run(true).forEach((rows, i) => sameRows(rows, expected[i]))
    compare('range evolution 16..40 25x201x160 (no classifier)', () => run(false), () => run(true), 1)
  })

  it('compares full SubAnalysis results with the binary evolution fast path', () => {
    for (const parts of fixtures) for (const init of ['single', 'random'] as const) {
      const options = { ...SUBANALYSIS_DEFAULTS, init }
      expect(binarySubAnalysis(parts, options)).toStrictEqual(subAnalyzeRule(parts, options))
    }
    const parts = local(204) // traverses the whole default width range
    compare('SubAnalysis rule204 W=40..400 H=200',
      () => subAnalyzeRule(parts, SUBANALYSIS_DEFAULTS),
      () => binarySubAnalysis(parts, SUBANALYSIS_DEFAULTS), 1)
  })
})
