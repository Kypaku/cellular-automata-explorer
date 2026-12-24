// Writes the rule-verdict dataset (data/rule-verdicts/): the class test (classify.ts) and
// the glider test (gliders.ts) run with their default parameters over three complete rule
// spaces, one CSV per space, plus a contact sheet of the 3-colour rules read as Complex. Mirror images
// and colour swaps are tested once (equivalents.mjs).
// transients.csv comes from scripts/transients.mjs (a C program, ~15 min); its summary is copied
// into the 3-colour table here, and the rules of its group `long` get a sheet of their own.
// The output has no timestamps: the same code gives byte-identical files, so a change of
// a verdict shows up in `git diff`.
//
//   npx vite-node scripts/export-dataset.ts                 # writes data/rule-verdicts/
//   npx vite-node scripts/export-dataset.ts -- --out dir    # elsewhere
//
// The README of the dataset (data/rule-verdicts/README.md) is written by hand; this script
// prints the class counts it quotes.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { classifyRule } from '../src/utils/analysis/classify'
import { detectGliders } from '../src/utils/analysis/gliders'
import { evolveRows } from '../src/utils/analysis/evolve'
import { codeToLocalRule } from '../src/utils/caMath'
import { ANALYSIS_DEFAULTS, CA_COLORS, GLIDERS_DEFAULTS } from '../src/constants/ca'
import { png } from './png'
import { equivalents, representative } from './equivalents.mjs'
import { parseTransients, summarize } from './transients.mjs'
import type { AnalysisInitMode, RuleParts } from '../src/types/ca'

const SITE = 'https://kypaku.github.io/pages/ca2026/'
const CLASSES = ['Dead', 'Fixed', 'Periodic', 'Stable', 'Chaotic', 'Complex', 'Undefined']

interface Space {
  file: string
  states: number
  cells: number
  mode: 'local' | 'totalistic'
  count: number
  inits: AnalysisInitMode[]
}

const SPACES: Space[] = [
  { file: 'elementary.csv', states: 2, cells: 3, mode: 'local', count: 256, inits: ['random', 'single'] },
  { file: 'totalistic-3color.csv', states: 3, cells: 3, mode: 'totalistic', count: 2187, inits: ['random'] },
  { file: 'totalistic-2color-5cell.csv', states: 2, cells: 5, mode: 'totalistic', count: 64, inits: ['random'] },
]

function ruleParts(space: Space, code: number): RuleParts {
  if (space.mode === 'local') return { stateCount: space.states, mode: 'local', code, localRule: codeToLocalRule(code, space.states) }
  return { stateCount: space.states, mode: 'totalistic', code, localRule: '', neighborhood: space.cells }
}

// The code in base `states`, one digit per neighbourhood (local) or per sum (totalistic),
// highest first: Wolfram's way of writing a rule (110 -> 01101110, 3-colour 1599 -> 2012020).
function table(space: Space, code: number): string {
  const digits = space.mode === 'local' ? space.states ** space.cells : space.cells * (space.states - 1) + 1
  return code.toString(space.states).padStart(digits, '0')
}

function link(space: Space, code: number, init: AnalysisInitMode): string {
  return `${SITE}#v=1&s=${space.states}&m=${space.mode}&r=${code}&n=${space.cells}&d=1&init=${init}`
}

/** The statistics of a tested rule for its mirror image: what points sideways changes its sign. */
const sideways = (v: number | undefined, mirrored: boolean) => (v && mirrored ? -v : v) ?? ''

const round = (v: number | undefined) => (v === undefined ? '' : String(Math.round(v * 1e4) / 1e4))

const COLUMNS = [
  'code', 'init', 'table', 'tested_code', 'symmetry', 'class', 'votes', 'starts', 'reason', 'period', 'flux', 'fill', 'residual', 'defect_coverage',
  'background_period', 'background_shift', 'gliders', 'glider_votes', 'glider_starts', 'glider_speed', 'url',
]
// Only in the 3-colour table, before `url`; empty for the rules that are not Complex.
const TRANSIENT_COLUMNS = ['transient_cells', 'transient', 'transient_growth', 'transient_group']

const transients = parseTransients(readFileSync(path.resolve('data/rule-verdicts/transients.csv'), 'utf8'))

function transientCells(code: number): (string | number)[] {
  const measured = transients[`totalistic-3color/${code}`]
  if (!measured) {
    console.warn(`3-colour ${code} is Complex but not in transients.csv: run scripts/transients.mjs`)
    return ['', '', '', '']
  }
  const t = summarize(measured)
  // Over the few sizes an unresolved rule was measured on, the growth says nothing.
  const growth = t.growth === null || t.group === 'unresolved' ? '' : Math.round(t.growth * 100) / 100
  return [t.cells ?? '', t.transient ?? '', growth, t.group]
}

