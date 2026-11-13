// The heavy calculations behind the 0.3 panels: one serializable request, one result.
// Each task checks its cost first and answers { tooLarge } instead of hanging the worker.

import { layoutBasins, type BasinLayout } from './basinLayout'
import { basins, ringGraph } from './basins'
import {
  canonicalRule, complementRule, damageSpreading, langtonLambda, mirrorRule, rowEntropy, blockEntropy, stepRow, type Rule,
} from './metrics'
import {
  countPreimages, isInjective, isSurjective, listPreimages, shortestGardenOfEden, shortestOrphan, zParameter, edgeSensitivity,
} from './inverse'
import { ruleToGolly } from './golly'
import { equivalenceClass, ruleNumber, type Symmetry } from './passport'
import { ensembleCost, runEnsemble, type EnsembleParams, type EnsembleResult } from './ensemble'
import { compileRule } from './formula'
import type { RuleTable } from './rule'

export const LIMITS = {
  /** V²·k² edges of the pair graph (V = k^(n-1)). */
  surjectivity: 3e7,
  /** V²·k·L per countPreimages. */
  preimages: 5e8,
  /** Total operations of a shortest-word search. */
  search: 2e8,
  /** 2·k!·k^n table writes for the canonical form. */
  canonical: 1e6,
  /** Ring states: the basin table, as in basins.ts. */
  basinStates: 1 << 22,
  /** Ring states that are drawn: every dot is an SVG element. */
  basinGraph: 8192,
  /** Cells for one damage run, steps·N·n. */
  damage: 5e7,
  /** Cell reads of an ensemble, 2·runs·steps·width·n. */
  ensemble: 1e9,
} as const

export interface TooLarge { tooLarge: string }

export interface MetricsResult {
  width: number
  lambda: number
  quiescent: number
  entropy: number
  entropyMax: number
  block: { L: number; value: number } | null
  damage: { steps: number; status: 'dies' | 'bounded' | 'spreading'; lyapunov: number; final: number; max: number } | TooLarge
  z: { left: number; right: number }
}

export interface RelatedEntry {
  relation: string
  label: string
  table: number[]
  same: boolean
}

export interface RelatedResult {
  entries: RelatedEntry[]
  canonicalNote: string
}

export interface SurjectivityResult { surjective: boolean; injective: boolean }

export interface PassportMember {
  label: string
  /** The rule number, or null past 2^53 (then the label is the digit table). */
  number: string | null
  table: number[]
  via: Symmetry[]
}

export interface PassportResult {
  /** The class under mirror and complement, by ascending rule number: the first is canonical. */
  members: PassportMember[]
  mirrorSelf: boolean
  complementSelf: boolean
  lambda: number
  /** Wuensche's Z_left / Z_right (Z is the larger). */
  z: { left: number; right: number }
  /** Share of outer-cell changes that change the output: 1 permutive, 0 ignored. */
  edges: { left: number; right: number }
  surjectivity: SurjectivityResult | TooLarge
}

/** A shortest-word search; tooSmall says why it did not start (searchedTo is then 0). */
export interface WordSearch { word: string | null; searchedTo: number; tooSmall?: string }

export interface GardensResult {
  garden: WordSearch
  orphan: WordSearch | null
}

export interface PreimageListResult { rows: Uint8Array[] }

export interface BasinRow {
  cycleLen: number
  size: number
  maxTransient: number
  gardenCount: number
  cycleHead: number
}

export interface BasinsResult {
  L: number
  states: number
  basinCount: number
  gardenFraction: number
  maxTransient: number
  rows: BasinRow[]
  layouts: BasinLayout[] | null
}

export type TaskRequest =
  | { kind: 'metrics'; rule: RuleTable; row: Uint8Array }
  | { kind: 'related'; rule: RuleTable }
  | { kind: 'surjectivity'; rule: RuleTable }
  | { kind: 'passport'; rule: RuleTable }
  | { kind: 'gardens'; rule: RuleTable; surjective: boolean | null }
  | { kind: 'preimageCount'; rule: RuleTable; row: Uint8Array }
  | { kind: 'preimageList'; rule: RuleTable; row: Uint8Array; limit: number }
  | { kind: 'basins'; rule: RuleTable; L: number; maxBasins: number }
  | { kind: 'ensemble'; rule: RuleTable; params: EnsembleParams }
  | { kind: 'formula'; source: string; k: number; n: number }

export interface TaskResultMap {
  metrics: MetricsResult
  related: RelatedResult | TooLarge
  surjectivity: SurjectivityResult | TooLarge
  passport: PassportResult | TooLarge
  gardens: GardensResult | TooLarge
  preimageCount: { count: number } | TooLarge
  preimageList: PreimageListResult | TooLarge
  basins: BasinsResult | TooLarge
  ensemble: EnsembleResult | TooLarge
  formula: RuleTable
}

