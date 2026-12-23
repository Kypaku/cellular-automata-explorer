// Runs the class test (classify.ts) and the glider test (gliders.ts) over whole rule
// spaces with their default parameters and writes every verdict to a JSON file.
// Used to check a change to the detectors rule by rule: scan before, scan after,
// then `node scripts/compare-scans.mjs before.json after.json`.
//
//   npx vite-node scripts/scan-rules.ts -- --out scan.json            # all spaces
//   npx vite-node scripts/scan-rules.ts -- --out scan.json --space eca,tot3
//
// Spaces (random starts are seeded from the rule, so a scan is deterministic):
//   eca        elementary rules 0–255 (2 states, 3 cells), random and single-cell start
//   tot3       3-colour totalistic codes 0–2186 (3 cells), random start
//   tot2n5     2-colour totalistic codes 0–63 with 5 cells, random start
//   desc3      descendants with 3 states, all 729 emission rules, collisions by sum
//   local3     300 random 3-state template rules (27 digits), random start
//   eca-d2     200 random 2-state template rules reading 2 previous rows, random start
import { writeFileSync } from 'node:fs'
import { classifyRule } from '../src/utils/analysis/classify'
import { detectGliders } from '../src/utils/analysis/gliders'
import { mulberry32 } from '../src/utils/analysis/shared'
import { codeToEmissionRule, codeToLocalRule } from '../src/utils/caMath'
import { ANALYSIS_DEFAULTS, GLIDERS_DEFAULTS } from '../src/constants/ca'
import type { AnalysisInitMode, RuleParts } from '../src/types/ca'

interface Case {
  space: string
  key: string
  parts: RuleParts
  init: AnalysisInitMode
}

function randomDigits(rand: () => number, length: number, states: number): string {
  let s = ''
  for (let i = 0; i < length; i++) s += Math.floor(rand() * states).toString(36)
  return s
}

const SPACES: Record<string, () => Case[]> = {
  eca: () => {
    const out: Case[] = []
    for (const init of ['random', 'single'] as const) {
      for (let code = 0; code < 256; code++) {
        out.push({ space: 'eca', key: `${code}/${init}`, init, parts: { stateCount: 2, mode: 'local', code, localRule: codeToLocalRule(code, 2) } })
      }
    }
    return out
  },
  tot3: () =>
    Array.from({ length: 2187 }, (_, code) => ({
      space: 'tot3',
      key: String(code),
      init: 'random' as const,
      parts: { stateCount: 3, mode: 'totalistic' as const, code, localRule: '' },
    })),
  tot2n5: () =>
    Array.from({ length: 64 }, (_, code) => ({
      space: 'tot2n5',
      key: String(code),
      init: 'random' as const,
      parts: { stateCount: 2, mode: 'totalistic' as const, code, localRule: '', neighborhood: 5 },
    })),
  desc3: () =>
    Array.from({ length: 729 }, (_, code) => ({
      space: 'desc3',
      key: String(code),
      init: 'random' as const,
      parts: { stateCount: 3, mode: 'descendants' as const, code, localRule: '', emissionRule: codeToEmissionRule(code, 3), collisionMode: 'sum' as const },
    })),
  local3: () => {
    const rand = mulberry32(20261209)
    return Array.from({ length: 300 }, () => {
      const localRule = randomDigits(rand, 27, 3)
      return { space: 'local3', key: localRule, init: 'random' as const, parts: { stateCount: 3, mode: 'local' as const, code: 0, localRule } }
    })
  },
  'eca-d2': () => {
    const rand = mulberry32(1209)
    return Array.from({ length: 200 }, () => {
      const localRule = randomDigits(rand, 64, 2)
      return { space: 'eca-d2', key: localRule, init: 'random' as const, parts: { stateCount: 2, mode: 'local' as const, code: 0, localRule, depth: 2 } }
    })
  },
}

function parseArgs(argv: string[]): { out: string; spaces: string[] } {
  let out = 'scan.json'
  let spaces = Object.keys(SPACES)
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--out') out = argv[++i]
    else if (argv[i] === '--space') spaces = argv[++i].split(',')
  }
  for (const s of spaces) if (!SPACES[s]) throw Error(`unknown space ${s}; known: ${Object.keys(SPACES).join(', ')}`)
  return { out, spaces }
}

const { out, spaces } = parseArgs(process.argv.slice(2))
const results: Record<string, unknown>[] = []
for (const space of spaces) {
  const t0 = Date.now()
  for (const c of SPACES[space]()) {
    const cls = classifyRule(c.parts, { ...ANALYSIS_DEFAULTS, init: c.init })
    const gl = detectGliders(c.parts, { ...GLIDERS_DEFAULTS, init: c.init })
    results.push({
      space: c.space,
      key: c.key,
      class: cls.tag,
      reason: cls.stats.reason,
      period: cls.stats.period,
      flux: Math.round((cls.stats.flux ?? 0) * 1e4) / 1e4,
      fill: cls.stats.fill === undefined ? null : Math.round(cls.stats.fill * 1e4) / 1e4,
      residual: cls.stats.residual === undefined ? null : Math.round(cls.stats.residual * 1e4) / 1e4,
      coverage: cls.stats.defectCoverage === undefined ? null : Math.round(cls.stats.defectCoverage * 1e4) / 1e4,
      background: cls.stats.backgroundPeriod === undefined ? null : `${cls.stats.backgroundPeriod}/${cls.stats.backgroundShift}`,
      gliders: gl.hasGliders,
      glidersVotes: `${gl.votes}/${gl.starts}`,
      glidersSpeed: gl.speed,
    })
  }
  console.log(`${space}: ${Date.now() - t0} ms`)
}
writeFileSync(out, JSON.stringify(results, null, 0).replace(/\},\{/g, '},\n{'))
console.log(`${results.length} verdicts -> ${out}`)