function rows(space: Space): { csv: string; counts: Record<string, Record<string, number>>; complex: number[] } {
  const withTransients = space.file === 'totalistic-3color.csv'
  const lines = [(withTransients ? [...COLUMNS.slice(0, -1), ...TRANSIENT_COLUMNS, 'url'] : COLUMNS).join(',')]
  const counts: Record<string, Record<string, number>> = {}
  const complex: number[] = []
  for (const init of space.inits) {
    counts[init] = Object.fromEntries(CLASSES.map((c) => [c, 0]))
    counts[init].gliders = 0
    // Equivalent rules are tested once, by their smallest code.
    const symmetry = { states: space.states, cells: space.cells, local: space.mode === 'local', init }
    const tested = new Map<number, { cls: ReturnType<typeof classifyRule>; gl: ReturnType<typeof detectGliders> }>()
    for (let code = 0; code < space.count; code++) {
      const main = representative(symmetry, code)
      if (main === code) {
        const parts = ruleParts(space, code)
        tested.set(code, { cls: classifyRule(parts, { ...ANALYSIS_DEFAULTS, init }), gl: detectGliders(parts, { ...GLIDERS_DEFAULTS, init }) })
      }
      const { cls, gl } = tested.get(main)!
      const to = equivalents(symmetry, main).find((e) => e.code === code)
      const mirrored = to?.mirrored ?? false
      const s = cls.stats
      counts[init][cls.tag]++
      if (gl.hasGliders) counts[init].gliders++
      if (cls.tag === 'Complex' && init === 'random') complex.push(code)
      lines.push([
        code, init, table(space, code), main, [mirrored && 'mirror', to?.swapped && 'swap'].filter(Boolean).join('+'),
        cls.tag, s.votes ?? 1, s.starts ?? 1, s.reason, s.period, round(s.flux), round(s.fill), round(s.residual),
        round(s.defectCoverage), s.backgroundPeriod ?? '', sideways(s.backgroundShift, mirrored), gl.hasGliders ? 1 : 0,
        gl.votes, gl.starts, gl.hasGliders ? sideways(gl.speed, mirrored) : '',
        ...(withTransients ? (cls.tag === 'Complex' ? transientCells(main) : ['', '', '', '']) : []), link(space, code, init),
      ].join(','))
    }
  }
  return { csv: lines.join('\n') + '\n', counts, complex }
}

// --- contact sheet --------------------------------------------------------------------

// 3x5 digits for the labels under the tiles.
const DIGITS = ['111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001',
  '111100111001111', '111100111101111', '111001001001001', '111101111101111', '111101111001111']

function sheet(codes: number[], tile: number, cols: number): Buffer {
  const gap = 4
  const scale = 2
  const label = 5 * scale + 4
  const cellW = tile + gap
  const cellH = tile + label + gap
  const W = cols * cellW + gap
  const H = Math.ceil(codes.length / cols) * cellH + gap
  const img = new Uint8Array(W * H * 3).fill(255)
  const palette = CA_COLORS.map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)))
  const put = (x: number, y: number, c: number[]) => {
    const p = (y * W + x) * 3
    img[p] = c[0]
    img[p + 1] = c[1]
    img[p + 2] = c[2]
  }
  codes.forEach((code, i) => {
    const ox = gap + (i % cols) * cellW
    const oy = gap + Math.floor(i / cols) * cellH
    const parts: RuleParts = { stateCount: 3, mode: 'totalistic', code, localRule: '' }
    const { rows: grid } = evolveRows(parts, { width: tile, height: tile, keep: tile, init: 'random' })
    grid.forEach((row, y) => {
      for (let x = 0; x < tile; x++) put(ox + x, oy + y, palette[row[x]] || [0, 0, 0])
    })
    String(code).split('').forEach((d, j) => {
      const glyph = DIGITS[Number(d)]
      for (let gy = 0; gy < 5; gy++) for (let gx = 0; gx < 3; gx++) {
        if (glyph[gy * 3 + gx] !== '1') continue
        for (let sy = 0; sy < scale; sy++) for (let sx = 0; sx < scale; sx++) {
          put(ox + j * 4 * scale + gx * scale + sx, oy + tile + 3 + gy * scale + sy, [40, 40, 40])
        }
      }
    })
  })
  return png(W, H, img)
}

// --------------------------------------------------------------------------------------

function parseArgs(argv: string[]): { out: string } {
  let out = path.resolve('data/rule-verdicts')
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--out') out = path.resolve(argv[++i])
    else if (argv[i] !== '--') throw Error(`unknown argument: ${argv[i]}`)
  }
  return { out }
}

const { out } = parseArgs(process.argv.slice(2))
mkdirSync(out, { recursive: true })
const version = JSON.parse(readFileSync('package.json', 'utf8')).version
// maxRuleSpan only caps how many rules one interactive run scans.
const { maxRuleSpan: _, ...analysis } = ANALYSIS_DEFAULTS
const summary: Record<string, unknown> = {}
let complex3: number[] = []
for (const space of SPACES) {
  const t0 = Date.now()
  const r = rows(space)
  writeFileSync(path.join(out, space.file), r.csv)
  summary[space.file] = r.counts
  if (space.file === 'totalistic-3color.csv') complex3 = r.complex
  console.log(`${space.file}: ${Date.now() - t0} ms`)
}
writeFileSync(path.join(out, 'complex-3color.png'), sheet(complex3, 120, 12))
const groupOf = (code: number) => String(transientCells(representative({ states: 3, cells: 3, local: false }, code))[3])
const candidates = complex3.filter((code) => groupOf(code) === 'long')
writeFileSync(path.join(out, 'long-transients-3color.png'), sheet(candidates, 300, 6))
writeFileSync(
  path.join(out, 'parameters.json'),
  JSON.stringify({ generator: `CA2026 ${version}, scripts/export-dataset.ts`, analysis, gliders: GLIDERS_DEFAULTS }, null, 2) + '\n',
)
console.log(JSON.stringify(summary, null, 1))
console.log(`complex-3color.png: ${complex3.length} rules`)
const groups: Record<string, number> = {}
for (const code of complex3) groups[groupOf(code)] = (groups[groupOf(code)] || 0) + 1
console.log('transient groups', JSON.stringify(groups))
console.log('long:', candidates.join(', '))