export type TaskKind = keyof TaskResultMap

const asRule = (rule: RuleTable): Rule => ({ k: rule.k, n: rule.n, table: rule.table, D: 1, mode: 'local' })
const digits = (row: Uint8Array) => Array.from(row, (v) => v.toString(36)).join('')
const short = (n: number) => (n >= 1e6 ? n.toExponential(1) : String(Math.round(n)))
const edgeCount = (rule: RuleTable) => rule.k ** (rule.n - 1)

function factorial(k: number): number {
  let f = 1
  for (let i = 2; i <= k; i++) f *= i
  return f
}

/** Largest block length with at least about 10 samples per possible block. */
function blockLength(k: number, N: number): number {
  let L = 0
  while (10 * k ** (L + 1) <= N) L++
  return L
}

export function runMetrics(rule: RuleTable, row: Uint8Array): MetricsResult {
  const full = asRule(rule)
  const N = row.length
  const L = blockLength(rule.k, N)
  let quiescent = 0
  for (const value of rule.table) if (value === 0) quiescent++
  const steps = Math.min(Math.ceil(N / Math.max(1, rule.n - 1)), 500)
  let damage: MetricsResult['damage']
  if (N === 0) {
    damage = { tooLarge: 'The row is empty.' }
  } else if (2 * steps * N * rule.n > LIMITS.damage) {
    damage = { tooLarge: `The run needs ${short(2 * steps * N * rule.n)} cell reads; the limit is ${short(LIMITS.damage)}.` }
  } else {
    const run = damageSpreading(full, row, steps, (rows) => stepRow(full, rows))
    damage = {
      steps,
      status: run.status,
      lyapunov: run.lyapunov,
      final: run.dist[run.dist.length - 1],
      max: Math.max(...run.dist),
    }
  }
  return {
    width: N,
    lambda: langtonLambda(full),
    quiescent: quiescent / rule.table.length,
    entropy: N > 0 ? rowEntropy(row, rule.k) : 0,
    entropyMax: Math.log2(rule.k),
    block: L >= 2 ? { L, value: blockEntropy(row, rule.k, L) } : null,
    damage,
    z: zParameter(rule),
  }
}

export function ruleLabel(rule: RuleTable): string {
  const number = ruleToGolly(rule)
  if (number !== null) return `rule ${number.slice(1)}`
  const text = rule.table.map((v) => v.toString(36)).join('')
  return text.length > 24 ? `${text.slice(0, 24)}…` : text
}

export function runRelated(rule: RuleTable): RelatedResult | TooLarge {
  if (rule.table.length > 200000) return { tooLarge: `The table has ${rule.table.length} templates; the limit here is 200000.` }
  const full = asRule(rule)
  const same = (table: number[]) => table.every((v, i) => v === rule.table[i])
  const entry = (relation: string, target: Rule): RelatedEntry => ({
    relation, label: ruleLabel(target), table: target.table, same: same(target.table),
  })
  const mirror = mirrorRule(full)
  const entries = [
    entry('mirror', mirror),
    entry('complement', complementRule(full)),
    entry('mirror + complement', complementRule(mirror)),
  ]
  const cost = 2 * factorial(rule.k) * rule.table.length
  if (cost <= LIMITS.canonical) {
    entries.push(entry('canonical', canonicalRule(full)))
    return { entries, canonicalNote: '' }
  }
  return { entries, canonicalNote: `The canonical form is not computed: it takes ${short(cost)} table writes.` }
}

export function runSurjectivity(rule: RuleTable): SurjectivityResult | TooLarge {
  const V = edgeCount(rule)
  const cost = V * V * rule.k * rule.k
  if (cost > LIMITS.surjectivity) {
    return { tooLarge: `The pair graph has ${short(cost)} edges; the limit is ${short(LIMITS.surjectivity)}.` }
  }
  return { surjective: isSurjective(rule), injective: isInjective(rule) }
}

export function runPassport(rule: RuleTable): PassportResult | TooLarge {
  if (rule.table.length > 200000) return { tooLarge: `The table has ${rule.table.length} templates; the limit here is 200000.` }
  const cls = equivalenceClass(rule)
  return {
    members: cls.members.map((member) => {
      const target = { k: rule.k, n: rule.n, table: member.table }
      const number = ruleNumber(target)
      return { label: number !== null ? `rule ${number}` : ruleLabel(target), number, table: member.table, via: member.via }
    }),
    mirrorSelf: cls.mirrorSelf,
    complementSelf: cls.complementSelf,
    lambda: langtonLambda(asRule(rule)),
    z: zParameter(rule),
    edges: edgeSensitivity(rule),
    surjectivity: runSurjectivity(rule),
  }
}

