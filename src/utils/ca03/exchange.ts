// Text exchange of the current rule and rows: what the Golly panel writes and reads.
// Pure strings and arrays; the panel only shows results and applies them.

import { stateChar } from '../caMath'
import { decodeRLE, encodeRLE, gollyToRule, parseRuleTable, ruleToGolly, toRuleTable } from './golly'
import type { CARule, RuleTable } from './rule'
import { fromJSON, toCSV, toJSON } from './seedExport'

/** Cells above this make a text export too heavy for a textarea and a blob. */
export const EXPORT_MAX_CELLS = 4_000_000
/** RLE names states with b/o or A..X, so 25 states at most. */
export const RLE_MAX_STATES = 25

/** The state that the digit "w" stands for. */
const W_DIGIT = 32

const WIDTH_COMMENT = /^#C ca2026 width=(\d+)\s*$/m

export function ruleName(rule: RuleTable): string {
  const number = wolframNumber(rule)
  return number === null ? `CA2026_k${rule.k}_n${rule.n}` : `W${number}`
}

export function wolframNumber(rule: RuleTable): number | null {
  const text = ruleToGolly(rule)
  return text === null ? null : Number(text.slice(1))
}

/** The W-number, or an explanation of why this rule has none. */
export function exportRuleString(rule: RuleTable): { text: string; note: string } | { unavailable: string } {
  const number = wolframNumber(rule)
  if (number === null) {
    return { unavailable: `A W-number describes 2-state rules of 3 cells only; this rule has ${rule.k} states and ${rule.n} cells.` }
  }
  return {
    text: `W${number}`,
    note: number % 2 === 0
      ? ''
      : 'Golly itself opens only even W-numbers, because an odd one turns empty space on. Use the .rule file for this rule.',
  }
}

export function exportRuleFile(rule: RuleTable): { text: string; filename: string } | { unavailable: string } {
  if (rule.n !== 3) {
    return { unavailable: `A .rule file for a 1D rule has 3 cells (C, W, E); this rule has ${rule.n}.` }
  }
  const name = ruleName(rule)
  return { text: toRuleTable(rule, name), filename: `${name}.rule` }
}

/** RLE of a row; the comment keeps the width, because RLE drops trailing empty cells. */
export function exportRowRLE(row: Uint8Array, k: number, ruleText?: string): string {
  if (k > RLE_MAX_STATES) {
    throw new RangeError(`RLE has symbols for ${RLE_MAX_STATES} states at most; this rule has ${k}.`)
  }
  return `#C ca2026 width=${row.length}\n${encodeRLE(row, k, ruleText)}\n`
}

export function exportRowDigits(row: Uint8Array): string {
  return Array.from(row, stateChar).join('')
}

function checkExportSize(rows: Uint8Array[]): void {
  const cells = rows.length * (rows[0]?.length ?? 0)
  if (cells > EXPORT_MAX_CELLS) {
    throw new RangeError(`The field has ${cells} cells; a text export is limited to ${EXPORT_MAX_CELLS}.`)
  }
}

export function exportEvolutionCSV(rows: Uint8Array[]): string {
  checkExportSize(rows)
  return toCSV(rows, { header: true })
}

export function exportEvolutionJSON(rows: Uint8Array[], meta: Record<string, unknown>): string {
  checkExportSize(rows)
  return toJSON(rows, meta)
}

export type ImportKind = 'rule-string' | 'rule-file' | 'rle' | 'json' | 'digits'

export interface ImportResult {
  kind: ImportKind
  rule?: CARule
  ruleLabel?: string
  /** Row text in state digits, as the custom seed field takes it. */
  seed?: string
  notes: string[]
}

export interface ImportContext {
  stateCount: number
  width: number
}

function rowSeed(row: Uint8Array, k: number, width: number, notes: string[]): string {
  let cells = row
  if (cells.length > width) {
    notes.push(`The row has ${cells.length} cells and the field ${width}: the row was cut on the right.`)
    cells = cells.subarray(0, width)
  }
  for (const value of cells) {
    if (value >= k) throw new RangeError(`The row uses state ${value}, but the rule has ${k} states.`)
  }
  return exportRowDigits(cells)
}