/** Longest word length whose full search stays within the operation budget. */
function searchDepth(k: number, budget: number, costAt: (m: number) => number): number {
  let total = 0
  let m = 0
  while (m < 64) {
    total += k ** (m + 1) * costAt(m + 1)
    if (total > budget) break
    m++
  }
  return m
}

export function runGardens(rule: RuleTable, surjective: boolean | null): GardensResult | TooLarge {
  const V = edgeCount(rule)
  const { k } = rule
  const gardenLen = searchDepth(k, LIMITS.search, (m) => V * V * k * m)
  const orphanLen = searchDepth(k, LIMITS.search, (m) => V * k * m)
  if (gardenLen === 0 && orphanLen === 0) {
    return { tooLarge: `Even one-cell words cost more than ${short(LIMITS.search)} operations.` }
  }
  const search = (word: Uint8Array | null, searchedTo: number): WordSearch => (searchedTo > 0
    ? { word: word && digits(word), searchedTo }
    // "none up to length 0" would read as a finished search; it never started.
    : { word: null, searchedTo, tooSmall: `search budget too small for k=${k}, n=${rule.n}` })
  const garden = shortestGardenOfEden(rule, gardenLen)
  const orphan = surjective === true ? null : shortestOrphan(rule, orphanLen)
  return {
    garden: search(garden, gardenLen),
    orphan: surjective === true ? null : search(orphan, orphanLen),
  }
}

function preimageCost(rule: RuleTable, L: number): TooLarge | null {
  const V = edgeCount(rule)
  const cost = L < rule.n - 1 ? rule.k ** L * L * rule.n : V * V * rule.k * L
  if (cost > LIMITS.preimages) {
    return { tooLarge: `This takes ${short(cost)} operations; the limit is ${short(LIMITS.preimages)}.` }
  }
  return null
}

export function runPreimageCount(rule: RuleTable, row: Uint8Array): { count: number } | TooLarge {
  return preimageCost(rule, row.length) ?? { count: countPreimages(rule, row) }
}

export function runPreimageList(rule: RuleTable, row: Uint8Array, limit: number): PreimageListResult | TooLarge {
  return preimageCost(rule, row.length) ?? { rows: listPreimages(rule, row, limit) }
}

export function runBasins(rule: RuleTable, L: number, maxBasins: number): BasinsResult | TooLarge {
  const states = rule.k ** L
  if (states > LIMITS.basinStates) {
    return { tooLarge: `A ring of ${L} cells has ${short(states)} states; the limit is about 4 million.` }
  }
  const all = basins(rule, L)
  let garden = 0
  let maxTransient = 0
  for (const basin of all) {
    garden += basin.gardenCount
    if (basin.maxTransient > maxTransient) maxTransient = basin.maxTransient
  }
  return {
    L,
    states,
    basinCount: all.length,
    gardenFraction: garden / states,
    maxTransient,
    rows: all.slice(0, maxBasins).map((basin) => ({
      cycleLen: basin.cycleLen,
      size: basin.size,
      maxTransient: basin.maxTransient,
      gardenCount: basin.gardenCount,
      cycleHead: basin.cycle[0],
    })),
    layouts: states <= LIMITS.basinGraph ? layoutBasins(ringGraph(rule, L), { maxBasins }) : null,
  }
}

export function runEnsembleTask(rule: RuleTable, params: EnsembleParams): EnsembleResult | TooLarge {
  const cost = ensembleCost(rule.n, params)
  if (cost > LIMITS.ensemble) {
    return { tooLarge: `${params.runs} runs of ${params.steps} steps on ${params.width} cells take ${short(cost)} cell reads; the limit is ${short(LIMITS.ensemble)}.` }
  }
  return runEnsemble(rule, params)
}

export function runTask(request: TaskRequest): TaskResultMap[TaskKind] {
  switch (request.kind) {
    case 'metrics': return runMetrics(request.rule, request.row)
    case 'related': return runRelated(request.rule)
    case 'surjectivity': return runSurjectivity(request.rule)
    case 'passport': return runPassport(request.rule)
    case 'gardens': return runGardens(request.rule, request.surjective)
    case 'preimageCount': return runPreimageCount(request.rule, request.row)
    case 'preimageList': return runPreimageList(request.rule, request.row, request.limit)
    case 'basins': return runBasins(request.rule, request.L, request.maxBasins)
    case 'ensemble': return runEnsembleTask(request.rule, request.params)
    // A formula error is thrown as is: its message is what the panel shows.
    case 'formula': {
      const { k, n, table } = compileRule(request.source, request.k, request.n)
      return { k, n, table }
    }
  }
}