function importRle(text: string, context: ImportContext): ImportResult {
  const decoded = decodeRLE(text)
  const notes: string[] = []
  let k = context.stateCount
  const result: ImportResult = { kind: 'rle', notes }
  if (decoded.rule !== undefined) {
    const rule = gollyToRule(decoded.rule)
    if (rule) {
      result.rule = rule
      result.ruleLabel = `W${decoded.rule.trim().slice(1)}`
      k = 2
    } else {
      notes.push(`The rule "${decoded.rule}" in the header is not a W-number, so the current rule stays.`)
    }
  }
  if (decoded.rows.length > 1) {
    notes.push(`The pattern has ${decoded.rows.length} rows; the first one became the seed.`)
  }
  const declared = Number(WIDTH_COMMENT.exec(text)?.[1] ?? NaN)
  const width = Number.isFinite(declared) ? declared : decoded.width
  if (width > EXPORT_MAX_CELLS) {
    throw new RangeError(`The declared width ${width} is too large; the limit is ${EXPORT_MAX_CELLS} cells.`)
  }
  const row = new Uint8Array(width)
  if (decoded.rows[0]) row.set(decoded.rows[0].subarray(0, width))
  result.seed = rowSeed(row, k, context.width, notes)
  return result
}

function importJson(text: string, context: ImportContext): ImportResult {
  const { rows, meta } = fromJSON(text)
  if (rows.length === 0) throw new SyntaxError('The JSON has no rows.')
  const notes: string[] = []
  if (rows.length > 1) notes.push(`The file has ${rows.length} rows; the first one became the seed.`)
  if (typeof meta.rule === 'string') notes.push(`The file was saved with rule "${meta.rule}"; the current rule stays.`)
  return { kind: 'json', seed: rowSeed(rows[0], context.stateCount, context.width, notes), notes }
}

/** Recognises pasted text by its shape. Throws an Error with a readable message. */
export function parseExchange(input: string, context: ImportContext): ImportResult {
  const text = input.trim()
  if (!text) throw new SyntaxError('Paste a W-number, a .rule file, RLE or JSON first.')
  // From 33 states on, "w" is a state digit (32), so "w12" is also a row. A capital W, as the
  // W-number is written on export and in Golly, stays the rule; a small w is then the row.
  const wordIsRow = context.stateCount > W_DIGIT
  if (/^W\d+$/.test(text) || (/^w\d+$/.test(text) && !wordIsRow)) {
    const rule = gollyToRule(text)
    if (!rule) throw new RangeError(`${text.toUpperCase()} is out of range: W-numbers go from W0 to W255.`)
    const notes = wordIsRow
      ? [`Read as a W-number. With ${context.stateCount} states a row may start with w (state ${W_DIGIT}): type it with a small w.`]
      : []
    return { kind: 'rule-string', rule, ruleLabel: text.toUpperCase(), notes }
  }
  // [ 	]*, not \s*: with the m flag \s* runs over blank lines from every line start, quadratic in their number.
  if (/^[ 	]*(@RULE|@TABLE|n_states\s*:)/im.test(text)) {
    const { name, rule } = parseRuleTable(text)
    return { kind: 'rule-file', rule, ruleLabel: name, notes: [] }
  }
  if (/^(#.*\n\s*)*x\s*=/i.test(text)) return importRle(text, context)
  if (text.startsWith('{')) return importJson(text, context)
  if (/^[0-9a-z\s]+$/i.test(text)) {
    const digits = text.replace(/\s+/g, '').toLowerCase()
    const notes: string[] = []
    if (wordIsRow && /^w\d+$/.test(text)) {
      notes.push(`Read as a row: with ${context.stateCount} states, w is state ${W_DIGIT}. A W-number is typed with a capital W.`)
    }
    const row = Uint8Array.from(digits, (ch) => parseInt(ch, 36))
    return { kind: 'digits', seed: rowSeed(row, context.stateCount, context.width, notes), notes }
  }
  throw new SyntaxError('Not recognised: expected a W-number such as W110, a .rule file, RLE or JSON.')
}
